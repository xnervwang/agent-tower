// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code shell call's box as the Claude Code panel's new look frames a Bash row's box, and the box of what a
 * command running in the foreground has printed so far, joined under its card, for test/vscode/chat/run.js on the
 * stand-in claude program (helper/stand-in-turns/claude-shell-frame.js, helper/stand-in-profiles/claude-shell-frame.js;
 * chat/media/claude-row-look.css, chat/media/claude-live-box.js):
 *
 *   rows       each row of the box with the same room all round, the command's row its line and that room over and
 *              under it, what is in it as far in at both sides; the line under a command of 41 characters right under
 *              the command's row, thin; the box of a folded output holding its foot whole, with no more than a line
 *              under it
 *   foot       under a folded output its count of more lines a button on a line of the output's, no more than two of
 *              them high, starting under the output's last line and not over it, and Open in editor beside it on the
 *              same middle line, a line of the output's high
 *   fill       the page's well: faintly lighter than a dark tab, faintly darker than a light one, nothing in a high
 *              contrast theme; in the side bar darker than a dark side bar and the editor's background in a light one
 *   live box   while a command runs in the foreground, once the program says what it printed, a box right under its
 *              card with that, the card's lower edge the box's divider and its lower corners square; under a command of
 *              one row outside a high contrast theme no line at all and the output at the box's top; the box's sides and
 *              foot the card's thin edge, its lower corners round, a little room under it, its fill the card's; twelve
 *              lines high at most, scrolled to its end, where no more than a line fades at its top and nothing at its
 *              foot, and back at its top nothing at its top and up to a line and a half at its foot; once
 *              the command ends, no box; a log at its end stays there as the box grows
 *   bars       the page's probe of the system's scroll bars (chat/media/claude-standing-bars.js) turned to a bar that
 *              floats, to one that takes room and back, as a change of the system's setting turns it, the log narrower
 *              with the body's data-standing-bars as its lane is where the bars float: the body follows the probe each
 *              way, and the page reports no ResizeObserver loop for the log's width changing with it
 *
 * Sizes that should match within half a pixel, told against the page's own line height; colours as the panel's formulas give them from
 * the theme's colours, worked out in the page, a channel off by one at most and .01 of alpha. Read in Dark 2026, Light
 * 2026, Default High Contrast and, for the boxes that ended, Default High Contrast Light, in a tab; the fill in the side
 * bar too, shown first with its home page as a step before may leave it, on the page of the conversation New
 * Conversation in Side Bar started, as the side bar names it once the command is done, not a page the side bar showed
 * before it; that page stays the one the side bar built for it while its turn runs. The theme, the engine, the tab and
 * the side bar are put back.
 */
const { NEW_IN_SIDEBAR } = require('./window');
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { FRAME } = require('../helper/stand-in-turns/claude-shell-frame');
const { BOX } = require('../helper/stand-in-turns/claude-shell-box');
const { CHAT } = require('./window');

const SLACK = 0.5;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out, an edge a whole number
   of screen pixels (screen-px.js). */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);
const SIDE = '#workbench\\.parts\\.auxiliarybar';

/* In the page: the theme's kind, the colours the panel's formulas give from the theme's (want), and each shell call's
   box: its command, its rows, its foot, its fill and edge, and the live box under its card with the card's lower edge;
   each colour [r, g, b, a] (0..255, a 0..1), each place in px from the box's top. */
function readFrame() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('span');
  document.body.append(probe);
  const resolve = (f) => { probe.style.color = ''; probe.style.color = f; return probe.style.color ? rgba(getComputedStyle(probe).color) : null; };
  const r2 = (n) => Math.round(n * 100) / 100;
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const body = document.body.classList;
  const kind = body.contains('vscode-high-contrast-light') ? 'high-contrast-light' : body.contains('vscode-high-contrast') ? 'high-contrast'
    : body.contains('vscode-light') ? 'light' : 'dark';
  const hc = kind.startsWith('high-contrast');
  const place = document.documentElement.dataset.place || '';
  const root = getComputedStyle(document.documentElement);
  const v = (n) => root.getPropertyValue(n).trim();
  const fg = v('--vscode-foreground');
  const bg = place === 'tab' ? v('--vscode-editor-background') : v('--vscode-sideBar-background');
  const primary = kind === 'dark' ? `oklab(from ${fg} max(l, clamp(0, (l - .45) * 1000, .79)) a b)`
    : kind === 'light' ? `oklab(from ${fg} min(l, max(.5, (l - .73) * 1000)) a b)` : fg;
  const well = hc ? 'transparent' : place === 'tab' ? (kind === 'dark' ? '#ffffff0b' : '#00000008') : (kind === 'dark' ? '#00000042' : v('--vscode-editor-background'));
  const want = {
    edge: hc ? resolve(v('--vscode-contrastBorder')) : kind === 'light' ? resolve(`color-mix(in srgb, ${primary} 11%, transparent)`)
      : resolve(`oklab(from ${bg} .32 a b / clamp(0, (.2 - l) * 99, 1))`),
    line: hc ? resolve(v('--vscode-contrastBorder')) : resolve(`color-mix(in srgb, ${primary} 14%, transparent)`),
    well: resolve(well),
  };
  const edgeOf = (c, s) => ({ width: c[`border${s}Style`] === 'none' ? 0 : parseFloat(c[`border${s}Width`]), color: rgba(c[`border${s}Color`]) });
  const boxes = [...document.querySelectorAll('#log .tool.cc-shell.open')].filter(shown).map((row) => {
    const box = row.querySelector(':scope > .tool-body');
    const b = box.getBoundingClientRect();
    const c = getComputedStyle(box);
    const rows = [...box.querySelectorAll(':scope > .tool-row')].filter(shown);
    const pre = rows[1] ? rows[1].querySelector('pre') : null;
    const lines = pre ? [...pre.querySelectorAll('.out-line')] : [];
    const last = lines.length ? lines[lines.length - 1].getBoundingClientRect() : null;
    const at = (e) => { if (!shown(e)) return null; const x = e.getBoundingClientRect(); const s = getComputedStyle(e); return { top: r2(x.top - b.top), bottom: r2(x.bottom - b.top), h: r2(x.height), lh: parseFloat(s.lineHeight), margin: s.margin }; };
    const live = row.querySelector(':scope > .cc-live-box');
    const lb = shown(live) ? live.getBoundingClientRect() : null;
    const lc = lb ? getComputedStyle(live) : null;
    const out = lb ? live.querySelector('.cc-live-out') : null;
    return {
      command: (rows[0] && rows[0].querySelector('pre') || {}).textContent || '', h: r2(b.height), fill: rgba(c.backgroundColor),
      edge: ['Top', 'Right', 'Left'].map((s) => edgeOf(c, s)), bottom: edgeOf(c, 'Bottom'), bottomRadius: [c.borderBottomLeftRadius, c.borderBottomRightRadius], marginBottom: parseFloat(c.marginBottom),
      rows: rows.map((r) => ({ top: r2(r.getBoundingClientRect().top - b.top), h: r2(r.getBoundingClientRect().height), padding: getComputedStyle(r).padding, line: edgeOf(getComputedStyle(r), 'Top') })),
      line: rows[1] ? parseFloat(getComputedStyle(rows[1].querySelector('pre') || rows[1]).lineHeight) : parseFloat(getComputedStyle(rows[0].querySelector('pre')).lineHeight),
      /* The command's box: its padding at the top, right and bottom, and how far in its first row starts, its padding
         at the left and its indent together, as a wrapped command's later rows hang further in (claude-call-marks.css). */
      pre: rows[0] && rows[0].querySelector('pre') ? (() => { const s = getComputedStyle(rows[0].querySelector('pre'));
        return { sides: [s.paddingTop, s.paddingRight, s.paddingBottom], start: r2(parseFloat(s.paddingLeft) + parseFloat(s.textIndent)) }; })() : null,
      lastLine: last ? r2(last.bottom - b.top) : null, lines: lines.length,
      more: at(row.querySelector('.out-more:not([hidden])')), open: at(row.querySelector('.out-open:not([hidden])')),
      moreText: (row.querySelector('.out-more:not([hidden])') || {}).textContent || '',
      cardLive: row.classList.contains('cc-live'), cardOne: row.classList.contains('cc-live-one'),
      live: lb && {
        top: r2(lb.top - b.bottom), h: r2(lb.height), fill: rgba(lc.backgroundColor), top0: edgeOf(lc, 'Top'),
        edge: ['Right', 'Bottom', 'Left'].map((s) => edgeOf(lc, s)), radius: [lc.borderTopLeftRadius, lc.borderTopRightRadius, lc.borderBottomRightRadius, lc.borderBottomLeftRadius],
        marginBottom: parseFloat(lc.marginBottom), outTop: parseFloat(getComputedStyle(out).paddingTop),
        outH: r2(out.clientHeight - parseFloat(getComputedStyle(out).paddingTop) - parseFloat(getComputedStyle(out).paddingBottom)), outLine: parseFloat(getComputedStyle(out).lineHeight),
        scrolls: out.scrollHeight - out.clientHeight > 1, atEnd: out.scrollHeight - out.scrollTop - out.clientHeight < 4,
        above: getComputedStyle(out).getPropertyValue('--cc-live-above').trim(), below: getComputedStyle(out).getPropertyValue('--cc-live-below').trim(),
        printed: [...out.querySelectorAll('span')].map((s) => s.textContent.replace(/\n$/, '')),
      },
    };
  });
  probe.remove();
  const log = document.getElementById('log');
  return { kind, place, theme: document.body.dataset.vscodeThemeName || '', want, boxes, logAtEnd: !!log && log.scrollHeight - log.scrollTop - log.clientHeight < 40,
    logAt: log && { top: log.scrollTop, height: log.scrollHeight, view: log.clientHeight, jump: !!document.getElementById('toBottom') && !document.getElementById('toBottom').hidden } };
}

function same(a, b) {
  if (!a || !b) return false;
  return a.slice(0, 3).every((x, i) => Math.abs(x - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
}
const near = (a, b, d = SLACK) => SP.near(a, b, PX, d);
/* Whether a border's width `w` (a number of pixels) is a thin edge: one screen pixel at least, 2px at most. */
const hairline = (w) => w >= Math.min(1, PX) - 0.02 && w <= 2;
/* A fade's length as the page writes it ('0.5lh', '16px', '0px') in pixels, a line being `line` high. */
const fadeOf = (v, line) => { const n = parseFloat(v); return /lh$/.test(String(v)) ? n * line : n; };
/* The four sides of a computed padding ('6px', '0px 4px', …) as numbers. */
const sides = (pad) => { const v = String(pad).split(/\s+/).map(parseFloat); return [v[0], v[1] ?? v[0], v[2] ?? v[0], v[3] ?? v[1] ?? v[0]]; };
/* The height of a folded output's count of more lines, its line `lh` high: 8px more, 3px over and under its words
   inside a 1px edge that shows nothing (claude-row-look.css), the edge as a screen of pixel `px` draws it. The step no
   longer checks it; the unit check of zoomed-out lengths (claude-zoomed-output.test.js) still does. */
const moreHigh = (lh, px) => lh + 6 + 2 * SP.edge(1, px);
/* The height of the box of a folded output of lines `line` high: its seven lines and 23px, the box's edge over and
   under them, the count's two edges and 19px; in a high contrast theme (`hc`) 30px, with the line over the output, an
   edge, and 6px more. Kept for that unit check too. */
const foldedHigh = (line, hc, px) => 7 * line + (hc ? 25 + 5 * SP.edge(1, px) : 19 + 4 * SP.edge(1, px));

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  PX = await SP.screenPx(page);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const engineWas = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.engine").globalValue;');
  /* Whether the side bar the conversation opens in is shown, read before it is opened, so that the step leaves it as it
     was: left open, it narrows the editor area for the steps after this one. */
  const sideShown = () => page.evaluate((s) => { const a = document.querySelector(s); return !!a && !!a.offsetParent; }, SIDE).catch(() => false);
  let sideWas = null;
  const setting = (key, value) => call('const [k, v] = arg; const i = k.lastIndexOf("."); await vscode.workspace.getConfiguration(k.slice(0, i)).update(k.slice(i + 1), v === null ? undefined : v, vscode.ConfigurationTarget.Global); return true;', [key, value === undefined ? null : value]);
  const theme = (n) => setting('workbench.colorTheme', n);
  const go = path.join(t.root, 'claude-shell-frame-go');
  fs.mkdirSync(go, { recursive: true });
  await theme('Dark 2026');
  const c = await common.open(t, 'shell-frame', { CLAUDE_STAND_IN_PROFILE: 'claude-shell-frame', CLAUDE_STAND_IN_GO: go });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  /* The page once VS Code has given it theme `name` of kind `tag`, with `test` true of what it reads. */
  const read = async (f, tag, name, test) => (await until(async () => {
    const x = await f.evaluate(readFrame).catch(() => null);
    return x && x.kind === tag && x.theme === name && test(x) ? x : null;
  }, 20000, 200)) || f.evaluate(readFrame).catch(() => null);
  try {
    await c.send('[turn:claude-shell-frame] Run the commands.');

    /* ---------- while a command runs in the foreground ---------- */
    for (const live of FRAME.live) {
      const words = live.printed.trimEnd().split('\n');
      const LIVE_THEMES = live.oneRow ? [['Dark 2026', 'dark', 'Dark 2026'], ['Light 2026', 'light', 'Light 2026'], ['Default High Contrast', 'high-contrast', 'Dark High Contrast']]
        : [['Dark 2026', 'dark', 'Dark 2026']];
      for (const [themeName, tag, name] of LIVE_THEMES) {
        await theme(themeName);
        const v = await read(c.f, tag, name, (x) => x.boxes.some((b) => b.command === live.command && b.live && b.live.printed.join('\n') === words.join('\n')));
        const b = v && v.boxes.find((x) => x.command === live.command);
        if (!check(!!b && !!b.live, `${name}: while "${live.command}" runs in the foreground, what it printed is in a box under its card`, v && v.boxes.map((x) => [x.command, !!x.live]))) continue;
        const hc = tag.startsWith('high-contrast');
        const lined = hc || !live.oneRow;
        check(b.cardLive && b.cardOne === live.oneRow, `${name}: the card is joined to it${live.oneRow ? ', its command of one row so marked' : ''}`, { live: b.cardLive, one: b.cardOne });
        check(b.live.printed.join('\n') === words.join('\n'), `${name}: the box shows each line the command printed, the last one first seen at its end`, b.live.printed);
        if (tag === 'dark') {
          const end = await until(async () => { const x = await c.f.evaluate(readFrame).catch(() => null); return x && x.logAtEnd ? x : null; }, 5000, 100);
          check(!!end, `${name}: the log stays at its end as the box grows under the card`, end ? true : (await c.f.evaluate(readFrame).catch(() => null) || {}).logAt);
        }
        check(near(b.live.top, 0), `${name}: the box starts right where the card ends`, b.live.top);
        check(lined ? hairline(b.bottom.width) && same(b.bottom.color, v.want.line) : b.bottom.width === 0,
          `${name}: ${lined ? 'the card\'s lower edge is the box\'s divider, a thin line in the panel\'s colour for it' : 'no line parts the card from the box under a command of one row'}`, { bottom: b.bottom, want: v.want.line });
        check(b.bottomRadius.every((r) => parseFloat(r) === 0) && b.marginBottom === 0, `${name}: the card's lower corners are square and nothing parts it from the box`, { radius: b.bottomRadius, margin: b.marginBottom });
        check(b.live.top0.width === 0 && b.live.edge.every((e) => hairline(e.width) && same(e.color, v.want.edge)),
          `${name}: the box has the card's edge at its sides and foot and none at its top`, { top: b.live.top0, edge: b.live.edge, want: v.want.edge });
        const rad = b.live.radius.map(parseFloat);
        check(rad[0] === 0 && rad[1] === 0 && rad[2] > 0 && near(rad[2], rad[3]) && rad[2] <= b.live.h / 2 && b.live.marginBottom > 0 && b.live.marginBottom <= b.live.outLine
          && same(b.live.fill, b.fill) && same(b.live.fill, v.want.well),
          `${name}: its top corners square and its lower ones round, a little room under it before the next row, and its fill the card's, the page's well`, { radius: b.live.radius, margin: b.live.marginBottom, fill: b.live.fill, card: b.fill, want: v.want.well });
        check(live.oneRow && !hc ? b.live.outTop === 0 : b.live.outTop > 0 && b.live.outTop <= b.live.outLine,
          `${name}: its output starts ${live.oneRow && !hc ? 'at its top' : 'a little under its top'}`, b.live.outTop);
        if (!live.oneRow) {
          /* Sixteen lines in a box of twelve: scrolled to its end as they came, its top line half faded, its foot not. */
          check(b.live.scrolls && b.live.atEnd && near(b.live.outH, 12 * b.live.outLine), `${name}: the box shows twelve lines of the sixteen, scrolled to its end`, b.live);
          const above = fadeOf(b.live.above, b.live.outLine), below = fadeOf(b.live.below, b.live.outLine);
          check(above > 0 && above <= b.live.outLine && below === 0, `${name}: scrolled to its end, no more than a line fades at its top and nothing at its foot`, { above: b.live.above, below: b.live.below });
          await c.f.evaluate(() => { const o = [...document.querySelectorAll('.cc-live-out')].pop(); if (o) o.scrollTop = 0; });
          const top = await until(async () => { const x = await c.f.evaluate(readFrame).catch(() => null); const y = x && x.boxes.find((z) => z.command === live.command); return y && y.live && !y.live.atEnd && fadeOf(y.live.above, y.live.outLine) === 0 && fadeOf(y.live.below, y.live.outLine) > 0 && fadeOf(y.live.below, y.live.outLine) <= y.live.outLine * 1.5 ? y.live : null; }, 5000, 100);
          check(!!top, `${name}: scrolled back to its top, nothing fades there and up to a line and a half fades at its foot`, top);
          await c.f.evaluate(() => { const o = [...document.querySelectorAll('.cc-live-out')].pop(); if (o) o.scrollTop = o.scrollHeight; });
        }
        const opts = { features: ['claude-shell-frame'], part: common.EDITOR,
          expect: live.oneRow
            ? `A Claude Code conversation in ${name} whose last Bash row, "$ sleep 30", runs: under the command, in one box with it, "tick 1", "tick 2" and "tick 3", ${hc ? 'a line in the contrast colour between the command and those lines' : 'no line between the command and those lines'}, the box's corners round only at its top and at its foot. Not: two boxes with a gap between them, a line under "$ sleep 30"${hc ? ' missing' : ''}.`
            : `A Claude Code conversation in ${name} whose last Bash row, the long "for" loop, runs: under the command a faint line, then in the same box twelve lines of ticks ending with "tick 16" at its foot, the top one faded. Not: two boxes with a gap between them, no line under the command, a box taller than twelve lines.` };
        if (live.oneRow && tag === 'dark') await shot('claude-shell-frame-01-live-one-dark', opts);
        else if (live.oneRow && tag === 'light') await shot('claude-shell-frame-02-live-one-light', opts);
        else if (live.oneRow) await shot('claude-shell-frame-03-live-one-high-contrast', opts);
        else await shot('claude-shell-frame-04-live-long-dark', opts);
      }
      await theme('Dark 2026');
      fs.writeFileSync(path.join(go, live.key), 'go');
      const ended = await until(async () => { const x = await c.f.evaluate(readFrame).catch(() => null); const b = x && x.boxes.find((y) => y.command === live.command); return b && !b.live && !b.cardLive && b.rows.length === 2 ? b : null; }, 20000, 200);
      check(!!ended, `once "${live.command}" ends its box goes, the card on its own with the output in it`, ended);
    }
    const ended = await c.ended(FRAME.done);
    check(!!ended, 'the turn of the commands ends', ended && ended.log.slice(-400));
    common.drewCleanly(check, ended, 'the boxes of the commands');

    /* ---------- a row that grows just before the frame that marks it drawn, under a log at its end ---------- */
    /* The page marks a row of the log drawn a frame after the browser reports the row's height, and the frame that marks
       it lays it out at the height the browser recorded for it until the browser finds it in sight later in that frame.
       The card of a running command whose box shows its lines between those two frames grows by them, and the log,
       scrolled to its end in the frame that marks it, would stop short of the card by that much and stay there, as it
       did on Windows. Here a row put at the log's end grows from 30px to 250px in the task after its height is reported,
       by what it holds, as a card grows by its box (a row's own height would hold it at that height when skipped), and
       that task also asks the page for the frame that puts the log at its end, through a change of style on the page's
       root, as a theme's change makes. */
    {
      const at = await until(async () => { const x = await c.f.evaluate(readFrame).catch(() => null); return x && x.logAtEnd ? x : null; }, 5000, 100);
      if (check(!!at, 'the log is at its end once the commands ended', at ? true : (await c.f.evaluate(readFrame).catch(() => null) || {}).logAt)) {
        const grew = await c.f.evaluate(() => new Promise((done) => {
          const log = document.getElementById('log');
          const row = document.createElement('div');
          row.className = 'shell-frame-probe';
          const inner = document.createElement('div');
          inner.style.height = '30px';
          row.append(inner);
          const seen = new ResizeObserver(() => {
            seen.disconnect();
            const ch = new MessageChannel();
            ch.port1.onmessage = () => {
              inner.style.height = '250px';
              document.documentElement.style.setProperty('--shell-frame-probe', '1');
              done(true);
            };
            ch.port2.postMessage(0);
          });
          log.insertBefore(row, document.getElementById('status'));
          seen.observe(row);
          setTimeout(() => done(false), 3000);
        })).catch(() => false);
        const kept = grew && await until(async () => { const x = await c.f.evaluate(readFrame).catch(() => null); return x && x.logAtEnd ? x : null; }, 3000, 100);
        check(!!kept, 'a log at its end stays there when a row at its end grows 220px just before the frame that marks the row drawn',
          kept ? true : { grew, at: (await c.f.evaluate(readFrame).catch(() => null) || {}).logAt });
        await c.f.evaluate(() => {
          for (const e of document.querySelectorAll('#log > .shell-frame-probe')) e.remove();
          document.documentElement.style.removeProperty('--shell-frame-probe');
          document.getElementById('log').scrollTop = 1e9;
        }).catch(() => {});
      }
    }

    /* ---------- the boxes of commands that ended ---------- */
    for (const [themeName, tag, name] of [['Dark 2026', 'dark', 'Dark 2026'], ['Light 2026', 'light', 'Light 2026'],
      ['Default High Contrast', 'high-contrast', 'Dark High Contrast'], ['Default High Contrast Light', 'high-contrast-light', 'Light High Contrast']]) {
      await theme(themeName);
      const v = await read(c.f, tag, name, (x) => x.boxes.length >= 2 + FRAME.live.length);
      if (!check(!!v, `${name}: the boxes of the commands are open`, v)) continue;
      const hc = tag.startsWith('high-contrast');
      for (const b of v.boxes) {
        check(same(b.fill, v.want.well), `${name}: the box of "${b.command.replace(/\n/g, '\\n')}" is filled with the page's well`, { fill: b.fill, want: v.want.well });
        const pads = b.rows.map((r) => sides(r.padding));
        const room = pads.length ? pads[0][0] : NaN;
        const ps = b.pre ? b.pre.sides.map(parseFloat) : [];
        check(pads.every((p) => p.every((x) => near(x, room))) && room > 0 && room <= b.line && !!b.pre && near(ps[0], ps[2]) && Math.abs(b.pre.start - ps[1]) <= SLACK && ps[1] >= 0 && ps[1] <= b.line / 2,
          `${name}: its rows have the same room all round, what is in them as far in at both sides, its first row too`, { rows: b.rows, pre: b.pre });
        check(near(b.rows[0].h, b.line + 2 * room), `${name}: the command's row of "${b.command}" is its line and that room over and under it`, { row: b.rows[0].h, line: b.line, room });
      }
      const long = v.boxes.find((b) => b.command === FRAME.long.command);
      if (check(!!long && !!long.more && !!long.open, `${name}: the box of "${FRAME.long.command}" shows its count of more lines and Open in editor`, long)) {
        check(long.moreText.trim() === `${FRAME.long.more} more lines`, `${name}: the count says ${FRAME.long.more} more lines`, long.moreText);
        check(near(long.more.lh, long.line) && long.more.h >= long.more.lh - SLACK && long.more.h <= long.more.lh * 2, `${name}: the count's button is on a line of the output's, no more than two of them high`, long.more);
        const mid = (x) => x.top + x.h / 2;
        check(long.more.top >= long.lastLine - SP.edge(1, PX) - SLACK && long.more.top <= long.lastLine + long.line && Math.abs(mid(long.more) - mid(long.open)) <= tol(1) && near(long.open.h, long.line),
          `${name}: the button starts under the output's last line, not over it, Open in editor beside it on the same middle line, a line of the output's high`, { more: long.more, open: long.open, last: long.lastLine });
        const foot = Math.max(long.more.bottom, long.open.bottom);
        check(long.h >= foot - SLACK && long.h - foot <= long.line, `${name}: the box holds its foot whole, with no more than a line under it`, { h: long.h, foot, line: long.line });
      }
      const parted = v.boxes.find((b) => b.command === FRAME.parted.command);
      if (check(!!parted && parted.rows.length === 2, `${name}: the box of the 41-character command has its output's row`, parted)) {
        check(near(parted.rows[1].top, parted.rows[0].top + parted.rows[0].h), `${name}: the line over its output is right under the command's row`, { line: parted.rows[1].top, row: parted.rows[0] });
        check(hairline(parted.rows[1].line.width) && same(parted.rows[1].line.color, v.want.line), `${name}: that line is drawn, thin, in the panel's colour for it`, { line: parted.rows[1].line, want: v.want.line });
      }
      const opts = { features: ['claude-shell-frame'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name} with four Bash boxes: "ls src" with five lines of output and under them, a little apart, "7 more lines" with an arrow at the left and Open in editor at the right; the 41-character "ls -la src && echo ..." with a line between it and its output; "sleep 30" and the "for" loop each with their ticks. Each command a little under its box's top, with as much room over it as under it. Not: a count of more lines pressed against the last line of output, a box with a live part under it.` };
      if (tag === 'dark') await shot('claude-shell-frame-05-dark', opts);
      else if (tag === 'light') await shot('claude-shell-frame-06-light', opts);
      else if (tag === 'high-contrast') await shot('claude-shell-frame-07-high-contrast', opts);
      else await shot('claude-shell-frame-08-high-contrast-light', opts);
    }

    /* ---------- the system's bars turning ---------- */
    await theme('Dark 2026');
    await read(c.f, 'dark', 'Dark 2026', (x) => x.boxes.length >= 2 + FRAME.live.length);
    /* The page's probe (a hidden block 50px wide that scrolls) turned as a change of the system's setting turns it, the
       same on every system: its bar taken away and its inner box 2px narrower than its own for a bar that takes room
       (`turn` 'stand'), as wide for one that floats ('float'), as the page made it (null); while it is turned, the log
       2px narrower with the body's attribute, as the log's lane changes with it where the system's bars float (a
       page's style of the step's own, gone with the probe's). The body's attribute, the log's width and the
       ResizeObserver loops the page has reported; the log's width that of its content box, which the page's observer
       watches. */
    const bars = (turn) => c.f.evaluate((how) => {
      const probe = [...document.body.children].find((e) => e.getAttribute('aria-hidden') === 'true' && /overflow-y: scroll/.test(e.style.cssText) && /width: 50px/.test(e.style.cssText));
      if (!probe) return null;
      if (how !== undefined) {
        probe.dataset.testWas = probe.dataset.testWas || probe.style.cssText;
        let lane = document.getElementById('test-bars-turn');
        if (how === null) { probe.style.cssText = probe.dataset.testWas; delete probe.dataset.testWas; if (lane) lane.remove(); } else {
          if (!lane) { lane = document.createElement('style'); lane.id = 'test-bars-turn'; lane.textContent = 'body[data-standing-bars] #log { padding-right: 2px !important; }'; document.head.append(lane); }
          probe.style.scrollbarWidth = 'none';
          probe.style.boxSizing = 'border-box';
          probe.style.borderRight = how === 'stand' ? '2px solid transparent' : '0';
        }
      }
      const log = document.getElementById('log');
      const ls = log ? getComputedStyle(log) : null;
      return { attr: document.body.hasAttribute('data-standing-bars'), width: log ? Math.round((log.clientWidth - parseFloat(ls.paddingLeft) - parseFloat(ls.paddingRight)) * 100) / 100 : null,
        loops: (window.__t3Errors || []).filter((x) => /ResizeObserver loop/.test(x)) };
    }, turn).catch(() => null);
    const barsAre = (attr) => until(async () => { const x = await bars(); return x && x.attr === attr ? x : null; }, 5000, 50);
    /* Two frames, for a loop the last one met to be reported. */
    const frames = () => c.f.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))).catch(() => {});
    const barsWere = await bars();
    if (check(!!barsWere, 'the page has its probe of the system\'s scroll bars', barsWere)) {
      await bars('float');
      const floated = await barsAre(false);
      await frames();
      await bars('stand');
      const stood = await barsAre(true);
      await frames();
      await bars(null);
      const put = await barsAre(barsWere.attr);
      await frames();
      const after = await bars();
      check(!!floated && !!stood && !!put, 'the body loses data-standing-bars as the probe\'s bar floats, has it as the bar takes room, and is as it was once the probe is', { was: barsWere, floated, stood, put });
      check(!!floated && !!stood && stood.width !== floated.width, 'the log\'s width changes with the attribute', { floated: floated && floated.width, stood: stood && stood.width });
      check(!!after && after.loops.length === 0, 'as the system\'s bars turn, the page reports no ResizeObserver loop', after && after.loops);
      await shot('claude-shell-frame-10-bars-turned', { features: ['claude-standing-bars-turn'], part: common.EDITOR,
        expect: 'The Claude Code conversation in Dark 2026 with its four Bash boxes, after the system\'s scroll bars were turned to float over the page, to take room and back: the log\'s scroll bar at its right edge where it was, the boxes where they were. Not: an error box or "Something went wrong", a box moved sideways or cut at its right.' });
    }

    /* ---------- the fill in the side bar ---------- */
    sideWas = await sideShown();
    /* The side bar shown first with its home page, as a step before this one that closes only its conversation
       leaves it. */
    if (!sideWas) await call('await vscode.commands.executeCommand("agentTower.chat.sidebarSecondary.focus"); return true;').catch(() => {});
    check(sideWas || !!(await until(async () => (await sideShown()) || null, 10000, 100)),
      'the secondary side bar is shown before a conversation is started in it, as a step before this one may leave it', { sideWas });
    await theme('Dark 2026');
    await setting('agentTower.chat.engine', 'claude');
    /* The side bar's pages with a message box: each its conversation, its agent and when its document began, which
       tells a page built again from the one it replaced. */
    const sidePages = async () => {
      const out = [];
      for (const fr of page.frames()) {
        try {
          const x = await fr.evaluate(() => (document.getElementById('input') && document.documentElement.dataset.place === 'sidebar'
            ? { id: document.body.dataset.conversation || '', agent: document.body.dataset.agent || '', born: Math.round(performance.timeOrigin) } : null));
          if (x) out.push({ ...x, fr });
        } catch (_) { /* detached or not ready */ }
      }
      return out;
    };
    const plain = (xs) => xs.map(({ fr, ...x }) => x);
    const before = plain(await sidePages());
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
    await call(NEW_IN_SIDEBAR).catch(() => {});
    /* The conversation the command started, which the side bar holds once the command is done, and its page; not a page
       the side bar showed before it, such as that of a conversation it made to wait for a first message while the
       agent for new conversations changed, whose frame goes once the started one takes its place. */
    const id = ((await call(`${CHAT} return api.test.sidebar();`).catch(() => null)) || {}).current || '';
    const found = id ? await until(async () => (await sidePages()).find((x) => x.id === id && x.agent === 'Claude Code') || null, 30000, 300) : null;
    const side = found ? found.fr : null;
    console.log(`  note  claude shell frame: the side bar's pages before New Conversation in Side Bar ${JSON.stringify(before)}; the one it started ${JSON.stringify({ id, born: found ? found.born : null })}, beside ${JSON.stringify(plain(await sidePages()))}`);
    if (check(!!side, 'a Claude Code conversation started in the side bar shows its page there', { id, before })) {
      await side.fill('#input', '[turn:claude-shell-box] Run the four commands.');
      await side.press('#input', 'Enter');
      const done = await until(async () => { const s = await side.evaluate(common.pageState).catch(() => null); return s && s.status === 'idle' && s.log.includes(BOX.done) ? s : null; }, 60000, 300);
      check(!!done, 'the side bar\'s turn of four commands ends', done && done.log.slice(-300));
      const kept = (await sidePages()).filter((x) => x.id === id);
      check(kept.length === 1 && kept[0].born === found.born && kept[0].fr === side, 'the side bar keeps the page it built for that conversation while its turn runs, not one built again',
        { first: found.born, now: plain(kept) });
      for (const [themeName, tag, name] of [['Dark 2026', 'dark', 'Dark 2026'], ['Light 2026', 'light', 'Light 2026'], ['Default High Contrast', 'high-contrast', 'Dark High Contrast']]) {
        await theme(themeName);
        const v = await read(side, tag, name, (x) => x.place === 'sidebar' && x.boxes.length === BOX.calls.length);
        check(!!v && v.boxes.length === BOX.calls.length && v.boxes.every((b) => same(b.fill, v.want.well)),
          `${name}: in the side bar each command's box is filled with the page's well, ${tag === 'dark' ? 'darker than the side bar' : tag === 'light' ? 'the editor\'s background' : 'nothing'}`, v && { fills: v.boxes.map((b) => b.fill), want: v.want.well });
        if (tag === 'light') {
          await shot('claude-shell-frame-09-side-light', { features: ['claude-shell-frame'], part: SIDE,
            expect: 'A Claude Code conversation in the side bar in Light 2026 with four Bash boxes, each white like the editor, standing out a little from the side bar\'s light grey, with a faint grey hairline round it. Not: boxes greyer than the side bar.' });
        }
      }
      await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    }
  } finally {
    for (const live of FRAME.live) { try { fs.writeFileSync(path.join(go, live.key), 'go'); } catch (_) { /* gone */ } }
    await setting('agentTower.chat.engine', engineWas === undefined ? null : engineWas).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    if (sideWas === false && await sideShown()) {
      await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
      await until(async () => !(await sideShown()), 10000, 100);
    }
    await c.close();
  }
}

module.exports = { run, readFrame, moreHigh, foldedHigh };
