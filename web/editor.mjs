import { canonicalLevel, parseLevel } from '../src/level.mjs';
import { BYTE_LIMIT, MODES, TYPES } from '../src/rules.mjs';
import { digest } from '../src/replay.mjs';
import { downloadJson } from './files.mjs';

const slot = 'beat-path.editor.1';
const geometries = ['x', 'y', 'w', 'h'];
const defaultValue = {
  mode: MODES[0], gravity: 'flip', speed: 3, dual: 'mirror',
  size: 3, tempo: 2, camera: 12, pad: 9, token: 1, loop: 8
};

function canonicalText(level) {
  return JSON.stringify(JSON.parse(canonicalLevel(level)), null, 2) + '\n';
}

function inspectorObject(level, get) {
  return level.objects.find(item => item.id === get('object-select').value);
}

function edit(level, get, type, previous) {
  const fields = Object.fromEntries(geometries.map(key => {
    const value = String(get('object-' + key).value).trim();
    if (!value) throw new Error('Object ' + key + ' is required');
    return [key, Number(value)];
  }));
  const id = previous?.id ?? Array.from({ length: 257 }, (_, index) => 'object-' + String(index + 1))
    .find(id => !level.objects.some(item => item.id === id));
  const value = previous?.type === type ? previous.value : defaultValue[type];
  return {
    id, type, ...fields,
    ...(value === undefined ? {} : { value }),
    ...(previous?.motion && type === 'hazard' ? { motion: previous.motion } : {}),
    ...(previous?.when && !['block', 'loop'].includes(type) ? { when: previous.when } : {})
  };
}

export function setupEditor(get, playtest) {
  const source = get('source');
  const selector = get('object-select');
  const type = get('object-type');
  const status = get('import-status');
  const message = get('lab-message');
  let pendingSave = Promise.resolve();
  for (const kind of TYPES) type.add(new Option(kind, kind));

  function fields(level) {
    const item = inspectorObject(level, get);
    type.value = item?.type ?? 'hazard';
    const defaults = { x: Math.min(28, level.length - 6), y: level.floor - 9, w: 6, h: 9 };
    for (const key of geometries) get('object-' + key).value = item?.[key] ?? defaults[key];
  }

  function refresh(level, selected) {
    selector.replaceChildren(new Option('New object', ''));
    for (const item of level.objects) selector.add(new Option(item.id, item.id));
    if (selected && level.objects.some(item => item.id === selected)) selector.value = selected;
    fields(level);
  }

  function load(level, provenance) {
    source.value = canonicalText(level);
    status.textContent = provenance;
    message.textContent = '';
    refresh(level);
  }

  function attempt(handler) {
    return async (...args) => {
      try {
        await handler(...args);
      } catch (error) {
        message.textContent = error.message;
      }
    };
  }

  function applyEdit(operation) {
    const level = parseLevel(source.value);
    const old = inspectorObject(level, get);
    if (operation !== 'add' && !old) throw new Error('Select an object first');
    const item = operation === 'remove' ? null : edit(level, get, type.value, operation === 'update' ? old : null);
    if (operation === 'add') level.objects.push(item);
    else if (operation === 'remove') level.objects = level.objects.filter(object => object.id !== old.id);
    else level.objects[level.objects.indexOf(old)] = item;
    const text = canonicalText(level);
    source.value = text;
    refresh(parseLevel(text), item?.id);
    status.textContent = 'Edited draft';
    message.textContent = item ? 'Applied ' + item.id : 'Removed ' + old.id;
  }

  selector.addEventListener('change', attempt(() => fields(parseLevel(source.value))));
  source.addEventListener('input', () => {
    status.textContent = 'Edited draft';
    try {
      refresh(parseLevel(source.value), selector.value);
      message.textContent = '';
    } catch (error) {
      message.textContent = error.message;
    }
  });
  get('add-object').addEventListener('click', attempt(() => applyEdit('add')));
  get('update-object').addEventListener('click', attempt(() => applyEdit('update')));
  get('remove-object').addEventListener('click', attempt(() => applyEdit('remove')));
  get('import').addEventListener('click', () => get('file').click());
  get('file').addEventListener('change', attempt(async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > BYTE_LIMIT) throw new Error('Import exceeds the byte limit');
    load(parseLevel(await file.text()), 'Imported · provenance unreviewed');
  }));
  get('download').addEventListener('click', attempt(() => {
    const level = parseLevel(source.value);
    downloadJson(canonicalText(level), level.id + '.beat.json');
  }));
  get('playtest').addEventListener('click', attempt(() => {
    const level = parseLevel(source.value);
    playtest(level);
  }));
  get('save').addEventListener('click', attempt(async () => {
    const text = canonicalLevel(parseLevel(source.value));
    const save = pendingSave.then(async () => {
      const hash = await digest(text);
      const prior = JSON.parse(localStorage.getItem(slot) ?? 'null');
      localStorage.setItem(slot, JSON.stringify({ version: 1, current: { text, hash },
        prior: prior?.version === 1 ? prior.current : null }));
    });
    pendingSave = save.catch(() => {});
    await save;
    message.textContent = 'Draft saved in this browser';
  }));
  get('reopen').addEventListener('click', attempt(async () => {
    const stored = JSON.parse(localStorage.getItem(slot) ?? 'null');
    if (!stored || stored.version !== 1) throw new Error('No compatible saved draft');
    for (const key of ['current', 'prior']) {
      const record = stored[key];
      if (typeof record?.text !== 'string' || record.text.length > BYTE_LIMIT || await digest(record.text) !== record.hash) continue;
      let level;
      try { level = parseLevel(record.text); } catch { continue; }
      load(level, 'Saved draft · provenance unreviewed');
      message.textContent = key === 'prior' ? 'Recovered the previous draft' : 'Reopened saved draft';
      return;
    }
    throw new Error('Saved draft integrity check failed');
  }));
  return { load };
}
