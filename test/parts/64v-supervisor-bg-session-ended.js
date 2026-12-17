// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A lead hears of a `claude --bg` session its conversation started that ended without finishing, as Claude Code Plus
 * tells it: the conversation host follows the sessions in the conversations' events (src/supervisors/turn-ends.js) and
 * gives them to the notices as the row's `endedWork`; one the conversation stopped itself, one that finished and one
 * already ended when first heard of are not told. A conversation that ran a turn while its background work was counted
 * running, as for the engine's own notice of that work, is not said to have run no turn since the work ended.
 */
const path = require('path');

const M = '64000000-0000-4000-8000-0000000000f1', SUP = '64000000-0000-4000-8000-0000000000f2';

module.exports = async ({ eq, tmp, root }) => {
  const { createTurnEnds } = require(path.join(root, 'src', 'supervisors', 'turn-ends.js'));
  const notices = require(path.join(root, 'src', 'supervisors', 'notices.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));

  /* The sessions as the events give them. */
  const listeners = new Set();
  const ends = createTurnEnds({ onEvent: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, now: () => 5000 });
  const emit = (ev) => { for (const fn of listeners) fn({ key: 'k1', ev }); };
  const bgEv = (id, status, outcome, title) => Object.assign({ type: 'background', kind: 'session', id, title, status }, outcome ? { outcome } : {});
  const annotated = () => ends.annotate([{ sourceId: 's', sessionId: 'x' }], () => 'k1')[0].endedWork;
  emit(bgEv('8ad5c2bf', 'running', '', 'sleep-900'));
  emit(bgEv('8ad5c2bf', 'done', 'stopped', 'sleep-900'));
  eq(annotated(), [{ key: 'job:8ad5c2bf', running: false, why: 'background session "sleep-900" (8ad5c2bf) ended without finishing: its state is stopped' }],
    'a session another program stopped is a session that ended without finishing, in Claude Code Plus\'s words');
  emit({ type: 'toolCall', name: 'Bash', input: { command: 'claude stop 6bc98583' } });
  emit(bgEv('6bc98583', 'running', '', 'own'));
  emit(bgEv('6bc98583', 'done', 'stopped', 'own'));
  emit(bgEv('1a2b3c4d', 'running', '', 'fine'));
  emit(bgEv('1a2b3c4d', 'done', 'done', 'fine'));
  emit(bgEv('0f0f0f0f', 'done', 'failed', 'replayed'));
  emit(bgEv('9e9e9e9e', 'running', '', ''));
  emit(bgEv('9e9e9e9e', 'done', 'died', ''));
  eq(annotated().map((w) => w.why), ['background session "sleep-900" (8ad5c2bf) ended without finishing: its state is stopped',
    'background session (9e9e9e9e) ended without finishing: its process is gone'],
  'not one it stopped itself, one that finished or one already ended when first heard of; one whose process went is');
  ends.dispose();

  /* The notices a lead gets of it. */
  let clock = 1.8e12;
  const dir = tmp('sup-bg-ended');
  const sent = [];
  const row = { key: M, title: 'Night build', activity: 'working', running: true, open: true, lastActiveAt: clock, endedAt: 0 };
  const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, row];
  const svc = notices.create({ dir, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP, started: () => ({ s: SUP, at: clock - 1000 }),
    send: async (k, text) => { sent.push([k, text]); return true; } });
  const step = async (ms) => { clock += ms; await svc.pass(); };
  const told = () => sent.filter(([k]) => k === SUP).map(([, t]) => t).join('\n');
  table.setManaged(SUP, [M], { [M]: 'Night build' }, { dir, title: 'Lead', now: clock });
  await step(0);
  await step(3000);
  /* Its turn ends with a --bg session left running. */
  row.activity = 'background'; row.endedAt = clock + 1000;
  await step(3000); await step(3000); await step(61000);
  /* The session is stopped by another program; the engine tells the conversation, which runs a short turn the passes
     do not see, and then it is idle. */
  row.endedWork = [{ key: 'job:8ad5c2bf', running: false, why: 'background session "sleep-900" (8ad5c2bf) ended without finishing: its state is stopped' }];
  row.endedAt = clock + 1500;
  await step(3000);
  row.activity = 'stopped';
  await step(3000); await step(3000); await step(61000); await step(61000);
  eq((told().match(/its background session "sleep-900" \(8ad5c2bf\) ended without finishing: its state is stopped\./g) || []).length, 1,
    'the lead is told once of the session that ended without finishing');
  eq(/has not seen how that work ended/.test(told()), false, 'nor told the conversation ran no turn since, when it ran one');

  /* Without a turn meanwhile it is still told the work's end went unseen. */
  row.activity = 'background'; row.endedAt = clock + 1000;
  await step(3000); await step(3000); await step(61000);
  row.activity = 'stopped';
  await step(3000); await step(3000); await step(61000);
  eq(/has not seen how that work ended/.test(told()), true, 'one that ran no turn after its background work ended is still told so');
};
