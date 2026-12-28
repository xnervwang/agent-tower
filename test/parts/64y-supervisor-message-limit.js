// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notice that two conversations reached their limit of messages in ten minutes (src/supervisors/notices.js `limit`,
 * from the refusal records of src/messages.js): the lead of either conversation is notified once for each record, and a
 * lead of both once; an observer is not notified, nor is anyone for a pair no supervisor leads; a led pair's next
 * record, ten minutes later, is notified again.
 */
const path = require('path');

const SUP = '64eeeeee-0000-4000-8000-000000000201', SUP2 = 'codex:sup-two', OBS = '64eeeeee-0000-4000-8000-000000000203';
const M = '64eeeeee-0000-4000-8000-000000000204', N = '64eeeeee-0000-4000-8000-000000000205', X = 'codex:x1';

module.exports = async ({ eq, tmp, root }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const messages = require(path.join(root, 'src', 'messages.js'));
  const W = messages.WINDOW_MS;
  let clock = Date.UTC(2026, 11, 18, 10, 0, 0);
  const start = clock;
  const dir = tmp('sup-limit'), home = tmp('sup-limit-home');
  const rows = [{ key: SUP, title: 'Day lead', activity: 'stopped', running: true, open: true },
    { key: SUP2, title: 'Codex lead', activity: 'stopped', running: true, open: true },
    { key: OBS, title: 'Night watch', activity: 'stopped', running: true, open: true },
    { key: M, title: 'Main', activity: 'working', running: true, open: true },
    { key: N, title: 'Notes', activity: 'working', running: true, open: true },
    { key: X, title: 'Codex one', activity: 'working', running: true, open: true }];
  const sent = [];
  const svc = service.create({ dir, pid: process.pid, now: () => clock, sessions: () => rows, actsFor: () => true, limits: () => messages.limitNotices(home), noticeBatchMs: 0,
    deliver: async (k, text) => { sent.push([k, text]); return { outcome: 'submitted', reason: '' }; }, confirm: async () => true });
  const step = async (ms) => { clock += ms; await svc.pass(); };
  const CM = `claude-code:${M}`, CN = `claude-code:${N}`;
  /* Sends `n` messages between keys a and b at the clock's time, the last ones refused once the pair is at its limit. */
  const burst = async (a, b, n, titles) => { const out = []; for (let i = 0; i < n; i++) out.push((await messages.countMessage(home, a, b, clock, titles)).counted); return out; };
  const limitLines = (k) => sent.filter(([to]) => to === k).flatMap(([, t]) => t.split('\n').filter((l) => /have sent each other/.test(l)));
  try {
    table.setManaged(SUP, [M, N], { [M]: 'Main', [N]: 'Notes' }, { dir, title: 'Day lead', now: clock });
    table.setManaged(SUP2, [X], { [X]: 'Codex one' }, { dir, title: 'Codex lead', now: clock });
    await step(1000);
    table.setManaged(OBS, [M], { [M]: 'Main' }, { dir, title: 'Night watch', now: clock });
    await step(1000);
    eq([table.state(dir).leads[M].lead, table.state(dir).leads[X].lead], [SUP, SUP2], 'Day lead leads Main, Codex lead leads Codex one, and Night watch only observes Main');
    await messages.writeMax(home, 2);
    await step(61000);
    const before = sent.length;

    eq(await burst(CM, X, 3, { [CM]: 'Main', [X]: 'Codex one' }), [true, true, false], 'Main and Codex one send each other two messages and the third is refused');
    eq(await burst('codex:z1', 'codex:z2', 3, {}), [true, true, false], 'a pair that no supervisor leads is refused the same way');
    await step(3000);
    const at = clockOf(clock - 3000), until = clockOf(clock - 3000 + W);
    eq([limitLines(SUP), limitLines(SUP2), limitLines(OBS)], [
      [`- "Main" (${M}) and "Codex one" (${X}) have sent each other 2 messages in the last 10 minutes, the most the agentTower.messages.maxPerTenMinutes setting `
        + `allows, and Agent Tower refused the next one, from "Main", at ${at}. They can message each other again from ${until}, in about 10 minutes.`],
      [`- "Codex one" (${X}) and "Main" (${M}) have sent each other 2 messages in the last 10 minutes, the most the agentTower.messages.maxPerTenMinutes setting `
        + `allows, and Agent Tower refused the next one, from "Main", at ${at}. They can message each other again from ${until}, in about 10 minutes.`],
      []],
    'each of the two leads gets one notice naming both conversations, the count, who was refused and when they can message each other again; the observer gets none');
    eq(sent.slice(before).every(([k]) => k === SUP || k === SUP2) && sent.slice(before).length === 2, true, 'and nobody is told of the pair no supervisor leads');

    eq(await burst(X, CM, 1), [false], 'a minute later the next message between them is refused again');
    await step(61000);
    await step(61000);
    eq([limitLines(SUP).length, limitLines(SUP2).length], [1, 1], 'within ten minutes of the first refusal neither lead is told again');

    clock = start + 2 * 60e3 + 3000 + W + 1000;
    eq(await burst(CM, X, 3), [true, true, false], 'ten minutes on they can message each other again, and reach the limit again');
    await step(61000);
    eq([limitLines(SUP).length, limitLines(SUP2).length], [2, 2], 'each lead is notified again of that refusal, ten minutes after the first');

    const both = sent.length;
    eq(await burst(CM, CN, 3, { [CM]: 'Main', [CN]: 'Notes' }), [true, true, false], 'two conversations with the same lead reach the limit');
    await step(61000);
    const toBoth = sent.slice(both);
    eq([toBoth.map(([k]) => k), toBoth.flatMap(([, t]) => t.split('\n').filter((l) => /have sent each other/.test(l))).length], [[SUP], 1],
      'their lead gets one line about the two');
  } finally { svc.dispose(); }

  function clockOf(ms) { return new Date(ms).toISOString().slice(11, 16) + ' UTC'; }
};
