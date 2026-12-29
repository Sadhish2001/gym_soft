const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { processBiometricPunch } = require('../controllers/biometricController');

// ADMS (ZKTeco / eSSL iClock Push Protocol) sends plain text bodies
router.use(express.text({ type: '*/*', limit: '5mb' }));

const findActiveDevice = async (sn) => {
  const serial = String(sn || '').trim();
  if (!serial) return null;
  const [rows] = await db.query(
    'SELECT * FROM biometric_devices WHERE serial_number = ? AND is_active = 1 LIMIT 1',
    [serial]
  );
  return rows.length > 0 ? rows[0] : null;
};

const touchDevice = async (deviceId) => {
  try {
    await db.query('UPDATE biometric_devices SET last_sync_at = NOW() WHERE id = ?', [deviceId]);
  } catch (err) {
    console.error('ADMS touchDevice error:', err.message);
  }
};

// Normalize "YYYY-MM-DD HH:MM:SS" from ADMS ATTLOG lines
const parseAdmsDateTime = (raw) => {
  const str = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)) {
    return str;
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hrs = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  const secs = String(d.getSeconds()).padStart(2, '0');
  return `${year}-${month}-${day} ${hrs}:${mins}:${secs}`;
};

// @route   GET /iclock/cdata
// @desc    ADMS device handshake & push configuration
router.get('/cdata', async (req, res) => {
  const sn = String(req.query.SN || '').trim();
  if (!sn) {
    return res.status(400).type('text/plain').send('ERROR: Missing SN');
  }

  try {
    const device = await findActiveDevice(sn);
    if (!device) {
      console.warn(`⚠️ ADMS handshake from unregistered/inactive device SN: ${sn} — register this serial number in Biometric Sync.`);
      return res.status(403).type('text/plain').send('ERROR: Unregistered device');
    }

    await touchDevice(device.id);
    console.log(`🟢 ADMS device connected: ${device.device_name} (SN: ${sn})`);

    const configLines = [
      `GET OPTION FROM: ${sn}`,
      'ATTLOGStamp=0',
      'OPERLOGStamp=9999',
      'ATTPHOTOStamp=None',
      'ErrorDelay=30',
      'Delay=10',
      'TransTimes=00:00;14:05',
      'TransInterval=1',
      'TransFlag=TransData AttLog',
      'Realtime=1',
      'Encrypt=None'
    ];
    return res.status(200).type('text/plain').send(configLines.join('\n'));
  } catch (err) {
    console.error('ADMS GET /iclock/cdata error:', err.message);
    return res.status(500).type('text/plain').send('ERROR');
  }
});

// @route   POST /iclock/cdata
// @desc    ADMS real-time push receiver (ATTLOG attendance records)
router.post('/cdata', async (req, res) => {
  const sn = String(req.query.SN || '').trim();
  const table = String(req.query.table || '').trim().toUpperCase();

  if (!sn) {
    return res.status(400).type('text/plain').send('ERROR: Missing SN');
  }

  try {
    const device = await findActiveDevice(sn);
    if (!device) {
      console.warn(`⚠️ ADMS push ignored from unregistered/inactive device SN: ${sn}`);
      return res.status(403).type('text/plain').send('ERROR: Unregistered device');
    }

    await touchDevice(device.id);

    if (table !== 'ATTLOG') {
      // Acknowledge OPERLOG / BIODATA / ATTPHOTO so device clears its upload queue
      return res.status(200).type('text/plain').send('OK');
    }

    const bodyText = typeof req.body === 'string' ? req.body : '';
    const lines = bodyText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      return res.status(200).type('text/plain').send('OK: 0');
    }

    // Parse tab-separated ATTLOG lines: PIN\tYYYY-MM-DD HH:MM:SS\tStatus\tVerify\tWorkCode...
    const parsed = lines
      .map((line) => {
        const parts = line.split(/\t+/);
        const biometric_id = String(parts[0] || '').trim();
        const punch_time = parseAdmsDateTime(parts[1]);
        return {
          biometric_id,
          punch_time,
          raw: {
            protocol: 'adms',
            line,
            status_code: parts[2] ?? null,
            verify_mode: parts[3] ?? null,
            work_code: parts[4] ?? null
          }
        };
      })
      .filter((item) => item.biometric_id && item.punch_time)
      .sort((a, b) => a.punch_time.localeCompare(b.punch_time));

    // Deduplicate against already-recorded punches from this device
    const [existingRows] = await db.query(
      'SELECT biometric_id, DATE_FORMAT(punch_time, "%Y-%m-%d %H:%i:%s") AS pt FROM biometric_logs WHERE device_id = ?',
      [device.serial_number]
    );
    const seen = new Set(existingRows.map((row) => `${row.biometric_id}|${row.pt}`));

    let processed = 0;
    for (const item of parsed) {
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
      console.log(`🖐️ ADMS [${sn}] ID=${item.biometric_id} (${item.punch_time}) -> ${outcome.status}: ${outcome.message}`);
    }

    return res.status(200).type('text/plain').send(`OK: ${parsed.length}`);
  } catch (err) {
    console.error('ADMS POST /iclock/cdata error:', err.message);
    return res.status(500).type('text/plain').send('ERROR');
  }
});

// @route   GET /iclock/getrequest
// @desc    ADMS device command poll (delivers queued USERINFO commands to the machine)
router.get('/getrequest', async (req, res) => {
  const sn = String(req.query.SN || '').trim();
  if (!sn) {
    return res.status(200).type('text/plain').send('OK');
  }

  try {
    const device = await findActiveDevice(sn);
    if (!device) {
      return res.status(200).type('text/plain').send('OK');
    }

    await touchDevice(device.id);

    const [cmds] = await db.query(
      `SELECT id, command_text, command_type, biometric_id
       FROM biometric_commands
       WHERE device_id = ? AND status = 'pending'
       ORDER BY id ASC
       LIMIT 1`,
      [device.serial_number]
    );

    if (cmds.length === 0) {
      return res.status(200).type('text/plain').send('OK');
    }

    const cmd = cmds[0];
    await db.query(
      "UPDATE biometric_commands SET status = 'sent', sent_at = NOW() WHERE id = ?",
      [cmd.id]
    );
    console.log(`📨 ADMS sent command #${cmd.id} (${cmd.command_type}, PIN=${cmd.biometric_id}) to [${sn}]`);
    return res.status(200).type('text/plain').send(`C:${cmd.id}:${cmd.command_text}`);
  } catch (err) {
    console.error('ADMS GET /iclock/getrequest error:', err.message);
    return res.status(200).type('text/plain').send('OK');
  }
});

// @route   POST /iclock/devicecmd
// @desc    ADMS command execution acknowledgement (Return=0 means success)
router.post('/devicecmd', async (req, res) => {
  const sn = String(req.query.SN || '').trim();
  const bodyText = typeof req.body === 'string' ? req.body : '';

  try {
    if (bodyText) {
      const lines = bodyText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      for (const line of lines) {
        const params = new URLSearchParams(line);
        const cmdId = parseInt(params.get('ID'), 10);
        const returnCode = params.get('Return');
        if (!Number.isNaN(cmdId) && cmdId > 0) {
          const status = String(returnCode) === '0' ? 'executed' : 'failed';
          await db.query(
            'UPDATE biometric_commands SET status = ?, return_code = ?, completed_at = NOW() WHERE id = ?',
            [status, returnCode !== null ? String(returnCode).slice(0, 50) : null, cmdId]
          );
          console.log(
            `${status === 'executed' ? '✅' : '❌'} ADMS [${sn}] command #${cmdId} ${status} (Return=${returnCode})`
          );
        }
      }
    }
  } catch (err) {
    console.error('ADMS POST /iclock/devicecmd error:', err.message);
  }

  return res.status(200).type('text/plain').send('OK');
});

// @route   GET /iclock/ping
// @desc    ADMS keep-alive ping
router.get('/ping', async (req, res) => {
  const sn = String(req.query.SN || '').trim();
  if (sn) {
    const device = await findActiveDevice(sn).catch(() => null);
    if (device) await touchDevice(device.id);
  }
  return res.status(200).type('text/plain').send('OK');
});

module.exports = router;
