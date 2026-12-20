// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Export session's marks and answers as the Claude Code panel's new look draws them, for test/vscode/chat/run.js on the
 * stand-in claude program, its profile (helper/stand-in-profiles/claude-export-marks.js) asking "Switch to bypass
 * permissions?" when Bypass permissions is chosen, in Dark Modern, Light Modern, Default High Contrast and Default High
 * Contrast Light (media/claude-export.js, claude-export.css, claude-look.css):
 *   ×          an SVG cross the panel's icon size, stroked 1.25 of its 16 units with round ends in the close button's
 *              colour, in the middle of the button
 *   the ring   Copy to clipboard, which has the focus, ringed 1px out by 1px in the page's accent with nothing of the
 *              dialog showing through it: the focus colour held to a lightness of .64 to .8 in a dark theme and .4 to
 *              .56 in a light one, the focus colour itself and 2px wide in a high contrast one
 *   hover      under the pointer the main answer's 1px inner edge in its hover fill; in a high contrast theme its edge
 *              in the accent and its fill the words' colour 14% into its fill (the button's words 12% into the
 *              button's colour in a light one), Save to file's edge in the accent and not filled
 *   the check  once copied, an SVG check before "Copied to clipboard" in Claude's success green (95,185,131 in a dark
 *              theme, 43,148,89 in a light one, 31,122,71 in a light high contrast one), 1px left of the line's start,
 *              half the line less half the mark down from its top, the words 4px after it
 *   bypass     "Switch to bypass permissions?" (dark and high contrast): its lit answer ringed and edged under the
 *              pointer as Export session's main answer is
 * Each colour is worked out in the page from the theme's own colours by the panel's formulas and compared a channel off
 * by one at most; each length within half a pixel. The channel setting, the setting that allows Bypass permissions (on
 * for the step, so that the mode menu lists it), the theme and the tab are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const SP = require('./screen-px');
const palette = require('../../../../chat/test/ui/palette');
const { pointerAway } = require('./pointer-away');

const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = '[turn:echo] Ready to export.';
const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'],
  ['high contrast', 'Default High Contrast', 'vscode-high-contrast'], ['light high contrast', 'Default High Contrast Light', 'vscode-high-contrast-light']]);
/* The themes' names as their pictures say them. */
const THEME_NAMES = Object.freeze({ dark: 'Dark Modern', light: 'Light Modern', 'high contrast': 'Default High Contrast', 'light high contrast': 'Default High Contrast Light' });
const SUCCESS = Object.freeze({ 'vscode-dark': '#5fb983', 'vscode-light': '#2b9459', 'vscode-high-contrast': '#5fb983', 'vscode-high-contrast-light': '#1f7a47' });

/* In the page: the colours and size the panel's formulas give for theme class `kind`, worked out from the theme's own
   colours, each [r, g, b, a], and `success` the green for it. */
function expected({ kind, success, deep }) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const probe = document.createElement('span');
  probe.style.display = 'inline-block';
  document.body.append(probe);
  const ink = (f) => { probe.style.color = ''; probe.style.color = f; return probe.style.color ? rgba(getComputedStyle(probe).color) : null; };
  const hc = kind.startsWith('vscode-high-contrast');
  const accent = hc ? ink('var(--vscode-focusBorder)')
    : ink(`oklab(from var(--vscode-focusBorder, var(--vscode-button-background)) clamp(${kind === 'vscode-light' ? '.4, l, .56' : '.64, l, .8'}) a b / 1)`);
  const hover = kind === 'vscode-high-contrast'
    ? ink('color-mix(in srgb, oklab(from var(--vscode-editor-background) min(l, .2) a b / 1) 14%, oklab(from var(--vscode-foreground) max(l, .9) a b / 1))')
    : kind === 'vscode-high-contrast-light' ? ink('color-mix(in srgb, var(--vscode-button-foreground) 12%, var(--vscode-button-background))')
      : ink(`color-mix(in srgb, ${deep} 88%, black)`);
  probe.style.width = 'clamp(16px, round(down, var(--vscode-chat-font-size, 13px) + 3px, 2px), 20px)';
  const icon = probe.getBoundingClientRect().width;
  const green = ink(success);
  probe.remove();
  return { hc, accent, hover, hoverEdge: hc ? accent : hover, success: green, icon };
}

/* In the page: the open dialog's close button and its mark, its answers, the status line and the mark in it. */
function readMarks() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const box = document.querySelector('.cl-cover > .cl-dialog-box');
  if (!box || !box.getClientRects().length) return { open: false };
  const part = (e) => {
    if (!e) return null;
    const c = getComputedStyle(e), r = e.getBoundingClientRect();
    const inset = /inset/.test(c.boxShadow) ? (c.boxShadow.match(/^(rgba?|oklab|oklch|color)\([^)]*\)/) || [''])[0] : '';
    return { x: r.left, y: r.top, w: r.width, h: r.height, right: r.right, color: rgba(c.color), bg: rgba(c.backgroundColor), edge: inset ? rgba(inset) : null,
      ring: { style: c.outlineStyle, width: parseFloat(c.outlineWidth), color: rgba(c.outlineColor), offset: parseFloat(c.outlineOffset) }, line: parseFloat(c.lineHeight) || 0,
      words: (e.textContent || '').trim() };
  };
  const mark = (e) => {
    if (!e) return null;
    const out = { tag: e.tagName.toLowerCase(), cls: String(e.getAttribute('class') || '') };
    if (out.tag !== 'svg') return out;
    const line = e.firstElementChild, lc = line ? getComputedStyle(line) : null;
    return { ...out, ...part(e), viewBox: e.getAttribute('viewBox'), stroke: lc ? rgba(lc.stroke) : null, strokeWidth: lc ? parseFloat(lc.strokeWidth) : 0, cap: lc ? lc.strokeLinecap : '',
      join: lc ? lc.strokeLinejoin : '', fill: lc ? lc.fill : '' };
  };
  const close = box.querySelector('.cl-dialog-head > .cl-icon-btn');
  const answers = [...box.querySelectorAll('.cl-export-actions > button, .cl-switch-choices > button')];
  const status = box.querySelector('.cl-export-status');
  let words = null;
  if (status) {
    const t = [...status.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (t) { const r = document.createRange(); r.selectNodeContents(t); words = { x: r.getBoundingClientRect().left, text: t.textContent }; }
  }
  const active = document.activeElement;
  return { open: true, title: (box.querySelector('.cl-dialog-title') || {}).textContent || '', close: part(close), closeMark: close ? mark(close.firstElementChild) : null,
    answers: answers.map(part), lit: answers.indexOf(active), focusVisible: !!active && active.matches(':focus-visible'),
    status: status && status.getClientRects().length ? { ...part(status), mark: mark(status.firstElementChild), wordsAt: words } : null,
    fonts: box.querySelectorAll('.codicon').length };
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
  /* Bypass permissions is listed in the mode menu only while this setting allows it. */
  const BYPASS = 'agentTower.chat.claude.allowDangerouslySkipPermissions';
  const bypassWas = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', BYPASS);
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  const log = path.join(root, 'claude-export-marks.jsonl');
  let id = '';
  try {
    await k.setting(BYPASS, true);
    await k.standIn('Stand-in export marks', 'claude-export-marks', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const went = await k.send(f, log, MESSAGE);
    check(went && !!(await k.readIn(log, (w) => w.startsWith('[turn:echo]'))), 'the message goes to the stand-in program', sentIn(log));
    const idle = await until(async () => (await f.evaluate(() => document.body.dataset.status === 'idle' && document.body.innerText.includes('Ready to export.'))) || null, 30000, 300);
    if (!check(!!idle, 'the stand-in answers the message and the turn ends', await f.evaluate(() => document.body.innerText.slice(-300)))) return;
    const pointAt = async (sel) => { const b = await f.locator(sel).first().boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); return b; };

    for (const [name, idOf, kind] of THEMES) {
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x) && (x.includes('high-contrast') || !document.body.classList.contains('vscode-high-contrast')), kind)) || null, 15000, 200);
      await pointerAway(page, f, until);
      const exp = await f.evaluate(expected, { kind, success: SUCCESS[kind], deep: palette.colour('claude-code', 'deep') });
      const menu = await k.menuFor(f, '/', (x) => x.open && x.sections.some((s) => s.rows.some((r) => r.name === 'Export session')), 10000);
      if (!check(!!menu, `the command menu lists Export session (${name})`, menu)) continue;
      await f.locator('#menu .menu-item', { hasText: 'Export session' }).first().click({ timeout: 5000 });
      const x = await until(async () => { const y = await f.evaluate(readMarks); return y.open && y.title === 'Export session' && y.answers.length === 2 ? y : null; }, 10000, 200);
      if (!check(!!x, `Export session in the command menu opens its dialog (${name})`, await f.evaluate(readMarks))) continue;

      const m = x.closeMark;
      check(!!m && m.tag === 'svg' && m.cls === 'cl-sign cl-sign-close' && m.viewBox === '0 0 16 16' && x.fonts === 0,
        `× is a cross drawn in lines, not a glyph of the icon font (${name})`, { mark: m, glyphs: x.fonts });
      check(!!m && near(m.w, exp.icon) && near(m.h, exp.icon) && near(m.strokeWidth, 1.25) && m.cap === 'round' && m.join === 'round' && m.fill === 'none',
        `× is ${exp.icon}px square, stroked 1.25px with round ends and not filled (${name})`, { mark: m, icon: exp.icon });
      check(!!m && same(m.stroke, x.close.color) && near(m.x + m.w / 2, x.close.x + x.close.w / 2) && near(m.y + m.h / 2, x.close.y + x.close.h / 2),
        `× is in the close button's colour, in the middle of the button (${name})`, { mark: m, button: x.close });

      const copy = x.answers[0];
      check(x.lit === 0 && copy.words === 'Copy to clipboard', `Copy to clipboard has the focus as the dialog opens (${name})`, { lit: x.lit, answers: x.answers.map((a) => a.words) });
      const ringWidth = exp.hc && x.focusVisible ? 2 : 1;
      check(copy.ring.style === 'solid' && near(copy.ring.width, ringWidth) && near(copy.ring.offset, 1) && same(copy.ring.color, exp.accent) && copy.ring.color[3] === 1,
        `Copy to clipboard is ringed ${ringWidth}px wide, 1px out, in the page's accent with nothing showing through it (${name})`, { ring: copy.ring, accent: exp.accent, focusVisible: x.focusVisible });

      await pointAt('.cl-export-actions > button.primary');
      const hov = await until(async () => { const y = await f.evaluate(readMarks); return y.open && same(y.answers[0].edge, exp.hoverEdge) && same(y.answers[0].bg, exp.hover) ? y : null; }, 3000, 100)
        || await f.evaluate(readMarks);
      check(same(hov.answers[0].edge, exp.hoverEdge) && same(hov.answers[0].bg, exp.hover),
        `under the pointer Copy to clipboard's 1px inner edge is ${exp.hc ? 'the accent' : 'its hover fill'} and its fill is its hover fill (${name})`,
        { edge: hov.answers[0].edge, bg: hov.answers[0].bg, words: hov.answers[0].color, expected: { edge: exp.hoverEdge, fill: exp.hover } });
      if (exp.hc) {
        const restFill = x.answers[1].bg;
        await pointAt('.cl-export-actions > button:not(.primary)');
        const two = await until(async () => { const y = await f.evaluate(readMarks); return y.open && same(y.answers[1].edge, exp.accent) ? y : null; }, 3000, 100) || await f.evaluate(readMarks);
        check(same(two.answers[1].edge, exp.accent) && same(two.answers[1].bg, restFill),
          `under the pointer Save to file's edge is the accent and it is not filled (${name})`, { edge: two.answers[1].edge, bg: two.answers[1].bg, rest: restFill, accent: exp.accent });
      }

      await pointAt('.cl-export-actions > button.primary');
      await page.mouse.down();
      await page.mouse.up();
      const done = await until(async () => { const y = await f.evaluate(readMarks); return y.open && y.status && y.status.words === 'Copied to clipboard' && y.status.mark && y.status.mark.tag === 'svg' ? y : null; }, 10000, 200);
      if (check(!!done, `Copy to clipboard says Copied to clipboard with a check before it (${name})`, await f.evaluate(readMarks))) {
        const s = done.status, cm = s.mark;
        check(cm.cls === 'cl-sign cl-sign-check' && cm.viewBox === '0 0 16 16' && near(cm.w, exp.icon) && near(cm.h, exp.icon) && near(cm.strokeWidth, 1.25) && cm.cap === 'round' && cm.fill === 'none',
          `the check is drawn in lines, ${exp.icon}px square, stroked 1.25px with round ends (${name})`, cm);
        check(same(cm.stroke, exp.success) && same(cm.color, exp.success), `the check is Claude's success green (${name})`, { stroke: cm.stroke, color: cm.color, expected: exp.success });
        const down = Math.round(s.line / 2 - exp.icon / 2);
        check(near(cm.x, s.x - 1) && near(cm.y, s.y + down) && !!s.wordsAt && near(s.wordsAt.x, cm.right + 4),
          `the check stands 1px left of the line's start and ${down}px down from its top, the words 4px after it (${name})`, { line: { x: s.x, y: s.y, height: s.line }, check: { x: cm.x, y: cm.y, right: cm.right }, words: s.wordsAt });
      }
      const look = { features: ['claude-export-marks'], part: EDITOR,
          expect: `A Claude Code chat tab in ${THEME_NAMES[name]}, the page dimmed under the dialog "Export session" with a thin cross in its top right corner, then the line "Copied to clipboard" with a ${name === 'light' ? 'darker' : 'light'} green check just before it, at the line's start, and under it the buttons "Copy to clipboard" and "Save to file". The pointer is on Copy to clipboard, which ${exp.hc ? (name === 'high contrast' ? 'is filled light grey with dark words, its edge and the ring round it orange' : 'is filled dark blue with white words, its edge and the ring round it blue') : 'is filled a slightly darker blue than at rest, its edge the same blue as its fill, with a thin blue ring a pixel outside it'}. The cross is drawn in even lines with round ends, as bright as the dialog's quiet words; it is not a font glyph and not thinner or dimmer than the check.${exp.hc ? ' The main button is not black: its words can be read.' : ''} No grey check, no square box round the check.` };
      if (name === 'dark') await shot('claude-export-marks-01-dark', look);
      else if (name === 'light') await shot('claude-export-marks-02-light', look);
      else if (name === 'high contrast') await shot('claude-export-marks-03-high-contrast', look);
      await pointerAway(page, f, until);
      await page.keyboard.press('Escape');
      await until(async () => !(await f.evaluate(readMarks)).open || null, 5000, 100);

      if (name !== 'dark' && name !== 'high contrast') continue;
      /* "Switch to bypass permissions?": the same rules for its lit answer. */
      await f.locator('.send-group .mode-pick').first().click({ timeout: 5000 });
      const row = f.locator('.mode-menu .mode-row[data-mode="bypassPermissions"]');
      const listed = await until(async () => (await row.count()) > 0 || null, 5000, 200);
      if (!check(!!listed, `the mode menu lists Bypass permissions (${name})`, await f.evaluate(() => [...document.querySelectorAll('.mode-menu .mode-row')].map((r) => r.dataset.mode)))) {
        await page.keyboard.press('Escape');
        continue;
      }
      await row.first().click({ timeout: 5000 });
      const sw = await until(async () => { const y = await f.evaluate(readMarks); return y.open && y.title === 'Switch to bypass permissions?' && y.lit >= 0 ? y : null; }, 10000, 200);
      if (check(!!sw, `choosing Bypass permissions asks Switch to bypass permissions? (${name})`, await f.evaluate(readMarks))) {
        const lit = sw.answers[sw.lit];
        const w2 = exp.hc && sw.focusVisible ? 2 : 1;
        check(lit.ring.style === 'solid' && near(lit.ring.width, w2) && near(lit.ring.offset, 1) && same(lit.ring.color, exp.accent),
          `its lit answer is ringed ${w2}px wide, 1px out, in the page's accent (${name})`, { ring: lit.ring, accent: exp.accent, focusVisible: sw.focusVisible });
        await pointAt(`.cl-switch-choices > button:nth-child(${sw.lit + 1})`);
        const h2 = await until(async () => { const y = await f.evaluate(readMarks); return y.open && same(y.answers[sw.lit].edge, exp.hoverEdge) ? y : null; }, 3000, 100) || await f.evaluate(readMarks);
        check(same(h2.answers[sw.lit].edge, exp.hoverEdge) && same(h2.answers[sw.lit].bg, exp.hover),
          `under the pointer its lit answer's edge is ${exp.hc ? 'the accent' : 'its hover fill'} and its fill is the hover fill (${name})`, { edge: h2.answers[sw.lit].edge, bg: h2.answers[sw.lit].bg, expected: { edge: exp.hoverEdge, fill: exp.hover } });
        if (name === 'high contrast') {
          await shot('claude-export-marks-04-bypass-high-contrast', { features: ['claude-export-marks'], part: EDITOR,
            expect: 'A Claude Code chat tab in Default High Contrast, the page dimmed under the dialog "Switch to bypass permissions?" with its answers one under another. The pointer is on the lit answer, which is filled light grey with dark words that can be read, its edge orange and its orange ring a pixel outside it on all four sides, the left and right lines as whole as the top and bottom ones; the other answers are black with white words and a thin blue edge. No answer is black with dark words.' });
        }
        await pointerAway(page, f, until);
        await page.keyboard.press('Escape');
        await until(async () => !(await f.evaluate(readMarks)).open || null, 5000, 100);
      }
    }
  } finally {
    await page.mouse.move(2, 2).catch(() => {});
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
    await k.setting(BYPASS, bypassWas).catch(() => {});
    await sleep(500);
  }
}

module.exports = { run, readMarks, expected };
