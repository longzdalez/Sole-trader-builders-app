// The trade you're working in now (Settings → Your trades, switched from the home page). Re-draws on a switch.
import { useEffect, useState } from 'react'
import { activeTrade, myTrades } from './trades'
export function useTrade() {
  const [, setV] = useState(0)
  useEffect(() => { const f = () => setV(x => x + 1); window.addEventListener('tradechange', f); return () => window.removeEventListener('tradechange', f) }, [])
  return { trade: activeTrade(), mine: myTrades() }
}
