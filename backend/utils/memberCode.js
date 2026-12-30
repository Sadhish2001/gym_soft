const LETTER_CAPACITY = 9999; // 0001..9999 per letter
const MAX_MEMBER_SEQ = 26 * LETTER_CAPACITY; // 259,974 (A0001..Z9999)

/**
 * Converts a 1-based sequence integer to member code format:
 *   1 -> A0001, 2 -> A0002, ..., 9999 -> A9999, 10000 -> B0001, ..., 259974 -> Z9999
 */
const formatMemberCode = (seq) => {
  if (!Number.isInteger(seq) || seq < 1 || seq > MAX_MEMBER_SEQ) {
    throw new Error('Member ID sequence limit reached (Z9999).');
  }
  const zeroBased = seq - 1;
  const letterIdx = Math.floor(zeroBased / LETTER_CAPACITY);
  const num = (zeroBased % LETTER_CAPACITY) + 1;
  const letter = String.fromCharCode(65 + letterIdx);
  return `${letter}${String(num).padStart(4, '0')}`;
};

/**
 * Parses an A0001..Z9999 member code back to its 1-based sequence integer.
 * Returns 0 for invalid or legacy codes (e.g. MEM1001).
 */
const parseMemberCodeSeq = (code) => {
  const match = /^([A-Z])(\d{4})$/.exec(String(code || '').trim().toUpperCase());
  if (!match) return 0;
  const letterIdx = match[1].charCodeAt(0) - 65;
  const num = parseInt(match[2], 10);
  if (num < 1 || num > LETTER_CAPACITY) return 0;
  return letterIdx * LETTER_CAPACITY + num;
};

const isStandardMemberCode = (code) => parseMemberCodeSeq(code) > 0;

/**
 * Computes the next sequential member_code strictly from the members table.
 * Does NOT read or affect owner/manager accounts in users.
 */
const getNextMemberCode = async (connection) => {
  const [rows] = await connection.query('SELECT member_code FROM members WHERE member_code IS NOT NULL');
  let maxSeq = 0;
  for (const row of rows) {
    const seq = parseMemberCodeSeq(row.member_code);
    if (seq > maxSeq) maxSeq = seq;
  }
  return formatMemberCode(maxSeq + 1);
};

/**
 * Computes the next sequential numeric biometric_id starting from 1.
 * Respects both existing numeric biometric IDs and current member count
 * (e.g. if 6 members exist, the next auto-generated Biometric ID is "7").
 */
const getNextBiometricId = async (connection) => {
  const [rows] = await connection.query('SELECT biometric_id FROM members');
  const existingSet = new Set();
  let maxNumeric = 0;
  for (const row of rows) {
    const raw = row.biometric_id ? String(row.biometric_id).trim() : '';
    if (raw) {
      existingSet.add(raw);
      if (/^\d+$/.test(raw)) {
        const val = parseInt(raw, 10);
        if (val > maxNumeric) maxNumeric = val;
      }
    }
  }
  let nextNum = Math.max(maxNumeric, rows.length) + 1;
  while (existingSet.has(String(nextNum))) {
    nextNum += 1;
  }
  return String(nextNum);
};

module.exports = {
  LETTER_CAPACITY,
  MAX_MEMBER_SEQ,
  formatMemberCode,
  parseMemberCodeSeq,
  isStandardMemberCode,
  getNextMemberCode,
  getNextBiometricId
};
