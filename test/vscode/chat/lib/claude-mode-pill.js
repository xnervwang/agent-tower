// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The mode button at the end of the row under a Claude Code page's message box, and the send button while permissions
 * are bypassed, as the Claude Code panel's new look draws them (media/claude-mode-pill.css, media/claude-mode-hold.js,
 * media/chat.js MODE_ICONS), with the model button's effort 4px after the model's name (media/claude-model-pill.css),
 * for test/vscode/chat/run.js on the stand-in claude program (lib/t3-replies-common.js) with the profile
 * stand-in-profiles/claude-default-label.js, whose model has an effort to show. In Dark Modern, Light Modern and
 * Default High Contrast:
 *   the mode      its icon 5px in from the button's left end, its words 4px after the icon and 6px from the right end,
 *                 in the text colour (--cc-primary)
 *   Plan          the words take as much room as "Auto" does in their font, so that the button is as wide as in auto
 *                 mode: 5 + 16 + 4 + the width of "Auto" + 6
 *   Bypass        picked with Enter in its warning the first time (lib/bypass-warning.js), and with none once the
 *                 conversation has been in it: the words and the icon in the panel's error
 *                 label (the error text a quarter of the way to the text colour, in a dark theme at a lightness of .85
 *                 and a chroma of at most .11) turned from orange to red as the box's mode colour is; the icon the
 *                 panel's shield struck through, not the warning codicon; the send button with nothing to send the
 *                 mode's colour at 16% with its arrow 70% of the way from the raised surface to it (in a high contrast
 *                 theme no fill, its edge dashed and its arrow in the disabled ink 60% of the way over the raised
 *                 surface), and with words to send filled in the mode's colour with its arrow in the raised surface's
 *                 colour
 *   the effort    4px after the model's name
 * Every colour is worked out in the page from the theme's own colours by those formulas and compared a channel off by
 * one at most; every length within half a pixel. The theme, the mode and the channel setting are put back as they
 * were.
 * A new conversation starts in the mode used last in this window (chat/src/host/claude-settings.js), which an earlier
 * step may leave at Auto, and Auto leaves the mode list once Plan is picked on this stand-in, whose model does not run
 * it. So the step has Manual as the mode used last while it opens its conversation, and puts the one before back
 * afterwards, through the window tests' handle api.test.claudeLastMode.
 */
const path = require('path');
const common = require('./t3-replies-common');
const { CHAT } = require('./window');
const BW = require('./bypass-warning');

const THEMES = Object.freeze([['dark', 'Default Dark Modern', 'vscode-dark'], ['light', 'Default Light Modern', 'vscode-light'], ['hc', 'Default High Contrast', 'vscode-high-contrast']]);
/* The panel's error label from the page's error text, and its turn from orange to red. */
const LABEL = Object.freeze({ dark: 'oklch(from var(--cc-error-text) .85 min(c, .11) h)', other: 'color-mix(in oklab, var(--cc-error-text) 75%, var(--cc-primary))' });
const TURN = (c) => `oklch(from ${c} l c calc(h - clamp(0, h - 20, 40) * clamp(0, 61 - h, 1)))`;

/* In the page: the mode button's parts, the send button and the model button's name and effort, with the colours the
   panel's formulas give from the theme's colours (`labelInk`, the error label's formula turned to red), each
   [r, g, b, a]. */
function readRow(labelInk) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const d = cx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], Math.round(d[3] / 255 * 1000) / 1000]; };
  const tools = document.getElementById('tools');
  const pick = tools && tools.querySelector('.send-group .mode-pick');
  const select = document.getElementById('mode');
  if (!pick || !select || !pick.getClientRects().length) return null;
  const box = (e) => { if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left, right: r.right, w: r.width }; };
  /* Resolves a colour in an element placed where the send button is, so that the box's variables apply to it. */
  const ink = (value) => { const p = document.createElement('span'); p.style.color = value; tools.append(p); const c = getComputedStyle(p).color; p.remove(); return rgba(c); };
  const icon = pick.firstElementChild;
  const s = getComputedStyle(select);
  const words = document.createElement('canvas').getContext('2d');
  words.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  const send = document.getElementById('send');
  const ss = getComputedStyle(send);
  const name = document.querySelector('#model .model-name'), effort = document.querySelector('#model .model-effort');
  return {
    mode: select.value, clMode: document.body.dataset.clMode || '', theme: document.body.className,
    pick: box(pick), icon: icon && { ...box(icon), tag: icon.tagName.toLowerCase(), mode: icon.dataset.mode || '', codicon: icon.classList.contains('codicon'), paths: icon.querySelectorAll('path').length },
    words: box(select), color: rgba(getComputedStyle(pick).color), wordsColor: rgba(s.color), auto: words.measureText('Auto').width,
    room: tools.style.getPropertyValue('--cl-plan-room'),
    send: { empty: send.classList.contains('empty'), bg: rgba(ss.backgroundColor), color: rgba(ss.color), opacity: ss.opacity, edge: ss.borderTopStyle },
    name: box(name), effort: box(effort),
    want: { primary: ink('var(--cc-primary)'), label: ink(labelInk), mode: ink('var(--box-mode)'), raised: ink('var(--box-raised)'),
      tint: ink('color-mix(in srgb, var(--box-mode) 16%, transparent)'), arrow: ink('color-mix(in srgb, var(--box-mode) 70%, var(--box-raised))'),
      hcArrow: ink('color-mix(in srgb, var(--vscode-disabledForeground) 60%, var(--box-raised))') },
  };
}

/* Whether colours `a` and `b` ([r, g, b, a]) are the same, a channel off by one at most. */
const same = (a, b) => !!a && !!b && a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= 1) && Math.abs(a[3] - b[3]) <= 0.01;
const near = (a, b, d = 0.5) => Math.abs(a - b) <= d;
const round = (n) => Math.round(n * 100) / 100;

/* t: { page, call, ext, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, sleep } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const inspect = (key) => call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', key);
  const wasTheme = await inspect('workbench.colorTheme');
  const ext = (body, arg) => call(`${CHAT} ${body}`, arg);
  const lastWas = await ext('return typeof api.test.claudeLastMode === "function" ? api.test.claudeLastMode() : null;').catch(() => null);
  const pinned = lastWas !== null && await ext('return api.test.claudeLastMode(arg);', 'default').catch(() => false);
  const unpin = () => (pinned ? ext('return api.test.claudeLastMode(arg);', lastWas).catch(() => {}) : Promise.resolve());
  const conv = await common.open(t, 'mode-pill', { CLAUDE_STAND_IN_PROFILE: 'claude-default-label', CLAUDE_DEFAULT_LABEL_LOG: path.join(t.root, 'claude-mode-pill-models.jsonl') });
  if (!conv) { await unpin(); return; }
  const c = conv.f;
  const setMode = (v) => c.evaluate((x) => { const s = document.getElementById('mode'); if (![...s.options].some((o) => o.value === x)) return false; s.value = x; s.dispatchEvent(new Event('change', { bubbles: true })); return true; }, v);
  const listed = await until(() => c.evaluate(() => { const s = document.getElementById('mode'); const v = [...s.options].map((o) => o.value); return !s.hidden && v.includes('plan') && v.includes('bypassPermissions') ? v : null; }), 20000);
  if (!check(!!listed, 'the mode list has Plan and Bypass permissions', await c.evaluate(() => [...document.getElementById('mode').options].map((o) => o.value)))) {
    await conv.close(); await unpin(); return;
  }
  const before = await c.evaluate(() => document.getElementById('mode').value);
  /* Whether the conversation has been in Bypass permissions, after which it is taken with no warning. */
  let agreed = false;
  const at = (o, v) => ({ pick: o.pick && { x: round(o.pick.x), w: round(o.pick.w) }, icon: o.icon && round(o.icon.x - o.pick.x), words: o.words && round(o.words.x - o.icon.right), end: o.words && round(o.pick.right - o.words.right), ...v });
  try {
    for (const [name, id, cls] of THEMES) {
      await setting('workbench.colorTheme', id);
      if (!check(!!await until(() => c.evaluate((k) => document.body.classList.contains(k), cls), 15000), `the page takes ${id}`)) continue;
      await sleep(400);
      const label = TURN(name === 'dark' ? LABEL.dark : LABEL.other);
      const read = (test) => until(async () => { const r = await c.evaluate(readRow, label); return r && test(r) ? r : null; }, 10000).then(async (r) => r || c.evaluate(readRow, label));

      // The mode the conversation is in, then Plan.
      await setMode(before);
      const m = await read((r) => r.mode === before && !!r.icon && !!r.effort);
      check(!!m && near(m.icon.x - m.pick.x, 5) && near(m.words.x - m.icon.right, 4) && near(m.pick.right - m.words.right, 6) && same(m.wordsColor, m.want.primary),
        `${name}: the mode's icon is 5px in, its words 4px after it and 6px from the button's end, in the text colour`, m && at(m, { color: m.wordsColor, want: m.want.primary }));
      check(!!m && !!m.name && !!m.effort && near(m.effort.x - m.name.right, 4), `${name}: the model button's effort is 4px after the model's name`,
        m && { name: m.name, effort: m.effort });
      await setMode('plan');
      const p = await read((r) => r.clMode === 'plan' && !!r.room);
      check(!!p && near(p.words.w, p.auto) && near(p.pick.w, 5 + 16 + 4 + p.auto + 6) && /^calc\([\d.]+ \* 1em\)$/.test(p.room),
        `${name}: in plan mode the words take as much room as "Auto" (${p ? round(p.auto) : '?'}px), the button as wide as in auto mode`, p && at(p, { wordsWidth: round(p.words.w), auto: round(p.auto), room: p.room }));
      if (name === 'dark') {
        await shot('claude-mode-pill-01-plan-dark', { features: ['mode button'], part: '#workbench\\.parts\\.editor',
          expect: 'An empty Claude Code chat tab in Dark Modern. At the right end of the row under the message box the mode button reads "Plan" after a page icon with a bar down its left side, in the light text colour, a small gap after the word before the button ends, then the send button. Not: the word cut short, or a grey word.' });
      }

      // Bypass permissions: with the box empty, then with words to send.
      await setMode('bypassPermissions');
      if (!agreed) {
        check(await BW.answer(t.page, until, 'Enter'), `${name}: Bypass permissions asks its warning first, and Enter takes it`, await BW.read(t.page));
        agreed = true;
      } else {
        await sleep(500);
        check(!(await BW.read(t.page)), `${name}: once the conversation has been in Bypass permissions, it is taken with no warning`);
      }
      await c.fill('#input', '');
      const b = await read((r) => r.mode === 'bypassPermissions' && r.send.empty && !!r.icon && r.icon.mode === 'bypassPermissions');
      check(!!b && same(b.wordsColor, b.want.label) && same(b.color, b.want.label),
        `${name}: in Bypass permissions the mode's words and icon are in the panel's error label turned to red`, b && { words: b.wordsColor, pick: b.color, want: b.want.label });
      check(!!b && b.icon.tag === 'svg' && !b.icon.codicon && b.icon.paths === 1, `${name}: Bypass permissions' icon is the panel's shield struck through, not the warning codicon`, b && b.icon);
      const emptyOk = !!b && b.send.opacity === '1' && (name === 'hc'
        ? b.send.edge === 'dashed' && same(b.send.color, b.want.hcArrow) && b.send.bg[3] === 0
        : same(b.send.color, b.want.arrow) && same(b.send.bg, b.want.tint));
      check(emptyOk, `${name}: with nothing to send the send button is ${name === 'hc' ? 'unfilled with a dashed edge, its arrow the disabled ink' : 'the mode\'s colour at 16%, its arrow 70% of the way to the mode\'s colour'}`,
        b && { send: b.send, want: { bg: name === 'hc' ? 'transparent' : b.want.tint, arrow: name === 'hc' ? b.want.hcArrow : b.want.arrow } });
      const look = { features: ['mode button'], part: '#workbench\\.parts\\.editor',
        expect: `An empty Claude Code chat tab in ${id}. The message box's edge is red. At the right end of the row under it the mode button reads "Bypass permissions" in a ${name === 'light' ? 'deep pink-red' : 'soft pink'} with a shield icon struck through by a diagonal line in the same colour, then the send button, ${name === 'hc' ? 'an unfilled square with a dashed light blue edge and a grey arrow' : 'a faint red square with a red arrow'}. Not: grey words, a warning triangle, or an orange send button.` };
      if (name === 'dark') await shot('claude-mode-pill-02-bypass-dark', look);
      else if (name === 'light') await shot('claude-mode-pill-03-bypass-light', look);
      else await shot('claude-mode-pill-04-bypass-hc', look);
      await c.fill('#input', 'words to send');
      const w = await read((r) => r.mode === 'bypassPermissions' && !r.send.empty);
      check(!!w && same(w.send.bg, w.want.mode) && same(w.send.color, w.want.raised),
        `${name}: with words to send the send button is filled in the mode's colour, its arrow in the raised surface's colour`, w && { send: w.send, want: { bg: w.want.mode, arrow: w.want.raised } });
      if (name === 'dark') {
        await shot('claude-mode-pill-05-bypass-typed-dark', { features: ['mode button'], part: '#workbench\\.parts\\.editor',
          expect: 'The same tab in Dark Modern with "words to send" in the message box: the send button is filled in red with a dark arrow, the mode button still pink with the struck-through shield. Not: an orange send button or a white arrow.' });
      }
      await c.fill('#input', '');
    }
  } finally {
    await setMode(before).catch(() => {});
    await setting('workbench.colorTheme', wasTheme).catch(() => {});
    await conv.close();
    await unpin();
  }
}

module.exports = { run };
