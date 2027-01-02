// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A subagent's requests turned down on a Claude Code page, as Claude Code's panel answers them, for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-sub-deny.js, on the profile of
 * lib/t7-bg-kit.js, with its log of the answers it got): a subagent in the foreground reads a file, then asks to run a
 * command and, after that, to edit a file, each request naming the subagent.
 *   - No on the command's card: the program gets the panel's words for a subagent's refused call and is not asked to
 *     interrupt, and the subagent goes on to the edit's card;
 *   - Esc on the edit's card: the same, with byEscape; the subagent hands back its report and the turn ends with the
 *     model's reply, with no Interrupted row;
 *   - under the Agent row, the boxes of the two refused calls: none of the program's sentence for a refused call;
 *   - in the agent map, the subagent's tool calls: the command and the edit each end Declined, each named as the
 *     panel names the call: a file by its name alone, a command by its description.
 * The channel setting and the tab are put back as they were.
 */
const MAP_DIALOG = require('./map-dialog');
const kit = require('./t7-bg-kit');
const C = require('./t2-cards');
const fs = require('fs');
const path = require('path');
const { pointerAway } = require('./pointer-away');
const { RUN } = require('../helper/stand-in-turns/claude-sub-deny');

const MESSAGE = '[turn:claude-sub-deny] Tidy the build.';
const BOX = '#log .permission:not(.settled) input.perm-deny';
/* What Claude Code's panel sends the program when the user turns down a subagent's request without giving a reason. */
const REFUSED = 'Permission for this tool use was denied. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). Try a different approach or report the limitation to complete your task.';

/* In the page: its status, the waiting cards' titles, the Interrupted rows, the end of the log, and the agent map's
   subagent details with its tool calls. */
function read() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const cards = [...document.querySelectorAll('#log .permission:not(.settled)')].filter(shown).map((c) => text(c.querySelector('.perm-title')));
  const bg = document.getElementById('background');
  const dlg = bg ? bg.querySelector('.map-dialog') : null;
  const sub = dlg ? dlg.querySelector('.map-sub:not(.map-me-detail):not(.map-task-detail)') : null;
  const calls = sub ? [...sub.querySelectorAll('.map-calls > li')].map((li) => ({ end: li.dataset.end || '', words: text(li.querySelector('.map-tool-words')),
    name: text(li.querySelector('.map-tool-name')), said: text(li.querySelector('.map-tool-end')) })) : [];
  /* Whether the program's sentence for a subagent's refused call shows in the log, as the boxes of its calls would. */
  const said = ((document.getElementById('log') || {}).textContent || '').includes('Permission for this tool use was denied');
  return { status: document.body.dataset.status || '', cards, interrupted: document.querySelectorAll('#log .interrupted-row').length,
    log: text(document.getElementById('log')).slice(-400), open: !!bg && bg.open, view: dlg ? (sub ? 'sub' : 'list') : '', calls, said };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, check, shot, until, folder } = t;
  C.putFiles(folder, { [RUN.read]: RUN.notes, [RUN.edit.file]: RUN.edit.before });
  const c = await kit.conversation(t, 'sub-deny');
  if (!c) return;
  const now = () => c.f.evaluate(read);
  const when = (ok, ms = 20000) => until(async () => { const r = await now().catch(() => null); return r && ok(r) ? r : null; }, ms, 200);
  const log = path.join(c.gates, 'stand-in.jsonl');
  const answers = () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.answered !== undefined).map((x) => x.answered); } catch (_) { return []; } };
  try {
    check(await c.send(MESSAGE), 'the message goes to the stand-in program', await now());

    // SD1. No on the subagent's command card.
    const bash = await when((r) => r.cards.length === 1, 30000);
    if (!check(!!bash, 'a card asks to run the subagent\'s command', await now())) return;
    await C.tap(c.f, '#log .permission:not(.settled) button[data-decision="deny"]');
    const edit = await when((r) => r.cards.length === 1 && /config\.js/.test(r.cards[0]), 20000);
    const no = answers();
    check(no.length >= 1 && no[0].behavior === 'deny' && no[0].message === REFUSED && no[0].interrupt === false && no[0].decisionClassification === 'user_reject' && no[0].byEscape === undefined,
      'No on a subagent\'s card: the program gets the panel\'s words for a subagent\'s refused call and is not told to interrupt', no[0]);
    check(!!edit, 'after No, a card for the subagent\'s edit appears', await now());
    if (!edit) return;

    // SD2. Esc in the edit's card: the same answer, with byEscape; the subagent hands back and the turn ends normally.
    await C.tap(c.f, BOX);
    await page.keyboard.press('Escape');
    const ended = await when((r) => r.status === 'idle' && r.log.includes(RUN.closing) && !r.cards.length, 30000);
    const esc = answers()[1];
    check(!!esc && esc.behavior === 'deny' && esc.message === REFUSED && esc.interrupt === false && esc.byEscape === true && esc.decisionClassification === 'user_reject',
      'Esc on a subagent\'s card: the program is told the same, with byEscape, and not to interrupt', esc);
    check(!!ended && ended.interrupted === 0, 'the subagent hands back its report and the turn ends with the model\'s reply, with no Interrupted row', ended || await now());
    check(!!ended && ended.said === false, 'the boxes of the subagent\'s two refused calls show nothing of the program\'s sentence for them, as Claude Code\'s panel shows such a result', ended ? ended.log : await now());
    await pointerAway(page, c.f, until);
    await shot('claude-sub-deny-01-ended', { features: ['claude-sub-deny'], part: kit.EDITOR,
      expect: `A Claude Code chat tab after a turn: the reply "${RUN.opening}", an Agent row "Agent ${RUN.agent.description}", then the reply "${RUN.closing}". Not: an "Interrupted" row, a card still waiting over the message box.` });

    // SD3. The agent map: the subagent's command and edit each end Declined.
    await MAP_DIALOG.open(c.f);
    await when((r) => r.open && r.view === 'list', 10000);
    await c.f.click(`#background .map-card.map-row:has(.map-name[data-full="${RUN.agent.description}"])`);
    const m = await when((r) => r.view === 'sub' && r.calls.length === 3, 10000);
    const ends = m ? m.calls.map((x) => x.end) : [];
    check(ends.join('|') === 'Done|Declined|Declined', 'in the agent map the subagent\'s read is Done, and its command and its edit, turned down on the page, Declined', m ? m.calls : await now());
    /* Each call named as the panel names it there, by the head of its row: a file by its name alone, a command by its
       description. */
    const names = m ? m.calls.map((x) => x.words) : [];
    const want = [`Read ${path.basename(RUN.read)}`, `Bash ${RUN.bash.description}`, `Edit ${path.basename(RUN.edit.file)}`];
    check(JSON.stringify(names) === JSON.stringify(want), `the calls are named as the panel names them: ${want.map((w) => `"${w}"`).join(', ')}, not by their whole paths or with their folders`, names);
    await shot('claude-sub-deny-02-map', { features: ['claude-sub-deny'], part: kit.EDITOR,
      expect: `A Claude Code chat tab with the Agent map showing the details of "${RUN.agent.description}": "Tool calls (3)" with "Read notes.md sub-deny", "Bash ${RUN.bash.description}" ending in a "Declined" pill and "Edit config.js sub-deny" ending in a "Declined" pill, each file's name in the link colour with no folder after it, as the Claude Code panel's details head a call (the chat's own rows name the folder "sub-deny" apart from their head). Not: "Failed" or "Stopped" on any line, a file's whole path.` });
    await c.f.click('#background .map-close').catch(() => {});
  } finally {
    await c.close();
  }
}

module.exports = { run, read };
