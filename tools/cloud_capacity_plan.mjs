// Offline proposals only: no Firebase SDK, credentials, network or load executor.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { currentProfile, requiredInstances } from './capacity_model.mjs';

export const proposal = Object.freeze({
  stages: Object.freeze([100, 500, 1000, 2500, 5000]),
  rampSeconds: 120, steadySeconds: 600, recoverySeconds: 120, refreshSpreadSeconds: 60,
  maxExternalAttempts: 3, newsMode: 'quiet',
});

const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const sum = values => values.reduce((a, b) => a + b, 0);
const checked = value => {
  if (!Number.isSafeInteger(value) || value < 0) throw Error('unsafe-plan-total');
  return value;
};

export function buildCloudCapacityPlan(options = {}) {
  for (const key of Object.keys(options)) if (!Object.hasOwn(proposal, key)) throw Error(`unknown-option:${key}`);
  const p = { ...proposal, ...options };
  if (!Array.isArray(p.stages) || !p.stages.length || p.stages.some((n, i) =>
    !integer(n, 1, currentProfile.activeUsers) || i > 0 && n <= p.stages[i - 1]) ||
    !['rampSeconds', 'steadySeconds', 'recoverySeconds', 'refreshSpreadSeconds'].every(k => integer(p[k], 1, 86400)) ||
    !integer(p.maxExternalAttempts, 1, 10) || !['quiet', 'busy-bound'].includes(p.newsMode)) throw Error('invalid-plan');
  // One cohort per stage; markers created after its sole refresh stay local.
  // Movement is the measured four-request fixture, not a single recenter RPC.
  const stages = p.stages.map(sessions => {
    const actions = {
      feedStart: sessions, feedNext: sessions * (currentProfile.initialFeedPages - 1),
      feedRefresh: sessions, feedMovement: sessions * 4,
      // Real ReadTrackingRoot startup and the first Home barrier each pull;
      // the later explicit refresh adds one more pull (empty single pages).
      syncReadBatch: sessions, getReadStatePage: sessions * 3,
      reaction: Math.ceil(sessions * currentProfile.reactionsPerUser),
      save: Math.ceil(sessions * currentProfile.savesPerUser),
      comment: Math.ceil(sessions * currentProfile.commentsPerUser),
      publication: Math.ceil(sessions * currentProfile.publicationsPerUser),
      report: Math.ceil(sessions * currentProfile.reportsPerUser),
      // Conservative overlap of busy polling and pending-news verification.
      // Actual coalescing/backoff may issue fewer; neither is a prediction.
      news: p.newsMode === 'quiet' ? 0 : sessions * (Math.ceil(p.steadySeconds / 5) + Math.ceil(p.steadySeconds / 15)),
    };
    const endpointActions = {
      getFeedPage: sum(['feedStart', 'feedNext', 'feedRefresh', 'feedMovement', 'news'].map(k => actions[k])),
      syncReadBatch: actions.syncReadBatch, getReadStatePage: actions.getReadStatePage,
      toggleShoutReaction: actions.reaction, toggleShoutSave: actions.save,
      createComment: actions.comment, createShout: actions.publication, createContentReport: actions.report,
    };
    Object.values(endpointActions).forEach(checked);
    const logicalActions = checked(sum(Object.values(endpointActions)));
    const externalAttemptCeiling = checked(logicalActions * p.maxExternalAttempts);
    const sustainedSizing = Object.entries(endpointActions).map(([endpoint, actions]) => {
      const averageRps = actions / p.steadySeconds;
      return { endpoint, actions, averageRps,
        startupArrivalRps: ['getFeedPage', 'getReadStatePage'].includes(endpoint) ? sessions * (endpoint === 'getReadStatePage' ? 2 : 1) / p.rampSeconds : null,
        refreshArrivalRps: ['getFeedPage', 'getReadStatePage', 'syncReadBatch'].includes(endpoint) ? sessions / p.refreshSpreadSeconds : null,
        sensitivity: [250, 1000, 3000].flatMap(serviceMillis => [1, 8, 16].map(concurrency => ({
          serviceMillis, concurrency, instances: requiredInstances(averageRps, serviceMillis, concurrency),
        }))) };
    });
    return { sessions, actions, endpointActions, logicalActions, externalAttemptCeiling,
      durationSeconds: p.rampSeconds + p.steadySeconds + p.recoverySeconds,
      newsSignalLogicalSubscriptions: sessions * currentProfile.newsHeads,
      newLocalReadMarkers: sessions * currentProfile.newReadMarkersPerUser,
      uploadedNewMarkers: sessions * 32, pendingAtEnd: sessions * (currentProfile.newReadMarkersPerUser - 32),
      sustainedSizing };
  });
  return { version: 1, kind: 'offline-cloud-capacity-proposal', executionAllowed: false,
    target: { registeredAccounts: currentProfile.registeredAccounts, activeSessions: currentProfile.activeUsers },
    assumptions: p, stages,
    totals: { logicalActions: checked(sum(stages.map(s => s.logicalActions))),
      externalAttemptCeiling: checked(sum(stages.map(s => s.externalAttemptCeiling))),
      durationSeconds: sum(stages.map(s => s.durationSeconds)) },
    exclusions: ['Fixture/Auth creation, sign-in, token refresh, App Check and Rules/listener requests are separate.',
      'Additional promo/body-completion/continuation RPCs require actual adapter traces and separate reservations.',
      'No database billing, internal SDK retry bound, latency or cloud compression is inferred from these counts.',
      'Startup, refresh bursts and sustained sizing must be measured separately; these averages are not peak guarantees.',
      'Signals use the measured31-head shape; density, coverage and reconnects change actual listener delivery.',
      'Recovery, preparation, teardown and retained data cost need separate reservations; quiet does not mean zero database work.',
      'Stage progression, SLO, resource profiles, prices and budget still need explicit approval.'] };
}

export const requiredCostComponents = Object.freeze([
  'documentReads', 'indexReadBatches', 'writes', 'deletes', 'cpuSeconds', 'gibSeconds',
  'invocations', 'egressGib', 'storageGibMonths', 'loggingGib', 'auth', 'appCheck',
  'provider', 'generator', 'cleanupAndTail',
]);

// User-supplied scenario reservations and prices, not observed billing or a cap.
// Unknown quantities/prices remain unknown, never silently become free.
export function costEnvelope({ components, budgetCzk, reserveFraction }) {
  if (!Array.isArray(components) || !Number.isFinite(budgetCzk) || budgetCzk <= 0 ||
      !Number.isFinite(reserveFraction) || reserveFraction < 0 || reserveFraction >= 1) throw Error('invalid-cost-envelope');
  const seen = new Set(), missing = [], subtotals = [];
  for (const c of components) {
    if (!c || !requiredCostComponents.includes(c.name) || seen.has(c.name)) throw Error('invalid-cost-component');
    seen.add(c.name);
    for (const key of ['quantity', 'czkPerUnit']) if (c[key] !== null && (!Number.isFinite(c[key]) || c[key] < 0)) throw Error('invalid-cost-value');
    if (typeof c.basis !== 'string' || !c.basis.trim()) throw Error('cost-basis-required');
    if (c.quantity === null || c.czkPerUnit === null) missing.push(c.name);
    else {
      const czk = c.quantity * c.czkPerUnit;
      if (!Number.isFinite(czk)) throw Error('unsafe-cost-total');
      subtotals.push({ name: c.name, czk });
    }
  }
  missing.push(...requiredCostComponents.filter(name => !seen.has(name)));
  const knownSubtotalCzk = sum(subtotals.map(c => c.czk));
  if (!Number.isFinite(knownSubtotalCzk)) throw Error('unsafe-cost-total');
  const planningAllowanceCzk = budgetCzk * (1 - reserveFraction);
  return { kind: 'offline-cost-arithmetic-not-billing-cap', executionAllowed: false,
    missing, subtotals, knownSubtotalCzk, totalCzk: missing.length ? null : knownSubtotalCzk,
    budgetCzk, reserveFraction, planningAllowanceCzk,
    arithmeticFits: missing.length ? null : knownSubtotalCzk <= planningAllowanceCzk };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode = 'plan', file] = process.argv.slice(2);
  if (!['plan', 'cost'].includes(mode) || process.argv.length > 4 || mode === 'cost' && !file) throw Error('usage: plan [local.json] | cost local.json');
  const input = file ? JSON.parse(readFileSync(file, 'utf8')) : {};
  console.log(JSON.stringify(mode === 'plan' ? buildCloudCapacityPlan(input) : costEnvelope(input), null, 2));
}
