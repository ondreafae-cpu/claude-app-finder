// The built catalogue (site/apps.json and site/meta.json): the file every visitor downloads.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TYPES, PURPOSES, keep, classify, purposesOf, FLOOR, CLIP } from '../build.mjs';
import core from '../site/finder-core.js';

const SITE = new URL('../site/', import.meta.url);
const read = (name) => fs.readFileSync(new URL(name, SITE), 'utf8');
const has = (name) => fs.existsSync(new URL(name, SITE));
const built = has('apps.json') && has('meta.json');
const opts = { skip: built ? false : 'site/apps.json is not built yet: run node collect.mjs, then node build.mjs' };

const rows = built ? JSON.parse(read('apps.json')) : [];
const meta = built ? JSON.parse(read('meta.json')) : null;

test('the catalogue is a big list', opts, () => {
  assert.ok(Array.isArray(rows));
  assert.ok(rows.length >= 5000, `only ${rows.length} projects: the collection probably stopped early`);
});

test('the data file is one project per line and small enough to host', opts, () => {
  const text = read('apps.json');
  assert.equal(text.split('\n').length, rows.length + 3);
  assert.ok(text.length < 16 * 1024 * 1024, 'under 16 MB');
});

test('every line has the ten fields the page reads', opts, () => {
  for (const r of rows) {
    assert.equal(r.length, 10, r[0]);
    assert.match(r[0], /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/, 'owner/name: ' + r[0]);
    assert.equal(typeof r[1], 'string');
    assert.ok(r[1].length <= CLIP, 'description clipped: ' + r[0]);
    assert.ok(Number.isInteger(r[2]) && r[2] >= FLOOR, 'stars: ' + r[0]);
    assert.equal(typeof r[3], 'string');
    assert.ok(typeof r[4] === 'string' && r[4].length > 0 && r[4] !== 'NOASSERTION', 'licence: ' + r[0]);
    assert.equal(typeof r[5], 'string');
    assert.match(r[6], /^\d{4}-\d{2}-\d{2}$/, 'date: ' + r[0]);
    assert.ok(Number.isInteger(r[7]) && r[7] >= 0 && r[7] < TYPES.length, 'type: ' + r[0]);
    assert.ok(r[8] === 0 || r[8] === 1, 'retired flag: ' + r[0]);
    assert.ok(Array.isArray(r[9]) && r[9].length <= 2 && new Set(r[9]).size === r[9].length, 'uses: ' + r[0]);
    for (const u of r[9]) assert.ok(Number.isInteger(u) && u >= 0 && u < PURPOSES.length, 'use: ' + r[0]);
  }
});

test('no project is listed twice', opts, () => {
  const seen = new Set();
  for (const r of rows) {
    const key = r[0].toLowerCase();
    assert.ok(!seen.has(key), 'listed twice: ' + r[0]);
    seen.add(key);
  }
});

test('projects are stored most-starred first', opts, () => {
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1][2] >= rows[i][2], 'out of order at line ' + i);
});

test('no update date is in the future', opts, () => {
  const limit = new Date(Date.parse(meta.collected) + 2 * 86400000).toISOString().slice(0, 10);
  for (const r of rows) assert.ok(r[6] <= limit, r[0] + ' ' + r[6]);
});

test('the counts on the page match the data', opts, () => {
  assert.equal(meta.total, rows.length);
  assert.ok(meta.seen >= meta.total);
  assert.equal(meta.floor, FLOOR);
  assert.match(meta.collected, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(meta.types.map((t) => t.id), TYPES.map((t) => t.id));
  const counts = TYPES.map(() => 0);
  for (const r of rows) counts[r[7]]++;
  assert.deepEqual(meta.types.map((t) => t.count), counts);
});

test('every type has projects, and no type swallows the catalogue', opts, () => {
  for (const t of meta.types) {
    assert.ok(t.count > 0, t.label + ' is empty');
    assert.ok(t.count < rows.length * 0.6, t.label + ' holds most of the catalogue: the sorting rules are probably broken');
  }
  const etc = meta.types[meta.types.length - 1];
  assert.ok(etc.count < rows.length * 0.2, 'too many projects fell through to ' + etc.label);
});

test('every listed project passes the rules for being listed', opts, () => {
  for (const r of rows) {
    assert.ok(keep({ n: r[0], d: r[1], t: r[5].split(' ').filter(Boolean), lic: r[4], c: '2025-01-01' }), r[0]);
  }
});

test('well-known projects are present', opts, () => {
  const names = new Set(rows.map((r) => r[0].toLowerCase()));
  assert.ok(rows.some((r) => r[0].startsWith('anthropics/')), 'nothing from Anthropic itself');
  assert.ok(names.has('anthropics/claude-cookbooks'));
  assert.ok(names.has('hesreallyhim/awesome-claude-code'));
});

test('a real search over the whole catalogue is fast and sensible', opts, () => {
  const apps = rows.map(core.toApp);
  const started = Date.now();
  const found = core.sortApps(core.filterApps(apps, { tokens: core.tokens('obsidian'), hideArchived: true }), 'best', true);
  const took = Date.now() - started;
  assert.ok(found.length >= 20, 'only ' + found.length + ' results for obsidian');
  assert.ok(found.slice(0, 10).every((a) => (a.repoL + a.descL + a.topicsL + a.ownerL).includes('obsidian')));
  assert.ok(took < 1500, 'search took ' + took + ' ms');
  assert.equal(core.filterApps(apps, { tokens: ['zzzqqqxxnotaword'] }).length, 0);
});

test('every card for the whole catalogue is written safely', opts, () => {
  const types = meta.types;
  for (const r of rows) {
    const html = core.cardHtml(core.toApp(r, types, meta.purposes), [], types, meta.purposes);
    assert.ok(html.startsWith('<li><a class="row" href="https://github.com/'), r[0]);
    assert.ok(!/<(script|img|iframe|svg|style|link|object|embed|form|input)\b/i.test(html), 'live tag in card: ' + r[0]);
  }
});

test('the copy for opening the page from disk matches the data file', { skip: built && has('apps.js') ? false : 'site/apps.js is not built' }, () => {
  const sandbox = {};
  new Function('window', read('apps.js'))(sandbox);
  assert.equal(sandbox.__APPS.length, rows.length);
  assert.deepEqual(sandbox.__APPS[0], rows[0]);
  assert.deepEqual(sandbox.__APPS[rows.length - 1], rows[rows.length - 1]);
  assert.deepEqual(sandbox.__META, meta);
});

test('the sorting rules give the same type the data file records', opts, () => {
  // Spot check 300 lines spread across the file. Descriptions are clipped in the
  // data file, so this allows a small number of differences.
  let differ = 0, checked = 0;
  const step = Math.max(1, Math.floor(rows.length / 300));
  for (let i = 0; i < rows.length; i += step) {
    const r = rows[i];
    checked++;
    if (classify({ n: r[0], d: r[1], t: r[5].split(' ').filter(Boolean) }) !== r[7]) differ++;
  }
  assert.ok(differ <= checked * 0.05, differ + ' of ' + checked + ' differ');
});

test('the used-for counts on the page match the data', opts, () => {
  assert.deepEqual(meta.purposes.map((p) => p.id), PURPOSES.map((p) => p.id));
  const counts = PURPOSES.map(() => 0);
  for (const r of rows) for (const u of r[9]) counts[u]++;
  assert.deepEqual(meta.purposes.map((p) => p.count), counts);
  for (const p of meta.purposes) assert.ok(p.count > 0, p.label + ' has no projects');
});

test('searches people actually type bring back sensible projects', opts, () => {
  const apps = rows.map((r) => core.toApp(r, meta.types, meta.purposes));
  for (const q of ['marketing', 'selling', 'apps for legal writing', 'how do I find a pdf tool', 'spreadsheets', 'email', 'voice']) {
    const found = core.findApps(apps, { tokens: core.tokens(q), hideArchived: true });
    assert.ok(found.list.length >= 10, q + ': only ' + found.list.length + ' results');
  }
  const top = core.sortApps(core.findApps(apps, { tokens: core.tokens('marketing'), hideArchived: true }).list, 'best', true).slice(0, 10);
  assert.ok(top.every((a) => (a.repoL + a.descL + a.topicsL + a.tagsL).includes('marketing')));
});
