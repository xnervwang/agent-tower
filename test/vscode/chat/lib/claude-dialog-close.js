// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The close button in the head of the dialogs of a Claude Code page as the Claude Code panel's new look draws it, the
 * one cross its dialogs share, for test/vscode/chat/run.js on the stand-in claude program, in Dark Modern, Light
 * Modern, Default High Contrast and Default High Contrast Light (media/claude-signs.js, claude-look.css): in Status
 * (/status), Slash commands (/help), Context usage (a click on the context ring) and Claude in Chrome (opened as the
 * host opens it, with claudeChromeOpen: the stand-in offers no Claude in Chrome, so /chrome is not listed), the button
 * 28px square and its right edge 9px in from the dialog's, holding no glyph of the icon font but an SVG cross 16 units
 * square, drawn corner to corner 3.625 units in, the panel's icon size, stroked 1.25px with round ends and not filled,
 * in the button's colour and in its middle. The button's colour is the panel's quiet ink for a dialog, worked out in
 * the page from the theme's colours by the panel's formulas (claude-styleset.js EXPECT), a channel off by one at most;
 * each length within half a pixel. The channel setting and the theme are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const { inks, EXPECT } = require('./claude-styleset');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = 'Reply with the single word ready.';
const CROSS = 'M3.625 3.625 12.375 12.375M12.375 3.625 3.625 12.375';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast'], ['light high contrast', 'Default High Contrast Light', 'vscode-high-contrast-light']]);
/* The panel's quiet ink for a dialog, which its close button takes: in a dark theme the text colour 86% over the raised
   surface, at a lightness of at most .76; in a light one its quiet ink; in a high contrast one the theme's description
   colour. */
const QUIET = Object.freeze({
  'vscode-dark': { ...EXPECT.dark, want: 'oklab(from color-mix(in oklab, $P 86%, $RAISED) min(l, .76) a b / 1)' },
  'vscode-light': { ...EXPECT.light, want: '$QUIET' },
  'vscode-high-contrast': { P: 'var(--vscode-foreground)', want: 'var(--vscode-descriptionForeground)' },
  'vscode-high-contrast-light': { P: 'var(--vscode-foreground)', want: 'var(--vscode-descriptionForeground)' },
});
const DIALOGS = Object.freeze([['status', 'Status'], ['slash', 'Slash commands'], ['context', 'Context usage'], ['chrome', 'Claude in Chrome']]);

/* In the page: the panel's icon size for the chat's font size. */
function iconSize() {
  const probe = document.createElement('span');
  probe.style.display = 'inline-block';
  probe.style.width = 'clamp(16px, round(down, var(--vscode-chat-font-size, 13px) + 3px, 2px), 20px)';
  document.body.append(probe);
  const w = probe.getBoundingClientRect().width;
  probe.remove();
  return w;
}

/* In the page: the open dialog's title, its close button and what the button holds. */
function readClose() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const box = document.querySelector('.cl-cover > .cl-dialog-box');
  if (!box || !box.getClientRects().length) return { open: false };
  const head = box.querySelector('.cl-dialog-head');
  const x = head ? head.querySelector(':scope > .cl-icon-btn:last-child') : null;
  const out = { open: true, title: ((box.querySelector('.cl-dialog-title') || {}).textContent || '').trim(), glyphs: head ? head.querySelectorAll('.codicon').length : -1 };
  if (!x) return out;
  const br = box.getBoundingClientRect(), xr = x.getBoundingClientRect(), xc = getComputedStyle(x);
  out.button = { w: xr.width, h: xr.height, fromRight: br.right - xr.right, color: rgba(xc.color), label: x.getAttribute('aria-label') || '', kids: x.children.length };
  const s = x.firstElementChild;
  if (s) {
    const sr = s.getBoundingClientRect(), line = s.firstElementChild, lc = line ? getComputedStyle(line) : null;
    out.mark = { tag: s.tagName.toLowerCase(), cls: String(s.getAttribute('class') || ''), viewBox: s.getAttribute('viewBox'), hidden: s.getAttribute('aria-hidden'),
      w: sr.width, h: sr.height, dx: sr.left + sr.width / 2 - (xr.left + xr.width / 2), dy: sr.top + sr.height / 2 - (xr.top + xr.height / 2),
      d: line ? line.getAttribute('d') : '', stroke: lc ? rgba(lc.stroke) : null, strokeWidth: lc ? parseFloat(lc.strokeWidth) : 0,
      cap: lc ? lc.strokeLinecap : '', join: lc ? lc.strokeLinejoin : '', fill: lc ? lc.fill : '' };
  }
  return out;
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, sleep, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-dialog-close.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in dialog close', 'claude-dialog-close', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w === MESSAGE)), 'the message goes to the stand-in program', sentIn(log));
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle' && !!document.getElementById('ring') && document.getElementById('ring').getClientRects().length > 0)) || null, 30000, 300);
    if (!check(!!idle, 'the stand-in answers the message, the turn ends and the context ring is shown', await f.evaluate(() => document.body.innerText.slice(-300)))) return;

    /* Opens dialog `name` as a person does (the host's claudeChromeOpen for Claude in Chrome); its reading once its
       head is drawn, or null. */
    const open = async (name, title) => {
      await pointerAway(page, f, until);
      if (name === 'status' || name === 'slash') {
        await f.fill('#input', name === 'status' ? '/status' : '/help');
        await f.press('#input', 'Enter');
      } else if (name === 'context') {
        await f.click('#ring');
      } else {
        await f.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { type: 'claudeChromeOpen' } })));
      }
      return until(async () => { const y = await f.evaluate(readClose); return y.open && y.title === title && y.mark ? y : null; }, 15000, 200);
    };
    const shut = async () => {
      await page.keyboard.press('Escape');
      return !!await until(async () => !(await f.evaluate(readClose)).open || null, 5000, 100);
    };

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x) && (x.includes('high-contrast') || !document.body.classList.contains('vscode-high-contrast')), kind)) || null, 15000, 200);
      const icon = await f.evaluate(iconSize);
      const want = (await f.evaluate(inks, QUIET[kind])).want;
      for (const [which, title] of DIALOGS) {
        const x = await open(which, title);
        if (!check(!!x, `${title} opens with a close button in its head (${name})`, await f.evaluate(readClose))) continue;
        const b = x.button, m = x.mark;
        check(b.label === 'Close' && b.kids === 1 && near(b.w, 28) && near(b.h, 28) && near(b.fromRight, 9),
          `${title}: × is a button named Close, 28px square, its right edge 9px in from the dialog's (${name})`, b);
        check(m.tag === 'svg' && m.cls === 'cl-sign cl-sign-close' && m.viewBox === '0 0 16 16' && m.hidden === 'true' && m.d === CROSS && x.glyphs === 0,
          `${title}: × is a cross drawn in lines, corner to corner 3.625 of its 16 units in, not a glyph of the icon font (${name})`, { mark: m, glyphs: x.glyphs });
        check(near(m.w, icon) && near(m.h, icon) && near(m.strokeWidth, 1.25, 0.01) && m.cap === 'round' && m.join === 'round' && m.fill === 'none',
          `${title}: the cross is ${icon}px square, stroked 1.25px with round ends and not filled (${name})`, { mark: m, icon });
        check(near(m.dx, 0) && near(m.dy, 0), `${title}: the cross is in the middle of the button (${name})`, { dx: m.dx, dy: m.dy });
        check(same(m.stroke, b.color) && same(b.color, want), `${title}: the cross is in the button's colour, the dialog's quiet ink (${name})`, { stroke: m.stroke, button: b.color, want });
        if (name === 'dark' && which === 'status') {
          await shot('claude-dialog-close-01-status-dark', { features: ['claude-dialog-close'], part: EDITOR,
            expect: 'A Claude Code chat tab in Dark Modern, the page dimmed under the dialog "Status" near the top of the page, with the orange line "Couldn\'t load status: Unsupported: get_status" under its title (the stand-in program gives no status). In the dialog\'s top right corner, level with the title, a thin grey cross of two even lines with round ends. The cross is not a font glyph: its lines are not thinner at their ends and not cut square, and there is no box or background round it.' });
        } else if (name === 'light' && which === 'slash') {
          await shot('claude-dialog-close-02-slash-light', { features: ['claude-dialog-close'], part: EDITOR,
            expect: 'A Claude Code chat tab in Light Modern, the page dimmed under the dialog "Slash commands", with the box "Filter commands…" under its title, the orange line "Unsupported: get_skills_dialog" (the stand-in program lists no skills) and a list of commands with their grey descriptions under it. In the dialog\'s top right corner, level with the title, a thin mid-grey cross of two even lines with round ends, on the dialog\'s white ground. There is no box or background round the cross and it is not darker than the commands\' grey descriptions.' });
        } else if (name === 'high contrast' && which === 'context') {
          await shot('claude-dialog-close-03-context-high-contrast', { features: ['claude-dialog-close'], part: EDITOR,
            expect: 'A Claude Code chat tab in Default High Contrast, black with a thin blue edge round the dialog "Context usage", which has the orange line "Couldn\'t load context usage: the agent gave no breakdown" (the stand-in program gives none), the model\'s name, the count of tokens in use and a bar under it. In the dialog\'s top right corner, level with the title, a light grey cross of two even lines with round ends on the black ground. There is no box or background round the cross.' });
        } else if (name === 'light high contrast' && which === 'chrome') {
          await shot('claude-dialog-close-04-chrome-high-contrast-light', { features: ['claude-dialog-close'], part: EDITOR,
            expect: 'A Claude Code chat tab in Default High Contrast Light, the page dimmed under the white dialog "Claude in Chrome" with a thin blue edge, which has the orange line "Unsupported: get_chrome_dialog" under its title (the stand-in program offers no Claude in Chrome). In the dialog\'s top right corner, level with the title, a dark grey cross of two even lines with round ends on the white ground. There is no box or background round the cross.' });
        }
        check(await shut(), `Esc closes ${title} (${name})`, await f.evaluate(readClose));
      }
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readClose, iconSize };
