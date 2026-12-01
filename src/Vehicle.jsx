// Van and car costs (ULEZ, congestion charge, fuel, tickets).
// Sole trader: there's only one person, so nobody has to say who paid. Everything is the owner's.
import { useEffect, useState } from 'react'
import { put, remove, useList } from './store'
import { Icon, Sheet, confirmDelete } from './ui'
import { money, num, today, shortDate } from './util'
import { isLocked, lockMsg, findDuplicate } from './ledger'
import { useSettings } from './pages/Settings'

// The one owner as [{ name, letter }]
export function usePayers() {
  const { me } = useSettings()
  return [{ name: me, letter: (me.trim()[0] || '?').toUpperCase() }]
}
export const useMe = () => useSettings().me

// Old payments could be marked 'business'. Kept for older code that checks it.
export const BIZ = 'business'
// There's only one person, so there's nothing to pick. Kept so the forms that used it still work.
export function PayerToggle() { return null }

// Used to ask who paid. With one person there's nothing to ask: it just carries on, unless there's
// a choice not to add it to money, in which case it asks that.
export function WhoPaidSheet({ title, text, onPick, onSkip, onClose }) {
  const me = useMe()
  useEffect(() => { if (!onSkip) onPick(me) }, [])
  if (!onSkip) return null
  return (
    <Sheet open onClose={onClose} title={title}>
      {text && <p className="small muted" style={{ marginTop: 0 }}>{text}</p>}
      <div className="who-grid">
        <button className="btn primary big" onClick={() => onPick(me)}><Icon name="check" size={18} /> Add it to money</button>
        <button className="btn ghost" onClick={onSkip}>Don't add it to money</button>
      </div>
    </Sheet>
  )
}

export const VEHICLE = [
  { k: 'ulez', l: 'ULEZ' },
  { k: 'congestion', l: 'Congestion charge' },
  { k: 'fuel', l: 'Fuel' },
  { k: 'tickets', l: 'Tickets' },
]
const label = k => VEHICLE.find(v => v.k === k)?.l || 'Vehicle'

// Car button on the home page opens this. Saved as money out with no job, so it goes in the accountant's spreadsheet too.
export function VehicleSheet({ open, onClose }) {
  const me = useMe()
  const rows = useList('money', r => !r.job_id && r.data.cat === 'vehicle', (a, b) => (b.data.date || '').localeCompare(a.data.date || '') || b.data.created.localeCompare(a.data.created))
  const blank = () => Object.fromEntries(VEHICLE.map(v => [v.k, { amount: '', payer: me }]))
  const [form, setForm] = useState(blank)
  const [date, setDate] = useState(today())
  const [msg, setMsg] = useState('')
  if (!open) return null
  const setRow = (k, p) => setForm(f => ({ ...f, [k]: { ...f[k], ...p } }))
  const filled = VEHICLE.filter(v => num(form[v.k].amount) > 0)
  const save = () => {
    if (!filled.length) return alert('Put an amount in at least one box')
    if (isLocked(date)) return alert(lockMsg(date))
    for (const v of filled) { const dup = findDuplicate({ amount: num(form[v.k].amount), desc: label(v.k), date }); if (dup && !confirm(`${label(v.k)} ${money(num(form[v.k].amount))} looks like one already saved on ${shortDate(dup.data.date)}. Save it anyway?`)) return }
    filled.forEach(v => put('money', { dir: 'out', cat: 'vehicle', vtype: v.k, desc: label(v.k), amount: num(form[v.k].amount), person: me, payer: me, date, status: 'paid' }, { job_id: null }))
    setMsg(`Saved ${filled.length} payment${filled.length > 1 ? 's' : ''}.`)
    setForm(blank())
  }
  const month = today().slice(0, 7)
  const thisMonth = rows.filter(r => (r.data.date || '').startsWith(month))
  const total = thisMonth.reduce((s, r) => s + num(r.data.amount), 0)
  return (
    <Sheet open onClose={() => { setMsg(''); onClose() }} title="Vehicle costs">
      <label className="field"><span>Date paid</span><input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      <div className="veh-list">
        {VEHICLE.map(v => (
          <div key={v.k} className="veh-row">
            <span className="veh-name">{v.l}</span>
            <span className="veh-amt"><span>£</span><input inputMode="decimal" placeholder="0.00" aria-label={`${v.l} amount`} value={form[v.k].amount} onChange={e => { setMsg(''); setRow(v.k, { amount: e.target.value }) }} /></span>
          </div>
        ))}
      </div>
      <p className="small muted" style={{ margin: '4px 0 10px' }}>Fill in what you paid, then tap Save.</p>
      <button className="btn primary wide big" onClick={save}><Icon name="check" size={18} /> Save</button>
      {msg && <p className="notice small" style={{ marginTop: 10 }}>{msg}</p>}

      {rows.length > 0 && <>
        <h3 className="sub-h">This month</h3>
        <div className="cf-sum"><div><span>Spent this month</span><b className="neg">{money(total)}</b></div></div>
        {rows.slice(0, 12).map(r => (
          <div key={r.id} className="up-row">
            <span className="small muted nowrap">{shortDate(r.data.date)}</span>
            <span className="text">{r.data.desc}</span>
            <span className="nowrap neg">−{money(r.data.amount)}</span>
            <button className="icon-btn small" aria-label={`Delete ${r.data.desc}`} onClick={() => { if (isLocked(r.data.date)) return alert(lockMsg(r.data.date)); if (confirmDelete('this payment')) remove(r.id) }}><Icon name="trash" size={16} /></button>
          </div>
        ))}
      </>}
    </Sheet>
  )
}

export const CarIcon = ({ size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 13l2.1-5.6A2 2 0 0 1 7 6h10a2 2 0 0 1 1.9 1.4L21 13v4a1 1 0 0 1-1 1h-1M5 18H4a1 1 0 0 1-1-1v-4h18M9.5 18h5" /><circle cx="7.3" cy="18" r="2" /><circle cx="16.7" cy="18" r="2" />
  </svg>
)
