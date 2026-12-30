const crypto = require('crypto');
const db = require('./db');
const { formatMemberCode, parseMemberCodeSeq, isStandardMemberCode } = require('../utils/memberCode');

const addColumnIfMissing = async (tableName, columnName, definition) => {
  const [rows] = await db.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  if (rows.length === 0) {
    await db.query(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition}`);
  }
};

const addIndexIfMissing = async (tableName, indexName, columnsSql) => {
  const [rows] = await db.query(
    `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [tableName, indexName]
  );
  if (rows.length === 0) {
    await db.query(`CREATE INDEX ${indexName} ON ${tableName} (${columnsSql})`);
  }
};

/**
 * Safely ensures newly added module tables (plans, payments, biometric_devices, biometric_logs)
 * and member/checkin biometric columns exist without breaking existing gym_db installations.
 */
const initSchema = async () => {
  try {
    // Allow nullable email on users
    try {
      const [userEmailCol] = await db.query(
        `SELECT IS_NULLABLE FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'email'`
      );
      if (userEmailCol.length > 0 && userEmailCol[0].IS_NULLABLE === 'NO') {
        await db.query('ALTER TABLE users MODIFY email VARCHAR(100) NULL UNIQUE');
      }
    } catch {
      // Ignore if users table does not exist yet
    }

    await db.query(`
      CREATE TABLE IF NOT EXISTS plans (
        id INT AUTO_INCREMENT PRIMARY KEY,
        slug VARCHAR(50) NOT NULL UNIQUE,
        name VARCHAR(80) NOT NULL,
        duration_days INT NOT NULL DEFAULT 30,
        price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
        description VARCHAR(255) DEFAULT NULL,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS gym_settings (
        id INT PRIMARY KEY DEFAULT 1,
        admission_fee DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
        updated_by INT DEFAULT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS biometric_devices (
        id INT AUTO_INCREMENT PRIMARY KEY,
        device_name VARCHAR(100) NOT NULL,
        serial_number VARCHAR(80) NOT NULL UNIQUE,
        api_key VARCHAR(100) NOT NULL UNIQUE,
        location VARCHAR(120) DEFAULT NULL,
        ip_address VARCHAR(45) DEFAULT NULL,
        subnet_mask VARCHAR(45) DEFAULT '255.255.255.0',
        gateway VARCHAR(45) DEFAULT NULL,
        tcp_port INT NOT NULL DEFAULT 4370,
        protocol ENUM('zkteco_tcp', 'adms', 'webhook') NOT NULL DEFAULT 'zkteco_tcp',
        auto_sync TINYINT(1) NOT NULL DEFAULT 1,
        is_active TINYINT(1) NOT NULL DEFAULT 1,
        last_sync_at TIMESTAMP NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS biometric_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        device_id VARCHAR(80) DEFAULT NULL,
        biometric_id VARCHAR(50) NOT NULL,
        member_id INT DEFAULT NULL,
        punch_time DATETIME NOT NULL,
        punch_type ENUM('auto', 'in', 'out') NOT NULL DEFAULT 'auto',
        status ENUM('checked_in', 'checked_out', 'ignored_duplicate', 'expired', 'unmatched', 'error') NOT NULL,
        message VARCHAR(255) DEFAULT NULL,
        raw_payload TEXT DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL
      )
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS biometric_commands (
        id INT AUTO_INCREMENT PRIMARY KEY,
        device_id VARCHAR(80) NOT NULL,
        command_type VARCHAR(40) NOT NULL DEFAULT 'USER_UPDATE',
        command_text TEXT NOT NULL,
        member_id INT DEFAULT NULL,
        biometric_id VARCHAR(50) DEFAULT NULL,
        status ENUM('pending', 'sent', 'executed', 'failed') NOT NULL DEFAULT 'pending',
        return_code VARCHAR(50) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        sent_at TIMESTAMP NULL DEFAULT NULL,
        completed_at TIMESTAMP NULL DEFAULT NULL,
        INDEX idx_bio_cmd_device_status (device_id, status),
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL
      )
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS biometric_templates (
        id INT AUTO_INCREMENT PRIMARY KEY,
        member_id INT DEFAULT NULL,
        biometric_id VARCHAR(50) NOT NULL,
        finger_id TINYINT NOT NULL,
        template_size INT NOT NULL,
        template_data LONGBLOB NOT NULL,
        device_id VARCHAR(80) DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uniq_bio_finger (biometric_id, finger_id),
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL
      )
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS payments (
        id INT AUTO_INCREMENT PRIMARY KEY,
        receipt_no VARCHAR(40) NOT NULL UNIQUE,
        member_id INT NOT NULL,
        plan_slug VARCHAR(50) DEFAULT NULL,
        plan_name VARCHAR(80) NOT NULL,
        admission_fee DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
        amount_due DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
        amount_paid DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
        balance_due DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
        payment_status ENUM('paid', 'partial', 'pending') NOT NULL DEFAULT 'paid',
        payment_method ENUM('cash', 'upi', 'card', 'bank_transfer', 'other') NOT NULL DEFAULT 'cash',
        payment_date DATE NOT NULL,
        due_date DATE DEFAULT NULL,
        period_start DATE DEFAULT NULL,
        period_end DATE DEFAULT NULL,
        reference_no VARCHAR(100) DEFAULT NULL,
        notes VARCHAR(255) DEFAULT NULL,
        recorded_by INT DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
        FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_settings (
        id INT PRIMARY KEY DEFAULT 1,
        provider ENUM('qr_web', 'meta_cloud', 'webhook', 'manual') NOT NULL DEFAULT 'qr_web',
        gym_name VARCHAR(120) NOT NULL DEFAULT 'UniversalFitness Studio',
        default_country_code VARCHAR(10) NOT NULL DEFAULT '91',
        auto_send_expiry TINYINT(1) NOT NULL DEFAULT 1,
        expiry_reminder_days INT NOT NULL DEFAULT 5,
        reminder_send_time VARCHAR(5) NOT NULL DEFAULT '12:00',
        auto_send_receipt TINYINT(1) NOT NULL DEFAULT 1,
        meta_phone_number_id VARCHAR(100) DEFAULT NULL,
        meta_access_token TEXT DEFAULT NULL,
        meta_api_version VARCHAR(20) NOT NULL DEFAULT 'v21.0',
        meta_expiry_template VARCHAR(100) DEFAULT NULL,
        meta_receipt_template VARCHAR(100) DEFAULT NULL,
        webhook_url VARCHAR(255) DEFAULT NULL,
        webhook_token VARCHAR(255) DEFAULT NULL,
        expiry_message_template TEXT DEFAULT NULL,
        receipt_message_template TEXT DEFAULT NULL,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        member_id INT DEFAULT NULL,
        payment_id INT DEFAULT NULL,
        phone VARCHAR(30) NOT NULL,
        message_type ENUM('expiry_reminder', 'payment_receipt', 'test') NOT NULL,
        reminder_date DATE DEFAULT NULL,
        provider VARCHAR(30) NOT NULL DEFAULT 'manual',
        status ENUM('sent', 'queued_manual', 'failed') NOT NULL DEFAULT 'queued_manual',
        message_body TEXT NOT NULL,
        pdf_filename VARCHAR(120) DEFAULT NULL,
        provider_message_id VARCHAR(150) DEFAULT NULL,
        error_message VARCHAR(255) DEFAULT NULL,
        sent_by INT DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL,
        FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE SET NULL,
        FOREIGN KEY (sent_by) REFERENCES users(id) ON DELETE SET NULL
      )
    `);

    // Allow custom dynamic membership plans (e.g. christmas_plan) instead of fixed ENUM
    try {
      const [mtCol] = await db.query(
        `SELECT DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'members' AND COLUMN_NAME = 'membership_type'`
      );
      if (mtCol.length > 0 && mtCol[0].DATA_TYPE === 'enum') {
        await db.query("ALTER TABLE members MODIFY membership_type VARCHAR(50) NOT NULL DEFAULT 'monthly'");
      }
    } catch {
      // Ignore if members table doesn't exist yet
    }

    // Add member_code, biometric_id, aadhaar_number, apply_admission_fee, and access_restricted to members
    await addColumnIfMissing('members', 'member_code', 'VARCHAR(30) UNIQUE DEFAULT NULL');
    await addColumnIfMissing('members', 'biometric_id', 'VARCHAR(50) UNIQUE DEFAULT NULL');
    await addColumnIfMissing('members', 'aadhaar_number', 'VARCHAR(20) UNIQUE DEFAULT NULL');
    await addColumnIfMissing('members', 'apply_admission_fee', 'TINYINT(1) NOT NULL DEFAULT 1');
    await addColumnIfMissing('members', 'access_restricted', 'TINYINT(1) NOT NULL DEFAULT 0');

    // Migrate any NULL or legacy member codes (e.g. MEM1002) to A0001..Z9999 (members table only)
    const [allMembers] = await db.query('SELECT id, member_code FROM members ORDER BY id ASC');
    let maxSeq = 0;
    const toMigrate = [];
    for (const m of allMembers) {
      const seq = parseMemberCodeSeq(m.member_code);
      if (seq > 0) {
        if (seq > maxSeq) maxSeq = seq;
      } else {
        toMigrate.push(m);
      }
    }
    for (const m of toMigrate) {
      maxSeq += 1;
      const newCode = formatMemberCode(maxSeq);
      await db.query('UPDATE members SET member_code = ? WHERE id = ?', [newCode, m.id]);
    }
    if (toMigrate.length > 0 && isStandardMemberCode(formatMemberCode(maxSeq))) {
      console.log(`✅ Migrated ${toMigrate.length} member ID(s) to A0001–Z9999 sequence.`);
    }

    // Safely enhance checkins and payments tables
    await addColumnIfMissing('payments', 'admission_fee', 'DECIMAL(10, 2) NOT NULL DEFAULT 0.00');
    await addColumnIfMissing('checkins', 'source', "ENUM('manual', 'biometric', 'import') NOT NULL DEFAULT 'manual'");
    await addColumnIfMissing('checkins', 'device_id', 'VARCHAR(80) DEFAULT NULL');
    await addColumnIfMissing('checkins', 'notes', 'VARCHAR(255) DEFAULT NULL');
    await addColumnIfMissing('checkins', 'recorded_by', 'INT DEFAULT NULL');

    // Performance indexes
    await addIndexIfMissing('members', 'idx_members_biometric', 'biometric_id');
    await addIndexIfMissing('members', 'idx_members_aadhaar', 'aadhaar_number');
    await addIndexIfMissing('checkins', 'idx_checkins_member_out', 'member_id, check_out_time');
    await addIndexIfMissing('checkins', 'idx_checkins_time', 'check_in_time');
    await addIndexIfMissing('biometric_logs', 'idx_biometric_logs_time', 'punch_time');
    await addIndexIfMissing('biometric_logs', 'idx_biometric_logs_bio_id', 'biometric_id');
    await addIndexIfMissing('payments', 'idx_payments_member_date', 'member_id, payment_date');
    await addIndexIfMissing('payments', 'idx_payments_status', 'payment_status');
    await addIndexIfMissing('payments', 'idx_payments_date', 'payment_date');
    await addIndexIfMissing('members', 'idx_members_status_expiry', 'status, expiry_date');
    await addIndexIfMissing('whatsapp_logs', 'idx_wa_logs_reminder', 'member_id, message_type, reminder_date');
    await addIndexIfMissing('whatsapp_logs', 'idx_wa_logs_created', 'created_at');

    // Safely upgrade existing whatsapp_settings provider ENUM to include 'qr_web'
    try {
      const [provCol] = await db.query(
        `SELECT COLUMN_TYPE FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'whatsapp_settings' AND COLUMN_NAME = 'provider'`
      );
      if (provCol.length > 0 && !String(provCol[0].COLUMN_TYPE).includes('qr_web')) {
        await db.query(
          "ALTER TABLE whatsapp_settings MODIFY provider ENUM('qr_web', 'meta_cloud', 'webhook', 'manual') NOT NULL DEFAULT 'qr_web'"
        );
        await db.query("UPDATE whatsapp_settings SET provider = 'qr_web' WHERE id = 1 AND provider = 'manual'");
      }
    } catch {
      // Ignore if table not ready
    }

    // Seed default WhatsApp automation settings
    await db.query(
      `INSERT INTO whatsapp_settings (
        id, provider, gym_name, default_country_code,
        auto_send_expiry, expiry_reminder_days, reminder_send_time, auto_send_receipt,
        expiry_message_template, receipt_message_template
      ) VALUES (
        1, 'qr_web', 'UniversalFitness Studio', '91',
        1, 5, '12:00', 1, ?, ?
      ) ON DUPLICATE KEY UPDATE id = id`,
      [
        'Hello {name}, friendly reminder from {gym_name}: your {plan} membership expires on {expiry_date} ({days_left} day(s) remaining). Please renew to continue uninterrupted workouts!',
        'Hello {name}, thank you for your payment at {gym_name}! Receipt: {receipt_no} | Plan: {plan} | Paid: Rs. {amount_paid} | Balance: Rs. {balance_due}. Your PDF receipt is attached.'
      ]
    );
    await db.query(
      "UPDATE whatsapp_settings SET gym_name = 'UniversalFitness Studio' WHERE id = 1 AND gym_name = 'FlexTrack Gym'"
    );

    // Seed default gym billing settings (separate admission fee)
    await db.query(
      'INSERT INTO gym_settings (id, admission_fee) VALUES (1, 0.00) ON DUPLICATE KEY UPDATE id = id'
    );

    // Seed standard default plans (With Cardio & Without Cardio)
    const defaultPlanSlugs = [
      'monthly_with_cardio',
      'quarterly_with_cardio',
      'half_yearly_with_cardio',
      'annual_with_cardio',
      'monthly_without_cardio',
      'quarterly_without_cardio',
      'half_yearly_without_cardio',
      'annual_without_cardio'
    ];
    const [[newDefaultsCheck]] = await db.query(
      'SELECT COUNT(*) AS cnt FROM plans WHERE slug IN (?)',
      [defaultPlanSlugs]
    );
    if ((newDefaultsCheck?.cnt || 0) === 0) {
      await db.query(
        "DELETE FROM plans WHERE slug IN ('monthly', 'quarterly', 'yearly', 'student')"
      );
      await db.query(`
        INSERT INTO plans (slug, name, duration_days, price, description, is_active) VALUES
          ('monthly_with_cardio', 'Monthly · With Cardio', 30, 1500.00, NULL, 1),
          ('quarterly_with_cardio', 'Quarterly · With Cardio', 90, 3500.00, NULL, 1),
          ('half_yearly_with_cardio', 'Half Yearly · With Cardio', 180, 6000.00, NULL, 1),
          ('annual_with_cardio', 'Annual · With Cardio', 365, 8500.00, NULL, 1),
          ('monthly_without_cardio', 'Monthly · Without Cardio', 30, 1200.00, NULL, 1),
          ('quarterly_without_cardio', 'Quarterly · Without Cardio', 90, 3000.00, NULL, 1),
          ('half_yearly_without_cardio', 'Half Yearly · Without Cardio', 180, 5500.00, NULL, 1),
          ('annual_without_cardio', 'Annual · Without Cardio', 365, 7500.00, NULL, 1)
        ON DUPLICATE KEY UPDATE slug = slug
      `);
    }

    // Safely add TCP network columns to existing biometric_devices table
    await addColumnIfMissing('biometric_devices', 'ip_address', 'VARCHAR(45) DEFAULT NULL');
    await addColumnIfMissing('biometric_devices', 'subnet_mask', "VARCHAR(45) DEFAULT '255.255.255.0'");
    await addColumnIfMissing('biometric_devices', 'gateway', 'VARCHAR(45) DEFAULT NULL');
    await addColumnIfMissing('biometric_devices', 'tcp_port', 'INT NOT NULL DEFAULT 4370');
    await addColumnIfMissing('biometric_devices', 'protocol', "ENUM('zkteco_tcp', 'adms', 'webhook') NOT NULL DEFAULT 'zkteco_tcp'");
    await addColumnIfMissing('biometric_devices', 'auto_sync', 'TINYINT(1) NOT NULL DEFAULT 1');

    // Keep legacy webhook-only row marked webhook
    await db.query(
      "UPDATE biometric_devices SET protocol = 'webhook', auto_sync = 0 WHERE serial_number = 'DEV-MAIN-001' AND (ip_address IS NULL OR ip_address = '')"
    );

    // Ensure the live ZKTeco/eSSL x 2008 device (NFZ8263100751) has its TCP config
    const defaultSn = process.env.BIOMETRIC_SN || 'NFZ8263100751';
    const defaultIp = process.env.BIOMETRIC_IP || '192.168.31.124';
    const defaultSubnet = process.env.BIOMETRIC_SUBNET || '255.255.255.0';
    const defaultGateway = process.env.BIOMETRIC_GATEWAY || '192.168.31.1';
    const defaultPort = parseInt(process.env.BIOMETRIC_PORT, 10) || 4370;

    const [existingSn] = await db.query(
      'SELECT id, ip_address FROM biometric_devices WHERE serial_number = ? LIMIT 1',
      [defaultSn]
    );
    if (existingSn.length === 0) {
      const apiKey = `bio_${crypto.randomBytes(16).toString('hex')}`;
      await db.query(
        `INSERT INTO biometric_devices
           (device_name, serial_number, api_key, location, ip_address, subnet_mask, gateway, tcp_port, protocol, auto_sync, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'zkteco_tcp', 1, 1)`,
        ['Main Entrance Biometric', defaultSn, apiKey, 'Front Desk / Entrance', defaultIp, defaultSubnet, defaultGateway, defaultPort]
      );
    } else if (!existingSn[0].ip_address) {
      await db.query(
        `UPDATE biometric_devices
         SET ip_address = ?, subnet_mask = ?, gateway = ?, tcp_port = ?, protocol = 'zkteco_tcp', auto_sync = 1
         WHERE id = ?`,
        [defaultIp, defaultSubnet, defaultGateway, defaultPort, existingSn[0].id]
      );
    }

    console.log('✅ Database schema verified (staff-only auth, biometric devices/logs, whatsapp, plans, payments).');
  } catch (err) {
    console.warn('⚠️ Schema auto-init skipped:', err.message);
  }
};

module.exports = initSchema;
