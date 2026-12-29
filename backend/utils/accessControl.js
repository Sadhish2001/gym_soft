const GRACE_PERIOD_DAYS = 5;

const toLocalDateStr = (input) => {
  if (!input) return '';
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const dateDiffDays = (fromStr, toStr) => {
  const [y1, m1, d1] = fromStr.split('-').map(Number);
  const [y2, m2, d2] = toStr.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (24 * 60 * 60 * 1000));
};

const addDaysStr = (dateStr, days) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Evaluates member access with a 5-day grace period after expiry_date:
 *  - active:     daysPastExpiry <= 0          -> Allowed (door open)
 *  - grace:      1 <= daysPastExpiry <= 5     -> Allowed with renewal warning (door open)
 *  - restricted: daysPastExpiry > 5           -> BLOCKED (software + fingerprint removed from machine)
 */
const evaluateAccess = (expiryDate, referenceDate = new Date()) => {
  const expiryStr = toLocalDateStr(expiryDate);
  const refStr = toLocalDateStr(referenceDate);

  if (!expiryStr || !refStr) {
    return {
      allowed: true,
      state: 'active',
      expiryStr: expiryStr || '',
      daysPastExpiry: 0,
      graceDaysLeft: GRACE_PERIOD_DAYS,
      graceEndDate: '',
      message: ''
    };
  }

  const daysPastExpiry = dateDiffDays(expiryStr, refStr);
  const graceEndDate = addDaysStr(expiryStr, GRACE_PERIOD_DAYS);

  if (daysPastExpiry <= 0) {
    return {
      allowed: true,
      state: 'active',
      expiryStr,
      daysPastExpiry,
      graceDaysLeft: GRACE_PERIOD_DAYS,
      graceEndDate,
      message: ''
    };
  }

  if (daysPastExpiry <= GRACE_PERIOD_DAYS) {
    const graceDaysLeft = GRACE_PERIOD_DAYS - daysPastExpiry;
    return {
      allowed: true,
      state: 'grace',
      expiryStr,
      daysPastExpiry,
      graceDaysLeft,
      graceEndDate,
      message:
        graceDaysLeft === 0
          ? `Grace period (last day! Expired on ${expiryStr}). Access will be restricted tomorrow if not renewed.`
          : `Grace period: ${graceDaysLeft} day(s) left (expired on ${expiryStr}). Renew by ${graceEndDate} to avoid restriction.`
    };
  }

  return {
    allowed: false,
    state: 'restricted',
    expiryStr,
    daysPastExpiry,
    graceDaysLeft: 0,
    graceEndDate,
    message: `Access restricted: membership expired on ${expiryStr} (${daysPastExpiry} days ago, 5-day grace period ended on ${graceEndDate}). Please renew to restore access.`
  };
};

module.exports = {
  GRACE_PERIOD_DAYS,
  evaluateAccess,
  toLocalDateStr
};
