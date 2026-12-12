import { useEffect, useState } from 'react';
import { api } from './api.js';
import { EmptyState, Icon, Modal, formatDate, duration } from './components.jsx';

export const typeNames = { standard: 'Standard', electric: 'EV charging', accessible: 'Accessible' };
export function localDateTime(value) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function VehiclePicker({ vehicles, value, onChange, label = 'Saved vehicle' }) {
  if (!vehicles.length) return null;
  return <label className="field">{label}<select value={vehicles.some((vehicle) => vehicle.plate === value) ? value : ''} onChange={(event) => onChange(event.target.value)}><option value="">Enter a different plate</option>{vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.plate}>{vehicle.label} · {vehicle.plate}{vehicle.isDefault ? ' (default)' : ''}</option>)}</select></label>;
}

export function VehiclesPage({ vehicles, onRefresh, onToast }) {
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [values, setValues] = useState({ label: '', plate: '', type: 'standard', isDefault: false });
  function open(vehicle = {}) {
    setValues({ label: '', plate: '', type: 'standard', isDefault: false, ...vehicle });
    setEditing(vehicle.id || 'new'); setError('');
  }
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await api(editing === 'new' ? '/vehicles' : `/vehicles/${editing}`, { method: editing === 'new' ? 'POST' : 'PUT', body: values });
      setEditing(null); onRefresh(); onToast('Vehicle saved. Ready for your next visit.');
    } catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setError('');
    try { await api(`/vehicles/${removing.id}`, { method: 'DELETE' }); setRemoving(null); onRefresh(); onToast('Vehicle removed.'); }
    catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  return <>
    <section className="feature-card"><div className="feature-heading"><div><h2>Your garage</h2><p>Save up to five vehicles. Your default is filled in when you park.</p></div><button className="button primary" disabled={vehicles.length >= 5} onClick={() => open()}><Icon name="plus" size={16} />Add vehicle</button></div>
      {!vehicles.length ? <EmptyState title="Bring your favorite ride.">Save a plate once and spend less time entering it next time.</EmptyState> : <div className="vehicle-grid">{vehicles.map((vehicle) => <article className="vehicle-card" key={vehicle.id}><div className="vehicle-card-top"><span className="vehicle-icon"><Icon name={vehicle.type === 'electric' ? 'bolt' : 'car'} size={29} /></span>{vehicle.isDefault && <span className="tag positive">Default vehicle</span>}</div><h3>{vehicle.label}</h3><span className="plate-tag">{vehicle.plate}</span><p>{typeNames[vehicle.type]}</p><div className="vehicle-card-actions"><button className="text-button" onClick={() => open(vehicle)}><Icon name="edit" size={14} />Edit vehicle</button><button className="icon-button" aria-label={`Remove ${vehicle.label}`} onClick={() => { setRemoving(vehicle); setError(''); }}><Icon name="trash" size={16} /></button></div></article>)}</div>}
    </section>
    {editing && <Modal title={editing === 'new' ? 'Add your vehicle.' : 'Update your vehicle.'} onClose={() => { if (!busy) setEditing(null); }}><p className="modal-subtitle">Saved plates are available when parking now or booking ahead.</p><form className="stack-form" onSubmit={save}><label className="field">Vehicle name<input required maxLength={60} value={values.label} onChange={(event) => setValues({ ...values, label: event.target.value })} placeholder="My daily drive" /></label><label className="field">Vehicle plate<input required minLength={2} maxLength={16} pattern="[A-Za-z0-9 \-]+" value={values.plate} onChange={(event) => setValues({ ...values, plate: event.target.value.toUpperCase() })} placeholder="ABC 1234" /></label><label className="field">Vehicle type<select value={values.type} onChange={(event) => setValues({ ...values, type: event.target.value })}>{Object.entries(typeNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label><label className="checkbox-field"><input type="checkbox" checked={values.isDefault} onChange={(event) => setValues({ ...values, isDefault: event.target.checked })} />Use as my default vehicle</label>{error && <div className="form-error" role="alert">{error}</div>}<button className="button primary full" disabled={busy}>{busy ? 'Saving…' : 'Save vehicle'}<Icon name="check" size={17} /></button></form></Modal>}
    {removing && <Modal title={`Remove ${removing.label}?`} onClose={() => { if (!busy) setRemoving(null); }}><p className="modal-subtitle">Your existing bookings and parking history will keep their original plate.</p>{error && <div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button className="button secondary" disabled={busy} onClick={() => setRemoving(null)}>Keep vehicle</button><button className="button primary" disabled={busy} onClick={remove}>{busy ? 'Removing…' : 'Remove vehicle'}</button></div></Modal>}
  </>;
}

export function BookingsPage({ bookings, vehicles, onRefresh, onToast, onCheckIn }) {
  const [startsAt, setStartsAt] = useState(() => localDateTime(Date.now() + 3600000));
  const [endsAt, setEndsAt] = useState(() => localDateTime(Date.now() + 3 * 3600000));
  const [plate, setPlate] = useState(() => vehicles.find((vehicle) => vehicle.isDefault)?.plate || '');
  const [type, setType] = useState('all');
  const [slots, setSlots] = useState(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cancelling, setCancelling] = useState(null);
  const [confirming, setConfirming] = useState(false);
  useEffect(() => { if (!plate) setPlate(vehicles.find((vehicle) => vehicle.isDefault)?.plate || ''); }, [vehicles]);
  async function find(event) {
    event.preventDefault(); setBusy(true); setError(''); setSlots(null); setSelected('');
    try {
      const query = new URLSearchParams({ startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString() });
      const { slots } = await api(`/availability?${query}`); setSlots(slots);
    } catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  async function book() {
    setBusy(true); setError('');
    try {
      await api('/bookings', { method: 'POST', body: { slotId: Number(selected), vehiclePlate: plate, startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString() } });
      setConfirming(false); setSlots(null); setSelected(''); onRefresh(); onToast('Your visit is booked. Check in when your arrival time begins.');
    } catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  async function action(booking, operation) {
    setBusy(true); setError('');
    try {
      const result = await api(`/bookings/${booking.id}/${operation}`, { method: 'POST' });
      setCancelling(null); onRefresh();
      if (operation === 'check-in') { onCheckIn(result.reservation); onToast(`${booking.slotCode} is yours. You’re checked in.`); }
      else onToast('Booking cancelled. Your space is available to others.');
    } catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  const upcoming = bookings.filter((booking) => booking.status === 'confirmed');
  return <div className="booking-layout"><section className="feature-card booking-planner"><div className="feature-heading"><div><h2>Plan your next arrival</h2><p>Book 30 minutes to 12 hours, up to 30 days ahead.</p></div><Icon name="calendar" /></div><form className="stack-form" onSubmit={find}><div className="field-row"><label className="field">Arrival<input type="datetime-local" required min={localDateTime(Date.now() + 60000)} value={startsAt} onChange={(event) => { setStartsAt(event.target.value); setSlots(null); }} /></label><label className="field">Departure<input type="datetime-local" required min={startsAt} value={endsAt} onChange={(event) => { setEndsAt(event.target.value); setSlots(null); }} /></label></div><VehiclePicker vehicles={vehicles} value={plate} onChange={setPlate} /><label className="field">Vehicle plate<input required minLength={2} maxLength={16} pattern="[A-Za-z0-9 \-]+" value={plate} onChange={(event) => setPlate(event.target.value.toUpperCase())} placeholder="ABC 1234" /></label><label className="field">Space type<select value={type} onChange={(event) => setType(event.target.value)}><option value="all">All space types</option>{Object.entries(typeNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></label><button className="button primary full" disabled={busy}>{busy ? 'Checking…' : 'Find available spaces'}<Icon name="arrow" size={17} /></button></form>
      {error && !confirming && !cancelling && <div className="form-error spaced" role="alert">{error}</div>}
      {slots && <div className="booking-results"><h3>Available for your visit</h3><div className="booking-space-grid">{slots.filter((slot) => slot.status === 'available' && (type === 'all' || slot.type === type)).map((slot) => <button key={slot.id} className={Number(selected) === slot.id ? 'booking-space selected' : 'booking-space'} aria-pressed={Number(selected) === slot.id} onClick={() => setSelected(String(slot.id))}><strong>{slot.code}</strong><span>{typeNames[slot.type]}</span></button>)}</div>{!slots.some((slot) => slot.status === 'available' && (type === 'all' || slot.type === type)) && <p className="helper-text">No matching spaces for these times. Try a different time or type.</p>}<button className="button primary full" disabled={!selected || busy} onClick={() => { setError(''); setConfirming(true); }}>Review booking<Icon name="arrow" size={17} /></button></div>}
      <p className="helper-text spaced">Check in during your booked window. If a previous driver overstays, check-in waits until the space is released; the lot administrator can help.</p>
    </section><section className="feature-card"><div className="feature-heading"><div><h2>Your bookings</h2><p>{upcoming.length} upcoming · bookings are kept separately from parked visits.</p></div></div>{!bookings.length ? <EmptyState icon="calendar" title="Something to look forward to.">Plan a visit and arrive with one less thing to think about.</EmptyState> : <div className="booking-list">{bookings.map((booking) => <article className="booking-item" key={booking.id}><div className="booking-item-heading"><strong>{booking.slotCode}<span>Zone {booking.zone}</span></strong><span className={`tag ${booking.status === 'confirmed' ? 'positive' : ''}`}>{booking.status.replace('_', ' ')}</span></div><span className="plate-tag">{booking.vehiclePlate}</span><div className="booking-times"><span><Icon name="calendar" size={14} />{formatDate(booking.startsAt)}</span><span><Icon name="arrow" size={14} />{formatDate(booking.endsAt)}</span></div>{booking.status === 'confirmed' && <div className="booking-item-actions"><button className="button primary small" disabled={busy || new Date(booking.startsAt) > new Date()} onClick={() => action(booking, 'check-in')}>Check in<Icon name="check" size={14} /></button><button className="text-button" disabled={busy} onClick={() => { setCancelling(booking); setError(''); }}>Cancel booking</button>{new Date(booking.startsAt) > new Date() && <span className="helper-text">Check-in opens at arrival</span>}</div>}</article>)}</div>}</section>
    {confirming && <Modal title="A space in your schedule." onClose={() => { if (!busy) setConfirming(false); }}><p className="modal-subtitle">Confirm your parking plan. You can cancel before checking in.</p><dl className="detail-list"><div><dt>Space</dt><dd>{slots?.find((slot) => slot.id === Number(selected))?.code}</dd></div><div><dt>Vehicle</dt><dd>{plate}</dd></div><div><dt>Arrival</dt><dd>{formatDate(startsAt)}</dd></div><div><dt>Departure</dt><dd>{formatDate(endsAt)}</dd></div></dl>{error && <div className="form-error" role="alert">{error}</div>}<button className="button primary full" disabled={busy} onClick={book}>{busy ? 'Booking…' : 'Confirm booking'}<Icon name="check" size={17} /></button></Modal>}
    {cancelling && <Modal title={`Cancel your ${cancelling.slotCode} booking?`} onClose={() => { if (!busy) setCancelling(null); }}><p className="modal-subtitle">Your space will be available for someone else. You can book another visit any time.</p>{error && <div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button className="button secondary" disabled={busy} onClick={() => setCancelling(null)}>Keep booking</button><button className="button primary" disabled={busy} onClick={() => action(cancelling, 'cancel')}>{busy ? 'Cancelling…' : 'Cancel booking'}</button></div></Modal>}
  </div>;
}

export function ActivityPage({ onOverview, refreshVersion }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const query = new URLSearchParams({ search, status, offset, limit: 10 }).toString();
  useEffect(() => {
    const controller = new AbortController(); setLoading(true);
    const timeout = setTimeout(() => api(`/reservations?${query}`, { signal: controller.signal }).then((data) => { setItems(data.reservations); setTotal(data.total); setError(''); }).catch((error) => { if (error.name !== 'AbortError') setError(error.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); }), 200);
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [query, refreshVersion]);
  const exportQuery = new URLSearchParams({ search, status });
  return <section className="feature-card"><div className="feature-heading"><div><h2>My reservations</h2><p>Search all your parked visits and download your records.</p></div><a className="button secondary" href={`/api/reservations/export?${exportQuery}`} download><Icon name="download" size={16} />Export CSV</a></div><div className="history-controls"><label className="field"><span className="sr-only">Search history</span><input placeholder="Search space or plate…" value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} /></label><label className="field"><span className="sr-only">History status</span><select value={status} onChange={(event) => { setStatus(event.target.value); setOffset(0); }}><option value="all">All visits</option><option value="active">Active</option><option value="completed">Completed</option></select></label></div>{error && <div className="form-error inset" role="alert">{error}</div>}{!items.length && !loading ? <div className="activity-empty"><EmptyState icon="clock" title={search || status !== 'all' ? 'No visits match your filters.' : 'A fresh start. An open space.'}>Your parking history appears here after you reserve.</EmptyState><button className="button primary" onClick={onOverview}>Find a space<Icon name="arrow" size={16} /></button></div> : <div className="table-scroll" aria-busy={loading}><table><thead><tr><th>Space</th><th>Vehicle</th><th>Arrival</th><th>Departure</th><th>Duration</th><th>Status</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td><strong className="table-slot">{item.slotCode}</strong><span className="table-zone">Zone {item.zone}</span></td><td><span className="plate-tag">{item.vehiclePlate}</span></td><td>{formatDate(item.reservedAt)}</td><td>{item.releasedAt ? formatDate(item.releasedAt) : 'Still parked'}</td><td>{duration(item.reservedAt, item.releasedAt)}</td><td>{item.releasedAt ? <span className="history-status completed"><Icon name="check" size={13} />Completed</span> : <button className="history-status parked" onClick={onOverview}>Active<Icon name="arrow" size={13} /></button>}</td></tr>)}</tbody></table></div>}<div className="pagination"><span>{total ? `${offset + 1}–${Math.min(offset + 10, total)} of ${total} visits` : 'No visits yet'}</span><button className="button secondary small" disabled={!offset || loading} onClick={() => setOffset(Math.max(0, offset - 10))}>Previous</button><button className="button secondary small" disabled={offset + 10 >= total || loading} onClick={() => setOffset(offset + 10)}>Next</button></div></section>;
}

export function AccountPage({ user, onUser, onToast }) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [profilePassword, setProfilePassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event, changePassword = false) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (changePassword) { const data = await api('/account/password', { method: 'POST', body: { currentPassword, password } }); setPassword(''); setCurrentPassword(''); onToast(data.message); }
      else { const { user } = await api('/account', { method: 'PUT', body: { name, email, currentPassword: profilePassword } }); onUser(user); setProfilePassword(''); onToast('Your profile is updated.'); }
    } catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  return <><div className="account-grid"><section className="feature-card"><div className="feature-heading"><div><h2>Your profile</h2><p>{user.role === 'admin' ? 'Lot administrator' : 'Driver account'} · make yourself at home.</p></div><Icon name="user" /></div><form className="stack-form" onSubmit={save}><label className="field">Full name<input required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} /></label><label className="field">Email address<input type="email" required maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>{email !== user.email && <label className="field">Current password to change email<input type="password" required autoComplete="current-password" value={profilePassword} onChange={(event) => setProfilePassword(event.target.value)} /></label>}<button className="button primary full" disabled={busy}>Save profile<Icon name="check" size={17} /></button></form></section><section className="feature-card"><div className="feature-heading"><div><h2>Password & security</h2><p>Changing your password signs out your other devices.</p></div><Icon name="shield" /></div><form className="stack-form" onSubmit={(event) => save(event, true)}><label className="field">Current password<input type="password" required minLength={8} maxLength={128} autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label><label className="field">New password<input type="password" required minLength={8} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label><p className="helper-text">Use at least eight characters and a password you don’t use elsewhere.</p><button className="button primary full" disabled={busy}>Update password<Icon name="shield" size={17} /></button></form></section></div>{error && <div className="form-error spaced" role="alert">{error}</div>}</>;
}

export function NotificationsModal({ notifications, unread, onClose, onRefresh, onToast }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function markRead() {
    setBusy(true);
    try { await api('/notifications/read', { method: 'POST' }); onRefresh(); onToast('Notifications marked as read.'); }
    catch (error) { setError(error.message); } finally { setBusy(false); }
  }
  return <Modal title="Your parking updates." onClose={onClose}><p className="modal-subtitle">Bookings, parking confirmations, and account updates.</p>{!!unread && <button className="text-button spaced" disabled={busy} onClick={markRead}>Mark all as read<Icon name="check" size={15} /></button>}{error && <div className="form-error" role="alert">{error}</div>}{notifications.length ? <div className="notification-list">{notifications.map((notification) => <article key={notification.id} className={notification.readAt ? 'notification' : 'notification unread'}><strong>{notification.title}</strong><p>{notification.message}</p><time>{formatDate(notification.createdAt)}</time></article>)}</div> : <EmptyState icon="bell" title="All quiet for now.">Your parking updates will appear here.</EmptyState>}</Modal>;
}
