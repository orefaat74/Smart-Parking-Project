import { useEffect, useId, useRef, useState } from 'react';
import { api } from './api.js';

export function Icon({ name, size = 20, ...props }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="3" width="7" height="7" rx="2" /><rect x="3" y="14" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    arrow: <><path d="M5 12h14m-5-5 5 5-5 5" /></>,
    car: <><path d="m5 8 2-4h10l2 4 2 3v7H3v-7Zm-2 4h18M7 18v2m10-2v2M7 8h10" /><path d="M6 14h2m8 0h2" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    bolt: <path d="m13 2-8 12h6l-1 8 9-13h-6l1-7Z" />,
    accessible: <><circle cx="12" cy="4" r="2" /><path d="m12 8 1 5h5l2 6m-8-9H8m2 2a6 6 0 1 0 5 8" /></>,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    logout: <><path d="M9 4H4v16h5m5-12 4 4-4 4m-5-4h12" /></>,
    chevron: <path d="m8 10 4 4 4-4" />,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6m0-10v.1" /></>,
    leaf: <><path d="M20 3C8 2 1 8 6 16c8 5 14-2 14-13ZM5 20l10-10" /></>,
    refresh: <><path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5" /></>,
    shield: <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z" /><path d="m8 12 3 3 5-6" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 11h18m-13 5h2m4 0h2" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>,
    bell: <><path d="M5 17h14l-2-4V9a5 5 0 0 0-10 0v4Zm5 3h4" /></>,
    settings: <><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="3" fill="currentColor" /><circle cx="15" cy="17" r="3" fill="currentColor" /></>,
    download: <><path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4" /></>,
    edit: <><path d="m16 3 5 5L9 20l-6 1 1-6Zm-2 2 5 5" /></>,
    trash: <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" /></>,
    plus: <path d="M12 4v16M4 12h16" />,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name] || paths.pin}</svg>;
}

export function CarTop({ className = '' }) {
  return <svg className={className} viewBox="0 0 40 72" fill="none" aria-hidden="true">
    <rect x="3" y="14" width="4" height="12" rx="2" fill="currentColor" opacity=".6" />
    <rect x="33" y="14" width="4" height="12" rx="2" fill="currentColor" opacity=".6" />
    <rect x="3" y="48" width="4" height="12" rx="2" fill="currentColor" opacity=".6" />
    <rect x="33" y="48" width="4" height="12" rx="2" fill="currentColor" opacity=".6" />
    <rect x="6" y="2" width="28" height="68" rx="12" fill="currentColor" />
    <path d="m10 22 3-8h14l3 8-2 8H12Z" fill="white" opacity=".55" />
    <path d="m11 51 2-5h14l2 5-2 9H13Z" fill="white" opacity=".4" />
    <path d="M9 33v10m22-10v10" stroke="white" strokeWidth="2" opacity=".45" />
    <rect x="9" y="6" width="5" height="3" rx="1.5" fill="white" opacity=".8" />
    <rect x="26" y="6" width="5" height="3" rx="1.5" fill="white" opacity=".8" />
  </svg>;
}

export function Modal({ title, children, onClose, className = '' }) {
  const titleId = useId();
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusables = () => [...ref.current.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href], select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')];
    focusables().find((element) => element.tagName === 'INPUT')?.focus();
    if (!ref.current.contains(document.activeElement)) ref.current.focus();
    const handleKey = (event) => {
      if (event.key === 'Escape') closeRef.current();
      if (event.key === 'Tab') {
        const items = focusables();
        const first = items[0];
        const last = items.at(-1);
        if (event.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
          event.preventDefault(); last?.focus();
        } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) {
          event.preventDefault(); first?.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKey);
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeRef.current(); }}>
    <section ref={ref} className={`modal ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
      <button className="icon-button modal-close" aria-label="Close dialog" onClick={onClose}><Icon name="close" /></button>
      <div className="modal-mark"><Icon name="car" size={28} /></div>
      <h2 id={titleId}>{title}</h2>
      {children}
    </section>
  </div>;
}

export function AuthModal({ onClose, onAuthenticated, initialMode = 'login' }) {
  const [mode, setMode] = useState(initialMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [values, setValues] = useState({ name: '', email: '', password: '' });
  const isRegister = mode === 'register';
  const errorId = useId();
  async function submit(event) {
    event.preventDefault();
    setError(''); setBusy(true);
    try {
      const { user } = await api(`/auth/${mode}`, { method: 'POST', body: values });
      onAuthenticated(user);
    } catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  function field(name) { return { value: values[name], onChange: (event) => setValues({ ...values, [name]: event.target.value }) }; }
  return <Modal title={isRegister ? 'Make yourself at home.' : 'Welcome back.'} onClose={() => { if (!busy) onClose(); }}>
    <p className="modal-subtitle">{isRegister ? 'Create an account. Your next space is a few clicks away.' : 'Sign in to find your space and get on with your day.'}</p>
    <div className="auth-tabs" aria-label="Account action">
      <button className={!isRegister ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }} disabled={busy}>Sign in</button>
      <button className={isRegister ? 'active' : ''} onClick={() => { setMode('register'); setError(''); }} disabled={busy}>Create account</button>
    </div>
    <form onSubmit={submit} className="auth-form" aria-describedby={error ? errorId : undefined}>
      {isRegister && <label>Full name<input autoComplete="name" placeholder="Alex Morgan" required minLength={2} maxLength={80} {...field('name')} /></label>}
      <label>Email address<input type="email" autoComplete="email" placeholder="you@example.com" required maxLength={254} {...field('email')} /></label>
      <label>Password<input type="password" autoComplete={isRegister ? 'new-password' : 'current-password'} placeholder="At least 8 characters" required minLength={8} maxLength={128} {...field('password')} /></label>
      {error && <div id={errorId} className="form-error" role="alert">{error}</div>}
      <button className="button primary full" disabled={busy}>{busy ? 'One moment…' : isRegister ? 'Create my account' : 'Sign in'}<Icon name="arrow" size={18} /></button>
    </form>
    <p className="auth-note"><Icon name="shield" size={15} /> Your parking. Your account. All in one place.</p>
  </Modal>;
}

export function HeroIllustration() {
  return <svg className="hero-illustration" viewBox="0 0 330 220" fill="none" aria-hidden="true">
    <ellipse cx="168" cy="191" rx="140" ry="17" fill="#c8d8b8" opacity=".55" />
    <path d="M20 162h275M42 178h34m16 0h33m16 0h33m16 0h33m16 0h33" stroke="#adc0a0" strokeWidth="2" strokeLinecap="round" />
    <rect x="235" y="47" width="6" height="115" rx="3" fill="#8b9c80" />
    <rect x="217" y="31" width="43" height="49" rx="10" fill="#234e3b" />
    <path d="M232 65V43h9a7 7 0 0 1 0 14h-9m0-7h9" stroke="#edf2cb" strokeWidth="4" />
    <path d="M58 128 76 94c3-6 8-9 15-9h68c7 0 12 3 16 9l25 34" fill="#5d7e60" />
    <path d="m84 95-14 29h51V95Zm47 0v29h53l-20-29Z" fill="#dce7ca" />
    <path d="M47 127c0-5 4-9 9-9h130c9 0 20 6 25 11l11 10v21H47Z" fill="#376449" />
    <path d="M48 153h174v10H48Z" fill="#285239" />
    <circle cx="83" cy="159" r="20" fill="#263d32" /><circle cx="83" cy="159" r="10" fill="#bfccad" /><circle cx="83" cy="159" r="4" fill="#6f8570" />
    <circle cx="184" cy="159" r="20" fill="#263d32" /><circle cx="184" cy="159" r="10" fill="#bfccad" /><circle cx="184" cy="159" r="4" fill="#6f8570" />
    <path d="M125 128v23m7-17h7m68 5h12" stroke="#b9cba1" strokeWidth="3" strokeLinecap="round" />
    <path d="M36 155V99m0 33c-19-4-26-19-20-31 19 0 26 13 20 31Zm1-13c18-4 26-18 21-31-19 0-27 13-21 31Z" stroke="#6e8c61" strokeWidth="3" fill="#b5c995" strokeLinejoin="round" />
    <rect x="26" y="149" width="20" height="18" rx="4" fill="#acb88d" />
    <circle cx="285" cy="101" r="16" fill="#eff2d8" /><path d="m278 101 5 5 9-11" stroke="#5c7d51" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M279 126v26m-13-13h26" stroke="#b7c69c" strokeWidth="2" strokeLinecap="round" />
  </svg>;
}

export function EmptyState({ icon = 'car', title, children }) {
  return <div className="empty-state"><span className="empty-icon"><Icon name={icon} size={28} /></span><h3>{title}</h3><p>{children}</p></div>;
}

export function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

export function duration(start, end) {
  const minutes = Math.max(0, Math.floor(((end ? new Date(end) : new Date()) - new Date(start)) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}
