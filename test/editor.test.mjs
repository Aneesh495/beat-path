import assert from 'node:assert/strict';
import test from 'node:test';
import { first } from '../levels/first.mjs';
import { parseLevel } from '../src/level.mjs';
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
