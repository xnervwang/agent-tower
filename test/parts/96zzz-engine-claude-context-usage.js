// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code conversation says fills its context window (src/engines/claude/conversation.js contextUsage()),
 * which the Context usage dialog and the ring's share are drawn from: the get_context_usage request it sends, with the
 * program's summary count when it asks for an estimate and its full count otherwise, and the answer as the conversation
 * gives it on. The answers are shaped like those of Claude Code 2.1.347, with made-up figures; the program is a stand-in
 * in this process (scripted() below).
 */
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

/* A spawn that starts a stand-in program in this process: it answers initialize and get_settings, gives each
   get_context_usage request to `answer(request)`, which returns the response or { error }, and records the requests. */
function scripted(answer) {
  const asked = [];
  const spawn = () => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 61000;
    const out = (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); };
    const ok = (id, response) => out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (m.type !== 'control_request') continue;
        const sub = m.request.subtype;
        if (sub === 'initialize') ok(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' });
        else if (sub === 'get_context_usage') {
          asked.push(m.request);
          const r = answer(m.request);
          if (r && r.error) out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: r.error } });
          else ok(m.request_id, r);
        } else ok(m.request_id, sub === 'get_settings' ? { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} } : {});
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    return c;
  };
  return { spawn, asked };
}

/* A 1M-window model whose window Claude Code lowers to 400k ahead of the next request (autoWindowAhead), as it does
   for a session not enrolled in the full window: the categories are counted in the model's window, so Free space is
   600k less in the lowered one. */
const LOWERED = {
  categories: [
    { id: 'system_prompt', name: 'System prompt', tokens: 2400, color: 'promptBorder', kind: 'used' },
    { id: 'system_tools', name: 'System tools', tokens: 9700, color: 'inactive', kind: 'used' },
    { id: 'system_tools_deferred', name: 'System tools (deferred)', tokens: 15000, color: 'inactive', isDeferred: true, kind: 'deferred' },
    { id: 'skills', name: 'Skills', tokens: 2800, color: 'claude', kind: 'used' },
    { id: 'messages', name: 'Messages', tokens: 5000, color: 'purple', kind: 'used' },
    { id: 'free_space', name: 'Free space', tokens: 947100, color: 'promptBorder', kind: 'free' },
    { id: 'autocompact_buffer', name: 'Autocompact buffer', tokens: 33000, color: 'inactive', kind: 'buffer' },
  ],
  totalTokens: 19900, maxTokens: 1000000, rawMaxTokens: 1000000, autoWindowAhead: 400000, percentage: 2,
  autoCompactThreshold: 367000, isAutoCompactEnabled: true, model: 'claude-fake-1',
  memoryFiles: [{ path: '/home/someone/.claude/CLAUDE.md', type: 'User', tokens: 300 }, { path: '/w/CLAUDE.md', type: 'Project', tokens: 900 }],
  agents: [{ agentType: 'reviewer', source: 'projectSettings', tokens: 120 }],
  gridRows: [[{ color: 'claude', isFilled: true }]], mcpTools: [],
};

module.exports = async ({ eq, ok, bad, tmp, root }) => {
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const U = require(path.join(root, 'chat', 'media', 'context-usage.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const config = tmp('claude-context-usage-config');
  const cwd = tmp('claude-context-usage-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const conversation = (fake) => C.createConversation({ ctx: { env, channels: () => [{ name: 'Claude Code', program: '/fake/claude', args: [], env: {} }] },
    cwd, spawn: fake.spawn, program: async () => '/fake/claude', elsewhere: () => null, planCategory: async () => null });
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);

  /* An estimate asks for the summary; the full count asks with no detail, the program's default. */
  {
    const fake = scripted(() => LOWERED);
    const c = conversation(fake);
    try {
      await withTimeout(c.start(), 10000, 'the start');
      const u = await withTimeout(c.contextUsage({ estimate: true }), 10000, 'the estimate');
      await withTimeout(c.contextUsage(), 10000, 'the full count');
      eq(fake.asked.map((r) => r.detail === undefined ? 'none' : r.detail), ['summary', 'none'], "an estimate asks for the summary, the full count for the program's default");
      eq([u.maxTokens, u.totalTokens, u.percentage, u.autoCompactAt], [400000, 19900, 5, 367000],
        'the lowered window is the one the share is of, as the panel counts it, and the point where the program compacts');
      eq(u.categories.map((x) => [x.id, x.kind, x.tokens]), [
        ['system_prompt', 'used', 2400], ['system_tools', 'used', 9700], ['system_tools_deferred', 'deferred', 15000], ['skills', 'used', 2800],
        ['messages', 'used', 5000], ['free_space', 'free', 347100], ['autocompact_buffer', 'buffer', 33000]],
      'each category in the program\'s order with its kind, free space less by what the lowered window leaves out');
      eq(u.memoryFiles, [{ path: '/home/someone/.claude/CLAUDE.md', type: 'User', tokens: 300 }, { path: '/w/CLAUDE.md', type: 'Project', tokens: 900 }], 'the memory files');
      eq(u.agents, [{ name: 'reviewer', tokens: 120 }], 'the custom agents by their type');
      eq(u.model, 'claude-fake-1', 'and the model the program counts for');

      /* As the page has it: the head's share of the model's window, the ring's of where the program compacts. */
      const ev = {
        type: 'context', used: u.totalTokens, window: u.maxTokens, autoCompactAt: u.autoCompactAt, model: u.model,
        categories: u.categories.filter((x) => x.kind !== 'deferred').map((x) => ({ label: x.name, tokens: x.tokens, ...(x.kind === 'free' ? { free: true } : {}) })),
      };
      const h = VM.head(VM.reduceAll([{ type: 'ui.model', model: { id: 'claude-fake-1', name: 'Fake 1', contextWindow: 1000000 } },
        { type: 'usage', input: 3, cacheRead: 18000, cacheWrite: 1885, output: 12, contextUsed: 19900 }, ev], VM.initialState(), 1));
      eq([h.contextPct, U.ringShare(h), U.ringName(U.ringShare(h)), U.remainingLine(h), U.usageView(h).figures],
        [2, 5, '5% context used. Opens the context breakdown', '95% of context remaining until auto-compact.', '19.9k / 400k tokens (5%)'],
        'the ring, its name and its box say the share of where the program compacts, the dialog the count of its window');
    } finally { c.dispose(); }
  }

  /* With auto-compact off the program names no point; a program that fails to answer gives nothing. */
  {
    let n = 0;
    const fake = scripted(() => (n++ === 0 ? { ...LOWERED, autoWindowAhead: undefined, isAutoCompactEnabled: false } : { error: 'get_context_usage is not supported in this context' }));
    const c = conversation(fake);
    try {
      await withTimeout(c.start(), 10000, 'the start');
      const off = await withTimeout(c.contextUsage({ estimate: true }), 10000, 'the answer');
      eq([off.maxTokens, off.percentage, off.autoCompactAt, off.categories.find((x) => x.kind === 'free').tokens], [1000000, 2, 0, 947100],
        'auto-compact off: no point, and the model\'s window as the program gives it');
      const none = await withTimeout(c.contextUsage({ estimate: true }), 10000, 'the refusal');
      eq(none, null, 'a program that refuses the request gives nothing, and says no more');
    } finally { c.dispose(); }
  }
  if (typeof ok !== 'function' || typeof bad !== 'function') throw new Error('the harness has no ok or bad');
};
