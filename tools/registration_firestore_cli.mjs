// DEV-only Firestore App Check. The target service cannot be changed by a flag.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {appCheckCommand, runCli} from './registration_app_check_command.mjs';
export {terminal} from './registration_app_check_command.mjs';

export const firestoreCommand = (args, options) => appCheckCommand('firestore', null, args, options);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runCli(firestoreCommand, 'firestore');
}
