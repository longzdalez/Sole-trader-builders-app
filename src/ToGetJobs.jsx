// To Get page: every live job that still has things to get on its Materials list. Tap a job to see the list,
// grouped by folder, and tick things off as you get them (the same tick as on the job's Materials page).
import { useState } from 'react'
import { list, update, useVersion } from './store'
import { Icon, Sheet, UrgencyDot } from './ui'
import { money, num } from './util'
import { nav } from './router'
import { jobStatus } from './jobs'
import './to-get.css'

const RANK = { red: 0, amber: 1, green: 2 }
const byUrgency = (a, b) => (RANK[a.data.urgency] ?? 3) - (RANK[b.data.urgency] ?? 3) || (a.data.order ?? 0) - (b.data.order ?? 0)

export function ToGetJobs() {
  useVersion()
  const [open, setOpen] = useState(null)
  const folders = Object.fromEntries(list('folder').map(f => [f.id, f]))
  const jobs = list('job', j => jobStatus(j.data) !== 'finished')
  const rows = jobs.map(j => {
    const items = list('material', r => r.job_id === j.id && !r.data.done && (r.data.text || '').trim() && folders[r.data.folder_id])
    return { j, items, red: items.filter(r => r.data.urgency === 'red').length }
  }).filter(x => x.items.length).sort((a, b) => b.red - a.red || b.items.length - a.items.length)
  const cur = open && rows.find(x => x.j.id === open)

  return (
    <section className="card tg-card">
      <div className="card-head"><h2>Jobs with things to get</h2>{rows.length > 0 && <span className="pill orange">{rows.reduce((s, x) => s + x.items.length, 0)}</span>}</div>
      {rows.length === 0 && <p className="small muted" style={{ margin: 0 }}>Nothing to get. Anything still to get on a job's Materials list shows here.</p>}
      {rows.map(({ j, items, red }) => (
        <button key={j.id} className="tg-job" onClick={() => setOpen(j.id)}>
          <span className="tg-count">{items.length}</span>
          <span className="tg-text"><b>{j.data.name || 'Job'}</b><span>{[j.data.client, `${items.length} thing${items.length === 1 ? '' : 's'} to get`, red ? `${red} urgent` : ''].filter(Boolean).join(' · ')}</span></span>
          <Icon name="right" size={20} />
        </button>
      ))}
      {cur && <ToGetSheet job={cur.j} items={cur.items} folders={folders} onClose={() => setOpen(null)} />}
    </section>
  )
}

function ToGetSheet({ job, items, folders, onClose }) {
  // Group by folder, in the job's folder order
  const groups = {}
  items.forEach(r => { (groups[r.data.folder_id] ||= []).push(r) })
  const order = Object.keys(groups).sort((a, b) => (folders[a]?.data.order ?? 0) - (folders[b]?.data.order ?? 0))
  const got = r => update(r.id, { done: true, doneOn: new Date().toISOString().slice(0, 10) })
  return (
    <Sheet open onClose={onClose} title={job.data.name || 'To get'} full>
      <p className="small muted" style={{ marginTop: 0 }}>{items.length} thing{items.length === 1 ? '' : 's'} to get. Tick each one once it's got or ordered.</p>
      {order.map(fid => (
        <div key={fid} className="tg-folder">
          <div className="tg-folder-head"><Icon name="folder" size={16} /> {folders[fid]?.data.name || 'Materials'}</div>
          {groups[fid].sort(byUrgency).map(r => {
            const sub = [r.data.qty && `x ${r.data.qty}`, r.data.supplier, num(r.data.price) ? money(num(r.data.price)) : ''].filter(Boolean).join(' · ')
            return (
              <div key={r.id} className="tg-item">
                <button className="tick" onClick={() => got(r)} aria-label={`Tick off ${r.data.text}`} />
                <span className="tg-text"><b>{r.data.text}</b>{sub && <span>{sub}</span>}</span>
                {r.data.urgency && <UrgencyDot value={r.data.urgency} size={14} />}
              </div>
            )
          })}
        </div>
      ))}
      <button className="btn ghost wide" style={{ marginTop: 12 }} onClick={() => { onClose(); nav(`/job/${job.id}/materials`) }}><Icon name="materials" size={18} /> Open this job's Materials</button>
    </Sheet>
  )
}
