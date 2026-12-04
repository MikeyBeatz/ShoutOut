// Explicit DEV artifact phase only. Default and all other projects stay off.
export function businessPromoDeploymentProfile(env = process.env) {
  const phase = env.SHOUTOUT_BUSINESS_PROMO_PHASE ?? 'off';
  if (!['off', 'compatibility', 'active', 'rollback'].includes(phase)) throw Error('invalid-business-promo-phase');
  const projects = [env.GCLOUD_PROJECT, env.GOOGLE_CLOUD_PROJECT].filter(Boolean);
  if (new Set(projects).size > 1) throw Error('ambiguous-business-promo-project');
  return Object.freeze({ enabled: phase === 'active' && projects[0] === 'shoutout-dev-46c81' && !env.FIRESTORE_EMULATOR_HOST });
}
