import React, { useState } from 'react';
import { X, Printer, Download, MessageCircle } from 'lucide-react';
import { formatCurrency, formatDate, formatMethodLabel, downloadPdfWithAuth } from '../../utils/formatters';

export default function ReceiptModal({ isOpen, payment, token, API_URL, notify, onClose }) {
  const [sendingWa, setSendingWa] = useState(false);

  if (!isOpen || !payment) return null;

  const rawAdmFee = Number(payment.admission_fee || 0);
  const rawDue = Number(payment.amount_due || 0);
  const admFee = rawAdmFee > 0 ? Math.max(0, Math.min(rawAdmFee, rawDue)) : 0;
  const planFee = Math.max(0, Number((rawDue - admFee).toFixed(2)));

  const handleDownloadPdf = async () => {
    try {
      await downloadPdfWithAuth(
        `${API_URL}/payments/${payment.id}/receipt.pdf`,
        token,
        `${payment.receipt_no || `REC-${payment.id}`}.pdf`
      );
      if (notify) notify('success', 'PDF receipt downloaded');
    } catch {
      if (notify) notify('danger', 'Failed to download PDF receipt');
    }
  };

  const handleSendWhatsApp = async () => {
    setSendingWa(true);
    try {
      const res = await fetch(`${API_URL}/whatsapp/receipt/send/${payment.id}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        if (data.result?.status === 'sent') {
          if (notify) notify('success', data.message);
        } else if (data.result?.status === 'queued_manual') {
          if (notify) notify('warning', data.message);
        } else if (notify) {
          notify('danger', data.message || 'WhatsApp delivery failed');
        }
      } else if (notify) {
        notify('danger', data.message || 'Failed to send via WhatsApp');
      }
    } catch {
      if (notify) notify('danger', 'Server connection error');
    } finally {
      setSendingWa(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '540px' }}>
        <div className="modal-header no-print">
          <h2>Payment Receipt</h2>
          <button type="button" onClick={onClose} className="close-btn">
            <X size={20} />
          </button>
        </div>

        <div className="receipt-sheet printable-receipt">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', borderBottom: '1px solid var(--glass-border)', paddingBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <img
                src="/logo.jpg"
                alt="UniversalFitness Studio"
                className="brand-logo-img receipt-logo-img"
              />
              <div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--primary)' }}>UNIVERSALFITNESS STUDIO</h3>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Official Payment Receipt</div>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--primary)' }}>{payment.receipt_no}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{formatDate(payment.payment_date)}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '18px', fontSize: '0.86rem' }}>
            <div>
              <div className="member-sub">RECEIVED FROM</div>
              <div style={{ fontWeight: 700 }}>{payment.full_name}</div>
              <div style={{ color: 'var(--text-muted)' }}>{payment.phone}</div>
              {payment.login_id && <div style={{ color: 'var(--primary)', fontSize: '0.78rem' }}>{payment.login_id}</div>}
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="member-sub">PAYMENT METHOD</div>
              <div style={{ fontWeight: 600 }}>{formatMethodLabel(payment.payment_method)}</div>
              {payment.reference_no && (
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Referred By: {payment.reference_no}</div>
              )}
              <div style={{ marginTop: '4px' }}>
                <span className={`badge badge-${payment.payment_status}`}>{payment.payment_status}</span>
              </div>
            </div>
          </div>

          <table style={{ marginBottom: '18px' }}>
            <thead>
              <tr>
                <th>Description</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <div style={{ fontWeight: 600 }}>{payment.plan_name}</div>
                  {payment.period_start && payment.period_end && (
                    <div className="member-sub">
                      Period: {formatDate(payment.period_start)} to {formatDate(payment.period_end)}
                    </div>
                  )}
                </td>
                <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 600 }}>
                  {formatCurrency(admFee > 0 ? planFee : rawDue)}
                </td>
              </tr>
              {admFee > 0 && (
                <tr>
                  <td>
                    <div style={{ fontWeight: 600 }}>Admission Fee</div>
                    <div className="member-sub">One-time joining fee</div>
                  </td>
                  <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 600 }}>
                    {formatCurrency(admFee)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div style={{ borderTop: '1px solid var(--glass-border)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.9rem' }}>
            {admFee > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Total Amount Due</span>
                <strong className="tabular-nums">{formatCurrency(payment.amount_due)}</strong>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Amount Paid</span>
              <strong className="tabular-nums" style={{ color: 'var(--success)' }}>{formatCurrency(payment.amount_paid)}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Balance Due</span>
              <strong className="tabular-nums" style={{ color: Number(payment.balance_due) > 0 ? 'var(--danger)' : 'var(--text-primary)' }}>
                {formatCurrency(payment.balance_due)}
              </strong>
            </div>
          </div>

          {payment.notes && (
            <div style={{ marginTop: '14px', fontSize: '0.8rem', color: 'var(--text-muted)', background: 'var(--bg-tertiary)', padding: '10px', borderRadius: '6px' }}>
              <strong>Note:</strong> {payment.notes}
            </div>
          )}

          <div style={{ marginTop: '22px', textAlign: 'center', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Thank you for training with us! • Recorded by: {payment.recorded_by_name || 'Staff'}
          </div>
        </div>

        <div className="modal-footer no-print" style={{ flexWrap: 'wrap' }}>
          <button type="button" onClick={onClose} className="btn btn-secondary btn-sm">
            Close
          </button>
          <button type="button" onClick={handleDownloadPdf} className="btn btn-secondary btn-sm">
            <Download size={15} /> Download PDF
          </button>
          <button type="button" onClick={handleSendWhatsApp} disabled={sendingWa} className="btn btn-success btn-sm">
            <MessageCircle size={15} /> {sendingWa ? 'Sending...' : 'Send PDF on WhatsApp'}
          </button>
          <button type="button" onClick={() => window.print()} className="btn btn-primary btn-sm">
            <Printer size={15} /> Print
          </button>
        </div>
      </div>
    </div>
  );
}
