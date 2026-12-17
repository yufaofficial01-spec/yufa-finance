/* YUFA Finance - Supabase browser configuration.
 * Publishable keys are intended for browser use; protect data with Supabase RLS.
 * Never place sb_secret_, service_role, database passwords, or private keys here.
 */
window.YUFA_SUPABASE_CONFIG = {
  url: window.location.origin + '/supabase',
  publishableKey: 'sb_publishable_70sFCnnBJsi71E7Dr9F-DA_mg9sSJQX',
  // Set to the public half of the VAPID key pair after server secrets are configured.
  pushVapidPublicKey: "BOrQhZiXpbevEoEruN7zDuNpICzUvBAZEadZxgs7wJqcLmnZvYo3Xp0IK_xyC6oGsdkF-dPMIhtOHrZESpn_rSM"
};

// Public runtime settings shared with frontend variants.
// Keep the legacy YUFA_SUPABASE_CONFIG above: existing app modules use it.
// enableApprovalGate remains false until the approval migration is verified in production.
window.__YUFA_CONFIG__ = {
  mode: 'supabase-worker',
  supabasePublishableKey: window.YUFA_SUPABASE_CONFIG.publishableKey,
  enableApprovalGate: false
};
