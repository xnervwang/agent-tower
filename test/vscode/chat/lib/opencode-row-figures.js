// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figures over an OpenCode page's rows of words and thinking, for test/vscode/chat/run.js, on the run's fake
 * backend (lib/opencode-turns.js), as a Claude Code page writes them (lib/claude-row-figures.js; chat/src/ui/
 * view-model.js rowFigures, chat/media/chat.js callFiguresInto and thoughtModelInto). Each part of a turn names the
 * reply it belongs to, as OpenCode's engine names it, and each reply's usage comes after its calls:
 *   words and two reads side by side       the words have the figures their reads have, the context share first
 *   a thought, words and a command         the thinking row and the words have the command's
 *   the reply that ends the turn           its line has the turn's figures, the row's own are not shown
 *   words and a read in the next turn      the words have the cost so far, as the read has
 * each figure in the ink, size and opacity of its row's time, in Dark 2026 and Light 2026; at 346 pixels wide, a log
 * under 600 pixels, the words' lines keep only the time and the context share, the cost and the model left out of them
 * (chat.css), and the thinking row's line wraps between its figures, each figure whole and nothing past the log's
 * column. The theme, the layout
 * and the tab are put back as they were.
 */
const oc = require('./opencode-turns');
const { readRows } = require('./claude-row-figures');
const { widthTo } = require('./editor-room');
const LP = require('./log-place');

const THEMES = Object.freeze([['Dark 2026', 'dark'], ['Light 2026', 'light']]);
const NARROW = 346;
/* How far two sizes or edges may be apart and still be the same. */
const NEAR = 0.5;
const WORDS = Object.freeze({ one: 'Reading the two lists first.', two: 'Now the folder they are in.', done: 'Both lists are read.',
  again: 'Reading the first list again.', doneAgain: 'It is the same as before.' });
const READ_A = '/work/lists/alpha.txt', READ_B = '/work/lists/beta.txt';
/* A usage of the model's reply: `used` tokens of the 200,000 of its context window, and `cost` dollars more. */
const use = (used, cost) => ({ type: 'usage', input: 10, output: 5, cacheRead: used - 15, cacheWrite: 0, contextUsed: used, contextWindow: 200000, ...(cost ? { costUsd: cost } : {}) });
const said = (delta, replyId, kind = 'text') => ({ type: kind, delta, replyId });
const read = (id, file, replyId) => ({ type: 'toolCall', id, name: 'read', input: { filePath: file }, replyId });
const result = (id, content) => ({ type: 'toolResult', id, content, isError: false });
/* The first turn: three replies, the last one's text after a usage with the turn's cost. */
const FIRST = [said(WORDS.one, 'msg_rf_1'), read('rf-a', READ_A, 'msg_rf_1'), read('rf-b', READ_B, 'msg_rf_1'), use(20000),
  result('rf-a', 'alpha'), result('rf-b', 'beta'),
  said('Look at the folder they are in before saying more.', 'msg_rf_2', 'reasoning'), said(WORDS.two, 'msg_rf_2'),
  { type: 'toolCall', id: 'rf-ls', name: 'bash', input: { command: 'ls /work/lists', description: 'List the lists folder' }, replyId: 'msg_rf_2' }, use(30000),
  result('rf-ls', 'alpha.txt\nbeta.txt'), said(WORDS.done, 'msg_rf_3'), use(32000), use(32000, 0.012)];
const SECOND = [said(WORDS.again, 'msg_rf_4'), read('rf-a2', READ_A, 'msg_rf_4'), use(34000), result('rf-a2', 'alpha'),
  said(WORDS.doneAgain, 'msg_rf_5'), use(35000), use(35000, 0.008)];

/* t: { page, call, check, shot, until } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await oc.open(t);
  if (!c) return;
  try {
    const tag = (s) => (document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark') === s;
    const install = () => c.f.evaluate(`window.__readRowFigures = ${readRows.toString()}`);
    const readAll = () => c.f.evaluate(() => window.__readRowFigures());
    const rowOf = (v, kind, label) => v.rows.find((r) => r.kind === kind && (label == null || r.label === label));
    const callOf = (v, re) => v.rows.filter((r) => r.kind === 'call' && re.test(r.label));
    const share = (s) => /^ctx \d+%/.test(s);

    await theme(THEMES[0][0]);
    await until(() => c.f.evaluate(tag, THEMES[0][1]), 20000, 200);
    await c.play(FIRST, '', 'Read the two lists.');
    const first = await c.ended(WORDS.done);
    check(!!first, 'the first turn ends', first && first.log.slice(-300));
    oc.drewCleanly(check, first, 'the first turn');
    await install();
    const one = await until(async () => { const v = await readAll(); const w = rowOf(v, 'words', WORDS.one); return w && w.figures ? v : null; }, 10000, 300) || await readAll();
    const stepOne = rowOf(one, 'words', WORDS.one);
    const [a, b] = [callOf(one, /alpha\.txt/)[0], callOf(one, /beta\.txt/)[0]];
    check(!!stepOne && !!a && !!b && share(stepOne.figures) && a.figures === stepOne.figures && b.figures === stepOne.figures,
      `the words "${WORDS.one}" have the figures of their reply, its context share first, as both of its reads side by side have`, { words: stepOne && stepOne.figures, a: a && a.figures, b: b && b.figures });
    const thought = rowOf(one, 'thinking'), stepTwo = rowOf(one, 'words', WORDS.two), ls = callOf(one, /ls \/work\/lists|List the lists folder/)[0];
    check(!!thought && !!stepTwo && !!ls && share(ls.figures) && thought.figures === ls.figures && stepTwo.figures === ls.figures && ls.figures !== stepOne.figures,
      `the thinking row and the words "${WORDS.two}" have the figures of their reply, as its command has, and not those of the reply before`, { thinking: thought && thought.figures, words: stepTwo && stepTwo.figures, command: ls && ls.figures });
    check(!!thought && thought.parts.length >= 2, 'the thinking row\'s figures are written part by part, as a call\'s are', thought && thought.parts);

    await c.play(SECOND, '', 'Read the first list again.');
    const second = await c.ended(WORDS.doneAgain);
    check(!!second, 'the second turn ends', second && second.log.slice(-300));
    const two = await readAll();
    const again = rowOf(two, 'words', WORDS.again), a2 = callOf(two, /alpha\.txt/).pop();
    check(!!again && !!a2 && share(again.figures) && /· cost \$/.test(again.figures) && a2.figures === again.figures,
      `in the second turn the words "${WORDS.again}" have the cost so far, as the read beside them has`, { words: again && again.figures, read: a2 && a2.figures });
    const kept = rowOf(two, 'words', WORDS.one);
    check(!!kept && !!stepOne && kept.figures === stepOne.figures, 'the first turn\'s words keep the figures they had', kept && kept.figures);

    for (const [name, label] of THEMES) {
      await theme(name);
      await until(() => c.f.evaluate(tag, label), 20000, 200);
      await install();
      const v = await readAll();
      for (const r of [rowOf(v, 'words', WORDS.one), rowOf(v, 'thinking')]) {
        const what = r ? (r.kind === 'thinking' ? 'the thinking row' : `the words "${r.label}"`) : 'a row';
        const tm = r && r.time;
        check(!!r && !!tm && r.parts.length >= 2 && r.parts.every((p) => p.color === tm.color), `${label}: each figure over ${what} is in the ink of its time`, r && { time: tm, parts: r.parts });
        check(!!r && !!tm && r.parts.every((p) => Math.abs(p.size - tm.size) <= NEAR && Math.abs(p.size - r.want.size) <= NEAR),
          `${label}: each figure over ${what} is at the stamp's size (--at-stamp-size), as its time is`, r && { time: tm && tm.size, want: r.want.size, parts: r.parts.map((p) => p.size) });
        check(!!r && !!tm && r.parts.every((p) => p.opacity === tm.opacity) && tm.opacity === r.want.opacity,
          `${label}: each figure over ${what} is at the stamp's opacity (--at-stamp-opacity), as its time is`, r && { time: tm && tm.opacity, want: r.want.opacity, parts: r.parts.map((p) => p.opacity) });
      }
      const opts = { features: ['opencode-row-figures'], part: oc.EDITOR,
        expect: `An OpenCode conversation in ${name} with two turns, its log at its top, under the messages "Read the two lists." and "Read the first list again." (each with the turn it plays folded under Show more). In the first: the words "${WORDS.one}" with a line of small figures after their time, "ctx 10%" first; the read rows of alpha.txt and beta.txt, each with its name first and no line of times or figures over it, as on a Claude Code page; a thinking row and the words "${WORDS.two}", each with "ctx 15%" first, then the bash row "List the lists folder" with no line over it; the reply "${WORDS.done}". In the second, which can run on below the view (the round jump-to-end button then over the message box): the words "${WORDS.again}" with the same figures, a cost among them, the read row of alpha.txt, then "${WORDS.doneAgain}". Every figure in small monospace in the same grey as the time before it. Not: words or a thinking row that show the model alone after their time, or a line of figures over a call's row.` };
      /* Two turns are taller than the page: the picture is of the log from its top, the first turn whole. */
      await LP.logAt(c.f, 'top');
      if (label === 'dark') await shot('opencode-row-figures-01-dark', opts);
      else await shot('opencode-row-figures-02-light', opts);
    }

    /* The page narrowed beside an empty group: the words' lines keep one figure, the context share, and the thinking
       row's line wraps between its figures. */
    await theme(THEMES[0][0]);
    await until(() => c.f.evaluate(tag, THEMES[0][1]), 20000, 200);
    /* Laid out once the layout under the page is done (lib/editor-room.js). */
    const w = (await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), NARROW, { most: 0.8 })).width;
    await c.again(5000);
    check(Math.abs(w - NARROW) <= 2, `the chat's page is about ${NARROW} pixels wide`, w);
    await install();
    const v = await readAll();
    for (const r of [rowOf(v, 'words', WORDS.one), rowOf(v, 'thinking'), rowOf(v, 'words', WORDS.again)]) {
      const what = r ? (r.kind === 'thinking' ? 'the thinking row' : `the words "${r.label}"`) : 'a row';
      const kept = !!r && (r.kind === 'thinking' ? r.parts.length >= 2 : r.parts.length >= 1 && r.parts.every((p) => /^ctx \d+%$/.test(p.text)));
      check(kept && r.parts.every((p) => p.lines === 1) && r.right <= v.right + NEAR && r.left >= v.left - NEAR,
        `${NARROW} pixels wide: the line over ${what} keeps each figure whole and stays inside the log's column${r && r.kind !== 'thinking' ? ', the context share alone of its figures' : ''}`, r && { column: [v.left, v.right], row: { left: r.left, right: r.right, lines: r.lines, parts: r.parts.map((p) => [p.text, p.lines]) } });
    }
    check(!v.sideways, `${NARROW} pixels wide: the log does not scroll sideways`, v.sideways);
    const words = rowOf(v, 'words', WORDS.again), beside = callOf(v, /alpha\.txt/).pop();
    const gap = (r) => (r && r.tops.length >= 2 ? Math.round((r.tops[1] - r.tops[0]) * 10) / 10 : null);
    check(gap(words) == null || gap(beside) == null || Math.abs(gap(words) - gap(beside)) <= NEAR,
      `${NARROW} pixels wide: where the line over the words "${WORDS.again}" and the read's beside them wrap, their lines are as far apart`, { words: words && words.tops, read: beside && beside.tops });
    {
      const lf = c.f && !c.f.isDetached() ? c.f : await c.again(5000);
      if (lf) await LP.logAt(lf, 'top');
    }
    await shot('opencode-row-figures-03-narrow', { features: ['opencode-row-figures'], part: oc.EDITOR,
      expect: `The OpenCode chat about ${NARROW} pixels wide in Dark 2026 beside an empty group, its log at its top. The line over the words "${WORDS.one}" shows the time and "ctx …" and nothing after them; the line over the thinking row wraps, if it must, only between its parts (the time, "ctx …", the model), each part whole, nothing running past the conversation's right edge; the second turn, with its words "${WORDS.again}", is further down, in part or out of view. Not: a part split across two lines, an ellipsis, a scrollbar under the log.` });
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run };
