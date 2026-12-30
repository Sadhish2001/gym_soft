const db = require('../config/db');
const { buildReceiptPdfBuffer } = require('../utils/pdfGenerator');
const { sendPaymentReceiptPdf, getSettings } = require('../services/whatsappService');
const { unrestrictUserNow } = require('../services/zkDeviceService');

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

const generateReceiptNo = async (connection) => {
  const datePart = toDateStr(new Date()).replace(/-/g, '');
  const prefix = `REC-${datePart}-`;
  const [rows] = await connection.query(
    'SELECT receipt_no FROM payments WHERE receipt_no LIKE ? ORDER BY id DESC LIMIT 1',
    [`${prefix}%`]
  );
  let seq = 1;
  if (rows.length > 0 && rows[0].receipt_no) {
    const parts = rows[0].receipt_no.split('-');
    const lastSeq = parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(lastSeq)) seq = lastSeq + 1;
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
};

const computePaymentStatus = (amountDue, amountPaid) => {
  const due = Number(amountDue) || 0;
  const paid = Number(amountPaid) || 0;
  const balance = Math.max(0, Number((due - paid).toFixed(2)));
  let status = 'paid';
  if (paid <= 0 && due > 0) status = 'pending';
  else if (balance > 0) status = 'partial';
  return { balance, status };
};

// ================= PLANS MODULE =================

// @route   GET /api/payments/plans
// @desc    Get membership plans
// @access  Private (Owner/Manager)
exports.getPlans = async (req, res) => {
  try {
    const [plans] = await db.query('SELECT * FROM plans ORDER BY is_active DESC, duration_days ASC, price ASC');
    res.json(plans);
  } catch (err) {
    console.error('Get Plans Error:', err);
    res.status(500).json({ message: 'Server error retrieving membership plans' });
  }
};

const toPlanSlug = (name) => {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
};

// @route   POST /api/payments/plans
// @desc    Create a new custom membership plan (Owner only)
// @access  Private (Owner only)
exports.createPlan = async (req, res) => {
  const { name, duration_days, price, description, is_active = true } = req.body;

  if (!name || duration_days === undefined || price === undefined) {
    return res.status(400).json({ message: 'Plan name, duration days, and price are required' });
  }

  const cleanName = String(name).trim();
  const baseSlug = toPlanSlug(cleanName);
  const daysNum = Math.max(1, parseInt(duration_days, 10) || 30);
  const priceNum = Number(price);

  if (!cleanName || !baseSlug) {
    return res.status(400).json({ message: 'Please enter a valid plan name' });
  }
  if (Number.isNaN(priceNum) || priceNum < 0) {
    return res.status(400).json({ message: 'Price must be a valid non-negative number' });
  }

  try {
    let slug = baseSlug;
    const [existing] = await db.query('SELECT id FROM plans WHERE slug = ?', [slug]);
    if (existing.length > 0) {
      slug = `${baseSlug}_${Date.now().toString().slice(-4)}`;
    }

    const [result] = await db.query(
      'INSERT INTO plans (slug, name, duration_days, price, description, is_active) VALUES (?, ?, ?, ?, ?, ?)',
      [slug, cleanName, daysNum, priceNum, description ? String(description).trim() : null, is_active ? 1 : 0]
    );

    const [[created]] = await db.query('SELECT * FROM plans WHERE id = ?', [result.insertId]);
    res.status(201).json({ message: `Plan "${cleanName}" created successfully`, plan: created });
  } catch (err) {
    console.error('Create Plan Error:', err);
    res.status(500).json({ message: 'Server error creating membership plan' });
  }
};

// @route   DELETE /api/payments/plans/:id
// @desc    Delete a membership plan (Owner only)
// @access  Private (Owner only)
exports.deletePlan = async (req, res) => {
  try {
    const [result] = await db.query('DELETE FROM plans WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Plan not found' });
    }
    res.json({ message: 'Plan deleted successfully', id: req.params.id });
  } catch (err) {
    console.error('Delete Plan Error:', err);
    res.status(500).json({ message: 'Server error deleting membership plan' });
  }
};

// @route   PUT /api/payments/plans/:id
// @desc    Update membership plan pricing/details (Owner only)
// @access  Private (Owner only)
exports.updatePlan = async (req, res) => {
  const planId = req.params.id;
  const { name, duration_days, price, description, is_active } = req.body;

  if (!name || duration_days === undefined || price === undefined) {
    return res.status(400).json({ message: 'Plan name, duration days, and price are required' });
  }

  try {
    const [existing] = await db.query('SELECT * FROM plans WHERE id = ?', [planId]);
    if (existing.length === 0) {
      return res.status(404).json({ message: 'Plan not found' });
    }

    await db.query(
      'UPDATE plans SET name = ?, duration_days = ?, price = ?, description = ?, is_active = ? WHERE id = ?',
      [name, Number(duration_days), Number(price), description || null, is_active ? 1 : 0, planId]
    );

    const [[updated]] = await db.query('SELECT * FROM plans WHERE id = ?', [planId]);
    res.json({ message: 'Plan updated successfully', plan: updated });
  } catch (err) {
    console.error('Update Plan Error:', err);
    res.status(500).json({ message: 'Server error updating membership plan' });
  }
};

// @route   GET /api/payments/admission-fee
// @desc    Get global one-time admission fee setting
// @access  Private (Owner/Manager)
exports.getAdmissionFee = async (req, res) => {
  try {
    const [rows] = await db.query('SELECT admission_fee, updated_at FROM gym_settings WHERE id = 1 LIMIT 1');
    const admissionFee = rows.length > 0 ? Number(rows[0].admission_fee || 0) : 0;
    res.json({ admission_fee: admissionFee, updated_at: rows[0]?.updated_at || null });
  } catch (err) {
    console.error('Get Admission Fee Error:', err);
    res.status(500).json({ message: 'Server error retrieving admission fee' });
  }
};

// @route   PUT /api/payments/admission-fee
// @desc    Update global one-time admission fee setting (Owner only)
// @access  Private (Owner only)
exports.updateAdmissionFee = async (req, res) => {
  const { admission_fee } = req.body;
  const feeNum = admission_fee === '' || admission_fee === null || admission_fee === undefined ? 0 : Number(admission_fee);

  if (Number.isNaN(feeNum) || feeNum < 0) {
    return res.status(400).json({ message: 'Admission fee must be a valid non-negative number' });
  }

  try {
    await db.query(
      `INSERT INTO gym_settings (id, admission_fee, updated_by)
       VALUES (1, ?, ?)
       ON DUPLICATE KEY UPDATE admission_fee = VALUES(admission_fee), updated_by = VALUES(updated_by)`,
      [feeNum, req.user.id]
    );
    res.json({ message: 'Admission fee updated successfully', admission_fee: feeNum });
  } catch (err) {
    console.error('Update Admission Fee Error:', err);
    res.status(500).json({ message: 'Server error updating admission fee' });
  }
};

// ================= PAYMENTS MODULE =================

// @route   GET /api/payments/summary
// @desc    Payment KPIs, method breakdown, and 6-month trend
// @access  Private (Owner/Manager)
exports.getPaymentSummary = async (req, res) => {
  try {
    const [[todayRes]] = await db.query(
      'SELECT COALESCE(SUM(amount_paid), 0) AS collectedToday, COUNT(*) AS countToday FROM payments WHERE payment_date = CURDATE()'
    );
    const [[monthRes]] = await db.query(
      `SELECT COALESCE(SUM(amount_paid), 0) AS collectedThisMonth, COUNT(*) AS countThisMonth
       FROM payments
       WHERE YEAR(payment_date) = YEAR(CURDATE()) AND MONTH(payment_date) = MONTH(CURDATE())`
    );
    const [[totalRes]] = await db.query(
      'SELECT COALESCE(SUM(amount_paid), 0) AS totalCollected, COALESCE(SUM(balance_due), 0) AS totalPendingBalance FROM payments'
    );
    const [[pendingMembersRes]] = await db.query(
      'SELECT COUNT(DISTINCT member_id) AS pendingMembersCount FROM payments WHERE balance_due > 0'
    );
    const [[overdueRes]] = await db.query(
      'SELECT COUNT(*) AS overdueCount, COALESCE(SUM(balance_due), 0) AS overdueAmount FROM payments WHERE balance_due > 0 AND due_date IS NOT NULL AND due_date < CURDATE()'
    );
    const [[unpaidActiveRes]] = await db.query(
      `SELECT COUNT(*) AS unpaidActiveMembers
       FROM members m
       WHERE m.status = 'active'
         AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.member_id = m.id)`
    );

    const [methodBreakdown] = await db.query(
      `SELECT payment_method, COALESCE(SUM(amount_paid), 0) AS total, COUNT(*) AS count
       FROM payments
       WHERE YEAR(payment_date) = YEAR(CURDATE()) AND MONTH(payment_date) = MONTH(CURDATE())
       GROUP BY payment_method
       ORDER BY total DESC`
    );

    const [monthlyTrend] = await db.query(
      `SELECT
         DATE_FORMAT(payment_date, '%Y-%m') AS month_key,
         DATE_FORMAT(payment_date, '%b %Y') AS month_label,
         COALESCE(SUM(amount_paid), 0) AS collected,
         COALESCE(SUM(balance_due), 0) AS pending
       FROM payments
       WHERE payment_date >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 MONTH)
       GROUP BY month_key, month_label
       ORDER BY month_key ASC`
    );

    res.json({
      collectedToday: Number(todayRes.collectedToday || 0),
      countToday: todayRes.countToday || 0,
      collectedThisMonth: Number(monthRes.collectedThisMonth || 0),
      countThisMonth: monthRes.countThisMonth || 0,
      totalCollected: Number(totalRes.totalCollected || 0),
      totalPendingBalance: Number(totalRes.totalPendingBalance || 0),
      pendingMembersCount: pendingMembersRes.pendingMembersCount || 0,
      overdueCount: overdueRes.overdueCount || 0,
      overdueAmount: Number(overdueRes.overdueAmount || 0),
      unpaidActiveMembers: unpaidActiveRes.unpaidActiveMembers || 0,
      methodBreakdown: methodBreakdown.map(m => ({ ...m, total: Number(m.total) })),
      monthlyTrend: monthlyTrend.map(t => ({ ...t, collected: Number(t.collected), pending: Number(t.pending) }))
    });
  } catch (err) {
    console.error('Get Payment Summary Error:', err);
    res.status(500).json({ message: 'Server error retrieving payment summary' });
  }
};

// @route   GET /api/payments
// @desc    Paginated, filterable payment transactions
// @access  Private (Owner/Manager)
exports.getPayments = async (req, res) => {
  try {
    const {
      search = '',
      status = '',
      method = '',
      from = '',
      to = '',
      member_id = '',
      page = 1,
      limit = 20
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (pageNum - 1) * limitNum;

    let where = ' WHERE 1=1';
    const params = [];

    if (search) {
      where += ' AND (m.full_name LIKE ? OR m.phone LIKE ? OR u.username LIKE ? OR p.receipt_no LIKE ? OR p.reference_no LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }

    if (status === 'overdue') {
      where += ' AND p.balance_due > 0 AND p.due_date IS NOT NULL AND p.due_date < CURDATE()';
    } else if (status) {
      where += ' AND p.payment_status = ?';
      params.push(status);
    }

    if (method) {
      where += ' AND p.payment_method = ?';
      params.push(method);
    }

    if (member_id) {
      where += ' AND p.member_id = ?';
      params.push(member_id);
    }

    if (from) {
      where += ' AND p.payment_date >= ?';
      params.push(from);
    }

    if (to) {
      where += ' AND p.payment_date <= ?';
      params.push(to);
    }

    const [[countRes]] = await db.query(
      `SELECT COUNT(*) AS total
       FROM payments p
       JOIN members m ON p.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       ${where}`,
      params
    );

    const [payments] = await db.query(
      `SELECT
         p.*,
         m.full_name,
         m.phone,
         m.email,
         m.membership_type,
         u.username AS login_id,
         ur.username AS recorded_by_name,
         (p.balance_due > 0 AND p.due_date IS NOT NULL AND p.due_date < CURDATE()) AS is_overdue
       FROM payments p
       JOIN members m ON p.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       LEFT JOIN users ur ON p.recorded_by = ur.id
       ${where}
       ORDER BY p.payment_date DESC, p.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    const total = countRes.total || 0;
    res.json({
      payments,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(1, Math.ceil(total / limitNum))
      }
    });
  } catch (err) {
    console.error('Get Payments Error:', err);
    res.status(500).json({ message: 'Server error retrieving payments' });
  }
};

// @route   GET /api/payments/dues
// @desc    Member-wise payment status & dues tracker (for 100+ customers)
// @access  Private (Owner/Manager)
exports.getMemberDues = async (req, res) => {
  try {
    const {
      search = '',
      filter = '', // 'pending', 'partial', 'unpaid', 'paid', 'expiring'
      page = 1,
      limit = 25
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 25));
    const offset = (pageNum - 1) * limitNum;

    let where = ' WHERE 1=1';
    const params = [];

    if (search) {
      where += ' AND (m.full_name LIKE ? OR m.phone LIKE ? OR u.username LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    let having = '';
    if (filter === 'due') {
      having = ' HAVING pending_balance > 0';
    } else if (filter === 'no_payment') {
      having = ' HAVING payment_count = 0';
    } else if (filter === 'paid') {
      having = ' HAVING payment_count > 0 AND pending_balance = 0';
    } else if (filter === 'expiring') {
      where += " AND m.status = 'active' AND m.expiry_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)";
    } else if (filter === 'expired') {
      where += " AND m.status = 'expired'";
    }

    const baseQuery = `
      SELECT
        m.id AS member_id,
        m.full_name,
        m.phone,
        m.email,
        m.membership_type,
        m.status AS member_status,
        m.join_date,
        m.expiry_date,
        u.username AS login_id,
        COUNT(p.id) AS payment_count,
        COALESCE(SUM(p.amount_due), 0) AS total_billed,
        COALESCE(SUM(p.amount_paid), 0) AS total_paid,
        COALESCE(SUM(p.balance_due), 0) AS pending_balance,
        MAX(p.payment_date) AS last_payment_date,
        MIN(CASE WHEN p.balance_due > 0 THEN p.due_date END) AS next_due_date
      FROM members m
      LEFT JOIN users u ON m.user_id = u.id
      LEFT JOIN payments p ON p.member_id = m.id
      ${where}
      GROUP BY m.id, m.full_name, m.phone, m.email, m.membership_type, m.status, m.join_date, m.expiry_date, u.username
      ${having}
    `;

    const [[countRes]] = await db.query(`SELECT COUNT(*) AS total FROM (${baseQuery}) AS t`, params);

    const [rows] = await db.query(
      `${baseQuery} ORDER BY pending_balance DESC, m.expiry_date ASC LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    const total = countRes.total || 0;
    res.json({
      dues: rows.map(r => ({
        ...r,
        total_billed: Number(r.total_billed),
        total_paid: Number(r.total_paid),
        pending_balance: Number(r.pending_balance),
        overall_status:
          Number(r.pending_balance) > 0
            ? (Number(r.total_paid) > 0 ? 'partial' : 'pending')
            : (r.payment_count > 0 ? 'paid' : 'unrecorded')
      })),
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(1, Math.ceil(total / limitNum))
      }
    });
  } catch (err) {
    console.error('Get Member Dues Error:', err);
    res.status(500).json({ message: 'Server error retrieving member dues' });
  }
};

// @route   GET /api/payments/member/:memberId
// @desc    Get payment history for a single member
// @access  Private (Owner/Manager or self member)
exports.getMemberPayments = async (req, res) => {
  const { memberId } = req.params;
  const { role, id: userId } = req.user;

  try {
    const [members] = await db.query('SELECT * FROM members WHERE id = ?', [memberId]);
    if (members.length === 0) {
      return res.status(404).json({ message: 'Member not found' });
    }
    if (role === 'member' && members[0].user_id !== userId) {
      return res.status(403).json({ message: 'Forbidden: You cannot view payment records for another member' });
    }

    const [payments] = await db.query(
      `SELECT p.*, ur.username AS recorded_by_name
       FROM payments p
       LEFT JOIN users ur ON p.recorded_by = ur.id
       WHERE p.member_id = ?
       ORDER BY p.payment_date DESC, p.created_at DESC`,
      [memberId]
    );

    const summary = payments.reduce(
      (acc, p) => {
        acc.totalBilled += Number(p.amount_due || 0);
        acc.totalPaid += Number(p.amount_paid || 0);
        acc.totalPending += Number(p.balance_due || 0);
        return acc;
      },
      { totalBilled: 0, totalPaid: 0, totalPending: 0 }
    );

    res.json({
      payments,
      summary,
      member: {
        id: members[0].id,
        apply_admission_fee: members[0].apply_admission_fee === undefined ? 1 : Number(members[0].apply_admission_fee)
      }
    });
  } catch (err) {
    console.error('Get Member Payments Error:', err);
    res.status(500).json({ message: 'Server error retrieving member payments' });
  }
};

// @route   POST /api/payments
// @desc    Record a new payment (and optionally renew membership)
// @access  Private (Owner/Manager)
exports.createPayment = async (req, res) => {
  const {
    member_id,
    plan_slug,
    plan_name,
    admission_fee = 0,
    amount_due,
    amount_paid,
    payment_method = 'cash',
    payment_date,
    due_date,
    period_start,
    period_end,
    reference_no,
    notes,
    renew_membership = false
  } = req.body;

  if (!member_id || !plan_name || amount_due === undefined || amount_paid === undefined) {
    return res.status(400).json({ message: 'Member, plan name, amount due, and amount paid are required' });
  }

  const dueNum = Number(amount_due);
  const paidNum = Number(amount_paid);
  const admissionNum =
    admission_fee === '' || admission_fee === null || admission_fee === undefined ? 0 : Number(admission_fee);
  if (
    Number.isNaN(dueNum) ||
    dueNum < 0 ||
    Number.isNaN(paidNum) ||
    paidNum < 0 ||
    Number.isNaN(admissionNum) ||
    admissionNum < 0
  ) {
    return res.status(400).json({ message: 'Amounts must be valid non-negative numbers' });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();

    const [members] = await connection.query('SELECT * FROM members WHERE id = ?', [member_id]);
    if (members.length === 0) {
      await connection.rollback();
      return res.status(404).json({ message: 'Member not found' });
    }
    const member = members[0];

    const receiptNo = await generateReceiptNo(connection);
    const { balance, status } = computePaymentStatus(dueNum, paidNum);
    const payDate = payment_date || toDateStr(new Date());

    const [result] = await connection.query(
      `INSERT INTO payments (
         receipt_no, member_id, plan_slug, plan_name,
         admission_fee, amount_due, amount_paid, balance_due, payment_status,
         payment_method, payment_date, due_date,
         period_start, period_end, reference_no, notes, recorded_by
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        receiptNo,
        member_id,
        plan_slug || member.membership_type,
        plan_name,
        admissionNum,
        dueNum,
        paidNum,
        balance,
        status,
        payment_method,
        payDate,
        balance > 0 ? (due_date || null) : null,
        period_start || null,
        period_end || null,
        reference_no || null,
        notes || null,
        req.user.id
      ]
    );

    if (renew_membership && period_end) {
      const newPlan = plan_slug && String(plan_slug).trim() ? String(plan_slug).trim() : member.membership_type;
      await connection.query(
        "UPDATE members SET membership_type = ?, expiry_date = ?, status = 'active', updated_by = ? WHERE id = ?",
        [newPlan, period_end, req.user.id, member_id]
      );
    }

    await connection.commit();

    // If renewing a previously restricted member, automatically restore their fingerprint on the biometric machine!
    if (renew_membership && period_end && member.biometric_id && member.access_restricted) {
      unrestrictUserNow({
        member_id: member.id,
        biometric_id: member.biometric_id,
        full_name: member.full_name
      }).catch((err) => console.error('Biometric auto-restore on renewal error:', err.message));
    }

    const [[created]] = await db.query(
      `SELECT p.*, m.full_name, m.phone, m.email, COALESCE(m.member_code, u.username) AS login_id, ur.username AS recorded_by_name
       FROM payments p
       JOIN members m ON p.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       LEFT JOIN users ur ON p.recorded_by = ur.id
       WHERE p.id = ?`,
      [result.insertId]
    );

    // Automatically generate PDF receipt and send via WhatsApp (non-blocking for payment save)
    let whatsapp = null;
    try {
      whatsapp = await sendPaymentReceiptPdf(created, { sentBy: req.user.id });
    } catch (waErr) {
      console.error('Auto WhatsApp Receipt Error:', waErr.message);
      whatsapp = { status: 'failed', error: waErr.message };
    }

    res.status(201).json({
      message: renew_membership
        ? `Payment recorded (${receiptNo}) & membership renewed`
        : `Payment recorded successfully (${receiptNo})`,
      payment: created,
      whatsapp
    });
  } catch (err) {
    await connection.rollback();
    console.error('Create Payment Error:', err);
    res.status(500).json({ message: 'Server error recording payment' });
  } finally {
    connection.release();
  }
};

// @route   POST /api/payments/:id/settle
// @desc    Add a follow-up payment toward a partial/pending invoice
// @access  Private (Owner/Manager)
exports.settlePayment = async (req, res) => {
  const paymentId = req.params.id;
  const { amount, payment_method, reference_no, notes } = req.body;
  const addAmount = Number(amount);

  if (Number.isNaN(addAmount) || addAmount <= 0) {
    return res.status(400).json({ message: 'Settlement amount must be greater than zero' });
  }

  try {
    const [rows] = await db.query('SELECT * FROM payments WHERE id = ?', [paymentId]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Payment record not found' });
    }

    const existing = rows[0];
    const newPaid = Number((Number(existing.amount_paid) + addAmount).toFixed(2));
    const { balance, status } = computePaymentStatus(existing.amount_due, newPaid);
    const noteAppend = notes
      ? `${existing.notes ? existing.notes + ' | ' : ''}Settled +${addAmount}: ${notes}`
      : `${existing.notes ? existing.notes + ' | ' : ''}Settled +${addAmount} on ${toDateStr(new Date())}`;

    await db.query(
      `UPDATE payments
       SET amount_paid = ?, balance_due = ?, payment_status = ?,
           payment_method = ?, reference_no = ?, notes = ?,
           due_date = ?, recorded_by = ?
       WHERE id = ?`,
      [
        newPaid,
        balance,
        status,
        payment_method || existing.payment_method,
        reference_no || existing.reference_no,
        noteAppend.slice(0, 255),
        balance > 0 ? existing.due_date : null,
        req.user.id,
        paymentId
      ]
    );

    const [[updated]] = await db.query(
      `SELECT p.*, m.full_name, m.phone, m.email, COALESCE(m.member_code, u.username) AS login_id, ur.username AS recorded_by_name
       FROM payments p
       JOIN members m ON p.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       LEFT JOIN users ur ON p.recorded_by = ur.id
       WHERE p.id = ?`,
      [paymentId]
    );

    let whatsapp = null;
    try {
      whatsapp = await sendPaymentReceiptPdf(updated, { sentBy: req.user.id });
    } catch (waErr) {
      console.error('Auto WhatsApp Settle Receipt Error:', waErr.message);
      whatsapp = { status: 'failed', error: waErr.message };
    }

    res.json({
      message: balance === 0 ? 'Invoice settled in full!' : `Partial settlement recorded. Remaining balance: ${balance}`,
      payment: updated,
      whatsapp
    });
  } catch (err) {
    console.error('Settle Payment Error:', err);
    res.status(500).json({ message: 'Server error settling payment' });
  }
};

// @route   PUT /api/payments/:id
// @desc    Update a payment record
// @access  Private (Owner/Manager)
exports.updatePayment = async (req, res) => {
  const paymentId = req.params.id;
  const {
    plan_name,
    admission_fee,
    amount_due,
    amount_paid,
    payment_method,
    payment_date,
    due_date,
    period_start,
    period_end,
    reference_no,
    notes
  } = req.body;

  try {
    const [rows] = await db.query('SELECT * FROM payments WHERE id = ?', [paymentId]);
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Payment record not found' });
    }
    const existing = rows[0];
    const admNum =
      admission_fee !== undefined
        ? Number(admission_fee || 0)
        : Number(existing.admission_fee || 0);
    const dueNum = amount_due !== undefined ? Number(amount_due) : Number(existing.amount_due);
    const paidNum = amount_paid !== undefined ? Number(amount_paid) : Number(existing.amount_paid);
    const { balance, status } = computePaymentStatus(dueNum, paidNum);

    await db.query(
      `UPDATE payments
       SET plan_name = ?, admission_fee = ?, amount_due = ?, amount_paid = ?, balance_due = ?, payment_status = ?,
           payment_method = ?, payment_date = ?, due_date = ?, period_start = ?, period_end = ?,
           reference_no = ?, notes = ?, recorded_by = ?
       WHERE id = ?`,
      [
        plan_name || existing.plan_name,
        admNum,
        dueNum,
        paidNum,
        balance,
        status,
        payment_method || existing.payment_method,
        payment_date || existing.payment_date,
        balance > 0 ? (due_date !== undefined ? due_date || null : existing.due_date) : null,
        period_start !== undefined ? period_start || null : existing.period_start,
        period_end !== undefined ? period_end || null : existing.period_end,
        reference_no !== undefined ? reference_no || null : existing.reference_no,
        notes !== undefined ? notes || null : existing.notes,
        req.user.id,
        paymentId
      ]
    );

    const [[updated]] = await db.query(
      `SELECT p.*, m.full_name, m.phone, m.email, u.username AS login_id, ur.username AS recorded_by_name
       FROM payments p
       JOIN members m ON p.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       LEFT JOIN users ur ON p.recorded_by = ur.id
       WHERE p.id = ?`,
      [paymentId]
    );

    res.json({ message: 'Payment updated successfully', payment: updated });
  } catch (err) {
    console.error('Update Payment Error:', err);
    res.status(500).json({ message: 'Server error updating payment' });
  }
};

// @route   DELETE /api/payments/:id
// @desc    Delete payment record (Owner only)
// @access  Private (Owner only)
exports.deletePayment = async (req, res) => {
  const paymentId = req.params.id;
  try {
    const [result] = await db.query('DELETE FROM payments WHERE id = ?', [paymentId]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Payment record not found' });
    }
    res.json({ message: 'Payment record deleted successfully', id: paymentId });
  } catch (err) {
    console.error('Delete Payment Error:', err);
    res.status(500).json({ message: 'Server error deleting payment' });
  }
};

// @route   GET /api/payments/:id/receipt.pdf
// @desc    Generate & download PDF receipt for a payment
// @access  Private (Owner/Manager)
exports.downloadReceiptPdf = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT p.*, m.full_name, m.phone, m.email, COALESCE(m.member_code, u.username) AS login_id, ur.username AS recorded_by_name
       FROM payments p
       JOIN members m ON p.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       LEFT JOIN users ur ON p.recorded_by = ur.id
       WHERE p.id = ? LIMIT 1`,
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Payment record not found' });
    }
    const payment = rows[0];
    const settings = await getSettings();
    const pdfBuffer = buildReceiptPdfBuffer(payment, settings.gym_name || 'UniversalFitness Studio');
    const filename = `${String(payment.receipt_no || `REC-${payment.id}`).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.send(pdfBuffer);
  } catch (err) {
    console.error('Download Receipt PDF Error:', err);
    res.status(500).json({ message: 'Server error generating receipt PDF' });
  }
};

// @route   GET /api/payments/export
// @desc    Export filtered payments as CSV
// @access  Private (Owner/Manager)
exports.exportPaymentsCsv = async (req, res) => {
  try {
    const { search = '', status = '', method = '', from = '', to = '' } = req.query;
    let where = ' WHERE 1=1';
    const params = [];

    if (search) {
      where += ' AND (m.full_name LIKE ? OR m.phone LIKE ? OR u.username LIKE ? OR p.receipt_no LIKE ? OR p.reference_no LIKE ?)';
      const like = `%${search}%`;
      params.push(like, like, like, like, like);
    }
    if (status === 'overdue') {
      where += ' AND p.balance_due > 0 AND p.due_date IS NOT NULL AND p.due_date < CURDATE()';
    } else if (status) {
      where += ' AND p.payment_status = ?';
      params.push(status);
    }
    if (method) {
      where += ' AND p.payment_method = ?';
      params.push(method);
    }
    if (from) {
      where += ' AND p.payment_date >= ?';
      params.push(from);
    }
    if (to) {
      where += ' AND p.payment_date <= ?';
      params.push(to);
    }

    const [rows] = await db.query(
      `SELECT p.*, m.full_name, m.phone, u.username AS login_id, ur.username AS recorded_by_name
       FROM payments p
       JOIN members m ON p.member_id = m.id
       LEFT JOIN users u ON m.user_id = u.id
       LEFT JOIN users ur ON p.recorded_by = ur.id
       ${where}
       ORDER BY p.payment_date DESC, p.created_at DESC`,
      params
    );

    const headers = [
      'Receipt No', 'Date', 'Login ID', 'Member Name', 'Phone', 'Plan',
      'Admission Fee', 'Amount Due', 'Amount Paid', 'Balance Due', 'Status', 'Method',
      'Period Start', 'Period End', 'Reference No', 'Recorded By', 'Notes'
    ];
    const lines = [headers.join(',')];
    for (const r of rows) {
      lines.push([
        escapeCsv(r.receipt_no),
        escapeCsv(r.payment_date ? toDateStr(r.payment_date) : ''),
        escapeCsv(r.login_id || ''),
        escapeCsv(r.full_name),
        escapeCsv(r.phone),
        escapeCsv(r.plan_name),
        escapeCsv(r.admission_fee || 0),
        escapeCsv(r.amount_due),
        escapeCsv(r.amount_paid),
        escapeCsv(r.balance_due),
        escapeCsv(r.payment_status),
        escapeCsv(r.payment_method),
        escapeCsv(r.period_start ? toDateStr(r.period_start) : ''),
        escapeCsv(r.period_end ? toDateStr(r.period_end) : ''),
        escapeCsv(r.reference_no || ''),
        escapeCsv(r.recorded_by_name || ''),
        escapeCsv(r.notes || '')
      ].join(','));
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="payments_report_${toDateStr(new Date())}.csv"`);
    res.send(lines.join('\n'));
  } catch (err) {
    console.error('Export Payments CSV Error:', err);
    res.status(500).json({ message: 'Server error exporting payments CSV' });
  }
};
