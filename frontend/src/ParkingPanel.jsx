import { useState } from 'react';
import { Icon, CarTop, duration, formatDate } from './components.jsx';
import { VehiclePicker, typeNames } from './features.jsx';

export default function ParkingPanel({ active, selected, vehicles, plate, setPlate, busy, error, actionError, onReserve, onRelease, onExtend, onRegister, onBookings, user }) {
  const [minutes, setMinutes] = useState(120);
  const unavailable = selected && selected.status !== 'available';
  return <aside className="reservation-column">
    {active ? <section className="reservation-card active-reservation" aria-labelledby="reservation-title">
      <div className="card-kicker"><span className="status-dot" /> YOU’RE ALL PARKED</div>
      <h2 id="reservation-title">Your space, secured.</h2><p>One less thing on your mind.</p>
      <div className="reservation-ticket"><div><span>YOUR SPACE</span><strong>{active.slotCode}</strong><small>Zone {active.zone} · {typeNames[active.type]}</small></div><div className="ticket-car"><CarTop /></div></div>
      <dl className="reservation-details"><div><dt>Vehicle plate</dt><dd className="plate-tag">{active.vehiclePlate}</dd></div><div><dt>Parked since</dt><dd>{formatDate(active.reservedAt)}</dd></div><div><dt>Time parked</dt><dd>{duration(active.reservedAt)}</dd></div><div><dt>Expected departure</dt><dd>{formatDate(active.expectedEndAt)}</dd></div></dl>
      {new Date(active.expectedEndAt) < new Date() && <div className="inline-notice warning">Your planned stay has ended. Extend it if possible or release your space when you leave.</div>}
      {actionError && <div className="form-error" role="alert">{actionError}</div>}
      <button className="button secondary full extend-button" disabled={busy || !!error} onClick={onExtend}>Stay an extra hour<Icon name="clock" size={16} /></button>
      <button className="button primary full" disabled={busy} onClick={onRelease}>Release my space<Icon name="arrow" size={17} /></button>
      <p className="reservation-note">Extensions depend on upcoming bookings. Release your space when you leave.</p>
    </section> : <section className="reservation-card" aria-labelledby="reservation-title">
      <div className="card-kicker">LET’S GET YOU PARKED</div><h2 id="reservation-title">{selected ? 'Good choice.' : 'Make it your space.'}</h2><p>{selected ? 'A few details and you’re ready to go.' : 'Choose an available space on the map to get started.'}</p>
      {selected ? <form onSubmit={(event) => onReserve(event, minutes)}>
        <div className="selected-ticket"><span className="selected-slot">{selected.code}</span><div><strong>Zone {selected.zone}</strong><span>{typeNames[selected.type]}</span></div><span className={`ticket-status ${selected.status}`}>{selected.status === 'available' ? 'Available' : selected.status}</span></div>
        <VehiclePicker vehicles={vehicles} value={plate} onChange={setPlate} />
        <label className="plate-label">Vehicle plate<input placeholder="e.g. ABC 1234" value={plate} onChange={(event) => setPlate(event.target.value.toUpperCase())} required={!!user} minLength={2} maxLength={16} pattern="[A-Za-z0-9 \-]+" autoComplete="off" /></label>
        <label className="field stay-field">Planned stay<select value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>{[[30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [480, '8 hours'], [720, '12 hours']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {selected.nextBookingAt && <p className="inline-notice">Next booking: {formatDate(selected.nextBookingAt)}. Your stay must finish before it starts.</p>}
        {actionError && <div className="form-error" role="alert">{actionError}</div>}
        <button className="button primary full" disabled={busy || !!error || unavailable}>{busy ? 'Reserving…' : user ? 'Reserve this space' : 'Sign in to reserve'}<Icon name="arrow" size={17} /></button>
        <p className="reservation-note">{unavailable ? 'This space is no longer available. Choose another on the map.' : 'Your space is reserved as soon as you confirm.'}</p>
      </form> : <>
        <div className="pick-space-illustration"><span className="pick-outline"><Icon name="car" size={35} /></span><span className="pick-mini-pin"><Icon name="pin" size={16} /></span><span className="pick-dash one" /><span className="pick-dash two" /></div>
        <div className="how-steps"><div><span>01</span><p>Pick an available space</p></div><div><span>02</span><p>Add your vehicle & planned stay</p></div><div><span>03</span><p>Reserve. Park. Enjoy your day.</p></div></div>
        {!user && <button className="button secondary full" onClick={onRegister}>Create an account<Icon name="arrow" size={17} /></button>}
      </>}
    </section>}
    <button className="plan-ahead-card" onClick={onBookings}><span className="plan-icon"><Icon name="calendar" size={24} /></span><strong>A place in your plans.</strong><p>Book your next visit up to 30 days ahead.</p><span className="text-button">Plan a visit<Icon name="arrow" size={15} /></span></button>
    <div className="parking-tip"><span><Icon name="info" size={19} /></span><div><strong>A little parking etiquette</strong><p>One active space per driver. Please release yours when you leave.</p></div></div>
  </aside>;
}
