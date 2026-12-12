import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { AuthModal, CarTop, EmptyState, HeroIllustration, Icon, Modal } from './components.jsx';
import { AccountPage, ActivityPage, BookingsPage, NotificationsModal, VehiclesPage, typeNames } from './features.jsx';
import AdminPage from './AdminPage.jsx';
import ParkingPanel from './ParkingPanel.jsx';

const typeIcons = { standard: 'car', electric: 'bolt', accessible: 'accessible' };
const pages = {
  overview: { name: 'Overview', icon: 'grid', title: 'Find your spot.', description: 'Less time circling. More time for what matters.' },
  bookings: { name: 'Book ahead', icon: 'calendar', title: 'A smoother arrival.', description: 'Make a little room in your schedule. We’ll save the space.' },
  activity: { name: 'My activity', icon: 'clock', title: 'Your parking story.', description: 'Your current space and every visit, in one place.' },
  vehicles: { name: 'My vehicles', icon: 'car', title: 'Your everyday rides.', description: 'The vehicles that take you where you need to be.' },
  account: { name: 'My account', icon: 'user', title: 'Make it yours.', description: 'Your details, your security, your account.' },
  admin: { name: 'Lot management', icon: 'settings', title: 'Keep things moving.', description: 'A clear view of your spaces, drivers, and upcoming arrivals.' },
};

export default function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState(null);
  const [page, setPage] = useState('overview');
  const [slots, setSlots] = useState([]);
  const [summary, setSummary] = useState(null);
  const [reservations, setReservations] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [zone, setZone] = useState('all');
  const [type, setType] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [plate, setPlate] = useState('');
  const [busy, setBusy] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [extendOpen, setExtendOpen] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [toast, setToast] = useState('');
  const [lastUpdate, setLastUpdate] = useState(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(() => setRefreshVersion((version) => version + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    api('/auth/me', { signal: controller.signal }).then(({ user }) => { setUser(user); setAuthReady(true); }).catch((error) => {
      if (error.name !== 'AbortError') { setError(error.message); setAuthReady(true); }
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!authReady) return;
    const controller = new AbortController(); let loading = false;
    async function load() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const signal = controller.signal;
        const [parking, activity, garage, plans, inbox, account] = await Promise.all([
          api('/slots', { signal }),
          user ? api('/reservations?status=active', { signal }) : { reservations: [] },
          user ? api('/vehicles', { signal }) : { vehicles: [] },
          user ? api('/bookings', { signal }) : { bookings: [] },
          user ? api('/notifications', { signal }) : { notifications: [], unread: 0 },
          api('/auth/me', { signal }),
        ]);
        if (signal.aborted) return;
        setSlots(parking.slots); setSummary(parking.summary); setReservations(activity.reservations);
        setVehicles(garage.vehicles); setBookings(plans.bookings); setNotifications(inbox.notifications); setUnread(inbox.unread);
        setUser(account.user); setLastUpdate(parking.updatedAt); setError('');
      } catch (error) {
        if (error.name === 'AbortError') return;
        if (error.status === 401) { setUser(null); setReservations([]); setToast('Your session ended. Sign in to continue.'); }
        else setError(error.message);
      } finally { loading = false; }
    }
    load(); const interval = setInterval(load, 5000);
    document.addEventListener('visibilitychange', load);
    return () => { controller.abort(); clearInterval(interval); document.removeEventListener('visibilitychange', load); };
  }, [authReady, user?.id, refreshVersion]);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(''), 6000); return () => clearTimeout(timeout);
  }, [toast]);
  useEffect(() => { setPlate(vehicles.find((vehicle) => vehicle.isDefault)?.plate || ''); }, [user?.id, vehicles.find((vehicle) => vehicle.isDefault)?.plate]);
  useEffect(() => { if (page === 'admin' && user?.role !== 'admin') setPage('overview'); }, [user?.role, page]);

  const active = reservations.find((reservation) => !reservation.releasedAt);
  const selected = slots.find((slot) => slot.id === selectedId);
  const visibleZones = useMemo(() => ['A', 'B', 'C'].filter((item) => zone === 'all' || zone === item), [zone]);
  const matchingCount = slots.filter((slot) => (zone === 'all' || slot.zone === zone) && (type === 'all' || slot.type === type)).length;
  const availablePercent = summary ? Math.round(summary.available / summary.total * 100) : 0;
  const confirmedBookings = bookings.filter((booking) => booking.status === 'confirmed');
  const readyBooking = confirmedBookings.find((booking) => new Date(booking.startsAt) <= new Date());

  async function signOut() {
    setBusy(true);
    try {
      await api('/auth/logout', { method: 'POST' });
      setUser(null); setReservations([]); setVehicles([]); setBookings([]); setNotifications([]); setUnread(0);
      setPlate(''); setSelectedId(null); setPage('overview'); setToast('You’re signed out. See you next time.'); refresh();
    } catch (error) { setToast(error.message); } finally { setBusy(false); }
  }
  async function reserve(event, minutes) {
    event.preventDefault();
    if (!user) { setAuthMode('login'); return; }
    if (!selected) return;
    setBusy(true); setActionError('');
    try {
      const { reservation } = await api('/reservations', { method: 'POST', body: { slotId: selected.id, vehiclePlate: plate, durationMinutes: minutes } });
      setReservations([reservation]); setSelectedId(null); setToast(`${reservation.slotCode} is yours. Happy parking!`); refresh();
    } catch (error) { setActionError(error.message); if (error.status === 401) { setUser(null); setAuthMode('login'); } refresh(); }
    finally { setBusy(false); }
  }
  async function updateSession(operation) {
    setBusy(true); setActionError('');
    try {
      const { reservation } = await api(`/reservations/${active.id}/${operation}`, { method: 'POST', ...(operation === 'extend' ? { body: { durationMinutes: 60 } } : {}) });
      setReservations(operation === 'release' ? [] : [reservation]);
      setReleaseOpen(false); setExtendOpen(false); setSelectedId(null);
      setToast(operation === 'release' ? 'Space released. Thanks for making room for the next driver.' : 'Your planned stay is extended by an hour.'); refresh();
    } catch (error) { setActionError(error.message); if (error.status === 401) { setReleaseOpen(false); setExtendOpen(false); setUser(null); setAuthMode('login'); } }
    finally { setBusy(false); }
  }
  function navigate(nextPage) { setPage(nextPage); setActionError(''); }
  function chooseSlot(slot) {
    if (slot.status !== 'available' && !slot.isMine) return;
    setSelectedId(slot.id); setActionError('');
  }
  function updateUser(nextUser) { setUser(nextUser); refresh(); }

  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <aside className="sidebar">
      <a className="brand" href="/" aria-label="Parkside home"><span className="brand-mark">P<span>↗</span></span><span>parkside<span className="brand-dot">.</span></span></a>
      <div className="workspace-label">YOUR PARKING COMPANION</div>
      <nav className="main-nav" aria-label="Main navigation">{Object.entries(pages).filter(([key]) => key !== 'admin' || user?.role === 'admin').map(([key, item]) => <button key={key} className={page === key ? 'nav-item active' : 'nav-item'} aria-label={item.name} title={item.name} onClick={() => navigate(key)} aria-current={page === key ? 'page' : undefined}><Icon name={item.icon} /><span>{item.name}</span>{key === 'activity' && active ? <span className="nav-count">1</span> : key === 'bookings' && confirmedBookings.length ? <span className="nav-count">{confirmedBookings.length}</span> : <span className="nav-indicator" />}</button>)}</nav>
      <div className="sidebar-guide"><span className="guide-icon"><Icon name="leaf" size={25} /></span><h3>A smoother way<br />to start your day.</h3><p>Pick a space. Park your car.<br />Get to the good part.</p><span className="guide-line" /></div>
      <div className="sidebar-bottom"><div className="location-icon"><Icon name="pin" size={18} /></div><div><strong>Campus parking</strong><span>Ground level · {summary?.total || 24} spaces</span></div></div>
    </aside>
    <div className="main-shell">
      <header className="topbar"><div className="breadcrumbs">Workspace<span>/</span><strong>{pages[page].name}</strong></div><div className="account-area"><span className="today-date">{new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date())}</span>{user ? <><button className="icon-button notification-button" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} onClick={() => setNotificationsOpen(true)}><Icon name="bell" size={19} />{!!unread && <span className="notification-dot" />}</button><span className="account-avatar">{user.name.slice(0, 1).toUpperCase()}</span><button className="account-name account-link" onClick={() => navigate('account')}>{user.name}</button><button className="icon-button" title="Sign out" aria-label="Sign out" disabled={busy} onClick={signOut}><Icon name="logout" size={19} /></button></> : <button className="button small primary" disabled={!authReady} onClick={() => setAuthMode('login')}>Sign in<Icon name="arrow" size={16} /></button>}</div></header>
      <main className="main-content" id="main-content" tabIndex={-1}>
        <div className="page-heading"><div><div className="eyebrow">A SPACE FOR EVERY DAY</div><h1>{pages[page].title}</h1><p>{pages[page].description}</p></div><div className={`live-badge ${error ? 'offline' : ''}`}><span className="status-dot" />{error ? 'Reconnecting' : lastUpdate ? 'Live availability' : 'Connecting…'}</div></div>
        {error && <div className="connection-error" role="alert"><Icon name="info" /><span>{error} Availability may be out of date.</span><button onClick={refresh}>Try again<Icon name="refresh" size={16} /></button></div>}

        {page === 'overview' ? <>
          {readyBooking && !active && <div className="upcoming-banner"><Icon name="calendar" /><div><strong>Your {readyBooking.slotCode} booking is ready for check-in.</strong><span>Head to your bookings when you arrive.</span></div><button className="button primary small" onClick={() => navigate('bookings')}>View booking<Icon name="arrow" size={15} /></button></div>}
          <section className="hero-card" aria-label="Parking overview"><div className="hero-copy"><span className="hero-tag"><Icon name="pin" size={13} />CAMPUS PARKING</span><h2>A little less searching.<br />A little more arriving.</h2><p>Your next space is right here.<br />Reserve it, and make yourself at home.</p><span className="hero-bottom"><span className="status-dot" />Open around the clock<span className="hero-divider">/</span>Ground level</span></div><HeroIllustration /><span className="hero-corner">PARK EASY. GO HAPPY.</span></section>
          <section className="stats-grid" aria-label="Parking statistics"><div className="stat-card featured"><div className="stat-top"><span>Available now</span><span className="stat-icon"><Icon name="pin" size={20} /></span></div><div className="stat-number" data-testid="available-count">{summary?.available ?? '—'}<span>spaces</span></div><div className="stat-bottom"><span className="status-dot" />{summary ? summary.available ? 'Your next stop is here' : 'Check back in a moment' : 'Checking the lot…'}</div></div><div className="stat-card"><div className="stat-top"><span>Currently occupied</span><span className="stat-icon peach"><Icon name="car" size={20} /></span></div><div className="stat-number">{summary?.occupied ?? '—'}<span>spaces</span></div><div className="stat-bottom muted">{summary ? `${summary.reserved} booked now · ${summary.maintenance} closed` : 'Waiting for an update'}</div></div><div className="stat-card capacity-card"><div><div className="stat-top"><span>Total capacity</span></div><div className="stat-number">{summary?.total ?? '—'}<span>spaces</span></div><div className="stat-bottom muted">3 zones. One easy choice.</div></div><svg className="capacity-ring" viewBox="0 0 80 80" aria-label={`${availablePercent}% available`} role="img"><circle cx="40" cy="40" r="32" className="ring-track" /><circle cx="40" cy="40" r="32" className="ring-value" strokeDasharray={`${availablePercent * 2.011} 201.1`} /><text x="40" y="39">{availablePercent}%</text><text x="40" y="52" className="ring-label">FREE</text></svg></div></section>
          <div className="parking-layout"><section className="lot-card" aria-labelledby="lot-heading"><div className="card-heading"><div><h2 id="lot-heading">The parking lot<span className="subtle-count">{summary?.total ?? '—'} spaces</span></h2><p>A space with your name on it. Just pick one.</p></div><span className="floor-tag"><Icon name="grid" size={14} />Ground floor</span></div><div className="lot-controls"><div className="zone-tabs" aria-label="Filter by zone">{['all', 'A', 'B', 'C'].map((item) => <button key={item} className={zone === item ? 'active' : ''} aria-pressed={zone === item} onClick={() => setZone(item)}>{item === 'all' ? 'All zones' : `Zone ${item}`}</button>)}</div><div className="type-filter"><label className="sr-only" htmlFor="space-type">Space type</label><select id="space-type" value={type} onChange={(event) => setType(event.target.value)}><option value="all">All space types</option>{Object.entries(typeNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select><Icon name="chevron" size={14} /></div></div>
            <div className="parking-map" aria-label="Parking spaces">{!slots.length ? <div className="map-loading"><span className="loading-spinner" /><p>{error ? 'Waiting for a connection to the lot…' : 'Finding a space for you…'}</p></div> : matchingCount === 0 ? <EmptyState icon="pin" title="No spaces of this type here">Try another zone or space type.</EmptyState> : visibleZones.map((zoneName) => {
              const zoneSlots = slots.filter((slot) => slot.zone === zoneName && (type === 'all' || slot.type === type));
              if (!zoneSlots.length) return null;
              return <div className="zone-block" key={zoneName}><div className="zone-heading"><span>ZONE {zoneName}</span><span>{zoneSlots.filter((slot) => slot.status === 'available').length} available</span></div><div className="spaces-row">{zoneSlots.map((slot) => <button key={slot.id} data-testid={`slot-${slot.code}`} className={`parking-space ${slot.status} ${slot.isMine ? 'mine' : ''} ${slot.id === selectedId ? 'selected' : ''}`} onClick={() => chooseSlot(slot)} disabled={slot.status !== 'available' && !slot.isMine} aria-pressed={slot.id === selectedId} title={slot.status === 'maintenance' ? slot.maintenanceNote || 'Under maintenance' : undefined} aria-label={`${slot.code}, ${typeNames[slot.type]}, ${slot.isMine ? 'your space' : slot.status}`}><span className="space-code">{slot.code}</span>{slot.status === 'occupied' ? <CarTop className="space-car" /> : <span className="space-symbol">{slot.status === 'maintenance' ? <Icon name="settings" size={20} /> : slot.status === 'reserved' ? <Icon name="calendar" size={20} /> : slot.id === selectedId ? <Icon name="check" size={22} /> : slot.type === 'standard' ? <span className="space-plus">+</span> : <Icon name={typeIcons[slot.type]} size={22} />}</span>}<span className="space-foot">{slot.isMine ? 'YOURS' : slot.status === 'occupied' ? 'PARKED' : slot.status === 'maintenance' ? 'CLOSED' : slot.status === 'reserved' ? 'BOOKED' : slot.type === 'electric' ? 'EV' : slot.type === 'accessible' ? 'ACCESS' : 'FREE'}</span></button>)}</div>{zoneName !== visibleZones.at(-1) && <div className="drive-lane"><span>→</span><span className="lane-line" /><span>DRIVE AISLE</span><span className="lane-line" /><span>→</span></div>}</div>;
            })}<div className="map-entrance"><span>↑</span>ENTRANCE & EXIT<span>↓</span></div></div><div className="lot-legend"><span><i className="legend-square available" />Available</span><span><i className="legend-square occupied" />Occupied</span><span><i className="legend-square selected" />Selected / yours</span><span><i className="legend-square reserved" />Booked</span><span><i className="legend-square maintenance" />Closed</span><span className="legend-updated"><Icon name="refresh" size={12} />Updates every 5s</span></div></section>
            <ParkingPanel active={active} selected={selected} vehicles={vehicles} plate={plate} setPlate={setPlate} busy={busy} error={error} actionError={releaseOpen || extendOpen ? '' : actionError} user={user} onReserve={reserve} onRelease={() => { setActionError(''); setReleaseOpen(true); }} onExtend={() => { setActionError(''); setExtendOpen(true); }} onRegister={() => setAuthMode('register')} onBookings={() => navigate('bookings')} />
          </div>
        </> : !user ? <section className="feature-card"><div className="activity-empty"><EmptyState icon={pages[page].icon} title="Your next chapter starts here.">Sign in to manage your vehicles, bookings, account, and parking history.</EmptyState><button className="button primary" onClick={() => setAuthMode('login')}>Sign in<Icon name="arrow" size={17} /></button></div></section> : page === 'activity' ? <ActivityPage refreshVersion={refreshVersion} onOverview={() => navigate('overview')} /> : page === 'vehicles' ? <VehiclesPage vehicles={vehicles} onRefresh={refresh} onToast={setToast} /> : page === 'bookings' ? <BookingsPage bookings={bookings} vehicles={vehicles} onRefresh={refresh} onToast={setToast} onCheckIn={(reservation) => { setReservations(reservation.releasedAt ? [] : [reservation]); navigate('overview'); refresh(); }} /> : page === 'account' ? <AccountPage key={user.id} user={user} onUser={updateUser} onToast={setToast} /> : page === 'admin' && user.role === 'admin' ? <AdminPage refreshVersion={refreshVersion} onRefresh={refresh} onToast={setToast} currentUser={user} onUser={updateUser} /> : null}
        <footer className="page-footer"><span><span className="footer-brand">parkside.</span>A space for you.</span><span>Made for a smoother arrival<Icon name="leaf" size={14} /></span></footer>
      </main>
    </div>
    {authMode && <AuthModal initialMode={authMode} onClose={() => setAuthMode(null)} onAuthenticated={(nextUser) => { setUser(nextUser); setAuthMode(null); setActionError(''); setToast(`Welcome, ${nextUser.name.split(' ')[0]}. Let’s find your space.`); refresh(); }} />}
    {notificationsOpen && user && <NotificationsModal notifications={notifications} unread={unread} onClose={() => setNotificationsOpen(false)} onRefresh={refresh} onToast={setToast} />}
    {releaseOpen && active && <Modal title={`Leaving ${active.slotCode}?`} onClose={() => { if (!busy) setReleaseOpen(false); }}><p className="modal-subtitle">Your space will become available for another driver. You can reserve a new one when you’re back.</p><div className="release-summary"><span className="plate-tag">{active.vehiclePlate}</span><span>Zone {active.zone} · Space {active.slotCode}</span></div>{actionError && <div className="form-error" role="alert">{actionError}</div>}<div className="modal-actions"><button className="button secondary" disabled={busy} onClick={() => setReleaseOpen(false)}>Keep my space</button><button className="button primary" disabled={busy} onClick={() => updateSession('release')}>{busy ? 'Releasing…' : 'Yes, release space'}<Icon name="arrow" size={17} /></button></div></Modal>}
    {extendOpen && active && <Modal title="A little more time." onClose={() => { if (!busy) setExtendOpen(false); }}><p className="modal-subtitle">Add one hour to your planned stay in {active.slotCode}. We’ll check that it fits around upcoming bookings.</p>{actionError && <div className="form-error spaced" role="alert">{actionError}</div>}<div className="modal-actions"><button className="button secondary" disabled={busy} onClick={() => setExtendOpen(false)}>Keep departure</button><button className="button primary" disabled={busy} onClick={() => updateSession('extend')}>{busy ? 'Checking…' : 'Extend by one hour'}</button></div></Modal>}
    {toast && <div className="toast" role="status"><span className="toast-icon"><Icon name="check" size={16} /></span><span>{toast}</span><button aria-label="Dismiss notification" onClick={() => setToast('')}><Icon name="close" size={16} /></button></div>}
  </div>;
}
