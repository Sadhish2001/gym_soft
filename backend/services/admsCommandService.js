const db = require('../config/db');

const sanitizeField = (val, maxLen = 24) =>
  String(val || '')
    .replace(/[\t\r\n]+/g, ' ')
    .trim()
    .slice(0, maxLen);

const getTargetDevices = async (serialNumber = null) => {
  if (serialNumber) {
    const [rows] = await db.query(
      'SELECT serial_number FROM biometric_devices WHERE serial_number = ? AND is_active = 1',
      [serialNumber]
    );
    return rows.map((r) => r.serial_number);
  }

  const [rows] = await db.query(
    'SELECT serial_number FROM biometric_devices WHERE is_active = 1'
  );
  const realDevices = rows
    .map((r) => r.serial_number)
    .filter((sn) => sn && sn !== 'DEV-MAIN-001');

  return realDevices.length > 0 ? realDevices : rows.map((r) => r.serial_number);
};

const supersedePendingForPin = async (deviceId, pin) => {
  await db.query(
    "UPDATE biometric_commands SET status = 'executed', return_code = 'SUPERSEDED', completed_at = NOW() WHERE device_id = ? AND biometric_id = ? AND status = 'pending'",
    [deviceId, pin]
  );
};

/**
 * Queues a ZKTeco/eSSL ADMS or TCP command to add or update a member on the biometric machine.
 * Delivered via GET /iclock/getrequest (ADMS) or flushed via TCP 4370 once device comes online.
 */
const queueUserUpsert = async ({ member_id = null, biometric_id, full_name, serial_number = null }) => {
  const pin = sanitizeField(biometric_id, 24);
  if (!pin) return [];

  const name = sanitizeField(full_name || `Member ${pin}`, 24);
  const devices = await getTargetDevices(serial_number);
  if (devices.length === 0) return [];

  const commandText = `DATA UPDATE USERINFO PIN=${pin}\tName=${name}\tPri=0\tPasswd=\tCard=\tGrp=1\tTZ=0000000100000000`;
  const queued = [];

  for (const sn of devices) {
    await supersedePendingForPin(sn, pin);
    const [result] = await db.query(
      `INSERT INTO biometric_commands (device_id, command_type, command_text, member_id, biometric_id, status)
       VALUES (?, 'USER_UPDATE', ?, ?, ?, 'pending')`,
      [sn, commandText, member_id, pin]
    );
    queued.push({ id: result.insertId, device_id: sn, command_type: 'USER_UPDATE', biometric_id: pin });
    console.log(`📤 Queued USER_UPDATE #${result.insertId} for [${sn}]: PIN=${pin}, Name="${name}"`);
  }

  return queued;
};

/**
 * Queues a ZKTeco/eSSL ADMS or TCP command to delete a member from the biometric machine.
 */
const queueUserDelete = async ({ member_id = null, biometric_id, serial_number = null }) => {
  const pin = sanitizeField(biometric_id, 24);
  if (!pin) return [];

  const devices = await getTargetDevices(serial_number);
  if (devices.length === 0) return [];

  const commandText = `DATA DELETE USERINFO PIN=${pin}`;
  const queued = [];

  for (const sn of devices) {
    await supersedePendingForPin(sn, pin);
    const [result] = await db.query(
      `INSERT INTO biometric_commands (device_id, command_type, command_text, member_id, biometric_id, status)
       VALUES (?, 'USER_DELETE', ?, ?, ?, 'pending')`,
      [sn, commandText, member_id, pin]
    );
    queued.push({ id: result.insertId, device_id: sn, command_type: 'USER_DELETE', biometric_id: pin });
    console.log(`📤 Queued USER_DELETE #${result.insertId} for [${sn}]: PIN=${pin}`);
  }

  return queued;
};

const markCommandsExecuted = async ({ device_id, biometric_id, return_code = 'TCP_OK' }) => {
  const pin = sanitizeField(biometric_id, 24);
  if (!device_id || !pin) return;
  await db.query(
    "UPDATE biometric_commands SET status = 'executed', return_code = ?, completed_at = NOW() WHERE device_id = ? AND biometric_id = ? AND status = 'pending'",
    [return_code, device_id, pin]
  );
};

const getRecentCommands = async (limit = 50) => {
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
  const [rows] = await db.query(
    `SELECT bc.*, m.full_name, m.member_code
     FROM biometric_commands bc
     LEFT JOIN members m ON bc.member_id = m.id
     ORDER BY bc.created_at DESC
     LIMIT ?`,
    [limitNum]
  );
  return rows;
};

module.exports = {
  queueUserUpsert,
  queueUserDelete,
  markCommandsExecuted,
  getRecentCommands
};
