// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation no chat page shows, running in the conversation host, whose background work ended
 * (src/supervisors/notices.js `unwoken`): the host tells it of that end in a turn of its own, at the latest after the
 * longest wait of each engine's notice (a reading of the processes, the batch, the settling after a turn), and that is
 * within UNWOKEN_GRACE_MS, so the lead is not told the conversation has not seen how its work ended. Without such a
 * turn the lead is told once the grace has passed.
 */
const path = require('path');

const M = '64000000-0000-4000-8000-0000000000f1', SUP = '64000000-0000-4000-8000-0000000000f2';
const UNSEEN = /has not seen how that work ended/;

module.exports = async ({ eq, tmp, root }) => {
  const notices = require(path.join(root, 'src', 'supervisors', 'notices.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const claude = require(path.join(root, 'src', 'engines', 'claude', 'notices.js'));
  const claudeLeft = require(path.join(root, 'src', 'engines', 'claude', 'left-running.js'));
  const codex = require(path.join(root, 'src', 'engines', 'codex', 'background.js'));
  const ocEnds = require(path.join(root, 'chat', 'src', 'host', 'detached-ends.js'));
  const ocScan = require(path.join(root, 'chat', 'src', 'host', 'detached.js'));
  const { SETTLE_MS } = require(path.join(root, 'chat', 'src', 'host', 'idle-turns.js'));

  /* The longest each engine takes from a command's end to the turn of its notice, with the conversation idle. */
  const latest = {
    claude: claudeLeft.RECHECK_MS + claude.BATCH_MAX_MS,
    codex: codex.LEFT_EVERY_MS + codex.BATCH_MAX_MS + codex.BATCH_MS,
    opencode: ocScan.RECHECK_MS + ocEnds.BATCH_MAX_MS + SETTLE_MS,
  };
  eq(Object.fromEntries(Object.entries(latest).map(([k, v]) => [k, v < notices.UNWOKEN_GRACE_MS])), { claude: true, codex: true, opencode: true },
    'each engine\'s notice of a detached command\'s end comes within the grace the lead waits before it is told');

  const lead = (name) => {
    let clock = 1.8e12;
    const dir = tmp(name);
    const sent = [];
    /* Running in the host, shown by no chat page. */
    const row = { key: M, title: 'Night build', activity: 'working', running: true, open: true, shown: false, lastActiveAt: clock, endedAt: 0 };
    const rows = [{ key: SUP, title: 'Lead', activity: 'stopped', running: true, open: true }, row];
    const svc = notices.create({ dir, now: () => clock, sessions: () => rows, actsFor: (k) => k === SUP, started: () => ({ s: SUP, at: 1.8e12 - 1000 }), batchMs: 0,
      send: async (k, text) => { sent.push([k, text, clock]); return true; } });
    table.setManaged(SUP, [M], { [M]: 'Night build' }, { dir, title: 'Lead', now: clock });
    return {
      row, step: async (ms) => { clock += ms; await svc.pass(); }, now: () => clock,
      told: () => sent.filter(([k]) => k === SUP).map(([, t]) => t).join('\n'), count: () => sent.length, last: () => (sent.length ? sent[sent.length - 1][1] : ''),
    };
  };
  const toBackground = async (l) => {
    await l.step(0); await l.step(3000);
    l.row.activity = 'background'; l.row.endedAt = l.now() + 1000;
    await l.step(3000); await l.step(3000);
  };

  for (const [engine, ms] of Object.entries(latest)) {
    const l = lead(`sup-unwoken-host-${engine}`);
    await toBackground(l);
    const before = l.count();
    l.row.activity = 'stopped';
    await l.step(3000);
    /* The host's notice of the end starts a turn as late as that engine's notice can come. */
    for (let left = ms - 3000; left > 0; left -= 10000) await l.step(Math.min(10000, left));
    l.row.activity = 'working';
    await l.step(20000);
    l.row.activity = 'stopped'; l.row.endedAt = l.now() + 500; l.row.lastActiveAt = l.now() + 500;
    await l.step(3000); await l.step(3000); await l.step(61000); await l.step(5 * 61000);
    eq([l.count(), UNSEEN.test(l.told())], [before, false], `${engine}: the host's notice woke the conversation within the grace, so the lead is not told it has not seen how its work ended`);
  }

  {
    const l = lead('sup-unwoken-host-none');
    await toBackground(l);
    l.row.activity = 'stopped';
    await l.step(3000); await l.step(3000); await l.step(5 * 61000); await l.step(3000);
    eq(UNSEEN.test(l.last()), true, 'with no turn after its work ended, the lead is told once the grace has passed');
  }
};
