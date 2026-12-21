// Offline drafts only. No Cloud client, credentials, channels or API writes.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {registrationDevTarget} from '../functions/registration_guard_profile.js';

const {projectId, region} = registrationDevTarget;
const service = 'registrationcreateguarddev';
const scope = [
  'metric.type="run.googleapis.com/request_count"',
  'resource.type="cloud_run_revision"',
  'resource.labels.project_id="' + projectId + '"',
  'resource.labels.location="' + region + '"',
  'resource.labels.service_name="' + service + '"',
];
const signals = [
  {key: 'requests', name: 'Request burst', filter: [], matches: () => true},
  {key: 'forbidden', name: 'HTTP 403 burst', filter: ['metric.labels.response_code="403"'],
    matches: code => code === '403'},
  {key: 'errors', name: 'HTTP 5xx burst', filter: ['metric.labels.response_code_class="5xx"'],
    matches: code => code.startsWith('5')},
];

// Each threshold is the first integer that should trigger the alert.
// They must be chosen separately from the fixed hourly account quotas.
export function registrationAlertDraft(thresholds) {
  if (!thresholds || Object.keys(thresholds).length !== signals.length ||
      signals.some(({key}) => !Object.hasOwn(thresholds, key) ||
        !Number.isSafeInteger(thresholds[key]) || thresholds[key] < 1)) {
    throw Error('three-positive-registration-alert-thresholds-required');
  }
  const policies = signals.map(({key, name, filter}) => ({
    displayName: 'DEV registration guard - ' + name,
    enabled: false,
    notificationChannels: [],
    combiner: 'OR',
    conditions: [{
      displayName: name + ' / 5 min',
      conditionThreshold: {
        filter: [...scope, ...filter].join(' AND '),
        aggregations: [{alignmentPeriod: '300s', perSeriesAligner: 'ALIGN_SUM', crossSeriesReducer: 'REDUCE_SUM'}],
        comparison: 'COMPARISON_GT', thresholdValue: thresholds[key] - 1,
        duration: '0s', trigger: {count: 1},
      },
    }],
    documentation: {mimeType: 'text/markdown', content:
      'Check the active revision and guard decisions. HTTP counts include retries. ' +
      'A 403 can be an intentional pause. Do not reset counters or disable protection.'},
  }));
  return {projectId, policies};
}

// Simulation for one complete 5-minute window. Input is counts by HTTP code
// only, never raw request logs. Missing samples cannot establish a quiet window.
export function previewRegistrationAlerts(thresholds, countsByCode) {
  const {policies} = registrationAlertDraft(thresholds);
  if (!countsByCode || typeof countsByCode !== 'object' || Array.isArray(countsByCode)) throw Error('http-counts-required');
  const rows = Object.entries(countsByCode);
  if (!rows.length) return {status: 'no-data'};
  if (rows.some(([code, n]) => !/^[1-5]\d\d$/.test(code) || !Number.isSafeInteger(n) || n < 0)) throw Error('invalid-http-count');
  const counts = {}, triggered = [];
  for (const [i, signal] of signals.entries()) {
    const count = rows.reduce((sum, [code, n]) => signal.matches(code) ? sum + n : sum, 0);
    if (!Number.isSafeInteger(count)) throw Error('invalid-http-count');
    counts[signal.key] = count;
    if (count > policies[i].conditions[0].conditionThreshold.thresholdValue) triggered.push(signal.key);
  }
  return {status: 'observed', counts, triggered};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length !== 3 || !args.every(x => /^[1-9]\d*$/.test(x))) {
    throw Error('Usage: node tools/registration_alerts.mjs <requests> <403> <5xx>');
  }
  const [requests, forbidden, errors] = args.map(Number);
  console.log(JSON.stringify(registrationAlertDraft({requests, forbidden, errors}), null, 2));
}
