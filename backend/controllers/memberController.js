const db = require('../config/db');
const bcrypt = require('bcryptjs');
const { getNextMemberCode } = require('../utils/memberCode');
const { queueUserUpsert, queueUserDelete } = require('../services/admsCommandService');
const { pushUserNow, deleteUserNow, restrictUserNow, unrestrictUserNow } = require('../services/zkDeviceService');
const { evaluateAccess } = require('../utils/accessControl');

const autoUpdateExpiredMembers = async () => {
  try {
    await db.query("UPDATE members SET status = 'expired' WHERE status = 'active' AND expiry_date < CURDATE()");
  } catch (err) {
    console.error('Error auto-updating expired members:', err);
  }
};

const toDateStr = (d) => {
  const date = new Date(d);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const MEMBER_SELECT_SQL = `
  SELECT
    m.id,
    m.user_id,
    m.member_code,
    m.biometric_id,
    COALESCE(m.member_code, u.username) AS login_id,
    m.full_name,
    m.email,
    m.phone,
    m.status,
    DATEDIFF(m.expiry_date, CURDATE()) AS days_left,
    CASE
      WHEN m.status = 'expired' OR m.expiry_date < CURDATE() THEN 'expired'
      WHEN DATEDIFF(m.expiry_date, CURDATE()) <= 7 THEN 'expiring'
      ELSE 'active'
    END AS display_status,
    m.join_date,
    m.expiry_date,
    m.membership_type,
    m.apply_admission_fee,
    m.created_at,
    m.created_by,
    m.updated_by,
    m.updated_at,
    uc.username AS creator_name,
    uu.username AS updater_name,
    (SELECT COUNT(*) FROM checkins c WHERE c.member_id = m.id AND c.check_out_time IS NULL) > 0 AS is_checked_in,
    (SELECT c.check_in_time FROM checkins c WHERE c.member_id = m.id AND c.check_out_time IS NULL ORDER BY c.check_in_time DESC LIMIT 1) AS active_checkin_time,
    (SELECT COUNT(*) FROM checkins c WHERE c.member_id = m.id) AS total_checkins,
    (SELECT MAX(c.check_in_time) FROM checkins c WHERE c.member_id = m.id) AS last_checkin,
    COALESCE((SELECT SUM(p.amount_paid) FROM payments p WHERE p.member_id = m.id), 0) AS total_paid,
    COALESCE((SELECT SUM(p.balance_due) FROM payments p WHERE p.member_id = m.id), 0) AS pending_balance,
    (SELECT COUNT(*) FROM payments p WHERE p.member_id = m.id) AS payment_count
  FROM members m
  LEFT JOIN users u ON m.user_id = u.id
  LEFT JOIN users uc ON m.created_by = uc.id
  LEFT JOIN users uu ON m.updated_by = uu.id
`;


// @route   GET /api/members
// @desc    Get members. Members see only themselves; Owners/Managers see all.
// @access  Private
exports.getMembers = async (req, res) => {
  const { search, status, type } = req.query;
  const { role, id: userId } = req.user;

  await autoUpdateExpiredMembers();

  // If role is member, restrict query to only their own record
  if (role === 'member') {
    try {
      const [members] = await db.query(
        `${MEMBER_SELECT_SQL} WHERE m.user_id = ?`,
        [userId]
      );
      return res.json(members);
    } catch (err) {
      console.error('Get My Profile Error:', err);
      return res.status(500).json({ message: 'Server error retrieving your profile' });
    }
  }

  // Otherwise, it is an Owner or Manager - return all
  let query = `${MEMBER_SELECT_SQL} WHERE 1=1`;
  const queryParams = [];

  if (search) {
    query += ' AND (m.full_name LIKE ? OR m.email LIKE ? OR m.phone LIKE ? OR m.member_code LIKE ? OR m.biometric_id LIKE ? OR u.username LIKE ?)';
    const searchWildcard = `%${search}%`;
    queryParams.push(searchWildcard, searchWildcard, searchWildcard, searchWildcard, searchWildcard, searchWildcard);
  }

  if (status) {
    if (status === 'expiring') {
      query += " AND m.status = 'active' AND m.expiry_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)";
    } else {
      query += ' AND m.status = ?';
      queryParams.push(status);
    }
  }

  if (type) {
    query += ' AND m.membership_type = ?';
    queryParams.push(type);
  }

  query += ' ORDER BY m.created_at DESC';

  try {
    const [members] = await db.query(query, queryParams);
    res.json(members);
  } catch (err) {
    console.error('Get Members Error:', err);
    res.status(500).json({ message: 'Server error retrieving members' });
  }
};

// @route   GET /api/members/:id
// @desc    Get a single member's details
// @access  Private
exports.getMemberById = async (req, res) => {
  const memberId = req.params.id;
  const { role, id: userId } = req.user;

  await autoUpdateExpiredMembers();

  try {
    const [members] = await db.query(
      `${MEMBER_SELECT_SQL} WHERE m.id = ?`,
      [memberId]
    );
    if (members.length === 0) {
      return res.status(404).json({ message: 'Member not found' });
    }

    const member = members[0];

    // If role is member, they can only see their own profile
    if (role === 'member' && member.user_id !== userId) {
      return res.status(403).json({ message: 'Forbidden: You cannot view other member profiles' });
    }

    res.json(member);
  } catch (err) {
    console.error('Get Member Error:', err);
    res.status(500).json({ message: 'Server error retrieving member details' });
  }
};

// @route   POST /api/members
// @desc    Create a new gym member (staff-managed, linked by optional Biometric ID - no member login created)
// @access  Private (Owner/Manager only)
exports.createMember = async (req, res) => {
  const { full_name, email, phone, status, join_date, expiry_date, membership_type, biometric_id, apply_admission_fee } = req.body;

  if (!full_name || !phone || !join_date || !expiry_date || !membership_type) {
    return res.status(400).json({ message: 'Please enter all required fields' });
  }

  const cleanEmail = email && String(email).trim() ? String(email).trim() : null;
  const cleanBiometricId = biometric_id && String(biometric_id).trim() ? String(biometric_id).trim() : null;

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // 1. Check for duplicate phone or email in members table
    const [existingMembers] = await connection.query(
      cleanEmail
        ? 'SELECT id FROM members WHERE phone = ? OR email = ?'
        : 'SELECT id FROM members WHERE phone = ?',
      cleanEmail ? [phone, cleanEmail] : [phone]
    );

    if (existingMembers.length > 0) {
      await connection.rollback();
      return res.status(400).json({
        message: 'Duplicate data: Phone number or email address is already registered to another member'
      });
    }

    // 2. Check for duplicate biometric_id if provided
    if (cleanBiometricId) {
      const [existingBio] = await connection.query(
        'SELECT id, full_name FROM members WHERE biometric_id = ?',
        [cleanBiometricId]
      );
      if (existingBio.length > 0) {
        await connection.rollback();
        return res.status(400).json({
          message: `Biometric ID "${cleanBiometricId}" is already assigned to ${existingBio[0].full_name}`
        });
      }
    }

    // 3. Generate sequential member_code (A0001..A9999, B0001..Z9999 — members only)
    const memberCode = await getNextMemberCode(connection);

    // 4. Automatically compute membership status from expiry date unless explicitly provided
    const todayStr = toDateStr(new Date());
    const expiryStr = String(expiry_date).slice(0, 10);
    const computedStatus = expiryStr && expiryStr < todayStr ? 'expired' : 'active';
    const resolvedStatus = status === 'active' || status === 'expired' ? status : computedStatus;
    const applyAdmissionFlag = apply_admission_fee === false || apply_admission_fee === 0 ? 0 : 1;

    // 5. Create member record directly (no member user login needed)
    const [memberResult] = await connection.query(
      'INSERT INTO members (member_code, biometric_id, full_name, email, phone, status, join_date, expiry_date, membership_type, apply_admission_fee, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [memberCode, cleanBiometricId, full_name, cleanEmail, phone, resolvedStatus, join_date, expiry_date, membership_type, applyAdmissionFlag, req.user.id]
    );

    await connection.commit();

    // Immediately push newly registered member to the biometric machine via TCP 4370 (fall back to ADMS queue only if unreachable)
    let biometric_sync = null;
    if (cleanBiometricId) {
      try {
        const access = evaluateAccess(expiry_date);
        biometric_sync = await pushUserNow({
          biometric_id: cleanBiometricId,
          full_name,
          restricted: !access.allowed
        });
        if (!biometric_sync.ok) {
          biometric_sync.fallback_queued = await queueUserUpsert({
            member_id: memberResult.insertId,
            biometric_id: cleanBiometricId,
            full_name
          });
        }
        // If registered with an expiry date already > 5 days past, mark restricted right away (fingerprint stays intact!)
        if (!access.allowed) {
          await db.query('UPDATE members SET access_restricted = 1 WHERE id = ?', [memberResult.insertId]);
        }
      } catch (syncErr) {
        console.error('Biometric direct push error on createMember:', syncErr.message);
      }
    }

    res.status(201).json({
      id: memberResult.insertId,
      member_code: memberCode,
      login_id: memberCode,
      biometric_id: cleanBiometricId,
      full_name,
      email: cleanEmail,
      phone,
      status: resolvedStatus,
      join_date,
      expiry_date,
      membership_type,
      apply_admission_fee: applyAdmissionFlag,
      biometric_sync
    });

  } catch (err) {
    await connection.rollback();
    console.error('Create Member Transaction Error:', err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({
        message: `Duplicate data: ${err.sqlMessage || 'Phone, email, Biometric ID, or Member ID already exists'}`
      });
    }
    res.status(500).json({
      message: err.sqlMessage ? `Server error creating member: ${err.sqlMessage}` : 'Server error creating member'
    });
  } finally {
    connection.release();
  }
};

// @route   PUT /api/members/:id
// @desc    Update an existing member's info including Biometric ID
// @access  Private (Owner/Manager only)
exports.updateMember = async (req, res) => {
  const memberId = req.params.id;
  const { full_name, email, phone, status, join_date, expiry_date, membership_type, biometric_id, apply_admission_fee } = req.body;

  if (!full_name || !phone || !join_date || !expiry_date || !membership_type) {
    return res.status(400).json({ message: 'Please enter all required fields' });
  }

  const cleanEmail = email && String(email).trim() ? String(email).trim() : null;
  const cleanBiometricId = biometric_id && String(biometric_id).trim() ? String(biometric_id).trim() : null;

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [members] = await connection.query('SELECT * FROM members WHERE id = ?', [memberId]);
    if (members.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Member not found' });
    }

    const member = members[0];

    // Check for duplicate phone or email (excluding this member)
    const [existingMembers] = await connection.query(
      cleanEmail
        ? 'SELECT id FROM members WHERE (phone = ? OR email = ?) AND id != ?'
        : 'SELECT id FROM members WHERE phone = ? AND id != ?',
      cleanEmail ? [phone, cleanEmail, memberId] : [phone, memberId]
    );

    if (existingMembers.length > 0) {
      await connection.rollback();
      return res.status(400).json({
        message: 'Duplicate data: Phone number or email address is already registered to another member'
      });
    }

    // Check for duplicate biometric_id if provided
    if (cleanBiometricId) {
      const [existingBio] = await connection.query(
        'SELECT id, full_name FROM members WHERE biometric_id = ? AND id != ?',
        [cleanBiometricId, memberId]
      );
      if (existingBio.length > 0) {
        await connection.rollback();
        return res.status(400).json({
          message: `Biometric ID "${cleanBiometricId}" is already assigned to ${existingBio[0].full_name}`
        });
      }
    }

    const applyAdmissionFlag =
      apply_admission_fee === undefined
        ? Number(member.apply_admission_fee ?? 1)
        : apply_admission_fee
          ? 1
          : 0;

    // Update member details
    await connection.query(
      'UPDATE members SET full_name = ?, email = ?, phone = ?, status = ?, join_date = ?, expiry_date = ?, membership_type = ?, biometric_id = ?, apply_admission_fee = ?, updated_by = ? WHERE id = ?',
      [full_name, cleanEmail, phone, status, join_date, expiry_date, membership_type, cleanBiometricId, applyAdmissionFlag, req.user.id, memberId]
    );

    await connection.commit();

    // Immediately sync member changes & 5-day grace access lock/unlock via TCP 4370
    try {
      const oldPin = member.biometric_id ? String(member.biometric_id).trim() : null;
      if (oldPin && oldPin !== cleanBiometricId) {
        const delRes = await deleteUserNow({ biometric_id: oldPin });
        if (!delRes.ok) {
          await queueUserDelete({ member_id: Number(memberId), biometric_id: oldPin });
        }
      }
      if (cleanBiometricId) {
        const access = evaluateAccess(expiry_date);
        if (cleanBiometricId !== oldPin || full_name !== member.full_name) {
          const upRes = await pushUserNow({
            biometric_id: cleanBiometricId,
            full_name
          });
          if (!upRes.ok) {
            await queueUserUpsert({
              member_id: Number(memberId),
              biometric_id: cleanBiometricId,
              full_name
            });
          }
        }
        if (!access.allowed && !member.access_restricted) {
          await restrictUserNow({ member_id: Number(memberId), biometric_id: cleanBiometricId });
        } else if (access.allowed && member.access_restricted) {
          await unrestrictUserNow({
            member_id: Number(memberId),
            biometric_id: cleanBiometricId,
            full_name
          });
        }
      }
    } catch (syncErr) {
      console.error('Biometric sync error on updateMember:', syncErr.message);
    }

    res.json({
      id: memberId,
      member_code: member.member_code,
      biometric_id: cleanBiometricId,
      full_name,
      email: cleanEmail,
      phone,
      status,
      join_date,
      expiry_date,
      membership_type,
      apply_admission_fee: applyAdmissionFlag
    });
  } catch (err) {
    await connection.rollback();
    console.error('Update Member Error:', err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({
        message: `Duplicate data: ${err.sqlMessage || 'Phone, email, or Biometric ID already exists'}`
      });
    }
    res.status(500).json({
      message: err.sqlMessage ? `Server error updating member details: ${err.sqlMessage}` : 'Server error updating member details'
    });
  } finally {
    connection.release();
  }
};

// @route   DELETE /api/members/:id
// @desc    Delete a gym member (Only accessible to Owner)
// @access  Private (Owner only)
exports.deleteMember = async (req, res) => {
  const memberId = req.params.id;
  const { role } = req.user;

  // Enforce role permission
  if (role !== 'owner') {
    return res.status(403).json({ message: 'Forbidden: Only the gym owner can delete members' });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [members] = await connection.query('SELECT * FROM members WHERE id = ?', [memberId]);
    if (members.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Member not found' });
    }

    const member = members[0];

    // Delete member record (cascades checkins)
    await connection.query('DELETE FROM members WHERE id = ?', [memberId]);

    // Delete legacy linked member login account if it exists (never touch staff accounts)
    if (member.user_id) {
      await connection.query("DELETE FROM users WHERE id = ? AND role = 'member'", [member.user_id]);
    }

    await connection.commit();

    if (member.biometric_id) {
      try {
        const delRes = await deleteUserNow({ biometric_id: member.biometric_id });
        if (!delRes.ok) {
          await queueUserDelete({ member_id: null, biometric_id: member.biometric_id });
        }
      } catch (syncErr) {
        console.error('Biometric delete error on deleteMember:', syncErr.message);
      }
    }

    res.json({ message: 'Member removed successfully', id: memberId });
  } catch (err) {
    await connection.rollback();
    console.error('Delete Member Error:', err);
    res.status(500).json({ message: 'Server error deleting member' });
  } finally {
    connection.release();
  }
};

// @route   POST /api/members/:id/checkin
// @desc    Record member check-in
// @access  Private (Owner/Manager/Member check-in)
exports.checkInMember = async (req, res) => {
  const memberId = req.params.id;
  const { role, id: userId } = req.user;

  try {
    await autoUpdateExpiredMembers();
    const [members] = await db.query('SELECT * FROM members WHERE id = ?', [memberId]);
    if (members.length === 0) {
      return res.status(404).json({ message: 'Member not found' });
    }

    const member = members[0];

    // If it is a member role, they can only check themselves in
    if (role === 'member' && member.user_id !== userId) {
      return res.status(403).json({ message: 'Forbidden: You cannot log check-ins for other members' });
    }

    // Check membership expiry with 5-day grace period
    const access = evaluateAccess(member.expiry_date);
    if (access.state !== 'active' && member.status === 'active') {
      await db.query("UPDATE members SET status = 'expired' WHERE id = ?", [memberId]);
    }
    if (!access.allowed) {
      if (member.biometric_id && !member.access_restricted) {
        restrictUserNow({ member_id: Number(memberId), biometric_id: member.biometric_id }).catch(() => {});
      }
      return res.status(400).json({ message: access.message, restricted: true });
    }

    // Check if already checked in (active check-in exists where check_out_time is null)
    const [activeCheckins] = await db.query(
      'SELECT id FROM checkins WHERE member_id = ? AND check_out_time IS NULL',
      [memberId]
    );
    if (activeCheckins.length > 0) {
      return res.status(400).json({ message: 'Already checked in. Please check out first.' });
    }

    // Log check-in
    const noteText = access.state === 'grace' ? `[${access.message}]` : null;
    await db.query('INSERT INTO checkins (member_id, notes, recorded_by) VALUES (?, ?, ?)', [memberId, noteText, userId]);
    res.json({
      message: access.state === 'grace'
        ? `Check-in recorded (Grace Period: ${access.graceDaysLeft} day(s) left before restriction)`
        : 'Check-in recorded successfully',
      grace_period: access.state === 'grace',
      warning: access.state === 'grace' ? access.message : null,
      memberId,
      check_in_time: new Date()
    });
  } catch (err) {
    console.error('Checkin Error:', err);
    res.status(500).json({ message: 'Server error recording check-in' });
  }
};

// @route   POST /api/members/:id/checkout
// @desc    Record member check-out
// @access  Private (Owner/Manager/Member check-out)
exports.checkOutMember = async (req, res) => {
  const memberId = req.params.id;
  const { role, id: userId } = req.user;

  try {
    const [members] = await db.query('SELECT * FROM members WHERE id = ?', [memberId]);
    if (members.length === 0) {
      return res.status(404).json({ message: 'Member not found' });
    }

    const member = members[0];

    // If it is a member role, they can only check themselves out
    if (role === 'member' && member.user_id !== userId) {
      return res.status(403).json({ message: 'Forbidden: You cannot log check-outs for other members' });
    }

    // Find latest active check-in (where check_out_time is null)
    const [activeCheckins] = await db.query(
      'SELECT id FROM checkins WHERE member_id = ? AND check_out_time IS NULL ORDER BY check_in_time DESC LIMIT 1',
      [memberId]
    );

    if (activeCheckins.length === 0) {
      return res.status(400).json({ message: 'No active check-in found to check out.' });
    }

    const activeCheckin = activeCheckins[0];

    // Log check-out
    await db.query(
      'UPDATE checkins SET check_out_time = CURRENT_TIMESTAMP WHERE id = ?',
      [activeCheckin.id]
    );

    res.json({ message: 'Check-out recorded successfully', memberId, check_out_time: new Date() });
  } catch (err) {
    console.error('Checkout Error:', err);
    res.status(500).json({ message: 'Server error recording check-out' });
  }
};

// @route   GET /api/members/:id/checkins
// @desc    Get check-in history for a member
// @access  Private
exports.getMemberCheckins = async (req, res) => {
  const memberId = req.params.id;
  const { role, id: userId } = req.user;

  try {
    const [members] = await db.query('SELECT * FROM members WHERE id = ?', [memberId]);
    if (members.length === 0) {
      return res.status(404).json({ message: 'Member not found' });
    }

    const member = members[0];
    if (role === 'member' && member.user_id !== userId) {
      return res.status(403).json({ message: 'Forbidden: You cannot view this check-in history' });
    }

    const [checkins] = await db.query(
      'SELECT id, check_in_time, check_out_time FROM checkins WHERE member_id = ? ORDER BY check_in_time DESC',
      [memberId]
    );
    res.json(checkins);
  } catch (err) {
    console.error('Get Checkins Error:', err);
    res.status(500).json({ message: 'Server error retrieving check-ins' });
  }
};

// @route   GET /api/dashboard/stats
// @desc    Get dashboard statistics (Global for Owner/Manager, Personal for Members)
// @access  Private
exports.getDashboardStats = async (req, res) => {
  const { role, id: userId } = req.user;

  // Member Portal Stats
  if (role === 'member') {
    try {
      const [members] = await db.query(
        'SELECT m.*, u.username AS login_id FROM members m LEFT JOIN users u ON m.user_id = u.id WHERE m.user_id = ?',
        [userId]
      );
      if (members.length === 0) {
        return res.status(404).json({ message: 'Member profile not found' });
      }

      const member = members[0];
      const todayStr = toDateStr(new Date());
      const expiryStr = member.expiry_date ? toDateStr(member.expiry_date) : '';
      const todayDate = new Date(todayStr + 'T00:00:00');
      const expiryDate = expiryStr ? new Date(expiryStr + 'T00:00:00') : todayDate;
      
      // Calculate remaining days (inclusive of expiry date)
      let daysLeft = 0;
      if (expiryDate >= todayDate) {
        const diffTime = expiryDate - todayDate;
        daysLeft = Math.floor(diffTime / (1000 * 60 * 60 * 24)) + 1;
      }

      // Get count and recent list of checkins
      const [checkins] = await db.query(
        'SELECT id, check_in_time, check_out_time, TIMESTAMPDIFF(MINUTE, check_in_time, COALESCE(check_out_time, NOW())) AS duration_minutes FROM checkins WHERE member_id = ? ORDER BY check_in_time DESC',
        [member.id]
      );

      // Get personal payments safely
      let payments = [];
      let totalPaid = 0;
      let totalPending = 0;
      try {
        const [payRows] = await db.query(
          'SELECT id, receipt_no, plan_name, amount_due, amount_paid, balance_due, payment_status, payment_method, payment_date, due_date, period_start, period_end FROM payments WHERE member_id = ? ORDER BY payment_date DESC, created_at DESC',
          [member.id]
        );
        payments = payRows;
        totalPaid = payRows.reduce((s, p) => s + Number(p.amount_paid || 0), 0);
        totalPending = payRows.reduce((s, p) => s + Number(p.balance_due || 0), 0);
      } catch (payErr) {
        // Ignore if payments table is not initialized yet
      }

      // Check if they are currently checked in (last check-in has null check_out_time)
      const isCheckedIn = checkins.some(c => c.check_out_time === null);

      return res.json({
        isMember: true,
        member,
        daysLeft,
        isCheckedIn,
        checkinCount: checkins.length,
        recentCheckins: checkins,
        payments,
        totalPaid,
        totalPending
      });

    } catch (err) {
      console.error('Get Member Stats Error:', err);
      return res.status(500).json({ message: 'Server error retrieving personal stats' });
    }
  }

  // Owner/Manager Stats (Global)
  try {
    await autoUpdateExpiredMembers();
    const [[totalRes]] = await db.query('SELECT COUNT(*) AS total FROM members');
    const [[activeRes]] = await db.query("SELECT COUNT(*) AS active FROM members WHERE status = 'active'");
    const [[expiringRes]] = await db.query(
      "SELECT COUNT(*) AS expiring FROM members WHERE status = 'active' AND expiry_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)"
    );
    const [[expiredRes]] = await db.query("SELECT COUNT(*) AS expired FROM members WHERE status = 'expired'");
    
    const [[checkinsRes]] = await db.query(
      'SELECT COUNT(DISTINCT member_id) AS checkinsToday FROM checkins WHERE DATE(check_in_time) = CURDATE()'
    );
    const [[insideRes]] = await db.query(
      'SELECT COUNT(*) AS currentlyInside FROM checkins WHERE check_out_time IS NULL'
    );

    const [recentCheckins] = await db.query(
      `SELECT c.id, c.member_id, m.full_name, m.membership_type, u.username AS login_id, c.check_in_time, c.check_out_time,
              TIMESTAMPDIFF(MINUTE, c.check_in_time, COALESCE(c.check_out_time, NOW())) AS duration_minutes
       FROM checkins c 
       JOIN members m ON c.member_id = m.id 
       LEFT JOIN users u ON m.user_id = u.id
       ORDER BY c.check_in_time DESC 
       LIMIT 10`
    );

    let collectedThisMonth = 0;
    let collectedToday = 0;
    let pendingBalance = 0;
    let pendingMembersCount = 0;
    let recentPayments = [];

    try {
      const [[monthPay]] = await db.query(
        `SELECT COALESCE(SUM(amount_paid), 0) AS collectedThisMonth
         FROM payments
         WHERE YEAR(payment_date) = YEAR(CURDATE()) AND MONTH(payment_date) = MONTH(CURDATE())`
      );
      const [[todayPay]] = await db.query(
        'SELECT COALESCE(SUM(amount_paid), 0) AS collectedToday FROM payments WHERE payment_date = CURDATE()'
      );
      const [[pendingPay]] = await db.query(
        'SELECT COALESCE(SUM(balance_due), 0) AS pendingBalance, COUNT(DISTINCT CASE WHEN balance_due > 0 THEN member_id END) AS pendingMembersCount FROM payments'
      );
      const [recentPayRows] = await db.query(
        `SELECT p.id, p.receipt_no, p.member_id, p.plan_name, p.amount_paid, p.balance_due, p.payment_status, p.payment_method, p.payment_date,
                m.full_name, u.username AS login_id
         FROM payments p
         JOIN members m ON p.member_id = m.id
         LEFT JOIN users u ON m.user_id = u.id
         ORDER BY p.payment_date DESC, p.created_at DESC
         LIMIT 6`
      );
      collectedThisMonth = Number(monthPay.collectedThisMonth || 0);
      collectedToday = Number(todayPay.collectedToday || 0);
      pendingBalance = Number(pendingPay.pendingBalance || 0);
      pendingMembersCount = pendingPay.pendingMembersCount || 0;
      recentPayments = recentPayRows;
    } catch (payErr) {
      // Gracefully fallback if payments table hasn't been created yet
    }

    res.json({
      isMember: false,
      totalMembers: totalRes.total || 0,
      activeMembers: activeRes.active || 0,
      expiringSoon: expiringRes.expiring || 0,
      expiredMembers: expiredRes.expired || 0,
      checkinsToday: checkinsRes.checkinsToday || 0,
      currentlyInside: insideRes.currentlyInside || 0,
      collectedThisMonth,
      collectedToday,
      pendingBalance,
      pendingMembersCount,
      recentCheckins: recentCheckins || [],
      recentPayments
    });
  } catch (err) {
    console.error('Get Stats Error:', err);
    res.status(500).json({ message: 'Server error retrieving dashboard stats' });
  }
};
