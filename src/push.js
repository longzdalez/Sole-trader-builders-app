// Lock-screen reminders: real push notifications sent by the server at the right time, even when the app is closed.
// Needs a Cloud backup login. The phone signs up once (push_subs); the app keeps its upcoming reminders in
// push_queue, and the server's timer sends each one when it's due (supabase/functions/push).
import { supabase, cloudEnabled, status, list } from './store'
import { P } from './trades'
import { parseYmd, ymd, today, shortDate } from './util'

const LS_PUSH = P + 'push_on', LS_SENTQ = P + 'push_queue_hash'
export const pushPossible = () => cloudEnabled && 'serviceWorker' in navigator && 'PushManager' in window
export const pushOn = () => localStorage.getItem(LS_PUSH) === '1'

const b64ToBytes = s => { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)) }

// Sign this phone up for pushes (asks for notification permission if needed)
export async function enablePush() {
  if (!pushPossible()) throw new Error("This phone can't get lock-screen reminders from the browser.")
  if (!status.signedIn) throw new Error('Sign in to Cloud backup first (Settings → Your data → Cloud backup), so the reminders know which phone is yours.')
  if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them for TradeSolo in your phone settings, then try again.')
  const reg = await navigator.serviceWorker.ready
  const { data, error } = await supabase.functions.invoke('push', { body: { action: 'key' } })
  if (error || !data?.key) throw new Error("Couldn't reach the reminder service. Check you're online and try again.")
  let sub = await reg.pushManager.getSubscription()
  if (sub && sub.options?.applicationServerKey) {
    const have = btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    if (have !== data.key) { await sub.unsubscribe(); sub = null }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(data.key) })
  const j = sub.toJSON()
  const { error: e2 } = await supabase.from('push_subs').upsert({ endpoint: j.endpoint, sub: j }, { onConflict: 'endpoint' })
  if (e2) throw new Error("Couldn't save this phone for reminders. Please try again.")
  localStorage.setItem(LS_PUSH, '1')
  localStorage.removeItem(LS_SENTQ)
  syncPushQueue(true)
}
export async function disablePush() {
  localStorage.setItem(LS_PUSH, '0')
  try {
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription()
    if (sub) { await supabase?.from('push_subs').delete().eq('endpoint', sub.endpoint); await sub.unsubscribe() }
  } catch { }
}
export async function testPush() {
  const { data, error } = await supabase.functions.invoke('push', { body: { action: 'test' } })
  if (error) throw new Error("Couldn't send a test. Check you're signed in and online.")
  if (!data?.sent) throw new Error("The test didn't reach this phone. Turn lock-screen reminders off and on again.")
  return data.sent
}

// Everything still to come: to-do reminders at their time, and urgent items at 8am two days before they're due
function upcoming() {
  const now = Date.now(), until = now + 60 * 864e5
  const jobs = Object.fromEntries(list('job').map(j => [j.id, j]))
  const live = r => !r.job_id || (jobs[r.job_id] && jobs[r.job_id].data.status !== 'finished')
  const name = r => r.job_id && jobs[r.job_id] ? jobs[r.job_id].data.name + ': ' : ''
  const at8 = date => { const d = parseYmd(date); d.setDate(d.getDate() - 2); d.setHours(8, 0, 0, 0); return d.getTime() }
  const out = []
  list('todo', r => r.data.remind && !r.data.done && r.data.text && live(r)).forEach(r => {
    const t = new Date(r.data.remind).getTime()
    out.push({ id: `${r.id}@${r.data.remind}`, t, title: `Reminder: ${r.data.text}`, body: `${name(r)}${shortDate(r.data.remind.slice(0, 10))} at ${r.data.remind.slice(11, 16)}`, url: r.job_id ? `#/job/${r.job_id}/todos` : '#/' })
  })
  const urgent = r => r.data.urgency === 'red' && !r.data.done && r.data.date && r.data.text && live(r)
  const folders = Object.fromEntries(list('folder').map(f => [f.id, f]))
  list('material', r => urgent(r) && folders[r.data.folder_id]).forEach(r => out.push({ id: r.id + r.data.date, t: at8(r.data.date), title: `Urgent: order ${r.data.text}`, body: `${name(r)}needed ${shortDate(r.data.date)}`, url: `#/job/${r.job_id}/folder/${r.data.folder_id}` }))
  list('todo', r => urgent(r)).forEach(r => out.push({ id: r.id + r.data.date, t: at8(r.data.date), title: `Urgent to-do: ${r.data.text}`, body: `${name(r)}${shortDate(r.data.date)}`, url: r.job_id ? `#/job/${r.job_id}/todos` : '#/' }))
  list('task', r => urgent(r)).forEach(r => out.push({ id: r.id + r.data.date, t: at8(r.data.date), title: `Urgent: ${r.data.text}`, body: `${name(r)}planned for ${shortDate(r.data.date)}`, url: `#/job/${r.job_id}/schedule` }))
  // Only ones still in the future: anything already due is shown by the app itself when it's open
  return out.filter(x => x.t > now + 60e3 && x.t < until)
}

// Keep the server's list in step with the app (quietly, at most every few seconds, only when something changed)
let timer = null
export function syncPushQueue(now = false) {
  if (!pushOn() || !status.signedIn || !supabase) return
  clearTimeout(timer)
  timer = setTimeout(async () => {
    try {
      const items = upcoming()
      const hash = JSON.stringify(items.map(i => [i.id, i.t, i.title]))
      if (localStorage.getItem(LS_SENTQ) === hash) return
      const rows = items.map(i => ({ id: i.id, at: new Date(i.t).toISOString(), title: i.title, body: i.body, url: i.url }))
      if (rows.length) { const { error } = await supabase.from('push_queue').upsert(rows, { onConflict: 'user_id,id' }); if (error) return }
      // Take off reminders that were deleted, done or moved (but never partner checks or ones already sent)
      const { data: old } = await supabase.from('push_queue').select('id').is('sent_at', null).gt('at', new Date().toISOString())
      const keep = new Set(rows.map(r => r.id)), gone = (old || []).map(r => r.id).filter(id => !keep.has(id) && !id.startsWith('chk-'))
      if (gone.length) await supabase.from('push_queue').delete().in('id', gone)
      localStorage.setItem(LS_SENTQ, hash)
    } catch { }
  }, now ? 50 : 4000)
}
