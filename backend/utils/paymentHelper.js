const toDateStr = (d) => {
  const date = new Date(d);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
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

/**
 * Inserts a payment row inside an active database transaction and returns the inserted ID & receipt number.
 */
const insertPaymentRecord = async (
  connection,
  {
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
    recorded_by
  }
) => {
  const dueNum = Number(amount_due);
  const paidNum = Number(amount_paid);
  const admissionNum =
    admission_fee === '' || admission_fee === null || admission_fee === undefined ? 0 : Number(admission_fee);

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
      plan_slug || null,
      plan_name,
      admissionNum,
      dueNum,
      paidNum,
      balance,
      status,
      payment_method || 'cash',
      payDate,
      balance > 0 ? (due_date || null) : null,
      period_start || null,
      period_end || null,
      reference_no || null,
      notes || null,
      recorded_by
    ]
  );

  return { insertId: result.insertId, receiptNo, balance, status };
};

module.exports = {
  toDateStr,
  generateReceiptNo,
  computePaymentStatus,
  insertPaymentRecord
};
