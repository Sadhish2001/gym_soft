import React, { useState, useContext, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import { User, Lock, Loader2, AlertCircle, Eye, EyeOff } from 'lucide-react';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldsUnlocked, setFieldsUnlocked] = useState(false);

  const { login, token, user, error, setError } = useContext(AuthContext);
  const navigate = useNavigate();

  useEffect(() => {
    if (token && user) {
      navigate('/');
    }
    setError(null);
  }, [token, user, navigate, setError]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');

    if (!username || !password) {
      setLocalError('Please enter both username and password');
      return;
    }

    setIsSubmitting(true);
    await login(username, password);
    setIsSubmitting(false);
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div className="auth-header">
          <img
            src="/logo.jpg"
            alt="UniversalFitness Studio Logo"
            className="brand-logo-img auth-logo-img"
          />
          <div className="auth-logo">UniversalFitness Studio</div>
          <p className="auth-subtitle">Admin &amp; Manager Console • Biometric Attendance</p>
        </div>

        {(localError || error) && (
          <div className="alert alert-danger">
            <AlertCircle size={18} />
            <span>{localError || error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="auth-form" autoComplete="off">
          <div className="form-group">
            <label htmlFor="username">Username</label>
            <div className="input-with-icon">
              <User size={17} className="input-icon" />
              <input
                id="username"
                name="ft_login_user"
                type="text"
                autoComplete="off"
                readOnly={!fieldsUnlocked}
                onFocus={() => setFieldsUnlocked(true)}
                onMouseDown={() => setFieldsUnlocked(true)}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <div className="input-with-icon input-with-toggle">
              <Lock size={17} className="input-icon" />
              <input
                id="password"
                name="ft_login_pass"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                readOnly={!fieldsUnlocked}
                onFocus={() => setFieldsUnlocked(true)}
                onMouseDown={() => setFieldsUnlocked(true)}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="input-toggle-btn"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '11px 20px', marginTop: '6px' }}
            disabled={isSubmitting}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />
                <span>Signing in...</span>
              </>
            ) : (
              <span>Sign In</span>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
