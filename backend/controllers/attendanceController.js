const db = require('../config/db');
const { evaluateAccess } = require('../utils/accessControl');
const { restrictUserNow } = require('../services/zkDeviceService');

const toDateStr = (d) => {
  const date = new Date(d);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const escapeCsv = (val) => {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const autoUpdateExpiredMembers = async () => {
  try {
    await db.query("UPDATE members SET status = 'expired' WHERE status = 'active' AND expiry_date < CURDATE()");
  } catch (err) {
    console.error('Error auto-updating expired members:', err);
  }
};

// @route   GET /api/attendance/summary
// @desc    Live floor and daily attendance KPIs
// @access  Private (Owner/Manager)
exports.getAttendanceSummary = async (req, res) => {
  try {
    await autoUpdateExpiredMembers();

    const [[insideRes]] = await db.query(
      'SELECT COUNT(*) AS currentlyInside FROM checkins WHERE check_out_time IS NULL'
    );
    const [[todayTotalRes]] = await db.query(
      'SELECT COUNT(*) AS totalCheckinsToday, COUNT(DISTINCT member_id) AS uniqueMembersToday FROM checkins WHERE DATE(check_in_time) = CURDATE()'
    );
    const [[avgRes]] = await db.query(
      `SELECT ROUND(AVG(TIMESTAMPDIFF(MINUTE, check_in_time, check_out_time))) AS avgDurationMinutes
       FROM checkins
       WHERE DATE(check_in_time) = CURDATE() AND check_out_time IS NOT NULL`
    );
    const [[peakRes]] = await db.query(
      `SELECT HOUR(check_in_time) AS peakHour, COUNT(*) AS visits
       FROM checkins
       WHERE DATE(check_in_time) = CURDATE()
       GROUP BY HOUR(check_in_time)
       ORDER BY visits DESC
       LIMIT 1`
    );
    const [[activeMembersRes]] = await db.query(
      "SELECT COUNT(*) AS activeMembers FROM members WHERE status = 'active'"
    );
    const [[thisMonthRes]] = await db.query(
      `SELECT COUNT(*) AS totalThisMonth, COUNT(DISTINCT member_id) AS uniqueThisMonth
       FROM checkins
       WHERE YEAR(check_in_time) = YEAR(CURDATE()) AND MONTH(check_in_time) = MONTH(CURDATE())`
    );

    const activeMembers = activeMembersRes.activeMembers || 0;
    const uniqueMembersToday = todayTotalRes.uniqueMembersToday || 0;
    const attendanceRateToday = activeMembers > 0 ? Math.round((uniqueMembersToday / activeMembers) * 100) : 0;

    res.json({
      currentlyInside: insideRes.currentlyInside || 0,
      totalCheckinsToday: todayTotalRes.totalCheckinsToday || 0,
      uniqueMembersToday,
      avgDurationMinutesToday: avgRes.avgDurationMinutes || 0,
      peakHourToday: peakRes ? peakRes.peakHour : null,
      peakHourVisits: peakRes ? peakRes.visits : 0,
      activeMembers,
      attendanceRateToday,
      totalThisMonth: thisMonthRes.totalThisMonth || 0,
      uniqueThisMonth: thisMonthRes.uniqueThisMonth || 0
    });
  } catch (err) {
    console.error('Get Attendance Summary Error:', err);
    res.status(500).json({ message: 'Server error retrieving attendance summary' });
  }
};

// @route   GET /api/attendance/active
// @desc    Members currently checked in (live floor board)
// @access  Private (Owner/Manager)
exports.getCurrentlyInside = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT
         c.id AS checkin_id,
         c.member_id,
         c.check_in_time,
         c.source,
         c.device_id,
         c.notes,
         TIMESTAMPDIFF(MINUTE, c.check_in_time, NOW()) AS elapsed_minutes,
         m.full_name,
         m.phone,
         m.membership_type,
         m.biometric_id,
         m.status AS member_status,
         m.expiry_date,
         COALESCE(m.member_code, u.username) AS login_id,
         uc.username AS recorded_by_name,
         COALESCE((SELECT SUM(p.balance_due) FROM payments p WHERE p.member_id = m.id), 0) AS pending_balance
       FROM checkins c
       JOIN members m ON c.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       LEFT JOIN users uc ON c.recorded_by = uc.id
       WHERE c.check_out_time IS NULL
       ORDER BY c.check_in_time ASC`
    );
    res.json(rows);
  } catch (err) {
    console.error('Get Currently Inside Error:', err);
    res.status(500).json({ message: 'Server error retrieving active floor members' });
  }
};

// @route   GET /api/attendance/logs
// @desc    Paginated, filterable attendance history
// @access  Private (Owner/Manager)
exports.getAttendanceLogs = async (req, res) => {
  try {
    const {
      search = '',
      status = '',
      membership_type = '',
      from = '',
      to = '',
      page = 1,
      limit = 20
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    let where = ' WHERE 1=1';
    const params = [];

    if (search) {
      where += ' AND (m.full_name LIKE ? OR m.phone LIKE ? OR m.member_code LIKE ? OR m.biometric_id LIKE ? OR u.username LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }

    if (status === 'inside') {
      where += ' AND c.check_out_time IS NULL';
    } else if (status === 'completed') {
      where += ' AND c.check_out_time IS NOT NULL';
    }

    if (membership_type) {
      where += ' AND m.membership_type = ?';
      params.push(membership_type);
    }

    if (from) {
      where += ' AND DATE(c.check_in_time) >= ?';
      params.push(from);
    }

    if (to) {
      where += ' AND DATE(c.check_in_time) <= ?';
      params.push(to);
    }

    const [[countRes]] = await db.query(
      `SELECT COUNT(*) AS total
       FROM checkins c
       JOIN members m ON c.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       ${where}`,
      params
    );

    const [logs] = await db.query(
      `SELECT
         c.id,
         c.member_id,
         c.check_in_time,
         c.check_out_time,
         c.source,
         c.device_id,
         c.notes,
         TIMESTAMPDIFF(MINUTE, c.check_in_time, COALESCE(c.check_out_time, NOW())) AS duration_minutes,
         m.full_name,
         m.phone,
         m.membership_type,
         m.biometric_id,
         m.status AS member_status,
         COALESCE(m.member_code, u.username) AS login_id,
         uc.username AS recorded_by_name
       FROM checkins c
       JOIN members m ON c.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       LEFT JOIN users uc ON c.recorded_by = uc.id
       ${where}
       ORDER BY c.check_in_time DESC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    const total = countRes.total || 0;
    res.json({
      logs,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(1, Math.ceil(total / limitNum))
      }
    });
  } catch (err) {
    console.error('Get Attendance Logs Error:', err);
    res.status(500).json({ message: 'Server error retrieving attendance logs' });
  }
};

// @route   GET /api/attendance/report
// @desc    Member-wise attendance report (for tracking 100+ members)
// @access  Private (Owner/Manager)
exports.getAttendanceReport = async (req, res) => {
  try {
    const {
      search = '',
      from = '',
      to = '',
      page = 1,
      limit = 25
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 25));
    const offset = (pageNum - 1) * limitNum;

    const dateConditions = [];
    const dateParams = [];
    if (from) {
      dateConditions.push('DATE(c.check_in_time) >= ?');
      dateParams.push(from);
    }
    if (to) {
      dateConditions.push('DATE(c.check_in_time) <= ?');
      dateParams.push(to);
    }
    const joinDateSql = dateConditions.length > 0 ? `AND ${dateConditions.join(' AND ')}` : '';

    let where = ' WHERE 1=1';
    const whereParams = [];
    if (search) {
      where += ' AND (m.full_name LIKE ? OR m.phone LIKE ? OR u.username LIKE ?)';
      const like = `%${search}%`;
      whereParams.push(like, like, like);
    }

    const [[countRes]] = await db.query(
      `SELECT COUNT(*) AS total
       FROM members m
       LEFT JOIN users u ON m.user_id = u.id
       ${where}`,
      whereParams
    );

    const [rows] = await db.query(
      `SELECT
         m.id AS member_id,
         m.full_name,
         m.phone,
         m.membership_type,
         m.status AS member_status,
         m.expiry_date,
         u.username AS login_id,
         COUNT(c.id) AS total_visits,
         COUNT(DISTINCT DATE(c.check_in_time)) AS days_attended,
         ROUND(AVG(CASE WHEN c.check_out_time IS NOT NULL THEN TIMESTAMPDIFF(MINUTE, c.check_in_time, c.check_out_time) END)) AS avg_duration_minutes,
         MAX(c.check_in_time) AS last_check_in,
         (SELECT COUNT(*) FROM checkins c2 WHERE c2.member_id = m.id AND c2.check_out_time IS NULL) > 0 AS is_checked_in
       FROM members m
       LEFT JOIN users u ON m.user_id = u.id
       LEFT JOIN checkins c ON c.member_id = m.id ${joinDateSql}
       ${where}
       GROUP BY m.id, m.full_name, m.phone, m.membership_type, m.status, m.expiry_date, u.username
       ORDER BY total_visits DESC, m.full_name ASC
       LIMIT ? OFFSET ?`,
      [...dateParams, ...whereParams, limitNum, offset]
    );

    const total = countRes.total || 0;
    res.json({
      report: rows,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(1, Math.ceil(total / limitNum))
      }
    });
  } catch (err) {
    console.error('Get Attendance Report Error:', err);
    res.status(500).json({ message: 'Server error retrieving attendance report' });
  }
};

// @route   POST /api/attendance/check-in
// @desc    Quick front-desk check-in by member_id OR login_id/phone query
// @access  Private (Owner/Manager)
exports.quickCheckIn = async (req, res) => {
  const { member_id, query, notes } = req.body;

  if (!member_id && !query) {
    return res.status(400).json({ message: 'Please provide a member ID, Login ID, or phone number' });
  }

  try {
    await autoUpdateExpiredMembers();

    let members;
    if (member_id) {
      [members] = await db.query(
        'SELECT m.*, u.username AS login_id FROM members m LEFT JOIN users u ON m.user_id = u.id WHERE m.id = ?',
        [member_id]
      );
    } else {
      const trimmed = String(query).trim();
      [members] = await db.query(
        `SELECT m.*, u.username AS login_id
         FROM members m
         LEFT JOIN users u ON m.user_id = u.id
         WHERE u.username = ? OR m.phone = ?
         LIMIT 1`,
        [trimmed, trimmed]
      );
    }

    if (members.length === 0) {
      return res.status(404).json({ message: 'Member not found' });
    }

    const member = members[0];
    const access = evaluateAccess(member.expiry_date);

    if (access.state !== 'active' && member.status === 'active') {
      await db.query("UPDATE members SET status = 'expired' WHERE id = ?", [member.id]);
    }

    if (!access.allowed) {
      if (member.biometric_id && !member.access_restricted) {
        restrictUserNow({ member_id: member.id, biometric_id: member.biometric_id }).catch(() => {});
      }
      return res.status(400).json({ message: `${member.full_name}: ${access.message}`, restricted: true });
    }

    const [activeCheckins] = await db.query(
      'SELECT id, check_in_time FROM checkins WHERE member_id = ? AND check_out_time IS NULL',
      [member.id]
    );
    if (activeCheckins.length > 0) {
      return res.status(400).json({ message: `${member.full_name} is already checked in.` });
    }

    const combinedNotes = access.state === 'grace'
      ? [notes, `[${access.message}]`].filter(Boolean).join(' ')
      : (notes || null);

    const [result] = await db.query(
      'INSERT INTO checkins (member_id, notes, recorded_by) VALUES (?, ?, ?)',
      [member.id, combinedNotes, req.user.id]
    );

    res.status(201).json({
      message: access.state === 'grace'
        ? `${member.full_name} checked in (Grace Period: ${access.graceDaysLeft} day(s) left)`
        : `${member.full_name} checked in successfully`,
      grace_period: access.state === 'grace',
      warning: access.state === 'grace' ? access.message : null,
      checkin_id: result.insertId,
      member_id: member.id,
      full_name: member.full_name,
      login_id: member.login_id,
      check_in_time: new Date()
    });
  } catch (err) {
    console.error('Quick Check-in Error:', err);
    res.status(500).json({ message: 'Server error recording check-in' });
  }
};

// @route   POST /api/attendance/check-out
// @desc    Quick front-desk check-out by checkin_id or member_id
// @access  Private (Owner/Manager)
exports.quickCheckOut = async (req, res) => {
  const { checkin_id, member_id } = req.body;

  if (!checkin_id && !member_id) {
    return res.status(400).json({ message: 'Please provide a checkin_id or member_id' });
  }

  try {
    let rows;
    if (checkin_id) {
      [rows] = await db.query(
        `SELECT c.*, m.full_name
         FROM checkins c
         JOIN members m ON c.member_id = m.id
         WHERE c.id = ? AND c.check_out_time IS NULL`,
        [checkin_id]
      );
    } else {
      [rows] = await db.query(
        `SELECT c.*, m.full_name
         FROM checkins c
         JOIN members m ON c.member_id = m.id
         WHERE c.member_id = ? AND c.check_out_time IS NULL
         ORDER BY c.check_in_time DESC LIMIT 1`,
        [member_id]
      );
    }

    if (rows.length === 0) {
      return res.status(404).json({ message: 'No active check-in found to check out' });
    }

    const active = rows[0];
    await db.query('UPDATE checkins SET check_out_time = CURRENT_TIMESTAMP WHERE id = ?', [active.id]);

    const [[updated]] = await db.query(
      'SELECT check_in_time, check_out_time, TIMESTAMPDIFF(MINUTE, check_in_time, check_out_time) AS duration_minutes FROM checkins WHERE id = ?',
      [active.id]
    );

    res.json({
      message: `${active.full_name} checked out successfully`,
      checkin_id: active.id,
      member_id: active.member_id,
      full_name: active.full_name,
      duration_minutes: updated ? updated.duration_minutes : 0,
      check_out_time: updated ? updated.check_out_time : new Date()
    });
  } catch (err) {
    console.error('Quick Check-out Error:', err);
    res.status(500).json({ message: 'Server error recording check-out' });
  }
};

// @route   POST /api/attendance/bulk-checkout
// @desc    End-of-day bulk check-out for all currently checked-in members
// @access  Private (Owner/Manager)
exports.bulkCheckOutAll = async (req, res) => {
  try {
    const [result] = await db.query(
      'UPDATE checkins SET check_out_time = CURRENT_TIMESTAMP WHERE check_out_time IS NULL'
    );
    res.json({
      message: `Checked out ${result.affectedRows} active member(s)`,
      affected: result.affectedRows
    });
  } catch (err) {
    console.error('Bulk Checkout Error:', err);
    res.status(500).json({ message: 'Server error performing bulk check-out' });
  }
};

// @route   GET /api/attendance/export
// @desc    Export filtered attendance logs as CSV
// @access  Private (Owner/Manager)
exports.exportAttendanceCsv = async (req, res) => {
  try {
    const { search = '', status = '', membership_type = '', from = '', to = '' } = req.query;
    let where = ' WHERE 1=1';
    const params = [];

    if (search) {
      where += ' AND (m.full_name LIKE ? OR m.phone LIKE ? OR m.member_code LIKE ? OR m.biometric_id LIKE ? OR u.username LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }
    if (status === 'inside') where += ' AND c.check_out_time IS NULL';
    if (status === 'completed') where += ' AND c.check_out_time IS NOT NULL';
    if (membership_type) {
      where += ' AND m.membership_type = ?';
      params.push(membership_type);
    }
    if (from) {
      where += ' AND DATE(c.check_in_time) >= ?';
      params.push(from);
    }
    if (to) {
      where += ' AND DATE(c.check_in_time) <= ?';
      params.push(to);
    }

    const [rows] = await db.query(
      `SELECT
         u.username AS login_id,
         m.full_name,
         m.phone,
         m.membership_type,
         c.check_in_time,
         c.check_out_time,
         TIMESTAMPDIFF(MINUTE, c.check_in_time, COALESCE(c.check_out_time, NOW())) AS duration_minutes,
         c.notes
       FROM checkins c
       JOIN members m ON c.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       ${where}
       ORDER BY c.check_in_time DESC`,
      params
    );

    const headers = ['Login ID', 'Member Name', 'Phone', 'Plan', 'Check In', 'Check Out', 'Duration (min)', 'Status', 'Notes'];
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push([
        escapeCsv(r.login_id || ''),
        escapeCsv(r.full_name),
        escapeCsv(r.phone),
        escapeCsv(r.membership_type),
        escapeCsv(r.check_in_time ? new Date(r.check_in_time).toISOString() : ''),
        escapeCsv(r.check_out_time ? new Date(r.check_out_time).toISOString() : ''),
        escapeCsv(r.duration_minutes ?? 0),
        escapeCsv(r.check_out_time ? 'Completed' : 'Inside'),
        escapeCsv(r.notes || '')
      ].join(','));
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="attendance_report_${toDateStr(new Date())}.csv"`);
    res.send(lines.join('\n'));
  } catch (err) {
    console.error('Export Attendance CSV Error:', err);
    res.status(500).json({ message: 'Server error exporting attendance CSV' });
  }
};
