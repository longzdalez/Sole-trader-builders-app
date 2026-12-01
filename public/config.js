// Fill these in to switch on live sync between phones.
window.APP_CONFIG = {
  supabaseUrl: '',
  supabaseKey: '',

  // Free trial and subscription (see src/billing.js and PAID-APP-PLAN.md).
  // While enabled is false the app is completely free for everyone.
  // Switch it on once the subscriptions below exist in Google Play Console and the Play app is live.
  billing: {
    enabled: false,
    trialDays: 30,
    // Product ids of the subscriptions made in Play Console (Monetise > Subscriptions)
    products: ['pro_monthly', 'pro_yearly'],
    packageId: 'io.github.longzdalez.soletraderbuilders',
    playUrl: 'https://play.google.com/store/apps/details?id=io.github.longzdalez.soletraderbuilders',
    // Optional: address of the play-verify function (supabase/functions/play-verify) that checks
    // purchases with Google and acknowledges them. Leave empty to trust the phone's own purchase list.
    verifyUrl: ''
  }
}
