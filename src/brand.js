// The business name the owner picks in Settings (settings.business.name), used in the logo, page title and PDFs.
import { get, useRecord } from './store'

import { TRADE } from './trades'
export const DEFAULT_NAME = TRADE.defaultName
export const brandName = () => (get('settings')?.data?.business?.name || '').trim() || DEFAULT_NAME

// Up to two letters for the little house logo, e.g. "Smith Building Services" -> "SB"
export function initials(name) {
  const words = (name || '').replace(/[^\p{L}\p{N}\s&]/gu, ' ').split(/\s+/).filter(w => w && w !== '&')
  return (words.slice(0, 2).map(w => w[0]).join('') || 'B').toUpperCase()
}

export function useBrand() {
  const r = useRecord('settings')
  const name = (r?.data?.business?.name || '').trim() || DEFAULT_NAME
  if (typeof document !== 'undefined' && document.title !== name) document.title = name
  return { name, letters: initials(name), set: !!(r?.data?.business?.name || '').trim() }
}
