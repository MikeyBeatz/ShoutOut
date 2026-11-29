import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { defineSecret } from 'firebase-functions/params';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { geographyConfiguration } from './geography_configuration.js';
import { createGeoapifyResolver } from './geography_provider.js';
import { createGeographyRuntime } from './geography_runtime.js';
import { createFeedRuntime } from './feed_runtime.js';

if (!getApps().length) initializeApp();
const geoapifyKey = defineSecret('GEOAPIFY_SERVER_KEY');
export async function handleShoutGeography(event, { enabled = geographyConfiguration.enabled, openRuntime = () => {
  const feed = createFeedRuntime(getFirestore(), getAuth());
  return createGeographyRuntime(feed.database, { enabled: true, resolve: createGeoapifyResolver({ apiKey: () => geoapifyKey.value() }) });
} } = {}) {
  if (!enabled) return { status: 'off', providerCalls: 0 };
  if (!event.data) return { status: 'missing', providerCalls: 0 };
  const runtime = openRuntime(), queued = await runtime.enqueue(event.data);
  return queued.jobId ? runtime.step(queued.jobId) : queued;
}
export const enrichShoutGeography = onDocumentCreated({ document: 'shouts/{shoutId}', region: 'europe-west3',
  minInstances: 0, maxInstances: 1, concurrency: 1, memory: '256MiB', timeoutSeconds: 15, retry: false, secrets: [geoapifyKey] },
event => handleShoutGeography(event));
