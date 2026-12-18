// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The step corpus-list-time of test/vscode/chat/run.js, on the three windows of lib/corpus-windows.js: every window lists
 * every conversation of its folder in time.
 *
 * The three windows are reloaded together, as when VS Code starts again with them, and each one's Agent Tower session
 * list is read every two seconds for LIST_WAIT_MS (AGENT_TOWER_CORPUS_LIST_WAIT_MS sets another), each time its warning
 * lines (.sl-note.sl-warn) and its rows by agent.
 *
 * Passes when, in every window:
 *   - no warning line says "<agent> did not list its conversations in time" at any of those reads; and
 *   - where the corpus's manifest gives `listed` for the window's folder, the list reaches that many rows of each agent
 *     before the wait ends, which is every conversation of the folder, since Agent Tower lists them all; rows under
 *     Recently closed are not counted. OpenCode's count is left out where the run's OpenCode is the fake backend
 *     (AGENT_TOWER_CHAT_TEST_BACKEND), which does not read the corpus and lists none of its conversations.
 * The counts of every read are written to <out>/corpus-list-time.json, with the time each warning was first seen.
 *
 * A corpus smaller than the one that shows the warning passes the first part on code that has the problem too: the
 * size at which it appears is in the corpus's own report (c1's REPORT.md).
 */
const fs = require('fs');
const path = require('path');
const { listRows } = require('./corpus-windows');
const { listedIn } = require('../../lib/corpus');

const LIST_WAIT_MS = Number(process.env.AGENT_TOWER_CORPUS_LIST_WAIT_MS) > 0 ? Number(process.env.AGENT_TOWER_CORPUS_LIST_WAIT_MS) : 120000;
const IN_TIME = /did not list its conversations in time/;
/* The session list's source ids of the three agents (chat/src/host/engine-source.js, and the chat's OpenCode source). */
const AGENT_OF = { 'claude-code': 'claude', codex: 'codex', opencode: 'opencode', 'opencode-plus': 'opencode' };

/* What window `page`'s session list shows now: { warnings, counts: { claude, codex, opencode, other } }. */
async function look(t, w) {
  const rows = await listRows(t, w.page, w.call).catch(() => null);
  let warnings = [];
  for (const f of w.page.frames()) {
    try {
      const got = await f.evaluate(() => (document.querySelector('.sl-root .sl-new') ? [...document.querySelectorAll('.sl-note.sl-warn')].map((n) => n.textContent) : null));
      if (got) { warnings = got; break; }
    } catch (_) { /* not that frame */ }
  }
  const counts = { claude: 0, codex: 0, opencode: 0, other: 0 };
  for (const r of rows || []) if (r.section !== 'closed') counts[AGENT_OF[r.source] || 'other']++;
  return { rows: rows ? rows.length : null, warnings, counts };
}

/* t: run.js's corpus steps' fields, with `side` from lib/corpus-windows.js. */
async function run(t) {
  const { check, sleep, corpus, side } = t;
  if (!corpus) { t.note('corpus-list-time: no corpus given (--corpus or AGENT_TOWER_TEST_CORPUS); not run'); return; }
  if (!side || !side.a) { check(false, 'corpus-list-time: the windows of corpus-windows are open', 'corpus-windows gave none'); return; }
  const wins = [['A', side.a], ['B', side.b], ['C', side.c]].filter(([, w]) => w);
  const t0 = Date.now();
  await Promise.all(wins.map(([, w]) => w.reload().catch(() => null)));
  const seen = Object.fromEntries(wins.map(([k]) => [k, { first: null, warnings: [], last: null, reads: [] }]));
  /* The fake backend stands in for OpenCode and does not read the corpus's opencode.db. */
  const fake = !t.real;
  const counted = (v) => (v && fake ? Object.fromEntries(Object.entries(v).filter(([a]) => a !== 'opencode')) : v);
  const want = Object.fromEntries(wins.map(([k, w]) => [k, counted(listedIn(corpus, w.folder || t.folder))]));
  if (fake) t.note('corpus-list-time: OpenCode is the fake backend in this run, which does not read the corpus: its rows are not counted');
  while (Date.now() - t0 < LIST_WAIT_MS) {
    for (const [k, w] of wins) {
      const s = seen[k];
      const got = await look(t, w);
      s.last = got;
      s.reads.push({ at: Date.now() - t0, ...got });
      for (const x of got.warnings) if (IN_TIME.test(x) && !s.warnings.includes(x)) { s.warnings.push(x); if (s.first === null) s.first = Date.now() - t0; }
    }
    /* The whole wait is watched, because the warning returns whenever a list is read again late, not only the first time. */
    await sleep(2000);
  }
  fs.writeFileSync(path.join(t.out, 'corpus-list-time.json'), JSON.stringify({ waitMs: LIST_WAIT_MS, fakeOpenCode: fake, want, seen }, null, 2));
  for (const [k] of wins) {
    const s = seen[k];
    check(!s.warnings.length, `corpus-list-time: window ${k}'s session list says no agent "did not list its conversations in time" within ${Math.round(LIST_WAIT_MS / 1000)} s of a reload of all three windows`,
      { warnings: s.warnings, firstSeenMs: s.first, counts: s.last && s.last.counts });
    const w = want[k];
    if (w) {
      const c = (s.last && s.last.counts) || {};
      check(['claude', 'codex', 'opencode'].every((a) => !w[a] || c[a] >= w[a]), `corpus-list-time: window ${k}'s session list reaches the corpus's count for its folder`, { want: w, got: c });
    } else t.note(`corpus-list-time: window ${k}: the manifest gives no listed counts for its folder; rows at the end ${JSON.stringify(s.last && s.last.counts)}`);
  }
  await t.shot('corpus-list-time-01', { on: side.a.page, part: '#workbench\\.parts\\.sidebar', features: ['corpus-list-time'],
    expect: 'Window A\'s Agent Tower conversation list after a reload of all three windows, on the corpus home: rows of Claude Code conversations and no yellow line above them. Not: "Claude Code did not list its conversations in time", "Codex did not list its conversations in time".' });
}

module.exports = { run, look, IN_TIME };
