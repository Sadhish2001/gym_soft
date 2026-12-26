import React, { useState, useEffect } from 'react';
import { X, Eye, EyeOff } from 'lucide-react';

export default function ManagerModal({ isOpen, editingManager, onClose, onSubmit }) {
  const [showPassword, setShowPassword] = useState(false);
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    role: 'manager'
  });

  useEffect(() => {
    if (!isOpen) return;
    setShowPassword(false);
    if (editingManager) {
      setFormData({
        username: editingManager.username || '',
        email: editingManager.email || '',
        password: '',
        role: 'manager'
      });
    } else {
      setFormData({ username: '', email: '', password: '', role: 'manager' });
    }
  }, [isOpen, editingManager]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const payload = { ...formData };
    if (editingManager && !payload.password) delete payload.password;
    onSubmit(payload);
  };

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '460px' }}>
        <div className="modal-header">
          <h2>{editingManager ? 'Edit Gym Manager' : 'Add Gym Manager'}</h2>
          <button type="button" onClick={onClose} className="close-btn">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="mgrUser">Username *</label>
            <input
              id="mgrUser"
              type="text"
              required
              disabled={Boolean(editingManager)}
              value={formData.username}
              onChange={(e) => setFormData((p) => ({ ...p, username: e.target.value }))}
              placeholder="Enter manager username"
            />
          </div>

          <div className="form-group">
            <label htmlFor="mgrEmail">Email Address *</label>
            <input
              id="mgrEmail"
              type="email"
              required
              value={formData.email}
              onChange={(e) => setFormData((p) => ({ ...p, email: e.target.value }))}
              placeholder="manager@gym.com"
            />
          </div>

          <div className="form-group">
            <label htmlFor="mgrPass">
              {editingManager ? 'Password (leave blank to keep current)' : 'Password *'}
            </label>
            <div className="input-with-toggle" style={{ position: 'relative' }}>
              <input
                id="mgrPass"
                type={showPassword ? 'text' : 'password'}
                required={!editingManager}
                value={formData.password}
                onChange={(e) => setFormData((p) => ({ ...p, password: e.target.value }))}
                placeholder={editingManager ? 'Leave blank to keep existing' : 'Enter login password'}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="input-toggle-btn"
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" onClick={onClose} className="btn btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              {editingManager ? 'Save Changes' : 'Create Manager'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
