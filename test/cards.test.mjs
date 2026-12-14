// How a project is written onto the page. Text from GitHub must never run as code.
import test from 'node:test';
import assert from 'node:assert/strict';
import core from '../site/finder-core.js';
import { ROWS, TYPES } from './fixture.mjs';

test('special characters are made safe', () => {
  assert.equal(core.esc('<b a="1">&\'</b>'), '&lt;b a=&quot;1&quot;&gt;&amp;&#39;&lt;/b&gt;');
  assert.equal(core.esc(42), '42');
});

test('star counts are shortened the same way every time', () => {
  assert.equal(core.shortNumber(0), '0');
  assert.equal(core.shortNumber(950), '950');
  assert.equal(core.shortNumber(1000), '1k');
  assert.equal(core.shortNumber(1234), '1.2k');
  assert.equal(core.shortNumber(12000), '12k');
  assert.equal(core.shortNumber(99949), '99.9k');
  assert.equal(core.shortNumber(161030), '161k');
});

test('dates read as a month and a year', () => {
  assert.equal(core.monthYear('2026-12-01'), 'Dec 2026');
  assert.equal(core.monthYear('2024-01-31'), 'Jan 2024');
  assert.equal(core.monthYear(''), '');
  assert.equal(core.longDate('2026-12-03'), 'Dec 3, 2026');
});

test('searched words are highlighted', () => {
  assert.equal(core.highlight('Read PDF files', ['pdf']), 'Read <mark>PDF</mark> files');
  assert.equal(core.highlight('pdf and pdf', ['pdf']), '<mark>pdf</mark> and <mark>pdf</mark>');
  assert.equal(core.highlight('nothing here', ['pdf']), 'nothing here');
  assert.equal(core.highlight('plain', []), 'plain');
});

test('overlapping highlights do not repeat or lose text', () => {
  const html = core.highlight('obsidian', ['obsid', 'sidian']);
  assert.equal(html.replace(/<\/?mark>/g, ''), 'obsidian');
});

test('highlighting keeps dangerous text safe', () => {
  const html = core.highlight('<img src=x onerror=alert(1)>', ['img', 'alert']);
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;<mark>img</mark>'));
  assert.equal(core.highlight('<b>', ['<']), '<mark>&lt;</mark>b&gt;');
});

test('a card links to the project on GitHub and opens safely', () => {
  const html = core.cardHtml(core.toApp(ROWS[0]), [], TYPES);
  assert.ok(html.includes('href="https://github.com/acme/pdf"'));
  assert.ok(html.includes('rel="noopener"'));
  assert.ok(html.includes('target="_blank"'));
  assert.ok(html.includes('>MCP<'));
  assert.ok(html.includes('MIT licence'));
  assert.ok(html.includes('updated Dec 2026'));
  assert.ok(html.includes('aria-label="900 stars"'));
  assert.ok(!html.includes('retired'));
});

test('a retired project is marked', () => {
  assert.ok(core.cardHtml(core.toApp(ROWS[4]), [], TYPES).includes('retired'));
});

test('a card with hostile text contains no live tags', () => {
  for (const words of [[], ['script'], ['img', 'alert', 'quoted']]) {
    const html = core.cardHtml(core.toApp(ROWS[6]), words, TYPES);
    assert.ok(!/<script/i.test(html), 'no script tag');
    assert.ok(!/<img/i.test(html), 'no img tag');
    // The only tags allowed in a card are the ones the page itself writes.
    const tags = [...html.matchAll(/<\/?([a-z]+)/gi)].map((m) => m[1].toLowerCase());
    for (const tag of tags) assert.ok(['li', 'a', 'span', 'div', 'strong', 'p', 'small', 'mark'].includes(tag), 'unexpected tag ' + tag);
    // Hostile quotes must not be able to close an attribute.
    assert.ok(!html.includes('"quoted"'));
  }
});
