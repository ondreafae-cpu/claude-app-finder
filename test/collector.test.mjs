// The collector cuts GitHub's search into star bands. A gap between two bands
// would silently drop projects, so the bands are checked here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SEARCHES, bands, starQ } from '../collect.mjs';
import { FLOOR } from '../build.mjs';
import fs from 'node:fs';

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

test('the publish job runs every week and only publishes and saves after the tests', () => {
  const yml = fs.readFileSync(new URL('../.github/workflows/publish.yml', import.meta.url), 'utf8');
  const cron = yml.match(/cron: '([^']+)'/)[1].split(' ');
  assert.equal(cron.length, 5);
  assert.match(cron[4], /^[0-6]$/, 'one fixed day of the week');
  assert.equal(cron[2] + cron[3], '**', 'every week of every month');
  const order = ['node collect.mjs', 'node build.mjs', 'node --test', 'actions/deploy-pages', 'git push origin HEAD:main'].map((step) => yml.indexOf(step));
  assert.ok(order.every((at) => at !== -1), 'every step is present');
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'collect, build, test, publish, save: in that order');
});

test('the tests run on every change, every pull request and every day', () => {
  const yml = fs.readFileSync(new URL('../.github/workflows/test.yml', import.meta.url), 'utf8');
  assert.match(yml, /\n  push:/);
  assert.match(yml, /\n  pull_request:/);
  assert.match(yml, /cron: '\d+ \d+ \* \* \*'/);
  assert.match(yml, /windows-latest/);
  assert.match(yml, /ubuntu-latest/);
});
