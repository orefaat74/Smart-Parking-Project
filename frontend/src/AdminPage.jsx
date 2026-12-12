import { useEffect, useState } from 'react';
import { api } from './api.js';
import { EmptyState, Icon, Modal, formatDate } from './components.jsx';
import { typeNames } from './features.jsx';

export default function AdminPage({ refreshVersion, onRefresh, onToast, currentUser, onUser }) {
  const [data, setData] = useState(null);
  const [users, setUsers] = useState([]);
  const [tab, setTab] = useState('spaces');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);
  const [values, setValues] = useState({ type: 'standard', enabled: true, maintenanceNote: '' });
  const [releasing, setReleasing] = useState(null);
  const [reason, setReason] = useState('');
  const [roleChange, setRoleChange] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const [overview, accounts] = await Promise.all([api('/admin/overview', { signal: controller.signal }), api('/admin/users', { signal: controller.signal })]);
        if (!controller.signal.aborted) { setData(overview); setUsers(accounts.users); setError(''); }
      } catch (error) { if (error.name !== 'AbortError') setError(error.message); }
    }
    load(); const interval = setInterval(load, 10000);
    return () => { controller.abort(); clearInterval(interval); };
  }, [refreshVersion]);
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { await api(`/admin/slots/${editing.id}`, { method: 'PUT', body: values }); setEditing(null); onRefresh(); onToast(`${editing.code} updated.`); }
    catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  async function forceRelease(event) {
    event.preventDefault(); setBusy(true); setError('');
    try { await api(`/admin/reservations/${releasing.id}/release`, { method: 'POST', body: { reason } }); setReleasing(null); onRefresh(); onToast('Parking session ended. The driver was notified.'); }
    catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  async function updateRole() {
    setBusy(true); setError('');
    try {
      const { user } = await api(`/admin/users/${roleChange.id}/role`, { method: 'PUT', body: { role: roleChange.nextRole } });
      setRoleChange(null); onRefresh(); onToast(`${user.name} is now ${user.role === 'admin' ? 'an administrator' : 'a driver'}.`);
      if (user.id === currentUser.id) onUser(user);
    } catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  if (!data) return <section className="feature-card"><EmptyState icon="settings" title={error ? 'Lot management is unavailable.' : 'Checking the lot…'}>{error || 'Gathering spaces, visits, and account information.'}</EmptyState></section>;
  const maxArrivals = Math.max(1, ...data.daily.map((day) => day.arrivals));
  return <>
    <div className="admin-stats"><div><Icon name="car" /><strong>{data.summary.occupied}</strong><span>Parked now</span></div><div><Icon name="calendar" /><strong>{data.bookings.length}</strong><span>Upcoming bookings</span></div><div><Icon name="settings" /><strong>{data.summary.maintenance}</strong><span>Under maintenance</span></div><div><Icon name="user" /><strong>{data.users}</strong><span>Registered drivers</span></div></div>
    <section className="feature-card arrivals-card"><div className="feature-heading"><div><h2>A week of arrivals</h2><p>Parking sessions started each day · UTC</p></div><Icon name="grid" /></div><div className="arrivals-chart" role="img" aria-label={`Arrivals in the last seven days: ${data.daily.map((day) => `${day.date}: ${day.arrivals}`).join(', ')}`}>{data.daily.map((day) => <div className="chart-column" key={day.date}><span>{day.arrivals}</span><div className="chart-track"><div className="chart-bar" style={{ height: `${Math.max(3, day.arrivals / maxArrivals * 100)}%` }} /></div><small>{new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${day.date}T12:00:00Z`))}</small></div>)}</div></section>
    <section className="feature-card"><div className="admin-tabs" aria-label="Lot management views">{[['spaces', 'Spaces'], ['sessions', 'Active sessions'], ['bookings', 'Upcoming bookings'], ['users', 'Accounts'], ['audit', 'Audit log']].map(([value, name]) => <button key={value} className={tab === value ? 'active' : ''} aria-pressed={tab === value} onClick={() => setTab(value)}>{name}</button>)}</div>{error && !editing && !releasing && !roleChange && <div className="form-error inset" role="alert">{error}</div>}
      {tab === 'spaces' && <><div className="feature-heading compact"><div><h2>Manage your spaces</h2><p>Close unused spaces for maintenance or change their type. Active sessions and bookings are protected.</p></div></div><div className="admin-space-grid">{data.slots.map((slot) => <button className={`admin-space ${slot.status}`} key={slot.id} onClick={() => { setEditing(slot); setValues({ type: slot.type, enabled: slot.enabled, maintenanceNote: slot.maintenanceNote }); setError(''); }}><strong>{slot.code}</strong><span>{typeNames[slot.type]}</span><span className="tag">{slot.status}</span><Icon name="edit" size={14} /></button>)}</div></>}
      {tab === 'sessions' && (!data.active.length ? <EmptyState title="The lot is taking a breather.">No active parking sessions.</EmptyState> : <div className="table-scroll"><table><thead><tr><th>Space</th><th>Driver</th><th>Vehicle</th><th>Expected departure</th><th>Action</th></tr></thead><tbody>{data.active.map((item) => <tr key={item.id}><td><strong className="table-slot">{item.slotCode}</strong></td><td>{item.driverName}<span className="table-zone">{item.driverEmail}</span></td><td><span className="plate-tag">{item.vehiclePlate}</span></td><td>{formatDate(item.expectedEndAt)}{new Date(item.expectedEndAt) < new Date() && <span className="tag warning">Overdue</span>}</td><td><button className="text-button" onClick={() => { setReleasing(item); setReason(''); setError(''); }}>End session<Icon name="arrow" size={14} /></button></td></tr>)}</tbody></table></div>)}
      {tab === 'bookings' && (!data.bookings.length ? <EmptyState icon="calendar" title="No upcoming arrivals.">Future bookings will appear here.</EmptyState> : <div className="table-scroll"><table><thead><tr><th>Space</th><th>Driver</th><th>Vehicle</th><th>Arrival</th><th>Departure</th></tr></thead><tbody>{data.bookings.map((item) => <tr key={item.id}><td><strong className="table-slot">{item.slotCode}</strong></td><td>{item.driverName}</td><td>{item.vehiclePlate}</td><td>{formatDate(item.startsAt)}</td><td>{formatDate(item.endsAt)}</td></tr>)}</tbody></table></div>)}
      {tab === 'users' && <><p className="helper-text inset">The first account is an administrator. Keep at least one administrator. Role changes take effect on the next request.</p><div className="table-scroll"><table><thead><tr><th>Account</th><th>Email</th><th>Visits</th><th>Role</th><th>Action</th></tr></thead><tbody>{users.map((user) => <tr key={user.id}><td><strong>{user.name}</strong>{user.id === currentUser.id && <span className="table-zone">You</span>}</td><td>{user.email}</td><td>{user.visits}</td><td><span className={`tag ${user.role === 'admin' ? 'positive' : ''}`}>{user.role}</span></td><td><button className="text-button" onClick={() => { setRoleChange({ ...user, nextRole: user.role === 'admin' ? 'driver' : 'admin' }); setError(''); }}>{user.role === 'admin' ? 'Make driver' : 'Make admin'}</button></td></tr>)}</tbody></table></div></>}
      {tab === 'audit' && (!data.events.length ? <EmptyState icon="shield" title="A clean slate.">Administrative changes are recorded here.</EmptyState> : <div className="audit-list">{data.events.map((event) => <article key={event.id}><span className="audit-icon"><Icon name="shield" size={17} /></span><div><strong>{event.action.replaceAll('.', ' · ').replaceAll('_', ' ')}</strong><p>{event.details}</p><small>{event.actorName || 'System'} · {formatDate(event.createdAt)}</small></div></article>)}</div>)}
    </section>
    {editing && <Modal title={`Manage space ${editing.code}.`} onClose={() => { if (!busy) setEditing(null); }}><p className="modal-subtitle">Changes are visible to all drivers. Occupied or booked spaces cannot be closed or retyped.</p><form className="stack-form" onSubmit={save}><label className="field">Space type<select value={values.type} onChange={(event) => setValues({ ...values, type: event.target.value })}>{Object.entries(typeNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label><label className="checkbox-field"><input type="checkbox" checked={values.enabled} onChange={(event) => setValues({ ...values, enabled: event.target.checked })} />Open for parking</label>{!values.enabled && <label className="field">Maintenance note<textarea maxLength={200} value={values.maintenanceNote} onChange={(event) => setValues({ ...values, maintenanceNote: event.target.value })} placeholder="e.g. Charger repair in progress" /></label>}{error && <div className="form-error" role="alert">{error}</div>}<button className="button primary full" disabled={busy}>{busy ? 'Saving…' : 'Save space'}<Icon name="check" size={17} /></button></form></Modal>}
    {releasing && <Modal title={`End the ${releasing.slotCode} session?`} onClose={() => { if (!busy) setReleasing(null); }}><p className="modal-subtitle">Only end a session after checking the vehicle has left. The driver will receive your reason, and this action is recorded in the audit log.</p><form className="stack-form" onSubmit={forceRelease}><label className="field">Reason<textarea required minLength={5} maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Vehicle has left; driver requested assistance" /></label>{error && <div className="form-error" role="alert">{error}</div>}<button className="button primary full" disabled={busy}>{busy ? 'Ending…' : 'End parking session'}<Icon name="arrow" size={17} /></button></form></Modal>}
    {roleChange && <Modal title={`Change ${roleChange.name}’s role?`} onClose={() => { if (!busy) setRoleChange(null); }}><p className="modal-subtitle">This account will become {roleChange.nextRole === 'admin' ? 'an administrator with access to all driver sessions, lot settings, and roles' : 'a driver with access to their own parking'}. The change is recorded in the audit log.</p>{error && <div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button className="button secondary" disabled={busy} onClick={() => setRoleChange(null)}>Keep role</button><button className="button primary" disabled={busy} onClick={updateRole}>Confirm role</button></div></Modal>}
  </>;
}
