// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex sub-agent the log knows no spawning call for, one Codex reports only by its activity, that ran no step: its
 * row is the shared Agent row, like a sub-agent's under its spawning call. Agent and the sub-agent's name, Finished at
 * its end and the button that opens its conversation on the row. Like any call's row, it has no Subagent label and no
 * line of times over it. Clicking the row opens its box, which says how the sub-agent ended, with no line of its start
 * and end times (the row's end has how long it took; chat.css .tool.tl > .meta and .child.ended > .child-time).
 */
const CTR = require('./cx-timeline-rows');

const post = (chat, v) => chat.evaluate((x) => window.postMessage({ type: 'reset', items: x.items, head: x.head, now: Date.now() }, '*'), v);
const closeTab = (call, uri) => call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.toString() === arg);
  if (t) await vscode.window.tabGroups.close(t); return !!t;`, uri).catch(() => false);

/* The sub-agent's row as drawn: its head's words, the time line over it, whether a Subagent label shows, the button,
   and its box. */
function readRow() {
  const row = document.querySelector('#log .tool.subagent');
  if (!row) return null;
  const vis = (n) => !!n && !n.hidden && n.getClientRects().length > 0 && n.getBoundingClientRect().height > 0;
  const head = row.querySelector(':scope > .tool-head');
  const meta = row.querySelector(':scope > .meta');
  const box = row.querySelector(':scope > .child');
  const b = row.querySelector('.cx-child-open');
  const labels = [...row.querySelectorAll('.child-label')].filter(vis);
  const end = box && box.querySelector('.child-end');
  return {
    head: !!head && vis(head),
    name: head ? head.querySelector('.tool-name').textContent : '',
    summary: head ? head.querySelector('.tool-summary').textContent : '',
    state: head ? head.querySelector('.tool-state').textContent : '',
    /* The times box stays, with zero height, because the line down the turn's steps is drawn from it. */
    metaShown: !!meta && vis(meta),
    metaHeight: meta ? Math.round(meta.getBoundingClientRect().height * 10) / 10 : null,
    label: labels.length,
    button: !!b && vis(b) && !!head && head.contains(b) ? b.title : '',
    boxShown: vis(box),
    boxTime: box && vis(box.querySelector('.child-time')) ? box.querySelector('.child-time').textContent : '',
    boxEnd: vis(end) ? end.textContent.trim() : '',
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { call, check, shot, until } = t;
  const opened = await CTR.codexPage(t);
  if (!check(!!opened, 'a Codex page opens on the stand-in app-server, for a sub-agent with no spawning call')) { await CTR.dropStandIn(call); return; }
  const { chat } = opened;
  try {
    const now = Date.now();
    const at = (sec) => now - 60000 + sec * 1000;
    await post(chat, CTR.viewOf([
      { type: 'userMessage', text: 'Spawn one subagent that replies SUBX-DONE without using tools, then reply DONE.', at: at(1) },
      { type: 'turnStart', turnId: 'sr1', at: at(1) },
      { type: 'subagent', childId: 'sr-subx', title: 'Subx', status: 'running', at: at(2) },
      { type: 'subagent', childId: 'sr-subx', title: 'Subx', status: 'done', at: at(3) },
      { type: 'text', delta: 'DONE', at: at(4) },
      { type: 'turnEnd', turnId: 'sr1', reason: 'endTurn', at: at(5) },
    ], now));
    const row = await until(() => chat.evaluate(readRow).then((r) => (r && r.head && r.state ? r : null)), 10000) || await chat.evaluate(readRow);
    check(!!row && row.head && row.name === 'Agent' && row.summary === 'Subx' && row.state === 'Finished' && row.label === 0,
      'a sub-agent with no spawning call and no steps is the shared Agent row: Agent, its name and Finished, with no Subagent label', row);
    check(!!row && !row.metaShown, 'no line of times over the row, as over any call\'s row', row && { metaShown: row.metaShown, metaHeight: row.metaHeight });
    check(!!row && row.button === 'Open Subx in a tab', "the button that opens its conversation is on the row", row && row.button);
    check(!!row && !row.boxShown, 'its box is closed until the row is clicked', row && row.boxShown);
    await chat.click('#log .tool.subagent > .tool-head', { position: { x: 10, y: 6 }, timeout: 5000 }).catch(() => {});
    const open = await until(() => chat.evaluate(readRow).then((r) => (r && r.boxShown ? r : null)), 5000) || await chat.evaluate(readRow);
    check(!!open && open.boxShown && open.boxTime === '' && /Finished/.test(open.boxEnd),
      'clicking the row opens its box, which says how it ended, with no line of its start and end times', open && { boxShown: open.boxShown, boxTime: open.boxTime, boxEnd: open.boxEnd });
    await CTR.pointerAway(chat);
    await shot('cx-subrow-open', { features: ['codex-subagent-agent-row'], part: '#workbench\\.parts\\.editor',
      expect: 'A Codex conversation: the message "Spawn one subagent that replies SUBX-DONE without using tools, then reply DONE.", under it a row with a dot at its left, the words Agent and Subx and Finished at its end, and a small flower-shaped button, with no line of times over it; under the row a box with a line saying Finished and no start and end time; then the reply DONE. No Subagent label anywhere.' });
  } finally {
    await closeTab(call, opened.uri);
    await CTR.dropStandIn(call);
  }
}

module.exports = { run, readRow };
