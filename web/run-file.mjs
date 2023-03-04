import { canonicalLevel, compileLevel, parseLevel } from '../src/level.mjs';
import { decodeInputs, digest, makeRun, replay } from '../src/replay.mjs';
import { BYTE_LIMIT, RULES } from '../src/rules.mjs';
import { OBJECTIVES } from '../src/solver.mjs';

export const LINK_LIMIT = 9000;
export const RUN_FILE_LIMIT = BYTE_LIMIT * 2 + 96_000;

export async function serializeRun({ level, source, record, imported }) {
  if (!source || !record) throw new Error('Source-bound run unavailable');
  const canonical = canonicalLevel(level);
  const levelHash = await digest(canonical);
  const run = await makeRun({ level, levelHash, source, inputs: record.inputs, objective: record.objective, record });
  return JSON.stringify({ run, custom: imported ? canonical : null });
}

export async function readRun(text, source, library) {
  if (typeof text !== 'string' || text.length > RUN_FILE_LIMIT ||
      new TextEncoder().encode(text).length > RUN_FILE_LIMIT) throw new Error('Run file exceeds the byte limit');
  const { run, custom } = JSON.parse(text);
  if (run?.rules !== RULES || run.source !== source || ![...OBJECTIVES, 'player'].includes(run.objective)) {
    throw new Error('Replay source or rules mismatch');
  }
  const level = custom === null ? library.find(item => item.id === run.level) : parseLevel(custom);
  if (!level || level.id !== run.level || await digest(canonicalLevel(level)) !== run.levelHash) {
    throw new Error('Replay level identity mismatch');
  }
  const inputs = decodeInputs(run.inputs, level);
  const played = replay(compileLevel(level), inputs);
  const fields = Object.keys(played.result);
  if (level.kind === 'finite' && played.result.phase !== 'complete') throw new Error('Finite run did not clear the level');
  if (!run.result || Object.keys(run.result).length !== fields.length ||
      fields.some(field => run.result[field] !== played.result[field]) ||
      await digest(JSON.stringify(played.trace)) !== run.traceHash) throw new Error('Replay trace mismatch');
  return { run, level, inputs, imported: custom !== null };
}

export function encodeLink(text) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > LINK_LIMIT) throw new Error('Run exceeds the link limit. Use Save run file.');
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function decodeLink(encoded) {
  if (!/^[a-zA-Z0-9_-]{1,12000}$/.test(encoded)) throw new Error('Invalid share data');
  const bytes = Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
