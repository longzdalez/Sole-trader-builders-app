// How to use the app: short, simple steps. Opened from Settings.
import { TopBar, Icon } from '../ui'
import { openFeedback } from '../feedback'
import { back } from '../router'
import { useState } from 'react'
import WhatsNew from '../WhatsNew'

export const TOPICS = [
  { t: 'Make it yours', s: ['Open Settings (the cog at the top of the home page).', 'Under Your business, type your business name and your own name. The logo shows your initials.', 'Under Colours, pick a theme, choose your own two colours, or tap Surprise me.', 'When you\'re done, tap Done on the Make the app yours and How to use the app boxes on the home page. To get them back, tap the ? button at the top of the home page.'] },
  { t: 'Start a new job', s: ['On the home page, tap New job.', 'Type the job name and client details, then Save.', 'Tap the job to open it. Everything for that job lives inside it.'] },
  { t: 'Inside a job', s: ['Use the buttons along the top: Materials, Money, Schedule, Invoices, Photos, Hours and more.', 'The Overview shows what the job is worth and what has been paid.', 'When the job is done, set it to Finished and it moves to the Finished jobs folder.'] },
  { t: 'Scan a receipt', s: ['On the home page, tap Scan receipt and take a photo (or pick one).', 'The app reads the amount, VAT, shop and date.', 'Pick what it was for, then Save. Linking it to a job is optional.'] },
  { t: 'Add money in or out', s: ['Tap the £ button on the home page (or Add money in the Money centre).', 'Pick Money out or Money in, then type the amount.', 'Tap What for? and choose: Payment from a client or Other money in, or Subcontractor, Materials, Vehicle or Miscellaneous for money out.', 'Add a description, and the date if it wasn\'t today.', 'Linking it to a job is optional. Use Save + next to add several in a row, and Undo on the Saved message if you make a mistake.'] },
  { t: 'Paying yourself', s: ['Open a job, go to Money, and tap Add on Paid to yourself.', 'It shows in the Money centre under Paid to yourself, and isn\'t counted as a business cost.'] },
  { t: 'To-do reminders', s: ['Tap the bell next to a to-do.', 'Pick a quick time, like Tomorrow 8am, or choose a date and time.', 'Tap Save reminder. The first time, allow notifications when your phone asks.', 'Your phone buzzes at that time. If the app was fully closed, the reminder shows as soon as you open it.'] },
  { t: 'Car costs', s: ['Tap the car button on the home page.', 'Fill in ULEZ, congestion, fuel or tickets, then Save.'] },
  { t: 'Quotes and invoices', s: ['Open the job and tap Invoices & quotes.', 'Tap New invoice or New quote, fill in the lines, then Send or Save PDF.', 'When the client pays, set the status to Paid and the app can add it to your money in.'] },
  { t: 'Money centre', s: ['Tap the Money centre box on the home page.', 'The top shows your money in, money out and profit. Tap How it\'s worked out to see the sums.', 'Below are the lists: Money in, Materials, Subcontractors, Vehicle, Other costs and Paid to yourself.', 'Tap a list to see every payment in it. Tap a line to change or delete it. Tap Add to put in a new one.'] },
  { t: 'Money centre: Jobs and Tax', s: ['Jobs: profit on each job.', 'Tax: how much to keep back for tax, VAT and CIS, and the spreadsheet for the accountant.'] },
  { t: 'Quick add materials', s: ['Open a job, then Materials, then a folder.', 'Tap Quick add. Pick a type, then the item, then the size.', 'Tap a quick amount or use the big + and − buttons. Put the price in if you know it.', 'Tap Add. It stays on the same type so you can add the next thing straight away.'] },
  { t: 'Price a job', s: ['On the home page, tap Price a job, then Price a new job.', 'Tap Add materials and pick what you need. Prices you have used before fill in for you.', 'Put in your days and day rate, pick your markup, and add VAT if you charge it.', 'Tap Make a quote. It makes the quote on a new job, or a job you already have.'] },
  { t: 'Price book', s: ['Every price you put in is saved to your price book.', 'Tap the star to make it a favourite: favourites show first when you add materials.', 'Tap a shop button to check today\'s price, then change it if it has gone up.'] },
  { t: 'Calculators', s: ['On the home page, tap Calculators.', 'Fill in your sizes and it works out how much you need.', 'Tap Your figures to change the rules of thumb, like bricks per m², coverage or waste. The app remembers your figures.', 'Tap Add on a result to put it on your latest price for a job.'] },
  { t: 'Tax, HMRC, Xero and QuickBooks', s: ['On the home page, tap Tax & accounts.', 'Making Tax Digital shows the figures HMRC wants each quarter, worked out from your payments.', 'Tap File for Xero or File for QuickBooks, then import it there. Both can send your updates to HMRC.', 'The HMRC links take you straight to your tax account and the Making Tax Digital sign-up.'] },
  { t: 'Card payments', s: ['Get a payment link from Stripe, SumUp, Square or PayPal.', 'In Settings, under Business details for invoices, paste it into Your payment link.', 'Every invoice then has a Pay by card button, and it goes in the messages you send clients.'] },
  { t: 'End of the month', s: ['In the Money centre, scroll to Monthly summary.', 'Tap Send summary to share or save the PDF.', 'Once a month is done, tap Lock so it can\'t be changed by accident.'] },
  { t: 'Repeat payments', s: ['Things like van finance or insurance that come out every month.', 'Add them once and they show up each time they\'re due.', 'Tick it off when it has been paid.'] },
  { t: 'Talk instead of typing', s: ['Tap the orange microphone button.', 'Say what you want to add, like a to-do, a material, hours or some money.', 'Check what it heard, then Save.'] },
  { t: 'Keep it safe', s: ['Everything is saved on this phone.', 'In Settings, use Back up your jobs to send a copy to yourself, so nothing is lost if the phone is.'] },
  { t: 'Tick things off from Today', s: ['On the Today card, tap the tick beside a to-do or a material to mark it done without opening it.'] },
]

export default function Help() {
  const [news, setNews] = useState(false)
  return (
    <div className="page">
      <TopBar title="How to use the app" sub="Tap a topic to see the steps" onBack={() => back('/settings')} />
      <main className="content">
        <button className="card bk-entry fb-entry" onClick={openFeedback}><span className="q-ic orange"><Icon name="chat" size={24} /></span><span><b>Send feedback</b><br /><span className="small muted">Found a problem or have an idea? Tell us.</span></span><Icon name="right" size={20} /></button>
        <button className="card help-link" onClick={() => setNews(true)}><span><b>What's new</b><br /><span className="small muted">The latest changes to the app</span></span><Icon name="right" size={20} /></button>
        {news && <WhatsNew forceOpen onClose={() => setNews(false)} />}
        {TOPICS.map((x, i) => (
          <details key={i} className="card help-item">
            <summary><span className="help-num">{i + 1}</span>{x.t}<Icon name="down" size={20} /></summary>
            <ol>{x.s.map((s, j) => <li key={j}>{s}</li>)}</ol>
          </details>
        ))}
      </main>
    </div>
  )
}
