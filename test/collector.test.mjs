// The collector cuts GitHub's search into star bands. A gap between two bands
// would silently drop projects, so the bands are checked here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SEARCHES, bands, starQ } from '../collect.mjs';
import { FLOOR } from '../build.mjs';

function checkCover(list, floor) {
  const low = [...list].sort((a, b) => a[0] - b[0]);
  assert.equal(low[0][0], floor, 'starts at the lowest star count');
  for (let i = 0; i < low.length - 1; i++) {
    assert.ok(low[i][1] !== null, 'only the top band is open-ended');
    assert.ok(low[i][0] <= low[i][1], 'a band runs low to high');
    assert.equal(low[i + 1][0], low[i][1] + 1, `no gap or overlap after ${low[i][1]} stars`);
  }
  assert.equal(low[low.length - 1][1], null, 'the top band has no upper limit');
}

test('the star bands cover every star count with no gap or overlap', () => {
  for (const s of SEARCHES) checkCover(bands(s.floor, s.model), s.floor);
  for (const floor of [1, 5, 10, 25, 100]) checkCover(bands(floor, true), floor);
});

test('the most-starred band is collected first', () => {
  assert.equal(bands(10, true)[0][1], null);
});

test('a band is written the way GitHub search expects', () => {
  assert.equal(starQ(10, 10), 'stars:10');
  assert.equal(starQ(10, 19), 'stars:10..19');
  assert.equal(starQ(2500, null), 'stars:>=2500');
});

test('the page states the same lowest star count the collector uses', () => {
  assert.equal(FLOOR, Math.min(...SEARCHES.map((s) => s.floor)));
});

test('every search asks for the name, description and topics', () => {
  for (const s of SEARCHES) assert.match(s.q, /in:name,description,topics/);
});
