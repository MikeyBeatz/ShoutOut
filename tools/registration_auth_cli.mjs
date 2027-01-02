// DEV-only Auth App Check. The target service cannot be changed by a flag.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {appCheckCommand, runCli} from './registration_app_check_command.mjs';
import {verifyAuthWeb} from './registration_auth_web.mjs';

export const authCommand = (args, options) => appCheckCommand('auth', verifyAuthWeb, args, options);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runCli(authCommand, 'auth');
}
