// Which type a project lands in, and which projects are left out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPES, PURPOSES, classify, keep, purposesOf } from '../build.mjs';

const project = (n, d, t = [], extra = {}) => ({ n, d, t, lic: 'MIT', c: '2025-06-01', ...extra });
const typeOf = (n, d, t) => TYPES[classify(project(n, d, t))].code;

const EXPECTED = [
  ['MCP', 'acme/postgres-mcp', 'MCP server for Postgres', ['mcp-server']],
  ['MCP', 'acme/files-mcp', 'MCP server for Claude Desktop to read local files', ['claude-desktop', 'mcp']],
  ['MCP', 'acme/weather', 'A Model Context Protocol (MCP) server for weather data', []],
  ['GDE', 'acme/awesome-mcp-servers', 'A curated list of MCP servers', ['awesome', 'mcp']],
  ['GDE', 'acme/claude-cookbooks', 'Notebooks showing ways of using Claude', []],
  ['GDE', 'acme/claude-code-tutorial', 'A step by step tutorial for Claude Code', []],
  ['SKL', 'acme/claude-code-skills', 'A collection of skills for Claude Code', ['claude-code']],
  ['SKL', 'acme/review-plugin', 'Claude Code plugin with hooks and slash commands for code review', []],
  ['CCH', 'acme/ccusage', 'A CLI tool for analyzing Claude Code usage from local JSONL files', []],
  ['CCH', 'acme/claude-code-statusline', 'A status line for Claude Code', []],
  ['BOT', 'acme/claude-telegram-bot', 'Telegram bot powered by Claude', []],
  ['BOT', 'acme/slack-claude', 'Bring Claude into Slack', []],
  ['EXT', 'acme/claude-export', 'Chrome extension that adds export to claude.ai', []],
  ['EDT', 'acme/claude.nvim', 'Neovim plugin for Claude', []],
  ['EDT', 'acme/obsidian-claude', 'Obsidian plugin that talks to Claude', []],
  ['DEV', 'acme/anthropic-sdk-go', 'Go SDK for the Anthropic API', []],
  ['DEV', 'acme/claude-proxy', 'OpenAI-compatible proxy for Claude', []],
  ['CHT', 'acme/claude-chat-ui', 'A self-hosted chat UI for Claude', []],
  ['APP', 'acme/claude-mac', 'Native macOS menu bar app for Claude', []],
  ['AGT', 'acme/swarm-runner', 'Multi-agent orchestration for autonomous work with Claude', []],
  ['ETC', 'acme/thing', 'Something made with Claude', []],
];

for (const [code, name, desc, topics] of EXPECTED) {
  test(`${name} is filed under ${code}`, () => assert.equal(typeOf(name, desc, topics), code));
}

test('every type has what the page needs, and no two share a code or address', () => {
  for (const t of TYPES) {
    assert.match(t.id, /^[a-z0-9-]+$/, 'address uses plain letters, digits and hyphens');
    assert.match(t.code, /^[A-Z]{3}$/);
    assert.ok(t.label.length > 3 && t.blurb.length > 10);
    assert.ok(t.kind && t.kind.length > 2, 'a plain name for one project of this kind');
  }
  assert.equal(new Set(TYPES.map((t) => t.id)).size, TYPES.length);
  assert.equal(new Set(TYPES.map((t) => t.code)).size, TYPES.length);
  // Addresses the hosting page keeps for itself.
  for (const t of TYPES) assert.ok(!/^(settings|sidebar|customize|upgrade|downloads|comment-.*)$/.test(t.id));
});

test('sorting always returns a real type, whatever the text', () => {
  const odd = [['a/b', '', []], ['a/b', '日本語の説明', ['中文']], ['a/' + 'x'.repeat(300), '!'.repeat(500), ['-', '_', '']], ['a/mcp-mcp-mcp', 'mcp', ['mcp']]];
  for (const [n, d, t] of odd) {
    const i = classify(project(n, d, t));
    assert.ok(Number.isInteger(i) && i >= 0 && i < TYPES.length);
  }
});

test('the same project always gets the same type', () => {
  const p = project('acme/claude-code-skills', 'Skills for Claude Code', ['claude-code']);
  assert.equal(classify(p), classify({ ...p }));
});

test('a project without a licence is left out', () => {
  assert.equal(keep(project('acme/claude-tool', 'A tool for Claude', [], { lic: '' })), false);
  assert.equal(keep(project('acme/claude-tool', 'A tool for Claude', [])), true);
});

test('projects about people named Claude are left out', () => {
  assert.equal(keep(project('acme/quotes', 'Quotes by Jean-Claude Van Damme')), false);
  assert.equal(keep(project('acme/entropy', 'Entropy calculator named after Claude Shannon', [], { c: '2019-03-01' })), false);
});

test('a project older than Claude with no sign of AI is left out', () => {
  assert.equal(keep(project('acme/claude', 'My dotfiles', [], { c: '2015-01-01' })), false);
  assert.equal(keep(project('acme/chat', 'Chat UI for OpenAI and Anthropic Claude', [], { c: '2021-05-01' })), true);
});

test('leaks, cracks and jailbreaks are left out', () => {
  assert.equal(keep(project('acme/claude-code-leaked', 'Leaked source')), false);
  assert.equal(keep(project('acme/prompts', 'Claude jailbreak prompts')), false);
  assert.equal(keep(project('acme/keys', 'Free Claude API keys')), false);
});

// ---- What a project is used for ----
const usesOf = (n, d, t = []) => purposesOf(project(n, d, t)).map((i) => PURPOSES[i].id);

test('a project is tagged with what it is used for', () => {
  assert.deepEqual(usesOf('acme/marketing-skills', 'Skills for SEO and ad copy'), ['marketing']);
  assert.deepEqual(usesOf('acme/closer', 'Claude skills for sales outreach and CRM follow-up'), ['sales']);
  assert.deepEqual(usesOf('acme/contract-review', 'Review a contract like a lawyer'), ['legal']);
  assert.deepEqual(usesOf('acme/pdf-mcp', 'Read PDF documents'), ['documents']);
  assert.deepEqual(usesOf('acme/thing', 'Something made with Claude'), []);
});

test('a project gets at most two uses, strongest first', () => {
  const uses = usesOf('acme/legal-marketing', 'Marketing copy, contracts, invoices, emails and spreadsheets', ['legal']);
  assert.equal(uses.length, 2);
  assert.equal(uses[0], 'legal');
});

test('writing software is named only when it is the whole point', () => {
  assert.deepEqual(usesOf('acme/code-review', 'Code review for pull requests', ['coding']), ['coding']);
  assert.deepEqual(usesOf('acme/legal-code', 'Code review for legal contract templates', ['legal']), ['legal']);
  assert.deepEqual(usesOf('acme/thing', 'Uses code blocks'), [], 'one passing mention is not enough');
});

test('every use has a name, a phrase for the card and its own address', () => {
  for (const p of PURPOSES) {
    assert.match(p.id, /^[a-z]+$/);
    assert.ok(p.label && p.say && p.re instanceof RegExp);
    assert.equal(p.say, p.say.toLowerCase(), 'the card phrase reads mid-sentence');
  }
  assert.equal(new Set(PURPOSES.map((p) => p.id)).size, PURPOSES.length);
  assert.equal(PURPOSES[PURPOSES.length - 1].id, 'coding', 'writing software stays last');
});

test('the group names avoid jargon', () => {
  for (const t of TYPES) assert.ok(!/\bMCP\b|\bAPI\b|\bSDK\b|\bprox(y|ies)\b/.test(t.label), t.label);
  assert.equal(TYPES[TYPES.length - 1].label, 'Not sorted yet');
  assert.match(TYPES[TYPES.length - 1].blurb, /does not say what kind of thing/);
});
