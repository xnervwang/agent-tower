// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line that ends every notice and hand-off Agent Tower sends (chat/src/notices.js NOTICE_END). Claude Code gives the
 * model the messages still waiting when a turn ends as one message, a notice and then what the user typed with nothing
 * between them; the line says where the notice stops. Here: the notices the supervisors service sends end with it once;
 * a chat page draws a notice without it, and a history record of a notice with the user's words after it as the notice
 * and then the user's message; the shared Python reads the user's words after it (peeking.py user_said) and does not
 * take such a turn for one a notice began (plan_common.py steward_notice).
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const SUP = S(1), M = S(2);

module.exports = async ({ eq, note, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const notices = require(path.join(root, 'chat', 'src', 'notices.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { NOTICE_END, withEnd, splitEnd } = notices;
  const NOTICE = 'Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n'
    + `- "Docs pass" (${M}) finished its turn.`;
  const SAID = 'Pass "run the tests again" on to Docs pass. I agree to this step.';

  eq([withEnd(NOTICE), withEnd(withEnd(NOTICE)), splitEnd(`${withEnd(NOTICE)}\n\n${SAID}`), splitEnd(NOTICE)],
    [`${NOTICE}\n${NOTICE_END}`, `${NOTICE}\n${NOTICE_END}`, [NOTICE, SAID], [NOTICE, '']],
    'a notice gets the end line once, and a text is split at it into the notice and what came after');

  /* ── What the supervisors service sends ── */
  {
    let clock = 1e12;
    const dir = tmp('sup-notice-end');
    const delivered = [];
    let sessions = [];
    const add = (key, over = {}) => { sessions = sessions.filter((c) => c.key !== key).concat([Object.assign({ key, title: key, activity: 'stopped', open: true, running: true }, over)]); };
    const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => sessions, actsFor: (k) => k === SUP,
      deliver: async (k, text) => { delivered.push([k, text]); return { outcome: 'submitted', reason: '' }; },
      rename: async () => ({ outcome: 'done', reason: '' }), close: async () => ({ outcome: 'closed', reason: '' }),
      resume: async () => ({ outcome: 'opened', reason: '', opened: true }), open: async () => ({ outcome: 'submitted', reason: '' }),
      setModel: async () => ({ outcome: 'set', reason: '' }), draft: async () => ({ outcome: 'drafted', reason: '' }), archive: async () => [],
      confirm: async () => true });
    add(SUP, { title: 'Default supervisor' }); add(M, { title: 'Docs pass' });
    table.setManaged(SUP, [M], { [M]: 'Docs pass' }, { dir, title: 'Default supervisor', now: 1 });
    await svc.pass();
    clock += 61000;
    add(M, { title: 'Docs pass', activity: 'waiting', waitingFor: { kind: 'question' } });
    await svc.pass(); clock += 3000; await svc.pass();
    await svc.tell(SUP, 'a test line.');
    await svc.send(M, withEnd('Agent Tower notice, not a message from the user: a test line.'));
    const texts = delivered.map(([, t]) => t);
    const ends = texts.map((t) => t.endsWith(`\n${NOTICE_END}`) && t.indexOf(NOTICE_END) === t.length - NOTICE_END.length);
    eq([texts.length >= 3, ends.every(Boolean), /is waiting for the user|has a question/.test(texts[0] || '')], [true, true, true],
      'a notice of a pass, a tell() and a send() each end with the end line, once');
    svc.dispose();
  }

  /* ── What a chat page draws ── */
  {
    const live = vm.reduceAll([{ type: 'userMessage', text: withEnd(NOTICE), messageId: 'n1', at: 1000 }], null, 2000);
    const row = live.items.find((i) => i.kind === 'aside');
    eq([live.items.length, row && row.raw.includes(NOTICE_END), row && row.text.includes(NOTICE_END)], [1, false, false],
      'a notice is drawn without its end line, folded or open');
    const joined = vm.reduceAll([{ type: 'userMessage', text: `${withEnd(NOTICE)}\n\n${SAID}`, messageId: 'u2', at: 1000 }], null, 2000);
    eq(joined.items.map((i) => [i.kind, i.kind === 'user' ? i.text : '', i.messageId || '']), [['aside', '', ''], ['user', SAID, 'u2']],
      'a history record of a notice with the user\'s words after it is drawn as the notice, then the user\'s message under its id');
    let busy = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 900 }], null, 2000);
    busy = vm.reduce(busy, { type: 'ui.queued', text: withEnd(NOTICE) }, 2000);
    const queued = busy.queued[0];
    busy = vm.reduce(busy, { type: 'userMessage', text: withEnd(NOTICE), messageId: 'n3', at: 1500 }, 2000);
    eq([queued && queued.text, busy.queued.length], [NOTICE, 0], 'a notice queued behind the turn shows without the end line, and its row goes when the turn takes it up');
  }

  /* ── The shared Python ── */
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the shared Python\'s reading of the end line was not checked'); return; }
  const hooks = path.join(root, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks');
  const transcript = path.join(tmp('notice-end-transcript'), 't.jsonl');
  const row = (texts, at) => JSON.stringify({ type: 'user', timestamp: at, message: { role: 'user', content: texts.map((text) => ({ type: 'text', text })) } });
  fs.writeFileSync(transcript, [
    row([withEnd(NOTICE)], '2026-01-15T09:00:00.000Z'),
    row([`${withEnd(NOTICE)}\n`, SAID], '2026-01-15T09:01:00.000Z'),
  ].join('\n') + '\n');
  const script = [
    'import json, sys', `sys.path.insert(0, ${JSON.stringify(hooks)})`, 'import peeking, plan_common',
    'n = sys.argv[2]',
    'print(json.dumps({"end": plan_common.NOTICE_END, "said": peeking.user_said(sys.argv[1]),',
    '  "alone": plan_common.steward_notice(n), "joined": plan_common.steward_notice(n + "\\n\\n" + sys.argv[3])}))',
  ].join('\n');
  const r = cp.spawnSync(python, ['-B', '-c', script, transcript, withEnd(NOTICE), SAID], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  let got = null;
  try { got = JSON.parse(r.stdout); } catch (_) { got = { error: (r.stderr || r.stdout || '').slice(-400) }; }
  eq([got.end === NOTICE_END, got.said, got.alone, got.joined], [true, [['2026-01-15 09:01:00', SAID]], true, false],
    'the Python has the same end line, steward-peek.py --said finds the user\'s words after a notice, and a turn they began is not a notice\'s');
};
