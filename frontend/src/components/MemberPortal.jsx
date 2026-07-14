import React, { useState, useEffect, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { Dumbbell, LogOut, Calendar, Clock, Award, Shield, AlertCircle, CheckCircle, Loader2 } from 'lucide-react';

export default function MemberPortal() {
  const { user, token, loading: authLoading, logout, API_URL } = useContext(AuthContext);
  const navigate = useNavigate();

  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notification, setNotification] = useState({ type: '', message: '' });

  useEffect(() => {
    if (!authLoading && !token) {
      navigate('/login');
    }
  }, [token, authLoading, navigate]);



  const fetchMemberStats = async () => {
    try {
      const res = await fetch(`${API_URL}/members/stats`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error('Error fetching member stats:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchMemberStats();
    }
  }, [token]);

  const triggerNotification = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification({ type: '', message: '' }), 5000);
  };

  const handleSelfCheckIn = async () => {
    if (!stats || !stats.member) return;
    try {
      const res = await fetch(`${API_URL}/members/${stats.member.id}/checkin`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      
      if (res.ok) {
        triggerNotification('success', 'Self Check-in registered successfully! Welcome to the gym!');
        fetchMemberStats();
      } else {
        triggerNotification('danger', data.message || 'Check-in failed');
      }
    } catch (err) {
      triggerNotification('danger', 'Server connection error');
    }
  };

  const handleSelfCheckOut = async () => {
    if (!stats || !stats.member) return;
    try {
      const res = await fetch(`${API_URL}/members/${stats.member.id}/checkout`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      
      if (res.ok) {
        triggerNotification('success', 'Self Check-out registered successfully! Have a great day!');
        fetchMemberStats();
      } else {
        triggerNotification('danger', data.message || 'Check-out failed');
      }
    } catch (err) {
      triggerNotification('danger', 'Server connection error');
    }
  };

  // Auth Loading state
  if (authLoading) {
    return (
      <div className="auth-wrapper" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <Loader2 size={48} style={{ animation: 'spin 1s linear infinite', color: '#00f2fe' }} />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="auth-wrapper">
        <div style={{ textAlign: 'center' }}>
          <Dumbbell size={48} className="animate-spin" color="var(--primary)" />
          <p style={{ marginTop: '16px', color: 'var(--text-secondary)' }}>Loading your member profile...</p>
        </div>
      </div>
    );
  }

  const member = stats?.member;

  return (
    <div className="app-container">
      <div className="main-content" style={{ maxWidth: '1000px' }}>
        
        {/* Header */}
        <header className="dashboard-header" style={{ marginBottom: '30px' }}>
          <div className="dashboard-title">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Dumbbell size={36} color="#00f2fe" />
              <h1 style={{ background: 'linear-gradient(135deg, #00f2fe 0%, #a855f7 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                MEMBER PORTAL
              </h1>
            </div>
            <p>Welcome back, {member?.full_name || user?.username}!</p>
          </div>

          <button onClick={logout} className="btn btn-secondary btn-icon" title="Logout">
            <LogOut size={18} />
          </button>
        </header>

        {notification.message && (
          <div className={`alert alert-${notification.type}`} style={{ marginBottom: '24px' }}>
            {notification.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
            <span>{notification.message}</span>
          </div>
        )}

        {/* Member Layout Split */}
        <div className="dashboard-section" style={{ gridTemplateColumns: '1.2fr 1.8fr', gap: '24px' }}>
          
          {/* Card left */}
          <div className="glass-panel" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <div className="avatar" style={{ width: '80px', height: '80px', fontSize: '2rem' }}>
                {member?.full_name ? member.full_name[0].toUpperCase() : 'M'}
              </div>
            </div>
            
            <div style={{ textAlign: 'center' }}>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 700 }}>{member?.full_name}</h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{member?.email || 'No email registered'}</p>
              {member?.login_id && (
                <div style={{ fontSize: '0.85rem', color: 'var(--primary)', marginTop: '4px', fontWeight: 600 }}>
                  Login ID: {member.login_id}
                </div>
              )}
              <div style={{ marginTop: '12px' }}>
                <span className={`badge badge-${member?.status}`}>
                  {member?.status}
                </span>
              </div>
            </div>

            <hr style={{ border: 'none', borderBottom: '1px solid var(--glass-border)' }} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Award size={18} color="var(--primary)" />
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>MEMBERSHIP PLAN</div>
                  <div style={{ fontWeight: 600, textTransform: 'capitalize' }}>{member?.membership_type} Plan</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Calendar size={18} color="var(--accent)" />
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>JOIN DATE</div>
                  <div style={{ fontWeight: 600 }}>
                    {member?.join_date ? new Date(member.join_date).toLocaleDateString() : '-'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Clock size={18} color="var(--warning)" />
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>EXPIRATION DATE</div>
                  <div style={{ fontWeight: 600 }}>
                    {member?.expiry_date ? new Date(member.expiry_date).toLocaleDateString() : '-'}
                  </div>
                </div>
              </div>
            </div>

            <hr style={{ border: 'none', borderBottom: '1px solid var(--glass-border)' }} />

            {/* Checkin button */}
            {member?.status === 'active' && stats?.daysLeft > 0 ? (
              stats?.isCheckedIn ? (
                <button onClick={handleSelfCheckOut} className="btn btn-danger" style={{ width: '100%' }}>
                  <Dumbbell size={18} />
                  <span>Tap to Check Out</span>
                </button>
              ) : (
                <button onClick={handleSelfCheckIn} className="btn btn-primary" style={{ width: '100%' }}>
                  <Dumbbell size={18} />
                  <span>Tap to Check In</span>
                </button>
              )
            ) : (
              <div className="alert alert-danger" style={{ margin: 0, padding: '10px', fontSize: '0.8rem' }}>
                Membership expired. Please contact the owner or manager.
              </div>
            )}
          </div>

          {/* Stats right */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            
            {/* Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div className="glass-panel" style={{ padding: '20px', position: 'relative' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Days Left
                </div>
                <div style={{ fontSize: '2.5rem', fontWeight: 800, color: stats?.daysLeft > 7 ? 'var(--primary)' : 'var(--danger)' }}>
                  {stats?.daysLeft}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Until renewal needed
                </div>
              </div>

              <div className="glass-panel" style={{ padding: '20px' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Total Workouts
                </div>
                <div style={{ fontSize: '2.5rem', fontWeight: 800, color: 'var(--accent)' }}>
                  {stats?.checkinCount}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Gym check-ins recorded
                </div>
              </div>
            </div>

            {/* Checkin history */}
            <div className="glass-panel" style={{ padding: '24px', flex: 1 }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, marginBottom: '16px' }}>Check-in Attendance Log</h3>
              
              <div className="table-wrapper" style={{ maxHeight: '350px' }}>
                {stats?.recentCheckins && stats.recentCheckins.length === 0 ? (
                  <div className="empty-state">
                    <Clock size={36} className="empty-state-icon" />
                    <p>No check-in history found. Complete your first workout today!</p>
                  </div>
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
                      {stats?.recentCheckins.map((checkin, idx) => {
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

          </div>

        </div>

      </div>
    </div>
  );
}
