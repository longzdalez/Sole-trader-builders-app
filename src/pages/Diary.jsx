// The diary: Jobber-style schedule on the home Calendar tab.
// Week view (default) shows each day with timed visits plus the jobs booked across that day.
// Month view is the original job calendar (JobCalendar), unchanged.
// A visit is a record { kind: 'visit', job_id, data: { date, time, end, note, done } }. Visits never change a job's start or finish.
import { useState } from 'react'
import { put, update, remove, useList } from '../store'
import { P } from '../trades'
import { Icon, Sheet, Field, confirmDelete } from '../ui'
import { nav } from '../router'
import { whatsApp } from '../files'
import { today, ymd, parseYmd, niceDate, shortDate } from '../util'
import { JobCalendar, buildBookings, dayView } from './Calendar'
import '../diary.css'

const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const addDays = (d, n) => { const x = parseYmd(d); x.setDate(x.getDate() + n); return ymd(x) }
const mondayOf = d => { const x = parseYmd(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return ymd(x) }
const jobLabel = j => j ? (j.data.client || j.data.name || 'Untitled job') : 'No job'

function VisitSheet({ visit, day, jobs, onClose }) {
  const isNew = !visit
  const [d, setD] = useState(() => visit ? { ...visit.data, job_id: visit.job_id } : { date: day, time: '08:00', end: '', note: '', job_id: jobs[0]?.id || '' })
  const job = jobs.find(j => j.id === d.job_id)
  const set = p => setD(x => ({ ...x, ...p }))
  const save = () => {
    const { job_id, ...data } = d
    if (isNew) put('visit', { ...data, done: false }, { job_id: job_id || null })
    else put('visit', data, { id: visit.id, job_id: job_id || null })
    onClose()
  }
  const move = n => set({ date: addDays(d.date, n) })
  return (
    <Sheet open onClose={onClose} title={isNew ? 'Book a visit' : 'Visit'}>
      <label className="field"><span>Job</span>
        <select value={d.job_id} onChange={e => set({ job_id: e.target.value })}>
          <option value="">No job (just a note)</option>
          {jobs.map(j => <option key={j.id} value={j.id}>{jobLabel(j)}{j.data.client && j.data.name ? ` · ${j.data.name}` : ''}</option>)}
        </select>
      </label>
      <Field label="Day" type="date" value={d.date} onChange={v => set({ date: v })} />
      <div className="dy-move">
        <button className="btn ghost small" onClick={() => move(-1)}><Icon name="left" size={16} /> Day before</button>
        <button className="btn ghost small" onClick={() => move(1)}>Day after <Icon name="right" size={16} /></button>
        <button className="btn ghost small" onClick={() => move(7)}>Next week</button>
      </div>
      <div className="two">
        <Field label="From" type="time" value={d.time} onChange={v => set({ time: v })} />
        <Field label="Until (optional)" type="time" value={d.end} onChange={v => set({ end: v })} />
      </div>
      <Field label="What's happening (optional)" value={d.note} placeholder="e.g. First fix, measure up, quote visit" onChange={v => set({ note: v })} multiline />
      {!isNew && job?.data.clientPhone && <div className="dy-move">
        <button className="btn ghost small" onClick={() => whatsApp(job.data.clientPhone, `Hi${job.data.client ? ' ' + job.data.client.split(' ')[0] : ''}, just a reminder I'll be with you on ${niceDate(d.date)}${d.time ? ' at ' + d.time : ''}.`)}><Icon name="chat" size={16} /> Remind customer</button>
        <button className="btn ghost small" onClick={() => whatsApp(job.data.clientPhone, `Hi${job.data.client ? ' ' + job.data.client.split(' ')[0] : ''}, just to let you know I'm on my way now. See you shortly.`)}><Icon name="car" size={16} /> On my way</button>
      </div>}
      <div className="sheet-actions">
        {!isNew && <button className="btn danger" onClick={() => { if (confirmDelete('this visit')) { remove(visit.id); onClose() } }}>Delete</button>}
        {!isNew && job && <button className="btn ghost" onClick={() => { onClose(); nav(`/job/${job.id}`) }}>Open job</button>}
        <button className="btn primary" onClick={save}>{isNew ? 'Book it' : 'Save'}</button>
      </div>
    </Sheet>
  )
}

function WeekView() {
  const jobs = useList('job', r => r.data.status !== 'finished')
  const allJobs = useList('job')
  const visits = useList('visit')
  const [start, setStart] = useState(() => mondayOf(today()))
  const [sheet, setSheet] = useState(null) // { visit } or { day }
  const t = today()
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i))
  const bookings = buildBookings(jobs)
  const byId = Object.fromEntries(allJobs.map(j => [j.id, j]))
  const end = days[6]
  const label = `${shortDate(start)} to ${shortDate(end)}`
  const weekCount = visits.filter(v => v.data.date >= start && v.data.date <= end).length
  return (
    <>
      <div className="month-pick">
        <button className="icon-btn" aria-label="Previous week" onClick={() => setStart(addDays(start, -7))}><Icon name="left" size={20} /></button>
        <button className="dy-range" onClick={() => setStart(mondayOf(t))}><b>{label}</b><span>{weekCount} visit{weekCount === 1 ? '' : 's'} booked{start !== mondayOf(t) ? ' · tap for this week' : ''}</span></button>
        <button className="icon-btn" aria-label="Next week" onClick={() => setStart(addDays(start, 7))}><Icon name="right" size={20} /></button>
      </div>
      <div className="dy-days">
        {days.map((day, i) => {
          const vs = visits.filter(v => v.data.date === day).sort((a, b) => (a.data.time || '').localeCompare(b.data.time || ''))
          const bk = bookings[day] || []
          return (
            <div key={day} className={'dy-day' + (day === t ? ' today' : '') + (day < t ? ' past' : '')}>
              <div className="dy-date"><span>{DAY[i]}</span><b>{+day.slice(8)}</b></div>
              <div className="dy-items">
                {vs.map(v => {
                  const j = byId[v.job_id]
                  return (
                    <button key={v.id} className={'dy-visit' + (v.data.done ? ' done' : '')} onClick={() => setSheet({ visit: v })}>
                      <span className="dy-time">{v.data.time || 'Any time'}{v.data.end ? `–${v.data.end}` : ''}</span>
                      <b>{v.job_id ? jobLabel(j) : (v.data.note || 'Note')}</b>
                      {(v.data.note && v.job_id) || j?.data.address ? <span className="dy-sub">{[v.job_id && v.data.note, j?.data.address?.split('\n')[0]].filter(Boolean).join(' · ')}</span> : null}
                      <span className="dy-tick" role="checkbox" aria-checked={!!v.data.done} aria-label="Mark visit done" onClick={e => { e.stopPropagation(); update(v.id, { done: !v.data.done }) }}><Icon name="check" size={16} /></span>
                    </button>
                  )
                })}
                {bk.map(b => <button key={b.job.id + b.src} className="dy-booked" onClick={() => nav(`/job/${b.job.id}`)}>{(() => { const v = dayView(b.job, b.src); return v.client || v.name || 'Untitled job' })()}<span>on site</span></button>)}
                <button className="dy-add" aria-label={`Book a visit on ${niceDate(day)}`} onClick={() => setSheet({ day })}><Icon name="plus" size={16} />{vs.length || bk.length ? '' : ' Book a visit'}</button>
              </div>
            </div>
          )
        })}
      </div>
      <p className="small muted" style={{ margin: '8px 2px 0' }}>Tap + to book a visit with a time. Tap a visit to move it, remind the customer or send On my way. Tick it when it's done.</p>
      {sheet && <VisitSheet key={sheet.visit?.id || sheet.day} visit={sheet.visit} day={sheet.day} jobs={jobs} onClose={() => setSheet(null)} />}
    </>
  )
}

export function Diary() {
  const [view, setView] = useState(() => { try { return localStorage.getItem(P + 'diary_view') || 'week' } catch { return 'week' } })
  const pick = v => { setView(v); try { localStorage.setItem(P + 'diary_view', v) } catch { } }
  return (
    <>
      <div className="seg dy-seg">
        <button className={view === 'week' ? 'on' : ''} onClick={() => pick('week')}>Week</button>
        <button className={view === 'month' ? 'on' : ''} onClick={() => pick('month')}>Month</button>
      </div>
      {view === 'week' ? <section className="card cal-card dy-card"><WeekView /></section> : <JobCalendar />}
    </>
  )
}
