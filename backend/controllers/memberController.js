const db = require('../config/db');
const bcrypt = require('bcryptjs');

const autoUpdateExpiredMembers = async () => {
  try {
    await db.query("UPDATE members SET status = 'expired' WHERE status = 'active' AND expiry_date < CURDATE()");
  } catch (err) {
    console.error('Error auto-updating expired members:', err);
  }
};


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
        'SELECT m.*, u.username AS login_id, u.password AS password, uc.username AS creator_name, uu.username AS updater_name, (SELECT COUNT(*) FROM checkins c WHERE c.member_id = m.id AND c.check_out_time IS NULL) > 0 AS is_checked_in FROM members m LEFT JOIN users u ON m.user_id = u.id LEFT JOIN users uc ON m.created_by = uc.id LEFT JOIN users uu ON m.updated_by = uu.id WHERE m.user_id = ?',
        [userId]
      );
      return res.json(members);
    } catch (err) {
      console.error('Get My Profile Error:', err);
      return res.status(500).json({ message: 'Server error retrieving your profile' });
    }
  }

  // Otherwise, it is an Owner or Manager - return all
  let query = 'SELECT m.*, u.username AS login_id, u.password AS password, uc.username AS creator_name, uu.username AS updater_name, (SELECT COUNT(*) FROM checkins c WHERE c.member_id = m.id AND c.check_out_time IS NULL) > 0 AS is_checked_in FROM members m LEFT JOIN users u ON m.user_id = u.id LEFT JOIN users uc ON m.created_by = uc.id LEFT JOIN users uu ON m.updated_by = uu.id WHERE 1=1';
  const queryParams = [];

  if (search) {
    query += ' AND (m.full_name LIKE ? OR m.email LIKE ? OR m.phone LIKE ? OR u.username LIKE ?)';
    const searchWildcard = `%${search}%`;
    queryParams.push(searchWildcard, searchWildcard, searchWildcard, searchWildcard);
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
      'SELECT m.*, u.username AS login_id, u.password AS password, uc.username AS creator_name, uu.username AS updater_name, (SELECT COUNT(*) FROM checkins c WHERE c.member_id = m.id AND c.check_out_time IS NULL) > 0 AS is_checked_in FROM members m LEFT JOIN users u ON m.user_id = u.id LEFT JOIN users uc ON m.created_by = uc.id LEFT JOIN users uu ON m.updated_by = uu.id WHERE m.id = ?',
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
// @desc    Create a new gym member (also creates user login record)
// @access  Private (Owner/Manager only)
exports.createMember = async (req, res) => {
  const { full_name, email, phone, status, join_date, expiry_date, membership_type, password } = req.body;

  if (!full_name || !phone || !join_date || !expiry_date || !membership_type) {
    return res.status(400).json({ message: 'Please enter all required fields' });
  }

  // Database Connection Pool Transaction simulation
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    // 1. Check for duplicate phone or email in members table
    const [existingMembers] = await connection.query(
      'SELECT * FROM members WHERE phone = ? OR (email = ? AND email IS NOT NULL AND email != "")',
      [phone, email]
    );

    if (existingMembers.length > 0) {
      await connection.rollback();
      return res.status(400).json({ 
        message: 'Duplicate data: Phone number or email address is already registered to another member' 
      });
    }

    // 2. Generate unique login ID (ordered username, e.g., MEM1001, MEM1002)
    const [[maxIdResult]] = await connection.query("SELECT MAX(id) as maxId FROM users");
    const nextId = (maxIdResult.maxId || 0) + 1;
    const username = `MEM${1000 + nextId}`;

    const memberPassword = password || 'member123';

    // 3. Create user record (storing plain text password as requested)
    const [userResult] = await connection.query(
      'INSERT INTO users (username, password, email, role) VALUES (?, ?, ?, ?)',
      [username, memberPassword, email || null, 'member']
    );
    const newUserId = userResult.insertId;

    // 4. Create member record
    const [memberResult] = await connection.query(
      'INSERT INTO members (user_id, full_name, email, phone, status, join_date, expiry_date, membership_type, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [newUserId, full_name, email || null, phone, status || 'active', join_date, expiry_date, membership_type, req.user.id]
    );

    await connection.commit();

    res.status(201).json({
      id: memberResult.insertId,
      user_id: newUserId,
      login_id: username,
      full_name,
      email,
      phone,
      status: status || 'active',
      join_date,
      expiry_date,
      membership_type
    });

  } catch (err) {
    await connection.rollback();
    console.error('Create Member Transaction Error:', err);
    res.status(500).json({ message: 'Server error creating member and login user' });
  } finally {
    connection.release();
  }
};

// @route   PUT /api/members/:id
// @desc    Update an existing member's info (and synced user login)
// @access  Private (Owner/Manager only)
exports.updateMember = async (req, res) => {
  const memberId = req.params.id;
  const { full_name, email, phone, status, join_date, expiry_date, membership_type, password } = req.body;

  if (!full_name || !phone || !join_date || !expiry_date || !membership_type) {
    return res.status(400).json({ message: 'Please enter all required fields' });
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

    // Check for duplicate phone or email in members table (excluding this member)
    const [existingMembers] = await connection.query(
      'SELECT * FROM members WHERE (phone = ? OR (email = ? AND email IS NOT NULL AND email != "")) AND id != ?',
      [phone, email, memberId]
    );

    if (existingMembers.length > 0) {
      await connection.rollback();
      return res.status(400).json({ 
        message: 'Duplicate data: Phone number or email address is already registered to another member' 
      });
    }

    // 1. Update the linked user email/password if user exists
    if (member.user_id) {
      if (password) {
        await connection.query(
          'UPDATE users SET email = ?, password = ? WHERE id = ?',
          [email || null, password, member.user_id]
        );
      } else {
        await connection.query(
          'UPDATE users SET email = ? WHERE id = ?',
          [email || null, member.user_id]
        );
      }
    }

    // 2. Update member details
    await connection.query(
      'UPDATE members SET full_name = ?, email = ?, phone = ?, status = ?, join_date = ?, expiry_date = ?, membership_type = ?, updated_by = ? WHERE id = ?',
      [full_name, email || null, phone, status, join_date, expiry_date, membership_type, req.user.id, memberId]
    );

    await connection.commit();

    res.json({
      id: memberId,
      user_id: member.user_id,
      full_name,
      email,
      phone,
      status,
      join_date,
      expiry_date,
      membership_type
    });
  } catch (err) {
    await connection.rollback();
    console.error('Update Member Error:', err);
    res.status(500).json({ message: 'Server error updating member details' });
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

    // Delete linked user login account if it exists
    if (member.user_id) {
      await connection.query('DELETE FROM users WHERE id = ?', [member.user_id]);
    }

    await connection.commit();

    res.json({ message: 'Member and user login removed successfully', id: memberId });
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

    if (member.status !== 'active') {
      return res.status(400).json({ message: `Cannot check in. Member status is currently: ${member.status}` });
    }

    // Check if membership has expired
    const today = new Date();
    const expiry = new Date(member.expiry_date);
    if (expiry < today) {
      await db.query("UPDATE members SET status = 'expired' WHERE id = ?", [memberId]);
      return res.status(400).json({ message: 'Cannot check in. Membership has expired!' });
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
    await db.query('INSERT INTO checkins (member_id) VALUES (?)', [memberId]);
    res.json({ message: 'Check-in recorded successfully', memberId, check_in_time: new Date() });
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
      const today = new Date();
      const expiry = new Date(member.expiry_date);
      
      // Calculate remaining days
      let daysLeft = 0;
      if (expiry > today) {
        const diffTime = Math.abs(expiry - today);
        daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      }

      // Get count and recent list of checkins
      const [checkins] = await db.query(
        'SELECT id, check_in_time, check_out_time FROM checkins WHERE member_id = ? ORDER BY check_in_time DESC',
        [member.id]
      );

      // Check if they are currently checked in (last check-in has null check_out_time)
      const isCheckedIn = checkins.some(c => c.check_out_time === null);

      return res.json({
        isMember: true,
        member,
        daysLeft,
        isCheckedIn,
        checkinCount: checkins.length,
        recentCheckins: checkins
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

    const [recentCheckins] = await db.query(
      `SELECT c.id, c.member_id, m.full_name, m.membership_type, c.check_in_time, c.check_out_time 
       FROM checkins c 
       JOIN members m ON c.member_id = m.id 
       ORDER BY c.check_in_time DESC 
       LIMIT 10`
    );

    res.json({
      isMember: false,
      totalMembers: totalRes.total || 0,
      activeMembers: activeRes.active || 0,
      expiringSoon: expiringRes.expiring || 0,
      expiredMembers: expiredRes.expired || 0,
      checkinsToday: checkinsRes.checkinsToday || 0,
      recentCheckins: recentCheckins || []
    });
  } catch (err) {
    console.error('Get Stats Error:', err);
    res.status(500).json({ message: 'Server error retrieving dashboard stats' });
  }
};
