import { lstat, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { files, json, MAX_BUNDLE_FILE, sha } from './protocol.mjs';

export async function readBounded(directory, name) {
  const path = join(directory, name);
  const stat = await lstat(path);
  if (!stat.isFile() || stat.size > MAX_BUNDLE_FILE) throw new Error('Evidence entry exceeds file limits: ' + name);
  return readFile(path);
}

export async function manifest(directory) {
  const entries = {};
  for (const name of files) {
    const bytes = await readBounded(directory, name);
    entries[name] = { bytes: bytes.length, sha256: sha(bytes) };
  }
  return entries;
}

export async function writeManifest(directory) {
  await writeFile(join(directory, 'manifest.json'), json(await manifest(directory)) + '\n');
}

export async function readBundle(directory) {
  const names = (await readdir(directory)).sort();
  const required = [...files, 'manifest.json'].sort();
  if (json(names) !== json(required)) throw new Error('Evidence manifest file list mismatch');
  const declared = JSON.parse(await readBounded(directory, 'manifest.json'));
  const checked = {};
  if (json(Object.keys(declared)) !== json(files)) throw new Error('Manifest entries mismatch');
  for (const name of files) {
    const bytes = await readBounded(directory, name);
    const hash = declared[name];
    if (hash?.bytes !== bytes.length || hash.sha256 !== sha(bytes)) throw new Error('Manifest hash mismatch: ' + name);
    checked[name] = JSON.parse(bytes);
  }
  return checked;
}
