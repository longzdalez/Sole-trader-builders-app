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

export const openFeedback = () => window.dispatchEvent(new Event('open-feedback'))

const KINDS = [['problem', 'Something\'s not working'], ['idea', 'An idea'], ['love', 'Something I like']]

// Mounted once in App; opened from anywhere with openFeedback()
export function FeedbackHost() {
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState('problem')
  const [text, setText] = useState('')
  useEffect(() => { const h = () => setOpen(true); window.addEventListener('open-feedback', h); return () => window.removeEventListener('open-feedback', h) }, [])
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
