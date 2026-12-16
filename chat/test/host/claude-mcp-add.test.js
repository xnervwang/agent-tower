// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for src/host/claude-mcp-add.js, the MCP servers dialog's Add server: the server checked as Claude Code's panel
 * checks it, the `claude mcp add` command line it runs with the conversation's channel in its folder, the program's
 * words when it refuses, and a log line that names no value of the server's variables and headers.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../../src/host/claude-mcp-add');

const STDIO = { name: 'docs-search', scope: 'project', config: { transport: 'stdio', command: 'npx', args: ['-y', '@example/docs'], env: ['DOCS_TOKEN=abcd1234', 'MODE=fast'] } };
const HTTP = { name: 'remote', scope: 'user', config: { transport: 'http', url: 'https://mcp.example.com/mcp', headers: ['Authorization: Bearer sekret-value'] } };
const channels = [{ name: 'Default', program: '', args: [], env: {} }, { name: 'Work', program: '/opt/claude-work', args: ['--settings', '/etc/w.json'], env: { CLAUDE_CONFIG_DIR: '/home/u/.cw' } }];

function setup(out = { code: 0, stdout: '', stderr: '' }) {
  const ran = [];
  const logs = [];
  const add = M.createMcpAdd({ engines: () => [{ id: 'claude', channels: () => channels, program: async () => '/opt/claude/bin/claude' }], log: (l) => logs.push(l),
    env: { PATH: '/usr/bin', CLAUDECODE: '1' }, run: async (command, args, o) => { ran.push({ command, args, o }); return out; } });
  return { add, ran, logs };
}

test("the command line is Claude Code's panel's: the scope, the transport, the variables or headers, then the name and the command or URL", () => {
  assert.deepEqual(M.argsOf(M.serverOf(STDIO)), ['mcp', 'add', '--scope', 'project', '--transport', 'stdio', '--env', 'DOCS_TOKEN=abcd1234', '--env', 'MODE=fast', '--', 'docs-search', 'npx', '-y', '@example/docs']);
  assert.deepEqual(M.argsOf(M.serverOf(HTTP)), ['mcp', 'add', '--scope', 'user', '--transport', 'http', '--header', 'Authorization: Bearer sekret-value', '--', 'remote', 'https://mcp.example.com/mcp']);
  assert.equal(M.logLine(M.argsOf(M.serverOf(STDIO))), 'claude mcp add --scope project --transport stdio --env DOCS_TOKEN=<redacted> --env MODE=<redacted> -- docs-search …');
  assert.equal(M.logLine(M.argsOf(M.serverOf(HTTP))), 'claude mcp add --scope user --transport http --header Authorization: <redacted> -- remote …');
});

test('a server that is not right is refused before anything runs', () => {
  const bad = (o, words) => assert.throws(() => M.serverOf(o), (e) => e.message === words && e.code === 'invalid');
  bad({ ...STDIO, name: '' }, 'Server name is required.');
  bad({ ...STDIO, name: 'a b' }, 'Invalid name a b. Names can only contain letters, numbers, hyphens, and underscores.');
  bad({ ...STDIO, scope: 'managed' }, 'Not a scope Claude Code adds a server to.');
  bad({ ...STDIO, config: { ...STDIO.config, transport: 'ws' } }, 'Not a transport Claude Code adds a server with.');
  bad({ ...STDIO, config: { ...STDIO.config, command: ' ' } }, 'Command is required.');
  bad({ ...STDIO, config: { ...STDIO.config, env: ['=x'] } }, 'Environment variables must be KEY=value.');
  bad({ ...HTTP, config: { ...HTTP.config, url: '' } }, 'URL is required.');
  bad({ ...HTTP, config: { ...HTTP.config, headers: ['nocolon'] } }, 'Headers must be "Header-Name: value".');
});

test("it runs with the conversation's channel in its folder, and resolves once the program added it", async () => {
  const s = setup();
  assert.deepEqual(await s.add.add({ ...STDIO, cwd: '/w/project', channel: 'Work' }), { name: 'docs-search', scope: 'project' });
  assert.equal(s.ran.length, 1);
  const r = s.ran[0];
  assert.equal(r.command, '/opt/claude-work');
  assert.deepEqual(r.args.slice(0, 2), ['--settings', '/etc/w.json']);
  assert.deepEqual(r.args.slice(2, 6), ['mcp', 'add', '--scope', 'project']);
  assert.equal(r.o.cwd, '/w/project');
  assert.equal(r.o.env.CLAUDE_CONFIG_DIR, '/home/u/.cw');
  assert.equal('CLAUDECODE' in r.o.env, false, 'not as a child of a conversation');
  assert.equal(r.o.timeout, M.ADD_MS);
  assert.deepEqual(s.logs, ['claude mcp add --scope project --transport stdio --env DOCS_TOKEN=<redacted> --env MODE=<redacted> -- docs-search …: added']);
  const d = setup();
  await d.add.add({ ...HTTP, channel: 'Gone' });
  assert.equal(d.ran[0].command, '/opt/claude/bin/claude', "a channel no longer there is the first, with the engine's program");
  assert.equal(d.ran[0].o.cwd, undefined);
});

test("a refusal says the program's words without the server's values; with none, how the program ended", async () => {
  let s = setup({ code: 1, stdout: '', stderr: 'Error: MCP server remote already exists in user config (header Bearer sekret-value)\n' });
  await assert.rejects(s.add.add(HTTP), (e) => e.message === 'MCP server remote already exists in user config (header <redacted>)' && e.code === 'failed');
  assert.deepEqual(s.logs, ['claude mcp add --scope user --transport http --header Authorization: <redacted> -- remote … failed: Claude Code exited with code 1']);
  s = setup({ code: 2, stdout: '', stderr: '' });
  await assert.rejects(s.add.add(HTTP), /^Error: Claude Code exited with code 2$/);
  s = setup({ code: -1, stdout: '', stderr: '', timedOut: true });
  await assert.rejects(s.add.add(STDIO), /timed out after 60s/);
  const none = M.createMcpAdd({ engines: () => [] });
  await assert.rejects(none.add(STDIO), /Claude Code is not available here\./);
});
