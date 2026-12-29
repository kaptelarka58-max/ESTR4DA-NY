import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

execFileSync(process.execPath, ['--test', 'server.test.mjs'], { stdio: 'inherit' });
// Both functions in a deployment must recognise the same countdown.
writeFileSync('private/preview.key', randomBytes(32), { mode: 0o600 });
