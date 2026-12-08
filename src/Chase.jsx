// "To chase": quotes waiting for an answer, invoices not paid, and paid jobs to ask for a review.
// One tap opens WhatsApp with the message ready. Nothing is sent without you.
import { useList, update } from './store'
import { Icon } from './ui'
import { whatsApp, shareText } from './files'
import { money, today, niceDate } from './util'
import { invoiceTotals } from './pdf'
import { payUrl } from './payments'
import { reviewMessage } from './pages/Reports'
import { useSettings } from './pages/Settings'
import { nav } from './router'
import { useState } from 'react'
import { WriteMessageSheet, aiPossible } from './WriteMessage'

const daysSince = d => d ? Math.floor((new Date(today()) - new Date(d)) / 864e5) : 0

export default function ChaseCard() {
  const { business: b } = useSettings()
  const [ai, setAi] = useState(null)
  const t = today()
  const jobs = useList('job')
  const invs = useList('invoice', r => r.data.status === 'sent')
  const jobOf = r => jobs.find(j => j.id === r.job_id)
  const items = []
  invs.forEach(r => {
    const d = r.data, j = jobOf(r), last = d.chased || d.reminded || d.sentOn || d.date
    const name = d.clientName || j?.data.client || '', phone = d.clientPhone || j?.data.clientPhone, first = name.split(' ')[0]
    const tot = money(invoiceTotals(d).total)
    if (d.type === 'quote' && daysSince(last) >= 3 && !(d.due && d.due < t))
      items.push({ r, kind: 'Quote', name, phone, why: `sent ${niceDate(d.sentOn || d.date, { noYear: true })}, no answer yet`,
        msg: `Hi${first ? ' ' + first : ''}, just checking you got my quote ${d.number} for ${tot}. Happy to answer any questions or go through it. Thanks, ${b.name || ''}`.trim() })
    if (d.type === 'invoice' && d.due && d.due < t && daysSince(last) >= 3) {
      const pay = payUrl(b, invoiceTotals(d).total)
      items.push({ r, kind: 'Invoice', name, phone, why: `${daysSince(d.due)} days overdue`,
        msg: `Hi${first ? ' ' + first : ''}, a friendly reminder that invoice ${d.number} for ${tot} was due on ${niceDate(d.due)}.${pay ? ` You can pay by card here: ${pay}` : ''}${b.accountNo ? ` Or bank transfer: ${b.bankName}, ${b.sortCode}, ${b.accountNo}.` : ''} Thanks, ${b.name || ''}`.trim() })
    }
  })
  if (b.reviewLink) jobs.filter(j => j.data.status === 'finished' && !j.data.reviewAsked && j.data.clientPhone && daysSince(j.data.finishedOn || j.data.updated || t) <= 30)
    .forEach(j => items.push({ job: j, kind: 'Review', name: j.data.client, phone: j.data.clientPhone, why: 'job finished, ask for a Google review', msg: reviewMessage(j.data.client, b) }))
  if (!items.length) return null
  const send = it => {
    it.phone ? whatsApp(it.phone, it.msg) : shareText(it.msg, it.kind)
    if (it.r) update(it.r.id, { chased: t }); else update(it.job.id, { reviewAsked: t })
  }
  return (
    <section className="card chase-card">
      <div className="card-head"><h2>To chase</h2><span className="pill">{items.length}</span></div>
      {items.slice(0, 6).map((it, i) => (
        <div key={i} className="chase-row">
          <button className="chase-info" onClick={() => it.r ? nav(`/job/${it.r.job_id}/invoice/${it.r.id}`) : nav(`/job/${it.job.id}`)}>
            <b>{it.kind}{it.r ? ' ' + it.r.data.number : ''} · {it.name || 'No name'}</b><span className="small muted">{it.why}</span>
          </button>
          {aiPossible() && <button className="btn small ghost ai-mini" aria-label="Write it with AI" onClick={() => setAi(it)}><span className="ai-spark">✦</span></button>}
          <button className="btn small primary" onClick={() => send(it)}><Icon name={it.kind === 'Review' ? 'star' : 'chat'} size={16} /> {it.kind === 'Review' ? 'Ask' : 'Chase'}</button>
        </div>
      ))}
      {ai && <WriteMessageSheet job={ai.job || jobOf(ai.r)} onClose={() => setAi(null)} preset={ai.kind === 'Review' ? { purpose: 'thank_review', phone: ai.phone } : {
        purpose: ai.kind === 'Quote' ? 'quote_follow_up' : 'chase_payment', overdue: ai.kind === 'Invoice', phone: ai.phone, customer: ai.name,
        amount: invoiceTotals(ai.r.data).total, invoice: ai.r.data.number, due: ai.r.data.due ? niceDate(ai.r.data.due) : '' }} />}
    </section>
  )
}
