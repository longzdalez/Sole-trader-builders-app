// Partnership: money your partner added, changed or deleted waits here until you confirm it, one by one.
// "Not right" puts it back how it was on both phones and sends your note to your partner to confirm.
import { useState } from 'react'
import { useHeld, heldBefore, confirmHeld, queryHeld, list } from '../store'
import { TopBar, Icon, Sheet } from '../ui'
import { back, nav } from '../router'
import { money, niceDate, num } from '../util'
import { useSettings } from './Settings'

const KIND = { money: 'Payment', genpay: 'Payment', iou: 'Money between you' }
function describe(d = {}) {
  const amount = num(d.amount)
  const dir = d.dir === 'in' ? 'in' : d.dir === 'out' ? 'out' : ''
  return {
    title: d.desc || d.what || d.note || d.cat || 'Payment',
    amount: amount ? (dir === 'in' ? '+' : dir === 'out' ? '−' : '') + money(amount) : '',
    dir,
    date: d.date ? niceDate(d.date) : '',
  }
}
const jobName = id => id ? (list('job').find(j => j.id === id)?.data.name || '') : ''

export function usePartnerName() {
  const s = useSettings()
  return (s.owners || []).find(o => o && o !== s.me) || 'Your partner'
}

// Small card for the home page and Money centre: only shows when there's something to check
export function CheckChangesCard() {
  const items = useHeld()
  const partner = usePartnerName()
  if (!items.length) return null
  return <button className="card chk-card" onClick={() => nav('/check')}>
    <span className="chk-bell">🔔<i>{items.length}</i></span>
    <span><b>{items.length} change{items.length === 1 ? '' : 's'} from {partner} to check</b><br /><span className="small muted">Money waits here until you confirm it</span></span>
    <Icon name="right" size={20} />
  </button>
}

function Item({ row, partner, onQuery }) {
  const d = row.data || {}, now = describe(d), before = heldBefore(row.id)
  const was = before && !before.deleted ? describe(before.data) : null
  const q = d._query
  const what = q ? (row.deleted ? 'Removed after a query' : 'Put back after a query') : row.deleted ? 'Deleted' : before && !before.deleted ? 'Changed' : 'New'
  const tag = q ? 'q' : row.deleted ? 'del' : before && !before.deleted ? 'chg' : 'new'
  const shown = row.deleted ? (was || now) : now
  return <section className="card chk-item">
    <div className="chk-top"><span className={'chk-tag ' + tag}>{what}</span><span className="small muted">{KIND[row.kind] || 'Payment'} · by {partner}{d._byAt ? ' · ' + new Date(d._byAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</span></div>
    {q && <p className="chk-note">💬 {partner} says: “{q.note || 'This wasn\'t right'}”</p>}
    <div className="chk-row"><span><b className={row.deleted ? 'strike' : ''}>{shown.title}</b><br /><span className="small muted">{[shown.date, jobName(row.job_id)].filter(Boolean).join(' · ')}</span></span><b className={'chk-amt ' + shown.dir + (row.deleted ? ' strike' : '')}>{shown.amount}</b></div>
    {was && !row.deleted && (was.title !== now.title || was.amount !== now.amount || was.date !== now.date) && <p className="small muted chk-was">Was: {was.title} {was.amount} {was.date && '· ' + was.date}</p>}
    <div className="two" style={{ marginTop: 10 }}>
      <button className="btn ghost" onClick={() => onQuery(row)}>✗ Not right</button>
      <button className="btn primary" onClick={() => confirmHeld(row.id)}><Icon name="check" size={18} /> Confirm</button>
    </div>
  </section>
}

export default function CheckChanges() {
  const items = useHeld()
  const partner = usePartnerName()
  const [query, setQuery] = useState(null)
  const [note, setNote] = useState('')
  return <div className="page">
    <TopBar title="Check changes" sub={`Money ${partner} added or changed`} onBack={() => back('/')} />
    <main className="content">
      {!items.length ? <section className="card"><p style={{ margin: 0 }}>✅ All checked. Nothing from {partner} is waiting.</p></section> : <>
        <p className="small muted" style={{ marginTop: 0 }}>These don't show in your money, totals or who-owes-who until you confirm them. Check each one.</p>
        {items.map(r => <Item key={r.id} row={r} partner={partner} onQuery={r => { setQuery(r); setNote('') }} />)}
      </>}
    </main>
    {query && <Sheet open onClose={() => setQuery(null)} title="Not right?">
      <p className="small" style={{ marginTop: 0 }}>This puts it back how it was, on your phone and {partner}'s, and sends {partner} your note to confirm.</p>
      <label className="field"><span>What's wrong? (sent to {partner})</span><textarea rows={3} autoFocus value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. That was £85 not £58, or That was my fuel not yours" /></label>
      <button className="btn primary wide" onClick={() => { queryHeld(query.id, note); setQuery(null) }}>Put it back and tell {partner}</button>
    </Sheet>}
  </div>
}
