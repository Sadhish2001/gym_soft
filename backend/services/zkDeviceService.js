const Zkteco = require('zkteco-js');
const { COMMANDS } = require('zkteco-js/src/helper/command');
const { removeTcpHeader } = require('zkteco-js/src/helper/utils');
const db = require('../config/db');
const { evaluateAccess } = require('../utils/accessControl');

const CONNECT_TIMEOUT_MS = 5000;
const POLL_INTERVAL_MS = 15000;
const ACCESS_SYNC_INTERVAL_MS = 15000; // Check restricted members every 15s so newly enrolled fingers are backed up & removed right away

const deviceLocks = new Map();
const lastLogCounts = new Map();
let pollTimer = null;
let accessSyncTimer = null;

const sanitizeName = (name) =>
  String(name || '')
    .replace(/[\t\r\n]+/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .trim()
    .slice(0, 24);

const sanitizeUserId = (id) =>
  String(id || '')
    .replace(/[^\x21-\x7E]/g, '')
    .trim()
    .slice(0, 9);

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

const getActiveTcpDevices = async (serialNumber = null) => {
  if (serialNumber) {
    const [rows] = await db.query(
      "SELECT * FROM biometric_devices WHERE serial_number = ? AND is_active = 1 AND ip_address IS NOT NULL AND ip_address != ''",
      [serialNumber]
    );
    return rows;
  }
  const [rows] = await db.query(
    "SELECT * FROM biometric_devices WHERE is_active = 1 AND protocol = 'zkteco_tcp' AND ip_address IS NOT NULL AND ip_address != ''"
  );
  return rows;
};

// Serialize access per device so instant pushes never collide with background polling
const withDeviceLock = async (deviceId, fn) => {
  const prev = deviceLocks.get(deviceId) || Promise.resolve();
  let release;
  const next = new Promise((resolve) => {
    release = resolve;
  });
  deviceLocks.set(deviceId, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
};

const safeDisconnect = async (zk) => {
  if (!zk) return;
  try {
    await zk.disconnect();
  } catch {
    // Ignore close errors
  }
};

const withZkSession = async (device, fn) => {
  return withDeviceLock(device.id, async () => {
    const port = parseInt(device.tcp_port, 10) || 4370;
    const zk = new Zkteco(device.ip_address, port, CONNECT_TIMEOUT_MS, port);
    try {
      await zk.createSocket(
        () => {},
        () => {}
      );
      return await fn(zk);
    } finally {
      await safeDisconnect(zk);
    }
  });
};

// Safe 72-byte CMD_USER_WRQ write (handles 32-bit cardno + ZKTeco disable bit + Group/TZ without touching fingerprints)
//   - Active / Grace (allowed): role & ~1, group=1, useOwnTz=0, tz1=1 -> Enabled, Door Opens
//   - Restricted (>5d expired): role | 1,  group=2, useOwnTz=1, tz=0  -> Disabled bit + No TimeZone (fingerprint stays intact!)
const writeUserPacket = async (zk, { uid, role = 0, password = '', name = '', cardno = 0, userid = '', restricted = false }) => {
  const safeUid = parseInt(uid, 10);
  if (Number.isNaN(safeUid) || safeUid <= 0 || safeUid > 3000) {
    throw new Error(`Invalid device UID: ${uid}`);
  }
  const baseRole = parseInt(role, 10) || 0;
  const effectiveRole = restricted ? (baseRole | 1) : (baseRole & ~1);

  const buf = Buffer.alloc(72);
  buf.writeUInt16LE(safeUid, 0);
  buf.writeUInt8(effectiveRole, 2);
  buf.write(String(password || '').slice(0, 8).padEnd(8, '\0'), 3, 8, 'ascii');
  buf.write(sanitizeName(name).padEnd(24, '\0'), 11, 24, 'ascii');
  buf.writeUInt32LE(Math.max(0, parseInt(cardno, 10) || 0) >>> 0, 35);
  buf.writeUInt8(restricted ? 2 : 1, 39);    // Group 1 = Allowed, Group 2 = Restricted
  buf.writeUInt8(restricted ? 1 : 0, 40);    // 1 = Use User's own TZ (forces TZ check!)
  buf.writeUInt8(0, 41);
  buf.writeUInt16LE(restricted ? 0 : 1, 42); // TZ1 = 1 (24/7) when allowed, 0 (None) when restricted
  buf.writeUInt16LE(0, 44);                  // TZ2 = 0
  buf.writeUInt16LE(0, 46);                  // TZ3 = 0
  buf.write(sanitizeUserId(userid).padEnd(9, '\0'), 48, 9, 'ascii');
  return zk.ztcp.executeCmd(COMMANDS.CMD_USER_WRQ, buf);
};

/**
 * IMMEDIATELY pushes a member (add or update) directly to the biometric machine(s) via TCP 4370.
 * Never overwrites an existing user's slot unless their userId matches.
 * Never deletes or alters enrolled fingerprint templates.
 */
const pushUserNow = async ({ biometric_id, full_name, restricted = false, serial_number = null }) => {
  const userid = sanitizeUserId(biometric_id);
  const name = sanitizeName(full_name || `Member ${userid}`);
  if (!userid) {
    return { ok: false, error: 'Missing or invalid biometric_id', results: [] };
  }

  const devices = await getActiveTcpDevices(serial_number);
  if (devices.length === 0) {
    return { ok: false, error: 'No active TCP biometric device configured', results: [] };
  }

  const results = [];
  for (const device of devices) {
    try {
      const outcome = await withZkSession(device, async (zk) => {
        const usersRes = await zk.getUsers();
        const users = Array.isArray(usersRes?.data) ? usersRes.data : [];

        const existing = users.find((u) => String(u.userId || '').trim() === userid);
        let targetUid;
        let role = 0;
        let password = '';
        let cardno = 0;

        if (existing) {
          targetUid = existing.uid;
          role = existing.role || 0;
          password = existing.password || '';
          cardno = existing.cardno || 0;
        } else {
          const usedUids = new Set(users.map((u) => Number(u.uid)));
          targetUid = 1;
          while (usedUids.has(targetUid)) {
            targetUid += 1;
          }
        }

        await writeUserPacket(zk, {
          uid: targetUid,
          role,
          password,
          name,
          cardno,
          userid,
          restricted
        });

        // Refresh device display / user cache after writing
        try {
          await zk.ztcp.executeCmd(COMMANDS.CMD_REFRESHDATA, '');
        } catch {
          // Optional command — ignore if firmware doesn't require it
        }

        await db.query('UPDATE biometric_devices SET last_sync_at = NOW() WHERE id = ?', [device.id]);

        return {
          ok: true,
          method: 'tcp_direct',
          device_id: device.serial_number,
          ip_address: device.ip_address,
          uid: targetUid,
          biometric_id: userid,
          name,
          group: restricted ? 2 : 1,
          action: existing ? 'updated' : 'added'
        };
      });

      console.log(
        `✅ Biometric TCP [${device.serial_number} @ ${device.ip_address}] ${outcome.action} user instantly: UID=${outcome.uid}, PIN=${userid}, Name="${name}", Group=${outcome.group}`
      );
      results.push(outcome);
    } catch (err) {
      const msg = err?.err?.message || err?.message || String(err);
      console.error(`❌ Biometric TCP push failed [${device.serial_number} @ ${device.ip_address}]:`, msg);
      results.push({
        ok: false,
        method: 'tcp_direct',
        device_id: device.serial_number,
        ip_address: device.ip_address,
        biometric_id: userid,
        error: msg
      });
    }
  }

  return {
    ok: results.length > 0 && results.every((r) => r.ok),
    results
  };
};

/**
 * IMMEDIATELY deletes a user from the biometric machine(s) via TCP 4370.
 */
const deleteUserNow = async ({ biometric_id, serial_number = null }) => {
  const userid = sanitizeUserId(biometric_id);
  if (!userid) return { ok: false, results: [] };

  const devices = await getActiveTcpDevices(serial_number);
  const results = [];

  for (const device of devices) {
    try {
      const outcome = await withZkSession(device, async (zk) => {
        const usersRes = await zk.getUsers();
        const users = Array.isArray(usersRes?.data) ? usersRes.data : [];
        const existing = users.find((u) => String(u.userId || '').trim() === userid);
        if (!existing) {
          return { ok: true, device_id: device.serial_number, action: 'not_found', biometric_id: userid };
        }
        await zk.deleteUser(existing.uid);
        try {
          await zk.ztcp.executeCmd(COMMANDS.CMD_REFRESHDATA, '');
        } catch {
          // Ignore optional refresh failure
        }
        await db.query('UPDATE biometric_devices SET last_sync_at = NOW() WHERE id = ?', [device.id]);
        return { ok: true, device_id: device.serial_number, action: 'deleted', uid: existing.uid, biometric_id: userid };
      });
      console.log(`🗑️ Biometric TCP [${device.serial_number}] ${outcome.action} PIN=${userid}`);
      results.push(outcome);
    } catch (err) {
      const msg = err?.err?.message || err?.message || String(err);
      console.error(`❌ Biometric TCP delete failed [${device.serial_number}]:`, msg);
      results.push({ ok: false, device_id: device.serial_number, error: msg });
    }
  }

  return { ok: results.length > 0 && results.every((r) => r.ok), results };
};

/**
 * Pulls attendance logs from a device via TCP 4370 and runs new punches through processBiometricPunch.
 */
const syncDeviceLogs = async (device, processBiometricPunch, { force = false } = {}) => {
  return withZkSession(device, async (zk) => {
    const info = await zk.ztcp.getInfo();
    const currentCount = Number(info?.logCounts || 0);
    const prevCount = lastLogCounts.get(device.id);

    if (!force && prevCount !== undefined && currentCount === prevCount) {
      await db.query('UPDATE biometric_devices SET last_sync_at = NOW() WHERE id = ?', [device.id]);
      return { skipped: true, logCount: currentCount, processed: 0 };
    }

    const res = await zk.getAttendances();
    const records = Array.isArray(res?.data) ? res.data : [];

    const normalized = records
      .map((r) => ({
        biometric_id: String(r.user_id ?? '').trim(),
        punch_time: toMysqlDateTime(r.record_time),
        raw: r
      }))
      .filter((r) => r.biometric_id && r.punch_time)
      .sort((a, b) => a.punch_time.localeCompare(b.punch_time));

    const [existingRows] = await db.query(
      'SELECT biometric_id, DATE_FORMAT(punch_time, "%Y-%m-%d %H:%i:%s") AS pt FROM biometric_logs WHERE device_id = ?',
      [device.serial_number]
    );
    const seen = new Set(existingRows.map((row) => `${row.biometric_id}|${row.pt}`));

    let processed = 0;
    for (const item of normalized) {
      const key = `${item.biometric_id}|${item.punch_time}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const outcome = await processBiometricPunch({
        biometric_id: item.biometric_id,
        punch_time: item.punch_time,
        device_id: device.serial_number,
        punch_type: 'auto',
        source: 'biometric',
        raw_payload: item.raw
      });
      processed += 1;
      console.log(`🖐️ Biometric TCP [${device.serial_number}] ID=${item.biometric_id} (${item.punch_time}) -> ${outcome.status}: ${outcome.message}`);
    }

    lastLogCounts.set(device.id, currentCount);
    await db.query('UPDATE biometric_devices SET last_sync_at = NOW() WHERE id = ?', [device.id]);
    return { skipped: false, logCount: currentCount, processed };
  });
};

const getDeviceUsers = async (serialNumber = null) => {
  const devices = await getActiveTcpDevices(serialNumber);
  if (devices.length === 0) throw new Error('No active TCP biometric device configured');
  const device = devices[0];
  const users = await withZkSession(device, async (zk) => {
    const res = await zk.getUsers();
    return Array.isArray(res?.data) ? res.data : [];
  });
  return { device_id: device.serial_number, ip_address: device.ip_address, users };
};

const readUserFingerprint = async (zk, uid, fingerId) => {
  const req = Buffer.alloc(3);
  req.writeUInt16LE(uid, 0);
  req.writeUInt8(fingerId, 2);
  const reply = await zk.ztcp.executeCmd(COMMANDS.CMD_USERTEMP_RRQ, req);
  if (!reply || reply.length < 8) return null;
  const cmdId = reply.readUInt16LE(0);
  if (cmdId === COMMANDS.CMD_ACK_OK) return null;

  if (cmdId === COMMANDS.CMD_PREPARE_DATA) {
    const size = reply.readUInt32LE(8);
    const rest = reply.subarray(16);
    const tcpPayload = removeTcpHeader(rest);
    const full = tcpPayload.subarray(8, 8 + size);
    try {
      await zk.ztcp.freeData();
    } catch {
      // Ignore freeData cleanup errors
    }
    if (full.length !== size || size <= 6) return null;
    // ZKFP v10 appends a 6-byte trailer on CMD_USERTEMP_RRQ; raw template is size - 6 bytes
    return full.subarray(0, size - 6);
  }
  return null;
};

const writeUserFingerprint = async (zk, uid, fingerId, rawTemplate) => {
  const sizeBuf = Buffer.alloc(4);
  sizeBuf.writeUInt32LE(rawTemplate.length, 0);
  await zk.ztcp.executeCmd(COMMANDS.CMD_PREPARE_DATA, sizeBuf);
  await zk.ztcp.executeCmd(COMMANDS.CMD_DATA, rawTemplate);

  const meta = Buffer.alloc(6);
  meta.writeUInt16LE(uid, 0);
  meta.writeUInt8(fingerId, 2);
  meta.writeUInt8(1, 3);
  meta.writeUInt16LE(rawTemplate.length, 4);
  return zk.ztcp.executeCmd(COMMANDS.CMD_TMP_WRITE, meta);
};

const deleteUserFingerprint = async (zk, uid, fingerId) => {
  const req = Buffer.alloc(3);
  req.writeUInt16LE(uid, 0);
  req.writeUInt8(fingerId, 2);
  return zk.ztcp.executeCmd(COMMANDS.CMD_DELETE_USERTEMP, req);
};

/**
 * Restricts a member (> 5 days past expiry):
 *  1. Backs up every fingerprint template (0..9) into MySQL (`biometric_templates`) FIRST.
 *  2. Removes the template(s) from the machine so the door 100% will NOT open.
 *  3. Marks `members.access_restricted = 1`.
 * Keeps the user profile (UID/PIN/Name) on the machine ready for instant restore on renewal.
 */
const restrictUserNow = async ({ member_id = null, biometric_id, full_name = '', serial_number = null }) => {
  const userid = sanitizeUserId(biometric_id);
  if (!userid) return { ok: false, error: 'Missing biometric_id', results: [] };

  const devices = await getActiveTcpDevices(serial_number);
  if (devices.length === 0) {
    return { ok: false, error: 'No active TCP biometric device configured', results: [] };
  }

  const results = [];
  for (const device of devices) {
    try {
      const outcome = await withZkSession(device, async (zk) => {
        const usersRes = await zk.getUsers();
        const users = Array.isArray(usersRes?.data) ? usersRes.data : [];
        const existing = users.find((u) => String(u.userId || '').trim() === userid);

        if (!existing) {
          return {
            ok: true,
            device_id: device.serial_number,
            biometric_id: userid,
            action: 'not_on_device',
            backed_up: 0,
            removed: 0
          };
        }

        let backedUp = 0;
        let removed = 0;

        for (let f = 0; f < 10; f += 1) {
          const rawTpl = await readUserFingerprint(zk, existing.uid, f);
          if (!rawTpl) continue;

          // Safety invariant: commit template backup to MySQL FIRST before deleting from device
          await db.query(
            `INSERT INTO biometric_templates (member_id, biometric_id, finger_id, template_size, template_data, device_id)
             VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               member_id = VALUES(member_id),
               template_size = VALUES(template_size),
               template_data = VALUES(template_data),
               device_id = VALUES(device_id),
               updated_at = NOW()`,
            [member_id, userid, f, rawTpl.length, rawTpl, device.serial_number]
          );
          backedUp += 1;

          await deleteUserFingerprint(zk, existing.uid, f);
          removed += 1;
        }

        // Avoid noisy writes if user has no fingerprints to remove and was already restricted
        if (removed > 0 || existing.role !== ((existing.role || 0) | 1)) {
          await writeUserPacket(zk, {
            uid: existing.uid,
            role: existing.role || 0,
            password: existing.password || '',
            name: full_name || existing.name || `Member ${userid}`,
            cardno: existing.cardno || 0,
            userid,
            restricted: true
          });

          try {
            await zk.ztcp.executeCmd(COMMANDS.CMD_REFRESHDATA, '');
          } catch {
            // Optional refresh
          }

          await db.query('UPDATE biometric_devices SET last_sync_at = NOW() WHERE id = ?', [device.id]);
        }

        return {
          ok: true,
          device_id: device.serial_number,
          biometric_id: userid,
          uid: existing.uid,
          action: removed > 0 ? 'restricted_fp_removed' : 'restricted_no_fp',
          backed_up: backedUp,
          removed
        };
      });

      if (member_id) {
        await db.query('UPDATE members SET access_restricted = 1 WHERE id = ?', [member_id]);
      }

      if (outcome.removed > 0 || outcome.backed_up > 0) {
        console.log(
          `🔒 Biometric TCP [${device.serial_number}] restricted PIN=${userid} (backed_up=${outcome.backed_up}, removed=${outcome.removed})`
        );
      }
      results.push(outcome);
    } catch (err) {
      const msg = err?.err?.message || err?.message || String(err);
      console.error(`❌ Biometric TCP restrict failed [${device.serial_number}] PIN=${userid}:`, msg);
      results.push({ ok: false, device_id: device.serial_number, biometric_id: userid, error: msg });
    }
  }

  return { ok: results.length > 0 && results.every((r) => r.ok), results };
};

/**
 * Restores a member's access AND saved fingerprint template(s) from MySQL (`biometric_templates`)
 * back onto the physical biometric machine — zero re-enrollment needed!
 * Called automatically when a member renews, pays, or returns to active / grace period.
 */
const unrestrictUserNow = async ({ member_id = null, biometric_id, full_name = '', serial_number = null }) => {
  const userid = sanitizeUserId(biometric_id);
  if (!userid) return { ok: false, error: 'Missing biometric_id', results: [] };

  let name = full_name;
  if (!name && member_id) {
    const [[row]] = await db.query('SELECT full_name FROM members WHERE id = ?', [member_id]);
    name = row?.full_name || `Member ${userid}`;
  }

  // Ensure user record exists on machine with enabled Group 1 / TZ=1
  await pushUserNow({
    biometric_id: userid,
    full_name: name || `Member ${userid}`,
    restricted: false,
    serial_number
  });

  const [savedTemplates] = await db.query(
    'SELECT finger_id, template_data FROM biometric_templates WHERE biometric_id = ? ORDER BY finger_id ASC',
    [userid]
  );

  const devices = await getActiveTcpDevices(serial_number);
  if (devices.length === 0) {
    return { ok: false, error: 'No active TCP biometric device configured', results: [] };
  }

  const results = [];
  for (const device of devices) {
    try {
      const outcome = await withZkSession(device, async (zk) => {
        const usersRes = await zk.getUsers();
        const users = Array.isArray(usersRes?.data) ? usersRes.data : [];
        const existing = users.find((u) => String(u.userId || '').trim() === userid);
        if (!existing) {
          return { ok: false, device_id: device.serial_number, error: `User PIN=${userid} not found on device` };
        }

        let restored = 0;
        for (const row of savedTemplates) {
          const rawTpl = Buffer.isBuffer(row.template_data)
            ? row.template_data
            : Buffer.from(row.template_data);
          if (rawTpl.length === 0) continue;
          await writeUserFingerprint(zk, existing.uid, Number(row.finger_id), rawTpl);
          restored += 1;
        }

        try {
          await zk.ztcp.executeCmd(COMMANDS.CMD_REFRESHDATA, '');
        } catch {
          // Optional refresh
        }

        await db.query('UPDATE biometric_devices SET last_sync_at = NOW() WHERE id = ?', [device.id]);

        return {
          ok: true,
          device_id: device.serial_number,
          biometric_id: userid,
          uid: existing.uid,
          action: restored > 0 ? 'restored_with_fp' : 'enabled',
          restored
        };
      });

      if (outcome.ok && member_id) {
        await db.query('UPDATE members SET access_restricted = 0 WHERE id = ?', [member_id]);
      }

      console.log(
        `🔓 Biometric TCP [${device.serial_number}] restored PIN=${userid} (restored_templates=${outcome.restored || 0})`
      );
      results.push(outcome);
    } catch (err) {
      const msg = err?.err?.message || err?.message || String(err);
      console.error(`❌ Biometric TCP restore failed [${device.serial_number}] PIN=${userid}:`, msg);
      results.push({ ok: false, device_id: device.serial_number, biometric_id: userid, error: msg });
    }
  }

  return { ok: results.length > 0 && results.every((r) => r.ok), results };
};

/**
 * Enforces the 5-day grace period across all members linked to a Biometric ID:
 *  - > 5 days past expiry -> restrictUserNow (back up & remove fingerprint so door won't open)
 *  - active or within 5-day grace -> unrestrictUserNow (restore fingerprint if previously restricted)
 */
const syncAccessRestrictions = async () => {
  try {
    const [members] = await db.query(
      "SELECT id, full_name, biometric_id, expiry_date, status, access_restricted FROM members WHERE biometric_id IS NOT NULL AND biometric_id != ''"
    );

    for (const m of members) {
      const access = evaluateAccess(m.expiry_date);
      if (!access.allowed) {
        // Always check restricted members so fingerprints newly enrolled on the machine are also backed up & removed
        await restrictUserNow({ member_id: m.id, biometric_id: m.biometric_id, full_name: m.full_name });
      } else if (access.allowed && m.access_restricted) {
        await unrestrictUserNow({
          member_id: m.id,
          biometric_id: m.biometric_id,
          full_name: m.full_name
        });
      }
      if (access.state !== 'active' && m.status === 'active') {
        await db.query("UPDATE members SET status = 'expired' WHERE id = ?", [m.id]);
      }
    }
  } catch (err) {
    console.warn('⚠️ Biometric access restriction sweep skipped:', err.message);
  }
};

const startAutoPoll = (processBiometricPunch) => {
  if (pollTimer) return;

  const tick = async () => {
    try {
      const devices = await getActiveTcpDevices();
      for (const device of devices) {
        if (!device.auto_sync) continue;
        try {
          const result = await syncDeviceLogs(device, processBiometricPunch);
          if (result.processed > 0) {
            console.log(`✅ Biometric TCP [${device.serial_number}] auto-synced ${result.processed} new punch(es).`);
          }
        } catch (err) {
          // Silently skip transient offline polls to keep logs clean
        }
      }
    } catch {
      // Ignore DB startup glitches
    }
  };

  setTimeout(tick, 3000);
  setTimeout(syncAccessRestrictions, 5000);
  pollTimer = setInterval(tick, POLL_INTERVAL_MS);
  accessSyncTimer = setInterval(syncAccessRestrictions, ACCESS_SYNC_INTERVAL_MS);
  console.log(`🔄 Biometric TCP auto-sync started (polling logs & enforcing restricted fingerprints every ${POLL_INTERVAL_MS / 1000}s on port 4370).`);
};

module.exports = {
  pushUserNow,
  deleteUserNow,
  restrictUserNow,
  unrestrictUserNow,
  syncAccessRestrictions,
  syncDeviceLogs,
  getDeviceUsers,
  startAutoPoll
};
