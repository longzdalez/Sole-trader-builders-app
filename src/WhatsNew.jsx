// "What's new" pop-up. public/whatsnew.json lists the releases, newest first. Add an entry whenever you publish a change.
// - On opening the app (and coming back to it), anything the person hasn't seen yet pops up.
// - If the live list is newer than the version running on the phone, the pop-up offers Update now.
import { useEffect, useState } from 'react'
import { Sheet, Icon } from './ui'
import { P } from './trades'

const KEY = P + 'news_seen'
/* global __RELEASE__ */
const RUNNING = typeof __RELEASE__ === 'undefined' ? '0' : __RELEASE__

async function load() {
  try { const r = await fetch('./whatsnew.json', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); return Array.isArray(j) ? j : [] } } catch { }
  return null
}
const isNewcomer = () => { try { return Object.keys(JSON.parse(localStorage.getItem(P + 'records') || '{}')).length === 0 } catch { return true } }

export function useNews() {
  const [news, setNews] = useState(null)
  useEffect(() => {
    let last = 0
    const go = async () => { if (Date.now() - last < 5 * 60 * 1000) return; last = Date.now(); const n = await load(); if (n) setNews(n) }
    go()
    const vis = () => document.visibilityState === 'visible' && go()
    document.addEventListener('visibilitychange', vis)
    return () => document.removeEventListener('visibilitychange', vis)
  }, [])
  return news
}

export function allNews(news) { return news || [] }

export default function WhatsNew({ forceOpen, onClose }) {
  const news = useNews()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!news || !news.length) return
    const seen = localStorage.getItem(KEY)
    // Someone brand new has nothing to catch up on
    if (seen === null && isNewcomer()) { localStorage.setItem(KEY, news[0].id); return }
    if ((seen || '') < news[0].id) setOpen(true)
  }, [news])
  const shown = forceOpen ? (news || []).slice(0, 3) : (news || []).filter(n => n.id > (localStorage.getItem(KEY) || '')).slice(0, 3)
  const isOpen = (open || forceOpen) && shown.length > 0
  const outdated = news && news[0] && news[0].id > RUNNING
  const done = () => { if (news?.[0]) localStorage.setItem(KEY, news[0].id); setOpen(false); onClose && onClose() }
  const update = async () => {
    setBusy(true)
    if (news?.[0]) localStorage.setItem(KEY, news[0].id)
    try { const reg = await navigator.serviceWorker?.getRegistration(); await reg?.update() } catch { }
    location.reload()
  }
  return (
    <Sheet open={isOpen} onClose={done} title={shown.length > 1 ? "What's new" : 'New in the app'}>
      <div className="whatsnew">
        {shown.map(n => (
          <section key={n.id} className="wn-entry">
            <h3><Icon name="star" size={18} /> {n.title}</h3>
            {n.items.map((it, i) => <div key={i} className="wn-item"><b>{it.title}</b><p>{it.text}</p></div>)}
          </section>
        ))}
        {outdated && !forceOpen
          ? <><button className="btn primary wide" disabled={busy} onClick={update}>{busy ? 'Updating…' : 'Update now'}</button><button className="link-btn" onClick={done}>Later</button></>
          : <button className="btn primary wide" onClick={done}>Got it</button>}
      </div>
    </Sheet>
  )
}
