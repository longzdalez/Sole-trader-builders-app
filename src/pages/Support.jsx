// Help & support: email support (with the phone's details attached), quick problem/idea buttons,
// common questions, and the legal links. Reached from the speech bubble on the home page and from Settings.
import { useState } from 'react'
import { TopBar, Icon } from '../ui'
import { back, nav } from '../router'
import { FEEDBACK_EMAIL, sendFeedback, openFeedback } from '../feedback'

const TOPICS = [['question', 'A question about the app'], ['problem', 'Something isn\'t working'], ['account', 'My login, backup or data'], ['billing', 'Payments or subscription'], ['other', 'Something else']]

const FAQ = [
  ['Does TradeSolo cost anything?', 'It\'s free while we test it. If we ever start charging, you\'ll see the price first and nobody is moved onto a paid plan without choosing it.'],
  ['How do I keep my jobs safe or move to a new phone?', 'Turn on Cloud backup in Settings (Your data → Cloud backup) and sign in with the same email on your new phone. You can also save a backup file in Settings → Back up your jobs.'],
  ['Does it work without signal?', 'Yes. Everything saves on your phone and backs up next time you\'re online.'],
  ['The AI helper isn\'t showing or working', 'The AI helpers (Talk a quote and Write a message) need a free login: Settings → Cloud backup → create your login. Check you\'re online too.'],
  ['I\'ve forgotten my password', 'Email us from the address you signed up with and we\'ll help you get back in. Your jobs are still on your phone.'],
  ['Can it send my tax to HMRC?', 'The HMRC link for Making Tax Digital is built and waiting for HMRC\'s approval. Until then, use Money centre → Tax and the spreadsheet for your accountant. Partnerships can\'t send through the app (see Settings → Partnership → How tax works).'],
  ['How do I delete my account and data?', 'Delete jobs in the app, or email us and we\'ll delete your login and everything backed up within 30 days.'],
]

export default function Support() {
  const [topic, setTopic] = useState('question')
  const [text, setText] = useState('')
  const [copied, setCopied] = useState(false)
  const send = () => sendFeedback(TOPICS.find(t => t[0] === topic)[1], text.trim())
  const copy = () => navigator.clipboard?.writeText(FEEDBACK_EMAIL).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800) })
  return (
    <div className="page">
      <TopBar title="Help & support" sub="We're here to help" onBack={() => back('/')} />
      <main className="content">
        <section className="card sup-email">
          <div className="card-head"><h2><Icon name="mail" size={22} /> Email support</h2></div>
          <p className="small" style={{ marginTop: 0 }}>Ask us anything. A real person reads every email, and we aim to reply <b>within 1 working day</b> (Monday to Friday).</p>
          <label className="field"><span>What's it about?</span>
            <select value={topic} onChange={e => setTopic(e.target.value)}>{TOPICS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field"><span>Your message</span>
            <textarea rows={4} value={text} onChange={e => setText(e.target.value)} placeholder="Tell us what you need help with. Screenshots help too: you can add them in your email app." /></label>
          <button className="btn primary wide" onClick={send}><Icon name="mail" size={18} /> Open my email to send</button>
          <p className="small muted" style={{ margin: '10px 0 0' }}>Your email app opens with your message and a few phone details that help us fix things. Or email us direct:{' '}
            <button className="link-btn" onClick={copy}>{copied ? 'Copied ✓' : FEEDBACK_EMAIL}</button></p>
        </section>

        <div className="two">
          <button className="card sup-quick" onClick={() => openFeedback('problem')}><span>👎</span><b>Report a problem</b><em>Something broken or wrong</em></button>
          <button className="card sup-quick" onClick={() => openFeedback('idea')}><span>💡</span><b>Suggest an idea</b><em>Something you wish it did</em></button>
        </div>

        <button className="card help-link" onClick={() => nav('/help')}>
          <span className="q-ic green"><Icon name="docs" size={24} /></span>
          <span><b>How to use the app</b><br /><span className="small muted">Simple steps for everything</span></span>
          <Icon name="right" size={20} />
        </button>

        <section className="card">
          <div className="card-head"><h2>Common questions</h2></div>
          {FAQ.map(([q, a]) => <details key={q} className="sup-faq"><summary>{q}</summary><p>{a}</p></details>)}
        </section>

        <div className="legal-links">
          <a href="./terms.html" target="_blank" rel="noopener">Terms of service</a>
          <a href="./terms.html#rights" target="_blank" rel="noopener">Your consumer rights</a>
          <a href="./privacy.html" target="_blank" rel="noopener">Privacy policy</a>
          <a href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('Delete my TradeSolo account')}`}>Delete my account</a>
        </div>
      </main>
    </div>
  )
}
