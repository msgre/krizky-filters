import assert from 'node:assert/strict';
import test from 'node:test';

import { pure } from './load-filters.mjs';

test('photoSrcset dosadí číslo fotky do všech adres', () => {
  const pattern = 'https://cdn.example.com/{id}_thumb.avif 330w, https://cdn.example.com/{id}.avif 1600w';
  assert.equal(
    pure.photoSrcset(pattern, '007'),
    'https://cdn.example.com/007_thumb.avif 330w, https://cdn.example.com/007.avif 1600w'
  );
});
