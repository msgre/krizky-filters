import assert from 'node:assert/strict';
import test from 'node:test';

import { pure } from './load-filters.mjs';

test('publishUpdate: stejný stav dostane posluchač události i skript, který se spustí později', () => {
  globalThis.document = new EventTarget();
  const heard = [];
  globalThis.document.addEventListener('krizky-filters:update', (e) => {
    // V době události už musí být uložený nový stav.
    assert.equal(globalThis.krizkyFilters.lastUpdate, e.detail);
    heard.push(e.detail);
  });
  const first = { filteredRecords: [{ slug: 'a' }] };
  const second = { filteredRecords: [] };
  pure.publishUpdate(first);
  pure.publishUpdate(second);
  assert.deepEqual(heard, [first, second]);
  assert.equal(globalThis.krizkyFilters.lastUpdate, second);
});
