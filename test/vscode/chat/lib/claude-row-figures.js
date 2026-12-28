// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The figures over a Claude Code page's rows of words and thinking, for test/vscode/chat/run.js, on the stand-in claude
 * program (lib/t3-replies-common.js and the turn helper/stand-in-turns/claude-row-figures.js). As in the official
 * panel, each block of a reply is a message of its own:
 *   words and two Reads side by side       the words have the figures their Reads have, "ctx 10% · stand-in-1"
 *   a thought, words and a command         the thinking row and the words have the command's, "ctx 15% · stand-in-1"
 *   the reply that ends the turn           its line has the turn's figures, the row's own are not shown
 *   words and a Read in the next turn      the words have the cost so far, as the Read has
 * (chat/src/ui/view-model.js rowFigures, chat/media/chat.js callFiguresInto and thoughtModelInto; on a reply's and a
 * call's line in the box of its stamp, media/claude-time-line.css), each figure in the
 * ink, size and opacity of its row's time, in Dark 2026, Light 2026 and Default High Contrast; at 346 and 393 pixels
 * wide, a log under 600 pixels, the words' lines keep only the time, the delay and the context share, the cost and the
 * model left out of them (chat.css), and the thinking row's line wraps between its figures, each figure whole and
 * nothing past the log's column.
 * The channel setting, the theme, the layout and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { FILES, WORDS } = require('../helper/stand-in-turns/claude-row-figures');
const { widthTo } = require('./editor-room');
const LP = require('./log-place');

const THEMES = Object.freeze([['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast']]);
const WIDTHS = Object.freeze([346, 393]);
/* How far two sizes or edges may be apart and still be the same. */
const NEAR = 0.5;

/* The log's rows of words, thinking and calls: what each is, the figures over it as shown, each figure's ink, size,
   opacity and lines, its time's, and the theme's values for the reading ink and the stamp. */
function readRows() {
  const log = document.getElementById('log');
  const lr = log.getBoundingClientRect();
  const cs = getComputedStyle(log);
  const shown = (n) => !!n && getComputedStyle(n).display !== 'none' && n.getClientRects().length > 0;
  const opacity = (e, top) => { let o = 1; for (let n = e; n && n !== top; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return Math.round(o * 1000) / 1000; };
  const lines = (e) => new Set([...e.getClientRects()].filter((b) => b.width > 0).map((b) => Math.round(b.top + b.height / 2))).size;
  const style = (e, row) => ({ color: getComputedStyle(e).color, size: parseFloat(getComputedStyle(e).fontSize), opacity: opacity(e, row.parentElement) });
  const probe = (host, prop, value) => { const p = document.createElement('span'); p.style[prop] = value; host.append(p); const v = getComputedStyle(p)[prop]; p.remove(); return v; };
  const rows = [];
  for (const row of log.querySelectorAll('.msg.reply.tl, details.reasoning, .tool.tl')) {
    if (!shown(row)) continue;
    const thinking = row.matches('details.reasoning');
    const call = row.matches('.tool');
    const line = thinking ? row.querySelector(':scope > summary') : row.querySelector(':scope > .meta');
    if (!line) continue;
    /* A reply's or a call's line holds its time and figures in one box, its stamp (chat.js metaRow); a thinking row's
       summary holds them itself. */
    const box = line.querySelector(':scope > .stamp') || line;
    const head = row.querySelector(':scope > .tool-head');
    const label = thinking ? 'thinking' : call ? `${(head.querySelector('.tool-name') || {}).textContent || ''} ${(head.querySelector('.tool-summary') || {}).textContent || ''}`.trim()
      : ((row.querySelector(':scope > .md') || {}).textContent || '').trim();
    const figs = box.querySelector(':scope > .call-figures');
    const time = box.querySelector(':scope > .time');
    const parts = figs && shown(figs) ? [...figs.querySelectorAll(':scope > :is(.fig, .dur)')].filter(shown) : [];
    const reach = [...box.querySelectorAll(':scope > :is(.time, .elapsed), :scope > .call-figures > :is(.fig, .dur)')].filter(shown).flatMap((e) => [...e.getClientRects()]).filter((b) => b.width > 0);
    rows.push({
      kind: thinking ? 'thinking' : call ? 'call' : 'words', label,
      figures: figs && shown(figs) ? figs.textContent.replace(/\s+/g, ' ').trim() : '',
      turn: ((box.querySelector(':scope > .figures') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
      parts: parts.map((p) => ({ text: p.textContent, ...style(p, row), lines: lines(p) })),
      time: time && shown(time) ? style(time, row) : null,
      left: reach.length ? Math.min(...reach.map((b) => b.left)) : null, right: reach.length ? Math.max(...reach.map((b) => b.right)) : null,
      lines: new Set(reach.map((b) => Math.round(b.top + b.height / 2))).size,
      /* How far apart the line's lines are: the tops of its figures' boxes, one per line. */
      tops: [...new Set(parts.flatMap((p) => [...p.getClientRects()]).filter((b) => b.width > 0).map((b) => Math.round(b.top * 10) / 10))].sort((x, y) => x - y),
      want: { ink: probe(line, 'color', 'var(--at-ink-read)'), size: parseFloat(probe(line, 'fontSize', 'var(--at-stamp-size)')), opacity: Number(probe(line, 'opacity', 'var(--at-stamp-opacity)')) },
    });
  }
  return { rows, left: lr.left + parseFloat(cs.paddingLeft), right: lr.right - parseFloat(cs.paddingRight), sideways: log.scrollWidth > log.clientWidth + 1,
    theme: document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark' };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  for (const f of FILES) {
    fs.mkdirSync(path.dirname(path.join(folder, f.file)), { recursive: true });
    fs.writeFileSync(path.join(folder, f.file), f.content);
  }
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'row-figures');
  if (!c) return;
  try {
    const tag = (s) => (document.body.classList.contains('vscode-high-contrast') ? 'high-contrast' : document.body.classList.contains('vscode-light') ? 'light' : 'dark') === s;
    const install = () => c.f.evaluate(`window.__readRowFigures = ${readRows.toString()}`);
    await install();
    const read = () => c.f.evaluate(() => window.__readRowFigures());
    const rowOf = (v, kind, label) => v.rows.find((r) => r.kind === kind && (label == null || r.label === label));
    const rowsOf = (v, kind, label) => v.rows.filter((r) => r.kind === kind && r.label === label);
    const turn = async (words, last) => {
      await c.send(`[turn:claude-row-figures] ${words}`);
      return c.ended(last);
    };

    await theme(THEMES[0][0]);
    await until(() => c.f.evaluate(tag, THEMES[0][1]), 20000, 200);
    const first = await turn('one', WORDS.done);
    check(!!first, 'the first turn ends', first && first.log.slice(-300));
    common.drewCleanly(check, first, 'the first turn');
    const one = await read();
    const readA = `Read ${path.basename(FILES[0].file)}`, readB = `Read ${path.basename(FILES[1].file)}`;
    const stepOne = rowOf(one, 'words', WORDS.one), a = rowOf(one, 'call', readA), b = rowOf(one, 'call', readB);
    check(!!stepOne && !!a && !!b && stepOne.figures === 'ctx 10% · stand-in-1' && a.figures === stepOne.figures && b.figures === stepOne.figures,
      `the words "${WORDS.one}" have the figures of their reply, "ctx 10% · stand-in-1", as both of its Reads side by side have`, { words: stepOne && stepOne.figures, a: a && a.figures, b: b && b.figures });
    const thought = rowOf(one, 'thinking'), stepTwo = rowOf(one, 'words', WORDS.two), ls = one.rows.find((r) => r.kind === 'call' && /^Bash /.test(r.label));
    check(!!thought && !!stepTwo && !!ls && thought.figures === 'ctx 15% · stand-in-1' && stepTwo.figures === thought.figures && ls.figures === thought.figures,
      `the thinking row and the words "${WORDS.two}" have the figures of their reply, "ctx 15% · stand-in-1", as its command has`, { thinking: thought && thought.figures, words: stepTwo && stepTwo.figures, command: ls && ls.figures });
    const done = rowOf(one, 'words', WORDS.done);
    check(!!done && done.figures === '' && /ctx 16% · cost \$0\.012 · stand-in-1$/.test(done.turn),
      `the reply "${WORDS.done}" shows the turn's figures on its line, "ctx 16% · cost $0.012 · stand-in-1", and not its row's own`, done);

    const second = await turn('two', WORDS.doneAgain);
    check(!!second, 'the second turn ends', second && second.log.slice(-300));
    const two = await read();
    const again = rowOf(two, 'words', WORDS.again), aReads = rowsOf(two, 'call', readA);
    const a2 = aReads[aReads.length - 1];
    check(!!again && !!a2 && again.figures === 'ctx 17% · cost $0.012 · stand-in-1' && a2.figures === again.figures,
      `in the second turn the words "${WORDS.again}" have the cost so far, "ctx 17% · cost $0.012 · stand-in-1", as the Read beside them has`, { words: again && again.figures, read: a2 && a2.figures });
    const kept = rowOf(two, 'words', WORDS.one);
    check(!!kept && kept.figures === 'ctx 10% · stand-in-1', 'the first turn\'s words keep the figures they had', kept && kept.figures);

    for (const [name, label] of THEMES) {
      await theme(name);
      await until(() => c.f.evaluate(tag, label), 20000, 200);
      const v = await read();
      for (const r of [rowOf(v, 'words', WORDS.one), rowOf(v, 'thinking')]) {
        const what = r ? (r.kind === 'thinking' ? 'the thinking row' : `the words "${r.label}"`) : 'a row';
        const tm = r && r.time;
        check(!!r && !!tm && r.parts.length >= 2 && r.parts.every((p) => p.color === tm.color), `${label}: each figure over ${what} is in the ink of its time`, r && { time: tm, parts: r.parts });
        if (r && r.kind === 'words') check(!!tm && tm.color === r.want.ink, `${label}: the ink over ${what} is the reading ink (--at-ink-read)`, r && { time: tm, want: r.want });
        check(!!r && !!tm && r.parts.every((p) => Math.abs(p.size - tm.size) <= NEAR && Math.abs(p.size - r.want.size) <= NEAR),
          `${label}: each figure over ${what} is at the stamp's size (--at-stamp-size), as its time is`, r && { time: tm && tm.size, want: r.want.size, parts: r.parts.map((p) => p.size) });
        check(!!r && !!tm && r.parts.every((p) => p.opacity === tm.opacity) && tm.opacity === r.want.opacity,
          `${label}: each figure over ${what} is at the stamp's opacity (--at-stamp-opacity), as its time is`, r && { time: tm && tm.opacity, want: r.want.opacity, parts: r.parts.map((p) => p.opacity) });
      }
      const opts = { features: ['claude-row-figures'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name} with two turns, its log at its top. In the first: the words "${WORDS.one}" with "ctx 10% · stand-in-1" after their time and delay; the rows "${readA}" and "${readB}", each with its name first and no line of times or figures over it, as the Claude Code panel's new look draws a call's row; a thinking row and the words "${WORDS.two}", each with "ctx 15% · stand-in-1", then the row "Bash List the rows folder" with no line over it; the reply "${WORDS.done}" with the turn's line ending "ctx 16% · cost $0.012 · stand-in-1". In the second, which can run on below the view (the round jump-to-end button then over the message box): the words "${WORDS.again}" with "ctx 17% · cost $0.012 · stand-in-1", the row "${readA}", then "${WORDS.doneAgain}". Every figure in small monospace in the same grey or white as the time before it. Not: words that show the model alone after their delay, or a line of figures over a call's row.` };
      /* Two turns are taller than the page: the picture is of the log from its top, the first turn whole. */
      await LP.logAt(c.f, 'top');
      if (label === 'dark') await shot('claude-row-figures-01-dark', opts);
      else if (label === 'light') await shot('claude-row-figures-02-light', opts);
      else await shot('claude-row-figures-03-high-contrast', opts);
    }

    /* The page narrowed beside an empty group. */
    await theme(THEMES[0][0]);
    await until(() => c.f.evaluate(tag, THEMES[0][1]), 20000, 200);
    /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it; laid out
       once the layout under the page is done (lib/editor-room.js). */
    const sizeTo = async (px) => {
      const sized = await widthTo(t, () => (c.f && !c.f.isDetached() ? c.f : c.again(5000)), px, { most: 0.8 });
      await c.again(5000);
      return sized.width;
    };
    for (const px of WIDTHS) {
      const got = await sizeTo(px);
      check(Math.abs(got - px) <= 2, `the chat's page is about ${px} pixels wide`, got);
      await install();
      const v = await read();
      for (const r of [rowOf(v, 'words', WORDS.one), rowOf(v, 'thinking'), rowOf(v, 'words', WORDS.again)]) {
        const what = r ? (r.kind === 'thinking' ? 'the thinking row' : `the words "${r.label}"`) : 'a row';
        /* The thinking row's line keeps its figures, the model among them. */
        const kept = !!r && (r.kind === 'thinking' ? r.parts.length >= 2 : r.parts.length >= 1 && r.parts.every((p) => /^ctx \d+%$/.test(p.text)));
        check(kept && r.parts.every((p) => p.lines === 1) && r.right <= v.right + NEAR && r.left >= v.left - NEAR,
          `${px} pixels wide: the line over ${what} keeps each figure whole and stays inside the log's column${r && r.kind !== 'thinking' ? ', the context share alone of its figures' : ''}`, r && { column: [v.left, v.right], row: { left: r.left, right: r.right, lines: r.lines, parts: r.parts.map((p) => [p.text, p.lines]) } });
      }
      check(!v.sideways, `${px} pixels wide: the log does not scroll sideways`, v.sideways);
      /* At the narrower width the Read's line wraps, while the words' line beside it keeps one line. */
      const words = rowOf(v, 'words', WORDS.again), beside = rowsOf(v, 'call', `Read ${path.basename(FILES[0].file)}`).pop();
      const gap = (r) => (r && r.tops.length >= 2 ? Math.round((r.tops[1] - r.tops[0]) * 10) / 10 : null);
      if (px === WIDTHS[0]) {
        check(!!words && words.tops.length === 1 && gap(beside) != null,
          `${px} pixels wide: the line over the words "${WORDS.again}" keeps one line while the Read's beside them wraps`, { words: words && words.tops, read: beside && beside.tops });
      }
      if (px === WIDTHS[0]) {
        const lf = c.f && !c.f.isDetached() ? c.f : await c.again(5000);
        if (lf) await LP.logAt(lf, 'top');
      }
      if (px === WIDTHS[0]) await shot('claude-row-figures-04-narrow', { features: ['claude-row-figures'], part: common.EDITOR,
        expect: `The chat about ${px} pixels wide in Dark 2026 beside an empty group, its log at its top. The line over the words "${WORDS.one}" shows the time, the delay and "ctx …" and nothing after them, on one line; the line over the thinking row wraps, if it must, only between its parts (the time, the delay, "ctx …", "stand-in-1"), each part whole, nothing running past the conversation's right edge; the second turn, with its words "${WORDS.again}", is further down, in part or out of view. Not: a part split across two lines, an ellipsis, a scrollbar under the log.` });
    }
  } finally {
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readRows };
