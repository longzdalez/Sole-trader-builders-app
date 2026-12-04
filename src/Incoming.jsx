// Links coming back into the app from customers: a quote accepted, or a new enquiry from your enquiry form
import { useEffect, useState } from 'react'
import { get, put, update, list } from './store'
import { dec } from './links'
import { nav } from './router'
import { today, money } from './util'
import { invoiceTotals } from './pdf'
import { Icon } from './ui'

const query = () => new URLSearchParams(location.hash.split('?')[1] || '')

export function Accept({ jid, iid }) {
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    const q = get(iid)
    if (!q) return setMsg({ bad: true })
    const pick = (query().get('x') || '').split(',').filter(Boolean).map(Number)
    const opt = (q.data.lines || []).filter(l => l.item || l.materials || l.labour)
    let k = -1
    // The customer page counts only filled-in lines, so map its numbers back onto the quote's lines
    const lines = (q.data.lines || []).map(l => {
      if (!(l.item || l.materials || l.labour)) return l
      k++
      return l.optional ? { ...l, chosen: pick.includes(k) } : l
    })
    const by = query().get('by') || q.data.clientName || ''
    update(iid, { lines, status: 'accepted', acceptedBy: by, acceptedOn: today() })
    const j = get(jid)
    if (j && (!j.data.status || j.data.status === 'quoting' || j.data.status === 'quoted')) update(jid, { status: 'booked' })
    setMsg({ by, total: invoiceTotals({ ...q.data, lines }).total, number: q.data.number, n: opt.length })
  }, [jid, iid])
  if (!msg) return null
  return (
    <div className="page"><main className="content">
      <section className="card incoming">
        {msg.bad ? <><h2>Couldn't find that quote</h2><p className="small muted">It may have been deleted, or it was made on another phone.</p></>
          : <><Icon name="check" size={40} /><h2>Quote {msg.number} accepted</h2>
            <p>{msg.by ? <b>{msg.by}</b> : 'The customer'} accepted it for <b>{money(msg.total)}</b>. The job is now marked as booked.</p></>}
        <button className="btn primary wide" onClick={() => nav(msg.bad ? '/' : `/job/${jid}/invoice/${iid}`)}>{msg.bad ? 'Home' : 'Open the quote'}</button>
      </section>
    </main></div>
  )
}

export function Enquiry() {
  const [job, setJob] = useState(null)
  useEffect(() => {
    const d = dec(query().get('d') || '')
    if (!d) return setJob(false)
    // Don't add the same enquiry twice if the link is tapped again
    const dup = list('job', r => r.data.enquiry && r.data.clientPhone === d.p && r.data.scope === d.w)[0]
    if (dup) return setJob(dup)
    const name = d.w.split(/[.\n,]/)[0].slice(0, 40) || 'New enquiry'
    setJob(put('job', { name: name[0].toUpperCase() + name.slice(1), client: d.n, clientPhone: d.p, address: d.a, scope: d.w, notes: `Enquiry: ${d.t}`, status: 'quoting', start: today(), enquiry: today() }))
  }, [])
  if (job === null) return null
  return (
    <div className="page"><main className="content">
      <section className="card incoming">
        {job ? <><Icon name="check" size={40} /><h2>New enquiry added</h2><p><b>{job.data.client}</b>: {job.data.scope}</p>
          <button className="btn primary wide" onClick={() => nav(`/job/${job.id}`)}>Open the job</button></>
          : <><h2>That enquiry link didn't work</h2><button className="btn primary wide" onClick={() => nav('/')}>Home</button></>}
      </section>
    </main></div>
  )
}
