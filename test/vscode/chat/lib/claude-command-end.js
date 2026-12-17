// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a long command's box and the row under it meet on Claude Code's command card, as on the Claude Code panel's new
 * look, for test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-command-end.js), its
 * page about 393 pixels wide:
 *   a long line ending in hyphenated words   the command's end under the row 2ch in, wrapping onto a second row with a
 *       ↳ before it (a line high, 0.25ch out, 1.5ch wide), its hyphenated words whole; the ↳ before "More" 1.1em wide;
 *       both the very mask of the box's own wrapped lines and in the control edge's colour (the contrast border in a
 *       high contrast theme), in Dark Modern, Light Modern and Default High Contrast
 *   30 make lines and three comments   counted by its lines, its end the last make line, "… +2 lines" and the last
 *       comment
 *   a chain too tall with its steps whole and short enough with them wrapping, sized from the card's view and the
 *       box's font, its steps 20 characters long or a few more   given the rows (data-command-takes "room top rows"),
 *       every step wrapping as its line does, the command whole with no row; with its steps whole it overflows the box
 *       given room, half the view and 1.85 of the chat's lines
 * The view is worked out here from the page as the panel works out a card's over its message box, and is the one the
 * card has: the log's height and the 35px over it, at most the page's, less the blocks the bar under the log shows in
 * its flow and the panel's 26px for its button to the latest message; not the bar's own height, which takes in its
 * fade over the log and the room under the message box. Every length within half a pixel. The channel setting, the
 * theme, the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { END } = require('../helper/stand-in-turns/claude-command-end');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const TURN = '[turn:claude-command-end]';
const WIDTH = 393;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);
const WORDS = Object.freeze(['alpha-beta-gamma', 'file-one.txt', 'file-two.txt']);

/* In the page: the open command card, its box and the row under it, the hooked arrows of the box's first line, of the
   row's button and of the command's end, as the page paints them; the log's height, the page's, and the blocks the bar
   under the log shows in its flow, each inside its edges in whole pixels as the panel's clientHeight gives them
   (`bar`, for viewFrom), and the view the card has. */
function readEnd() {
  const box = document.querySelector('.permission:not(.settled) .perm-what.mono');
  if (!box || !box.getClientRects().length) return null;
  const card = box.closest('.permission');
  const next = box.nextElementSibling;
  const row = next && next.classList.contains('cmd-row') && next.getClientRects().length ? next : null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const paint = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data]; };
  const resolve = (v) => { const p = document.createElement('span'); p.style.backgroundColor = `var(${v})`; card.append(p); const out = getComputedStyle(p).backgroundColor; p.remove(); return paint(out); };
  const chOf = (e) => { const p = document.createElement('span'); p.textContent = '0'.repeat(100); p.style.cssText = 'position:absolute;visibility:hidden;white-space:pre'; e.append(p); const w = p.getBoundingClientRect().width / 100; p.remove(); return w; };
  const sign = (e, pseudo) => {
    const a = getComputedStyle(e, pseudo);
    return { content: a.content, mask: a.maskImage || a.webkitMaskImage || '', size: a.maskSize || a.webkitMaskSize || '', repeat: a.maskRepeat || a.webkitMaskRepeat || '',
      top: parseFloat(a.top), left: parseFloat(a.left), width: parseFloat(a.width), bottom: parseFloat(a.bottom), color: paint(a.backgroundColor) };
  };
  const rowsIn = (x) => new Set([...x.getClientRects()].filter((q) => q.width >= 0.5).map((q) => Math.round(q.top))).size;
  const c = getComputedStyle(box);
  const lines = [...box.querySelectorAll(':scope > .cmd-line')];
  const log = document.getElementById('log');
  const bar = document.getElementById('bottom');
  const rect = (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height, width: r.width }; };
  const inFlow = (e) => { const s = getComputedStyle(e); return s.display !== 'none' && s.position !== 'absolute' && s.position !== 'fixed'; };
  /* A 1px edge as drawn: one screen pixel where the window is zoomed out, else 1px (screen-px.js edge). */
  const onePx = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 && 1 / devicePixelRatio > 1 ? 1 / devicePixelRatio : 1;
  const out = {
    bar: { log: log.clientHeight, page: innerHeight, body: document.body.offsetHeight || 0, blocks: [...bar.children].filter(inFlow).reduce((a, e) => a + e.clientHeight, 0),
      edge: onePx },
    viewSet: parseFloat(card.style.getPropertyValue('--view')), chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    takes: card.dataset.commandTakes || '', card: rect(card), box: rect(box), full: box.hasAttribute('data-full'), line: parseFloat(c.lineHeight),
    scroll: { height: box.scrollHeight, client: box.clientHeight }, text: lines.length ? lines.map((l) => l.textContent).join('\n') : box.textContent,
    lines: lines.length, chains: box.querySelectorAll(':scope > .cmd-chain').length, steps: [...box.querySelectorAll('.cmd-step')].map((s) => getComputedStyle(s).whiteSpace),
    boxSign: lines[0] ? sign(lines[0], '::after') : null, edge: resolve('--cc-control-border'), contrast: resolve('--vscode-contrastBorder, transparent'),
    row: null,
  };
  if (row) {
    const more = row.querySelector('.cmd-more');
    out.row = {
      rect: rect(row), goesOn: row.hasAttribute('data-goes-on'), words: more.innerText.trim(), moreSize: parseFloat(getComputedStyle(more).fontSize), moreSign: sign(more, '::before'),
      ends: [...row.querySelectorAll('.cmd-end')].map((d) => {
        const sp = d.querySelector(':scope > span');
        const dc = getComputedStyle(d);
        return { text: d.textContent, cls: sp ? sp.className : '', line: parseFloat(dc.lineHeight), ch: chOf(d), color: paint(getComputedStyle(sp || d).color),
          padLeft: sp ? parseFloat(getComputedStyle(sp).paddingLeft) : null, height: sp ? sp.getBoundingClientRect().height : null, sign: sp ? sign(sp, '::after') : null,
          words: [...d.querySelectorAll('.cmd-word')].map((w) => ({ text: w.textContent, space: getComputedStyle(w).whiteSpace, rows: rowsIn(w) })) };
      }),
    };
  }
  return out;
}
/* In the page: how tall the command `command` is in a box like the open card's, with its steps whole and with them
   wrapping (the card's rows), measured in an unseen copy of the box on the card; the card is put back as it was. */
function measureSteps(command) {
  const card = document.querySelector('.permission:not(.settled)');
  const real = card && card.querySelector(':scope > .perm-what.mono');
  if (!real || !window.CommandLines) return null;
  const probe = document.createElement('div');
  probe.className = real.className;
  probe.style.cssText = `position:absolute;visibility:hidden;left:0;top:0;width:${real.offsetWidth}px;max-height:none;min-height:0`;
  card.append(probe);
  window.CommandLines.fill(probe, command);
  const was = card.dataset.commandTakes;
  const whole = probe.scrollHeight;
  card.dataset.commandTakes = 'room top rows';
  const rows = probe.scrollHeight;
  if (was === undefined) delete card.dataset.commandTakes; else card.dataset.commandTakes = was;
  probe.remove();
  return { whole, rows };
}
/* In the page: the open card's command box given room (data-command-takes "room", its steps whole), its height at most
   and its scroll and client heights, read with that take set for a moment; the card is put back as it was. */
function overGivenRoom() {
  const card = document.querySelector('.permission:not(.settled)');
  const box = card && card.querySelector(':scope > .perm-what.mono');
  if (!box) return null;
  const was = card.dataset.commandTakes;
  card.dataset.commandTakes = 'room';
  const out = { max: parseFloat(getComputedStyle(box).maxHeight), height: box.scrollHeight, client: box.clientHeight };
  if (was === undefined) delete card.dataset.commandTakes; else card.dataset.commandTakes = was;
  return out;
}

/* How far over the log the panel lets a card reach, and the height of its button to the latest message with its 1px
   edge, which it lays out among the blocks under a card even while it is hidden. */
const OVER_TOP = 35;
const JUMP = 28;
/* The view of a request card over the message box, as the Claude Code panel's new look works it out, from what readEnd
   reads (`bar`): the log's height and the strip over it, at most the page's (its body's when that is more, as the panel
   takes its root's), less the blocks of the bar under the log and the button to the latest message inside its `edge`,
   1px or the one screen pixel a zoomed-out window draws it on. */
const viewFrom = ({ log, page, body = 0, blocks, edge = 1 }) => Math.max(0, Math.min(log + OVER_TOP, Math.max(page, body)) - blocks - (JUMP - 2 * edge));

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const sameColour = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 4 && a.every((v, i) => Math.abs(v - b[i]) <= 1);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-command-end.jsonl');
  const deny = (f) => f.locator('.permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
  const idle = (f) => until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
  let id = '';
  try {
    await k.standIn('Stand-in command end', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      const w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
      if (Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);

    const went = await k.send(f, log, `${TURN} long notes`);
    check(went && !!(await k.readIn(log, (w) => w.startsWith(TURN))), 'the message goes to the stand-in program', sentIn(log));
    const first = await until(async () => { const y = await f.evaluate(readEnd); return y && y.row && y.text === END.long ? y : null; }, 30000, 300);
    if (!check(!!first, 'the turn asks to run the long line, and the card holds it with a row under it', first || await f.evaluate(readEnd))) return;
    const view = viewFrom(first.bar);
    check(near(first.viewSet, view),
      `the card's view is the log's height and 35px, at most the page's, less the blocks of the bar under the log and 26px for the button to the latest message, not the bar's own height (${view}px)`,
      { set: first.viewSet, view, bar: first.bar });

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((cls) => document.body.classList.contains(cls), kind)) || null, 15000, 200);
      await sleep(400);
      const x = await f.evaluate(readEnd);
      const r = x && x.row;
      if (!check(!!r && !!x.boxSign, `the row is under the box (${name})`, x)) continue;
      const hc = kind === 'vscode-high-contrast';
      check(!!x.boxSign.mask && x.boxSign.mask !== 'none' && (!hc || sameColour(x.edge, x.contrast)),
        `the box's wrapped line has its hooked arrow in the control edge's colour${hc ? ', the contrast border' : ''} (${name})`, { sign: x.boxSign, edge: x.edge, contrast: x.contrast });
      const m = r.moreSign;
      check(r.goesOn && r.words === 'More' && m.mask === x.boxSign.mask && m.repeat === 'no-repeat' && near(m.width, 1.1 * r.moreSize) && sameColour(m.color, x.edge),
        `the ↳ before "More" is the box's hooked arrow, 1.1em wide, in the control edge's colour (${name})`, { goesOn: r.goesOn, words: r.words, sign: m, size: r.moreSize, edge: x.edge });
      const e = r.ends[0];
      check(r.ends.length === 1 && e.text.startsWith('\u2026\u2060') && e.text.endsWith(` > ${END.file}`),
        `under the row the end of the command's line, cut at its start after "…" (${name})`, r.ends.map((v) => v.text));
      if (!e || !e.sign) continue;
      check(near(e.padLeft, 2 * e.ch) && near(e.height, 2 * e.line),
        `the end is 2ch in and wraps onto a second row (${name})`, { padLeft: e.padLeft, ch: e.ch, height: e.height, line: e.line });
      const s = e.sign;
      check(s.mask === x.boxSign.mask && s.repeat === 'repeat-y' && near(parseFloat(s.size.split(' ')[1]), e.line) && near(s.top, e.line) && near(s.left, -0.25 * e.ch)
        && near(s.width, 1.5 * e.ch) && near(s.bottom, 0) && sameColour(s.color, x.edge),
        `the end's second row has the box's hooked arrow before it, a line down, 0.25ch out, 1.5ch wide, in the control edge's colour (${name})`, { sign: s, line: e.line, ch: e.ch, edge: x.edge });
      check(WORDS.every((w) => e.words.some((v) => v.text === w && v.space === 'pre' && v.rows === 1)),
        `the end's hyphenated words are whole, each on one row (${name})`, e.words);
      const look = { features: ['claude-command-end'], part: EDITOR,
        expect: `A Claude Code chat tab about ${WIDTH} pixels wide in ${hc ? 'Default High Contrast' : 'Dark Modern'} with the card "Allow this bash command?" over the message box. Its command box starts with a ${hc ? '' : 'grey '}"$", "echo" and a long run of the letters abcdefghij over many rows, each row after the first with a small hooked arrow ↳ before it, cut off at the box's foot. Under the box, joined to it, a row: at its left a small ↳, "More" and an arrow pointing down, at its right "End of command", and under both two rows of the command's end: "…alpha-beta-gamma file-one.txt" and, after the same small ↳ ${hc ? 'in the bright contrast colour' : 'in grey'}, "file-two.txt > ${END.file}". The words of the end line up with the command's words above it. Not wanted: a word such as alpha-beta-gamma or file-two.txt split across two rows, or an end row without the ↳ before it.` };
      if (name === 'dark') await shot('claude-command-end-01-dark', look);
      else if (hc) await shot('claude-command-end-02-high-contrast', look);
    }
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);

    /* The commands ending in comments, read from the box's line blocks. */
    await deny(f);
    const notes = await until(async () => { const y = await f.evaluate(readEnd); return y && y.row && y.text === END.notes ? y : null; }, 30000, 300);
    if (!check(!!notes, 'the next request is the 30 make lines and three comments, held with a row under it, its text read back line by line', await f.evaluate(readEnd))) return;
    const lines = END.notes.split('\n').length;
    check(notes.lines === lines && /^\d+ more lines$/.test(notes.row.words) && Number(notes.row.words.split(' ')[0]) > 1,
      `the row counts the lines of the ${lines} under the box, not one run of text`, { lines: notes.lines, words: notes.row.words });
    const ends = notes.row.ends;
    check(ends.map((v) => v.text).join('|') === [`make part-${END.makes - 1}`, '… +2 lines', '# last note'].join('|') && ends[1].cls === 'cmd-end-count'
      && ends[0].words.map((v) => v.text).join(',') === `part-${END.makes - 1}`,
      'the end is the last make line, how many comments are between, and the last comment', ends.map((v) => ({ text: v.text, cls: v.cls, words: v.words })));

    /* A chain too tall with its steps whole and short enough with them wrapping: the box's height given room and the
       card's room once its margin is 90px, both from the card's view, decide its steps, how long each is and the short lines
       under it, measured while a command card is open. Steps of 20 characters are tried first; where the box's rows
       take a whole number of them with little to spare, as the fonts of some systems make them, steps a few
       characters longer leave more of each row empty while they are whole. */
    const x = first;
    const boxMax = view * 0.5 + 1.85 * x.chat;
    const around = x.card.height - x.box.height - (x.row.rect.height + 6 - 1);
    const cardRoom = Math.max(0.7 * view, view - 90) + 22;
    let plan = null;
    const most = [];
    for (let wide = 0; wide <= 12 && !plan; wide++) {
      let gap = -Infinity;
      for (let n = 23; n >= 6 && !plan; n--) {
        const m = await f.evaluate(measureSteps, END.steps(n, 0, wide));
        if (!m) break;
        gap = Math.max(gap, m.whole - m.rows);
        for (let pad = 0; pad <= 20; pad++) {
          const add = pad * x.line;
          if (m.whole + add >= boxMax + 10 && m.rows + add + 2 <= boxMax - 10 && around + m.rows + add + 2 <= cardRoom - 20) { plan = { n, pad, wide, ...m }; break; }
        }
      }
      most.push({ wide, gap });
    }
    if (!check(!!plan, `a chain is found that overflows the box given room (${Math.round(boxMax)}px) with its steps whole and fits with them wrapping`, { view, boxMax, around, cardRoom, most })) return;
    await deny(f);
    check(!!(await idle(f)), 'the turn ends once both are denied', await f.evaluate(() => document.body.innerText.slice(-300)));
    const went2 = await k.send(f, log, `${TURN} steps=${plan.n} pad=${plan.pad} wide=${plan.wide}`);
    check(went2, 'the second message goes to the stand-in program', sentIn(log));
    const command = END.steps(plan.n, plan.pad, plan.wide);
    const given = await until(async () => { const y = await f.evaluate(readEnd); return y && y.text === command && y.steps.length === plan.n ? y : null; }, 30000, 300);
    if (!check(!!given, `the turn asks to run a chain of ${plan.n} steps of ${20 + plan.wide} characters and ${plan.pad} short lines`, await f.evaluate(readEnd))) return;
    /* The program asks for a chain of six commands or more with no suggestion, so its card has no second answer. */
    const answers = await f.evaluate(() => [...document.querySelectorAll('#log .permission:not(.settled) .perm-actions button[data-decision]')]
      .filter((x) => x.getClientRects().length).map((x) => x.dataset.decision));
    check(answers.join() === 'allowOnce,deny', 'the chain\'s card has Yes and No and no "don\'t ask again", as for the program\'s own request', answers);
    const settled = await until(async () => { const y = await f.evaluate(readEnd); return y && y.takes ? y : null; }, 5000, 100) || given;
    check(settled.takes === 'room top rows' && settled.steps.every((v) => v === 'pre-wrap') && !settled.full && !settled.row && settled.scroll.height <= settled.scroll.client + 1,
      `with its steps whole ${plan.whole + plan.pad * x.line}px, over the box given room, the command is given its rows, every step wrapping, and shows whole with no row`,
      { takes: settled.takes, steps: [...new Set(settled.steps)], full: settled.full, row: !!settled.row, scroll: settled.scroll, plan });
    const room = await f.evaluate(overGivenRoom);
    check(!!room && near(settled.viewSet, view) && near(room.max, boxMax) && room.height > room.client + 1,
      `given room, at most half the view and 1.85 lines (${Math.round(boxMax)}px), the box cannot hold the chain with its steps whole`, { room, boxMax, view, set: settled.viewSet });
    await shot('claude-command-end-03-rows', { features: ['claude-command-end'], part: EDITOR,
      expect: `A Claude Code chat tab about ${WIDTH} pixels wide in Dark Modern with the card "Allow this bash command?". Its command box shows the whole of a chain "mkdir -p notes/q/a00${'x'.repeat(plan.wide)} && touch notes/q/a01${'x'.repeat(plan.wide)} && touch ..." up to "notes/q/a${String(plan.n - 1).padStart(2, '0')}${'x'.repeat(plan.wide)}"${plan.pad ? ` and ${plan.pad} short "touch notes/q/b.." lines under it` : ''}, its rows filled: a row may end inside a step, before "notes/q/a..", with a grey ↳ before every row the chain wraps onto. The box has no scrollbar and no row under it, the card's answers under the box. Not wanted: each step alone on its own row, or a "More" row under the box.` });
    await deny(f);
    check(!!(await idle(f)), 'the second turn ends once its command is denied', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readEnd, measureSteps, overGivenRoom, viewFrom };
