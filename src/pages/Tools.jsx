// Trade tools: the quick-add materials picker, the price book, "Price a job" and the calculators.
// Everything here comes from the trade pack (src/trades.js), so each trade app gets its own catalogue,
// merchants and calculators.
//
// Records:
//   price    { name, size, unit, price (per unit), supplier, link, fav, date }   your price book
//   estimate { title, client, lines: [{ id, name, size, unit, qty, price }], days, dayRate, markup, vatRate, jobId }
import { useState } from 'react'
import { put, update, remove, useList, list, useRecord } from '../store'
import { Icon, Sheet, TopBar, Empty, confirmDelete } from '../ui'
import { nav, back } from '../router'
import { money, num, today, shortDate } from '../util'
import { AMOUNTS, amountText, calcsFor, searchUrl, perUnit, activeTrade, P } from '../trades'
import { useTrade } from '../useTrade'
import { newInvoice } from './Invoices'
import { askAI, aiPossible } from '../ai'

const uid = () => Math.random().toString(36).slice(2, 9)
const label = (it) => [it.name, it.size].filter(Boolean).join(' ')
// Latest price you've saved for an item (same name and size), or null
export function priceFor(name, size) {
  const rows = list('price', r => r.data.name === name && (r.data.size || '') === (size || ''))
  rows.sort((a, b) => (b.data.date || '').localeCompare(a.data.date || ''))
  return rows[0] || null
}
function savePrice({ name, size, unit, price, supplier, link }) {
  if (!(num(price) > 0)) return
  const old = priceFor(name, size)
  const data = { name, size: size || '', unit, price: num(price), supplier: supplier || old?.data.supplier || '', link: link || old?.data.link || '', fav: old ? old.data.fav : true, date: today() }
  old ? update(old.id, data) : put('price', data)
}

// Big round +/- buttons with the amount in the middle
function Stepper({ value, onChange, step = 1 }) {
  const v = num(value)
  return <div className="stepper">
    <button type="button" aria-label="Less" onClick={() => onChange(Math.max(0, +(v - step).toFixed(2)))}><Icon name="minus" size={26} stroke={3} /></button>
    <input inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} aria-label="Amount" />
    <button type="button" aria-label="More" onClick={() => onChange(+(v + step).toFixed(2))}><Icon name="plus" size={26} stroke={3} /></button>
  </div>
}

function MerchantButtons({ q }) {
  return <div className="merchants">
    {activeTrade().merchants.map(m => <a key={m[0]} className="merchant" href={searchUrl(m, q)} target="_blank" rel="noopener noreferrer"><Icon name="search" size={15} /> {m[0]}</a>)}
  </div>
}

// ---------------- Quick add: category -> item -> size -> amount ----------------
export function PickerSheet({ open, onClose, onAdd, title = 'Add materials', addLabel = 'Add' }) {
  const [cat, setCat] = useState(null)
  const [item, setItem] = useState(null)       // [name, unit, sizes, amounts]
  const [size, setSize] = useState(null)
  const [qty, setQty] = useState(1)
  const [price, setPrice] = useState('')
  const [supplier, setSupplier] = useState('')
  const [search, setSearch] = useState('')
  const [custom, setCustom] = useState(null)   // { name, unit }
  const [added, setAdded] = useState([])
  const favs = useList('price', r => r.data.fav).sort((a, b) => (b.data.date || '').localeCompare(a.data.date || ''))
  const { trade, mine } = useTrade()
  const [tid, setTid] = useState(null)
  if (!open) return null
  // Which trade's catalogue: the one you're in, or another of your trades picked with the tabs
  const T = mine.find(t => t.id === tid) || trade
  const reset = () => { setCat(null); setItem(null); setSize(null); setQty(1); setPrice(''); setSupplier(''); setSearch(''); setCustom(null) }
  const close = () => { reset(); setAdded([]); onClose() }
  const pickItem = it => { setItem(it); setSize(null); if (it[2].length === 1) chooseSize(it, it[2][0]) }
  const chooseSize = (it, s) => {
    setSize(s)
    const amts = it[3] || AMOUNTS[it[1]] || [1]
    setQty(amts[Math.min(1, amts.length - 1)] || 1)
    const p = priceFor(it[0], s); setPrice(p ? String(p.data.price) : ''); setSupplier(p?.data.supplier || '')
  }
  const pickFav = f => { setItem([f.data.name, f.data.unit, [f.data.size || ''], null]); setSize(f.data.size || ''); setQty((AMOUNTS[f.data.unit] || [1])[1] || 1); setPrice(String(f.data.price)); setSupplier(f.data.supplier || '') }
  const add = () => {
    const name = item ? item[0] : custom?.name?.trim(), unit = item ? item[1] : custom?.unit || 'each'
    if (!name) return
    const q = num(qty); if (!(q > 0)) return alert('How many?')
    const line = { name, size: size || '', unit, qty: q, price: num(price), supplier }
    if (num(price) > 0) savePrice(line)
    onAdd(line)
    setAdded(a => [`${label(line)}: ${amountText(q, unit)}`, ...a].slice(0, 4))
    // Back to the same category, ready for the next thing
    setItem(null); setSize(null); setQty(1); setPrice(''); setSupplier(''); setCustom(null)
  }
  const all = mine.flatMap(t => t.catalogue).flatMap(c => c.i.map(it => ({ it, c: c.c })))
  const found = search.trim().length > 1 ? all.filter(x => x.it[0].toLowerCase().includes(search.trim().toLowerCase()) || x.it[2].some(s => s.toLowerCase().includes(search.trim().toLowerCase()))) : []
  const unit = item ? item[1] : custom?.unit
  const amts = item ? (item[3] || AMOUNTS[item[1]] || [1]) : AMOUNTS[custom?.unit || 'each']
  const step = unit === 'tonne' ? 0.5 : 1
  const ready = (item && size !== null) || (custom && custom.name)
  const crumbs = [cat?.c, item?.[0], size].filter(Boolean)

  return (
    <Sheet open onClose={close} title={title} full>
      {added.length > 0 && <div className="pk-added"><Icon name="check" size={16} stroke={3} /> Added {added[0]}{added.length > 1 ? ` and ${added.length - 1} more` : ''}</div>}
      {crumbs.length > 0 && !ready && <button className="pk-back" onClick={() => item ? (setItem(null), setSize(null)) : setCat(null)}><Icon name="left" size={18} /> {crumbs.join(' · ')}</button>}

      {/* Step 1: favourites, search and categories */}
      {!cat && !item && !custom && <>
        <input className="pk-search" placeholder="Search, e.g. cable, socket, 2.5" value={search} onChange={e => setSearch(e.target.value)} />
        {found.length > 0 && <div className="pk-list">{found.slice(0, 12).map(({ it, c }) => <button key={c + it[0]} className="pk-row" onClick={() => { setCat(mine.flatMap(t => t.catalogue).find(x => x.c === c)); pickItem(it) }}><b>{it[0]}</b><span>{c}</span></button>)}</div>}
        {!search && favs.length > 0 && <>
          <h3 className="pk-h"><Icon name="star" size={16} /> Your favourites</h3>
          <div className="pk-favs">{favs.slice(0, 8).map(f => <button key={f.id} className="pk-fav" onClick={() => pickFav(f)}><b>{label(f.data)}</b><span>{money(f.data.price)} {perUnit(f.data.unit)}</span></button>)}</div>
        </>}
        {!search && <>
          {mine.length > 1 && <div className="pk-trades">{mine.map(t => <button key={t.id} className={'chip' + (T.id === t.id ? ' on' : '')} onClick={() => setTid(t.id)}><i style={{ background: t.theme.main }} />{t.label}</button>)}</div>}
          <h3 className="pk-h">Pick a type</h3>
          <div className="pk-grid">{T.catalogue.map(c => <button key={c.c} className="pk-tile" onClick={() => setCat(c)}><b>{c.c}</b><span>{c.i.length} items</span></button>)}
            <button className="pk-tile other" onClick={() => setCustom({ name: '', unit: 'each' })}><b>Something else</b><span>Type it in</span></button></div>
        </>}
      </>}

      {/* Step 2: items in the category */}
      {cat && !item && <div className="pk-list">{cat.i.map(it => <button key={it[0]} className="pk-row" onClick={() => pickItem(it)}><b>{it[0]}</b><span>{it[2].length > 1 ? `${it[2].length} sizes` : it[2][0]}</span><Icon name="right" size={18} /></button>)}</div>}

      {/* Step 3: size */}
      {item && size === null && <>
        <h3 className="pk-h">Which one?</h3>
        <div className="pk-sizes">{item[2].map(s => <button key={s} className="pk-size" onClick={() => chooseSize(item, s)}>{s}{priceFor(item[0], s) && <small>{money(priceFor(item[0], s).data.price)}</small>}</button>)}</div>
      </>}

      {/* Something else: type it */}
      {custom && <>
        <label className="field"><span>What is it?</span><input autoFocus value={custom.name} onChange={e => setCustom({ ...custom, name: e.target.value })} placeholder="e.g. Outdoor tap kit" /></label>
        <div className="pk-units">{['each', 'm', 'length', 'sheet', 'bag', 'box', 'roll', 'tin', 'm²', 'tonne'].map(u => <button key={u} className={'chip' + (custom.unit === u ? ' on' : '')} onClick={() => setCustom({ ...custom, unit: u })}>{u === 'each' ? 'Each' : u}</button>)}</div>
      </>}

      {/* Step 4: how many and the price */}
      {ready && <div className="pk-amount">
        {item && <div className="pk-chosen"><b>{item[0]}</b>{size && <span>{size}</span>}<button className="link-btn" onClick={() => item[2].length > 1 ? setSize(null) : setItem(null)}>Change</button></div>}
        <h3 className="pk-h">How many{unit && UNIT_HINT[unit] ? ` (${UNIT_HINT[unit]})` : ''}?</h3>
        <Stepper value={qty} step={step} onChange={setQty} />
        <div className="pk-presets">{amts.map(a => <button key={a} className={'chip' + (num(qty) === a ? ' on' : '')} onClick={() => setQty(a)}>{amountText(a, unit)}</button>)}</div>
        <div className="two">
          <label className="field"><span>Price {perUnit(unit)} (£)</span><input inputMode="decimal" value={price} placeholder="Optional" onChange={e => setPrice(e.target.value)} /></label>
          <label className="field"><span>Supplier</span><input value={supplier} placeholder="Optional" onChange={e => setSupplier(e.target.value)} /></label>
        </div>
        <p className="small muted" style={{ margin: '0 0 6px' }}>Look up today's price:</p>
        <MerchantButtons q={item ? label({ name: item[0], size }) : custom.name} />
        {num(price) > 0 && num(qty) > 0 && <p className="pk-total">{amountText(num(qty), unit)} × {money(num(price))} = <b>{money(num(qty) * num(price))}</b></p>}
        <button className="btn primary big wide" onClick={add}><Icon name="plus" size={20} /> {addLabel} {amountText(num(qty) || 0, unit)}</button>
        {num(price) > 0 && <p className="small muted" style={{ textAlign: 'center', marginTop: 6 }}>The price is saved to your price book for next time.</p>}
      </div>}

      {added.length > 0 && !ready && <button className="btn ghost wide" style={{ marginTop: 14 }} onClick={close}>Done</button>}
    </Sheet>
  )
}
const UNIT_HINT = { m: 'metres', length: 'lengths', sheet: 'sheets', bag: 'bags', box: 'boxes', roll: 'rolls', tin: 'tins', 'm²': 'square metres', tonne: 'tonnes', pack: 'packs', pallet: 'pallets', tube: 'tubes' }

// ---------------- Price book ----------------
function PriceSheet({ rec, onClose }) {
  const [d, setD] = useState(rec ? { ...rec.data, price: String(rec.data.price ?? '') } : { name: '', size: '', unit: 'each', price: '', supplier: '', link: '', fav: true })
  const set = p => setD(x => ({ ...x, ...p }))
  const save = () => {
    if (!d.name.trim()) return alert('What is it?')
    const data = { ...d, name: d.name.trim(), price: num(d.price), date: today() }
    rec ? update(rec.id, data) : put('price', data)
    onClose()
  }
  return <Sheet open onClose={onClose} title={rec ? 'Change price' : 'Add a price'}>
    <label className="field"><span>Item</span><input value={d.name} onChange={e => set({ name: e.target.value })} placeholder="e.g. Twin & earth cable" /></label>
    <div className="two">
      <label className="field"><span>Size</span><input value={d.size} onChange={e => set({ size: e.target.value })} placeholder="e.g. 2.5mm²" /></label>
      <label className="field"><span>Price (£)</span><input inputMode="decimal" value={d.price} onChange={e => set({ price: e.target.value })} /></label>
    </div>
    <div className="pk-units">{['each', 'm', 'length', 'sheet', 'bag', 'box', 'roll', 'tin', 'm²', 'tonne', 'pack'].map(u => <button key={u} className={'chip' + (d.unit === u ? ' on' : '')} onClick={() => set({ unit: u })}>{u === 'each' ? 'Each' : perUnit(u)}</button>)}</div>
    <label className="field"><span>Supplier</span><input value={d.supplier} onChange={e => set({ supplier: e.target.value })} placeholder="e.g. Screwfix" /></label>
    <label className="field"><span>Link to the product (optional)</span><input inputMode="url" value={d.link} onChange={e => set({ link: e.target.value })} placeholder="Paste the web page" /></label>
    {d.name && <><p className="small muted" style={{ margin: '0 0 6px' }}>Look up the price:</p><MerchantButtons q={label(d)} /></>}
    <button className={'chip' + (d.fav ? ' on' : '')} style={{ margin: '4px 0 12px' }} onClick={() => set({ fav: !d.fav })}><Icon name="star" size={15} /> {d.fav ? 'Favourite' : 'Make it a favourite'}</button>
    <div className="two">
      <button className="btn primary" onClick={save}>Save</button>
      {rec ? <button className="btn ghost danger" onClick={() => { if (confirmDelete(label(rec.data))) { remove(rec.id); onClose() } }}><Icon name="trash" size={18} /> Delete</button> : <button className="btn ghost" onClick={onClose}>Cancel</button>}
    </div>
  </Sheet>
}

export function PriceBook() {
  const [q, setQ] = useState('')
  const [edit, setEdit] = useState(null)
  const rows = useList('price').filter(r => !q || label(r.data).toLowerCase().includes(q.toLowerCase())).sort((a, b) => (b.data.fav - a.data.fav) || label(a.data).localeCompare(label(b.data)))
  return <div className="page">
    <TopBar title="Price book" sub="Your prices, saved for next time" onBack={() => back('/')} />
    <main className="content">
      <div className="action-row"><button className="btn primary" onClick={() => setEdit('new')}><Icon name="plus" size={18} /> Add a price</button></div>
      <input className="pk-search" placeholder="Search your prices" value={q} onChange={e => setQ(e.target.value)} />
      {rows.length === 0 && <Empty icon="tag" title="No prices yet" text="Prices you put in when adding materials are saved here automatically. Star the ones you use most." />}
      <div className="card pb-list">{rows.map(r => <div key={r.id} className="pb-row">
        <button className={'pb-star' + (r.data.fav ? ' on' : '')} aria-label={r.data.fav ? 'Remove from favourites' : 'Add to favourites'} onClick={() => update(r.id, { fav: !r.data.fav })}><Icon name="star" size={20} /></button>
        <button className="pb-main" onClick={() => setEdit(r)}><b>{label(r.data)}</b><span>{[r.data.supplier, r.data.date && `checked ${shortDate(r.data.date)}`].filter(Boolean).join(' · ')}</span></button>
        <span className="pb-price">{money(r.data.price)}<small>{perUnit(r.data.unit)}</small></span>
        {r.data.link && <a className="icon-btn" href={/^https?:/.test(r.data.link) ? r.data.link : 'https://' + r.data.link} target="_blank" rel="noopener noreferrer" aria-label="Open the product page"><Icon name="right" size={18} /></a>}
      </div>)}</div>
      <p className="hint">Prices go up and down: tap one and use the shop buttons to check it.</p>
    </main>
    {edit && <PriceSheet rec={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
  </div>
}

// ---------------- Price a job ----------------
export function estimateTotals(d) {
  const mat = (d.lines || []).reduce((s, l) => s + num(l.qty) * num(l.price), 0)
  const matSell = mat * (1 + num(d.markup) / 100)
  const lab = num(d.days) * num(d.dayRate)
  const sub = matSell + lab, vat = sub * num(d.vatRate) / 100
  return { mat, matSell, lab, sub, vat, total: sub + vat }
}
export function newEstimate(extra = {}) {
  const last = list('estimate').sort((a, b) => (b.data.created || '').localeCompare(a.data.created || ''))[0]
  return put('estimate', { title: '', client: '', lines: [], days: '', dayRate: last?.data.dayRate || '', markup: last?.data.markup ?? 15, vatRate: last?.data.vatRate || 0, ...extra })
}

export function Estimates() {
  const rows = useList('estimate').sort((a, b) => (b.data.created || '').localeCompare(a.data.created || ''))
  return <div className="page">
    <TopBar title="Price a job" sub="Work out a price, then turn it into a quote" onBack={() => back('/')} />
    <main className="content">
      <button className="btn primary big wide" onClick={() => nav(`/price/${newEstimate().id}`)}><Icon name="plus" size={20} /> Price a new job</button>
      {rows.length === 0 && <Empty icon="calc" title="Nothing priced yet" text="Pick your materials, add your days, and the app works out the price and makes the quote." />}
      <div className="card pb-list" style={{ marginTop: 12 }}>{rows.map(r => { const t = estimateTotals(r.data); return <button key={r.id} className="pb-row pb-main" onClick={() => nav(`/price/${r.id}`)}>
        <span className="pb-main"><b>{r.data.title || 'Untitled job'}</b><span>{[r.data.client, `${(r.data.lines || []).length} items`, r.data.quoteId && 'quote made'].filter(Boolean).join(' · ')}</span></span>
        <span className="pb-price">{money(t.total)}</span>
      </button> })}</div>
    </main>
  </div>
}

function JobPickSheet({ title, onPick, onClose, defaultName, defaultClient }) {
  const jobs = useList('job', r => r.data.status !== 'finished').sort((a, b) => (b.data.created || '').localeCompare(a.data.created || ''))
  return <Sheet open onClose={onClose} title={title}>
    <button className="btn primary wide" onClick={() => onPick(put('job', { name: defaultName || 'New job', client: defaultClient || '', status: 'quoted', start: today() }))}><Icon name="plus" size={18} /> A new job{defaultName ? `: ${defaultName}` : ''}</button>
    {jobs.length > 0 && <p className="small muted">Or add it to a job you've got:</p>}
    <div className="pk-list">{jobs.map(j => <button key={j.id} className="pk-row" onClick={() => onPick(j)}><b>{j.data.name}</b><span>{j.data.client}</span><Icon name="right" size={18} /></button>)}</div>
  </Sheet>
}

// ---------------- Talk a quote (AI) ----------------
// Describe the job in your own words (or with the keyboard's microphone). AI suggests materials, using your
// own price book where it can, and the days. Nothing is added until you tap "Add these".
function TalkQuote({ d, onAdd }) {
  const [text, setText] = useState(d.talk || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [res, setRes] = useState(null)
  const [skip, setSkip] = useState({})
  if (!aiPossible()) return null
  const go = async () => {
    setBusy(true); setErr(''); setRes(null); setSkip({})
    try {
      const prices = list('price').sort((a, b) => (b.data.fav ? 1 : 0) - (a.data.fav ? 1 : 0) || (b.data.date || '').localeCompare(a.data.date || '')).slice(0, 150).map(r => ({ name: r.data.name, size: r.data.size, unit: r.data.unit, price: r.data.price }))
      setRes(await askAI('quote', { text, trade: activeTrade().label, dayRate: d.dayRate, prices }))
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const add = () => {
    const lines = res.lines.filter((_, i) => !skip[i])
    onAdd(lines, res)
    setRes(null); setText('')
  }
  return <section className="card ai-card">
    <div className="card-head"><h2><span className="ai-spark">✦</span> Talk a quote</h2></div>
    <p className="small muted" style={{ marginTop: 0 }}>Describe the job like you'd tell a mate: sizes, what's involved, anything awkward. Tap the microphone on your keyboard to talk instead of typing.</p>
    <textarea className="ai-text" rows={4} autoFocus={location.hash.includes('talk=1')} value={text} onChange={e => setText(e.target.value)} placeholder="e.g. Garden wall 8m long, 1.2m high, double skin facing brick, footings 600 wide, take out the old fence first" />
    <button className="btn orange wide" disabled={busy || text.trim().length < 10} onClick={go}>{busy ? 'Working it out…' : <><span className="ai-spark">✦</span> Work it out</>}</button>
    {err && <p className="error">{err}</p>}
    {res && <div className="ai-res">
      {res.title && <p className="small"><b>{res.title}</b></p>}
      <div className="ai-lines">{res.lines.map((l, i) => <label key={i} className={'ai-line' + (skip[i] ? ' off' : '')}>
        <input type="checkbox" checked={!skip[i]} onChange={() => setSkip(s => ({ ...s, [i]: !s[i] }))} />
        <span className="ai-name"><b>{label(l)}</b><span>{amountText(l.qty, l.unit)} · {l.price ? `${money(l.price)} ${perUnit(l.unit)}` : 'no price'}{l.guess ? ' · AI\'s guess, check it' : ' · your price'}</span></span>
        <b>{money(l.qty * l.price)}</b>
      </label>)}</div>
      {res.labourTotal > 0 ? <p className="small"><b>Labour:</b> {money(res.labourTotal)}{res.days ? ` (about ${res.days} day${res.days === 1 ? '' : 's'})` : ''}</p>
        : res.days > 0 && <p className="small"><b>Labour:</b> about {res.days} day{res.days === 1 ? '' : 's'}{num(d.dayRate) ? ` at your ${money(num(d.dayRate))} day rate` : ''}</p>}
      {res.client && <p className="small"><b>Customer:</b> {res.client}</p>}
      {res.notes?.length > 0 && <ul className="ai-notes">{res.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
      <p className="small muted">AI can get things wrong. Check the amounts and prices before you send a quote.</p>
      <div className="two"><button className="btn primary" onClick={add}><Icon name="plus" size={18} /> Add these</button><button className="btn ghost" onClick={() => setRes(null)}>Start again</button></div>
    </div>}
  </section>
}

export function Estimate({ eid }) {
  const rec = useRecord(eid)
  const [picking, setPicking] = useState(false)
  const [toJob, setToJob] = useState(null) // 'quote' | 'materials'
  if (!rec) return <div className="page"><TopBar title="Price a job" onBack={() => nav('/price')} /><main className="content"><Empty title="Not found" /></main></div>
  const d = rec.data, t = estimateTotals(d)
  const set = p => update(eid, p)
  const setLine = (id, p) => set({ lines: d.lines.map(l => l.id === id ? { ...l, ...p } : l) })
  const addLine = l => set({ lines: [...(list('estimate').find(r => r.id === eid)?.data.lines || []), { id: uid(), ...l }] })
  const mk = num(d.markup) / 100
  const makeQuote = job => {
    const inv = newInvoice(job, 'quote')
    const lines = [
      ...d.lines.map(l => ({ item: l.unit === 'each' ? `${label(l)} × ${num(l.qty)}` : `${label(l)} (${amountText(num(l.qty), l.unit)})`, location: '', materials: +(num(l.qty) * num(l.price) * (1 + mk)).toFixed(2), labour: '' })),
      ...(t.lab > 0 ? [{ item: `Labour: ${num(d.days)} day${num(d.days) === 1 ? '' : 's'}`, location: '', materials: '', labour: +t.lab.toFixed(2) }] : []),
    ]
    update(inv.id, { lines: lines.length ? lines : inv.data.lines, vatRate: num(d.vatRate), clientName: inv.data.clientName || d.client || '' })
    set({ quoteId: inv.id, jobId: job.id })
    nav(`/job/${job.id}/invoice/${inv.id}`)
  }
  const toMaterials = job => {
    const folder = put('folder', { name: d.title ? `Materials: ${d.title}` : 'Materials from price', order: list('folder', f => f.job_id === job.id).length }, { job_id: job.id })
    d.lines.forEach((l, i) => put('material', { folder_id: folder.id, text: label(l), qty: l.unit === 'each' ? String(num(l.qty)) : amountText(num(l.qty), l.unit), supplier: l.supplier || '', price: num(l.qty) * num(l.price) || '', date: '', urgency: '', done: false, order: i }, { job_id: job.id }))
    set({ jobId: job.id })
    nav(`/job/${job.id}/folder/${folder.id}`)
  }
  return <div className="page">
    <TopBar title={d.title || 'Price a job'} sub="Materials, labour and your price" onBack={() => nav('/price')} />
    <main className="content">
      <section className="card">
        <div className="two">
          <label className="field"><span>Job</span><input key={'t' + d.title} defaultValue={d.title} placeholder="e.g. Kitchen rewire" onBlur={e => set({ title: e.target.value })} /></label>
          <label className="field"><span>Client</span><input key={'c' + d.client} defaultValue={d.client} placeholder="Optional" onBlur={e => set({ client: e.target.value })} /></label>
        </div>
      </section>

      <TalkQuote d={d} onAdd={(lines, r) => {
        const cur = list('estimate').find(x => x.id === eid)?.data || d
        // A labour price they said out loud wins: it's spread over the days (or 1 day) so days × day rate = that price
        const labour = r.labourTotal > 0 ? { days: r.days || 1, dayRate: Math.round(r.labourTotal / (r.days || 1) * 100) / 100 } : (r.days && !num(cur.days) ? { days: r.days } : {})
        set({ lines: [...(cur.lines || []), ...lines.map(l => ({ id: uid(), name: l.name, size: l.size, unit: l.unit, qty: l.qty, price: l.price }))], ...labour, ...(r.title && !cur.title ? { title: r.title } : {}), ...(r.client && !cur.client ? { client: r.client } : {}) })
      }} />

      <section className="card">
        <div className="card-head"><h2>Materials</h2><span className="pill">{money(t.mat)}</span></div>
        {d.lines.length === 0 && <p className="muted small">Nothing yet. Tap Add materials, or use a calculator.</p>}
        <div className="est-lines">{d.lines.map(l => <div key={l.id} className="est-line">
          <div className="est-name"><b>{label(l)}</b><span>{num(l.price) > 0 ? `${money(num(l.price))} ${perUnit(l.unit)}` : 'No price yet'}</span></div>
          <div className="est-qty">
            <button aria-label="Less" onClick={() => setLine(l.id, { qty: Math.max(0, num(l.qty) - (l.unit === 'tonne' ? 0.5 : 1)) })}><Icon name="minus" size={18} stroke={3} /></button>
            <span>{amountText(num(l.qty), l.unit)}</span>
            <button aria-label="More" onClick={() => setLine(l.id, { qty: num(l.qty) + (l.unit === 'tonne' ? 0.5 : 1) })}><Icon name="plus" size={18} stroke={3} /></button>
          </div>
          <input className="est-price" inputMode="decimal" aria-label={`Price for ${label(l)}`} defaultValue={l.price || ''} placeholder="£" onBlur={e => { setLine(l.id, { price: num(e.target.value) }); if (num(e.target.value) > 0) savePrice({ ...l, price: e.target.value }) }} />
          <b className="est-sum">{money(num(l.qty) * num(l.price))}</b>
          <button className="icon-btn" aria-label={`Remove ${label(l)}`} onClick={() => set({ lines: d.lines.filter(x => x.id !== l.id) })}><Icon name="close" size={18} /></button>
        </div>)}</div>
        <div className="two" style={{ marginTop: 10 }}>
          <button className="btn primary" onClick={() => setPicking(true)}><Icon name="plus" size={18} /> Add materials</button>
          <button className="btn ghost" onClick={() => nav(`/calc?to=${eid}`)}><Icon name="calc" size={18} /> Calculator</button>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h2>Labour</h2><span className="pill">{money(t.lab)}</span></div>
        <div className="two">
          <label className="field"><span>Days</span><input key={'d' + d.days} inputMode="decimal" defaultValue={d.days} placeholder="e.g. 3" onBlur={e => set({ days: e.target.value })} /></label>
          <label className="field"><span>Day rate (£)</span><input key={'r' + d.dayRate} inputMode="decimal" defaultValue={d.dayRate} placeholder="e.g. 220" onBlur={e => set({ dayRate: e.target.value })} /></label>
        </div>
        <div className="pk-presets">{[0.5, 1, 2, 3, 5].map(n => <button key={n} className={'chip' + (num(d.days) === n ? ' on' : '')} onClick={() => set({ days: n })}>{n === 0.5 ? 'Half day' : `${n} day${n === 1 ? '' : 's'}`}</button>)}</div>
      </section>

      <section className="card est-total">
        <div className="kv"><span>Materials (cost)</span><b>{money(t.mat)}</b></div>
        <div className="kv"><span>Markup on materials</span><span className="pk-presets inline">{[0, 10, 15, 20, 25].map(n => <button key={n} className={'chip' + (num(d.markup) === n ? ' on' : '')} onClick={() => set({ markup: n })}>{n}%</button>)}</span></div>
        <div className="kv"><span>Materials (to the client)</span><b>{money(t.matSell)}</b></div>
        <div className="kv"><span>Labour</span><b>{money(t.lab)}</b></div>
        <div className="kv"><span>VAT</span><span className="pk-presets inline">{[0, 20].map(n => <button key={n} className={'chip' + (num(d.vatRate) === n ? ' on' : '')} onClick={() => set({ vatRate: n })}>{n ? 'Add 20%' : 'No VAT'}</button>)}</span></div>
        <div className="est-big"><span>Price for the job</span><b>{money(t.total)}</b></div>
        <p className="small muted" style={{ margin: '4px 0 12px' }}>Your profit on materials: {money(t.matSell - t.mat)}{t.lab > 0 ? `, plus your labour of ${money(t.lab)}` : ''}.</p>
        <button className="btn primary big wide" onClick={() => setToJob('quote')}><Icon name="invoice" size={20} /> Make a quote</button>
        <button className="btn ghost wide" style={{ marginTop: 8 }} disabled={!d.lines.length} onClick={() => setToJob('materials')}><Icon name="materials" size={18} /> Put materials on a job's list</button>
        <button className="link-btn danger" style={{ marginTop: 12 }} onClick={() => { if (confirmDelete('this price')) { remove(eid); nav('/price') } }}>Delete this price</button>
      </section>
    </main>
    <PickerSheet open={picking} onClose={() => setPicking(false)} onAdd={addLine} title="Add materials" addLabel="Add" />
    {toJob && <JobPickSheet title={toJob === 'quote' ? 'Make a quote for which job?' : 'Which job are these for?'} defaultName={d.title} defaultClient={d.client}
      onClose={() => setToJob(null)} onPick={job => { const w = toJob; setToJob(null); w === 'quote' ? makeQuote(job) : toMaterials(job) }} />}
  </div>
}

// ---------------- Calculators ----------------
// One calculator. The job's sizes at the top; the rules of thumb under "Your figures", which you can change
// to how you work (they're remembered on this phone, per calculator).
const CALC_KEY = k => P + 'calc_' + k
function Calc({ c, onAdd }) {
  const defs = Object.fromEntries(c.inputs.map(i => [i.k, i.def]))
  const [v, setV] = useState(() => { try { return { ...defs, ...JSON.parse(localStorage.getItem(CALC_KEY(c.k)) || '{}') } } catch { return defs } })
  const set = (k, val) => setV(x => { const n = { ...x, [k]: val }; try { localStorage.setItem(CALC_KEY(c.k), JSON.stringify(n)) } catch { } return n })
  const vals = Object.fromEntries(c.inputs.map(i => [i.k, typeof i.def === 'number' && !i.options ? num(v[i.k]) : (i.options && typeof i.def === 'number' ? num(v[i.k]) : v[i.k])]))
  let rows = []
  try { rows = c.out(vals) } catch { rows = [] }
  const main = c.inputs.filter(i => !i.adv), adv = c.inputs.filter(i => i.adv)
  const changed = adv.filter(i => String(v[i.k] ?? '') !== String(i.def ?? ''))
  const reset = () => { const n = { ...v }; adv.forEach(i => { n[i.k] = i.def }); setV(n); try { localStorage.setItem(CALC_KEY(c.k), JSON.stringify(n)) } catch { } }
  const input = i => <label key={i.k} className="field"><span>{i.l}{i.unit ? ` (${i.unit})` : ''}</span>
    {i.options ? <div className="pk-presets">{i.options.map(o => <button key={o} type="button" className={'chip' + (String(v[i.k]) === String(o) ? ' on' : '')} onClick={() => set(i.k, o)}>{o}</button>)}</div>
      : <input inputMode="decimal" value={v[i.k] ?? ''} placeholder={i.def === '' ? 'Usual figure' : ''} onChange={e => set(i.k, e.target.value)} />}
  </label>
  return <section className="card calc">
    <div className="card-head"><h2>{c.t}</h2></div>
    <p className="small muted" style={{ marginTop: 0 }}>{c.d}</p>
    <div className="calc-inputs">{main.map(input)}</div>
    {adv.length > 0 && <details className="calc-adv" open={changed.length > 0}>
      <summary><Icon name="edit" size={16} /> Your figures{changed.length > 0 ? ` (${changed.length} changed)` : ''}</summary>
      <p className="small muted" style={{ margin: '0 0 8px' }}>These start at the usual figures. Change them to how you work: the app remembers them.</p>
      <div className="calc-inputs">{adv.map(input)}</div>
      {changed.length > 0 && <button className="link-btn" onClick={reset}>Back to the usual figures</button>}
    </details>}
    <div className="calc-out">{rows.map((r, n) => <div key={n} className={'calc-row' + (r.good === true ? ' good' : r.good === false ? ' bad' : '')}>
      {r.good !== undefined && <Icon name={r.good ? 'check' : 'info'} size={18} stroke={3} />}<span>{r.l}</span><b>{r.v}{r.unit ? ` ${r.unit}` : ''}</b>
      {r.add && onAdd && <button className="chip" onClick={() => onAdd(r.add)}><Icon name="plus" size={14} /> Add</button>}
    </div>)}</div>
  </section>
}

export function Calculators({ to }) {
  const { trade, mine } = useTrade()
  // The trade you're in first, then your other trades; each calculator once
  const seen = new Set()
  const groups = [trade, ...mine.filter(t => t.id !== trade.id)].map(t => ({ t, calcs: calcsFor(t).filter(c => !seen.has(c.k) && seen.add(c.k)) })).filter(g => g.calcs.length)
  const [msg, setMsg] = useState('')
  const target = useRecord(to)
  const onAdd = a => {
    const est = target || list('estimate').sort((x, y) => (y.data.created || '').localeCompare(x.data.created || ''))[0] || newEstimate({ title: '' })
    const p = priceFor(a.name, a.size)
    const lines = [...(est.data?.lines || list('estimate').find(r => r.id === est.id)?.data.lines || []), { id: uid(), ...a, price: p ? p.data.price : 0, supplier: p?.data.supplier || '' }]
    update(est.id, { lines })
    setMsg(`Added ${label(a)} (${amountText(a.qty, a.unit)}) to "${est.data?.title || 'your latest price'}"`)
    setTimeout(() => setMsg(''), 3500)
  }
  return <div className="page">
    <TopBar title="Calculators" sub={mine.length > 1 ? 'For your trades' : trade.label} onBack={() => to ? nav(`/price/${to}`) : back('/')} />
    <main className="content">
      {msg && <div className="pk-added"><Icon name="check" size={16} stroke={3} /> {msg} <button className="link-btn" onClick={() => nav(`/price/${to || list('estimate').sort((x, y) => (y.data.created || '').localeCompare(x.data.created || ''))[0]?.id}`)}>Open it</button></div>}
      <p className="small muted" style={{ margin: '0 4px 10px' }}>Rough guides to help you order. Open <b>Your figures</b> on any calculator to change the rules of thumb, like bricks per m² or waste. Tap <b>Add</b> on a result to put it on your price for the job.</p>
      {groups.map(g => <div key={g.t.id}>
        {groups.length > 1 && <h2 className="calc-group"><i style={{ background: g.t.theme.main }} />{g.t.label}</h2>}
        {g.calcs.map(c => <Calc key={c.k} c={c} onAdd={onAdd} />)}
      </div>)}
    </main>
  </div>
}

// Home page card: the three trade tools
export function TradeToolsCard() {
  return <div className="tt-row">
    <button className="tt-btn" onClick={() => nav('/price')}><span className="q-ic orange"><Icon name="calc" size={22} /></span><b>Price a job</b></button>
    <button className="tt-btn" onClick={() => nav('/pricebook')}><span className="q-ic green"><Icon name="tag" size={22} /></span><b>Price book</b></button>
    <button className="tt-btn" onClick={() => nav('/calc')}><span className="q-ic green"><Icon name="calc" size={22} /></span><b>Calculators</b></button>
  </div>
}
