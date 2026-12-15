// Measurements & site notes for a job: rooms/areas with sizes (works out floor, walls, perimeter, volume),
// plus free notes and a photo or sketch. Records: { kind: 'measure', job_id, data: { name, l, w, h, note, photo, at } }
// Sizes are stored in metres. Anything typed over 50 is taken as millimetres (4200 → 4.2).
import { useState } from 'react'
import { put, update, remove, useList } from './store'
import { Icon, Sheet } from './ui'
import { nav } from './router'
import { pickFile } from './files'
import { smallImage } from './jobs'
import { aiPossible } from './WriteMessage'
import { newEstimate } from './pages/Tools'

const toM = v => { const n = parseFloat(String(v ?? '').replace(',', '.').replace(/[^\d.]/g, '')); return isNaN(n) || n <= 0 ? 0 : n > 50 ? n / 1000 : n }
const f2 = n => (Math.round(n * 100) / 100).toString()
export function sums(d) {
  const l = toM(d.l), w = toM(d.w), h = toM(d.h), out = []
  if (l && w) { out.push(['Floor', f2(l * w) + ' m²'], ['Perimeter', f2(2 * (l + w)) + ' m']) }
  if (l && w && h) { out.push(['Walls', f2(2 * (l + w) * h) + ' m²'], ['Volume', f2(l * w * h) + ' m³']) }
  else if (l && h && !w) out.push(['Wall', f2(l * h) + ' m²'])
  return out
}
const sizeText = d => [d.l, d.w, d.h].map(toM).filter(Boolean).map(f2).join(' × ') + ([d.l, d.w, d.h].some(v => toM(v)) ? ' m' : '')
export const measureText = d => { const sz = sizeText(d), c = sums(d).map(([k, v]) => `${k.toLowerCase()} ${v}`).join(', '); return `${d.name || 'Note'}${sz ? ': ' + sz : ''}${c ? ` (${c})` : ''}${d.note ? (sz ? '. ' : ': ') + d.note : ''}` }

// Quick line: "Kitchen 4.2 x 3.6 x 2.4" → name + sizes
function parseQuick(t) {
  const m = t.match(/^(.*?)\s*(\d[\d.,]*)\s*(?:m|mm)?\s*(?:x|×|by|\*)\s*(\d[\d.,]*)\s*(?:m|mm)?(?:\s*(?:x|×|by|\*)\s*(\d[\d.,]*)\s*(?:m|mm)?)?\s*(.*)$/i)
  if (!m) return { name: t.trim(), l: '', w: '', h: '', note: '' }
  return { name: m[1].trim(), l: m[2], w: m[3], h: m[4] || '', note: m[5].trim() }
}

function MeasureSheet({ rec, jobId, onClose }) {
  const [d, setD] = useState(rec ? { ...rec.data } : { name: '', l: '', w: '', h: '', note: '', photo: '' })
  const set = p => setD(x => ({ ...x, ...p }))
  const save = () => {
    const data = { ...d, at: d.at || new Date().toISOString() }
    if (rec) update(rec.id, data); else put('measure', data, { job_id: jobId })
    onClose()
  }
  const photo = async () => { const [f] = await pickFile({ accept: 'image/*' }); if (f) set({ photo: await smallImage(f, 1000) }) }
  const s = sums(d)
  return <Sheet open onClose={onClose} title={rec ? 'Edit measurement' : 'Add a measurement'}>
    <label className="field"><span>Room or area</span><input value={d.name} onChange={e => set({ name: e.target.value })} placeholder="e.g. Kitchen, Back wall, Bedroom 2" autoFocus={!rec} /></label>
    <div className="ms-dims">
      {[['l', 'Length'], ['w', 'Width'], ['h', 'Height']].map(([k, l]) => <label key={k} className="field"><span>{l}</span><input inputMode="decimal" value={d[k]} onChange={e => set({ [k]: e.target.value })} placeholder="m or mm" /></label>)}
    </div>
    {s.length > 0 && <div className="ms-sums">{s.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>}
    <label className="field"><span>Notes</span><textarea rows={3} value={d.note} onChange={e => set({ note: e.target.value })} placeholder="e.g. Window 1.2 × 1.0 to take off, socket behind door, sloping ceiling" /></label>
    {d.photo ? <div className="ms-photo"><img src={d.photo} alt="" /><button className="link-btn" onClick={() => set({ photo: '' })}>Remove photo</button></div>
      : <button className="btn ghost wide" onClick={photo}><Icon name="camera" size={18} /> Add a photo or sketch</button>}
    <div className="sheet-actions">
      {rec && <button className="btn ghost" onClick={() => { if (confirm('Delete this measurement?')) { remove(rec.id); onClose() } }}>Delete</button>}
      <button className="btn primary" onClick={save} disabled={!d.name && !d.l && !d.note}>Save</button>
    </div>
  </Sheet>
}

export function MeasurementsCard({ job }) {
  const rows = useList('measure', r => r.job_id === job.id).sort((a, b) => (a.data.at || '').localeCompare(b.data.at || ''))
  const [edit, setEdit] = useState(null)
  const [quick, setQuick] = useState('')
  const addQuick = () => { if (!quick.trim()) return; put('measure', { ...parseQuick(quick), photo: '', at: new Date().toISOString() }, { job_id: job.id }); setQuick('') }
  const toQuote = () => {
    const d = job.data
    const e = newEstimate({ title: d.name || '', client: d.client || '', talk: rows.map(r => measureText(r.data)).join('\n') })
    nav(`/price/${e.id}?talk=1`)
  }
  return <section className="card">
    <div className="card-head"><h2>Measurements & site notes</h2>{rows.length > 0 && <span className="pill">{rows.length}</span>}</div>
    <div className="ms-quick">
      <input value={quick} onChange={e => setQuick(e.target.value)} onKeyDown={e => e.key === 'Enter' && addQuick()} placeholder="e.g. Kitchen 4.2 x 3.6" enterKeyHint="done" />
      <button className="btn primary small" onClick={addQuick} disabled={!quick.trim()}>Add</button>
    </div>
    {rows.map(r => {
      const d = r.data, s = sums(d)
      return <button key={r.id} className="ms-row" onClick={() => setEdit(r)}>
        {d.photo && <img src={d.photo} alt="" />}
        <span className="ms-main">
          <b>{d.name || 'Note'}{sizeText(d) && <span className="ms-size"> {sizeText(d)}</span>}</b>
          {s.length > 0 && <span className="ms-calc">{s.map(([k, v]) => `${k} ${v}`).join(' · ')}</span>}
          {d.note && <span className="ms-note">{d.note}</span>}
        </span>
        <Icon name="right" size={18} />
      </button>
    })}
    {!rows.length && <p className="small muted" style={{ margin: '4px 0 0' }}>Jot down room sizes and site notes as you go. Type sizes in metres or millimetres and it works out the floor, walls and perimeter.</p>}
    <div className="two" style={{ marginTop: 10 }}>
      <button className="btn ghost" onClick={() => setEdit('new')}><Icon name="plus" size={18} /> Add in full</button>
      {rows.length > 0 && aiPossible() ? <button className="btn ghost" onClick={toQuote}><span className="ai-spark">✦</span> Talk a quote</button>
        : rows.length > 0 && <button className="btn ghost" onClick={() => navigator.clipboard?.writeText(rows.map(r => measureText(r.data)).join('\n')).then(() => alert('Copied. Paste it into a message or quote.'))}><Icon name="copy" size={18} /> Copy all</button>}
    </div>
    {edit && <MeasureSheet rec={edit === 'new' ? null : edit} jobId={job.id} onClose={() => setEdit(null)} />}
  </section>
}
