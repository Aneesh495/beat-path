import assert from 'node:assert/strict';
import test from 'node:test';
import { first } from '../levels/first.mjs';
import { canonicalLevel, parseLevel } from '../src/level.mjs';
import { digest } from '../src/replay.mjs';
import { setupEditor } from '../web/editor.mjs';

test('invalid inspector edit preserves the last valid draft', async () => {
  const savedOption = globalThis.Option;
  globalThis.Option = class {
    constructor(text, value) {
      this.text = text;
      this.value = value;
    }
  };
  try {
    const controls = new Map();
    const get = id => {
      if (!controls.has(id)) {
        controls.set(id, { value: '', textContent: '', handlers: {},
          add() {}, replaceChildren() { this.value = ''; },
          addEventListener(name, handler) { this.handlers[name] = handler; } });
      }
      return controls.get(id);
    };
    const editor = setupEditor(get, () => {});
    editor.load(first, 'Catalog');
    const before = get('source').value;
    get('object-select').value = 'first-gate';
    await get('object-select').handlers.change();
    get('object-w').value = '0';
    await get('update-object').handlers.click();
    assert.match(get('lab-message').textContent, /expected integer/);
    assert.equal(get('source').value, before);
    assert.equal(get('import-status').textContent, 'Catalog');
    get('object-w').value = '10';
    get('object-x').value = '';
    await get('update-object').handlers.click();
    assert.match(get('lab-message').textContent, /required/);
    assert.equal(get('source').value, before);
    assert.equal(get('import-status').textContent, 'Catalog');
    get('object-x').value = '30';
    get('object-w').value = '9';
    await get('update-object').handlers.click();
    assert.equal(parseLevel(get('source').value).objects.find(o => o.id === 'first-gate').w, 9);
    assert.equal(get('import-status').textContent, 'Edited draft');
  } finally {
    globalThis.Option = savedOption;
  }
});

test('reopen recovers the prior validated draft when the current checksum-valid draft is invalid', async () => {
  const oldOption = globalThis.Option;
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  globalThis.Option = class { constructor(text, value) { this.text = text; this.value = value; } };
  const good = canonicalLevel(first);
  const invalid = '{"version":999}';
  const record = {version:1,current:{text:invalid,hash:await digest(invalid)},prior:{text:good,hash:await digest(good)}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>JSON.stringify(record)}});
  try {
    const controls = new Map();
    const get = id => {
      if (!controls.has(id)) controls.set(id,{value:'',textContent:'',handlers:{},add(){},
        replaceChildren(){this.value='';},addEventListener(name,handler){this.handlers[name]=handler;}});
      return controls.get(id);
    };
    const editor = setupEditor(get,()=>{});
    get('source').value = 'unsaved draft';
    await get('reopen').handlers.click();
    assert.equal(canonicalLevel(parseLevel(get('source').value)),good);
    assert.equal(get('lab-message').textContent,'Recovered the previous draft');
    record.prior = null;
    get('source').value = 'keep this draft';
    await get('reopen').handlers.click();
    assert.equal(get('source').value,'keep this draft');
    assert.match(get('lab-message').textContent,/integrity check failed/);
  } finally {
    globalThis.Option = oldOption;
    if (oldStorage) Object.defineProperty(globalThis,'localStorage',oldStorage);
    else delete globalThis.localStorage;
  }
});
