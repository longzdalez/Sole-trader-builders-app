// Settings → Send feedback. Goes into the Supabase "feedback" table when online backup is set up,
// otherwise opens an email to the support address in public/config.js.
import { useState } from 'react'
import { supabase, cloudEnabled, useStatus } from './store'
import { Icon } from './ui'

const cfg = window.APP_CONFIG || {}
export const APP_VERSION = '1.1.0'

export function FeedbackCard() {
  const st = useStatus()
  const [msg, setMsg] = useState('')
  const [contact, setContact] = useState('')
  const [done, setDone] = useState('')
  const [busy, setBusy] = useState(false)
  if (!cloudEnabled && !cfg.supportEmail) return null
  const send = async () => {
    const text = msg.trim()
    if (!text) return setDone('Type a message first.')
    setBusy(true); setDone('')
    const device = navigator.userAgent.slice(0, 200)
    try {
      if (cloudEnabled) {
        const { error } = await supabase.from('feedback').insert({ message: text, contact: contact.trim() || st.email || null, app_version: APP_VERSION, device })
        if (error) throw error
        setMsg(''); setDone('Thanks, your message has been sent.')
      } else {
        location.href = `mailto:${cfg.supportEmail}?subject=${encodeURIComponent('Sole Traders feedback')}&body=${encodeURIComponent(`${text}\n\n(App ${APP_VERSION})`)}`
        setDone('Your email app should open with the message ready to send.')
      }
    } catch (e) { setDone("Couldn't send it: " + (e.message || e) + '. Please try again when you have signal.') }
    setBusy(false)
  }
  return (
    <section className="card">
      <div className="card-head"><h2>Send feedback</h2></div>
      <p className="small muted" style={{ marginTop: 0 }}>Something not working, or an idea to make the app better? Tell us here. We read every message.</p>
      <label className="field"><span>Your message</span><textarea id="fb-msg" rows={4} value={msg} onChange={e => setMsg(e.target.value)} /></label>
      {cloudEnabled && !st.email && <label className="field"><span>Your email or phone (if you'd like a reply)</span><input id="fb-contact" value={contact} onChange={e => setContact(e.target.value)} /></label>}
      <button className="btn primary wide" disabled={busy} onClick={send}><Icon name="share" size={18} /> Send</button>
      {done && <p className="small muted" style={{ marginBottom: 0 }}>{done}</p>}
    </section>
  )
}
