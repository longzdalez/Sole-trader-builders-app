// Talking to the AI helper (the "ai" server function in supabase/functions/ai). Needs signal and a
// Cloud backup login, because the request goes through TradeSolo's own server, which holds the secret key.
import { supabase, cloudEnabled, status } from './store'

// AI buttons only show once the server side is set up: public/config.js → ai: true
export const aiPossible = () => cloudEnabled && !!(window.APP_CONFIG || {}).ai

export async function askAI(action, payload) {
  if (!cloudEnabled || !supabase) throw new Error('AI needs the cloud, which isn\'t set up in this version.')
  if (!navigator.onLine) throw new Error('No signal. AI needs the internet. Try again when you\'re connected.')
  if (!status.signedIn) throw new Error('Sign in to Cloud backup first (Settings → Cloud backup). It\'s free and keeps your AI requests private to you.')
  const { data, error } = await supabase.functions.invoke('ai', { body: { action, ...payload } })
  if (error) {
    let msg = ''
    try { msg = (await error.context?.json?.())?.error || '' } catch { }
    if (!msg && /not found|404/i.test(error.message || '')) msg = 'AI isn\'t switched on yet. It\'s coming soon.'
    throw new Error(msg || 'The AI helper couldn\'t answer just now. Please try again in a minute.')
  }
  if (data?.error) throw new Error(data.error)
  return data
}
