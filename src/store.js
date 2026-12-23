import { P, TRADE } from './trades'
// Local-first data store. Every piece of data is a "record":
// { id, kind, job_id, data, deleted, updated_at }
// Records live in localStorage and, when Supabase is set up, sync live between phones.
import { createClient } from '@supabase/supabase-js'
import { useEffect, useState, useSyncExternalStore } from 'react'

const LS_RECORDS = P + 'records'
const LS_PENDING = P + 'pending'
const LS_SYNC = P + 'last_sync'

const cfg = window.APP_CONFIG || {}
export const cloudEnabled = !!(cfg.supabaseUrl && cfg.supabaseKey)
export const supabase = cloudEnabled ? createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } }) : null

let records = load(LS_RECORDS, {})
let pending = load(LS_PENDING, {})
let version = 0
const listeners = new Set()
export const status = { online: navigator.onLine, syncing: false, signedIn: false, error: '', ready: !cloudEnabled }

function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d } catch { return d } }
function save() {
  localStorage.setItem(LS_RECORDS, JSON.stringify(records))
  localStorage.setItem(LS_PENDING, JSON.stringify(pending))
}
function emit() { version++; listeners.forEach(l => l()) }
export function subscribe(l) { listeners.add(l); return () => listeners.delete(l) }

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

// ---- reading ----
export function get(id) { const r = records[id]; return r && !r.deleted ? r : null }
// Swipe-deletes wait 3 seconds, so an accidental swipe can be undone
const hidden = new Set()
let undo = null, undoTimer = null
export function list(kind, filter) {
  return Object.values(records).filter(r => r.kind === kind && !r.deleted && !hidden.has(r.id) && (!filter || filter(r)))
}
export function removeWithUndo(id, label) {
  if (undo) { clearTimeout(undoTimer); const u = undo; undo = null; hidden.delete(u.id); remove(u.id) }
  hidden.add(id); undo = { id, label }; emit()
  undoTimer = setTimeout(() => { const u = undo; undo = null; hidden.delete(u.id); remove(u.id); emit() }, 3000)
}
export function undoDelete() {
  if (!undo) return
  clearTimeout(undoTimer); hidden.delete(undo.id); undo = null; emit()
}
export function useUndo() { useVersion(); return undo }

// React hooks: re-render whenever any data changes.
export function useVersion() { return useSyncExternalStore(subscribe, () => version) }
export function useList(kind, filter, sort) {
  useVersion()
  const out = list(kind, filter)
  if (sort) out.sort(sort)
  return out
}
export function useRecord(id) { useVersion(); return id ? get(id) : null }
export function useStatus() { useVersion(); return { ...status } }

// ---- writing ----
export function put(kind, data, opts = {}) {
  const id = opts.id || uid()
  const prev = records[id]
  if (held[id]) { delete held[id]; saveHeld() }  // we've changed it ourselves, so there's nothing left to check
  const rec = {
    id, kind,
    job_id: opts.job_id !== undefined ? opts.job_id : prev?.job_id ?? null,
    data: opts.replace ? data : { ...(prev?.data || {}), ...data },
    deleted: false,
    updated_at: new Date().toISOString(),
  }
  if (!rec.data.created) rec.data.created = prev?.data?.created || new Date().toISOString()
  logHistory(rec, prev)
  stampForPartner(rec, prev, opts.query)
  records[id] = rec
  pending[id] = true
  save(); emit(); schedulePush()
  return rec
}
export function update(id, patch) {
  const r = records[id]; if (!r) return
  return put(r.kind, patch, { id })
}
export function remove(id, opts = {}) {
  const r = records[id]; if (!r) return
  if (held[id]) { delete held[id]; saveHeld() }
  records[id] = { ...r, data: { ...r.data }, deleted: true, updated_at: new Date().toISOString() }
  stampForPartner(records[id], r, opts.query)
  pending[id] = true
  save(); emit(); schedulePush()
}
// Remove a record and everything belonging to it (used for jobs and folders)
export function removeDeep(id) {
  Object.values(records).forEach(r => {
    if (r.deleted) return
    if (r.job_id === id || r.data?.folder_id === id) remove(r.id)
  })
  remove(id)
}

// ---- cloud sync ----
let pushTimer = null
function schedulePush() {
  if (!cloudEnabled) return
  clearTimeout(pushTimer)
  pushTimer = setTimeout(push, 400)
}

// Sends unsent changes in batches (the first sign-in on a phone that's been used offline can have thousands).
// A record changed again while its batch was sending stays pending and goes in the next push.
let pushing = false
async function push() {
  if (!status.signedIn || !myId || !navigator.onLine || pushing) return
  pushing = true
  try {
    const ids = Object.keys(pending).filter(id => records[id])
    Object.keys(pending).forEach(id => { if (!records[id]) delete pending[id] })
    for (let i = 0; i < ids.length; i += 200) {
      const batch = ids.slice(i, i + 200).map(id => records[id])
      const sent = Object.fromEntries(batch.map(r => [r.id, r.updated_at]))
      const { error } = await supabase.from('records').upsert(batch.map(r => ({ owner: myId, id: r.id, kind: r.kind, job_id: r.job_id, data: r.data, deleted: r.deleted })), { onConflict: 'owner,id' })
      if (error) { status.error = error.message; save(); emit(); return }
      Object.keys(sent).forEach(id => { if (records[id]?.updated_at === sent[id]) delete pending[id] })
      save()
    }
    status.error = ''
    emit()
  } finally { pushing = false }
  if (Object.keys(pending).length) schedulePush()
}

// TradeSolo is used by many tradespeople: every row in the cloud belongs to one owner, and files go in a
// folder named after that owner. A sole trader's owner is their own login; partners share a team, whose id is
// the owner of the partnership's records. See supabase/migrations.
let userId = null      // the signed-in login
let myId = null        // whose records these are: the login, or the partnership (team)
let memberIds = []     // partnership: both partners' login ids (older files can sit in either one's folder)
export const team = { id: null, members: [] }
const LS_UID = P + 'cloud_uid'     // the owner this phone last synced with
const LS_LOGIN = P + 'cloud_login' // the login that owner was for
const cloudPath = (path, who = myId) => `${who}/${path}`
// Signed in: start with what this phone knew last time, then check for a partnership (resolveOwner)
function adoptLogin(id) {
  userId = id
  myId = localStorage.getItem(LS_LOGIN) === id && localStorage.getItem(LS_UID) ? localStorage.getItem(LS_UID) : id
  if (localStorage.getItem(LS_UID) !== myId) adoptOwner(myId)
}
// The phone is now syncing with a different owner (new login, or joined a partnership):
// send everything already on the phone up to it and fetch everything from it
// Only entries the cloud doesn't have yet are sent up (see pull). The phone's copy of an entry the cloud already
// has must never overwrite it: the cloud's can be newer (your partner's changes), and a stale copy from this
// phone would silently undo them. Real unsent changes made on this phone stay in "pending" and still go up.
const LS_MERGE = P + 'cloud_merge'
function adoptOwner(owner) {
  myId = owner
  if (localStorage.getItem(LS_UID) === owner) return
  localStorage.setItem(LS_MERGE, '1')
  localStorage.removeItem(LS_SYNC)
  localStorage.removeItem(LS_FILES_SEEDED)
  localStorage.setItem(LS_UID, owner)
  localStorage.setItem(LS_LOGIN, userId)
  if (channel) { supabase.removeChannel(channel); channel = null }
  save()
}
// Is this login in a partnership? (Before the partnership set-up has been run on the server, it's just the login.)
async function resolveOwner() {
  try {
    const { data, error } = await supabase.rpc('team_info')
    if (error) throw error
    team.id = data?.team || null
    team.members = data?.members || []
    memberIds = team.members.map(m => m.id)
    if (team.members.length > 1 && !localStorage.getItem(LS_HELD_SINCE)) localStorage.setItem(LS_HELD_SINCE, new Date().toISOString())
  } catch { team.id = null; team.members = []; memberIds = [] }
  adoptOwner(team.id || userId)
  emit()
}
// Partnership invites: make a code for your partner, join with theirs, or leave
export async function createInvite() {
  const { data, error } = await supabase.rpc('create_invite')
  if (error) throw new Error(error.message)
  await resolveOwner(); startSync()
  return data
}
export async function joinTeam(code) {
  const { error } = await supabase.rpc('join_team', { invite: code })
  if (error) throw new Error(error.message)
  await resolveOwner(); await startSync()
}
export async function leaveTeam() {
  const { error } = await supabase.rpc('leave_team')
  if (error) throw new Error(error.message)
  await resolveOwner(); await startSync()
}

// ---- partnership: check each other's money changes ----
// Each money change made in a partnership carries who made it (_by) and what it was before (_prev).
// When the partner's change arrives it's held here, not shown, until this phone confirms it or says "Not right"
// (which puts it back how it was, on both phones, with a note for the partner to confirm in turn).
const CHECK_KINDS = new Set(['money', 'genpay', 'iou'])
const LS_HELD = P + 'held_changes', LS_HELD_SINCE = P + 'held_since'
let held = (() => { try { return JSON.parse(localStorage.getItem(LS_HELD) || '{}') || {} } catch { return {} } })()
function saveHeld() { try { localStorage.setItem(LS_HELD, JSON.stringify(held)) } catch { } emit() }
export const checkingPartner = () => team.members.length > 1
const strip = d => { const { _by, _prev, _query, _byAt, _hist, ...rest } = d || {}; return rest }

// ---- change history on payments: what changed, from what to what, and when (last 20 changes) ----
const HIST_FIELDS = ['amount', 'date', 'desc', 'dir', 'cat', 'person', 'payer', 'vat', 'cash', 'banked']
function diffMoney(prev, rec) {
  const ch = {}
  HIST_FIELDS.forEach(f => { const a = prev.data?.[f] ?? '', b = rec.data?.[f] ?? ''; if (String(a) !== String(b)) ch[f] = [a, b] })
  if ((prev.job_id || null) !== (rec.job_id || null)) ch.job = [prev.job_id || '', rec.job_id || '']
  return ch
}
function logHistory(rec, prev) {
  if (rec.kind !== 'money' || !prev || prev.deleted) return
  if (!rec.data._hist && prev.data?._hist) rec.data._hist = prev.data._hist
  const ch = diffMoney(prev, rec)
  if (!Object.keys(ch).length) return
  rec.data._hist = [...(prev.data?._hist || []), { at: new Date().toISOString(), by: userId || '', ch }].slice(-20)
}

function stampForPartner(rec, prev, query) {
  if (!checkingPartner() || !CHECK_KINDS.has(rec.kind)) return
  // Ticking "checked" or "looks right" isn't a money change, so it doesn't go to your partner to confirm
  if (rec.kind === 'money' && prev && !prev.deleted && !rec.deleted && !query && !Object.keys(diffMoney(prev, rec)).length) return
  rec.data._by = userId
  rec.data._byAt = new Date().toISOString()
  rec.data._prev = prev ? { data: strip(prev.data), deleted: !!prev.deleted, job_id: prev.job_id ?? null } : null
  rec.data._query = query || null
}
function mustCheck(row) {
  if (!checkingPartner() || !CHECK_KINDS.has(row.kind) || !row.data?._by || row.data._by === userId) return false
  const since = localStorage.getItem(LS_HELD_SINCE)
  return !!since && row.updated_at > since
}
export function useHeld() { useVersion(); return Object.values(held).sort((a, b) => (a.updated_at || '').localeCompare(b.updated_at || '')) }
export const heldBefore = id => records[id] || null
// Looks right: show it on this phone
export function confirmHeld(id) {
  const row = held[id]; if (!row) return
  delete held[id]
  records[id] = { id: row.id, kind: row.kind, job_id: row.job_id, data: row.data || {}, deleted: row.deleted, updated_at: row.updated_at }
  save(); saveHeld()
}
// Not right: put it back how it was (on both phones) and tell the partner why
export function queryHeld(id, note) {
  const row = held[id]; if (!row) return
  delete held[id]
  records[id] = { id: row.id, kind: row.kind, job_id: row.job_id, data: row.data || {}, deleted: row.deleted, updated_at: row.updated_at }
  const was = row.data?._prev, query = { note: (note || '').trim(), at: new Date().toISOString() }
  if (!was) remove(id, { query })
  else {
    put(row.kind, was.data, { id, replace: true, job_id: was.job_id, query })
    if (was.deleted) remove(id, { query })
  }
  saveHeld()
}

function applyRemote(row) {
  // If we have unsent local changes for this record, keep ours (they'll be pushed next).
  if (pending[row.id]) return
  if (records[row.id]?.updated_at === row.updated_at) return
  // Partnership: money your partner added, changed or deleted waits in "Check your partner's changes"
  if (mustCheck(row)) { held[row.id] = row; saveHeld(); return }
  if (held[row.id] && row.data?._by === userId) { delete held[row.id]; saveHeld() }
  records[row.id] = { id: row.id, kind: row.kind, job_id: row.job_id, data: row.data || {}, deleted: row.deleted, updated_at: row.updated_at }
}

async function pull() {
  let since = localStorage.getItem(LS_SYNC) || '1970-01-01T00:00:00Z'
  let latest = since
  const merging = localStorage.getItem(LS_MERGE) === '1', seen = new Set()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('records').select('*')
      .eq('owner', myId).gt('updated_at', since).order('updated_at').range(from, from + 999)
    if (error) throw error
    data.forEach(row => { seen.add(row.id); applyRemote(row); if (row.updated_at > latest) latest = row.updated_at })
    if (data.length < 1000) break
  }
  // After switching login or joining a partnership: send up only what the cloud hasn't got
  if (merging) {
    Object.keys(records).forEach(id => { if (!seen.has(id)) pending[id] = true })
    localStorage.removeItem(LS_MERGE)
  }
  localStorage.setItem(LS_SYNC, latest)
  save(); emit()
}

let channel = null
async function startSync() {
  status.syncing = true; emit()
  try {
    await resolveOwner()
    await pull()
    await push()
    uploadPendingFiles() // photos and documents can take a while, so the app carries on meanwhile
    if (!channel) {
      channel = supabase.channel('records-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: `owner=eq.${myId}` }, payload => {
          const row = payload.new
          if (!row || !row.id) return
          applyRemote(row)
          if (row.updated_at > (localStorage.getItem(LS_SYNC) || '')) localStorage.setItem(LS_SYNC, row.updated_at)
          save(); emit()
        })
        .subscribe(st => { if (st === 'SUBSCRIBED') pull().catch(() => {}) })
    }
    status.error = ''
  } catch (e) {
    status.error = e.message || String(e)
  }
  status.syncing = false; emit()
}

export async function initCloud() {
  if (!cloudEnabled) return
  const { data } = await supabase.auth.getSession()
  status.signedIn = !!data.session
  if (data.session) adoptLogin(data.session.user.id)
  status.ready = true
  emit()
  supabase.auth.onAuthStateChange((_e, session) => {
    const was = status.signedIn
    status.signedIn = !!session
    if (session) adoptLogin(session.user.id)
    else { myId = null; userId = null; team.id = null; team.members = []; if (channel) { supabase.removeChannel(channel); channel = null } }
    emit()
    if (session && !was) startSync()
  })
  if (status.signedIn) startSync()
  window.addEventListener('online', () => { status.online = true; emit(); if (status.signedIn) startSync() })
  window.addEventListener('offline', () => { status.online = false; emit() })
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && status.signedIn) startSync() })
}

export async function signIn(email, password) {
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
}
export async function signUp(email, password) {
  const { error } = await supabase.auth.signUp({ email, password })
  if (error) throw error
  try { await signIn(email, password) }
  catch (e) { if (/confirm/i.test(e.message)) throw new Error('Nearly there: open the email we just sent you and press the link, then come back and sign in.'); throw e }
}
export async function signOut() { await supabase.auth.signOut() }

// ---- files (job documents) ----
// Cloud: Supabase Storage bucket "docs". Local only: IndexedDB.
function idb() {
  return new Promise((res, rej) => {
    const q = indexedDB.open(TRADE.idb + '-files', 1)
    q.onupgradeneeded = () => q.result.createObjectStore('files')
    q.onsuccess = () => res(q.result); q.onerror = rej
  })
}
async function idbDo(mode, fn) {
  const db = await idb()
  return new Promise((res, rej) => {
    const tx = db.transaction('files', mode); const st = tx.objectStore('files')
    const r = fn(st); tx.oncomplete = () => res(r?.result); tx.onerror = rej
  })
}

// Files waiting to go up to the cloud (saved offline, signed out, or from before sync was switched on)
const LS_FILES = P + 'files_pending', LS_FILES_SEEDED = P + 'files_seeded'
let filesPending = load(LS_FILES, {})
const saveFilesPending = () => localStorage.setItem(LS_FILES, JSON.stringify(filesPending))
async function uploadOne(path, blob) {
  const { error } = await supabase.storage.from('docs').upload(cloudPath(path), blob, { upsert: true, contentType: blob.type || 'application/octet-stream' })
  if (error) throw error
}
let uploadingFiles = false
async function uploadPendingFiles() {
  if (!cloudEnabled || !status.signedIn || !navigator.onLine || uploadingFiles) return
  uploadingFiles = true
  try {
    // First time this phone signs in: everything already on it needs to go up so the other phone can see it
    if (!localStorage.getItem(LS_FILES_SEEDED)) {
      const keys = await idbDo('readonly', st => st.getAllKeys())
      ;(keys || []).forEach(k => { filesPending[k] = true })
      saveFilesPending(); localStorage.setItem(LS_FILES_SEEDED, '1')
    }
    for (const path of Object.keys(filesPending)) {
      if (!status.signedIn || !navigator.onLine) break
      try {
        const blob = await idbDo('readonly', st => st.get(path))
        if (blob) await uploadOne(path, blob)
        delete filesPending[path]; saveFilesPending()
      } catch (e) { console.warn('Upload failed, will try again', path, e) }
    }
  } catch (e) { console.warn(e) } finally { uploadingFiles = false }
}

// Saves on this phone straight away, then uploads (now if it can, otherwise later). Returns true if it's in the cloud already.
export async function saveFile(path, blob) {
  await idbDo('readwrite', st => st.put(blob, path)) // keep a local copy for offline viewing
  if (!cloudEnabled) return false
  filesPending[path] = true; saveFilesPending()
  if (!status.signedIn || !navigator.onLine) return false
  try { await uploadOne(path, blob); delete filesPending[path]; saveFilesPending(); return true }
  catch (e) { console.warn('Upload failed, will try again', e); return false }
}
export async function getFile(path) {
  const local = await idbDo('readonly', st => st.get(path))
  if (local) return local
  if (cloudEnabled && myId) {
    // The owner's folder first; files saved before joining a partnership are in a partner's own folder
    let lastErr = null
    for (const who of [...new Set([myId, userId, ...memberIds].filter(Boolean))]) {
      const { data, error } = await supabase.storage.from('docs').download(cloudPath(path, who))
      if (!error && data) { idbDo('readwrite', st => st.put(data, path)).catch(() => {}); return data }
      lastErr = error
    }
    if (lastErr) throw lastErr
  }
  return null
}
export async function deleteFile(path) {
  await idbDo('readwrite', st => st.delete(path)).catch(() => {})
  if (filesPending[path]) { delete filesPending[path]; saveFilesPending() }
  if (cloudEnabled && status.signedIn && myId) await supabase.storage.from('docs').remove([cloudPath(path)])
}

// Files shared into the app from WhatsApp / email via the Android share menu
export async function takeSharedFiles() {
  return new Promise(res => {
    const q = indexedDB.open(TRADE.idb + '-shared', 1)
    q.onupgradeneeded = () => q.result.createObjectStore('shared', { autoIncrement: true })
    q.onsuccess = () => {
      const tx = q.result.transaction('shared', 'readwrite'); const st = tx.objectStore('shared')
      const all = st.getAll(); st.clear()
      tx.oncomplete = () => res(all.result || [])
      tx.onerror = () => res([])
    }
    q.onerror = () => res([])
  })
}

export function useOnline() {
  const [o, setO] = useState(navigator.onLine)
  useEffect(() => {
    const a = () => setO(true), b = () => setO(false)
    window.addEventListener('online', a); window.addEventListener('offline', b)
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b) }
  }, [])
  return o
}

// ---- backup & restore ----
const LS_BACKUP = P + 'last_backup'
export const lastBackup = () => localStorage.getItem(LS_BACKUP) || ''

const blobToDataUrl = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b) })
const dataUrlToBlob = async u => (await fetch(u)).blob()

// One file holding every job, list, payment, invoice and document.
export async function makeBackup() {
  const files = {}
  for (const r of Object.values(records)) {
    if (r.kind !== 'doc' || r.deleted || !r.data?.path) continue
    try { const b = await getFile(r.data.path); if (b) files[r.data.path] = await blobToDataUrl(b) } catch { }
  }
  const body = JSON.stringify({ app: 'sole-work', version: 1, created: new Date().toISOString(), records: Object.values(records), files })
  const d = new Date()
  const name = `${((get('settings')?.data?.business?.name || '').trim() || 'TradeSolo').replace(/[^\w-]+/g, '-')}-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`
  return new File([body], name, { type: 'application/json' })
}
export function markBackedUp() { localStorage.setItem(LS_BACKUP, new Date().toISOString()); emit() }

// Merge a backup into this phone. Newer changes win, so nothing newer is overwritten.
export async function restoreBackup(file) {
  const json = JSON.parse(await file.text())
  if (!['sole-work', 'pete-work'].includes(json.app) || !Array.isArray(json.records)) throw new Error("This isn't a backup file from this app")
  let added = 0
  for (const r of json.records) {
    const cur = records[r.id]
    if (!cur || (r.updated_at || '') > (cur.updated_at || '')) { records[r.id] = r; pending[r.id] = true; added++ }
  }
  for (const [path, url] of Object.entries(json.files || {})) {
    try { const b = await dataUrlToBlob(url); await idbDo('readwrite', st => st.put(b, path)) } catch { }
  }
  save(); emit(); schedulePush()
  return { added, total: json.records.length, created: json.created }
}

export function hasData() { return Object.values(records).some(r => !r.deleted && r.kind !== 'settings') }

// Ask the browser not to clear the app's storage when the phone is low on space
export async function keepStorage() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist() } catch { }
}
