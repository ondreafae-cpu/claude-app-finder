// The page itself (site/index.html). The first tests read the file. The rest
// run the page's own script against a stand-in for the browser and use it the
// way a visitor would: type a search, pick a type, ask for more.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import core from '../site/finder-core.js';
import { ROWS, TYPES, META } from './fixture.mjs';

const html = fs.readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

test('the page has a title, a description and a phone-friendly layout', () => {
  assert.match(html, /^<!DOCTYPE html>/);
  assert.match(html, /<title>Claude app finder<\/title>/);
  assert.match(html, /<meta name="claude:search" content="[^"]{80,600}">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /<html lang="en">/);
});

test('the page loads the search file before its own script', () => {
  const core = html.indexOf('<script src="finder-core.js"></script>');
  const own = html.search(/<script>\s*\(function/);   // \s* so Windows line endings do not matter
  assert.ok(core !== -1, 'the search file is loaded');
  assert.ok(own !== -1, 'the page has its own script');
  assert.ok(core < own);
  assert.equal(inline.length, 1, 'one inline script');
});

test('the page loads nothing from an unexpected site', () => {
  const allowed = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'https://github.com/', 'https://ondrea.goatcounter.com/count', 'https://gc.zgo.at/count.js'];
  const urls = [...html.matchAll(/https?:\/\/[^\s"'<>)]+/g)].map((m) => m[0]);
  assert.ok(urls.length > 0);
  for (const u of urls) assert.ok(allowed.some((a) => u.startsWith(a)), 'unexpected address: ' + u);
  assert.ok(!/http:\/\//.test(html), 'no insecure addresses');
});

test('the page says it is independent, free, and warns before installing', () => {
  assert.match(html, /Anthropic did not make, review or endorse it/);
  assert.match(html, /free to use and share/);
  assert.match(html, /Read a project's page before you run it/);
});

test('the page carries its byline', () => {
  // The name is always written lower case.
  assert.match(html, /<p class="byline">From enialle<\/p>/);
  assert.match(html, /Made by enialle\./);
  assert.ok(!html.includes('Enialle'), 'the name is never capitalised');
  const rule = html.match(/\.mast \.byline \{[^}]*\}/)[0];
  assert.ok(!/text-transform/.test(rule), 'the page styling must not turn the name into capitals');
});

test('every control has a label and its own id', () => {
  const ids = [...html.matchAll(/<(?:input|select)[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
  const controls = [...html.matchAll(/<(?:input|select)\b/g)].length;
  assert.equal(ids.length, controls, 'every input and select has an id');
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.ok(html.includes('for="' + id + '"'), 'no label for ' + id);
});

test('the page works in light and dark', () => {
  assert.match(html, /@media \(prefers-color-scheme: dark\)/);
  assert.match(html, /:root\[data-theme="dark"\]/);
  assert.match(html, /:root:not\(\[data-theme="light"\]\)/);
});

test('the page uses nothing the host blocks', () => {
  const script = inline[0];
  for (const banned of ['alert(', 'confirm(', 'prompt(', 'window.open', 'document.write', 'eval(', 'localStorage', 'document.cookie']) {
    assert.ok(!script.includes(banned), 'uses ' + banned);
  }
});

// ---- A stand-in browser: just enough for the page's script to run. ----
function open(rows = ROWS, { hash = '', host = 'localhost', failFetch = false, onScript = null } = {}) {
  const els = {};
  const make = (name) => ({
    name, innerHTML: '', textContent: '', value: '', hidden: false, checked: true, dataset: {}, tagName: 'DIV', offsetHeight: 100,
    style: { setProperty() {} }, listeners: {},
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    insertAdjacentHTML(_where, more) { this.innerHTML += more; },
    focus() {}, getBoundingClientRect() { return { top: 0 }; }, appendChild() {},
    fire(type, event = {}) { for (const fn of this.listeners[type] || []) fn.call(this, { preventDefault() {}, target: this, ...event }); },
  });
  const el = (name) => (els[name] ||= make(name));
  const body = make('body');
  const win = {
    FinderCore: core, scrollY: 0, scrollTo() {}, listeners: {},
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    location: { hash, hostname: host },
    document: {
      getElementById: el, querySelector: el, documentElement: make('html'), head: make('head'), activeElement: body,
      addEventListener() {}, createElement: () => make('script'),
    },
    fetch: async (url) => {
      if (failFetch) throw new Error('offline');
      const meta = { ...META, total: rows.length, types: TYPES.map((t, i) => ({ ...t, count: rows.filter((r) => r[7] === i).length })) };
      return { ok: true, json: async () => (url === 'meta.json' ? meta : rows) };
    },
    setTimeout, clearTimeout, Promise, console,
  };
  win.window = win;
  // When the page adds a <script> (its fallback for a refused fetch), let the test decide what happens.
  win.document.head.appendChild = (script) => { if (onScript) setTimeout(() => onScript(script, win), 0); };
  vm.runInNewContext(inline[0], win);
  const page = {
    el, win,
    ready: () => new Promise((r) => setTimeout(r, 20)),
    search(q) { el('q').value = q; el('search-form').fire('submit'); },
    click(holder, dataset) { el(holder).fire('click', { target: { closest: () => ({ dataset }), tagName: 'BUTTON', textContent: dataset.text || '' } }); },
    cards: () => (el('results').innerHTML.match(/<li>/g) || []).length,
    results: () => el('results').innerHTML,
    summary: () => el('summary').innerHTML.replace(/<[^>]+>/g, ''),
  };
  return page;
}

test('on opening, the page shows the count and every type with its first projects', async () => {
  const p = open();
  await p.ready();
  assert.match(p.el('lede').innerHTML, new RegExp('<strong>' + ROWS.length + '</strong>'));
  assert.match(p.el('note-source').textContent, /at least 10 stars/);
  const out = p.results();
  for (const t of TYPES) assert.ok(out.includes('<h2>' + core.esc(t.label) + '</h2>'), t.label);
  // The retired project is hidden to start with.
  assert.ok(!out.includes('dave/old-chat') && !out.includes('>old-chat<'));
  assert.equal(p.cards(), ROWS.length - 1);
  assert.match(p.summary(), /6 projects in 3 kinds/);
  assert.match(p.el('types').innerHTML, /All kinds/);
});

test('the top of the page says which projects are listed', async () => {
  const p = open();
  await p.ready();
  assert.match(p.el('lede').innerHTML, /Only projects with at least 10 stars on GitHub are listed\./);
  assert.match(p.el('lede').innerHTML, /Collected on Dec 13, 2026/);
  assert.match(p.el('note-source').textContent, /projects nobody has rated yet are left out/);
});

test('the page promises a weekly refresh only on the copy that gets one', async () => {
  const pages = open(ROWS, { host: 'someone.github.io' });
  await pages.ready();
  assert.match(pages.el('lede').innerHTML, /Collected on Dec 13, 2026 and refreshed every week\./);
  for (const host of ['localhost', 'claude.ai', '', 'github.io.example.com']) {
    const other = open(ROWS, { host });
    await other.ready();
    assert.ok(!/refreshed every week/.test(other.el('lede').innerHTML), 'snapshot at "' + host + '" must not claim weekly updates');
    assert.match(other.el('lede').innerHTML, /Collected on Dec 13, 2026\./);
  }
});

test('typing a search narrows the list and highlights the word', async () => {
  const p = open();
  await p.ready();
  p.search('pdf');
  assert.match(p.summary(), /4 projects for “pdf” in all kinds/);
  assert.equal(p.cards(), 4);
  assert.ok(p.results().includes('<mark>pdf</mark>'));
  assert.ok(p.results().indexOf('acme/pdf"') < p.results().indexOf('bob/reader"'), 'exact name first');
  assert.equal(p.el('clear-q').hidden, false);
});

test('the type list shows how many results each type has for the search', async () => {
  const p = open();
  await p.ready();
  p.search('pdf');
  const nav = p.el('types').innerHTML.replace(/<[^>]+>/g, ' ');
  assert.match(nav, /MCP servers\s+Add-ons\.\s+3/, 'name, plain explanation, count');
  assert.match(nav, /Chat apps &amp; web interfaces\s+Chat\.\s+0/);
});

test('picking a type shows only that type and sets the page address', async () => {
  const p = open();
  await p.ready();
  p.click('types', { type: '1' });
  assert.equal(p.win.location.hash, 'skills-plugins');
  assert.match(p.summary(), /2 projects in Skills, plugins &amp; commands/);
  assert.equal(p.cards(), 2);
  p.click('types', { type: '-1' });
  assert.equal(p.cards(), ROWS.length - 1);
});

test('opening the page at a type address goes straight to that type', async () => {
  const p = open(ROWS, { hash: '#chat-apps' });
  await p.ready();
  assert.match(p.summary(), /1 project in Chat apps/);
  assert.equal(p.cards(), 1);
});

test('an unknown address shows everything instead of breaking', async () => {
  const p = open(ROWS, { hash: '#no-such-type' });
  await p.ready();
  assert.equal(p.cards(), ROWS.length - 1);
});

test('unticking the box shows retired projects', async () => {
  const p = open();
  await p.ready();
  p.el('hide-archived').checked = false;
  p.el('hide-archived').fire('change');
  assert.equal(p.cards(), ROWS.length);
  assert.ok(p.results().includes('retired'));
});

test('the language filter and the sort order are applied', async () => {
  const p = open();
  await p.ready();
  p.el('lang').value = 'Python';
  p.el('lang').fire('change');
  assert.match(p.summary(), /2 projects in 3 kinds/);
  p.search('pdf');
  p.el('sort').value = 'stars';
  p.el('sort').fire('change');
  assert.ok(p.results().indexOf('bob/reader"') < p.results().indexOf('acme/pdf"'), 'most stars first');
});

test('a search with no results says so and offers a way back', async () => {
  const p = open();
  await p.ready();
  p.search('zzzz <b>nothing</b>');
  assert.match(p.results(), /Nothing matches/);
  assert.ok(!p.results().includes('<b>nothing</b>'), 'the typed words are shown safely');
  assert.match(p.summary(), /0 projects/);
  p.click('results', { reset: '1' });
  assert.equal(p.el('q').value, '');
  assert.equal(p.cards(), ROWS.length - 1);
});

test('a long list is shown 60 at a time', async () => {
  const many = [];
  for (let i = 0; i < 150; i++) many.push(['acme/tool-' + i, 'Tool number ' + i, 1000 - i, 'Python', 'MIT', 'tool', '2026-12-01', 0, 0]);
  const p = open(many);
  await p.ready();
  p.search('tool');
  assert.equal(p.cards(), 60);
  assert.match(p.results(), /Show 60 more/);
  assert.match(p.results(), /Showing 60 of 150/);
  p.click('results', { more: '1' });
  assert.equal(p.cards(), 120);
  assert.match(p.results(), /Show 30 more/);
  p.click('results', { more: '1' });
  assert.equal(p.cards(), 150);
  assert.match(p.results(), /All 150 shown/);
});

test('a type with more than five projects offers the full list', async () => {
  const many = [];
  for (let i = 0; i < 9; i++) many.push(['acme/tool-' + i, 'Tool', 100 - i, 'Go', 'MIT', '', '2026-12-01', 0, 0]);
  const p = open(many);
  await p.ready();
  assert.equal(p.cards(), 5);
  assert.match(p.results(), /See all 9 in MCP servers/);
  p.click('results', { type: '0' });
  assert.equal(p.cards(), 9);
});

test('hostile project text never becomes a live tag on the page', async () => {
  const p = open();
  await p.ready();
  p.search('mallory');
  assert.equal(p.cards(), 1);
  assert.ok(!/<script|<img/i.test(p.results()));
});

test('opened straight from disk, the page reads the catalogue from apps.js instead', async () => {
  const asked = [];
  const p = open(ROWS, {
    failFetch: true,
    onScript(script, win) {
      asked.push(script.src);
      win.__META = { ...META, types: TYPES.map((t) => ({ ...t, count: 0 })) };
      win.__APPS = ROWS;
      script.onload();
    },
  });
  await p.ready();
  assert.deepEqual(asked, ['apps.js']);
  assert.equal(p.cards(), ROWS.length - 1);
});

test('if the catalogue cannot be read at all, the page says so plainly', async () => {
  const p = open(ROWS, { failFetch: true, onScript: (script) => script.onerror() });
  await p.ready();
  assert.match(p.results(), /The catalogue did not load/);
  assert.match(p.results(), /Reload the page/);
});

test('a plain-English question gets results, not a blank page', async () => {
  const p = open();
  await p.ready();
  p.search('how do I find a pdf tool');
  assert.equal(p.cards(), 4);
  assert.match(p.summary(), /4 projects for “how do I find a pdf tool”/);
});

test('when no project has every word, the page shows near matches and says so', async () => {
  const p = open();
  await p.ready();
  p.search('pdf zebra');
  assert.ok(p.cards() >= 3);
  assert.match(p.summary(), /No project has all of those words, so these have some of them/);
});

test('the used-for filter is filled in and narrows the list', async () => {
  const p = open();
  await p.ready();
  assert.match(p.el('use').innerHTML, /<option value="0">Legal \(1\)<\/option>/);
  p.el('use').value = '0';
  p.el('use').fire('change');
  assert.equal(p.cards(), 1);
  assert.match(p.results(), /Skill or plugin · used for legal work/);
  p.click('results', { type: '0' });   // a type with nothing for this use
  assert.match(p.results(), /Nothing matches/);
  p.click('results', { reset: '1' });
  assert.equal(p.el('use').value, '');
  assert.equal(p.cards(), ROWS.length - 1);
});

test('the page explains its words and shows no three-letter codes', async () => {
  assert.match(html, /What the words mean/);
  assert.match(html, /The sentence under the name is the author's own\./);
  const p = open();
  await p.ready();
  assert.ok(!/class="code"/.test(p.results() + p.el('types').innerHTML));
});
