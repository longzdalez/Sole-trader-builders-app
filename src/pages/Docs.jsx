import { useEffect, useRef, useState } from 'react'
import { put, update, remove, useRecord, useList, list, saveFile, getFile, deleteFile, uid, status, cloudEnabled, useStatus } from '../store'
import { Icon, Sheet, Field, Empty, useLongPress, confirmDelete } from '../ui'
import { JobShell } from './Job'
import { niceDate, money } from '../util'
import { nav } from '../router'
import { invoiceTotals } from '../pdf'
import { makeThumb, shrinkImage } from '../thumbs'
import { imagesToPdf } from '../docpdf'
import { shareOrDownload } from '../files'

// Folders: four ready-made ones, plus any the person adds (kept on the job as docFolders).
// A document's folder is doc.data.folder; older documents without one are sorted by their name, and anything
// that doesn't fit lands in "Other files". Nothing is moved or changed until the person moves it themselves.
export const BASE_FOLDERS = ['Calculations', 'Drawings', 'Quotes', 'Invoices']
const OTHER = 'Other files'
export function guessFolder(name = '') {
  const n = name.toLowerCase()
  if (/invoice|\binv[-_ ]?\d/.test(n)) return 'Invoices'
  if (/quote|estimate|\bq[-_ ]?\d/.test(n)) return 'Quotes'
  if (/drawing|plan|elevation|section|layout|\.(dwg|dxf|skp)$/.test(n)) return 'Drawings'
  if (/calc|cutting list|takeoff|take-off|measure/.test(n)) return 'Calculations'
  return OTHER
}
const folderOf = (d, names) => { const f = d.data.folder; return f && names.includes(f) ? f : guessFolder(d.data.name) }
const FOLDER_ICON = { Calculations: '🧮', Drawings: '📐', Quotes: '📝', Invoices: '🧾', [OTHER]: '📎' }

const ext = name => (name.match(/\.(\w+)$/)?.[1] || 'file').toUpperCase()

export async function addDocs(jobId, files, folder = null) {
  for (const f0 of files) {
    const f = await shrinkImage(f0)
    const id = uid()
    const safe = f.name.replace(/[^\w.\-]+/g, '_').slice(-80) || 'file'
    const path = `${jobId}/${id}-${safe}`
    const thumb = await makeThumb(f)
    let cloud = false
    try { cloud = await saveFile(path, f) } catch (e) { console.warn(e) }
    put('doc', { name: f0.name, type: f.type, size: f.size, path, thumb, cloud, folder: folder || guessFolder(f0.name) }, { id, job_id: jobId })
  }
}

const asFile = async doc => {
  const blob = await getFile(doc.data.path)
  if (!blob) throw new Error('File not found on this phone yet')
  const type = doc.data.type || blob.type
  return new File([blob], doc.data.name, { type })
}
const isImg = d => (d.data.type || '').startsWith('image/')

// Send the real file: the phone's share sheet attaches it to WhatsApp, email or text
async function sendDocs(docs, jobName) {
  try {
    const files = await Promise.all(docs.map(asFile))
    if (files.length > 1 && !(navigator.canShare && navigator.canShare({ files }))) { for (const f of files) await shareOrDownload(f, jobName); return }
    if (files.length === 1) return await shareOrDownload(files[0], jobName)
    await navigator.share({ files, title: jobName, text: jobName })
  } catch (e) { if (e.name !== 'AbortError') alert("Couldn't send it: " + e.message) }
}

async function makePdf(jobId, docs, folder) {
  const blobs = await Promise.all(docs.map(async d => (await asFile(d))))
  const name = docs.length === 1 ? docs[0].data.name : 'Photos ' + new Date().toISOString().slice(0, 10)
  const pdf = await imagesToPdf(blobs, name)
  await addDocs(jobId, [pdf], folder)
  return pdf
}

async function openDoc(doc) {
  const w = window.open('', '_blank')
  try {
    const blob = await getFile(doc.data.path)
    if (!blob) throw new Error('File not found on this phone yet')
    const url = URL.createObjectURL(new Blob([blob], { type: doc.data.type || blob.type }))
    if (w) w.location = url; else location.href = url
  } catch (e) {
    if (w) w.close()
    alert("Couldn't open the file: " + e.message)
  }
}

function DocTile({ doc, onLong, picking, picked, onPick }) {
  const lp = useLongPress(() => onLong(doc), () => picking ? onPick(doc) : openDoc(doc))
  return (
    <div className={'doc-tile' + (picked ? ' picked' : '')} {...lp} role="button">
      {picking && <span className={'doc-check' + (picked ? ' on' : '')}>{picked && <Icon name="check" size={16} />}</span>}
      <div className="doc-thumb">
        {doc.data.thumb ? <img src={doc.data.thumb} alt="" /> : <div className="doc-ext">{ext(doc.data.name)}</div>}
        {!doc.data.cloud && cloudEnabled && <span className="doc-badge" title="Waiting to upload"><Icon name="cloud" size={14} /></span>}
      </div>
      <div className="doc-name">{doc.data.name}</div>
    </div>
  )
}

function FolderTile({ name, count, icon, onOpen, onLong }) {
  const lp = useLongPress(() => onLong && onLong(), onOpen)
  return <div className="folder-tile" role="button" {...lp}>
    <span className="folder-ic">{icon}</span>
    <b>{name}</b>
    <span className="small muted">{count ? `${count} item${count === 1 ? '' : 's'}` : 'Empty'}</span>
  </div>
}

export default function Docs({ id }) {
  const job = useRecord(id)
  const docs = useList('doc', r => r.job_id === id, (a, b) => b.data.created.localeCompare(a.data.created))
  const st = useStatus()
  const input = useRef()
  const [busy, setBusy] = useState(false)
  const [sel, setSel] = useState(null)
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState([])
  const [open, setOpen] = useState(null)        // folder being looked at, or null for the folder list
  const [folderSheet, setFolderSheet] = useState(null) // { name } of a custom folder being renamed/deleted
  const custom = job?.data.docFolders || []
  const names = [...BASE_FOLDERS, ...custom]
  const inFolder = f => docs.filter(d => folderOf(d, names) === f)
  const allFolders = [...names, ...(inFolder(OTHER).length ? [OTHER] : [])]
  const shown = open ? inFolder(open) : []
  // Quotes and invoices made in TradeSolo show in their folders too (tap to open them)
  const made = useList('invoice', r => r.job_id === id)
  const receiptCount = useList('money', r => r.job_id === id && r.data.dir === 'out' && !!r.data.receipt?.path).length
  const madeIn = f => f === 'Quotes' ? made.filter(r => r.data.type === 'quote') : f === 'Invoices' ? made.filter(r => r.data.type === 'invoice') : []
  const newFolder = () => {
    const n = (prompt('Name for the new folder (e.g. Certificates, Warranties, Building control)') || '').trim()
    if (!n) return
    if (names.concat(OTHER).some(x => x.toLowerCase() === n.toLowerCase())) return alert('There is already a folder called ' + n)
    update(id, { docFolders: [...custom, n] })
  }
  const togglePick = d => setPicked(p => p.includes(d.id) ? p.filter(x => x !== d.id) : [...p, d.id])
  const chosen = docs.filter(d => picked.includes(d.id))
  const pdfBusy = useRef(false)
  const doPdf = async list => {
    if (pdfBusy.current) return; pdfBusy.current = true; setBusy(true)
    try { await makePdf(id, list, open); setPicking(false); setPicked([]); setSel(null) } catch (e) { alert("Couldn't make the PDF: " + e.message) } finally { setBusy(false); pdfBusy.current = false }
  }
  const selDoc = docs.find(d => d.id === sel)

  // Retry uploads that happened while offline / signed out
  useEffect(() => {
    if (!cloudEnabled || !st.signedIn || !st.online) return
    docs.filter(d => !d.data.cloud).forEach(async d => {
      try { const b = await getFile(d.data.path); if (b && await saveFile(d.data.path, b)) update(d.id, { cloud: true }) } catch { }
    })
  }, [st.signedIn, st.online, docs.length])

  const onFiles = async e => {
    const files = [...e.target.files]; e.target.value = ''
    if (!files.length) return
    setBusy(true)
    try { await addDocs(id, files, open && open !== OTHER ? open : null) } finally { setBusy(false) }
  }
  return (
    <JobShell job={job} tab="docs" title="Job documents">
      {!open ? <>
        <div className="section-head">
          <p className="muted small" style={{ margin: 0 }}>Tap a folder to open it.</p>
          <button className="btn ghost" onClick={newFolder}><Icon name="folder" size={18} /> New folder</button>
          <button className="btn primary" onClick={() => input.current.click()} disabled={busy}>
            <Icon name="upload" size={18} /> {busy ? 'Adding…' : 'Add'}
          </button>
        </div>
        <div className="folder-grid">{allFolders.map(f => {
          const n = inFolder(f).length + madeIn(f).length
          const isCustom = custom.includes(f)
          return <FolderTile key={f} name={f} count={n} icon={FOLDER_ICON[f] || '📁'} onOpen={() => { setOpen(f); setPicking(false); setPicked([]) }} onLong={isCustom ? () => setFolderSheet({ name: f, rename: f }) : null} />
        })}
          <FolderTile name="Receipts" count={receiptCount} icon="🧾" onOpen={() => nav(`/job/${id}/receipts`)} />
        </div>
        <p className="small muted" style={{ textAlign: 'center' }}>Files added here go into the folder that fits their name. Hold one of your own folders to rename or delete it.</p>
      </> : <>
        <button className="folder-back" onClick={() => { setOpen(null); setPicking(false); setPicked([]) }}><Icon name="left" size={18} /> All folders</button>
        <div className="section-head">
          <h2 className="folder-title">{FOLDER_ICON[open] || '📁'} {open}</h2>
          {shown.length > 0 && <button className="btn ghost" onClick={() => { setPicking(!picking); setPicked([]) }}>{picking ? 'Cancel' : 'Select'}</button>}
          <button className="btn primary" onClick={() => input.current.click()} disabled={busy}>
            <Icon name="upload" size={18} /> {busy ? 'Adding…' : 'Add'}
          </button>
        </div>
        {madeIn(open).length > 0 && <div className="made-list">
          <p className="small muted" style={{ margin: '0 0 6px' }}>Made in TradeSolo</p>
          {madeIn(open).sort((a, b) => (b.data.created || '').localeCompare(a.data.created || '')).map(r => <button key={r.id} className="made-row" onClick={() => nav(`/job/${id}/invoice/${r.id}`)}>
            <Icon name="invoice" size={20} /><span><b>{r.data.number || (r.data.type === 'quote' ? 'Quote' : 'Invoice')}</b><span className="small muted"> {niceDate((r.data.date || r.data.created || '').slice(0, 10))} · {r.data.status || 'draft'}</span></span><b>{money(invoiceTotals(r.data).total)}</b>
          </button>)}
        </div>}
        {shown.length === 0
          ? (!madeIn(open).length && <Empty icon="docs" title={`Nothing in ${open} yet`} text="Press Add to put files, photos or PDFs in this folder. To move a document here, hold it in another folder and change its folder." />)
          : <><p className="muted small" style={{ margin: '0 0 8px' }}>{picking ? 'Tap the ones you want.' : 'Tap to open. Hold for more.'}</p>
            <div className="doc-grid">{shown.map(d => <DocTile key={d.id} doc={d} onLong={d => setSel(d.id)} picking={picking} picked={picked.includes(d.id)} onPick={togglePick} />)}</div></>}
      </>}
      <input ref={input} type="file" multiple hidden onChange={onFiles} />
      {picking && <div className="pick-bar">
        <button className="btn primary" disabled={!chosen.length} onClick={() => sendDocs(chosen, job?.data.name || '')}><Icon name="share" size={18} /> Send {chosen.length || ''}</button>
        <button className="btn ghost" disabled={!chosen.length || !chosen.every(isImg) || busy} onClick={() => doPdf(chosen)}>{busy ? 'Making…' : 'Make one PDF'}</button>
      </div>}
      {selDoc && (
        <Sheet open onClose={() => setSel(null)} title="Document">
          <div className="created">Added {niceDate(selDoc.data.created)} · {(selDoc.data.size / 1024 / 1024).toFixed(1)} MB</div>
          <Field label="Name" value={selDoc.data.name} onChange={v => update(selDoc.id, { name: v })} />
          <label className="field"><span>Folder</span><select value={folderOf(selDoc, names)} onChange={e => update(selDoc.id, { folder: e.target.value })}>{[...names, OTHER].map(f => <option key={f} value={f}>{f}</option>)}</select></label>
          <div className="sheet-actions" style={{ marginBottom: 10 }}>
            <button className="btn primary" onClick={() => sendDocs([selDoc], job?.data.name || '')}><Icon name="share" size={18} /> Send</button>
            {isImg(selDoc) && <button className="btn ghost" disabled={busy} onClick={() => doPdf([selDoc])}>{busy ? 'Making…' : 'Save as PDF'}</button>}
          </div>
          <div className="sheet-actions">
            <button className="btn danger" onClick={async () => {
              if (!confirmDelete('this document')) return
              remove(selDoc.id); setSel(null); deleteFile(selDoc.data.path).catch(() => {})
            }}><Icon name="trash" size={18} /> Delete</button>
            <button className="btn primary" onClick={() => openDoc(selDoc)}>Open</button>
          </div>
        </Sheet>
      )}
      {folderSheet && <Sheet open onClose={() => setFolderSheet(null)} title="Folder">
        <Field label="Folder name" value={folderSheet.rename} onChange={v => setFolderSheet({ ...folderSheet, rename: v })} />
        <div className="sheet-actions">
          <button className="btn danger" onClick={() => {
            if (!confirm(`Delete the folder "${folderSheet.name}"? Its documents are kept and move to Other files.`)) return
            inFolder(folderSheet.name).forEach(d => update(d.id, { folder: OTHER }))
            update(id, { docFolders: custom.filter(x => x !== folderSheet.name) }); setFolderSheet(null)
          }}><Icon name="trash" size={18} /> Delete folder</button>
          <button className="btn primary" onClick={() => {
            const n = (folderSheet.rename || '').trim()
            if (!n || n === folderSheet.name) return setFolderSheet(null)
            if (names.concat(OTHER).some(x => x.toLowerCase() === n.toLowerCase())) return alert('There is already a folder called ' + n)
            inFolder(folderSheet.name).forEach(d => update(d.id, { folder: n }))
            update(id, { docFolders: custom.map(x => x === folderSheet.name ? n : x) }); setFolderSheet(null)
          }}>Save</button>
        </div>
      </Sheet>}
    </JobShell>
  )
}
