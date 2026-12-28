const fs = require('fs');
const path = require('path');

const RECEIPTS_DIR = path.join(__dirname, '..', 'receipts');

const ensureReceiptsDir = () => {
  if (!fs.existsSync(RECEIPTS_DIR)) {
    fs.mkdirSync(RECEIPTS_DIR, { recursive: true });
  }
};

// Escape text for PDF literal strings using printable ASCII (WinAnsi-safe)
const pdfEscape = (val) => {
  const str = String(val ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
  return str;
};

const formatDateShort = (val) => {
  if (!val) return '-';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val).slice(0, 10);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
};

const formatMoney = (val) => {
  const num = Number(val || 0);
  return `Rs. ${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  })}`;
};

const methodLabel = (m) => {
  const map = {
    cash: 'Cash',
    upi: 'UPI / GPay',
    card: 'Card',
    bank_transfer: 'Bank Transfer',
    other: 'Other'
  };
  return map[m] || m || '-';
};

/**
 * Generates a crisp, standards-compliant PDF 1.4 Buffer for a payment receipt
 * with zero external dependencies (uses standard Helvetica / Helvetica-Bold fonts).
 */
const buildReceiptPdfBuffer = (payment, gymName = 'FlexTrack Gym') => {
  const W = 595; // A4 width (pt)
  const H = 842; // A4 height (pt)

  const cmds = [];
  const fillRect = (x, y, w, h, r, g, b) => {
    cmds.push(`${r} ${g} ${b} rg ${x} ${y} ${w} ${h} re f`);
  };
  const strokeRect = (x, y, w, h, r, g, b, lw = 1) => {
    cmds.push(`${lw} w ${r} ${g} ${b} RG ${x} ${y} ${w} ${h} re S`);
  };
  const drawLine = (x1, y1, x2, y2, r, g, b, lw = 0.75) => {
    cmds.push(`${lw} w ${r} ${g} ${b} RG ${x1} ${y1} m ${x2} ${y2} l S`);
  };
  const drawText = (text, x, y, size = 10, bold = false, r = 0.06, g = 0.09, b = 0.16) => {
    const fontKey = bold ? '/F2' : '/F1';
    cmds.push(`BT ${fontKey} ${size} Tf ${r} ${g} ${b} rg 1 0 0 1 ${x} ${y} Tm (${pdfEscape(text)}) Tj ET`);
  };
  const drawRightText = (text, rightX, y, size = 10, bold = false, r = 0.06, g = 0.09, b = 0.16) => {
    // Approximate width for Helvetica standard characters (~0.52 * size avg)
    const str = String(text ?? '').replace(/₹/g, 'Rs. ');
    const approxWidth = str.length * size * (bold ? 0.56 : 0.52);
    drawText(str, Math.max(40, rightX - approxWidth), y, size, bold, r, g, b);
  };

  // Pure white page background
  fillRect(0, 0, W, H, 1, 1, 1);

  // Outer subtle card border
  strokeRect(36, 120, W - 72, H - 156, 0.88, 0.91, 0.94, 1);

  // Top Royal Blue Accent Banner (#2563eb)
  fillRect(36, H - 134, W - 72, 98, 0.145, 0.388, 0.922);

  // Brand & Title in header banner
  drawText(String(gymName || 'FlexTrack Gym').toUpperCase(), 62, H - 78, 22, true, 1, 1, 1);
  drawText('OFFICIAL MEMBERSHIP PAYMENT RECEIPT', 62, H - 102, 10, false, 0.86, 0.92, 1);

  // Receipt No & Date right side of banner
  drawRightText(payment.receipt_no || 'REC-0001', W - 62, H - 78, 13, true, 1, 1, 1);
  drawRightText(`Date: ${formatDateShort(payment.payment_date)}`, W - 62, H - 102, 10, false, 0.86, 0.92, 1);

  // Member & Payment Meta Info Box
  const infoTop = H - 166;
  fillRect(62, infoTop - 98, W - 124, 98, 0.973, 0.980, 0.988);
  strokeRect(62, infoTop - 98, W - 124, 98, 0.886, 0.910, 0.941, 0.8);

  drawText('RECEIVED FROM', 78, infoTop - 22, 8, true, 0.39, 0.45, 0.55);
  drawText(payment.full_name || 'Member', 78, infoTop - 42, 13, true, 0.06, 0.09, 0.16);
  drawText(`Phone: ${payment.phone || '-'}`, 78, infoTop - 60, 9.5, false, 0.28, 0.33, 0.41);
  if (payment.login_id || payment.member_code) {
    drawText(`Member ID: ${payment.member_code || payment.login_id}`, 78, infoTop - 77, 9.5, false, 0.145, 0.388, 0.922);
  }

  drawText('PAYMENT DETAILS', 340, infoTop - 22, 8, true, 0.39, 0.45, 0.55);
  drawText(`Method: ${methodLabel(payment.payment_method)}`, 340, infoTop - 42, 10, true, 0.06, 0.09, 0.16);
  const statusUpper = String(payment.payment_status || 'paid').toUpperCase();
  const statusColor =
    statusUpper === 'PAID'
      ? [0.02, 0.59, 0.41]
      : statusUpper === 'PARTIAL'
        ? [0.85, 0.47, 0.02]
        : [0.86, 0.15, 0.15];
  drawText(`Status: ${statusUpper}`, 340, infoTop - 60, 10, true, ...statusColor);
  if (payment.reference_no) {
    drawText(`Referred By: ${String(payment.reference_no).slice(0, 32)}`, 340, infoTop - 77, 9, false, 0.28, 0.33, 0.41);
  }

  // Table Header
  const tableTop = infoTop - 130;
  fillRect(62, tableTop - 30, W - 124, 30, 0.945, 0.961, 0.976);
  drawLine(62, tableTop, W - 62, tableTop, 0.80, 0.84, 0.88, 1);
  drawLine(62, tableTop - 30, W - 62, tableTop - 30, 0.80, 0.84, 0.88, 1);

  drawText('DESCRIPTION', 78, tableTop - 19, 8.5, true, 0.28, 0.33, 0.41);
  drawText('COVERAGE PERIOD', 270, tableTop - 19, 8.5, true, 0.28, 0.33, 0.41);
  drawRightText('AMOUNT DUE', W - 78, tableTop - 19, 8.5, true, 0.28, 0.33, 0.41);

  // Table Rows (Plan + optional One-Time Admission Fee)
  const rawAdmFee = Number(payment.admission_fee || 0);
  const rawDue = Number(payment.amount_due || 0);
  const admFee = rawAdmFee > 0 ? Math.max(0, Math.min(rawAdmFee, rawDue)) : 0;
  const planFee = Math.max(0, Number((rawDue - admFee).toFixed(2)));

  const rowY = tableTop - 66;
  drawText(payment.plan_name || 'Gym Membership', 78, rowY + 6, 11, true, 0.06, 0.09, 0.16);
  if (payment.period_start && payment.period_end) {
    drawText(`${formatDateShort(payment.period_start)} to ${formatDateShort(payment.period_end)}`, 270, rowY + 6, 9.5, false, 0.28, 0.33, 0.41);
  } else {
    drawText('-', 270, rowY + 6, 9.5, false, 0.28, 0.33, 0.41);
  }
  drawRightText(formatMoney(admFee > 0 ? planFee : rawDue), W - 78, rowY + 6, 11, true, 0.06, 0.09, 0.16);

  let dividerY = rowY - 14;
  if (admFee > 0) {
    const admRowY = rowY - 22;
    drawText('Admission Fee (One-Time Joining)', 78, admRowY + 6, 10, false, 0.28, 0.33, 0.41);
    drawText('One-time', 270, admRowY + 6, 9.5, false, 0.28, 0.33, 0.41);
    drawRightText(formatMoney(admFee), W - 78, admRowY + 6, 10, true, 0.06, 0.09, 0.16);
    dividerY = admRowY - 14;
  }

  drawLine(62, dividerY, W - 62, dividerY, 0.88, 0.91, 0.94, 0.8);

  // Totals Summary Box
  const sumTop = dividerY - 24;
  fillRect(310, sumTop - 94, W - 372, 94, 0.973, 0.980, 0.988);
  strokeRect(310, sumTop - 94, W - 372, 94, 0.886, 0.910, 0.941, 0.8);

  drawText('Total Amount Due', 326, sumTop - 24, 9.5, false, 0.28, 0.33, 0.41);
  drawRightText(formatMoney(payment.amount_due), W - 78, sumTop - 24, 10, true, 0.06, 0.09, 0.16);

  drawText('Amount Paid', 326, sumTop - 49, 10, true, 0.02, 0.59, 0.41);
  drawRightText(formatMoney(payment.amount_paid), W - 78, sumTop - 49, 11.5, true, 0.02, 0.59, 0.41);

  drawLine(324, sumTop - 62, W - 74, sumTop - 62, 0.85, 0.88, 0.92, 0.8);

  const balNum = Number(payment.balance_due || 0);
  const balColor = balNum > 0 ? [0.86, 0.15, 0.15] : [0.06, 0.09, 0.16];
  drawText('Balance Due', 326, sumTop - 80, 10, true, ...balColor);
  drawRightText(formatMoney(balNum), W - 78, sumTop - 80, 11, true, ...balColor);

  if (balNum > 0 && payment.due_date) {
    drawText(`Balance Due Date: ${formatDateShort(payment.due_date)}`, 62, sumTop - 24, 9.5, true, 0.86, 0.15, 0.15);
  }
  if (payment.notes) {
    drawText('NOTES', 62, sumTop - 49, 8, true, 0.39, 0.45, 0.55);
    drawText(String(payment.notes).slice(0, 48), 62, sumTop - 65, 9, false, 0.28, 0.33, 0.41);
  }

  // Footer
  drawLine(62, 195, W - 62, 195, 0.88, 0.91, 0.94, 0.8);
  drawText('Thank you for training with us! Stay consistent, stay strong.', 62, 174, 10, true, 0.145, 0.388, 0.922);
  drawText(`Recorded By: ${payment.recorded_by_name || 'Staff'}   |   Computer-generated receipt (no signature required).`, 62, 154, 8.5, false, 0.39, 0.45, 0.55);

  const contentStream = cmds.join('\n');
  const streamLen = Buffer.byteLength(contentStream, 'utf8');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n`,
    `4 0 obj\n<< /Length ${streamLen} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
};

const saveReceiptPdf = (payment, gymName = 'FlexTrack Gym') => {
  ensureReceiptsDir();
  const safeName = `${String(payment.receipt_no || `REC-${payment.id}`).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
  const filePath = path.join(RECEIPTS_DIR, safeName);
  const buffer = buildReceiptPdfBuffer(payment, gymName);
  fs.writeFileSync(filePath, buffer);
  return { filename: safeName, filePath, buffer };
};

module.exports = {
  buildReceiptPdfBuffer,
  saveReceiptPdf,
  RECEIPTS_DIR
};
