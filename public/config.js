// Fill these in to switch on live sync between phones.
window.APP_CONFIG = {
  supabaseUrl: '',
  supabaseKey: '',
  // Address of the hmrc function (supabase/functions/hmrc), e.g. https://xxxx.supabase.co/functions/v1/hmrc
  // Turns on Tax & accounts → Send to HMRC. Needs online backup (Supabase) set up too.
  hmrcUrl: '',
  // Where "Send feedback" emails go when online backup isn't set up
  supportEmail: '',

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
    verifyUrl: '',
    // iPhone: RevenueCat's public Apple API key (starts appl_) and the entitlement name set up in RevenueCat
    revenuecatAppleKey: '',
    entitlement: 'pro'
  }
}
