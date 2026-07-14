import React, { useState, useEffect, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { 
  Dumbbell, LogOut, Users, CheckCircle, Clock, Calendar, 
  Search, Plus, Edit, Trash2, CheckSquare, X, Shield,
  AlertTriangle, AlertCircle, Eye, Loader2, EyeOff
} from 'lucide-react';

export default function Dashboard() {
  const { user, token, loading, logout, API_URL } = useContext(AuthContext);
  const navigate = useNavigate();

  // Redirect if not logged in
  useEffect(() => {
    if (!loading && !token) {
      navigate('/login');
    } else if (!loading && user && user.role === 'member') {
      navigate('/portal');
    }
  }, [token, user, loading, navigate]);



  // Tab switching (only relevant for owner)
  const [activeTab, setActiveTab] = useState('members'); // 'members' or 'managers'

  // State Management
  const [members, setMembers] = useState([]);
  const [managers, setManagers] = useState([]);
  const [showMemberPassword, setShowMemberPassword] = useState(false);
  const [showManagerPassword, setShowManagerPassword] = useState(false);
  const [stats, setStats] = useState({
    totalMembers: 0,
    activeMembers: 0,
    expiringSoon: 0,
    expiredMembers: 0,
    checkinsToday: 0,
    recentCheckins: []
  });
  
  // Search & Filter
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterType, setFilterType] = useState('');
  
  // Modals & Forms
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [isManagerModalOpen, setIsManagerModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [viewingMember, setViewingMember] = useState(null);
  const [viewingCheckins, setViewingCheckins] = useState([]);
  const [loadingCheckins, setLoadingCheckins] = useState(false);
  
  const [editingMember, setEditingMember] = useState(null);
  const [memberFormData, setMemberFormData] = useState({
    full_name: '',
    email: '',
    phone: '',
    status: 'active',
    membership_type: 'monthly',
    join_date: new Date().toISOString().split('T')[0],
    expiry_date: ''
  });

  const [editingManager, setEditingManager] = useState(null);
  const [managerFormData, setManagerFormData] = useState({
    username: '',
    email: '',
    password: '',
    role: 'manager'
  });

  const [notification, setNotification] = useState({ type: '', message: '' });

  // Fetch Members
  const fetchMembers = async () => {
    try {
      let query = `${API_URL}/members?`;
      if (search) query += `search=${encodeURIComponent(search)}&`;
      if (filterStatus) query += `status=${encodeURIComponent(filterStatus)}&`;
      if (filterType) query += `type=${encodeURIComponent(filterType)}&`;

      const res = await fetch(query, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setMembers(data);
      }
    } catch (err) {
      console.error('Error fetching members:', err);
    }
  };

  // Fetch Managers (Owner only)
  const fetchManagers = async () => {
    if (user?.role !== 'owner') return;
    try {
      const res = await fetch(`${API_URL}/users`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setManagers(data);
      }
    } catch (err) {
      console.error('Error fetching managers:', err);
    }
  };

  // Fetch Dashboard Stats
  const fetchStats = async () => {
    try {
      const res = await fetch(`${API_URL}/members/stats`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error('Error fetching stats:', err);
    }
  };

  useEffect(() => {
    if (token) {
      if (activeTab === 'members') {
        fetchMembers();
      } else {
        fetchManagers();
      }
      fetchStats();
    }
  }, [token, search, filterStatus, filterType, activeTab]);

  // Handle Notifications
  const triggerNotification = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification({ type: '', message: '' }), 5000);
  };

  // Autocalculate Expiry Date based on Join Date and Plan
  useEffect(() => {
    if (memberFormData.membership_type === 'student') {
      return;
    }
    if (memberFormData.join_date && memberFormData.membership_type && !editingMember) {
      const join = new Date(memberFormData.join_date);
      let monthsToAdd = 1;
      
      if (memberFormData.membership_type === 'quarterly') monthsToAdd = 3;
      else if (memberFormData.membership_type === 'yearly') monthsToAdd = 12;

      join.setMonth(join.getMonth() + monthsToAdd);
      const expiryStr = join.toISOString().split('T')[0];
      setMemberFormData(prev => ({ ...prev, expiry_date: expiryStr }));
    }
  }, [memberFormData.join_date, memberFormData.membership_type, editingMember]);

  // --- Member Actions ---
  const handleOpenAddMember = () => {
    setShowMemberPassword(false);
    setIsManagerModalOpen(false);
    setIsViewModalOpen(false);
    setEditingMember(null);
    setMemberFormData({
      full_name: '',
      email: '',
      phone: '',
      status: 'active',
      membership_type: 'monthly',
      join_date: new Date().toISOString().split('T')[0],
      expiry_date: '',
      password: ''
    });
    setIsMemberModalOpen(true);
  };

  const handleOpenEditMember = (member) => {
    setShowMemberPassword(false);
    setIsManagerModalOpen(false);
    setIsViewModalOpen(false);
    setEditingMember(member);
    const formattedJoin = member.join_date ? new Date(member.join_date).toISOString().split('T')[0] : '';
    const formattedExpiry = member.expiry_date ? new Date(member.expiry_date).toISOString().split('T')[0] : '';
    
    setMemberFormData({
      full_name: member.full_name,
      email: member.email || '',
      phone: member.phone,
      status: member.status,
      membership_type: member.membership_type,
      join_date: formattedJoin,
      expiry_date: formattedExpiry,
      password: ''
    });
    setIsMemberModalOpen(true);
  };

  const handleMemberSubmit = async (e) => {
    e.preventDefault();
    try {
      const method = editingMember ? 'PUT' : 'POST';
      const url = editingMember ? `${API_URL}/members/${editingMember.id}` : `${API_URL}/members`;

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(memberFormData)
      });

      const data = await res.json();

      if (res.ok) {
        triggerNotification('success', editingMember ? 'Member details updated successfully' : `New member registered. Login ID: ${data.login_id}`);
        setIsMemberModalOpen(false);
        fetchMembers();
        fetchStats();
      } else {
        triggerNotification('danger', data.message || 'An error occurred');
        setIsMemberModalOpen(false);
      }
    } catch (err) {
      console.error('Error submitting member:', err);
      triggerNotification('danger', 'Server connection failure');
      setIsMemberModalOpen(false);
    }
  };

  const handleDeleteMember = async (id) => {
    if (window.confirm('Are you sure you want to remove this member? This will also delete their login account.')) {
      try {
        const res = await fetch(`${API_URL}/members/${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          triggerNotification('success', 'Member deleted successfully');
          fetchMembers();
          fetchStats();
        } else {
          const data = await res.json();
          triggerNotification('danger', data.message || 'Delete failed');
        }
      } catch (err) {
        triggerNotification('danger', 'Server connection failure');
      }
    }
  };

  const handleOpenViewMember = async (member) => {
    setIsMemberModalOpen(false);
    setIsManagerModalOpen(false);
    setViewingMember(member);
    setViewingCheckins([]);
    setLoadingCheckins(true);
    setIsViewModalOpen(true);
    try {
      const res = await fetch(`${API_URL}/members/${member.id}/checkins`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setViewingCheckins(data);
      }
    } catch (err) {
      console.error('Error fetching member checkins:', err);
    } finally {
      setLoadingCheckins(false);
    }
  };

  const handleCheckin = async (id) => {
    try {
      const res = await fetch(`${API_URL}/members/${id}/checkin`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      
      if (res.ok) {
        triggerNotification('success', 'Check-in registered successfully!');
        fetchMembers();
        fetchStats();
      } else {
        triggerNotification('danger', data.message || 'Check-in failed');
      }
    } catch (err) {
      triggerNotification('danger', 'Server connection failure');
    }
  };

  const handleCheckout = async (id) => {
    try {
      const res = await fetch(`${API_URL}/members/${id}/checkout`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      
      if (res.ok) {
        triggerNotification('success', 'Check-out registered successfully!');
        fetchMembers();
        fetchStats();
      } else {
        triggerNotification('danger', data.message || 'Check-out failed');
      }
    } catch (err) {
      triggerNotification('danger', 'Server connection failure');
    }
  };

  // --- Manager Actions (Owner Only) ---
  const handleOpenAddManager = () => {
    setShowManagerPassword(false);
    setIsMemberModalOpen(false);
    setIsViewModalOpen(false);
    setEditingManager(null);
    setManagerFormData({
      username: '',
      email: '',
      password: '',
      role: 'manager'
    });
    setIsManagerModalOpen(true);
  };

  const handleOpenEditManager = (manager) => {
    setShowManagerPassword(false);
    setIsMemberModalOpen(false);
    setIsViewModalOpen(false);
    setEditingManager(manager);
    setManagerFormData({
      username: manager.username,
      email: manager.email,
      password: '', // leave empty to not change password
      role: 'manager'
    });
    setIsManagerModalOpen(true);
  };

  const handleManagerSubmit = async (e) => {
    e.preventDefault();
    try {
      const method = editingManager ? 'PUT' : 'POST';
      const url = editingManager ? `${API_URL}/users/${editingManager.id}` : `${API_URL}/users`;
      
      // If editing and password is empty, don't submit password field
      const bodyData = { ...managerFormData };
      if (editingManager && !bodyData.password) {
        delete bodyData.password;
      }

      const res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(bodyData)
      });

      const data = await res.json();

      if (res.ok) {
        triggerNotification('success', editingManager ? 'Manager profile updated successfully' : 'New gym manager created successfully');
        setIsManagerModalOpen(false);
        fetchManagers();
      } else {
        triggerNotification('danger', data.message || 'An error occurred');
        setIsManagerModalOpen(false);
      }
    } catch (err) {
      console.error('Error submitting manager:', err);
      triggerNotification('danger', 'Server connection failure');
      setIsManagerModalOpen(false);
    }
  };

  const handleDeleteManager = async (id) => {
    if (window.confirm('Are you sure you want to delete this gym manager?')) {
      try {
        const res = await fetch(`${API_URL}/users/${id}`, {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          triggerNotification('success', 'Manager removed successfully');
          fetchManagers();
        } else {
          const data = await res.json();
          triggerNotification('danger', data.message || 'Delete failed');
        }
      } catch (err) {
        triggerNotification('danger', 'Server connection failure');
      }
    }
  };

  // Helper function to extract initials
  const getInitials = (name) => {
    if (!name) return 'A';
    return name.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2);
  };

  // Loading state
  if (loading) {
    return (
      <div className="auth-wrapper" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <Loader2 size={48} style={{ animation: 'spin 1s linear infinite', color: '#00f2fe' }} />
      </div>
    );
  }

  return (
    <div className="app-container">
      <div className="main-content">
        
        {/* Header */}
        <header className="dashboard-header">
          <div className="dashboard-title">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Dumbbell size={36} color="#00f2fe" />
              <h1 style={{ background: 'linear-gradient(135deg, #00f2fe 0%, #a855f7 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                FLEXTRACK
              </h1>
            </div>
            <p>Gym Administration Portal</p>
          </div>

          <div className="user-profile">
            <div className="user-info">
              <div className="user-name">{user?.username || 'Admin'}</div>
              <div className="user-role" style={{ color: user?.role === 'owner' ? '#a855f7' : '#00f2fe' }}>
                Gym {user?.role || 'Staff'}
              </div>
            </div>
            <div className="avatar" style={{ background: user?.role === 'owner' ? 'linear-gradient(135deg, #a855f7 0%, #f43f5e 100%)' : 'linear-gradient(135deg, #00f2fe 0%, #4facfe 100%)' }}>
              {getInitials(user?.username)}
            </div>
            <button onClick={logout} className="btn btn-secondary btn-icon" title="Logout">
              <LogOut size={18} />
            </button>
          </div>
        </header>

        {/* Global Notification Banner */}
        {notification.message && (
          <div className={`alert alert-${notification.type}`} style={{ maxWidth: '600px', margin: '0 auto 24px auto' }}>
            {notification.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
            <span>{notification.message}</span>
          </div>
        )}

        {/* Role-Based Tab Switcher (Owner Only) */}
        {user?.role === 'owner' && (
          <div className="tabs-container" style={{ display: 'flex', gap: '12px', marginBottom: '24px', borderBottom: '1px solid var(--glass-border)', paddingBottom: '12px' }}>
            <button 
              onClick={() => { setActiveTab('members'); setSearch(''); }}
              className={`btn ${activeTab === 'members' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '8px 18px', fontSize: '0.85rem' }}
            >
              <Users size={16} />
              <span>Gym Members Directory</span>
            </button>
            <button 
              onClick={() => { setActiveTab('managers'); setSearch(''); }}
              className={`btn ${activeTab === 'managers' ? 'btn-primary' : 'btn-secondary'}`}
              style={{ padding: '8px 18px', fontSize: '0.85rem' }}
            >
              <Shield size={16} />
              <span>Gym Managers</span>
            </button>
          </div>
        )}

        {/* Stats Grid */}
        {activeTab === 'members' && (
          <section className="stats-grid">
            <div 
              className="stat-card glass-panel"
              onClick={() => { setFilterStatus(''); setFilterType(''); setSearch(''); }}
              style={{ cursor: 'pointer' }}
              title="Click to view all members"
            >
              <div className="stat-info">
                <h3>Total Members</h3>
                <div className="stat-value">{stats.totalMembers}</div>
              </div>
              <div className="stat-icon">
                <Users size={24} />
              </div>
            </div>

            <div 
              className="stat-card active glass-panel"
              onClick={() => setFilterStatus('active')}
              style={{ cursor: 'pointer' }}
              title="Click to view active members"
            >
              <div className="stat-info">
                <h3>Active Members</h3>
                <div className="stat-value">{stats.activeMembers}</div>
              </div>
              <div className="stat-icon">
                <CheckCircle size={24} />
              </div>
            </div>

            <div 
              className="stat-card expiring glass-panel"
              onClick={() => setFilterStatus('expiring')}
              style={{ cursor: 'pointer' }}
              title="Click to view expiring soon members"
            >
              <div className="stat-info">
                <h3>Expiring Soon</h3>
                <div className="stat-value">{stats.expiringSoon}</div>
              </div>
              <div className="stat-icon">
                <Clock size={24} />
              </div>
            </div>

            <div 
              className="stat-card expired glass-panel"
              onClick={() => setFilterStatus('expired')}
              style={{ cursor: 'pointer' }}
              title="Click to view expired members"
            >
              <div className="stat-info">
                <h3>Expired Members</h3>
                <div className="stat-value">{stats.expiredMembers || 0}</div>
              </div>
              <div className="stat-icon">
                <AlertTriangle size={24} />
              </div>
            </div>

            <div className="stat-card checkins glass-panel">
              <div className="stat-info">
                <h3>Checkins Today</h3>
                <div className="stat-value">{stats.checkinsToday}</div>
              </div>
              <div className="stat-icon">
                <Calendar size={24} />
              </div>
            </div>
          </section>
        )}

        {/* MAIN SECTION RENDERING BASED ON ACTIVE TAB */}
        {activeTab === 'members' ? (
          <div className="dashboard-section">
            
            {/* Members Directory Card */}
            <div className="members-container glass-panel">
              <div className="section-header">
                <h2>Gym Members Directory</h2>
                <button onClick={handleOpenAddMember} className="btn btn-primary">
                  <Plus size={18} />
                  <span>Add Member</span>
                </button>
              </div>

              {/* Search and Filters */}
              <div className="search-filter-bar" style={{ marginBottom: '24px' }}>
                <div className="search-input-wrapper">
                  <Search size={18} className="search-icon" />
                  <input
                    type="text"
                    placeholder="Search members by Login ID (e.g. MEM1001), name, phone or email..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <select 
                  className="filter-select"
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                >
                  <option value="">All Status</option>
                  <option value="active">Active</option>
                  <option value="expired">Expired</option>
                  <option value="expiring">Expiring Soon</option>
                </select>
                <select 
                  className="filter-select"
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                >
                  <option value="">All Plans</option>
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="yearly">Yearly</option>
                  <option value="student">Student</option>
                </select>
              </div>

              {/* Table */}
              <div className="table-wrapper">
                {members.length === 0 ? (
                  <div className="empty-state">
                    <AlertTriangle size={48} className="empty-state-icon" />
                    <p>No gym members found matching the current search parameters.</p>
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Member</th>
                        <th>Phone</th>
                        <th>Membership</th>
                        <th>Expires</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {members.map(member => (
                        <tr key={member.id}>
                          <td>
                            <div className="member-profile-cell">
                              <div className="member-initials">
                                {getInitials(member.full_name)}
                              </div>
                              <div>
                                <div className="member-name">{member.full_name}</div>
                                <div className="member-email">
                                  {member.email || 'No email registered'}
                                  {member.login_id && <div style={{ fontSize: '0.8rem', color: '#00f2fe', marginTop: '2px', fontWeight: 600 }}>Login ID: {member.login_id}</div>}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>{member.phone}</td>
                          <td style={{ textTransform: 'capitalize' }}>
                            {member.membership_type}
                          </td>
                          <td>
                            {member.expiry_date ? new Date(member.expiry_date).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '-'}
                          </td>
                          <td>
                            <span className={`badge badge-${member.status}`}>
                              {member.status}
                            </span>
                          </td>
                          <td>
                            <div className="actions-cell">
                              <button 
                                onClick={() => handleOpenViewMember(member)}
                                className="btn btn-secondary btn-icon"
                                style={{ color: '#38bdf8' }}
                                title="View Member Details & Audit Trail"
                              >
                                <Eye size={16} />
                              </button>
                              {member.is_checked_in ? (
                                <button 
                                  onClick={() => handleCheckout(member.id)}
                                  className="btn btn-secondary btn-icon"
                                  style={{ color: '#ef4444' }}
                                  title="Register Check-out"
                                >
                                  <LogOut size={16} />
                                </button>
                              ) : (
                                <button 
                                  onClick={() => handleCheckin(member.id)}
                                  className="btn btn-secondary btn-icon"
                                  style={{ color: '#00f2fe' }}
                                  title="Register Check-in"
                                >
                                  <CheckSquare size={16} />
                                </button>
                              )}
                              <button 
                                onClick={() => handleOpenEditMember(member)}
                                className="btn btn-secondary btn-icon"
                                style={{ color: '#fbbf24' }}
                                title="Edit Member"
                              >
                                <Edit size={16} />
                              </button>
                              {user?.role === 'owner' && (
                                <button 
                                  onClick={() => handleDeleteMember(member.id)}
                                  className="btn btn-secondary btn-icon"
                                  style={{ color: '#ef4444' }}
                                  title="Delete Member"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* Checkins sidebar */}
            <div className="activity-container glass-panel">
              <h2 style={{ fontSize: '1.4rem', fontWeight: 700, marginBottom: '24px' }}>Recent Check-ins</h2>
              <div className="activity-list">
                {stats.recentCheckins.length === 0 ? (
                  <div className="empty-state" style={{ padding: '20px 0' }}>
                    <Clock size={36} className="empty-state-icon" />
                    <p style={{ fontSize: '0.9rem' }}>No check-ins logged today yet.</p>
                  </div>
                ) : (
                  stats.recentCheckins.map(checkin => (
                    <div key={checkin.id} className="activity-item">
                      <div className="activity-icon">
                        <Dumbbell size={16} />
                      </div>
                      <div className="activity-details">
                        <div className="activity-text">
                          <strong>{checkin.full_name}</strong> {checkin.check_out_time ? 'completed workout.' : 'checked in.'}
                        </div>
                        <div className="activity-time">
                          In: {new Date(checkin.check_in_time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                          {checkin.check_out_time && ` • Out: ${new Date(checkin.check_out_time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`}
                          {` • `}<span style={{ textTransform: 'capitalize', color: 'var(--primary)' }}>{checkin.membership_type}</span>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>
        ) : (
          /* MANAGERS MANAGEMENT PANEL (OWNER ONLY) */
          <div className="members-container glass-panel" style={{ width: '100%' }}>
            <div className="section-header">
              <h2>Gym Managers Directory</h2>
              <button onClick={handleOpenAddManager} className="btn btn-primary">
                <Plus size={18} />
                <span>Add Gym Manager</span>
              </button>
            </div>

            <div className="table-wrapper" style={{ marginTop: '20px' }}>
              {managers.length === 0 ? (
                <div className="empty-state">
                  <Shield size={48} className="empty-state-icon" />
                  <p>No gym managers created yet. Add a manager to help run the facility!</p>
                </div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Manager Account</th>
                      <th>Email Address</th>
                      <th>Account Created</th>
                      <th>Role</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {managers.map(mgr => (
                      <tr key={mgr.id}>
                        <td>
                          <div className="member-profile-cell">
                            <div className="member-initials" style={{ border: '1px solid rgba(168, 85, 247, 0.2)' }}>
                              {getInitials(mgr.username)}
                            </div>
                            <div className="member-name">{mgr.username}</div>
                          </div>
                        </td>
                        <td>{mgr.email}</td>
                        <td>{new Date(mgr.created_at).toLocaleDateString()}</td>
                        <td>
                          <span className="badge" style={{ background: 'rgba(168, 85, 247, 0.1)', color: '#a855f7', border: '1px solid rgba(168, 85, 247, 0.3)' }}>
                            {mgr.role}
                          </span>
                        </td>
                        <td>
                          <div className="actions-cell">
                            <button 
                              onClick={() => handleOpenEditManager(mgr)}
                              className="btn btn-secondary btn-icon"
                              style={{ color: '#fbbf24' }}
                              title="Edit Manager Credentials"
                            >
                              <Edit size={16} />
                            </button>
                            <button 
                              onClick={() => handleDeleteManager(mgr.id)}
                              className="btn btn-secondary btn-icon"
                              style={{ color: '#ef4444' }}
                              title="Delete Manager"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* Modal: Add/Edit Member */}
        {isMemberModalOpen && (
          <div className="modal-overlay">
            <div className="modal-content glass-panel" style={{ background: 'var(--bg-secondary)' }}>
              <div className="modal-header">
                <h2>{editingMember ? 'Edit Gym Member' : 'Add Gym Member'}</h2>
                <button onClick={() => setIsMemberModalOpen(false)} className="close-btn">
                  <X size={24} />
                </button>
              </div>

              <form onSubmit={handleMemberSubmit}>
                <div className="form-group" style={{ marginBottom: '16px' }}>
                  <label htmlFor="mName">Full Name *</label>
                  <input
                    id="mName"
                    type="text"
                    required
                    value={memberFormData.full_name}
                    onChange={(e) => setMemberFormData(prev => ({ ...prev, full_name: e.target.value }))}
                    placeholder="Enter member's full name"
                  />
                </div>

                <div className="form-grid">
                  <div className="form-group">
                    <label htmlFor="mPhone">Phone Number *</label>
                    <input
                      id="mPhone"
                      type="tel"
                      required
                      value={memberFormData.phone}
                      onChange={(e) => setMemberFormData(prev => ({ ...prev, phone: e.target.value }))}
                      placeholder="e.g. 9876543210"
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="mEmail">Email Address</label>
                    <input
                      id="mEmail"
                      type="email"
                      value={memberFormData.email}
                      onChange={(e) => setMemberFormData(prev => ({ ...prev, email: e.target.value }))}
                      placeholder="e.g. member@email.com"
                    />
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: '16px' }}>
                  <label htmlFor="mPass">
                    {editingMember ? 'Password (leave blank to keep current)' : 'Password *'}
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      id="mPass"
                      type={showMemberPassword ? 'text' : 'password'}
                      required={!editingMember}
                      value={memberFormData.password || ''}
                      onChange={(e) => setMemberFormData(prev => ({ ...prev, password: e.target.value }))}
                      placeholder={editingMember ? '••••••••' : 'Enter login password'}
                      style={{ paddingRight: '40px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowMemberPassword(!showMemberPassword)}
                      style={{
                        position: 'absolute',
                        right: '14px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: '#64748b',
                        display: 'flex',
                        alignItems: 'center',
                        padding: 0
                      }}
                    >
                      {showMemberPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <div className="form-grid">
                  <div className="form-group">
                    <label htmlFor="mPlan">Membership Plan *</label>
                    <select
                      id="mPlan"
                      value={memberFormData.membership_type}
                      onChange={(e) => {
                        const val = e.target.value;
                        setMemberFormData(prev => ({ 
                          ...prev, 
                          membership_type: val,
                          expiry_date: val === 'student' && !editingMember ? '' : prev.expiry_date
                        }));
                      }}
                    >
                      <option value="monthly">Monthly Plan</option>
                      <option value="quarterly">Quarterly Plan</option>
                      <option value="yearly">Yearly Plan</option>
                      <option value="student">Student Plan</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="mStatus">Status *</label>
                    <select
                      id="mStatus"
                      value={memberFormData.status}
                      onChange={(e) => setMemberFormData(prev => ({ ...prev, status: e.target.value }))}
                    >
                      <option value="active">Active</option>
                      <option value="expired">Expired</option>
                    </select>
                  </div>
                </div>

                <div className="form-grid">
                  <div className="form-group">
                    <label htmlFor="mJoin">Join Date *</label>
                    <input
                      id="mJoin"
                      type="date"
                      required
                      value={memberFormData.join_date}
                      onChange={(e) => setMemberFormData(prev => ({ ...prev, join_date: e.target.value }))}
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor="mExpiry">Expiry Date *</label>
                    <input
                      id="mExpiry"
                      type="date"
                      required
                      value={memberFormData.expiry_date}
                      onChange={(e) => setMemberFormData(prev => ({ ...prev, expiry_date: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="modal-footer">
                  <button type="button" onClick={() => setIsMemberModalOpen(false)} className="btn btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    {editingMember ? 'Save Changes' : 'Register Member'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: View Member Details & Audit Trail */}
        {isViewModalOpen && viewingMember && (
          <div className="modal-overlay">
            <div className="modal-content glass-panel" style={{ background: 'var(--bg-secondary)', maxWidth: '650px', maxHeight: '90vh', overflowY: 'auto' }}>
              <div className="modal-header">
                <h2>Gym Member Profile & Details</h2>
                <button onClick={() => setIsViewModalOpen(false)} className="close-btn">
                  <X size={24} />
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', padding: '10px 0' }}>
                {/* Header Avatar and Basic Status */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                  <div className="avatar" style={{ width: '64px', height: '64px', fontSize: '1.5rem' }}>
                    {viewingMember.full_name ? viewingMember.full_name[0].toUpperCase() : 'M'}
                  </div>
                  <div>
                    <h3 style={{ fontSize: '1.4rem', fontWeight: 700, margin: 0 }}>{viewingMember.full_name}</h3>
                    <span className={`badge badge-${viewingMember.status}`} style={{ marginTop: '4px', display: 'inline-block' }}>
                      {viewingMember.status}
                    </span>
                  </div>
                </div>

                <hr style={{ border: 'none', borderBottom: '1px solid var(--glass-border)' }} />

                {/* Profile Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>MEMBER LOGIN ID</div>
                    <div style={{ fontWeight: 600, color: 'var(--primary)' }}>{viewingMember.login_id || 'Not Assigned'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>LOGIN PASSWORD</div>
                    <div style={{ fontWeight: 600, color: '#00f2fe' }}>{viewingMember.password || 'Not Assigned'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>PHONE NUMBER</div>
                    <div style={{ fontWeight: 600 }}>{viewingMember.phone}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>EMAIL ADDRESS</div>
                    <div style={{ fontWeight: 600 }}>{viewingMember.email || 'None'}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>MEMBERSHIP PLAN</div>
                    <div style={{ fontWeight: 600, textTransform: 'capitalize' }}>{viewingMember.membership_type}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>JOIN DATE</div>
                    <div style={{ fontWeight: 600 }}>
                      {viewingMember.join_date ? new Date(viewingMember.join_date).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '-'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>EXPIRY DATE</div>
                    <div style={{ fontWeight: 600 }}>
                      {viewingMember.expiry_date ? new Date(viewingMember.expiry_date).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '-'}
                    </div>
                  </div>
                </div>

                <hr style={{ border: 'none', borderBottom: '1px solid var(--glass-border)' }} />

                {/* Audit Information Section */}
                <div style={{ background: 'rgba(255, 255, 255, 0.03)', padding: '16px', borderRadius: '8px', border: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  <h4 style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Audit Log Info</h4>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '0.85rem' }}>
                    <div>
                      <span style={{ color: 'var(--text-secondary)' }}>Created By:</span>{' '}
                      <strong style={{ color: 'var(--accent)' }}>{viewingMember.creator_name || 'System / Pre-migration'}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-secondary)' }}>Created At:</span>{' '}
                      <strong>{viewingMember.created_at ? new Date(viewingMember.created_at).toLocaleString() : '-'}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-secondary)' }}>Last Edited By:</span>{' '}
                      <strong style={{ color: 'var(--accent)' }}>{viewingMember.updater_name || 'None'}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-secondary)' }}>Last Edited At:</span>{' '}
                      <strong>{viewingMember.updated_at ? new Date(viewingMember.updated_at).toLocaleString() : '-'}</strong>
                    </div>
                  </div>
                </div>

                <hr style={{ border: 'none', borderBottom: '1px solid var(--glass-border)' }} />

                {/* Attendance Log inside View Modal */}
                <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>Attendance Logs</h4>
                <div className="table-wrapper" style={{ maxHeight: '180px' }}>
                  {loadingCheckins ? (
                    <div style={{ padding: '20px', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading logs...</div>
                  ) : viewingCheckins.length === 0 ? (
                    <div style={{ padding: '10px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>No check-in history logged.</div>
                  ) : (
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Check In</th>
                          <th>Check Out</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {viewingCheckins.map((checkin, idx) => {
                          const checkinDate = new Date(checkin.check_in_time);
                          const checkoutDate = checkin.check_out_time ? new Date(checkin.check_out_time) : null;
                          return (
                            <tr key={checkin.id || idx}>
                              <td>{checkinDate.toLocaleDateString()}</td>
                              <td>{checkinDate.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</td>
                              <td>{checkoutDate ? checkoutDate.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '-'}</td>
                              <td>
                                <span className={`badge ${checkoutDate ? 'badge-inactive' : 'badge-active'}`}>
                                  {checkoutDate ? 'Completed' : 'Checked In'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              <div className="modal-footer" style={{ marginTop: '10px' }}>
                <button type="button" onClick={() => setIsViewModalOpen(false)} className="btn btn-secondary" style={{ width: '100%' }}>
                  Close Details
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Add/Edit Manager */}
        {isManagerModalOpen && (
          <div className="modal-overlay">
            <div className="modal-content glass-panel" style={{ background: 'var(--bg-secondary)', maxWidth: '500px' }}>
              <div className="modal-header">
                <h2>{editingManager ? 'Edit Manager Details' : 'Add Gym Manager'}</h2>
                <button onClick={() => setIsManagerModalOpen(false)} className="close-btn">
                  <X size={24} />
                </button>
              </div>

              <form onSubmit={handleManagerSubmit}>
                <div className="form-group" style={{ marginBottom: '16px' }}>
                  <label htmlFor="mgrUser">Username *</label>
                  <input
                    id="mgrUser"
                    type="text"
                    required
                    disabled={!!editingManager}
                    value={managerFormData.username}
                    onChange={(e) => setManagerFormData(prev => ({ ...prev, username: e.target.value }))}
                    placeholder="Enter manager username"
                  />
                </div>

                <div className="form-group" style={{ marginBottom: '16px' }}>
                  <label htmlFor="mgrEmail">Email Address *</label>
                  <input
                    id="mgrEmail"
                    type="email"
                    required
                    value={managerFormData.email}
                    onChange={(e) => setManagerFormData(prev => ({ ...prev, email: e.target.value }))}
                    placeholder="manager@gym.com"
                  />
                </div>

                <div className="form-group" style={{ marginBottom: '24px' }}>
                  <label htmlFor="mgrPass">
                    {editingManager ? 'Password (leave blank to keep current)' : 'Password *'}
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      id="mgrPass"
                      type={showManagerPassword ? 'text' : 'password'}
                      required={!editingManager}
                      value={managerFormData.password}
                      onChange={(e) => setManagerFormData(prev => ({ ...prev, password: e.target.value }))}
                      placeholder={editingManager ? '••••••••' : 'Enter login password'}
                      style={{ paddingRight: '40px' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowManagerPassword(!showManagerPassword)}
                      style={{
                        position: 'absolute',
                        right: '14px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: '#64748b',
                        display: 'flex',
                        alignItems: 'center',
                        padding: 0
                      }}
                    >
                      {showManagerPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                <div className="modal-footer">
                  <button type="button" onClick={() => setIsManagerModalOpen(false)} className="btn btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary">
                    {editingManager ? 'Save Changes' : 'Create Manager Account'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
