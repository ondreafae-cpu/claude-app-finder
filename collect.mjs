// Collects open-source Claude projects from GitHub's public search.
// Run:  node collect.mjs
// Output: raw/items.jsonl (one project per line). Safe to stop and re-run: it resumes.
//
// GitHub returns at most 1,000 results per search, so the search is cut into
// small star-count bands (and, where one star count has too many projects,
// into creation-date bands) and each band is paged through in full.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RAW = path.join(HERE, 'raw');
const ITEMS = path.join(RAW, 'items.jsonl');
const DONE = path.join(RAW, 'done.json');
// What to look for, and the lowest star count to include for each search.
export const SEARCHES = [
  { q: 'claude in:name,description,topics', floor: 10, model: true },
  { q: 'anthropic in:name,description,topics', floor: 20, model: false },
];

const TODAY = new Date().toISOString().slice(0, 10);

let token = '', done = {}, out = null;
let requests = 0, saved = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function search(q, page) {
  const url = 'https://api.github.com/search/repositories?q=' + encodeURIComponent(q) +
    '&sort=stars&order=desc&per_page=100&page=' + page;
  for (let attempt = 1; attempt <= 8; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        headers: {
          'User-Agent': 'claude-app-finder',
          'Accept': 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
      });
    } catch (e) {
      console.log('  network error, retrying: ' + e.message);
      await sleep(5000 * attempt);
      continue;
    }
    requests++;
    const remaining = Number(res.headers.get('x-ratelimit-remaining'));
    const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
    if (res.status === 200) {
      const body = await res.json();
      if (remaining === 0 && reset) await sleep(Math.max(0, reset - Date.now()) + 1500);
      return body;
    }
    if (res.status === 403 || res.status === 429) {
      const retry = Number(res.headers.get('retry-after'));
      const wait = retry ? retry * 1000 : (remaining === 0 && reset ? Math.max(0, reset - Date.now()) + 1500 : 60000);
      console.log('  rate limited, waiting ' + Math.round(wait / 1000) + 's');
      await sleep(wait);
      continue;
    }
    if (res.status === 422) { console.log('  GitHub refused this page (422), skipping'); return { total_count: 0, items: [] }; }
    console.log('  HTTP ' + res.status + ', retrying');
    await sleep(5000 * attempt);
  }
  throw new Error('GitHub kept failing for: ' + q);
}

function save(items) {
  for (const r of items) {
    out.write(JSON.stringify({
      id: r.id,
      n: r.full_name,
      d: r.description || '',
      s: r.stargazers_count,
      l: r.language || '',
      lic: r.license ? (r.license.spdx_id || r.license.key || '') : '',
      t: r.topics || [],
      p: (r.pushed_at || '').slice(0, 10),
      c: (r.created_at || '').slice(0, 10),
      a: r.archived ? 1 : 0,
      h: r.homepage || '',
    }) + '\n');
    saved++;
  }
}

export const starQ = (lo, hi) => (hi === null ? 'stars:>=' + lo : lo === hi ? 'stars:' + lo : 'stars:' + lo + '..' + hi);

function midDate(a, b) {
  const t = (Date.parse(a) + Date.parse(b)) / 2;
  return new Date(t).toISOString().slice(0, 10);
}
function nextDay(d) { return new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10); }

// Walk one band. If it holds more than 1,000 projects, cut it and walk the pieces.
async function walk(base, lo, hi, from, to) {
  const key = [base, lo, hi, from, to].join('|');
  if (done[key]) return;
  const q = base + ' ' + starQ(lo, hi) + (from ? ' created:' + from + '..' + to : '');
  const first = await search(q, 1);
  const total = first.total_count || 0;
  console.log(`[${requests} requests, ${saved} saved] ${starQ(lo, hi)}${from ? ' created ' + from + '..' + to : ''} -> ${total}`);
  if (total > 1000) {
    if (hi === null) {
      const top = first.items.length ? first.items[0].stargazers_count : lo * 2;
      const mid = Math.max(lo, Math.floor(Math.sqrt(lo * Math.max(top, lo + 1))));
      await walk(base, mid + 1, null, from, to);
      await walk(base, lo, mid, from, to);
    } else if (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      await walk(base, mid + 1, hi, from, to);
      await walk(base, lo, mid, from, to);
    } else if (!from) {
      // One star count with too many projects: cut by creation date.
      const cuts = ['2008-01-01', '2025-01-01', '2025-07-01', '2026-01-01', '2026-05-01', '2026-09-01'];
      for (let i = cuts.length - 1; i >= 0; i--) {
        const a = cuts[i];
        const b = i === cuts.length - 1 ? TODAY : new Date(Date.parse(cuts[i + 1]) - 86400000).toISOString().slice(0, 10);
        if (a <= b) await walk(base, lo, hi, a, b);
      }
    } else if (from < to) {
      const mid = midDate(from, to);
      await walk(base, lo, hi, nextDay(mid) <= to ? nextDay(mid) : to, to);
      await walk(base, lo, hi, from, mid);
    } else {
      // A single day and star count with over 1,000 projects: take what GitHub gives.
      save(first.items);
      for (let p = 2; p <= 10; p++) save((await search(q, p)).items || []);
    }
  } else {
    save(first.items || []);
    const pages = Math.ceil(total / 100);
    for (let p = 2; p <= pages; p++) save((await search(q, p)).items || []);
  }
  done[key] = 1;
  fs.writeFileSync(DONE, JSON.stringify(done));
}

// Star bands sized so each should hold well under 1,000 projects.
export function bands(floor, model) {
  if (!model) return [[1000, null], [200, 999], [80, 199], [40, 79], [floor, 39]];
  const atLeast = (s) => 29310 * Math.pow(s / 10, -0.657); // fitted to GitHub's own counts
  const list = [];
  let lo = floor;
  while (lo < 2500) {
    let hi = lo;
    while (atLeast(lo) - atLeast(hi + 1) < 550 && hi < 2499) hi++;
    list.push([lo, hi]);
    lo = hi + 1;
  }
  list.push([2500, null]);
  return list.reverse(); // most-starred first
}

async function main() {
  fs.mkdirSync(RAW, { recursive: true });
  // A signed-in GitHub CLI (or a GITHUB_TOKEN) triples the allowed search speed.
  // Without either the script still works, only slower.
  token = process.env.GITHUB_TOKEN || '';
  if (!token) {
    try { token = execFileSync('gh', ['auth', 'token'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { token = ''; }
  }
  done = fs.existsSync(DONE) ? JSON.parse(fs.readFileSync(DONE, 'utf8')) : {};
  out = fs.createWriteStream(ITEMS, { flags: 'a' });

  console.log(token ? 'Signed in to GitHub: faster search.' : 'Not signed in to GitHub: slower search (10 a minute).');
  for (const s of SEARCHES) {
    console.log('\nSearching: ' + s.q + ' (' + s.floor + '+ stars)');
    for (const [lo, hi] of bands(s.floor, s.model)) await walk(s.q, lo, hi, '', '');
  }
  await new Promise((r) => out.end(r));
  console.log(`\nFinished. ${requests} requests, ${saved} lines saved to raw/items.jsonl`);
}

// Run only when started directly (node collect.mjs), not when the tests load this file.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
