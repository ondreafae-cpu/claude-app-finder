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

// label: the name of the group. kind: what one project in it is called on its card.
// blurb: one plain sentence for someone who has never heard the jargon.
export const TYPES = [
  { id: 'mcp-servers', code: 'MCP', label: 'Connectors', kind: 'Connector', blurb: 'Let Claude use another app, a website or your own files. Programmers call these MCP servers.' },
  { id: 'skills-plugins', code: 'SKL', label: 'Skills & plugins', kind: 'Skill or plugin', blurb: 'Ready-made know-how you add to Claude so it can do one particular job well.' },
  { id: 'claude-code-helpers', code: 'CCH', label: 'Helper tools', kind: 'Helper tool', blurb: 'Small tools that sit beside Claude: usage meters, session savers, launchers and ready-made setups.' },
  { id: 'agents', code: 'AGT', label: 'Agents', kind: 'Agent', blurb: 'Programs that let Claude carry out a long job step by step on its own.' },
  { id: 'chat-apps', code: 'CHT', label: 'Chat apps', kind: 'Chat app', blurb: 'A chat window for Claude that you run yourself, in a browser or on your own server.' },
  { id: 'desktop-mobile', code: 'APP', label: 'Apps for computer & phone', kind: 'App', blurb: 'Programs you install on a Mac, a Windows PC, an iPhone or an Android phone.' },
  { id: 'browser-extensions', code: 'EXT', label: 'Browser add-ons', kind: 'Browser add-on', blurb: 'Add-ons for Chrome, Firefox and other web browsers.' },
  { id: 'editor-plugins', code: 'EDT', label: 'Add-ons for other programs', kind: 'Add-on', blurb: 'Put Claude inside a program you already use, such as VS Code, Obsidian or Raycast.' },
  { id: 'bots', code: 'BOT', label: 'Chat bots', kind: 'Chat bot', blurb: 'Claude as a member of a Slack, Discord, Telegram or WhatsApp chat.' },
  { id: 'developer-kits', code: 'DEV', label: 'Kits for programmers', kind: 'Programmer\'s kit', blurb: 'Building blocks for people who write software: code libraries, connections to Claude, gateways.' },
  { id: 'guides', code: 'GDE', label: 'Guides, prompts & templates', kind: 'Guide or template', blurb: 'Things to read or copy: how-to guides, prompt collections, courses and starting templates.' },
  { id: 'everything-else', code: 'ETC', label: 'Not sorted yet', kind: 'Not sorted yet', blurb: 'Projects whose own description does not say what kind of thing they are. They mention Claude, so they are listed, but the sorter could not place them.' },
];
const T = Object.fromEntries(TYPES.map((t, i) => [t.code, i]));

// Each type has strong words (full weight) and weak words (half weight).
// A match in the project name counts 3, in its topics 2, in its description 1.
const RULES = [
  ['MCP', /\bmcps?\b|\bmodel context protocol\b/, null],
  ['EXT', /\b(chrome|browser|firefox|safari|edge) (extension|add ?on|plugin)s?\b|\buserscripts?\b|\bweb ?extension\b|\bextension for (chrome|firefox|the browser)\b/, null],
  ['EDT', /\bvs ?code\b|\bneovim\b|\bnvim\b|\bvim\b|\bemacs\b|\bjetbrains\b|\bintellij\b|\bobsidian\b|\braycast\b|\bsublime\b|\bjupyter\b|\bxcode\b|\bzed (extension|plugin)\b|\blogseq\b|\bfigma plugin\b/, null],
  ['BOT', /\bdiscord\b|\bslack\b|\btelegram\b|\bwhatsapp\b|\bwechat\b|\bfeishu\b|\bdingtalk\b|\bbots?\b|\bimessage\b/, null],
  ['SKL', /\bskills?\b|\bskillsets?\b|\bplugins?\b|\bhooks?\b|\bsub ?agents?\b|\bslash commands?\b|\bmarketplace\b|\bclaude md\b|\boutput styles?\b/, /\bcommands\b|\brules\b|\bagents md\b/],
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

// What a project is used for. A project can have up to two. "say" is how the card
// words it ("used for marketing"); "also" are extra words a search should accept.
export const PURPOSES = [
  { id: 'marketing', label: 'Marketing', say: 'marketing', also: 'advertising promotion', re: /\bmarketing\b|\bseo\b|\badvertis\w*|\bads?\b|\bcopywriting\b|\bsocial media\b|\bnewsletters?\b|\bbranding\b|\bcampaigns?\b|\binfluencers?\b|\bcontent (creation|marketing|strategy)\b/ },
  { id: 'sales', label: 'Selling & customers', say: 'selling', also: 'sales sell selling customers', re: /\bsales\b|\bselling\b|\bsell\b|\bcrm\b|\boutreach\b|\bleads?\b|\blead gen\w*|\bprospect\w*|\bcold emails?\b|\be ?commerce\b|\bshopify\b|\bstorefront\b|\bcustomer (support|service|success)\b/ },
  { id: 'writing', label: 'Writing & translation', say: 'writing', also: 'write writer author translate translation', re: /\bwriting\b|\bwriters?\b|\bblog\w*|\bnovels?\b|\bfiction\b|\bessays?\b|\bproofread\w*|\bgrammar\b|\bhumaniz\w*|\bghostwrit\w*|\bscreenplay\b|\bstorytelling\b|\btranslat\w*|\bcopy ?edit\w*/ },
  { id: 'legal', label: 'Legal', say: 'legal work', also: 'law lawyer', re: /\blegal\b|\blawyers?\b|\blaw\b|\bcontracts?\b|\bcompliance\b|\bgdpr\b|\bpatents?\b|\bcourts?\b|\blitigation\b|\battorneys?\b/ },
  { id: 'money', label: 'Money & finance', say: 'money', also: 'finance financial', re: /\bfinanc\w*|\baccounting\b|\binvoic\w*|\btax(es)?\b|\btrading\b|\bstocks?\b|\bcrypto\w*|\binvest\w*|\bbookkeep\w*|\bbudget\w*|\bbanking\b|\bpayments?\b/ },
  { id: 'research', label: 'Research & learning', say: 'research', also: 'study studying learn', re: /\bresearch\w*|\bacademic\b|\bpapers?\b|\barxiv\b|\bscientific\b|\bliterature review\b|\bstudents?\b|\bteach\w*|\btutor\w*|\bflashcards?\b|\beducation\w*|\bcitations?\b/ },
  { id: 'design', label: 'Design, images & video', say: 'design and images', also: 'pictures graphics art', re: /\bdesign\w*|\bfigma\b|\bui ux\b|\bimages?\b|\bvideos?\b|\baudio\b|\bmusic\b|\bphotos?\b|\bdiagrams?\b|\bslides\b|\bpresentations?\b|\b3d\b|\bblender\b|\banimation\w*|\billustrat\w*/ },
  { id: 'voice', label: 'Voice & speech', say: 'voice', also: 'speaking talk', re: /\bvoice\b|\bspeech\b|\btts\b|\bdictat\w*|\btranscri\w*|\bspeak\w*|\bwhisper\b/ },
  { id: 'documents', label: 'Documents & notes', say: 'documents', also: 'paperwork files', re: /\bpdfs?\b|\bdocuments?\b|\bdocx\b|\bnotes?\b|\bnote taking\b|\bobsidian\b|\bnotion\b|\bknowledge base\b|\bsecond brain\b|\bocr\b|\bwiki\b/ },
  { id: 'data', label: 'Data & spreadsheets', say: 'data', also: 'numbers', re: /\bdata (analysis|science|analytics|engineering)\b|\banalytics\b|\bsql\b|\bdatabases?\b|\bpostgres\w*|\bspreadsheets?\b|\bexcel\b|\bcsv\b|\bbigquery\b|\bcharts?\b/ },
  { id: 'office', label: 'Email, calendar & tasks', say: 'email and tasks', also: 'mail organise organize', re: /\bemails?\b|\bgmail\b|\boutlook\b|\bcalendars?\b|\bschedul\w*|\btasks? (management|manager|tracking)\b|\btodo\w*|\bto do list\b|\bproject management\b|\bjira\b|\bmeetings?\b|\bproductivity\b/ },
  { id: 'jobs', label: 'Jobs & hiring', say: 'job hunting', also: 'employment career', re: /\bjob (search|hunt\w*|applications?|boards?)\b|\bresumes?\b|\bcv\b|\bcareers?\b|\binterviews?\b|\bhiring\b|\brecruit\w*/ },
  { id: 'security', label: 'Security', say: 'security', also: 'safety protect', re: /\bsecurity\b|\bpentest\w*|\bvulnerab\w*|\bmalware\b|\bctf\b|\bred team\w*|\bsecrets\b|\bthreat\w*|\bprivacy\b/ },
  { id: 'games', label: 'Games', say: 'games', also: 'gaming play', re: /\bgames?\b|\bgaming\b|\bunity\b|\bunreal\b|\bgodot\b|\bminecraft\b|\broblox\b/ },
  { id: 'coding', label: 'Writing software', say: 'writing software', also: 'coding programming', re: /\bcod(e|ing)\b|\bprogramming\b|\bdevelopers?\b|\brefactor\w*|\bdebug\w*|\bpull requests?\b|\bgit\b|\bgithub\b|\btesting\b|\btdd\b|\bdevops\b|\bkubernetes\b|\bdocker\b|\bcodebase\b|\bide\b/ },
];

// Up to two purposes, strongest first. A word in the name counts 3, in the topics 2, in the description 1.
export function purposesOf(r) {
  const name = norm(r.n.split('/')[1]);
  const topics = r.t.map(norm).join(' | ');
  const desc = norm(r.d);
  const scored = [];
  PURPOSES.forEach((p, i) => {
    const score = (p.re.test(name) ? 3 : 0) + (p.re.test(topics) ? 2 : 0) + (p.re.test(desc) ? 1 : 0);
    // "Writing software" fits most projects here, so it only counts on a clear signal.
    if (score > (p.id === 'coding' ? 1 : 0)) scored.push([score - (p.id === 'coding' ? 0.5 : 0), i]);
  });
  scored.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  // Nearly everything here touches software. Say so only when it is the whole point.
  const coding = PURPOSES.length - 1;
  const others = scored.filter((x) => x[1] !== coding);
  return (others.length ? others : scored).slice(0, 2).map((x) => x[1]);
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
export const CLIP = 300;  // longest description kept, in characters

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const lines = fs.readFileSync(path.join(HERE, 'raw', 'items.jsonl'), 'utf8').split('\n').filter(Boolean);
  const byId = new Map();
  for (const line of lines) { const r = JSON.parse(line); byId.set(r.id, r); }
  const all = [...byId.values()];
  const kept = all.filter(keep).sort((a, b) => b.s - a.s || a.n.localeCompare(b.n));

  const counts = TYPES.map(() => 0);
  const purposeCounts = PURPOSES.map(() => 0);
  const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
  // One line per project:
  // [owner/repo, description, stars, language, licence, topics, updated, type, retired, purposes]
  const rows = kept.map((r) => {
    const type = classify(r);
    counts[type]++;
    const uses = purposesOf(r);
    for (const u of uses) purposeCounts[u]++;
    return [r.n, clip(r.d.replace(/\s+/g, ' ').trim(), CLIP), r.s, r.l, r.lic === 'NOASSERTION' ? 'Other' : r.lic, r.t.join(' '), r.p, type, r.a, uses];
  });

  const meta = {
    collected: localDate(),
    total: rows.length,
    seen: all.length,
    floor: FLOOR,
    types: TYPES.map((t, i) => ({ ...t, count: counts[i] })),
    purposes: PURPOSES.map((p, i) => ({ id: p.id, label: p.label, say: p.say, also: p.also, count: purposeCounts[i] })),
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
