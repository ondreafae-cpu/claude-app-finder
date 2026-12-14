// A small, made-up catalogue the tests can rely on. Same shape as site/apps.json:
// [owner/repo, description, stars, language, licence, topics, updated, type, retired]
export const TYPES = [
  { id: 'mcp-servers', code: 'MCP', label: 'MCP servers', kind: 'Connector', blurb: 'Add-ons.' },
  { id: 'skills-plugins', code: 'SKL', label: 'Skills, plugins & commands', kind: 'Skill or plugin', blurb: 'Skills.' },
  { id: 'chat-apps', code: 'CHT', label: 'Chat apps & web interfaces', kind: 'Chat app', blurb: 'Chat.' },
];

export const ROWS = [
  ['acme/pdf', 'Read PDF files from Claude', 900, 'Python', 'MIT', 'mcp-server pdf', '2026-12-01', 0, 0],
  ['acme/pdf-tools-mcp', 'MCP server with tools for documents', 5000, 'TypeScript', 'MIT', 'mcp documents', '2026-11-20', 0, 0],
  ['bob/reader', 'An MCP server that opens pdf and Word files', 12000, 'Python', 'Apache-2.0', 'mcp-server', '2026-06-15', 0, 0, [1]],
  ['carol/legal-skills', 'Claude Code skills for contract review', 300, 'Shell', 'MIT', 'claude-code skills legal', '2026-12-10', 1, 0, [0]],
  ['dave/old-chat', 'A chat window for Claude', 2500, 'JavaScript', 'GPL-3.0', 'chat', '2024-02-02', 2, 1],
  ['erin/chat-ui', 'Self-hosted chat UI', 150, 'TypeScript', 'MIT', 'chat ui', '2026-10-01', 2, 0],
  ['mallory/<script>alert(1)</script>', '<img src=x onerror=alert(1)> "quoted" & \'single\'', 77, 'HTML', 'MIT', 'pdf', '2026-09-09', 1, 0],
];

export const PURPOSES = [
  { id: 'legal', label: 'Legal', say: 'legal work', also: 'law lawyer', count: 1 },
  { id: 'documents', label: 'Documents & notes', say: 'documents', also: 'paperwork files', count: 1 },
];

export const META = { collected: '2026-12-13', total: ROWS.length, seen: 9, floor: 10, types: TYPES.map((t) => ({ ...t, count: 0 })), purposes: PURPOSES };
