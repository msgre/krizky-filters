import assert from 'node:assert/strict';
import test from 'node:test';

import { pure } from './load-filters.mjs';

const { pagePath, pageFromPath } = pure;

test('pagePath a pageFromPath jsou opačné', () => {
  const cases = [
    ['/mista.html', 1, '/mista.html'],
    ['/mista.html', 3, '/mista-3.html'],
    ['/typ/hotel.html', 2, '/typ/hotel-2.html'],
    ['/katalog/', 1, '/katalog/'],
    ['/katalog/', 12, '/katalog/12/'],
    ['/', 2, '/2/'],
  ];
  for (const [base, page, path] of cases) {
    assert.equal(pagePath(base, page), path);
    assert.equal(pageFromPath(base, path), page, path);
  }
});

test('pageFromPath: jiné tvary téže adresy', () => {
  assert.equal(pageFromPath('/katalog/', '/katalog/index.html'), 1);
  assert.equal(pageFromPath('/katalog/', '/katalog/2'), 2);
  assert.equal(pageFromPath('/katalog/', '/katalog/2/index.html'), 2);
  assert.equal(pageFromPath('/katalog/', '/jinde/2/'), 1);
  assert.equal(pageFromPath('/mista.html', '/mista'), 1);
});
