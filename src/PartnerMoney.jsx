// Partnership parts of the Money centre (only shown when Settings → Partnership is on).
// Brought across from BP Builders: who owes who, how it's worked out for each partner, settling up,
// and "Owed between you" notes. The maths is in ledger.js (tally, settle).
import { useState } from 'react'
import { put, update, remove, list } from './store'
import { Icon, Sheet, confirmDelete } from './ui'
import { money, num, today, shortDate } from './util'
import { settle, isLocked, lockMsg } from './ledger'

const sm = v => (v < -0.004 ? '−' : '') + money(Math.abs(v))

// rel = what the other one owes them (+) or they owe the other one (−) to square up
function PersonCard({ p, rel }) {
  const minus = v => <b className={v ? 'neg' : ''}>{v ? '−' : ''}{money(v)}</b>
  return (
    <section className="card mc-person">
      <div className="card-head"><h2>{p.name}</h2></div>
      <div className="kv"><span>Paid for out of own pocket</span><b>{money(p.putIn)}</b></div>
      <div className="kv"><span>Their share of the profit</span><b>{sm(p.share)}</b></div>
      <div className="kv"><span>Money in that went to them</span>{minus(p.received)}</div>
      <div className="kv"><span>Paid to themselves</span>{minus(p.drew)}</div>
      {(p.sent > 0 || p.got > 0) && <div className="kv"><span>Squared up between you</span><b>{p.sent - p.got >= 0 ? '+' : '−'}{money(Math.abs(p.sent - p.got))}</b></div>}
      <div className={'kv grand ' + (rel >= 0 ? 'pos' : 'neg')}><span>{rel >= 0 ? 'Owed to them' : 'Owes the other'}</span><b>{money(Math.abs(rel))}</b></div>
    </section>
  )
}

// The headline: who owes who, with Add money and Settle up
export function PartnerHero({ t, partnership, setQm }) {
  const { lines, pay } = settle(t.people, money)
  const [a, b] = partnership.partners
  const total = t.people.reduce((s, q) => s + q.balance, 0)
  return (
    <section className="card mc-owed mc-hero">
      <p className="mc-big">{lines[0] || 'Add some payments and who owes who shows here.'}</p>
      <div className="mc-mini">
        <div><span>In</span><b className="pos">{money(t.moneyIn)}</b></div>
        <div><span>Out</span><b className="neg">{money(t.moneyOut)}</b></div>
        <div><span>Profit</span><b>{sm(t.profit)}</b></div>
      </div>
      {t.unmarked > 0 && <p className="small" style={{ margin: '8px 0 0' }}><span className="pill orange">{t.unmarked} payment{t.unmarked === 1 ? '' : 's'} not marked {a} or {b}</span> Open them in the list below and tap who paid.</p>}
      <div className="mc-hero-btns">
        <button className="btn primary" onClick={() => setQm({})}><Icon name="plus" size={20} /> Add money</button>
        <button className="btn white" onClick={() => setQm(pay ? { data: { dir: 'between', payer: pay.from, person: pay.to, amount: pay.amount.toFixed(2), desc: 'Squaring up' } } : { data: { dir: 'between' } })}><Icon name="check" size={20} /> Settle up</button>
      </div>
      <details className="mc-how">
        <summary>How it's worked out</summary>
        <div className="mc-people">{t.people.map(p => <PersonCard key={p.name} p={p} rel={(p.balance - (total - p.balance)) / 2} />)}</div>
        <p className="small muted" style={{ margin: 0 }}>Profit (money in minus money out) is split {a} {partnership.split[a]}% and {b} {partnership.split[b]}%, apart from jobs with their own split. What each of you paid out is added back, and money that went to you is taken off. The difference between you, halved, is what one owes the other.</p>
      </details>
    </section>
  )
}

// ---------- Owed between you ----------
// Quick notes of who owes who ("Brian owes Pete £40 for the skip"). They only count in the figures once ticked:
// ticking one counts it as if the one owed had paid the other that much.
function IouSheet({ start, owners, onClose }) {
  const [a, b] = owners
  const [d, setD] = useState({ from: b, to: a, amount: '', desc: '', date: today(), ticked: false, ...(start.data || {}) })
  const set = p => setD(x => ({ ...x, ...p }))
  const save = () => {
    const amount = num(d.amount)
    if (!amount) return alert('Please put in an amount')
    if (!d.desc.trim()) return alert('Please say what it is for')
    if (d.ticked && isLocked(d.date)) return alert(lockMsg(d.date))
    put('iou', { ...d, amount, desc: d.desc.trim() }, start.id ? { id: start.id } : {})
    onClose()
  }
  return (
    <Sheet open onClose={onClose} title={start.id ? 'Change what\'s owed' : 'Who owes who'}>
      <div className="seg">
        {[[b, a], [a, b]].map(([f, t]) => <button key={f} className={d.from === f ? 'on' : ''} onClick={() => set({ from: f, to: t })}>{f} owes {t}</button>)}
      </div>
      <label className="qm-amount"><span>£</span><input inputMode="decimal" value={d.amount} placeholder="0.00" autoFocus={!start.id} aria-label="Amount in pounds" style={{ width: `${Math.max(4, String(d.amount).length) + 0.5}ch` }} onChange={e => set({ amount: e.target.value.replace(/[^\d.,]/g, '') })} /></label>
      <label className="field"><span>What's it for?</span><input value={d.desc} onChange={e => set({ desc: e.target.value })} placeholder="e.g. Half the skip hire" /></label>
      <label className="field"><span>Date</span><input type="date" value={d.date} onChange={e => e.target.value && set({ date: e.target.value })} /></label>
      <div className="sheet-actions">
        {start.id && <button className="btn danger" onClick={() => { if (confirmDelete('this note')) { remove(start.id); onClose() } }}><Icon name="trash" size={18} /></button>}
        <button className="btn primary" onClick={save}>Save</button>
      </div>
    </Sheet>
  )
}

export function OwedBetween({ owners }) {
  const [a, b] = owners
  const [edit, setEdit] = useState(null)
  const [showTicked, setShowTicked] = useState(false)
  const notes = list('iou', r => num(r.data.amount) > 0).sort((x, y) => (y.data.date || '').localeCompare(x.data.date || ''))
  const open = notes.filter(r => !r.data.ticked), ticked = notes.filter(r => r.data.ticked)
  const sum = (rows, from) => rows.filter(r => r.data.from === from).reduce((s, r) => s + num(r.data.amount), 0)
  const bOwes = sum(open, b), aOwes = sum(open, a), net = bOwes - aOwes
  const tick = r => {
    if (isLocked(r.data.date)) return alert(lockMsg(r.data.date))
    update(r.id, { ticked: !r.data.ticked, tickedOn: r.data.ticked ? '' : today() })
  }
  if (!a || !b) return null
  const row = r => (
    <div key={r.id} className={'iou-row' + (r.data.ticked ? ' done' : '')}>
      <button className={'tick' + (r.data.ticked ? ' on' : '')} onClick={() => tick(r)} aria-label={r.data.ticked ? 'Untick' : 'Tick to count it in the Money centre'}>{r.data.ticked && <Icon name="check" size={16} stroke={3} />}</button>
      <button className="iou-text" onClick={() => setEdit({ id: r.id, data: r.data })}>
        <b>{r.data.desc}</b><span>{r.data.from} owes {r.data.to} · {shortDate(r.data.date)}{r.data.ticked ? ' · counted' : ''}</span>
      </button>
      <span className="iou-amt">{money(num(r.data.amount))}</span>
    </div>
  )
  return (
    <section className="card iou-card">
      <div className="card-head"><h2>Owed between you</h2><button className="btn primary small" onClick={() => setEdit({})}><Icon name="plus" size={16} /> Add</button></div>
      <div className="iou-tots">
        <div><span>{b} owes {a}</span><b>{money(bOwes)}</b></div>
        <div><span>{a} owes {b}</span><b>{money(aOwes)}</b></div>
      </div>
      {open.length > 0 && <p className="iou-net">{Math.abs(net) < 0.005 ? 'These cancel each other out.' : `Overall ${net > 0 ? b : a} owes ${net > 0 ? a : b} ${money(Math.abs(net))}`}</p>}
      {open.map(row)}
      {open.length === 0 && <p className="small muted" style={{ margin: '4px 0 0' }}>Nothing waiting. Tap Add to note something one of you owes the other.</p>}
      {ticked.length > 0 && <button className="link-btn" style={{ marginTop: 8 }} onClick={() => setShowTicked(s => !s)}>{showTicked ? 'Hide ticked' : `Show ticked (${ticked.length})`}</button>}
      {showTicked && ticked.map(row)}
      <p className="small muted" style={{ marginBottom: 0 }}>These don't count in who owes who until you tick them. Tap one to change it.</p>
      {edit && <IouSheet start={edit} owners={owners} onClose={() => setEdit(null)} />}
    </section>
  )
}
