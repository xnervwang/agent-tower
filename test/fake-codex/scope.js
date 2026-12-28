// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answers for test/vscode/chat/lib/cx-scope.js, loaded through FAKE_CODEX_EXTRA:
 *
 *   thread/start    numbers its threads after the process's own id, so that the stand-ins of two windows started with
 *                   the same settings never give two conversations the same id
 *   turn/start      saves the message's words for its thread in the JSON file named by FAKE_SCOPE_STATE, and leaves
 *                   the turn to the stand-in's own turn/start
 *   collaborationMode/list   Codex's two presets, Plan and Default, which give a conversation plan mode
 *   thread/resume   for a thread saved there, one turn per saved message, each answered with a reply of REPLY_LINES
 *                   lines that is the same every time it is read, so that a page drawn again after a reload has the same
 *                   rows
 */
const fs = require('fs');
/* The model provider the stand-in reports for a conversation (thread-provider.js). */
const PROVIDER = require('./thread-provider');

const ASKING = Object.freeze({ approvalPolicy: 'on-request', sandbox: { type: 'readOnly', networkAccess: false } });
const REPLY_LINES = 14;
const stateFile = process.env.FAKE_SCOPE_STATE || '';
let n = 0;

const read = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch (_) { return {}; } };
/* Written whole through a file beside it: a reader, a test or another stand-in, finds the old content or the new. */
const write = (s) => { if (stateFile) { const tmp = `${stateFile}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(s)); fs.renameSync(tmp, stateFile); } };
const textOf = (params) => ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';

function handle(method, params, fake) {
  if (method === 'thread/start') {
    const own = (process.pid % 0x10000).toString(16).padStart(4, '0');
    const t = fake.thread(`01a2${own}-0000-7000-8000-${String(++n).padStart(12, '0')}`, params.cwd || '/w');
    fake.threads.set(t.id, t);
    const s = read();
    s[t.id] = { cwd: t.cwd, texts: [] };
    write(s);
    fake.reply({ thread: t, model: params.model || 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium', ...ASKING });
    return true;
  }
  if (method === 'collaborationMode/list') {
    fake.reply({ data: [{ name: 'Plan', mode: 'plan', model: null, reasoning_effort: 'medium' }, { name: 'Default', mode: 'default', model: null, reasoning_effort: null }] });
    return true;
  }
  if (method === 'turn/start') {
    const s = read();
    const text = textOf(params);
    if (s[params.threadId] && text) { s[params.threadId].texts.push(text); write(s); }
    return false;
  }
  if (method === 'thread/resume') {
    const kept = read()[params.threadId];
    if (!kept || !kept.texts.length) return false;
    const turns = kept.texts.map((text, i) => ({ id: `t${i}`, status: 'completed', startedAt: 1797000000 + i * 60, completedAt: 1797000030 + i * 60, error: null,
      items: [{ type: 'userMessage', id: `u${i}`, content: [{ type: 'text', text, text_elements: [] }] },
        { type: 'agentMessage', id: `a${i}`, text: Array.from({ length: REPLY_LINES }, (_, k) => `Line ${k + 1} of the answer to ${text}.`).join('\n\n') }] }));
    const t = fake.thread(params.threadId, kept.cwd || '/w', turns);
    fake.threads.set(t.id, t);
    fake.reply({ thread: params.excludeTurns ? { ...t, turns: [] } : t, model: 'gpt-test', modelProvider: PROVIDER, reasoningEffort: 'medium', ...ASKING });
    return true;
  }
  return false;
}

module.exports = { handle };
