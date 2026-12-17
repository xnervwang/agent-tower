// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How Claude Code's command card wraps a long command, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-command-wrap.js), its page about 393 pixels wide, in Dark Modern, Light Modern and
 * Default High Contrast. As the Claude Code panel's new look wraps a command (media/command-lines.css, media/command-lines.js):
 *   the lines   each line of the command a block of its own, its words 2ch in from the box's padding, the "$" at the
 *               box's padding in the first 2ch of the first line; every row of every line starts at that same place
 *   the arrows  a hooked arrow in the 2ch before every row a line wraps onto and none before a line's first row: a mask a
 *               line high repeated down the line from one line down, 1.5ch wide and a quarter of a character left of
 *               the line's start, in the control edge's colour of the theme (the contrast border in a high contrast one)
 *   the words   a short word with a hyphen in it, and the && or | with the word after it, on one row; a step of the
 *               chain shorter than the line on one row
 *   too wide    a box narrower than its longest unbroken word is marked too wide and its words wrap as the rest of the
 *               line does; once it is wide again the mark is gone and the words are unbroken
 *   read out    while the page is marked as read out for a screen reader, the box holds the command as it is, one run
 *               of text whose every row starts 2ch past the "$"; in its lines again once it is not
 * Every length within half a pixel. The channel setting, the theme, the layout and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { WRAP } = require('../helper/stand-in-turns/claude-command-wrap');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:claude-command-wrap] Run the long two-line command.';
/* The chat's page this wide, as in a window of common size with an editor beside the chat. */
const WIDTH = 393;
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast']]);

/* In the page: the open command card's box, its lines with their rows and arrows, its words and steps. */
function readWrap(step) {
  const e = document.querySelector('.permission:not(.settled) .perm-what.mono');
  if (!e || !e.getClientRects().length) return null;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  /* A colour as the page paints it, r,g,b,a over 0..255. */
  const paint = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data]; };
  /* What a custom property comes to on this page, as a background colour. */
  const resolve = (v) => { const p = document.createElement('span'); p.style.backgroundColor = `var(${v})`; e.append(p); const out = getComputedStyle(p).backgroundColor; p.remove(); return paint(out); };
  const c = getComputedStyle(e), b = e.getBoundingClientRect();
  const probe = document.createElement('span');
  probe.textContent = '0'.repeat(100);
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
  e.append(probe);
  const ch = probe.getBoundingClientRect().width / 100;
  probe.remove();
  const rowsOf = (root) => {
    const by = new Map();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      for (let i = 0; i < n.data.length; i++) {
        if (!n.data[i].trim()) continue;
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + 1);
        for (const q of r.getClientRects()) {
          if (q.width < 0.5) continue;
          const k = Math.round(q.top);
          const was = by.get(k);
          by.set(k, was ? { top: k, left: Math.min(was.left, q.left), right: Math.max(was.right, q.right) } : { top: k, left: q.left, right: q.right });
        }
      }
    }
    return [...by.values()].sort((x, y) => x.top - y.top);
  };
  const lines = [...e.children].map((d) => {
    const a = getComputedStyle(d, '::after');
    const r = d.getBoundingClientRect();
    return { cls: d.className, role: d.getAttribute('role'), padLeft: parseFloat(getComputedStyle(d).paddingLeft), top: r.top, height: r.height, rows: rowsOf(d),
      after: { content: a.content, position: a.position, top: parseFloat(a.top), left: parseFloat(a.left), width: parseFloat(a.width), bottom: parseFloat(a.bottom),
        height: parseFloat(a.height), color: paint(a.backgroundColor), mask: a.maskImage || a.webkitMaskImage || '', size: a.maskSize || a.webkitMaskSize || '',
        repeat: a.maskRepeat || a.webkitMaskRepeat || '', events: a.pointerEvents } };
  });
  const rowsInOne = (x) => new Set([...x.getClientRects()].filter((q) => q.width >= 0.5).map((q) => Math.round(q.top))).size;
  const words = [...e.querySelectorAll('.cmd-word')].map((w) => ({ text: w.textContent, space: getComputedStyle(w).whiteSpace, rows: rowsInOne(w) }));
  const s = [...e.querySelectorAll('.cmd-step')].find((x) => x.textContent === step);
  const dollar = getComputedStyle(e, '::before');
  const hc = document.body.classList.contains('vscode-high-contrast');
  return { innerWidth, ch, lh: parseFloat(c.lineHeight), box: { left: b.left, width: b.width }, edge: parseFloat(c.borderLeftWidth), pad: [parseFloat(c.paddingTop), parseFloat(c.paddingLeft)],
    tooWide: e.hasAttribute('data-too-wide'), dollar: { content: dollar.content, position: dollar.position, left: parseFloat(dollar.left), top: parseFloat(dollar.top) },
    lines, words, step: s ? { upTo: s.dataset.upTo, space: getComputedStyle(s).whiteSpace, rows: rowsInOne(s) } : null,
    edgeColour: resolve('--cc-control-border'), contrast: hc ? resolve('--vscode-contrastBorder') : null };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);
const sameColour = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 4 && a.every((v, i) => Math.abs(v - b[i]) <= 1);
const r2 = (n) => Math.round(n * 100) / 100;

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const log = path.join(root, 'claude-command-wrap.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in command wrap', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;

    /* The chat's group the share of the editor area that leaves its page WIDTH wide, an empty group beside it. */
    const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    let share = area > 0 ? Math.min(0.8, Math.max(0.15, WIDTH / area)) : 0.3;
    for (let i = 0; i < 3; i++) {
      await layout(share);
      const w = await until(async () => { const x = await f.evaluate(() => innerWidth); return Math.abs(x - share * area) < share * area * 0.2 ? x : null; }, 5000, 200) || await f.evaluate(() => innerWidth);
      if (Math.abs(w - WIDTH) <= 1) break;
      share = Math.min(0.8, Math.max(0.15, share * WIDTH / w));
    }

    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:claude-command-wrap]'))), 'the message goes to the stand-in program', sentIn(log));
    const first = await until(async () => { const x = await f.evaluate(readWrap, WRAP.step); return x && x.lines.length === 2 && x.lines[0].rows.length ? x : null; }, 30000, 300);
    if (!check(!!first, 'the turn asks to run a two-line command, shown as two lines in the card\'s command box', first || await f.evaluate(() => document.body.innerText.slice(-400)))) return;

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), kind)) || null, 15000, 200);
      await sleep(400);
      const x = await f.evaluate(readWrap, WRAP.step);
      const [one, two] = x.lines;
      check(one.cls === 'cmd-line cmd-chain' && two.cls === 'cmd-line' && one.role === 'none' && two.role === 'none',
        `the command box (${name}): a block for each line of the command, the first a chain of commands`, x.lines.map((l) => ({ cls: l.cls, role: l.role })));
      check(/\$/.test(x.dollar.content) && x.dollar.position === 'absolute' && near(x.dollar.left, x.pad[1]) && near(x.dollar.top, x.pad[0]),
        `the command box (${name}): the "$" at the box's padding, out of the run of the words`, { dollar: x.dollar, pad: x.pad });
      check(x.lines.every((l) => near(l.padLeft, 2 * x.ch)), `the command box (${name}): each line's words 2ch (${r2(2 * x.ch)}px) in from the box's padding`, x.lines.map((l) => r2(l.padLeft)));
      const start = x.box.left + x.edge + x.pad[1] + 2 * x.ch;
      const rows = x.lines.flatMap((l) => l.rows);
      check(one.rows.length >= 4 && two.rows.length >= 2 && rows.every((r) => near(r.left, start)),
        `the command box (${name}): every row of both lines, ${one.rows.length} and ${two.rows.length} of them, starts ${r2(start - x.box.left)}px inside the box, the rows a line wraps onto as its first`,
        { start: r2(start - x.box.left), rows: x.lines.map((l) => l.rows.map((r) => r2(r.left - x.box.left))) });
      const colour = x.contrast || x.edgeColour;
      for (const [which, l] of [['first', one], ['second', two]]) {
        const a = l.after;
        const size = String(a.size).split(/\s+/);
        check(a.content === '""' && a.position === 'absolute' && near(a.top, x.lh) && near(a.left, -0.25 * x.ch) && near(a.width, 1.5 * x.ch) && near(a.bottom, 0) && near(a.height, l.height - x.lh),
          `the command box (${name}): the ${which} line's arrows run from one line down (${r2(x.lh)}px) to its end, 1.5ch wide (${r2(1.5 * x.ch)}px) and a quarter of a character left of its start`,
          { after: a, lh: x.lh, ch: x.ch, height: l.height });
        check(/^url\(/.test(a.mask) && size[0] === '100%' && near(parseFloat(size[1]), x.lh) && /repeat-y/.test(a.repeat) && a.events === 'none',
          `the command box (${name}): the ${which} line's arrow is a mask a line high repeated down the line, under the pointer's notice`, { mask: a.mask.slice(0, 40), size: a.size, repeat: a.repeat, events: a.events });
        check(sameColour(a.color, colour),
          `the command box (${name}): the ${which} line's arrows in ${x.contrast ? 'the contrast border\'s colour' : 'the control edge\'s colour'} (${colour.join(',')})`, { painted: a.color, edge: x.edgeColour, contrast: x.contrast });
      }
      check(JSON.stringify(x.words.map((w) => w.text)) === JSON.stringify(WRAP.words) && x.words.every((w) => w.space === 'pre' && w.rows === 1),
        `the command box (${name}): each short word with a hyphen in it, and each && or | with the word after it, is unbroken on one row`, x.words);
      check(!!x.step && x.step.upTo === '32' && x.step.space === 'pre' && x.step.rows === 1 && !x.tooWide,
        `the command box (${name}): the step "${WRAP.step}" stays on one row, and the box is not marked too wide`, { step: x.step, tooWide: x.tooWide });
      const look = { features: ['claude-command-wrap'], part: EDITOR,
        expect: `A Claude Code chat tab about ${WIDTH} pixels wide in ${name === 'dark' ? 'Dark Modern' : 'Default High Contrast'} with the card "Allow this bash command?" over the message box. Its command box holds a two-line command wrapped over about a dozen rows. The first row starts with a grey "$" and "cd notes && grep --line-number"; every row below it in the same line starts with a small grey hooked arrow pointing right (like "↳") where the "$" is, its words starting where the first row's words do. "--ignore-case", "alpha-beta-gamma", "file-one.txt" and "--numeric-sort" are each whole on one row, never split at a hyphen, and "| sort --reverse --numeric-sort" is one row of its own. The second line starts on a new row with "echo second-line-of-two" and no arrow and no "$" before it, its words starting under the first line's; its rows after that have arrows. No row starts at the box's left edge, and nothing crosses the box's right side.` };
      if (name === 'dark') await shot('claude-command-wrap-01-dark', look);
      else if (name === 'high contrast') await shot('claude-command-wrap-02-high-contrast', look);
    }

    /* Narrower than its longest unbroken word: the box is marked too wide and the word wraps; wide again, it is not. */
    await theme('Default Dark Modern');
    await until(async () => (await f.evaluate(() => document.body.classList.contains('vscode-dark'))) || null, 15000, 200);
    const longest = Math.max(...WRAP.words.map((w) => w.length));
    const narrow = await f.evaluate((n) => {
      const e = document.querySelector('.permission:not(.settled) .perm-what.mono');
      const c = getComputedStyle(e);
      const probe = document.createElement('span');
      probe.textContent = '0'.repeat(100);
      probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
      e.append(probe);
      const ch = probe.getBoundingClientRect().width / 100;
      probe.remove();
      /* The box's edges and padding, the line's 2ch, and two characters fewer than the longest word. */
      const w = parseFloat(c.borderLeftWidth) + parseFloat(c.borderRightWidth) + parseFloat(c.paddingLeft) + parseFloat(c.paddingRight) + (2 + n - 2) * ch;
      e.style.boxSizing = 'border-box';
      e.style.width = `${w}px`;
      return w;
    }, longest);
    const marked = await until(async () => (await f.evaluate(() => document.querySelector('.permission:not(.settled) .perm-what.mono').hasAttribute('data-too-wide'))) || null, 5000, 100);
    const broken = await f.evaluate(() => [...document.querySelectorAll('.permission:not(.settled) .perm-what.mono .cmd-word')].map((w) => getComputedStyle(w).whiteSpace));
    check(!!marked && broken.every((s) => s === 'pre-wrap'),
      `a box ${r2(narrow)}px wide, two characters short of its longest word, is marked too wide and its words wrap as the rest of the line does`, { marked: !!marked, broken });
    await f.evaluate(() => { const e = document.querySelector('.permission:not(.settled) .perm-what.mono'); e.style.width = ''; e.style.boxSizing = ''; });
    const unmarked = await until(async () => (await f.evaluate(() => !document.querySelector('.permission:not(.settled) .perm-what.mono').hasAttribute('data-too-wide'))) || null, 5000, 100);
    const whole = await f.evaluate(readWrap, WRAP.step);
    check(!!unmarked && whole.words.every((w) => w.space === 'pre' && w.rows === 1), 'wide again, the box is no longer marked too wide and its words are unbroken again', { unmarked: !!unmarked, words: whole.words });

    /* Read out for a screen reader, as VS Code marks a webview's body (its `vscode-using-screen-reader` class) while its
       screen reader support is on: the command as it is, every row 2ch past the "$"; in lines again once it is off. The
       class is set on the page itself, as changing the setting asks for a restart of the window. */
    const reader = (on) => f.evaluate((x) => { document.body.classList.toggle('vscode-using-screen-reader', x); return true; }, on);
    try {
      await reader(true);
      const plain = await until(async () => f.evaluate((cmd) => {
        const e = document.querySelector('.permission:not(.settled) .perm-what.mono');
        if (!e || e.children.length || e.textContent !== cmd) return null;
        const c = getComputedStyle(e), b = e.getBoundingClientRect();
        const probe = document.createElement('span');
        probe.textContent = '0'.repeat(100);
        probe.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
        probe.style.font = c.font;
        document.body.append(probe);
        const ch = probe.getBoundingClientRect().width / 100;
        probe.remove();
        /* The left of each row: its leftmost character. */
        const rows = new Map();
        const n = e.firstChild;
        for (let i = 0; i < n.data.length; i++) {
          if (!n.data[i].trim()) continue;
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + 1);
          for (const q of r.getClientRects()) {
            if (q.width < 0.5) continue;
            const k = Math.round(q.top);
            rows.set(k, Math.min(rows.has(k) ? rows.get(k) : Infinity, q.left - b.left));
          }
        }
        return { ch, edge: parseFloat(c.borderLeftWidth), padLeft: parseFloat(c.paddingLeft), lefts: [...rows.values()].map((l) => Math.round(l * 100) / 100) };
      }, WRAP.command), 10000, 200);
      check(!!plain && plain.lefts.length >= 6 && near(plain.padLeft, 8 + 2 * plain.ch) && plain.lefts.every((l) => near(l, plain.edge + 8 + 2 * plain.ch)),
        'read out for a screen reader, the command box holds the command as it is, one run of text whose every row starts 2ch past the "$"', plain);
    } finally {
      await reader(false).catch(() => {});
    }
    const back = await until(async () => { const x = await f.evaluate(readWrap, WRAP.step); return x && x.lines.length === 2 && x.lines[0].cls === 'cmd-line cmd-chain' ? x : null; }, 15000, 200);
    check(!!back, 'and in its lines again once the screen reader is off', back && back.lines.map((l) => l.cls));

    await f.locator('.permission:not(.settled) .perm-actions > button[data-decision]').first().click();
    const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' || null, 30000, 300);
    check(!!done, 'the turn ends once the command is allowed', await f.evaluate(() => document.body.innerText.slice(-300)));
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readWrap };
