// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * src/opencode/saved-data.js: the MCP servers of OpenCode's configuration documents as config.get gives them, the
 * arguments of `opencode mcp add`, the skills' scopes and descriptions, and the instruction files OpenCode reads for a
 * folder, with CLAUDE.md read where a folder has no AGENTS.md (2.4.1, measured).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../../src/opencode/saved-data');

test('config.get documents: a later document replaces a server of the same name, inline configuration has no file, nothing else is a server', () => {
  const entries = [
    { type: 'document', path: '/home/u/.config/opencode/opencode.json', info: { mcp: { servers: { docs: { type: 'remote', url: 'https://g.example/mcp' }, fs: { type: 'local', command: ['npx', 'fs'] } } } } },
    { type: 'directory', path: '/home/u/.config/opencode' },
    { type: 'document', path: '/work/p/opencode.json', info: { mcp: { timeout: { startup: 5000 }, servers: { fs: { type: 'local', command: ['node', 'fs.js'], environment: { TOKEN: 'secret' }, disabled: true } } } } },
    { type: 'document', info: { mcp: { servers: { inline: { type: 'remote', url: 'http://127.0.0.1:9/mcp' }, broken: { type: 'local' } } } } },
    { type: 'document', path: '/work/p/old.json', info: { mcp: { legacy: { type: 'local', command: ['legacy'] } } } },
  ];
  assert.deepEqual(S.mcpServers(entries), [
    { name: 'docs', type: 'remote', url: 'https://g.example/mcp', disabled: false, file: '/home/u/.config/opencode/opencode.json' },
    { name: 'fs', type: 'local', command: ['node', 'fs.js'], environment: ['TOKEN'], disabled: true, file: '/work/p/opencode.json' },
    { name: 'inline', type: 'remote', url: 'http://127.0.0.1:9/mcp', disabled: false, file: '' },
    { name: 'legacy', type: 'local', command: ['legacy'], disabled: false, file: '/work/p/old.json' },
  ], 'the environment\'s names only, never its values');
  assert.deepEqual(S.mcpServers(null), []);
});

test('opencode mcp add: its arguments, the file it writes, and what it refuses', () => {
  assert.deepEqual(S.mcpAddArgs({ name: 'fs', command: ['npx', '-y', 'srv', '.'], environment: { A: '1' } }), ['mcp', 'add', 'fs', '--env', 'A=1', '--', 'npx', '-y', 'srv', '.']);
  assert.deepEqual(S.mcpAddArgs({ name: 'web', global: true, url: 'https://e.example/mcp', headers: { Authorization: 'Bearer x' } }),
    ['mcp', 'add', 'web', '--global', '--url', 'https://e.example/mcp', '--header', 'Authorization=Bearer x']);
  assert.throws(() => S.mcpAddArgs({ name: '-x', command: ['a'] }), /name/);
  assert.throws(() => S.mcpAddArgs({ name: 'x', url: 'file:///etc/passwd' }), /http/);
  assert.throws(() => S.mcpAddArgs({ name: 'x', command: [] }), /command/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-saved-'));
  try {
    assert.equal(S.configFileIn(dir), path.join(dir, 'opencode.json'));
    fs.mkdirSync(path.join(dir, '.opencode'));
    fs.writeFileSync(path.join(dir, '.opencode', 'opencode.jsonc'), '{}');
    assert.equal(S.configFileIn(dir), path.join(dir, '.opencode', 'opencode.jsonc'));
    fs.writeFileSync(path.join(dir, 'opencode.jsonc'), '{}');
    assert.equal(S.configFileIn(dir), path.join(dir, 'opencode.jsonc'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.deepEqual(S.splitWords(`npx -y "a b" 'c d' e\\ f ""`), ['npx', '-y', 'a b', 'c d', 'e f', '']);
  assert.equal(S.splitWords('"open'), null);
  assert.deepEqual(S.pairs(['A=1', 'B=x=y']), { A: '1', B: 'x=y' });
  assert.equal(S.pairs(['nope']), null);
});

test('skills: description from the front matter, scope by where the SKILL.md is', () => {
  assert.equal(S.descriptionOf('---\nname: x\ndescription: Does the thing\n---\nbody'), 'Does the thing');
  assert.equal(S.descriptionOf('---\ndescription: "Quoted"\n---\n'), 'Quoted');
  assert.equal(S.descriptionOf('---\ndescription: >\n  Folded\n  text\nother: 1\n---\n'), 'Folded text');
  assert.equal(S.descriptionOf('no front matter'), '');
  const files = { '/w/p/.opencode/skills/a/SKILL.md': '---\ndescription: Project one\n---\n', '/h/.config/opencode/skills/g/SKILL.md': '---\ndescription: Global one\n---\n',
    '/h/.claude/skills/c/SKILL.md': '---\ndescription: Claude one\n---\n', '/w/.agents/skills/up/SKILL.md': '---\ndescription: Above\n---\n' };
  const rows = S.skillRows([
    { id: 'opencode', name: 'OpenCode', path: 'skill://opencode/SKILL.md', content: '' },
    { id: 'up', name: 'up', path: '/w/.agents/skills/up/SKILL.md', content: '' },
    { id: 'c', name: 'c', path: '/h/.claude/skills/c/SKILL.md', content: '' },
    { id: 'g', name: 'g', path: '/h/.config/opencode/skills/g/SKILL.md', content: '' },
    { id: 'a', name: 'a', path: '/w/p/.opencode/skills/a/SKILL.md', content: '' },
    { name: '' },
  ], { projectDir: '/w/p', configDir: '/h/.config/opencode', home: '/h', platform: 'linux', read: (f) => files[f] });
  assert.deepEqual(rows.map((r) => [r.name, r.scope, r.description]), [['a', 'project', 'Project one'], ['c', 'global', 'Claude one'], ['g', 'global', 'Global one'],
    ['up', 'other', 'Above'], ['OpenCode', 'builtin', '']]);
});

test('skills: a built-in one, with no file on disk, takes its description from the text skill.list gives', () => {
  const rows = S.skillRows([
    { id: 'opencode', name: 'OpenCode', path: 'skill://opencode/SKILL.md', content: '---\nname: opencode\ndescription: How to set up and use OpenCode\n---\nbody' },
    { id: 'bare', name: 'bare', path: 'skill://bare/SKILL.md', content: 'No front matter here' },
  ], { read: () => { throw new Error('a built-in skill has no file to read'); } });
  assert.deepEqual(rows.map((r) => [r.name, r.description]), [['bare', ''], ['OpenCode', 'How to set up and use OpenCode']]);
});

test('instructions: AGENTS.md, else the CLAUDE.md OpenCode reads in its place, in the folder, the folders above it and the global one', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-instr-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const home = path.join(root, 'home');
  const config = path.join(home, '.config', 'opencode');
  const proj = path.join(home, 'code', 'proj');
  const sub = path.join(proj, 'pkg');
  fs.mkdirSync(sub, { recursive: true });
  fs.mkdirSync(config, { recursive: true });
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true });
  const put = (f, t2 = 'x') => fs.writeFileSync(f, t2);
  const of = (cwd, env = {}, version = { major: 2, minor: 4, patch: 1 }) => S.instructionFiles({ cwd, configDir: config, home, env, version, platform: process.platform });
  const rel = (r) => r && { file: path.relative(root, r.file), exists: r.exists, standsIn: r.standsIn };

  let got = of(sub);
  assert.deepEqual(got.folders.map(rel), [{ file: path.join('home', 'code', 'proj', 'pkg', 'AGENTS.md'), exists: false, standsIn: false }], 'nothing there: the folder\'s AGENTS.md, new');
  assert.deepEqual(rel(got.global), { file: path.join('home', '.config', 'opencode', 'AGENTS.md'), exists: false, standsIn: false });

  put(path.join(sub, 'CLAUDE.md'));
  put(path.join(proj, 'AGENTS.md'));
  put(path.join(home, '.claude', 'CLAUDE.md'));
  got = of(sub);
  assert.deepEqual(got.folders.map(rel), [{ file: path.join('home', 'code', 'proj', 'pkg', 'CLAUDE.md'), exists: true, standsIn: true },
    { file: path.join('home', 'code', 'proj', 'AGENTS.md'), exists: true, standsIn: false }], 'the folder\'s CLAUDE.md stands in for its AGENTS.md; the one above is listed');
  assert.deepEqual(rel(got.global), { file: path.join('home', '.claude', 'CLAUDE.md'), exists: true, standsIn: true }, '~/.claude/CLAUDE.md without a global AGENTS.md');

  put(path.join(sub, 'AGENTS.md'));
  put(path.join(config, 'AGENTS.md'));
  got = of(sub);
  assert.equal(rel(got.folders[0]).file, path.join('home', 'code', 'proj', 'pkg', 'AGENTS.md'), 'AGENTS.md wins over the CLAUDE.md beside it');
  assert.equal(rel(got.global).file, path.join('home', '.config', 'opencode', 'AGENTS.md'));

  fs.rmSync(path.join(sub, 'AGENTS.md'));
  fs.rmSync(path.join(config, 'AGENTS.md'));
  got = of(sub, { OPENCODE_DISABLE_CLAUDE_CODE_PROMPT: '1' });
  assert.equal(got.claude, false);
  assert.deepEqual(rel(got.folders[0]), { file: path.join('home', 'code', 'proj', 'pkg', 'AGENTS.md'), exists: false, standsIn: false }, 'no CLAUDE.md read: its AGENTS.md, new');
  assert.equal(rel(got.global).standsIn, false);
  got = of(sub, { OPENCODE_DISABLE_CLAUDE_CODE_PROMPT: '1' }, { major: 1, minor: 19, patch: 6 });
  assert.equal(rel(got.folders[0]).standsIn, true, 'OpenCode 1 still reads the folder\'s CLAUDE.md then');
  assert.equal(got.folders.length, 1, 'OpenCode 1 reads the first file going up alone');
  assert.equal(rel(got.global).standsIn, false, 'and not ~/.claude/CLAUDE.md');
  assert.deepEqual(of(sub, { OPENCODE_DISABLE_PROJECT_CONFIG: '1' }).folders, [], 'project discovery off: no folder');
  for (const v of [{ major: 2, minor: 0, patch: 0 }, { major: 2, minor: 3, patch: 0 }]) {
    got = of(sub, {}, v);
    assert.equal(got.claude, false, `${v.minor}: OpenCode 2 before 2.3.1 reads no CLAUDE.md`);
    assert.deepEqual(rel(got.folders[0]), { file: path.join('home', 'code', 'proj', 'pkg', 'AGENTS.md'), exists: false, standsIn: false });
    assert.equal(rel(got.global).file, path.join('home', '.config', 'opencode', 'AGENTS.md'));
  }
  assert.equal(of(sub, {}, { major: 2, minor: 3, patch: 1 }).claude, true, '2.3.1 reads it again');
  assert.equal(S.atLeast({ major: 0, minor: 0, patch: 0 }, S.CLAUDE_MD_FROM), true, 'a 0.0.0 build counts as new');
});
