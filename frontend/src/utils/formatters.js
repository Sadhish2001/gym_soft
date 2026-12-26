export const formatCurrency = (amount) => {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2
  }).format(num);
};

export const formatDate = (value, opts) => {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString(undefined, opts || { year: 'numeric', month: 'short', day: 'numeric' });
};

export const formatTime = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
};

export const formatDuration = (minutes) => {
  const mins = Math.max(0, Math.round(Number(minutes || 0)));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

export const formatDateInput = (value) => {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const todayDateInput = () => formatDateInput(new Date());

export const getDaysUntilExpiry = (expiryDate) => {
  if (!expiryDate) return null;
  const expStr = formatDateInput(expiryDate);
  const todayStr = todayDateInput();
  if (!expStr || !todayStr) return null;
  const exp = new Date(`${expStr}T00:00:00`);
  const today = new Date(`${todayStr}T00:00:00`);
  return Math.round((exp - today) / (1000 * 60 * 60 * 24));
};

export const getMemberDisplayStatus = (member, expiringWindowDays = 7) => {
  if (!member) return { key: 'expired', label: 'Expired', daysLeft: null };
  const status = member.status || member.member_status || 'active';
  const daysLeft = getDaysUntilExpiry(member.expiry_date);

  if (status === 'expired' || (daysLeft !== null && daysLeft < 0)) {
    return { key: 'expired', label: 'Expired', daysLeft };
  }
  if (daysLeft !== null && daysLeft <= expiringWindowDays) {
    return { key: 'expiring', label: 'Expiring Soon', daysLeft };
  }
  return { key: 'active', label: 'Active', daysLeft };
};

export const formatDaysLeftLabel = (daysLeft) => {
  if (daysLeft === null || daysLeft === undefined) return '';
  if (daysLeft < 0) return `Expired ${Math.abs(daysLeft)}d ago`;
  if (daysLeft === 0) return 'Expires today';
  if (daysLeft === 1) return '1 day left';
  return `${daysLeft} days left`;
};

export const addDaysToDateInput = (dateStr, days) => {
  const base = dateStr ? new Date(`${dateStr}T00:00:00`) : new Date();
  base.setDate(base.getDate() + Number(days || 30));
  return formatDateInput(base);
};

export const getInitials = (name) => {
  if (!name) return 'G';
  return name
    .trim()
    .split(/\s+/)
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
};

export const formatMethodLabel = (method) => {
  const map = {
    cash: 'Cash',
    upi: 'UPI / GPay',
    card: 'Card',
    bank_transfer: 'Bank Transfer',
    other: 'Other'
  };
  return map[method] || method || '-';
};

export const formatPlanLabel = (slug, plans = []) => {
  if (!slug) return '-';
  const match = plans.find((p) => p.slug === slug);
  if (match?.name) return match.name;
  return String(slug)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

export const downloadCsvWithAuth = async (url, token, filename) => {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) {
    throw new Error('Export failed');
  }
  const blob = await res.blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
};

export const downloadPdfWithAuth = downloadCsvWithAuth;

export const exportRowsToCsv = (headers, rows, filename) => {
  const escape = (val) => {
    if (val === null || val === undefined) return '';
    const s = String(val);
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const lines = [headers.join(',')];
  rows.forEach((row) => lines.push(row.map(escape).join(',')));
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
};
