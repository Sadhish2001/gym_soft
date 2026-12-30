import React, { useState, useEffect, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { Menu, CheckCircle, AlertCircle, Loader2, Plus, CreditCard } from 'lucide-react';

import Sidebar from './Sidebar';
import OverviewModule from './modules/OverviewModule';
import MembersModule from './modules/MembersModule';
import PlansModule from './modules/PlansModule';
import AttendanceModule from './modules/AttendanceModule';
import PaymentsModule from './modules/PaymentsModule';
import WhatsAppModule from './modules/WhatsAppModule';
import ManagersModule from './modules/ManagersModule';

import MemberModal from './modals/MemberModal';
import MemberDetailsModal from './modals/MemberDetailsModal';
import PaymentModal from './modals/PaymentModal';
import ReceiptModal from './modals/ReceiptModal';
import ManagerModal from './modals/ManagerModal';

const MODULE_META = {
  overview: { title: 'Dashboard Overview', subtitle: 'Live floor snapshot, revenue & quick front-desk controls' },
  members: { title: 'Members Directory', subtitle: 'Search, manage, and track all gym customers' },
  plans: { title: 'Plan Management', subtitle: 'Manage default & custom membership plans and pricing' },
  attendance: { title: 'Attendance Module', subtitle: 'Real-time check-in, check-out & daily attendance logs' },
  payments: { title: 'Payment Management', subtitle: 'Billing, receipts, member dues tracker & plans' },
  whatsapp: { title: 'WhatsApp Automation', subtitle: 'Daily 12:00 PM expiry reminders & auto PDF receipts' },
  managers: { title: 'Managers & Staff', subtitle: 'Manage front-desk manager accounts' }
};

export default function Dashboard() {
  const { user, token, loading, logout, API_URL } = useContext(AuthContext);
  const navigate = useNavigate();

  const [activeModule, setActiveModule] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Core Data
  const [members, setMembers] = useState([]);
  const [allMembers, setAllMembers] = useState([]);
  const [managers, setManagers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [admissionFee, setAdmissionFee] = useState(0);
  const [stats, setStats] = useState({
    totalMembers: 0,
    activeMembers: 0,
    expiringSoon: 0,
    expiredMembers: 0,
    checkinsToday: 0,
    currentlyInside: 0,
    collectedThisMonth: 0,
    collectedToday: 0,
    pendingBalance: 0,
    pendingMembersCount: 0,
    recentCheckins: [],
    recentPayments: []
  });

  // Member Directory Filters
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterType, setFilterType] = useState('');

  // Notifications & refresh counter
  const [notification, setNotification] = useState({ type: '', message: '' });
  const [paymentRefreshKey, setPaymentRefreshKey] = useState(0);

  // Modal States
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [nextBiometricId, setNextBiometricId] = useState('1');

  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [viewingMember, setViewingMember] = useState(null);
  const [viewingCheckins, setViewingCheckins] = useState([]);
  const [viewingPayments, setViewingPayments] = useState([]);
  const [viewingPaymentSummary, setViewingPaymentSummary] = useState({ totalBilled: 0, totalPaid: 0, totalPending: 0 });
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentInitialMember, setPaymentInitialMember] = useState(null);
  const [editingPayment, setEditingPayment] = useState(null);

  const [receiptPayment, setReceiptPayment] = useState(null);

  const [isManagerModalOpen, setIsManagerModalOpen] = useState(false);
  const [editingManager, setEditingManager] = useState(null);

  useEffect(() => {
    if (!loading && !token) {
      navigate('/login');
    } else if (!loading && user && user.role !== 'owner' && user.role !== 'manager') {
      logout();
      navigate('/login');
    }
  }, [token, user, loading, navigate, logout]);

  const triggerNotification = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification({ type: '', message: '' }), 4500);
  };

  // Fetch filtered members for Members Directory
  const fetchMembers = useCallback(async () => {
    if (!token) return;
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (filterStatus) params.set('status', filterStatus);
      if (filterType) params.set('type', filterType);

      const res = await fetch(`${API_URL}/members?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setMembers(data);
        if (!search && !filterStatus && !filterType) {
          setAllMembers(data);
        }
      }
    } catch (err) {
      console.error('Error fetching members:', err);
    }
  }, [API_URL, token, search, filterStatus, filterType]);

  // Fetch unfiltered member list for quick search dropdown & payment selector
  const fetchAllMembers = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/members`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setAllMembers(await res.json());
    } catch (err) {
      console.error('Error fetching all members:', err);
    }
  }, [API_URL, token]);

  const fetchStats = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/members/stats`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setStats(await res.json());
    } catch (err) {
      console.error('Error fetching stats:', err);
    }
  }, [API_URL, token]);

  const fetchPlans = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/payments/plans`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setPlans(await res.json());
    } catch (err) {
      console.error('Error fetching plans:', err);
    }
  }, [API_URL, token]);

  const fetchAdmissionFee = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_URL}/payments/admission-fee`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setAdmissionFee(Number(data.admission_fee || 0));
      }
    } catch (err) {
      console.error('Error fetching admission fee:', err);
    }
  }, [API_URL, token]);

  const fetchManagers = useCallback(async () => {
    if (!token || user?.role !== 'owner') return;
    try {
      const res = await fetch(`${API_URL}/users`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setManagers(await res.json());
    } catch (err) {
      console.error('Error fetching managers:', err);
    }
  }, [API_URL, token, user]);

  useEffect(() => {
    if (token) {
      fetchStats();
      fetchPlans();
      fetchAdmissionFee();
      fetchAllMembers();
    }
  }, [token, fetchStats, fetchPlans, fetchAdmissionFee, fetchAllMembers]);

  useEffect(() => {
    if (token) {
      fetchMembers();
    }
  }, [token, fetchMembers]);

  useEffect(() => {
    if (token && activeModule === 'managers') {
      fetchManagers();
    }
  }, [token, activeModule, fetchManagers]);

  const refreshGlobal = () => {
    fetchMembers();
    fetchAllMembers();
    fetchStats();
  };

  const computeFallbackNextBiometricId = useCallback((list) => {
    let maxNumeric = 0;
    const used = new Set();
    for (const m of list || []) {
      const raw = m?.biometric_id ? String(m.biometric_id).trim() : '';
      if (raw) {
        used.add(raw);
        if (/^\d+$/.test(raw)) {
          const val = parseInt(raw, 10);
          if (val > maxNumeric) maxNumeric = val;
        }
      }
    }
    let nextNum = Math.max(maxNumeric, (list || []).length) + 1;
    while (used.has(String(nextNum))) nextNum += 1;
    return String(nextNum);
  }, []);

  const openAddMemberModal = async () => {
    setEditingMember(null);
    setNextBiometricId(computeFallbackNextBiometricId(allMembers));
    setIsMemberModalOpen(true);
    try {
      const res = await fetch(`${API_URL}/members/next-biometric-id`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.next_biometric_id) {
          setNextBiometricId(String(data.next_biometric_id));
        }
      }
    } catch {
      // Keep local fallback value
    }
  };

  // --- Member CRUD ---
  const handleMemberSubmit = async (formData) => {
    try {
      const method = editingMember ? 'PUT' : 'POST';
      const url = editingMember ? `${API_URL}/members/${editingMember.id}` : `${API_URL}/members`;

      const memberPayload = {
        full_name: formData.full_name,
        email: formData.email,
        phone: formData.phone,
        aadhaar_number: formData.aadhaar_number,
        membership_type: formData.membership_type,
        join_date: formData.join_date,
        expiry_date: formData.expiry_date,
        apply_admission_fee: Boolean(formData.apply_admission_fee)
      };
      if (editingMember) {
        memberPayload.status = formData.status;
      } else {
        const plan = plans.find((p) => p.slug === formData.membership_type);
        memberPayload.initial_payment = {
          plan_slug: formData.membership_type,
          plan_name: plan ? plan.name : `${formData.membership_type} Plan`,
          admission_fee: Number(formData.admission_fee || 0),
          amount_due: Number(formData.amount_due || 0),
          amount_paid: Number(formData.amount_paid || 0),
          payment_method: formData.payment_method || 'cash',
          payment_date: formData.join_date,
          due_date: formData.due_date || undefined,
          period_start: formData.join_date,
          period_end: formData.expiry_date,
          reference_no: formData.reference_no || undefined
        };
      }

      const controller = new AbortController();
      const reqTimer = setTimeout(() => controller.abort(), 15000);
      let res;
      try {
        res = await fetch(url, {
          method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(memberPayload),
          signal: controller.signal
        });
      } finally {
        clearTimeout(reqTimer);
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        triggerNotification('danger', data.message || 'Failed to save member');
        return;
      }

      if (!editingMember) {
        const waStatus = data.whatsapp?.status;
        const waNote =
          waStatus === 'sent'
            ? ' • PDF sent on WhatsApp!'
            : waStatus === 'failed'
              ? ' • Link WhatsApp QR to auto-send PDF.'
              : '';
        const bioNote = data.biometric_sync?.queued
          ? ` • Biometric ID ${data.biometric_id} synced/queued`
          : '';
        triggerNotification(
          'success',
          `Member registered (${data.login_id}) & receipt ${data.payment?.receipt_no || ''} saved${bioNote}${waNote}`
        );
        setPaymentRefreshKey((k) => k + 1);
        if (data.payment) {
          setReceiptPayment(data.payment);
        }
      } else {
        triggerNotification('success', 'Member updated successfully');
      }

      setIsMemberModalOpen(false);
      refreshGlobal();
    } catch (err) {
      console.error('Member submit error:', err);
      triggerNotification('danger', 'Server connection error');
    }
  };

  const handleDeleteMember = async (id) => {
    if (!window.confirm('Are you sure you want to delete this member along with their attendance and payment history?')) return;
    try {
      const res = await fetch(`${API_URL}/members/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        triggerNotification('success', 'Member deleted successfully');
        refreshGlobal();
        setPaymentRefreshKey((k) => k + 1);
      } else {
        const data = await res.json();
        triggerNotification('danger', data.message || 'Delete failed');
      }
    } catch {
      triggerNotification('danger', 'Server connection error');
    }
  };

  const loadMemberDetails = async (member) => {
    setViewingMember(member);
    setLoadingDetails(true);
    setIsViewModalOpen(true);
    try {
      const [checkRes, payRes] = await Promise.all([
        fetch(`${API_URL}/members/${member.id}/checkins`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/payments/member/${member.id}`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      if (checkRes.ok) setViewingCheckins(await checkRes.json());
      if (payRes.ok) {
        const pData = await payRes.json();
        setViewingPayments(pData.payments || []);
        setViewingPaymentSummary(pData.summary || { totalBilled: 0, totalPaid: 0, totalPending: 0 });
      }
    } catch (err) {
      console.error('Error loading member details:', err);
    } finally {
      setLoadingDetails(false);
    }
  };

  // --- Check-in / Check-out ---
  const handleCheckIn = async (memberId) => {
    try {
      const res = await fetch(`${API_URL}/members/${memberId}/checkin`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        triggerNotification('success', 'Check-in recorded successfully!');
        refreshGlobal();
        if (viewingMember && viewingMember.id === memberId) {
          setViewingMember((prev) => ({ ...prev, is_checked_in: 1 }));
          loadMemberDetails({ ...viewingMember, is_checked_in: 1 });
        }
      } else {
        triggerNotification('danger', data.message || 'Check-in failed');
      }
    } catch {
      triggerNotification('danger', 'Server connection error');
    }
  };

  const handleCheckOut = async (memberId) => {
    try {
      const res = await fetch(`${API_URL}/members/${memberId}/checkout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        triggerNotification('success', 'Check-out recorded successfully!');
        refreshGlobal();
        if (viewingMember && viewingMember.id === memberId) {
          setViewingMember((prev) => ({ ...prev, is_checked_in: 0 }));
          loadMemberDetails({ ...viewingMember, is_checked_in: 0 });
        }
      } else {
        triggerNotification('danger', data.message || 'Check-out failed');
      }
    } catch {
      triggerNotification('danger', 'Server connection error');
    }
  };

  // --- Payment Modal ---
  const openNewPaymentModal = (member = null) => {
    setEditingPayment(null);
    setPaymentInitialMember(member);
    setIsPaymentModalOpen(true);
  };

  const openEditPaymentModal = (payment) => {
    setPaymentInitialMember(null);
    setEditingPayment(payment);
    setIsPaymentModalOpen(true);
  };

  const handlePaymentSubmit = async (form) => {
    try {
      const method = editingPayment ? 'PUT' : 'POST';
      const url = editingPayment ? `${API_URL}/payments/${editingPayment.id}` : `${API_URL}/payments`;
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (res.ok) {
        const waStatus = data.whatsapp?.status;
        const waNote =
          waStatus === 'sent'
            ? ' • PDF receipt auto-sent on WhatsApp!'
            : waStatus === 'failed'
              ? ' • Link WhatsApp QR to auto-send PDF.'
              : '';
        triggerNotification('success', `${data.message || 'Payment saved successfully'}${waNote}`);
        setIsPaymentModalOpen(false);
        refreshGlobal();
        setPaymentRefreshKey((k) => k + 1);
        if (viewingMember && String(viewingMember.id) === String(form.member_id)) {
          loadMemberDetails(viewingMember);
        }
        if (!editingPayment && data.payment) {
          setReceiptPayment(data.payment);
        }
      } else {
        triggerNotification('danger', data.message || 'Payment failed');
      }
    } catch {
      triggerNotification('danger', 'Server connection error');
    }
  };

  // --- Manager CRUD ---
  const handleManagerSubmit = async (payload) => {
    try {
      const method = editingManager ? 'PUT' : 'POST';
      const url = editingManager ? `${API_URL}/users/${editingManager.id}` : `${API_URL}/users`;
      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (res.ok) {
        triggerNotification('success', editingManager ? 'Manager updated' : 'New manager created');
        setIsManagerModalOpen(false);
        fetchManagers();
      } else {
        triggerNotification('danger', data.message || 'Failed to save manager');
      }
    } catch {
      triggerNotification('danger', 'Server connection error');
    }
  };

  const handleDeleteManager = async (id) => {
    if (!window.confirm('Are you sure you want to delete this gym manager?')) return;
    try {
      const res = await fetch(`${API_URL}/users/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        triggerNotification('success', 'Manager removed');
        fetchManagers();
      } else {
        const data = await res.json();
        triggerNotification('danger', data.message || 'Delete failed');
      }
    } catch {
      triggerNotification('danger', 'Server connection error');
    }
  };

  if (loading) {
    return (
      <div className="auth-wrapper">
        <Loader2 size={40} style={{ animation: 'spin 1s linear infinite', color: 'var(--primary)' }} />
      </div>
    );
  }

  const meta = MODULE_META[activeModule] || MODULE_META.overview;

  return (
    <div className="app-shell">
      <Sidebar
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        user={user}
        onLogout={logout}
        currentlyInside={stats.currentlyInside || 0}
        pendingMembersCount={stats.pendingMembersCount || 0}
        expiringCount={stats.expiringSoon || 0}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="main-area">
        {/* Top Header */}
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="btn btn-secondary btn-icon mobile-menu-btn"
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <div className="topbar-title">
              <h1>{meta.title}</h1>
              <p>{meta.subtitle}</p>
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              onClick={() => openNewPaymentModal(null)}
              className="btn btn-secondary btn-sm"
            >
              <CreditCard size={15} /> Record Payment
            </button>
            <button
              type="button"
              onClick={openAddMemberModal}
              className="btn btn-primary btn-sm"
            >
              <Plus size={15} /> Add Member
            </button>
          </div>
        </header>

        {/* Notification Toast */}
        {notification.message && (
          <div className={`alert alert-${notification.type} toast-banner`}>
            {notification.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
            <span>{notification.message}</span>
          </div>
        )}

        {/* Active Module Content */}
        <main className="page-content">
          {activeModule === 'overview' && (
            <OverviewModule
              stats={stats}
              members={allMembers}
              onNavigate={setActiveModule}
              onQuickCheckIn={handleCheckIn}
              onQuickCheckOut={handleCheckOut}
              onAddMember={openAddMemberModal}
              onRecordPayment={openNewPaymentModal}
              onFilterMembers={(status) => {
                setFilterStatus(status);
                setFilterType('');
                setSearch('');
                setActiveModule('members');
              }}
            />
          )}

          {activeModule === 'members' && (
            <MembersModule
              members={members}
              plans={plans}
              userRole={user?.role}
              search={search}
              onSearchChange={setSearch}
              filterStatus={filterStatus}
              onFilterStatusChange={setFilterStatus}
              filterType={filterType}
              onFilterTypeChange={setFilterType}
              onAddMember={openAddMemberModal}
              onViewMember={loadMemberDetails}
              onEditMember={(m) => { setEditingMember(m); setIsMemberModalOpen(true); }}
              onDeleteMember={handleDeleteMember}
              onCheckIn={handleCheckIn}
              onCheckOut={handleCheckOut}
              onRecordPayment={openNewPaymentModal}
            />
          )}

          {activeModule === 'plans' && (
            <PlansModule
              token={token}
              API_URL={API_URL}
              userRole={user?.role}
              plans={plans}
              admissionFee={admissionFee}
              onPlansUpdated={fetchPlans}
              onAdmissionFeeUpdated={fetchAdmissionFee}
              notify={triggerNotification}
            />
          )}

          {activeModule === 'attendance' && (
            <AttendanceModule
              token={token}
              API_URL={API_URL}
              userRole={user?.role}
              members={allMembers}
              notify={triggerNotification}
              onGlobalRefresh={refreshGlobal}
            />
          )}

          {activeModule === 'payments' && (
            <PaymentsModule
              token={token}
              API_URL={API_URL}
              userRole={user?.role}
              notify={triggerNotification}
              onOpenNewPayment={openNewPaymentModal}
              onEditPayment={openEditPaymentModal}
              onViewReceipt={(p) => setReceiptPayment(p)}
              refreshKey={paymentRefreshKey}
              onGlobalRefresh={refreshGlobal}
            />
          )}

          {activeModule === 'whatsapp' && (
            <WhatsAppModule
              token={token}
              API_URL={API_URL}
              userRole={user?.role}
              notify={triggerNotification}
            />
          )}

          {activeModule === 'managers' && user?.role === 'owner' && (
            <ManagersModule
              managers={managers}
              onAddManager={() => { setEditingManager(null); setIsManagerModalOpen(true); }}
              onEditManager={(mgr) => { setEditingManager(mgr); setIsManagerModalOpen(true); }}
              onDeleteManager={handleDeleteManager}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <MemberModal
        isOpen={isMemberModalOpen}
        editingMember={editingMember}
        plans={plans}
        admissionFee={admissionFee}
        nextBiometricId={nextBiometricId}
        onClose={() => setIsMemberModalOpen(false)}
        onSubmit={handleMemberSubmit}
      />

      <MemberDetailsModal
        isOpen={isViewModalOpen}
        member={viewingMember}
        checkins={viewingCheckins}
        payments={viewingPayments}
        paymentSummary={viewingPaymentSummary}
        loading={loadingDetails}
        onClose={() => setIsViewModalOpen(false)}
        onCheckIn={handleCheckIn}
        onCheckOut={handleCheckOut}
        onRecordPayment={(m) => {
          setIsViewModalOpen(false);
          openNewPaymentModal(m);
        }}
        onViewReceipt={(p) => setReceiptPayment(p)}
      />

      <PaymentModal
        isOpen={isPaymentModalOpen}
        members={allMembers}
        plans={plans}
        admissionFee={admissionFee}
        token={token}
        API_URL={API_URL}
        notify={triggerNotification}
        initialMember={paymentInitialMember}
        editingPayment={editingPayment}
        onSettled={() => {
          setIsPaymentModalOpen(false);
          refreshGlobal();
          setPaymentRefreshKey((k) => k + 1);
          if (viewingMember) loadMemberDetails(viewingMember);
        }}
        onClose={() => setIsPaymentModalOpen(false)}
        onSubmit={handlePaymentSubmit}
      />

      <ReceiptModal
        isOpen={Boolean(receiptPayment)}
        payment={receiptPayment}
        token={token}
        API_URL={API_URL}
        notify={triggerNotification}
        onClose={() => setReceiptPayment(null)}
      />

      <ManagerModal
        isOpen={isManagerModalOpen}
        editingManager={editingManager}
        onClose={() => setIsManagerModalOpen(false)}
        onSubmit={handleManagerSubmit}
      />
    </div>
  );
}
