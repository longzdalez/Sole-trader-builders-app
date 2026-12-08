// "Write it for me": AI drafts a customer message (chase a payment, follow up a quote, running late...).
// Opened from a job (Client card) and from the To chase card. The draft is always shown for checking and
// editing before it's sent by WhatsApp, text or email, or copied.
import { useState } from 'react'
import { Sheet, Icon } from './ui'
import { useSettings } from './pages/Settings'
import { whatsApp } from './files'
import { askAI, aiPossible } from './ai'
import { payUrl } from './payments'

const PURPOSES = [
  ['chase_payment', 'Chase a payment'], ['quote_follow_up', 'Follow up a quote'], ['running_late', 'Running late'],
  ['reminder', 'Visit reminder'], ['job_update', 'Job update'], ['enquiry_reply', 'Reply to an enquiry'],
  ['thank_review', 'Thanks + ask for a review'], ['custom', 'Something else'],
]
const CHANNELS = [['WhatsApp', 'WhatsApp'], ['Text', 'Text'], ['Email', 'Email']]
const TONES = ['Friendly', 'Formal', 'Firm']

export { aiPossible }

// job: a job record (optional). preset: { purpose, amount, invoice, due, details }
export function WriteMessageSheet({ job, preset = {}, onClose }) {
  const s = useSettings()
  const j = { ...(job?.data || {}), ...(preset.phone ? { clientPhone: preset.phone } : {}) }
  const [purpose, setPurpose] = useState(preset.purpose || 'chase_payment')
  const [channel, setChannel] = useState(j.clientPhone ? 'WhatsApp' : j.clientEmail ? 'Email' : 'WhatsApp')
  const [tone, setTone] = useState(preset.purpose === 'chase_payment' && preset.overdue ? 'Firm' : 'Friendly')
  const [details, setDetails] = useState(preset.details || '')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const b = s.business || {}
  const pay = payUrl(b, Number(preset.amount) || 0)
  const payment = [pay && `Pay by card: ${pay}`, b.accountNo && `Bank transfer: ${[b.bankName, b.sortCode, b.accountNo].filter(Boolean).join(', ')}`].filter(Boolean).join('. ')
  const write = async () => {
    setBusy(true); setErr('')
    try {
      const r = await askAI('message', {
        purpose, channel, tone, details, business: b.name || '', me: s.myName || '', customer: j.client || preset.customer || '',
        job: [j.name, j.address?.split('\n')[0]].filter(Boolean).join(', '), amount: preset.amount, invoice: preset.invoice, due: preset.due,
        payment: purpose === 'chase_payment' ? payment : '',
      })
      setText(r.text)
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const send = () => {
    if (channel === 'Email') location.href = `mailto:${j.clientEmail || ''}?body=${encodeURIComponent(text)}`
    else if (channel === 'Text') location.href = `sms:${j.clientPhone || ''}?&body=${encodeURIComponent(text)}`
    else whatsApp(j.clientPhone || '', text)
  }
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { } }
  return (
    <Sheet open onClose={onClose} title="Write it for me">
      <p className="small muted" style={{ marginTop: 0 }}><span className="ai-spark">✦</span> AI writes the message{j.client ? ` to ${j.client}` : ''}. You check it before it goes.</p>
      <div className="chips" style={{ marginBottom: 10 }}>{PURPOSES.map(([k, l]) => <button key={k} className={'chip' + (purpose === k ? ' on' : '')} onClick={() => setPurpose(k)}>{l}</button>)}</div>
      <div className="two">
        <label className="field"><span>Sending by</span><select value={channel} onChange={e => setChannel(e.target.value)}>{CHANNELS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="field"><span>Tone</span><select value={tone} onChange={e => setTone(e.target.value)}>{TONES.map(t => <option key={t}>{t}</option>)}</select></label>
      </div>
      <label className="field"><span>{purpose === 'custom' ? 'What should it say?' : 'Anything to add? (optional)'}</span>
        <textarea rows={3} value={details} onChange={e => setDetails(e.target.value)} placeholder={purpose === 'running_late' ? 'e.g. about 30 minutes, stuck at the merchants' : purpose === 'custom' ? 'e.g. tell them the tiles are delayed until Friday' : 'e.g. second reminder, they said they\'d pay last week'} />
      </label>
      <button className="btn orange wide" disabled={busy || (purpose === 'custom' && details.trim().length < 5)} onClick={write}>{busy ? 'Writing…' : <><span className="ai-spark">✦</span> {text ? 'Write it again' : 'Write it'}</>}</button>
      {err && <p className="error">{err}</p>}
      {text && <>
        <label className="field" style={{ marginTop: 12 }}><span>Your message (change anything you like)</span><textarea rows={7} value={text} onChange={e => setText(e.target.value)} /></label>
        <div className="two">
          <button className="btn primary" onClick={send}><Icon name={channel === 'Email' ? 'mail' : 'chat'} size={18} /> Send by {channel}</button>
          <button className="btn ghost" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        </div>
      </>}
    </Sheet>
  )
}
