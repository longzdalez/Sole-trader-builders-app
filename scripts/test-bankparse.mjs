// node scripts/test-bankparse.mjs : checks the bank statement reader on the main UK bank layouts
import { parseStatement, hintFor, matchLines } from '../src/bankparse.js'
const t = (name, text, want) => { const r = parseStatement(name, text); const ok = JSON.stringify(r) === JSON.stringify(want); console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : JSON.stringify(r)) ; if (!ok) process.exitCode = 1 }
t('monzo.csv', 'Transaction ID,Date,Time,Type,Name,Emoji,Category,Amount,Currency\ntx1,01/12/2026,09:00,Card payment,Screwfix,,General,-45.20,GBP\ntx2,02/12/2026,10:00,Faster payment,Mrs Patel,,Income,1500.00,GBP\n',
  [{ date: '2026-12-01', desc: 'Screwfix', amount: -45.2 }, { date: '2026-12-02', desc: 'Mrs Patel', amount: 1500 }])
t('nationwide.csv', '"Account Name:","FlexDirect ****1234"\n"Account Balance:","£1,000.00"\n\n"Date","Transaction type","Description","Paid out","Paid in","Balance"\n"03 Dec 2026","Visa purchase","TRAVIS PERKINS","£1,234.56","","£500.00"\n"04 Dec 2026","Bank credit","J SMITH","","£200.00","£700.00"\n',
  [{ date: '2026-12-03', desc: 'TRAVIS PERKINS', amount: -1234.56 }, { date: '2026-12-04', desc: 'J SMITH', amount: 200 }])
t('lloyds.csv', 'Transaction Date,Transaction Type,Sort Code,Account Number,Transaction Description,Debit Amount,Credit Amount,Balance\n05/12/2026,DEB,\'30-00-00,12345678,SHELL WATFORD,60.00,,940.00\n',
  [{ date: '2026-12-05', desc: 'SHELL WATFORD', amount: -60 }])
t('barclays.csv', 'Number,Date,Account,Amount,Subcategory,Memo\n,06/12/2026,20-00-00 1234,-12.99,PAYMENT,NETFLIX.COM\n',
  [{ date: '2026-12-06', desc: 'NETFLIX.COM', amount: -12.99 }])
t('starling.csv', 'Date,Counter Party,Reference,Type,Amount (GBP),Balance (GBP),Spending Category\n07/12/2026,Mr Jones,INV-002,FASTER PAYMENT,850.00,1790.00,INCOME\n',
  [{ date: '2026-12-07', desc: 'Mr Jones · INV-002', amount: 850 }])
t('hsbc.csv', '08/12/2026,TOOLSTATION LTD,-23.40\n09/12/2026,HMRC SA,-500.00\n',
  [{ date: '2026-12-08', desc: 'TOOLSTATION LTD', amount: -23.4 }, { date: '2026-12-09', desc: 'HMRC SA', amount: -500 }])
t('x.ofx', '<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261210120000<TRNAMT>-15.00<NAME>RINGGO<MEMO>PARKING</STMTTRN></OFX>',
  [{ date: '2026-12-10', desc: 'RINGGO · PARKING', amount: -15 }])
console.log(hintFor({ desc: 'TRAVIS PERKINS', amount: -5 }).tone, hintFor({ desc: 'NETFLIX.COM', amount: -5 }).tone, hintFor({ desc: 'Mrs Patel', amount: 5 }).tone, hintFor({ desc: 'HMRC SA', amount: -5 }).tone)
const m = matchLines([{ id: 'a', date: '2026-12-02', amount: 1500 }, { id: 'b', date: '2026-12-01', amount: -45.2 }], [{ key: 'm1', kind: 'income', amount: 1500, date: '2026-11-30' }, { key: 'm2', kind: 'expense', amount: 45.2, date: '2026-12-20' }])
console.log('match', Object.keys(m).join(','), m.a?.key)
