// Turns raw/items.jsonl into the files the page reads:
//   site/apps.json  one project per line
//   site/meta.json  the list of types, counts and the collection date
//   site/apps.js    the same data for opening site/index.html straight from disk
// Run:  node build.mjs          (add --report to print samples of each type)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SITE = path.join(HERE, 'site');
fs.mkdirSync(SITE, { recursive: true });

export const TYPES = [
  { id: 'mcp-servers', code: 'MCP', label: 'MCP servers', blurb: 'Add-ons that connect Claude to other tools, files and services.' },
  { id: 'skills-plugins', code: 'SKL', label: 'Skills, plugins & commands', blurb: 'Ready-made skills, plugins, hooks and commands that teach Claude Code new jobs.' },
  { id: 'claude-code-helpers', code: 'CCH', label: 'Claude Code helpers', blurb: 'Tools that run alongside Claude Code: usage meters, session managers, launchers and setups.' },
  { id: 'agents', code: 'AGT', label: 'Agents & automation', blurb: 'Programs that let Claude work through multi-step jobs on its own.' },
  { id: 'chat-apps', code: 'CHT', label: 'Chat apps & web interfaces', blurb: 'Chat windows you run yourself, in a browser or on your own server.' },
  { id: 'desktop-mobile', code: 'APP', label: 'Desktop & mobile apps', blurb: 'Installable apps for Mac, Windows, Linux, iPhone and Android.' },
  { id: 'browser-extensions', code: 'EXT', label: 'Browser extensions', blurb: 'Add-ons for Chrome, Firefox and other browsers.' },
  { id: 'editor-plugins', code: 'EDT', label: 'Plugins for editors & other apps', blurb: 'Claude inside VS Code, Neovim, JetBrains, Obsidian, Raycast and similar.' },
  { id: 'bots', code: 'BOT', label: 'Bots for Slack, Discord & Telegram', blurb: 'Claude as a bot in chat and messaging services.' },
  { id: 'developer-kits', code: 'DEV', label: 'Developer kits, API clients & proxies', blurb: 'Building blocks for programmers: code libraries, API clients, gateways.' },
  { id: 'guides', code: 'GDE', label: 'Guides, prompts & starter kits', blurb: 'Reading lists, prompt collections, tutorials, courses and templates.' },
  { id: 'everything-else', code: 'ETC', label: 'Everything else', blurb: 'Projects that mention Claude and fit none of the types above.' },
];
const T = Object.fromEntries(TYPES.map((t, i) => [t.code, i]));

// Each type has strong words (full weight) and weak words (half weight).
// A match in the project name counts 3, in its topics 2, in its description 1.
const RULES = [
  ['MCP', /\bmcps?\b|\bmodel context protocol\b/, null],
  ['EXT', /\b(chrome|browser|firefox|safari|edge) (extension|add ?on|plugin)s?\b|\buserscripts?\b|\bweb ?extension\b|\bextension for (chrome|firefox|the browser)\b/, null],
  ['EDT', /\bvs ?code\b|\bneovim\b|\bnvim\b|\bvim\b|\bemacs\b|\bjetbrains\b|\bintellij\b|\bobsidian\b|\braycast\b|\bsublime\b|\bjupyter\b|\bxcode\b|\bzed (extension|plugin)\b|\blogseq\b|\bfigma plugin\b/, null],
  ['BOT', /\bdiscord\b|\bslack\b|\btelegram\b|\bwhatsapp\b|\bwechat\b|\bfeishu\b|\bdingtalk\b|\bbots?\b|\bimessage\b/, null],
  ['SKL', /\bskills?\b|\bplugins?\b|\bhooks?\b|\bsub ?agents?\b|\bslash commands?\b|\bmarketplace\b|\bclaude md\b|\boutput styles?\b/, /\bcommands\b|\brules\b|\bagents md\b/],
  ['GDE', /\bawesome\b|\bcurated\b|\btutorials?\b|\bcourses?\b|\bcookbooks?\b|\bcheat ?sheets?\b|\bhandbook\b|\bprompts\b|\bsystem prompts?\b|\bworkshop\b|\bbook\b|\bboilerplate\b|\bstarter\b|\bquickstarts?\b|\bprompt engineering\b/, /\bguides?\b|\bexamples?\b|\blearn(ing)?\b|\bbest practices\b|\btemplates?\b|\bresources\b|\bdocs\b|\bdocumentation\b/],
  ['DEV', /\bsdk\b|\bproxy\b|\bgateway\b|\bwrapper\b|\bbindings?\b|\bopenai compatible\b|\bapi client\b|\bclient library\b|\bcrate\b/, /\bapi\b|\blibrary\b|\bpackage\b|\bclient\b|\brouter\b/],
  ['APP', /\bdesktop\b|\bmacos\b|\bmac app\b|\bios\b|\bandroid\b|\biphone\b|\bmobile\b|\belectron\b|\btauri\b|\bswiftui\b|\bmenu ?bar\b|\bgui\b|\bnative app\b|\bflutter\b|\breact native\b/, null],
  ['CHT', /\bchat ?ui\b|\bweb ?ui\b|\bchatbot\b|\bplayground\b|\bchat (app|interface|client|window)\b|\bchatgpt (clone|alternative)\b/, /\bchat\b|\bself hosted\b|\bassistant\b|\bconversations?\b/],
  ['AGT', /\bagentic\b|\bmulti agents?\b|\borchestrat\w*|\bautonomous\b|\bswarm\b|\bcomputer use\b|\bbrowser use\b|\bcoding agents?\b|\bagent framework\b/, /\bagents?\b|\bworkflows?\b|\bautomation\b|\bautomate\b/],
];

const norm = (s) => (s || '').toLowerCase().replace(/[^\p{L}\p{N}|]+/gu, ' ').trim();

export function classify(r) {
  const name = norm(r.n.split('/')[1]);
  const topics = r.t.map(norm).join(' | ');
  const desc = norm(r.d);
  let best = null, bestScore = 0;
  for (const [code, strong, weak] of RULES) {
    // "Claude Desktop" is the name of Anthropic's app, not a sign of a desktop app.
    const n = name, t = code === 'APP' ? topics.replace(/claude desktop/g, '') : topics;
    const d = code === 'APP' ? desc.replace(/claude desktop/g, '') : desc;
    let score = 0;
    if (strong.test(n)) score += 3; else if (weak && weak.test(n)) score += 1.5;
    if (code === 'MCP') {
      // Many large projects merely support MCP. Count it fully only when the
      // project calls itself an MCP server.
      const server = /\bmcp servers?\b|\bmodel context protocol servers?\b|\bservers? for (the )?(mcp|model context protocol)\b/;
      if (server.test(t)) score += 2; else if (strong.test(t)) score += 0.75;
      if (server.test(d)) score += 1.5; else if (strong.test(d)) score += 0.5;
    } else {
      if (strong.test(t)) score += 2; else if (weak && weak.test(t)) score += 1;
      if (strong.test(d)) score += 1; else if (weak && weak.test(d)) score += 0.5;
    }
    if (code === 'GDE' && /\bawesome\b/.test(n)) score += 5;
    if (score > bestScore) { best = code; bestScore = score; }
  }
  const cc = /\bclaude code\b|\bclaudecode\b/;
  const ccAny = cc.test(name) || cc.test(topics) || cc.test(desc) || /^cc\b/.test(name);
  if (!best) return ccAny ? T.CCH : T.ETC;
  if (ccAny && bestScore <= 1.5 && ['DEV', 'APP', 'CHT', 'AGT'].includes(best)) return T.CCH;
  return T[best];
}

const AI = /anthropic|\bllms?\b|\bai\b|\bgpt|\bmcp\b|\bagents?\b|chatbot|language model|openai|copilot|prompt|claude (code|desktop|api|\d|opus|sonnet|haiku)|claude\.ai/i;
const PERSON = /jean[- ]claude|claude (shannon|monet|debussy|bernard|l[eé]vi)|saint[- ]claude/i;
const UNWANTED = /\bleak(ed)?\b|\bcrack(ed)?\b|jailbreak|account pool|free (claude )?api keys?|\bnsfw\b/i;

export function keep(r) {
  if (!r.lic) return false;                       // no licence on file: not open source
  const text = r.n + ' ' + r.d + ' ' + r.t.join(' ');
  if (UNWANTED.test(text)) return false;
  if (PERSON.test(text) && !AI.test(text)) return false;
  if (r.c < '2023-01-01' && !AI.test(text)) return false;  // older than Claude and no sign of AI
  return true;
}

function localDate() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export const FLOOR = 10; // lowest star count collected (see collect.mjs)

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const lines = fs.readFileSync(path.join(HERE, 'raw', 'items.jsonl'), 'utf8').split('\n').filter(Boolean);
  const byId = new Map();
  for (const line of lines) { const r = JSON.parse(line); byId.set(r.id, r); }
  const all = [...byId.values()];
  const kept = all.filter(keep).sort((a, b) => b.s - a.s || a.n.localeCompare(b.n));

  const counts = TYPES.map(() => 0);
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
  const rows = kept.map((r) => {
    const type = classify(r);
    counts[type]++;
    return [r.n, clip(r.d.replace(/\s+/g, ' ').trim(), 200), r.s, r.l, r.lic === 'NOASSERTION' ? 'Other' : r.lic, r.t.join(' '), r.p, type, r.a];
  });

  const meta = {
    collected: localDate(),
    total: rows.length,
    seen: all.length,
    floor: FLOOR,
    types: TYPES.map((t, i) => ({ ...t, count: counts[i] })),
  };
  const json = '[\n' + rows.map((r) => JSON.stringify(r)).join(',\n') + '\n]\n';
  fs.writeFileSync(path.join(SITE, 'apps.json'), json);
  fs.writeFileSync(path.join(SITE, 'meta.json'), JSON.stringify(meta, null, 1));
  fs.writeFileSync(path.join(SITE, 'apps.js'), 'window.__META=' + JSON.stringify(meta) + ';\nwindow.__APPS=' + json + ';\n');

  console.log(`${all.length} projects seen, ${rows.length} kept (${all.length - rows.length} dropped: no licence or not about Claude)`);
  console.log(`apps.json: ${(json.length / 1048576).toFixed(1)} MB`);
  for (const t of meta.types) console.log(String(t.count).padStart(6) + '  ' + t.code + '  ' + t.label);

  if (process.argv.includes('--report')) {
    for (let i = 0; i < TYPES.length; i++) {
      console.log('\n== ' + TYPES[i].label);
      const mine = rows.filter((r) => r[7] === i);
      const pick = [...mine.slice(0, 12), ...mine.filter((_, k) => k % Math.max(1, Math.floor(mine.length / 10)) === 5).slice(0, 10)];
      for (const r of pick) console.log('  ' + String(r[2]).padStart(6) + '  ' + r[0] + '  —  ' + r[1].slice(0, 90));
    }
  }
}
