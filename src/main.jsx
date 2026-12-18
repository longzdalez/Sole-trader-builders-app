import { createRoot } from 'react-dom/client'
import { ErrorBoundary, FeedbackHost, AskFeedback } from './feedback'
import './styles.css'
import './redesign.css'
import './redesign2.css'
import { initCloud, cloudEnabled, useStatus, keepStorage } from './store'
import { useRoute, RestoreScroll } from './router'
import Home, { FinishedJobs } from './pages/Home'
import JobInfo, { JobTodos } from './pages/Job'
import Docs from './pages/Docs'
import Receipts from './pages/Receipts'
import Materials, { Folder } from './pages/Materials'
import Money from './pages/Money'
import Schedule from './pages/Schedule'
import Invoices, { InvoiceEdit } from './pages/Invoices'
import Settings, { applyDisplay } from './pages/Settings'
import Extras from './pages/Extras'
import Photos from './pages/Photos'
import Snags from './pages/Snags'
import Hours from './pages/Hours'
import Contacts, { Renewals } from './pages/Contacts'
import Search from './pages/Search'
import CashFlowPage from './pages/CashFlow'
import MoneyCentre from './pages/MoneyCentre'
import Help from './pages/Help'
import Accounts from './pages/Accounts'
import BankCheck from './pages/BankCheck'
import Hmrc from './pages/Hmrc'
import Support from './pages/Support'
import CheckChanges from './pages/CheckChanges'
import { PriceBook, Estimates, Estimate, Calculators } from './pages/Tools'
import Share from './pages/Share'
import VoiceButton from './Voice'
import Reports from './pages/Reports'
import WhatsNew from './WhatsNew'
import Checklists from './pages/Checklists'
import { Accept, Enquiry } from './Incoming'
import { UndoBar } from './ui'
import { startReminders } from './reminders'
import AlarmPopup from './AlarmPopup'
import { applyTheme } from './theme'
import { applyTradeLook } from './tradeLook'
// Loaded after every page so the slick look sits on top
import './theme3d.css'
import './quick-colours.css'
import './depth.css'

function App() {
  const r = useRoute()
  const st = useStatus()
  if (!st.ready) return null
  // Cloud backup is optional (Settings → Cloud backup), so nobody is ever locked out of what's on their phone
  let page, jobId = null
  if (r[0] === 'job' && r[1]) {
    jobId = r[1]
    const sub = r[2] || ''
    page = sub === 'docs' ? <Docs id={jobId} />
      : sub === 'materials' ? <Materials id={jobId} />
      : sub === 'folder' ? <Folder id={jobId} fid={r[3]} />
      : sub === 'money' ? <Money id={jobId} />
      : sub === 'schedule' ? <Schedule id={jobId} />
      : sub === 'invoices' ? <Invoices id={jobId} />
      : sub === 'invoice' ? <InvoiceEdit id={jobId} iid={r[3]} />
      : sub === 'extras' ? <Extras id={jobId} />
      : sub === 'todos' ? <JobTodos id={jobId} />
      : sub === 'receipts' ? <Receipts id={jobId} />
      : sub === 'photos' ? <Photos id={jobId} />
      : sub === 'snags' ? <Snags id={jobId} />
      : sub === 'hours' ? <Hours id={jobId} />
      : sub === 'checklists' ? <Checklists id={jobId} />
      : <JobInfo id={jobId} />
  } else if (r[0] === 'settings') page = <Settings />
  else if (r[0] === 'share') page = <Share />
  else if (r[0] === 'contacts') page = <Contacts />
  else if (r[0] === 'renewals') page = <Renewals />
  else if (r[0] === 'search') page = <Search />
  else if (r[0] === 'cashflow') page = <CashFlowPage />
  else if (r[0] === 'money') page = <MoneyCentre />
  else if (r[0] === 'help') page = <Help />
  else if (r[0] === 'support') page = <Support />
  else if (r[0] === 'check') page = <CheckChanges />
  else if (r[0] === 'accounts') page = <Accounts />
  else if (r[0] === 'bank') page = <BankCheck />
  else if (r[0] === 'hmrc') page = <Hmrc />
  else if (r[0] === 'reports') page = <Reports />
  else if (r[0] === 'accept' && r[2]) page = <Accept jid={r[1]} iid={r[2]} />
  else if (r[0] === 'enquiry') page = <Enquiry />
  else if (r[0] === 'pricebook') page = <PriceBook />
  else if (r[0] === 'price') page = r[1] ? <Estimate eid={r[1]} /> : <Estimates />
  else if (r[0] === 'calc') page = <Calculators to={new URLSearchParams(location.hash.split('?')[1] || '').get('to')} />
  else if (r[0] === 'finished') page = <FinishedJobs />
  else page = <Home />
  // The microphone only adds things that belong on the page that's open. Pages with nothing to add get no microphone.
  const voicePage = jobId ? JOB_VOICE[r[2] || ''] : TOP_VOICE[r[0] || '']
  return <>
    <ErrorBoundary route={r.join('/')}>{page}</ErrorBoundary>
    <RestoreScroll />
    <FeedbackHost />
    <AskFeedback />
    <UndoBar />
    <AlarmPopup />
    <WhatsNew />
    {voicePage && <VoiceButton key={voicePage + (jobId || '') + (r[3] || '')} ctx={{ page: voicePage, jobId, folderId: r[2] === 'folder' ? r[3] : null }} />}
  </>
}

const JOB_VOICE = { '': 'job', materials: 'materials', folder: 'folder', money: 'money', schedule: 'schedule', extras: 'extras', snags: 'snags', hours: 'hours', todos: 'jobtodos' }
const TOP_VOICE = { '': 'home', home: 'home', money: 'moneyhome', pricebook: 'pricebook' }

applyDisplay()
applyTheme()
applyTradeLook()
initCloud()
keepStorage()
startReminders()
createRoot(document.getElementById('root')).render(<App />)

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {})
}
