// ✦ Ask TradeSolo: a chat that answers "how do I…" from the app's own help, and questions about your money
// from your recent entries ("show me my last 10 entries", "why has my profit dropped?"). It can't change anything:
// entries it mentions come back as tappable rows that open the payment so you can fix it yourself.
import { useRef, useState, useEffect } from 'react'
import { Sheet } from './ui'
import { askAI } from './ai'
import { money, today } from './util'
import { allItems, tally } from './ledger'
import { nav } from './router'
import { TOPICS } from './pages/Help'
import { recentEntries } from './pages/MoneyCentre'

const EXTRA_GUIDE = [
  'Settings (cog, top right of home): Working in (switch trade), Your business, Invoices/payments/enquiries, Your trades, Just me or partnership, Cloud backup, Back up your jobs, For your accountant, Reminders, Easier to read, Colours, Help & support. Tap a section title to open it.',
  'Money centre (tap the money box on home): tabs Money, Jobs, Tax. Magnifying glass at the top = search payments by name, shop, job or amount. "Last 10 entered" button = the most recently typed-in payments with profit after each.',
  'Checking your money (Money centre, top): Transactions = pick dates (this month, last month, quarter, tax year, all, pick dates), filter by type and checked/not checked, group by job or who/shop, totals at the bottom, share as a spreadsheet. Check these = payments that look like mistakes (entered twice, much bigger than usual, wrong way round, odd dates, amounts read off receipt photos); tap It\'s right or Open to fix. Tick the box next to a payment once matched with the bank statement; Bank check can tick all matches at once. Open any payment to see its History of changes.',
  'To fix a wrong payment: open it from the Money centre list, search or Last 10 entered, then change the amount/date/type, or delete it.',
  'Job documents: open a job → More → Documents → folders (Calculations, Drawings, Quotes, Invoices, your own). Hold a document to move it.',
  'Measurements & site notes: inside a job, above Professional services. Quick add like "Kitchen 4.2 x 3.6 x 2.4".',
  'AI helper on home: Talk a quote, Write a message, Ask TradeSolo. Needs a Cloud backup login.',
  'Partnership: changes your partner makes to money wait in "changes to check" on the home page until you confirm each one.',
  'Help & support: speech bubble on home. Email support, report a problem, ideas, common questions.',
]
const guideText = () => [...TOPICS.map(t => `${t.t}: ${t.s.join(' ')}`), ...EXTRA_GUIDE].join('\n')

function dataText(owners) {
  const items = allItems(owners), t = tally(items, owners)
  const recent = recentEntries(items).slice(0, 40)
  const refs = {}
  const lines = recent.map((it, i) => {
    const ref = 'e' + (i + 1); refs[ref] = it
    const sign = it.kind === 'income' ? '+' : it.kind === 'expense' || it.kind === 'drawing' ? '-' : ''
    return `${ref} | entered ${it.enteredAt.slice(0, 16).replace('T', ' ')}${it.edited ? ' (edited)' : ''} | date ${it.date} | ${it.kind} | ${sign}£${it.amount.toFixed(2)} | ${it.desc || ''} | ${it.cat || ''} | job: ${it.jobName || '-'}`
  })
  const text = `Totals (all entries): money in ${money(t.moneyIn)}, money out ${money(t.moneyOut)}, profit ${money(t.profit)}, paid to yourself ${money(t.drew)}. Number of payments: ${items.length}.\nMost recently entered first (ref | when typed in | payment date | type | amount | description | category | job):\n${lines.join('\n') || '(none yet)'}`
  return { text, refs }
}

export function AskSheet({ owners, onClose, start = '' }) {
  const [msgs, setMsgs] = useState([{ who: 'ai', text: "Hi! Ask me how to do anything in TradeSolo, or about your money, like \"Show me the last 10 things I entered\" or \"Why has my profit gone down?\"" }])
  const [q, setQ] = useState(start)
  const [busy, setBusy] = useState(false)
  const end = useRef()
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs.length, busy])
  const ask = async (text = q) => {
    text = text.trim(); if (!text || busy) return
    const history = msgs.slice(1)
    setMsgs(m => [...m, { who: 'me', text }]); setQ(''); setBusy(true)
    try {
      const { text: data, refs } = dataText(owners)
      const r = await askAI('ask', { question: text, guide: guideText(), data, today: today(), history })
      setMsgs(m => [...m, { who: 'ai', text: r.text || "Sorry, I couldn't work that out.", rows: (r.refs || []).map(x => refs[x]).filter(Boolean) }])
    } catch (e) { setMsgs(m => [...m, { who: 'ai', text: e.message, err: true }]) }
    setBusy(false)
  }
  const SUGGEST = ['Show me the last 10 things I entered', 'Does anything look wrong in my money?', 'How do I fix a wrong payment?', 'How do I back up my jobs?']
  return <Sheet open onClose={onClose} title="✦ Ask TradeSolo">
    <div className="ask-chat">
      {msgs.map((m, i) => <div key={i} className={'ask-msg ' + m.who + (m.err ? ' err' : '')}>
        <div className="ask-bubble">{m.text}</div>
        {m.rows?.length > 0 && <div className="ask-rows">{m.rows.map(it => <button key={it.key} className="ask-row" onClick={() => { onClose(); nav('/money?open=' + it.id) }}>
          <span><b>{it.desc || (it.kind === 'income' ? 'Money in' : 'Money out')}</b><span className="small muted"> {it.date}{it.jobName ? ' · ' + it.jobName : ''}</span></span>
          <b className={it.kind === 'income' ? 'pos' : 'neg'}>{it.kind === 'income' ? '+' : '−'}{money(it.amount)}</b>
        </button>)}</div>}
      </div>)}
      {busy && <div className="ask-msg ai"><div className="ask-bubble">Thinking…</div></div>}
      <div ref={end} />
    </div>
    {msgs.length === 1 && <div className="ask-suggest">{SUGGEST.map(s => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}</div>}
    <div className="ask-input">
      <textarea rows={2} value={q} onChange={e => setQ(e.target.value)} placeholder="Type or tap the mic on your keyboard…" onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask() } }} />
      <button className="btn primary" disabled={!q.trim() || busy} onClick={() => ask()}>Ask</button>
    </div>
    <p className="small muted" style={{ margin: '6px 0 0' }}>It reads your recent payments to answer. It can't change anything; tap an entry to open it.</p>
  </Sheet>
}
