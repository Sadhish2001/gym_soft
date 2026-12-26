import React from 'react';
import { Plus, Shield, Edit, Trash2 } from 'lucide-react';
import { formatDate, getInitials } from '../../utils/formatters';

export default function ManagersModule({
  managers = [],
  onAddManager,
  onEditManager,
  onDeleteManager
}) {
  return (
    <div className="panel-card">
      <div className="section-header">
        <div>
          <h2>Gym Managers Directory</h2>
          <p>Create and manage staff accounts with front-desk access</p>
        </div>
        <button type="button" onClick={onAddManager} className="btn btn-primary btn-sm">
          <Plus size={16} /> Add Gym Manager
        </button>
      </div>

      <div className="table-wrapper">
        {managers.length === 0 ? (
          <div className="empty-state">
            <Shield size={42} className="empty-state-icon" />
            <p>No gym managers created yet. Add a manager to help run daily operations.</p>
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
              {managers.map((mgr) => (
                <tr key={mgr.id}>
                  <td>
                    <div className="member-profile-cell">
                      <div
                        className="member-initials"
                        style={{
                          background: 'var(--accent-light)',
                          color: 'var(--accent)',
                          borderColor: 'var(--accent-border)'
                        }}
                      >
                        {getInitials(mgr.username)}
                      </div>
                      <div className="member-name">{mgr.username}</div>
                    </div>
                  </td>
                  <td>{mgr.email}</td>
                  <td>{formatDate(mgr.created_at)}</td>
                  <td>
                    <span className="badge badge-owner">{mgr.role}</span>
                  </td>
                  <td>
                    <div className="actions-cell">
                      <button
                        type="button"
                        onClick={() => onEditManager(mgr)}
                        className="btn btn-secondary btn-icon"
                        title="Edit Manager"
                      >
                        <Edit size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteManager(mgr.id)}
                        className="btn btn-soft-danger btn-icon"
                        title="Delete Manager"
                      >
                        <Trash2 size={15} />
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
  );
}
