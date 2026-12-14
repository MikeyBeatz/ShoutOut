import { assertProductionDatabase, isProductionRuntimeProject } from './production_profile.js';
// Shared declarations/factory only. Importing this module performs no provider I/O.
import { getAuth } from 'firebase-admin/auth';
import { defineSecret } from 'firebase-functions/params';
import { geographyConfiguration } from './geography_configuration.js';
import { createGeoapifyResolver } from './geography_provider.js';
import { createGeographyRuntime } from './geography_runtime.js';
import { createFeedRuntime } from './feed_runtime.js';

const key = defineSecret('GEOAPIFY_SERVER_KEY');
export const geographySecretOptions = geographyConfiguration.enabled ? { secrets: [key] } : {};
export function preparedGeographyRuntime(db, { enabled = geographyConfiguration.enabled, clock = () => new Date() } = {}) {
  if (typeof enabled !== 'boolean') throw Error('geography-host-enabled-required');
  if (!enabled) return createGeographyRuntime(null, { enabled: false });
  if (db?.projectId !== 'shoutout-dev-46c81' && !isProductionRuntimeProject(db?.projectId) && !(db?.projectId === 'shoutout-rules-test' &&
      process.env.FIRESTORE_EMULATOR_HOST === '127.0.0.1:8080')) throw Error('geography-host-explicit-dev-required');
  assertProductionDatabase(db);
  const feed = createFeedRuntime(db, getAuth(), { clock });
  return createGeographyRuntime(feed.database, { enabled: true, clock, resolve: createGeoapifyResolver({ apiKey: () => key.value() }) });
}
export async function runPreparedGeographyMaintenance(db, { enabled = geographyConfiguration.enabled,
  clock = () => new Date(), monotonic, workMillis = 10000 } = {}) {
  return preparedGeographyRuntime(db, { enabled, clock }).maintenance({ workMillis, ...(monotonic ? { workClock: monotonic } : {}) });
}
