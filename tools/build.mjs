import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const target = join(root, 'dist', 'studio');
const stage = target + '.next-' + process.pid;
const version = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')).version;
const source = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
try {
  await mkdir(stage, { recursive: true });
  for (const directory of ['web', 'levels', 'src']) {
    await cp(join(root, directory), join(stage, directory), { recursive: true });
  }
  await mkdir(join(stage, 'tools'));
  await cp(join(root, 'tools', 'serve.mjs'), join(stage, 'tools', 'serve.mjs'));
  await writeFile(join(stage, 'web', 'version.json'), JSON.stringify({ version, source }) + '\n');
  await writeFile(join(stage, 'index.html'),
    '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=./web/"><a href="./web/">Open Beat Path</a>\n');
  await writeFile(join(stage, 'START.txt'), 'Beat Path requires Node.js 22+ and a current browser.\n\nRun node tools/serve.mjs --static and open http://127.0.0.1:4173/.\nSource ' + source + '\n');
  await rm(target, { recursive: true, force: true });
  await rename(stage, target);
} finally {
  await rm(stage, { recursive: true, force: true });
}
console.log(target, source);
