// Runs Vitest from a working directory whose Windows drive letter is upper case.
// From a lowercase "c:\..." directory (VS Code's terminal often opens one), Vitest loads two
// copies of itself and every test file fails with "failed to find the current suite".
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const upper = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase());
const root = upper(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'));
const vitest = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');

const result = spawnSync(process.execPath, [vitest, ...process.argv.slice(2)], { cwd: root, stdio: 'inherit' });
process.exit(result.status ?? 1);
