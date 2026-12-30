import React, { useState, useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import medallionLogo from '../assets/login/medallion-logo.jpg';
import styles from './Login.module.css';

const EMBER_COUNT = 38;

function createEmbers() {
  return Array.from({ length: EMBER_COUNT }, (_, idx) => ({
    id: idx,
    left: `${Math.random() * 100}%`,
    size: `${0.9 + Math.random() * 2.1}px`,
    duration: `${12 + Math.random() * 15}s`,
    delay: `${-Math.random() * 27}s`,
    drift: `${Math.random() * 10 - 5}vw`,
    alpha: (0.26 + Math.random() * 0.54).toFixed(3),
  }));
}

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [userError, setUserError] = useState(false);
  const [passError, setPassError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [fieldsUnlocked, setFieldsUnlocked] = useState(false);
  const [embers] = useState(createEmbers);

  const { login, token, user, error, setError } = useContext(AuthContext);
  const navigate = useNavigate();

  const roomRef = useRef(null);
  const medallionRef = useRef(null);
  const usernameRef = useRef(null);
  const passwordRef = useRef(null);

  useEffect(() => {
    if (token && user) {
      navigate('/');
    }
    setError(null);
  }, [token, user, navigate, setError]);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference) and (pointer: fine)');

    const setParallax = (x, y) => {
      if (roomRef.current) {
        roomRef.current.style.setProperty('--x', `${-x * 0.75}vw`);
        roomRef.current.style.setProperty('--y', `${-y * 0.72}vh`);
      }
      if (medallionRef.current) {
        medallionRef.current.style.setProperty('--ry', `${x * 9}deg`);
        medallionRef.current.style.setProperty('--rx', `${-y * 7}deg`);
      }
    };

    const handlePointerMove = (e) => {
      if (motion.matches) {
        setParallax(
          (2 * e.clientX) / window.innerWidth - 1,
          (2 * e.clientY) / window.innerHeight - 1
        );
      }
    };

    const handleReset = () => setParallax(0, 0);

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', handleReset);
    motion.addEventListener('change', handleReset);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.documentElement.removeEventListener('pointerleave', handleReset);
      motion.removeEventListener('change', handleReset);
    };
  }, []);

  const unlockFields = () => {
    if (!fieldsUnlocked) {
      setFieldsUnlocked(true);
    }
  };

  const handleUsernameChange = (e) => {
    setUsername(e.target.value);
    if (userError) setUserError(false);
    if (error) setError(null);
  };

  const handlePasswordChange = (e) => {
    setPassword(e.target.value);
    if (passError) setPassError(false);
    if (error) setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const missingUser = !username.trim();
    const missingPass = !password;

    setUserError(missingUser);
    setPassError(missingPass);

    if (missingUser) {
      usernameRef.current?.focus();
      return;
    }
    if (missingPass) {
      passwordRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    await login(username, password);
    setIsSubmitting(false);
  };

  return (
    <div className={styles.loginPage}>
      <div className={styles.scene} aria-hidden="true">
        <div className={styles.room} ref={roomRef} />
        <div className={styles.shade} />
        <div className={styles.embers}>
          {embers.map((ember) => (
            <i
              key={ember.id}
              style={{
                left: ember.left,
                '--size': ember.size,
                '--duration': ember.duration,
                '--delay': ember.delay,
                '--drift': ember.drift,
                '--alpha': ember.alpha,
              }}
            />
          ))}
        </div>
      </div>

      <main className={styles.main}>
        <section className={styles.panel} aria-labelledby="brand">
          <div className={styles.medallion} ref={medallionRef}>
            <div className={styles.portrait}>
              <img alt="" src={medallionLogo} width={1440} height={1440} />
            </div>
            <i aria-hidden="true" className={styles.glint} />
          </div>

          <header className={styles.header}>
            <h1 id="brand" className={styles.title}>
              Universal Fitness <span>Studio</span>
            </h1>
            <p>Gym Management Portal</p>
          </header>

          <form className={styles.form} onSubmit={handleSubmit} autoComplete="off" noValidate>
            <div className={styles.group}>
              <label htmlFor="username">Username</label>
              <div className={styles.control}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="7.4" r="4.05" />
                  <path d="M4.6 21v-1.2a5.4 5.4 0 0 1 5.4-5.4h4a5.4 5.4 0 0 1 5.4 5.4V21" />
                </svg>
                <input
                  ref={usernameRef}
                  id="username"
                  name="ft_login_user"
                  className={styles.userInput}
                  type="text"
                  placeholder="Enter username"
                  value={username}
                  onChange={handleUsernameChange}
                  onFocus={unlockFields}
                  onMouseDown={unlockFields}
                  readOnly={!fieldsUnlocked}
                  aria-describedby="userError"
                  aria-invalid={userError ? 'true' : 'false'}
                  required
                  autoCapitalize="none"
                  spellCheck={false}
                  autoComplete="off"
                />
              </div>
              <p role="alert" id="userError" className={styles.error} hidden={!userError}>
                Enter your username.
              </p>
            </div>

            <div className={styles.group}>
              <label htmlFor="password">Password</label>
              <div className={styles.control}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="4.1" y="10.2" width="15.8" height="11.2" rx="2.5" />
                  <path d="M7.1 10.2V7.1a4.9 4.9 0 0 1 9.8 0v3.1M12 15v2" />
                </svg>
                <input
                  ref={passwordRef}
                  id="password"
                  name="ft_login_pass"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter password"
                  value={password}
                  onChange={handlePasswordChange}
                  onFocus={unlockFields}
                  onMouseDown={unlockFields}
                  readOnly={!fieldsUnlocked}
                  required
                  aria-describedby="passError"
                  aria-invalid={passError ? 'true' : 'false'}
                  autoComplete="new-password"
                />
                <button
                  className={styles.reveal}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  aria-controls="password"
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
                    <circle cx="12" cy="12" r="3" />
                    <path className={styles.slash} d="M3 3l18 18" />
                  </svg>
                </button>
              </div>
              <p role="alert" id="passError" className={styles.error} hidden={!passError}>
                Enter your password.
              </p>
            </div>

            {error && (
              <div role="alert" className={styles.serverError}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="12" r="9.5" />
                  <path d="M12 7.5v5.5M12 16.5v.2" />
                </svg>
                <span>{error}</span>
              </div>
            )}

            <button className={styles.primary} type="submit" disabled={isSubmitting}>
              <span>{isSubmitting ? 'Signing in...' : 'Sign In'}</span>
            </button>
          </form>

          <div className={styles.attendance}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M4.8 5.4A9.95 9.95 0 0 1 22 12M2.9 8A10 10 0 0 0 2 12v2M5.2 18c.9-2 .9-3.8.9-6a5.9 5.9 0 0 1 11.8 0q0 5.3 1.3 6.1M8.2 20.4q1.5-3 1.5-8.4a2.3 2.3 0 0 1 4.6 0q0 5.8 1.6 8.4M12 16.5q0 3.3-.8 5.5M21.7 15v.8"
                strokeWidth="1.5"
              />
            </svg>
            Biometric Attendance
          </div>
        </section>
      </main>
    </div>
  );
}
