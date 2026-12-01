// Only preparation commands are installed. No login, network, apply or deploy command.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, relative, isAbsolute } from 'node:path';
import { createCapacityManifest, capacityPriceProposal, validateCapacityManifest } from './cloud_capacity_core.mjs';
import { planCapacityInstallation } from './cloud_capacity_operator.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export function prepareCapacityProposal(source) {
  const manifest = createCapacityManifest({ source });
  return { manifest, installation: planCapacityInstallation(manifest), prices: capacityPriceProposal() };
}
export function writeCapacityProposal(proposal, directory, workspace = root) {
  if (Object.keys(proposal).sort().join() !== 'installation,manifest,prices') throw Error('capacity-invalid-proposal');
  validateCapacityManifest(proposal.manifest);
  if (proposal.installation.digest !== planCapacityInstallation(proposal.manifest).digest) throw Error('capacity-invalid-installation');
  const base = resolve(workspace, 'build'), target = resolve(directory), path = relative(base, target);
  if (!path || path.startsWith('..') || isAbsolute(path)) throw Error('capacity-local-output-required');
  if (existsSync(target)) throw Error('capacity-output-already-exists');
  mkdirSync(target, { recursive: true });
  for (const [name, data] of Object.entries(proposal)) writeFileSync(resolve(target, name + '.json'), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  return { kind: 'capacity-preparation-files', output: target, source: proposal.manifest.source, digest: proposal.manifest.digest,
    executionAllowed: false, spendingAuthorized: false, blockers: proposal.manifest.blockers };
}
export function main(args) {
  if (args.length !== 1 || !['plan', 'prices'].includes(args[0])) throw Error('capacity-only-local-plan-or-prices-supported');
  if (args[0] === 'prices') return capacityPriceProposal();
  const git = a => execFileSync('git', a, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  const source = git(['rev-parse', 'HEAD']);
  if (git(['status', '--porcelain', '--untracked-files=all'])) throw Error('capacity-clean-source-required');
  return writeCapacityProposal(prepareCapacityProposal(source), resolve(root, 'build/capacity-preparation', source));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.stdout.write(JSON.stringify(main(process.argv.slice(2))) + '\n'); }
  catch { process.stderr.write('capacity-preparation-refused\n'); process.exitCode = 1; }
}
