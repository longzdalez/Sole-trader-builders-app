// Job checklists: risk assessment, start of job, handover. Tick them on site; edit them to suit how you work.
import { useState } from 'react'
import { useRecord, useList, put, update, remove } from '../store'
import { Icon, Field, confirmDelete } from '../ui'
import { JobShell } from './Job'
import { nav } from '../router'
import { today, niceDate } from '../util'
import { shareText } from '../files'
import { P } from '../trades'

const DEFAULTS = {
  'Risk assessment': ['Asbestos risk checked (age of building, survey seen)', 'Live services found (gas, water, electric, cables in walls)', 'Working at height planned (ladders, towers, scaffold checked)', 'Dust and noise controls in place', 'PPE on (eyes, ears, mask, boots, gloves)', 'Safe access and parking, public kept clear', 'First aid kit and fire extinguisher in the van', 'Client told about any risks and areas to keep out of'],
  'Start of job': ['Photos of the existing condition taken', 'Floors and furniture protected', 'Stopcock and fuse board found', 'Skip, permit or parking sorted', 'Start time, working hours and toilet use agreed', 'Keys or access agreed'],
  'Handover': ['Walk round with the client and note any snags', 'Area cleaned and hoovered', 'All waste taken away', 'Photos of the finished work taken', 'Certificates, guarantees and manuals handed over', 'Final invoice sent'],
}
const KEY = P + 'checklist_templates'
const loadT = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') } } catch { return DEFAULTS } }
const saveT = t => localStorage.setItem(KEY, JSON.stringify(t))

export default function Checklists({ id }) {
  const job = useRecord(id)
  const lists = useList('checklist', r => r.job_id === id, (a, b) => (b.data.date || '').localeCompare(a.data.date || ''))
  const [tpl, setTpl] = useState(loadT)
  const [open, setOpen] = useState(lists[0]?.id || null)
  const add = name => { const r = put('checklist', { name, items: tpl[name].map(t => ({ t, done: false })), date: today(), signedBy: '' }, { job_id: id }); setOpen(r.id) }
  return (
    <JobShell job={job} tab="" title="Checklists" onBack={() => nav(`/job/${id}`)}>
      <section className="card">
        <div className="card-head"><h2>Start a checklist</h2></div>
        <div className="chips">{Object.keys(tpl).map(n => <button key={n} className="chip" onClick={() => add(n)}><Icon name="plus" size={14} /> {n}</button>)}</div>
        <p className="small muted" style={{ marginBottom: 0 }}>Change any list to suit how you work, then tap <b>Save as my list</b> and new ones start like that.</p>
      </section>
      {lists.length === 0 && <p className="hint">No checklists on this job yet.</p>}
      {lists.map(r => <ChecklistCard key={r.id} r={r} job={job} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)}
        onSaveTpl={() => { const t = { ...tpl, [r.data.name]: r.data.items.map(i => i.t).filter(Boolean) }; saveT(t); setTpl(t); alert(`New "${r.data.name}" lists will start like this one.`) }} />)}
    </JobShell>
  )
}

function ChecklistCard({ r, job, open, onToggle, onSaveTpl }) {
  const d = r.data, done = d.items.filter(i => i.done).length
  const setItems = items => update(r.id, { items })
  const [adding, setAdding] = useState('')
  const share = () => shareText(`${d.name} – ${job?.data.name || ''} (${niceDate(d.date)})\n` + d.items.map(i => `${i.done ? '✔' : '✘'} ${i.t}`).join('\n') + (d.signedBy ? `\nChecked by ${d.signedBy}` : ''), d.name)
  return (
    <section className="card">
      <button className="card-head cl-head" onClick={onToggle}>
        <h2>{d.name}</h2><span className={'pill' + (done === d.items.length ? ' done' : '')}>{done}/{d.items.length}</span>
      </button>
      <div className="small muted">{niceDate(d.date)}{d.signedBy ? ` · checked by ${d.signedBy}` : ''}</div>
      {open && <>
        <div className="checklist" style={{ marginTop: 10 }}>
          {d.items.map((it, i) => (
            <div key={i} className="cl-item">
              <input type="checkbox" checked={it.done} onChange={e => setItems(d.items.map((x, j) => j === i ? { ...x, done: e.target.checked } : x))} />
              <input className="cl-text" value={it.t} onChange={e => setItems(d.items.map((x, j) => j === i ? { ...x, t: e.target.value } : x))} />
              <button className="icon-btn small" aria-label="Remove" onClick={() => setItems(d.items.filter((_, j) => j !== i))}><Icon name="close" size={16} /></button>
            </div>
          ))}
        </div>
        <div className="add-row">
          <input value={adding} onChange={e => setAdding(e.target.value)} placeholder="Add a check…" onKeyDown={e => e.key === 'Enter' && adding.trim() && (setItems([...d.items, { t: adding.trim(), done: false }]), setAdding(''))} />
          <button className="btn primary" aria-label="Add" onClick={() => { if (adding.trim()) { setItems([...d.items, { t: adding.trim(), done: false }]); setAdding('') } }}><Icon name="plus" size={18} /></button>
        </div>
        <Field label="Checked by (your name)" value={d.signedBy} onChange={v => update(r.id, { signedBy: v })} />
        <div className="two">
          <button className="btn ghost" onClick={share}><Icon name="share" size={16} /> Send</button>
          <button className="btn ghost" onClick={onSaveTpl}>Save as my list</button>
        </div>
        <button className="link-btn" style={{ marginTop: 8 }} onClick={() => confirmDelete('this checklist') && remove(r.id)}>Delete checklist</button>
      </>}
    </section>
  )
}
