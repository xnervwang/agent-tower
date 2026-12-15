// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation shows as Codex's own panel shows it, against the stand-in app-server with
 * test/fake-codex/cmp.js: a command approval always offers Deny, which Codex's panel sends as decline whether or not
 * Codex lists it (Codex takes it), beside the answers Codex lists; the command it asks about is the one inside the
 * shell's line, as Codex parsed it; the information box names the model with the effort of the conversation's last
 * turn when Codex gives no effort for that model; and its work plan row says how often the plan was injected.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'cmp.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const page = require(path.join(dir, 'page-info.js'));
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const answerOf = (evs) => { const t = evs.filter((e) => e.type === 'text').map((e) => e.delta).join(''); try { return JSON.parse(t); } catch (_) { return t; } };
  const ask = async (conv, text) => {
    const evs = [];
    conv.on((ev) => evs.push(ev));
    const end = conv.send(text);
    await until(() => evs.some((e) => e.type === 'permission') || evs.some((e) => e.type === 'turnEnd'));
    return { evs, end, ev: evs.find((e) => e.type === 'permission') };
  };

  const rollout = path.join(tmp('codex-cmp-rollout'), 'rollout.jsonl');
  const thread = '01a2c3c3-0000-7000-8000-000000000001';
  fs.writeFileSync(rollout, [
    { type: 'session_meta', payload: { id: thread } },
    { type: 'turn_context', payload: { turn_id: 't1', model: 'gpt-unlisted', effort: 'high' } },
    { type: 'turn_context', payload: { turn_id: 't2', model: 'gpt-unlisted', effort: 'ultra' } },
    { type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: "This conversation's work plan (1 doing). Only open rows are shown." }] } },
  ].map((r) => JSON.stringify(r)).join('\n') + '\n');
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_CMP_THREAD: thread, FAKE_CODEX_CMP_ROLLOUT: rollout } }], env: process.env });
  try {
    const conv = await engine.createSession('/w');
    await section('a command approval Codex lists without decline', async () => {
      const { evs, end, ev } = await ask(conv, 'run-listed');
      eq((ev.request.choices || []).map((c) => [c.id, c.label]),
        [['accept', 'Allow once'], ['acceptWithExecpolicyAmendment', 'Allow similar commands'], ['decline', 'Deny'], ['cancel', 'Deny and stop the turn']],
        'it offers Deny beside the answers Codex lists, as Codex\'s panel does');
      eq([ev.request.command, ev.request.summary], ['touch /out.txt', 'touch /out.txt'], 'and names the command inside the shell\'s line, as Codex parsed it');
      conv.respondPermission(ev.requestId, 'decline');
      await end;
      eq([answerOf(evs).decision, (evs.find((e) => e.type === 'permissionSettled') || {}).decision], ['decline', 'deny'], 'Deny is sent as decline');
    });
    await section('a command approval whose line runs two commands', async () => {
      const { end, ev } = await ask(conv, 'run-two');
      eq(ev.request.command, 'cat a.txt && wc -l a.txt', 'the commands Codex parsed are joined as Codex\'s panel joins them');
      eq((ev.request.choices || []).map((c) => c.id), ['accept', 'decline', 'cancel'], 'and Deny goes before Deny and stop the turn');
      conv.respondPermission(ev.requestId, 'accept');
      await end;
    });
    await section('a command approval that lists decline', async () => {
      const { end, ev } = await ask(conv, 'run-declines');
      eq([(ev.request.choices || []).map((c) => c.id), ev.request.command], [['accept', 'decline', 'cancel'], 'make test'],
        'Deny is offered once, Deny and stop the turn after it whatever Codex lists, and a command without commandActions keeps its line');
      conv.respondPermission(ev.requestId, 'decline');
      await end;
    });
    conv.dispose();

    await section('the information box of a conversation on a model Codex gives no effort for', async () => {
      const opened = await engine.session(thread);
      const rows = await opened.info();
      eq((rows.find((r) => r.label === 'Model') || {}).value, 'gpt-unlisted ultra', 'the model row names the effort of the conversation\'s last turn');
      eq(((rows.find((r) => r.label === 'Work plan') || {}).value || '').startsWith('injected 1 time since the conversation began'), true,
        'and the work plan row says how often the plan was injected');
      opened.dispose();
    });
    await section('the work plan line', async () => {
      eq(page.planLine({ count: 2, chars: 800, sinceCompaction: true, whole: true }, 2000),
        'injected 2 times since the last compaction: 800 characters, about 200 tokens, 10% of the 2,000 in context', 'its words');
    });
  } finally { await engine.dispose(); }
};
