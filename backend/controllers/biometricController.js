const crypto = require('crypto');
const db = require('../config/db');
const { queueUserUpsert, getRecentCommands } = require('../services/admsCommandService');
const { pushUserNow, restrictUserNow } = require('../services/zkDeviceService');
const { evaluateAccess } = require('../utils/accessControl');

const DUPLICATE_WINDOW_MINUTES = 2;

const toMysqlDateTime = (input) => {
  const d = input ? new Date(input) : new Date();
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hrs = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  const secs = String(d.getSeconds()).padStart(2, '0');
  return `${year}-${month}-${day} ${hrs}:${mins}:${secs}`;
};

const toDateOnly = (dateTimeStr) => String(dateTimeStr).slice(0, 10);

const findMemberByBiometric = async (bioId) => {
  const trimmed = String(bioId || '').trim();
  if (!trimmed) return null;
  const [rows] = await db.query(
    `SELECT m.*, COALESCE(m.member_code, u.username) AS display_code
     FROM members m
     LEFT JOIN users u ON m.user_id = u.id
     WHERE m.biometric_id = ? OR m.member_code = ? OR u.username = ? OR m.phone = ?
     LIMIT 1`,
    [trimmed, trimmed, trimmed, trimmed]
  );
  return rows.length > 0 ? rows[0] : null;
};

/**
 * Core automatic attendance calculation engine for biometric punches.
 * Handles:
 *  - Member matching by biometric_id (or fallback member_code / phone)
 *  - Double-tap duplicate debounce (within 2 minutes)
 *  - Expiry validation
 *  - Automatic IN / OUT toggle with duration calculation
 *  - Auto-closing stale open check-ins from previous days
 */
const processBiometricPunch = async ({
  biometric_id,
  punch_time,
  device_id = 'DEV-MAIN-001',
  punch_type = 'auto',
  source = 'biometric',
  raw_payload = null
}) => {
  const bioStr = String(biometric_id || '').trim();
  const dtStr = toMysqlDateTime(punch_time) || toMysqlDateTime(new Date());
  const punchDate = toDateOnly(dtStr);
  const normalizedType = ['in', 'out', 'auto'].includes(String(punch_type).toLowerCase())
    ? String(punch_type).toLowerCase()
    : 'auto';

  if (!bioStr) {
    return { ok: false, status: 'error', message: 'Missing biometric_id in punch payload' };
  }

  const member = await findMemberByBiometric(bioStr);
  if (!member) {
    await db.query(
      `INSERT INTO biometric_logs (device_id, biometric_id, member_id, punch_time, punch_type, status, message, raw_payload)
       VALUES (?, ?, NULL, ?, ?, 'unmatched', ?, ?)`,
      [device_id, bioStr, dtStr, normalizedType, `No member linked to Biometric ID "${bioStr}"`, raw_payload ? JSON.stringify(raw_payload).slice(0, 1000) : null]
    );
    return {
      ok: false,
      status: 'unmatched',
      biometric_id: bioStr,
      punch_time: dtStr,
      message: `No member linked to Biometric ID "${bioStr}"`
    };
  }

  // Check duplicate tap within DUPLICATE_WINDOW_MINUTES
  const [recentPunches] = await db.query(
    `SELECT id, punch_time, status FROM biometric_logs
     WHERE member_id = ?
       AND status IN ('checked_in', 'checked_out')
       AND ABS(TIMESTAMPDIFF(SECOND, punch_time, ?)) < ?
     ORDER BY punch_time DESC
     LIMIT 1`,
    [member.id, dtStr, DUPLICATE_WINDOW_MINUTES * 60]
  );

  if (recentPunches.length > 0) {
    const msg = `Duplicate scan ignored (already scanned within ${DUPLICATE_WINDOW_MINUTES} min)`;
    await db.query(
      `INSERT INTO biometric_logs (device_id, biometric_id, member_id, punch_time, punch_type, status, message, raw_payload)
       VALUES (?, ?, ?, ?, ?, 'ignored_duplicate', ?, ?)`,
      [device_id, bioStr, member.id, dtStr, normalizedType, msg, raw_payload ? JSON.stringify(raw_payload).slice(0, 1000) : null]
    );
    return {
      ok: true,
      status: 'ignored_duplicate',
      member_id: member.id,
      full_name: member.full_name,
      biometric_id: bioStr,
      punch_time: dtStr,
      message: msg
    };
  }

  // Check membership expiry with 5-day grace period against punch date
  const access = evaluateAccess(member.expiry_date, punchDate);
  if (access.state !== 'active' && member.status === 'active') {
    await db.query("UPDATE members SET status = 'expired' WHERE id = ?", [member.id]);
  }

  if (!access.allowed) {
    const msg = access.message;
    await db.query(
      `INSERT INTO biometric_logs (device_id, biometric_id, member_id, punch_time, punch_type, status, message, raw_payload)
       VALUES (?, ?, ?, ?, ?, 'expired', ?, ?)`,
      [device_id, bioStr, member.id, dtStr, normalizedType, msg, raw_payload ? JSON.stringify(raw_payload).slice(0, 1000) : null]
    );
    // Always enforce removal on the physical machine (catches fingerprints newly enrolled while already restricted)
    restrictUserNow({ member_id: member.id, biometric_id: bioStr, full_name: member.full_name }).catch(() => {});
    return {
      ok: false,
      status: 'expired',
      restricted: true,
      member_id: member.id,
      full_name: member.full_name,
      biometric_id: bioStr,
      punch_time: dtStr,
      message: msg
    };
  }

  const graceNote = access.state === 'grace' ? ` [${access.message}]` : '';

  // Inspect latest open check-in
  const [openRows] = await db.query(
    'SELECT * FROM checkins WHERE member_id = ? AND check_out_time IS NULL ORDER BY check_in_time DESC LIMIT 1',
    [member.id]
  );

  const openSession = openRows.length > 0 ? openRows[0] : null;
  const openSessionDate = openSession ? toMysqlDateTime(openSession.check_in_time).slice(0, 10) : null;

  // Determine whether this punch is CHECK IN or CHECK OUT
  let action = 'in';
  if (normalizedType === 'out') {
    action = 'out';
  } else if (normalizedType === 'in') {
    action = 'in';
  } else {
    // Auto mode: check-out ONLY if open session is on the same calendar date
    action = openSession && openSessionDate === punchDate ? 'out' : 'in';
  }

  if (action === 'out' && openSession) {
    await db.query(
      'UPDATE checkins SET check_out_time = ?, notes = COALESCE(notes, ?) WHERE id = ?',
      [dtStr, `Biometric checkout (${device_id})`, openSession.id]
    );
    const [[durRow]] = await db.query(
      'SELECT TIMESTAMPDIFF(MINUTE, check_in_time, check_out_time) AS duration_minutes FROM checkins WHERE id = ?',
      [openSession.id]
    );
    const duration = Math.max(0, durRow ? durRow.duration_minutes : 0);
    const msg = `${member.full_name} auto checked-out (${duration} min workout)`;

    await db.query(
      `INSERT INTO biometric_logs (device_id, biometric_id, member_id, punch_time, punch_type, status, message, raw_payload)
       VALUES (?, ?, ?, ?, ?, 'checked_out', ?, ?)`,
      [device_id, bioStr, member.id, dtStr, normalizedType, msg, raw_payload ? JSON.stringify(raw_payload).slice(0, 1000) : null]
    );

    return {
      ok: true,
      status: 'checked_out',
      member_id: member.id,
      full_name: member.full_name,
      biometric_id: bioStr,
      punch_time: dtStr,
      duration_minutes: duration,
      message: msg
    };
  }

  // If checking in while a stale open session from a previous day exists, auto-close it cleanly
  if (openSession && openSessionDate !== punchDate) {
    await db.query(
      "UPDATE checkins SET check_out_time = CONCAT(DATE(check_in_time), ' 23:59:59'), notes = CONCAT(COALESCE(notes, ''), ' [Auto-closed]') WHERE id = ?",
      [openSession.id]
    );
  }

  await db.query(
    'INSERT INTO checkins (member_id, check_in_time, source, device_id, notes) VALUES (?, ?, ?, ?, ?)',
    [member.id, dtStr, source, device_id, source === 'import' ? 'Imported biometric log' : `Biometric scan (${device_id})${graceNote}`]
  );

  const msg = `${member.full_name} auto checked-in${graceNote}`;
  await db.query(
    `INSERT INTO biometric_logs (device_id, biometric_id, member_id, punch_time, punch_type, status, message, raw_payload)
     VALUES (?, ?, ?, ?, ?, 'checked_in', ?, ?)`,
    [device_id, bioStr, member.id, dtStr, normalizedType, msg, raw_payload ? JSON.stringify(raw_payload).slice(0, 1000) : null]
  );

  return {
    ok: true,
    status: 'checked_in',
    grace_period: access.state === 'grace',
    grace_days_left: access.state === 'grace' ? access.graceDaysLeft : null,
    member_id: member.id,
    full_name: member.full_name,
    biometric_id: bioStr,
    punch_time: dtStr,
    message: msg
  };
};

// Normalize incoming punch object from different biometric vendors (ZKTeco, eSSL, Hikvision, custom scripts)
const normalizePunchItem = (item) => ({
  biometric_id: item.biometric_id || item.enroll_id || item.user_id || item.pin || item.emp_code || item.employee_id,
  punch_time: item.punch_time || item.timestamp || item.time || item.check_time || new Date().toISOString(),
  punch_type: item.punch_type || item.mode || 'auto'
});

// @route   POST /api/attendance/biometric/punch
// @desc    Public webhook endpoint for real-time biometric machines / local sync bridge
// @access  API Key (x-api-key header, query ?api_key=, or body api_key)
exports.receiveBiometricPunch = async (req, res) => {
  try {
    const apiKey = req.headers['x-api-key'] || req.query.api_key || req.body?.api_key;
    if (!apiKey) {
      return res.status(401).json({ message: 'Missing biometric device API key (x-api-key header)' });
    }

    const [devices] = await db.query(
      'SELECT * FROM biometric_devices WHERE api_key = ? AND is_active = 1 LIMIT 1',
      [apiKey]
    );
    if (devices.length === 0) {
      return res.status(403).json({ message: 'Invalid or inactive biometric device API key' });
    }

    const device = devices[0];
    await db.query('UPDATE biometric_devices SET last_sync_at = NOW() WHERE id = ?', [device.id]);

    // Support both single punch object and batch array { punches: [...] }
    const rawList = Array.isArray(req.body?.punches)
      ? req.body.punches
      : Array.isArray(req.body)
        ? req.body
        : [req.body];

    // Sort chronologically for accurate IN/OUT calculation
    const sorted = rawList
      .map((raw) => ({ raw, norm: normalizePunchItem(raw) }))
      .sort((a, b) => new Date(a.norm.punch_time) - new Date(b.norm.punch_time));

    const results = [];
    for (const item of sorted) {
      const outcome = await processBiometricPunch({
        biometric_id: item.norm.biometric_id,
        punch_time: item.norm.punch_time,
        device_id: device.serial_number,
        punch_type: item.norm.punch_type,
        source: 'biometric',
        raw_payload: item.raw
      });
      results.push(outcome);
    }

    if (results.length === 1) {
      return res.status(results[0].ok ? 200 : 400).json(results[0]);
    }

    res.json({
      message: `Processed ${results.length} biometric punch(es)`,
      summary: {
        total: results.length,
        checked_in: results.filter((r) => r.status === 'checked_in').length,
        checked_out: results.filter((r) => r.status === 'checked_out').length,
        duplicates: results.filter((r) => r.status === 'ignored_duplicate').length,
        unmatched: results.filter((r) => r.status === 'unmatched').length,
        expired: results.filter((r) => r.status === 'expired').length
      },
      results
    });
  } catch (err) {
    console.error('Biometric Punch Error:', err);
    res.status(500).json({ message: 'Server error processing biometric punch' });
  }
};

// @route   POST /api/attendance/biometric/simulate
// @desc    Simulate a biometric scan from the Admin/Manager UI to test auto IN/OUT calculation
// @access  Private (Owner/Manager)
exports.simulateBiometricPunch = async (req, res) => {
  try {
    const { biometric_id, punch_time, punch_type = 'auto', device_id = 'SIMULATOR' } = req.body;
    if (!biometric_id) {
      return res.status(400).json({ message: 'Please enter or select a Biometric ID / Member' });
    }

    const outcome = await processBiometricPunch({
      biometric_id,
      punch_time: punch_time || new Date().toISOString(),
      device_id,
      punch_type,
      source: 'biometric',
      raw_payload: { simulatedBy: req.user.username }
    });

    res.status(outcome.ok ? 200 : 400).json(outcome);
  } catch (err) {
    console.error('Simulate Biometric Punch Error:', err);
    res.status(500).json({ message: 'Server error simulating biometric punch' });
  }
};

// @route   POST /api/attendance/biometric/import
// @desc    Import USB/CSV log rows exported from biometric machine and auto-calculate attendance
// @access  Private (Owner/Manager)
exports.importBiometricLogs = async (req, res) => {
  try {
    const { punches = [], device_id = 'CSV-IMPORT' } = req.body;
    if (!Array.isArray(punches) || punches.length === 0) {
      return res.status(400).json({ message: 'No punch records provided for import' });
    }

    const sorted = punches
      .map((raw) => ({ raw, norm: normalizePunchItem(raw) }))
      .filter((item) => item.norm.biometric_id && item.norm.punch_time)
      .sort((a, b) => new Date(a.norm.punch_time) - new Date(b.norm.punch_time));

    const results = [];
    for (const item of sorted) {
      const outcome = await processBiometricPunch({
        biometric_id: item.norm.biometric_id,
        punch_time: item.norm.punch_time,
        device_id,
        punch_type: item.norm.punch_type,
        source: 'import',
        raw_payload: item.raw
      });
      results.push(outcome);
    }

    res.json({
      message: `Imported ${results.length} punch(es) and auto-calculated attendance`,
      summary: {
        total: results.length,
        checked_in: results.filter((r) => r.status === 'checked_in').length,
        checked_out: results.filter((r) => r.status === 'checked_out').length,
        duplicates: results.filter((r) => r.status === 'ignored_duplicate').length,
        unmatched: results.filter((r) => r.status === 'unmatched').length,
        expired: results.filter((r) => r.status === 'expired').length
      },
      results: results.slice(0, 100)
    });
  } catch (err) {
    console.error('Import Biometric Logs Error:', err);
    res.status(500).json({ message: 'Server error importing biometric logs' });
  }
};

// @route   GET /api/attendance/biometric/devices
// @desc    List configured biometric devices
// @access  Private (Owner/Manager)
exports.getBiometricDevices = async (req, res) => {
  try {
    const [devices] = await db.query('SELECT * FROM biometric_devices ORDER BY created_at DESC');
    res.json(devices);
  } catch (err) {
    console.error('Get Biometric Devices Error:', err);
    res.status(500).json({ message: 'Server error retrieving biometric devices' });
  }
};

// @route   POST /api/attendance/biometric/devices
// @desc    Register a new biometric device
// @access  Private (Owner only)
exports.createBiometricDevice = async (req, res) => {
  const { device_name, serial_number, location } = req.body;
  if (!device_name || !serial_number) {
    return res.status(400).json({ message: 'Device name and serial number are required' });
  }
  try {
    const apiKey = `bio_${crypto.randomBytes(16).toString('hex')}`;
    const [result] = await db.query(
      'INSERT INTO biometric_devices (device_name, serial_number, api_key, location, is_active) VALUES (?, ?, ?, ?, 1)',
      [device_name.trim(), serial_number.trim(), apiKey, location || null]
    );
    const [[device]] = await db.query('SELECT * FROM biometric_devices WHERE id = ?', [result.insertId]);
    res.status(201).json({ message: 'Biometric device registered', device });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ message: 'A device with that serial number already exists' });
    }
    console.error('Create Biometric Device Error:', err);
    res.status(500).json({ message: 'Server error creating biometric device' });
  }
};

// @route   POST /api/attendance/biometric/devices/:id/regenerate-key
// @desc    Regenerate API key for a biometric device
// @access  Private (Owner only)
exports.regenerateDeviceKey = async (req, res) => {
  try {
    const apiKey = `bio_${crypto.randomBytes(16).toString('hex')}`;
    const [result] = await db.query('UPDATE biometric_devices SET api_key = ? WHERE id = ?', [apiKey, req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Device not found' });
    }
    res.json({ message: 'API key regenerated', api_key: apiKey });
  } catch (err) {
    console.error('Regenerate Key Error:', err);
    res.status(500).json({ message: 'Server error regenerating API key' });
  }
};

// @route   DELETE /api/attendance/biometric/devices/:id
// @desc    Delete a biometric device
// @access  Private (Owner only)
exports.deleteBiometricDevice = async (req, res) => {
  try {
    const [result] = await db.query('DELETE FROM biometric_devices WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Device not found' });
    }
    res.json({ message: 'Device removed' });
  } catch (err) {
    console.error('Delete Device Error:', err);
    res.status(500).json({ message: 'Server error deleting device' });
  }
};

// Export core punch engine for ADMS (/iclock) push protocol reuse
exports.processBiometricPunch = processBiometricPunch;

// @route   GET /api/attendance/biometric/commands
// @desc    Get recent ADMS device command queue status (pending/sent/executed/failed)
// @access  Private (Owner/Manager)
exports.getBiometricCommands = async (req, res) => {
  try {
    const commands = await getRecentCommands(req.query.limit);
    res.json(commands);
  } catch (err) {
    console.error('Get Biometric Commands Error:', err);
    res.status(500).json({ message: 'Server error retrieving biometric commands' });
  }
};

// @route   POST /api/attendance/biometric/push-member/:memberId
// @desc    Queue an existing member to be added/updated on the biometric machine via ADMS
// @access  Private (Owner/Manager)
exports.pushMemberToDevice = async (req, res) => {
  const memberId = req.params.memberId;
  const requestedBioId = req.body?.biometric_id ? String(req.body.biometric_id).trim() : null;
  const serialNumber = req.body?.serial_number ? String(req.body.serial_number).trim() : null;

  try {
    const [[member]] = await db.query('SELECT * FROM members WHERE id = ?', [memberId]);
    if (!member) {
      return res.status(404).json({ message: 'Member not found' });
    }

    const bioId = requestedBioId || (member.biometric_id ? String(member.biometric_id).trim() : null);
    if (!bioId) {
      return res.status(400).json({
        message: 'Member does not have a Biometric ID yet. Provide biometric_id in request body or edit the member.'
      });
    }

    // If a new biometric_id was passed, verify uniqueness and save it on the member
    if (requestedBioId && requestedBioId !== member.biometric_id) {
      const [dup] = await db.query(
        'SELECT id, full_name FROM members WHERE biometric_id = ? AND id != ?',
        [requestedBioId, member.id]
      );
      if (dup.length > 0) {
        return res.status(400).json({
          message: `Biometric ID "${requestedBioId}" is already assigned to ${dup[0].full_name}`
        });
      }
      await db.query('UPDATE members SET biometric_id = ? WHERE id = ?', [requestedBioId, member.id]);
    }

    // Push immediately over TCP 4370; fall back to ADMS queue only if unreachable
    const direct = await pushUserNow({
      biometric_id: bioId,
      full_name: member.full_name,
      serial_number: serialNumber
    });

    if (direct.ok) {
      return res.json({
        message: `Added "${member.full_name}" (PIN: ${bioId}) directly to the biometric machine`,
        member_id: member.id,
        biometric_id: bioId,
        direct
      });
    }

    const queued = await queueUserUpsert({
      member_id: member.id,
      biometric_id: bioId,
      full_name: member.full_name,
      serial_number: serialNumber
    });

    res.json({
      message: `Device not directly reachable via TCP; queued "${member.full_name}" (PIN: ${bioId}) for ADMS sync`,
      member_id: member.id,
      biometric_id: bioId,
      direct,
      queued
    });
  } catch (err) {
    console.error('Push Member To Device Error:', err);
    res.status(500).json({ message: 'Server error queueing member for biometric device' });
  }
};

// @route   GET /api/attendance/biometric/logs
// @desc    Get recent raw biometric punch audit logs
// @access  Private (Owner/Manager)
exports.getBiometricLogs = async (req, res) => {
  try {
    const limitNum = Math.min(200, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const [logs] = await db.query(
      `SELECT bl.*, m.full_name, COALESCE(m.member_code, u.username) AS member_code
       FROM biometric_logs bl
       LEFT JOIN members m ON bl.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       ORDER BY bl.created_at DESC
       LIMIT ?`,
      [limitNum]
    );
    res.json(logs);
  } catch (err) {
    console.error('Get Biometric Logs Error:', err);
    res.status(500).json({ message: 'Server error retrieving biometric logs' });
  }
};
