// What a search returns, and in what order.
import test from 'node:test';
import assert from 'node:assert/strict';
import core from '../site/finder-core.js';
import { ROWS, TYPES, PURPOSES } from './fixture.mjs';

const apps = () => ROWS.map(core.toApp);
const names = (list) => list.map((a) => a.full);
const find = (q, opts = {}) => core.sortApps(core.filterApps(apps(), { tokens: core.tokens(q), ...opts }), opts.sort || 'best', core.tokens(q).length > 0);

test('a search line is split into lower-case words, at most eight', () => {
  assert.deepEqual(core.tokens('  PDF   Reader '), ['pdf', 'reader']);
  assert.deepEqual(core.tokens(''), []);
  assert.deepEqual(core.tokens(null), []);
  assert.equal(core.tokens('a b c d e f g h i j').length, 8);
});

test('one line of the data file becomes one searchable project', () => {
  const a = core.toApp(ROWS[0]);
  assert.equal(a.owner, 'acme');
  assert.equal(a.repo, 'pdf');
  assert.equal(a.stars, 900);
  assert.equal(a.lic, 'MIT');
  assert.equal(a.type, 0);
  assert.equal(a.arch, 0);
});

test('an empty search returns every project', () => {
  assert.equal(find('').length, ROWS.length);
});

test('a search finds words in the name, the description and the topics', () => {
  const found = names(find('pdf'));
  assert.ok(found.includes('acme/pdf'), 'name');
  assert.ok(found.includes('bob/reader'), 'description');
  assert.ok(found.includes('mallory/<script>alert(1)</script>'), 'topic');
  assert.ok(!found.includes('erin/chat-ui'));
});

test('a search ignores upper and lower case', () => {
  assert.deepEqual(names(find('PDF')), names(find('pdf')));
});

test('every word must match', () => {
  assert.deepEqual(names(find('pdf documents')), ['acme/pdf-tools-mcp']);
  assert.deepEqual(names(find('pdf zebra')), []);
});

test('an exact name match comes first, even with fewer stars', () => {
  assert.equal(find('pdf')[0].full, 'acme/pdf');
});

test('a match in the name outranks a match only in the description', () => {
  const found = names(find('pdf'));
  assert.ok(found.indexOf('acme/pdf-tools-mcp') < found.indexOf('bob/reader'));
});

test('a search by owner name works', () => {
  assert.deepEqual(names(find('carol')), ['carol/legal-skills']);
});

test('retired projects are hidden only when asked', () => {
  assert.ok(names(find('chat')).includes('dave/old-chat'));
  assert.ok(!names(find('chat', { hideArchived: true })).includes('dave/old-chat'));
});

test('the language filter keeps only that language', () => {
  const found = find('', { lang: 'Python' });
  assert.equal(found.length, 2);
  assert.ok(found.every((a) => a.lang === 'Python'));
});

test('the licence filter keeps only that licence', () => {
  assert.deepEqual(names(find('', { lic: 'Apache-2.0' })), ['bob/reader']);
});

test('the updated filter drops projects older than the cut-off', () => {
  assert.equal(core.cutoffDate('2026-12-13', 3), '2026-09-13');
  assert.equal(core.cutoffDate('2026-12-13', 12), '2025-12-13');
  const found = names(find('', { since: core.cutoffDate('2026-12-13', 3) }));
  assert.ok(found.includes('acme/pdf'));
  assert.ok(!found.includes('bob/reader'));
  assert.ok(!found.includes('dave/old-chat'));
});

test('filters and words combine', () => {
  assert.deepEqual(names(find('pdf', { lang: 'Python', lic: 'MIT' })), ['acme/pdf']);
});

test('most stars puts the biggest first', () => {
  const stars = find('', { sort: 'stars' }).map((a) => a.stars);
  assert.deepEqual(stars, [...stars].sort((a, b) => b - a));
});

test('best match without a search means most stars', () => {
  assert.deepEqual(names(find('', { sort: 'best' })), names(find('', { sort: 'stars' })));
});

test('recently updated puts the newest first', () => {
  const dates = find('', { sort: 'updated' }).map((a) => a.pushed);
  assert.deepEqual(dates, [...dates].sort().reverse());
});

test('name order is A to Z by project name', () => {
  const repos = find('', { sort: 'name' }).map((a) => a.repoL);
  assert.deepEqual(repos, [...repos].sort());
});

test('sorting does not change the list it was given', () => {
  const list = core.filterApps(apps(), { tokens: [] });
  const before = names(list);
  core.sortApps(list, 'name', false);
  assert.deepEqual(names(list), before);
});

test('counting by type adds up to the whole list', () => {
  const list = core.filterApps(apps(), { tokens: [] });
  const counts = core.countTypes(list, 3);
  assert.deepEqual(counts, [3, 2, 2]);
  assert.equal(counts.reduce((a, b) => a + b, 0), list.length);
});

test('odd searches do not crash', () => {
  for (const q of ['<script>', '.*+?^${}()|[]\\', '"', '   ', 'é', '日本語', 'a'.repeat(5000)]) {
    assert.doesNotThrow(() => find(q), q.slice(0, 20));
  }
});

// ---- Searches typed the way people talk ----
const tagged = () => ROWS.map((r) => core.toApp(r, TYPES, PURPOSES));
const ask = (q, opts = {}) => core.findApps(tagged(), { tokens: core.tokens(q), ...opts });

test('filler words are ignored, so a plain-English question still works', () => {
  assert.deepEqual(core.tokens('how do I find a pdf tool'), ['pdf']);
  assert.deepEqual(core.tokens('apps for legal writing'), ['legal', 'writing']);
  assert.deepEqual(core.tokens('the best free Claude apps for PDF!'), ['pdf']);
  assert.deepEqual(names(ask('how do I find a pdf tool').list).sort(), names(ask('pdf').list).sort());
});

test('a search made only of filler words is used as typed', () => {
  assert.deepEqual(core.tokens('claude apps'), ['claude', 'apps']);
  assert.deepEqual(core.tokens('the'), ['the']);
});

test('punctuation around a word is ignored', () => {
  assert.deepEqual(core.tokens('"pdf", (reader)?'), ['pdf', 'reader']);
  assert.deepEqual(core.tokens('c++ c# node.js'), ['c++', 'c#', 'node.js']);
});

test('a plural finds the singular', () => {
  assert.deepEqual(core.forms('servers'), ['servers', 'server']);
  assert.deepEqual(core.forms('stories'), ['stories', 'story']);
  assert.deepEqual(core.forms('boxes'), ['boxes', 'box']);
  assert.deepEqual(core.forms('class'), ['class']);
  assert.deepEqual(core.forms('pdf'), ['pdf']);
  assert.ok(names(ask('servers').list).includes('bob/reader'), '"servers" finds "An MCP server"');
});

test('when no project has every word, the ones with some of the words are shown', () => {
  const strict = ask('pdf documents');
  assert.equal(strict.loose, false);
  const loose = ask('pdf zebra');
  assert.equal(loose.loose, true);
  assert.ok(loose.list.length >= 3);
  assert.ok(loose.list.every((a) => (a.repoL + a.descL + a.topicsL).includes('pdf')));
});

test('a project matching more of the words ranks above one matching fewer', () => {
  const r = core.findApps(tagged(), { tokens: ['chat', 'ui', 'zebra'] });
  assert.equal(r.loose, true);
  assert.equal(core.sortApps(r.list, 'best', true)[0].full, 'erin/chat-ui');
});

test('a single word that matches nothing gives nothing, and says so honestly', () => {
  const r = ask('zebra');
  assert.equal(r.list.length, 0);
  assert.equal(r.loose, false);
});

test('a search finds projects by their plain kind and by what they are used for', () => {
  assert.deepEqual(names(ask('lawyer').list), ['carol/legal-skills'], 'a use word that is nowhere in the project text');
  assert.ok(names(ask('connector').list).includes('acme/pdf'), 'the plain name of the kind');
  assert.deepEqual(names(find('lawyer')), [], 'without the tags the word is not there');
});

test('the used-for filter keeps only projects with that use', () => {
  assert.deepEqual(names(ask('', { use: 0 }).list), ['carol/legal-skills']);
  assert.deepEqual(names(ask('', { use: '1' }).list), ['bob/reader']);
  assert.equal(ask('', { use: '' }).list.length, ROWS.length);
  assert.equal(ask('', { use: 5 }).list.length, 0);
});
