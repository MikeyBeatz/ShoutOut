import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { geographyConfiguration, geographyServiceAccountOptions } from './geography_configuration.js';
import { geographySecretOptions, preparedGeographyRuntime } from './geography_host_runtime.js';

if (!getApps().length) initializeApp();
export async function handleShoutGeography(event, { enabled = geographyConfiguration.enabled,
  openRuntime = () => preparedGeographyRuntime(getFirestore()) } = {}) {
  if (!enabled) return { status: 'off', providerCalls: 0 };
  if (!event.data) return { status: 'missing', providerCalls: 0 };
  const runtime = openRuntime(), queued = await runtime.enqueue(event.data);
  return queued.jobId ? runtime.step(queued.jobId) : queued;
}
export const enrichShoutGeography = onDocumentCreated({ document: 'shouts/{shoutId}', region: 'europe-west3',
  minInstances: 0, maxInstances: 1, concurrency: 1, memory: '256MiB', timeoutSeconds: 15, retry: false,
  ...geographySecretOptions, ...geographyServiceAccountOptions() },
event => handleShoutGeography(event));
