import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { prepareFunctionArtifact } from './function_artifact.mjs';
const root = resolve(import.meta.dirname, '..');
prepareFunctionArtifact(root, 'functions-geography', 'geography_host.js');
writeFileSync(resolve(root, 'build/firebase-geography.json'), JSON.stringify({
  functions: { source: 'functions-geography', codebase: 'geography' },
}, null, 2) + '\n');
process.stdout.write('Prepared inactive geography-only artifact; no deployment.\n');
