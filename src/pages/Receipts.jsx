import { useState } from 'react'
import { useRecord, useList, getFile } from '../store'
import { Icon, Sheet, Empty } from '../ui'
import { JobShell } from './Job'
import { niceDate, money, num } from '../util'
import { nav } from '../router'
import { openPath, shareOrDownload } from '../files'
import { whatLabel } from '../QuickMoney'
import '../receipts.css'

// Every receipt photo saved on a payment for this job, newest first.
// Read-only view: the receipts stay on their payments, nothing is moved or copied.
export default function Receipts({ id }) {
  const job = useRecord(id)
  const all = useList('money', r => r.job_id === id && r.data.dir === 'out')
  const [sel, setSel] = useState(null)
  const [sort, setSort] = useState('new')
  if (!job) return <JobShell job={null} />
  const withR = all.filter(r => r.data.receipt?.path)
  const missing = all.filter(r => !r.data.receipt?.path && num(r.data.amount) > 0)
  const key = r => r.data.date || (r.data.created || '').slice(0, 10) || ''
  const rows = [...withR].sort((a, b) => sort === 'big' ? num(b.data.amount) - num(a.data.amount) : key(b).localeCompare(key(a)))
  const total = withR.reduce((s, r) => s + num(r.data.amount), 0)
  const vat = withR.reduce((s, r) => s + num(r.data.vat), 0)
  const label = r => r.data.desc || whatLabel(r.data) || 'Receipt'
  const cur = withR.find(r => r.id === sel)
  const share = async r => {
    try {
      const blob = await getFile(r.data.receipt.path)
      if (!blob) throw new Error('This photo is not on this phone yet')
      const name = (label(r) + ' ' + (r.data.date || '')).trim().replace(/[^\w\- ]+/g, '') + (blob.type === 'application/pdf' ? '.pdf' : '.jpg')
      await shareOrDownload(new File([blob], name, { type: blob.type }), job.data.name || '')
    } catch (e) { if (e.name !== 'AbortError') alert("Couldn't send it: " + e.message) }
  }
  return (
    <JobShell job={job} tab="receipts" title="Receipts">
      {withR.length > 0 && <section className="card rc-sum">
        <div><span>Receipts</span><b>{withR.length}</b></div>
        <div><span>Total</span><b>{money(total)}</b></div>
        {vat > 0 && <div><span>VAT on them</span><b>{money(vat)}</b></div>}
      </section>}
      {withR.length > 1 && <div className="rc-sort">
        <button className={sort === 'new' ? 'on' : ''} onClick={() => setSort('new')}>Newest first</button>
        <button className={sort === 'big' ? 'on' : ''} onClick={() => setSort('big')}>Biggest first</button>
      </div>}
      {rows.length === 0
        ? <Empty icon="receipt" title="No receipts on this job yet" text="When you add a cost to this job with a receipt photo, it shows here." />
        : <div className="rc-grid">{rows.map(r => (
          <button key={r.id} className="rc-tile" onClick={() => setSel(r.id)}>
            <span className="rc-thumb">{r.data.receipt.thumb ? <img src={r.data.receipt.thumb} alt="" /> : <Icon name="receipt" size={28} />}</span>
            <b className="rc-amt">{money(num(r.data.amount))}</b>
            <span className="rc-name">{label(r)}</span>
            <span className="rc-date">{r.data.date ? niceDate(r.data.date) : 'No date'}</span>
          </button>))}</div>}
      {missing.length > 0 && <p className="small muted rc-missing">{missing.length} cost{missing.length > 1 ? 's' : ''} on this job {missing.length > 1 ? 'have' : 'has'} no receipt photo ({money(missing.reduce((s, r) => s + num(r.data.amount), 0))}). <button className="link-btn" onClick={() => nav(`/job/${id}/money`)}>See the job's money</button></p>}
      {cur && <Sheet open onClose={() => setSel(null)} title={label(cur)}>
        <div className="rc-big">{cur.data.receipt.thumb ? <img src={cur.data.receipt.thumb} alt="" onClick={() => openPath(cur.data.receipt.path)} /> : <Icon name="receipt" size={40} />}</div>
        <div className="rc-facts">
          <div><span>Amount</span><b>{money(num(cur.data.amount))}</b></div>
          {num(cur.data.vat) > 0 && <div><span>VAT</span><b>{money(num(cur.data.vat))}</b></div>}
          <div><span>Date</span><b>{cur.data.date ? niceDate(cur.data.date) : '–'}</b></div>
          <div><span>For</span><b>{whatLabel(cur.data) || '–'}</b></div>
        </div>
        <div className="sheet-actions" style={{ marginBottom: 10 }}>
          <button className="btn ghost" onClick={() => share(cur)}><Icon name="share" size={18} /> Send</button>
          <button className="btn primary" onClick={() => openPath(cur.data.receipt.path)}>Open full size</button>
        </div>
        <button className="btn ghost" style={{ width: '100%' }} onClick={() => nav(`/money?open=${cur.id}`)}>Open the payment</button>
      </Sheet>}
    </JobShell>
  )
}
