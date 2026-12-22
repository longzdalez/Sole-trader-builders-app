// Making Tax Digital: TradeSolo talking straight to HMRC (sole traders).
// Tabs: Connect · Your business · Quarterly updates · Tax estimate · End of year.
// While HMRC's approval is pending this runs against HMRC's practice system (sandbox): the server function
// decides which by its HMRC_BASE setting, and this page shows a "Practice mode" banner when it's the sandbox.
// Every submission is saved as a record { kind: 'hmrcsub', data: { what, taxYear, period, figures, at, ref } }.
import { useEffect, useState } from 'react'
import { put, useList } from '../store'
import { P } from '../trades'
import { TopBar, Icon } from '../ui'
import { back } from '../router'
import { money, shortDate, niceDate, today } from '../util'
import { useSettings } from './Settings'
import { allItems } from '../ledger'
import { hmrc, hmrcApi, hmrcYear, V } from '../hmrc'
import '../hmrc.css'

const setS = patch => put('settings', patch, { id: 'settings' })
const r2 = v => Math.round(v * 100) / 100
const sleep = ms => new Promise(r => setTimeout(r, ms))
const NINO = /^[A-CEGHJ-PR-TW-Z]{2}\d{6}[A-D]$/
const DECLARATION = 'I confirm that the information I have given is correct and complete to the best of my knowledge. I understand that if I give false information I may have to pay financial penalties and face prosecution.'

// The figures for a cumulative quarterly update: everything from the start of the tax year to the end of the period
export function cumulativeFigures(owners, from, to) {
  const its = allItems(owners).filter(it => it.date >= from && it.date <= to)
  const sum = f => r2(its.filter(f).reduce((s, it) => s + it.amount, 0))
  const exp = c => it => it.kind === 'expense' && c(it.cat)
  return {
    turnover: sum(it => it.kind === 'income' && it.cat !== 'other'),
    other: sum(it => it.kind === 'income' && it.cat === 'other'),
    costOfGoods: sum(exp(c => c === 'materials')),
    paymentsToSubcontractors: sum(exp(c => c === 'contractor')),
    wagesAndStaffCosts: sum(exp(c => c === 'wages')),
    carVanTravelExpenses: sum(exp(c => c === 'vehicle')),
    otherExpenses: sum(exp(c => !['materials', 'contractor', 'wages', 'vehicle'].includes(c))),
  }
}
const EXP = [['costOfGoods', 'Materials (cost of goods)'], ['paymentsToSubcontractors', 'Subcontractors'], ['wagesAndStaffCosts', 'Wages and staff'], ['carVanTravelExpenses', 'Car, van and travel'], ['otherExpenses', 'Other business costs']]
const totalExp = f => r2(EXP.reduce((s, [k]) => s + f[k], 0))

// Trigger a calculation and wait for HMRC to work it out
async function calculate(nino, taxYear, type) {
  const t = await hmrcApi('POST', `/individuals/calculations/${nino}/self-assessment/${taxYear}/trigger/${type}`, V.calculations)
  const id = t?.calculationId
  if (!id) throw new Error('HMRC didn\'t start the calculation. Please try again.')
  for (let i = 0; i < 4; i++) {
    await sleep(i ? 4000 : 5000)
    try { return { id, calc: await hmrcApi('GET', `/individuals/calculations/${nino}/self-assessment/${taxYear}/${id}`, V.calculations) } }
    catch (e) { if (e.status !== 404 || i === 3) throw e }
  }
}
function CalcView({ c }) {
  const tc = c?.calculation?.taxCalculation, eoy = c?.calculation?.endOfYearEstimate
  const errs = c?.messages?.errors || [], warns = c?.messages?.warnings || []
  return <div className="hm-calc">
    {tc ? <>
      <div className="kv"><span>Total income</span><b>{money(tc.incomeTax?.totalIncomeReceivedFromAllSources || 0)}</b></div>
      <div className="kv"><span>Taxable income</span><b>{money(tc.incomeTax?.totalTaxableIncome || 0)}</b></div>
      <div className="kv"><span>Income Tax</span><b>{money(tc.incomeTax?.totalIncomeTaxDue || 0)}</b></div>
      <div className="kv"><span>National Insurance</span><b>{money(tc.nics?.totalNic || 0)}</b></div>
      <div className="kv grand"><span>Total to pay</span><b>{money(tc.totalIncomeTaxAndNicsDue || 0)}</b></div>
      {eoy?.totalTaxableIncome != null && <p className="small muted">HMRC's guess for the whole year: taxable income {money(eoy.totalTaxableIncome)}.</p>}
    </> : <p className="small">HMRC hasn't got enough figures yet to work out the tax.</p>}
    {[...errs, ...warns].map((m, i) => <p key={i} className={'small ' + (errs.includes(m) ? 'error' : 'muted')}>{m.text}</p>)}
    {(c?.messages?.customerServiceMessages || []).map((m, i) => <p key={'cs' + i} className="small muted">HMRC note: {m.text}</p>)}
    {c?.metadata?.calculationTimestamp && <p className="small muted">Worked out by HMRC {new Date(c.metadata.calculationTimestamp).toLocaleString('en-GB')}</p>}
  </div>
}

function Connect({ st, refresh, s }) {
  const [busy, setBusy] = useState(''), [err, setErr] = useState(''), [test, setTest] = useState(null)
  const [nino, setNino] = useState(s.hmrc?.nino || '')
  const run = async (label, f) => { setBusy(label); setErr(''); try { await f() } catch (e) { setErr(e.message) } setBusy('') }
  const saveNino = v => { const n = v.replace(/\s/g, '').toUpperCase(); setNino(n); if (NINO.test(n)) setS({ hmrc: { ...(s.hmrc || {}), nino: n } }) }
  return <>
    <section className="card">
      <div className="card-head"><h2>Connect to HMRC</h2>{st?.connected && <span className="pill">Connected</span>}</div>
      {st?.connected ? <>
        <p className="small" style={{ marginTop: 0 }}>TradeSolo is connected to your HMRC account{st.connectedAt ? ` (since ${niceDate(st.connectedAt.slice(0, 10))})` : ''}. HMRC asks you to sign in again every 18 months.</p>
        <button className="btn ghost small" disabled={!!busy} onClick={() => run('…', async () => { await hmrc('disconnect'); await refresh() })}>Disconnect</button>
      </> : <>
        <p className="small" style={{ marginTop: 0 }}>Sign in with your HMRC (Government Gateway) details and give TradeSolo permission. You'll come straight back here.</p>
        <button className="btn orange wide" disabled={!!busy} onClick={() => run('Opening HMRC…', async () => { const r = await hmrc('start'); location.href = r.url })}>{busy || 'Connect to HMRC'}</button>
      </>}
      {err && <p className="error">{err}</p>}
    </section>
    <section className="card">
      <div className="card-head"><h2>Your National Insurance number</h2></div>
      <label className="field"><span>HMRC needs it to find your records</span><input value={nino} onChange={e => saveNino(e.target.value)} placeholder="e.g. QQ123456C" autoCapitalize="characters" /></label>
      {nino && !NINO.test(nino) && <p className="small error">That doesn't look like a National Insurance number yet (2 letters, 6 numbers, 1 letter).</p>}
    </section>
    {st?.sandbox && <section className="card">
      <div className="card-head"><h2>Practice person</h2></div>
      <p className="small muted" style={{ marginTop: 0 }}>In practice mode you sign in to HMRC's test system as a made-up person. Make one here, then use their user ID and password when you tap Connect.</p>
      <button className="btn ghost wide" disabled={!!busy} onClick={() => run('Making…', async () => { const t = await hmrc('testUser'); setTest(t); saveNino(t.nino) })}>{busy === 'Making…' ? 'Making…' : 'Make a practice person'}</button>
      {test && <div className="hm-test"><div><span>User ID</span><b>{test.userId}</b></div><div><span>Password</span><b>{test.password}</b></div><div><span>NI number</span><b>{test.nino}</b></div></div>}
      <button className="btn ghost wide" style={{ marginTop: 8 }} disabled={!!busy} onClick={() => run('Checking…', async () => { const r = await hmrc('fraudCheck'); setErr(''); alert(r.data?.message || (r.data?.errors?.length ? r.data.errors.map(e => e.message).join('\n') : `HMRC's checker answered (${r.status}).`)) })}>Check the security details HMRC needs</button>
    </section>}
  </>
}

function Business({ s, st }) {
  const nino = s.hmrc?.nino
  const [list, setList] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const load = async () => { setBusy(true); setErr(''); try { const d = await hmrcApi('GET', `/individuals/business/details/${nino}/list`, V.business); setList(d?.listOfBusinesses || []) } catch (e) { setErr(e.message) } setBusy(false) }
  useEffect(() => { if (st?.connected && nino) load() }, [st?.connected, nino])
  if (!st?.connected || !nino) return <Need st={st} nino={nino} />
  const pick = b => setS({ hmrc: { ...s.hmrc, businessId: b.businessId, businessName: b.tradingName || 'Self-employment' } })
  return <section className="card">
    <div className="card-head"><h2>Your business at HMRC</h2></div>
    {busy && <p className="small muted">Asking HMRC…</p>}
    {err && <p className="error">{err}</p>}
    {list && !list.length && <p className="small">HMRC has no businesses for this National Insurance number. You may need to sign up for Making Tax Digital first.</p>}
    {list?.filter(b => b.typeOfBusiness === 'self-employment').map(b => (
      <button key={b.businessId} className={'hm-biz' + (s.hmrc?.businessId === b.businessId ? ' on' : '')} onClick={() => pick(b)}>
        <b>{b.tradingName || 'Self-employment'}</b><span>Business ID {b.businessId}</span>{s.hmrc?.businessId === b.businessId && <Icon name="check" size={18} />}
      </button>))}
    {list?.some(b => b.typeOfBusiness !== 'self-employment') && <p className="small muted">TradeSolo sends updates for self-employment. Property income needs other software.</p>}
  </section>
}

function Need({ st, nino }) {
  return <section className="card"><p className="small" style={{ margin: 0 }}>{!st?.connected ? 'Connect to HMRC first (Connect tab).' : !nino ? 'Put in your National Insurance number first (Connect tab).' : 'Pick your business first (Your business tab).'}</p></section>
}

function Updates({ s, st, owners }) {
  const { nino, businessId } = s.hmrc || {}
  const [obs, setObs] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [open, setOpen] = useState(null)
  const [itemised, setItemised] = useState(false), [calc, setCalc] = useState(null), [done, setDone] = useState('')
  const subs = useList('hmrcsub')
  const load = async () => {
    setBusy('Asking HMRC…'); setErr('')
    try { const d = await hmrcApi('GET', `/obligations/details/${nino}/income-and-expenditure?typeOfBusiness=self-employment&businessId=${businessId}`, V.obligations); setObs((d?.obligations || []).flatMap(o => o.obligationDetails || [])) } catch (e) { setErr(e.message) }
    setBusy('')
  }
  useEffect(() => { if (st?.connected && nino && businessId) load() }, [st?.connected, nino, businessId])
  if (!st?.connected || !nino || !businessId) return <Need st={st} nino={nino} />
  const yearStart = open && `${hmrcYear(open.periodStartDate).slice(0, 4)}-04-06`
  const f = open && cumulativeFigures(owners, yearStart, open.periodEndDate)
  const big = f && f.turnover >= 90000
  const send = async () => {
    if (!confirm(`Send these figures to HMRC for ${shortDate(yearStart)} to ${shortDate(open.periodEndDate)}?`)) return
    setBusy('Sending…'); setErr(''); setCalc(null)
    const taxYear = hmrcYear(open.periodStartDate)
    const body = {
      periodDates: { periodStartDate: yearStart, periodEndDate: open.periodEndDate },
      periodIncome: { turnover: f.turnover, other: f.other },
      periodExpenses: itemised || big ? Object.fromEntries(EXP.map(([k]) => [k, f[k]])) : { consolidatedExpenses: totalExp(f) },
    }
    try {
      await hmrcApi('PUT', `/individuals/business/self-employment/${nino}/${businessId}/cumulative/${taxYear}`, V.selfEmployment, body)
      put('hmrcsub', { what: 'quarterly', taxYear, period: { from: yearStart, to: open.periodEndDate }, figures: body, at: new Date().toISOString() })
      setDone(`Sent. HMRC has your figures to ${shortDate(open.periodEndDate)}.`)
      setBusy('HMRC is working out your tax…')
      try { setCalc((await calculate(nino, taxYear, 'in-year')).calc) } catch { }
      load()
    } catch (e) { setErr(e.message) }
    setBusy('')
  }
  return <>
    <section className="card">
      <div className="card-head"><h2>Quarterly updates</h2></div>
      <p className="small muted" style={{ marginTop: 0 }}>Each update is everything from 6 April up to the end of the quarter, worked out from the payments in TradeSolo.</p>
      {busy && <p className="small muted">{busy}</p>}
      {err && <p className="error">{err}</p>}
      {obs && !obs.length && <p className="small">Nothing due from HMRC right now.</p>}
      {obs?.sort((a, b) => a.periodStartDate.localeCompare(b.periodStartDate)).map(o => {
        const isOpen = o.status === 'open' || o.status === 'Open', late = isOpen && o.dueDate < today()
        return <button key={o.periodStartDate} className={'hm-ob' + (isOpen ? '' : ' done') + (open === o ? ' on' : '')} onClick={() => isOpen && (setOpen(o), setDone(''), setCalc(null))}>
          <span><b>{shortDate(o.periodStartDate)} to {shortDate(o.periodEndDate)}</b><span>{isOpen ? `Due ${niceDate(o.dueDate)}` : `Sent ${o.receivedDate ? niceDate(o.receivedDate) : ''}`}</span></span>
          <span className={'pill' + (late ? ' red' : isOpen ? ' orange' : '')}>{late ? 'Late' : isOpen ? 'To send' : 'Done'}</span>
        </button>
      })}
    </section>
    {open && f && <section className="card">
      <div className="card-head"><h2>Check before sending</h2></div>
      <p className="small muted" style={{ marginTop: 0 }}>{shortDate(yearStart)} to {shortDate(open.periodEndDate)} (so far this tax year)</p>
      <div className="kv"><span>Turnover (money in from work)</span><b>{money(f.turnover)}</b></div>
      {f.other > 0 && <div className="kv"><span>Other money in</span><b>{money(f.other)}</b></div>}
      {(itemised || big) ? EXP.map(([k, l]) => <div key={k} className="kv"><span>{l}</span><b>{money(f[k])}</b></div>) : <div className="kv"><span>Business costs (one total)</span><b>{money(totalExp(f))}</b></div>}
      <div className="kv grand"><span>Profit so far</span><b>{money(f.turnover + f.other - totalExp(f))}</b></div>
      {!big && <label className="hm-check"><input type="checkbox" checked={itemised} onChange={e => setItemised(e.target.checked)} /> Send costs split into types (optional under £90,000 turnover)</label>}
      <p className="small muted">Wrong? Fix the payments in TradeSolo first (Bank check helps you spot missing ones), then come back.</p>
      <button className="btn orange wide" disabled={!!busy} onClick={send}><Icon name="upload" size={18} /> Send to HMRC</button>
      {done && <p className="bk-msg">{done}</p>}
      {calc && <CalcView c={calc} />}
    </section>}
    {subs.length > 0 && <section className="card">
      <div className="card-head"><h2>Sent from TradeSolo</h2></div>
      {subs.sort((a, b) => b.data.at.localeCompare(a.data.at)).slice(0, 8).map(r => <div key={r.id} className="kv"><span>{r.data.what === 'final' ? `Final declaration ${r.data.taxYear}` : `Update to ${shortDate(r.data.period.to)}`}<br /><span className="small muted">{new Date(r.data.at).toLocaleString('en-GB')}</span></span><b>{r.data.what === 'final' ? 'Declared' : money(r.data.figures?.periodIncome?.turnover || 0)}</b></div>)}
    </section>}
  </>
}

function Estimate({ s, st }) {
  const nino = s.hmrc?.nino
  const [yr, setYr] = useState(hmrcYear(today())), [calc, setCalc] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  if (!st?.connected || !nino) return <Need st={st} nino={nino} />
  const go = async () => { setBusy(true); setErr(''); setCalc(null); try { setCalc((await calculate(nino, yr, 'in-year')).calc) } catch (e) { setErr(e.message) } setBusy(false) }
  return <section className="card">
    <div className="card-head"><h2>Tax estimate from HMRC</h2></div>
    <p className="small muted" style={{ marginTop: 0 }}>HMRC works out the tax on everything you've sent so far this year.</p>
    <label className="field"><span>Tax year</span><select value={yr} onChange={e => setYr(e.target.value)}>{[0, 1].map(n => { const y = +hmrcYear(today()).slice(0, 4) - n; const v = `${y}-${String(y + 1).slice(2)}`; return <option key={v} value={v}>{v.replace('-', '/')}</option> })}</select></label>
    <button className="btn orange wide" disabled={busy} onClick={go}>{busy ? 'HMRC is working it out (about 10 seconds)…' : 'Ask HMRC'}</button>
    {err && <p className="error">{err}</p>}
    {calc && <CalcView c={calc} />}
  </section>
}

function YearEnd({ s, st }) {
  const nino = s.hmrc?.nino
  const last = (() => { const y = +hmrcYear(today()).slice(0, 4) - 1; return `${y}-${String(y + 1).slice(2)}` })()
  const [yr, setYr] = useState(last), [res, setRes] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [agree, setAgree] = useState(false), [done, setDone] = useState('')
  if (!st?.connected || !nino) return <Need st={st} nino={nino} />
  const prepare = async () => { setBusy('HMRC is working out your final figures…'); setErr(''); setRes(null); setAgree(false); try { setRes(await calculate(nino, yr, 'intent-to-finalise')) } catch (e) { setErr(e.message) } setBusy('') }
  const declare = async () => {
    setBusy('Sending your declaration…'); setErr('')
    try {
      await hmrcApi('POST', `/individuals/calculations/${nino}/self-assessment/${yr}/${res.id}/final-declaration`, V.calculations)
      put('hmrcsub', { what: 'final', taxYear: yr, calculationId: res.id, at: new Date().toISOString(), total: res.calc?.calculation?.taxCalculation?.totalIncomeTaxAndNicsDue || 0 })
      setDone(`Done. Your ${yr.replace('-', '/')} tax return has been sent to HMRC.`); setRes(null)
    } catch (e) { setErr(e.message) }
    setBusy('')
  }
  const blocked = res?.calc?.messages?.errors?.length > 0
  return <section className="card">
    <div className="card-head"><h2>End of year: your tax return</h2></div>
    <p className="small muted" style={{ marginTop: 0 }}>Once all four quarterly updates are in, finish the year here. You'll see HMRC's final figures before you confirm. Final declarations can be sent from 6 April after the tax year ends, up to 31 January.</p>
    <label className="field"><span>Tax year</span><select value={yr} onChange={e => { setYr(e.target.value); setRes(null) }}>{[0, 1].map(n => { const y = +last.slice(0, 4) - n; const v = `${y}-${String(y + 1).slice(2)}`; return <option key={v} value={v}>{v.replace('-', '/')}</option> })}</select></label>
    {!res && <button className="btn orange wide" disabled={!!busy} onClick={prepare}>{busy || 'Get my final figures'}</button>}
    {err && <p className="error">{err}</p>}
    {res && <>
      <CalcView c={res.calc} />
      {blocked ? <p className="small error">HMRC needs these sorted before you can finish the year.</p> : <>
        <label className="hm-check"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} /> {DECLARATION}</label>
        <button className="btn primary wide" disabled={!agree || !!busy} onClick={declare}>{busy || 'Confirm and send my tax return'}</button>
      </>}
    </>}
    {done && <p className="bk-msg">{done}</p>}
  </section>
}

export default function Hmrc() {
  const s = useSettings()
  const [tab, setTab] = useState('connect')
  const [st, setSt] = useState(null)
  const [msg, setMsg] = useState('')
  const refresh = async () => { try { setSt(await hmrc('status')) } catch (e) { setMsg(e.message); setSt({ connected: false }) } }
  useEffect(() => {
    // Opening this page once shows the HMRC link in Tax & accounts from then on (practice mode testing)
    try { localStorage.setItem(P + 'hmrc_seen', '1') } catch { }
    // Back from HMRC's sign-in page (hmrc-callback.html puts the code in the address)
    const q = new URLSearchParams(location.hash.split('?')[1] || '')
    const code = q.get('code'), state = q.get('state'), error = q.get('error')
    if (code || error) {
      history.replaceState(null, '', location.pathname + location.search + '#/hmrc')
      if (error) { setMsg(error === 'access_denied' ? 'You chose not to give TradeSolo permission, so nothing was connected.' : `HMRC sign-in didn't finish: ${q.get('error_description') || error}`); refresh(); return }
      setMsg('Finishing the connection…')
      hmrc('finish', { code, state }).then(() => { setMsg('Connected to HMRC.'); refresh() }).catch(e => { setMsg(e.message); refresh() })
    } else refresh()
  }, [])
  if (s.partnership?.on) return <div className="page"><TopBar title="HMRC" onBack={() => back('/accounts')} /><main className="content"><section className="card"><p className="small" style={{ margin: 0 }}>Partnerships aren't in Making Tax Digital yet. Each partner puts their share on their own Self Assessment. Your shares are on the Tax tab in the Money centre.</p></section></main></div>
  const TABS = [['connect', 'Connect'], ['business', 'Business'], ['updates', 'Updates'], ['estimate', 'Estimate'], ['year', 'Year end']]
  return (
    <div className="page">
      <TopBar title="HMRC" sub="Making Tax Digital" onBack={() => back('/accounts')} />
      <main className="content">
        {st?.sandbox && <p className="hm-practice">Practice mode: this uses HMRC's test system. Nothing real is sent.</p>}
        {msg && <p className="bk-msg">{msg}</p>}
        <div className="hm-tabs">{TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        {tab === 'connect' && <Connect st={st} refresh={refresh} s={s} />}
        {tab === 'business' && <Business s={s} st={st} />}
        {tab === 'updates' && <Updates s={s} st={st} owners={s.owners} />}
        {tab === 'estimate' && <Estimate s={s} st={st} />}
        {tab === 'year' && <YearEnd s={s} st={st} />}
      </main>
    </div>
  )
}
