// Feedback and crash reports for testers.
// - "Send feedback" (home header, Settings, Help, and the crash screen) opens the person's email app,
//   addressed to FEEDBACK_EMAIL with the details that help fix things already filled in.
// - ErrorBoundary: if a screen ever breaks, a friendly page shows instead of a blank screen. Data is never touched.
// - The last few errors are kept on the phone and added to the next report.
import { Component, useEffect, useState } from 'react'
import { Icon, Sheet } from './ui'
import { P, TRADE } from './trades'

export const FEEDBACK_EMAIL = 'tradesolo.app@gmail.com'
const LS_ERR = P + 'errors'
const BUILD = typeof __RELEASE__ !== 'undefined' ? __RELEASE__ : 'dev'

export function logError(err, where = '') {
  try {
    const list = JSON.parse(localStorage.getItem(LS_ERR) || '[]')
    list.unshift({ at: new Date().toISOString(), where, msg: String(err?.message || err).slice(0, 300), stack: String(err?.stack || '').split('\n').slice(0, 4).join(' | ').slice(0, 500) })
    localStorage.setItem(LS_ERR, JSON.stringify(list.slice(0, 8)))
  } catch { }
}
if (typeof window !== 'undefined') {
  window.addEventListener('error', e => logError(e.error || e.message, 'page'))
  window.addEventListener('unhandledrejection', e => logError(e.reason, 'promise'))
}

function details(extra) {
  let errs = []
  try { errs = JSON.parse(localStorage.getItem(LS_ERR) || '[]').slice(0, 3) } catch { }
  const ua = navigator.userAgent
  const phone = (ua.match(/\(([^)]+)\)/) || [])[1] || ua
  return [
    '',
    '----- Please leave this bit, it helps fix things -----',
    `Screen: ${location.hash.replace('#', '') || '/'}`,
    `App: TradeSolo ${BUILD} · trade ${TRADE.id}`,
    `Phone: ${phone}`,
    `Screen size: ${window.innerWidth}×${window.innerHeight}${matchMedia('(display-mode: standalone)').matches ? ' · installed' : ''}`,
    `Online: ${navigator.onLine ? 'yes' : 'no'}`,
    extra ? `Problem: ${extra}` : '',
    ...errs.map(e => `Error ${e.at.slice(0, 16)} (${e.where}): ${e.msg} ${e.stack}`),
  ].filter(Boolean).join('\n')
}

export function sendFeedback(kind, text, extra) {
  const subject = `TradeSolo ${kind}${text ? ': ' + text.split('\n')[0].slice(0, 60) : ''}`
  const body = (text || '') + '\n' + details(extra)
  location.href = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

export const openFeedback = (kind) => window.dispatchEvent(new CustomEvent('open-feedback', { detail: kind }))

const KINDS = [['problem', 'Something\'s not working'], ['idea', 'An idea'], ['love', 'Something I like']]

// Mounted once in App; opened from anywhere with openFeedback()
export function FeedbackHost() {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState('problem')
  const [text, setText] = useState('')
  useEffect(() => { const h = e => { if (typeof e.detail === 'string') setKind(e.detail); setOpen(true) }; window.addEventListener('open-feedback', h); return () => window.removeEventListener('open-feedback', h) }, [])
  if (!open) return null
  const send = () => { sendFeedback(kind === 'problem' ? 'problem' : kind === 'idea' ? 'idea' : 'feedback', text); setOpen(false); setText('') }
  return (
    <Sheet open onClose={() => setOpen(false)} title="Send feedback">
      <p className="small muted" style={{ marginTop: 0 }}>Tell us what's wrong, what's missing or what you like. It opens your email with everything filled in. Just press send.</p>
      <div className="chips" style={{ marginBottom: 12 }}>
        {KINDS.map(([k, l]) => <button key={k} className={'chip' + (kind === k ? ' on' : '')} onClick={() => setKind(k)}>{l}</button>)}
      </div>
      <label className="field"><span>{kind === 'problem' ? 'What happened? What were you trying to do?' : kind === 'idea' ? 'What would make the app better?' : 'What do you like?'}</span>
        <textarea rows={5} value={text} onChange={e => setText(e.target.value)} placeholder="Type or use the microphone on your keyboard" autoFocus />
      </label>
      <div className="sheet-actions">
        <button className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>
        <button className="btn primary" onClick={send}><Icon name="mail" size={18} /> Open email</button>
      </div>
      <p className="small muted" style={{ marginBottom: 0 }}>Goes to {FEEDBACK_EMAIL}. Your jobs and money are never sent.</p>
    </Sheet>
  )
}

// "How's TradeSolo working for you?" – asks once the person has used the app for a few days (on 2+ different days),
// then one more check-in about a week later. "Maybe later" asks again in 3 days. Never more than 3 times in all.
const ASK = P + 'ask_feedback'   // { first: 'YYYY-MM-DD', days: [...], asked: n, next: 'YYYY-MM-DD' }
const dayStr = (d = new Date()) => d.toISOString().slice(0, 10)
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return dayStr(d) }
const readAsk = () => { try { return JSON.parse(localStorage.getItem(ASK) || 'null') } catch { return null } }
const saveAsk = a => { try { localStorage.setItem(ASK, JSON.stringify(a)) } catch { } }

export function AskFeedback() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const today = dayStr()
    let a = readAsk() || { first: today, days: [], asked: 0, next: addDays(3) }
    if (!a.days.includes(today)) a.days = [...a.days, today].slice(-30)
    saveAsk(a)
    if (a.asked >= 3 || today < a.next || a.days.length < 2) return
    // Wait a moment so it never lands on top of What's new or something the person is doing
    const t = setTimeout(() => {
      const busy = document.querySelector('.sheet-backdrop') || (location.hash.replace('#', '') || '/') !== '/'
      if (!busy) setOpen(true)
    }, 6000)
    return () => clearTimeout(t)
  }, [])
  if (!open) return null
  const answered = kind => {
    const a = readAsk(); a.asked++; a.next = addDays(7); saveAsk(a)
    setOpen(false); openFeedback(kind)
  }
  const later = () => { const a = readAsk(); a.asked++; a.next = addDays(3); saveAsk(a); setOpen(false) }
  return (
    <Sheet open onClose={later} title="How's TradeSolo working for you?">
      <p className="small muted" style={{ marginTop: 0 }}>You've been using the app for a few days. A quick word helps make it better for every tradesperson. It only takes a minute.</p>
      <div className="ask-fb">
        <button onClick={() => answered('love')}><span>👍</span><b>Going well</b><em>Tell us what you like</em></button>
        <button onClick={() => answered('problem')}><span>👎</span><b>Something's wrong</b><em>Something broken or confusing</em></button>
        <button onClick={() => answered('idea')}><span>💡</span><b>I've got an idea</b><em>Something you wish it did</em></button>
      </div>
      <button className="btn ghost wide" style={{ marginTop: 10 }} onClick={later}>Maybe later</button>
    </Sheet>
  )
}

// A broken screen shows this instead of going blank
export class ErrorBoundary extends Component {
  constructor(p) { super(p); this.state = { err: null } }
  static getDerivedStateFromError(err) { return { err } }
  componentDidCatch(err, info) { logError(err, 'screen ' + (info?.componentStack || '').split('\n').filter(Boolean)[0]?.trim()) }
  componentDidUpdate(prev) { if (this.state.err && prev.route !== this.props.route) this.setState({ err: null }) }
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div className="page crash">
        <main className="content">
          <section className="card crash-card">
            <div className="crash-ic"><Icon name="info" size={34} /></div>
            <h2>Sorry, this screen hit a problem</h2>
            <p className="muted">Your jobs, money and everything else are safe. Nothing has been lost.</p>
            <button className="btn orange wide" onClick={() => sendFeedback('crash report', '', String(this.state.err?.message || this.state.err))}><Icon name="mail" size={18} /> Send us a report</button>
            <button className="btn primary wide" onClick={() => { this.setState({ err: null }); location.hash = '#/' }}>Back to home</button>
            <button className="btn ghost wide" onClick={() => location.reload()}>Reload the app</button>
          </section>
        </main>
      </div>
    )
  }
}
