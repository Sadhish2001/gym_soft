-- Database initialization script for UniversalFitness Studio Gym Management Software
-- Staff-Only RBAC (Owner & Manager) + Biometric Attendance Automation + Payment Modules

CREATE DATABASE IF NOT EXISTS gym_db;
USE gym_db;

-- Table for Staff login access (Owners and Managers only)
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    email VARCHAR(100) NULL UNIQUE,
    role ENUM('owner', 'manager', 'member') NOT NULL DEFAULT 'manager',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table for Membership Plans catalog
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
);

-- Table for Gym-wide Billing Settings (Separate One-Time Admission Fee)
CREATE TABLE IF NOT EXISTS gym_settings (
    id INT PRIMARY KEY DEFAULT 1,
    admission_fee DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    updated_by INT DEFAULT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

-- Table for Gym Members details (no portal login required; linked by biometric_id)
CREATE TABLE IF NOT EXISTS members (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNIQUE DEFAULT NULL, -- Legacy optional link
    member_code VARCHAR(30) UNIQUE DEFAULT NULL, -- Auto-generated Member ID: A0001..A9999, B0001..Z9999
    biometric_id VARCHAR(50) UNIQUE DEFAULT NULL, -- Biometric machine Enroll/User ID
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) DEFAULT NULL,
    phone VARCHAR(20) NOT NULL,
    aadhaar_number VARCHAR(20) UNIQUE DEFAULT NULL,
    status ENUM('active', 'expired') DEFAULT 'active',
    join_date DATE NOT NULL,
    expiry_date DATE NOT NULL,
    membership_type VARCHAR(50) NOT NULL,
    apply_admission_fee TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_by INT DEFAULT NULL,
    updated_by INT DEFAULT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_members_status_expiry (status, expiry_date),
    INDEX idx_members_phone (phone),
    INDEX idx_members_aadhaar (aadhaar_number),
    INDEX idx_members_type (membership_type),
    INDEX idx_members_biometric (biometric_id)
);

-- Table for Biometric Machines / Attendance Devices
CREATE TABLE IF NOT EXISTS biometric_devices (
    id INT AUTO_INCREMENT PRIMARY KEY,
    device_name VARCHAR(100) NOT NULL,
    serial_number VARCHAR(80) NOT NULL UNIQUE,
    api_key VARCHAR(100) NOT NULL UNIQUE,
    location VARCHAR(120) DEFAULT NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    last_sync_at TIMESTAMP NULL DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Table for Member Attendance / Check-ins & Check-outs
CREATE TABLE IF NOT EXISTS checkins (
    id INT AUTO_INCREMENT PRIMARY KEY,
    member_id INT NOT NULL,
    check_in_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    check_out_time TIMESTAMP NULL DEFAULT NULL,
    source ENUM('manual', 'biometric', 'import') NOT NULL DEFAULT 'manual',
    device_id VARCHAR(80) DEFAULT NULL,
    notes VARCHAR(255) DEFAULT NULL,
    recorded_by INT DEFAULT NULL,
    FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
    FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_checkins_member_out (member_id, check_out_time),
    INDEX idx_checkins_time (check_in_time)
);

-- Table for Raw Biometric Punch Audit Logs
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
    FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL,
    INDEX idx_biometric_logs_time (punch_time),
    INDEX idx_biometric_logs_bio_id (biometric_id)
);

-- Table for Member Payments / Billing / Receipts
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
    FOREIGN KEY (recorded_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_payments_member_date (member_id, payment_date),
    INDEX idx_payments_status (payment_status),
    INDEX idx_payments_date (payment_date)
);

-- Table for WhatsApp Automation Settings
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
);

-- Table for WhatsApp Message & PDF Receipt Delivery Logs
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
    FOREIGN KEY (sent_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_wa_logs_reminder (member_id, message_type, reminder_date),
    INDEX idx_wa_logs_created (created_at)
);

-- Seed default Gym Owner account (default username: 'owner', default password: 'owner@123')
INSERT INTO users (username, password, email, role)
VALUES ('owner', 'owner@123', 'owner@gym.com', 'owner')
ON DUPLICATE KEY UPDATE username = username;

-- Seed default WhatsApp automation configuration (5-day expiry reminder daily at 12:00 PM)
INSERT INTO whatsapp_settings (
    id, provider, gym_name, default_country_code,
    auto_send_expiry, expiry_reminder_days, reminder_send_time, auto_send_receipt,
    expiry_message_template, receipt_message_template
) VALUES (
    1, 'qr_web', 'UniversalFitness Studio', '91',
    1, 5, '12:00', 1,
    'Hello {name}, friendly reminder from {gym_name}: your {plan} membership expires on {expiry_date} ({days_left} day(s) remaining). Please renew to continue uninterrupted workouts!',
    'Hello {name}, thank you for your payment at {gym_name}! Receipt: {receipt_no} | Plan: {plan} | Paid: Rs. {amount_paid} | Balance: Rs. {balance_due}. Your PDF receipt is attached.'
)
ON DUPLICATE KEY UPDATE id = id;

INSERT INTO gym_settings (id, admission_fee)
VALUES (1, 0.00)
ON DUPLICATE KEY UPDATE id = id;

-- Seed default standard membership plans
INSERT INTO plans (slug, name, duration_days, price, description, is_active) VALUES
    ('monthly', 'Monthly Plan', 30, 1000.00, 'Standard 1-month full gym access', 1),
    ('quarterly', 'Quarterly Plan', 90, 2700.00, '3-month plan with 10% savings', 1),
    ('yearly', 'Yearly Plan', 365, 9600.00, 'Annual membership with best value', 1),
    ('student', 'Student Plan', 30, 700.00, 'Discounted monthly plan for students', 1)
ON DUPLICATE KEY UPDATE slug = slug;

-- Seed default main entrance biometric device (with ready-to-use API key)
INSERT INTO biometric_devices (device_name, serial_number, api_key, location, is_active)
VALUES ('Main Entrance Biometric', 'DEV-MAIN-001', 'bio_gym_main_default_key_2026', 'Front Desk / Entrance', 1)
ON DUPLICATE KEY UPDATE serial_number = serial_number;

