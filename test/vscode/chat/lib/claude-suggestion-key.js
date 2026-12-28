// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How Claude Code's prompt suggestion is drawn in the empty message box, for test/vscode/chat/run.js, on the stand-in
 * claude program (lib/t3-replies-common.js, helper/stand-in-turns/claude-suggestion-key.js), as the Claude Code panel's
 * new look draws it (chat/media/claude-suggestion-key.css), in Dark 2026, Light 2026, Default High Contrast and Default
 * High Contrast Light:
 *   the words     the suggestion in italics, at the chat's text size, in the panel's quiet ink (the theme's description
 *                 colour in a high contrast theme), starting where the box's words start, a little room kept at their
 *                 end for the slant
 *   the Tab key   a little after them, not touching them, and centred on their line, while the box has the keyboard:
 *                 a kbd no bigger than the chat's text at weight 500 or more, in the words' ink and font, with a thin
 *                 solid edge in a control's edge colour (the quiet ink at 75%, the theme's contrast border in a high
 *                 contrast theme), round corners, as much room at each side, high enough for its letters and no higher
 *                 than a line of the chat's text, no fill and no shadow
 *   unfocused     the words without the key
 *   typed in      neither, while the box has words in it; both again once it is empty
 *   selection     with lines selected in an editor beside the chat and the editor having the keyboard, the box says
 *                 Ask Claude and the keys that bring the selection in, not the suggestion; the suggestion and its key
 *                 again once the box has the keyboard
 *   long          a suggestion longer than the box is wide is cut with an ellipsis, the key whole a little after it
 *                 inside the box
 * The layer is hidden from a screen reader, and the box, named Message input as the panel names its own, keeps the
 * suggestion as its placeholder. Every length within half a pixel; each colour compared with what the theme's variable
 * comes to on the page. The theme is put back as it was.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const SP = require('./screen-px');
const { KEY } = require('../helper/stand-in-turns/claude-suggestion-key');
const { pointerAway } = require('./pointer-away');

/* One screen pixel in page pixels (screen-px.js), read once a run starts. */
let PX = 1;
/* A tolerance of `d` pixels, or one screen pixel where the window is zoomed out and that is more (screen-px.js). */
const tol = (d) => (PX > 1 ? Math.max(d, PX) : d);

const THEMES = [['Dark 2026', 'dark'], ['Light 2026', 'light'], ['Default High Contrast', 'high-contrast'], ['Default High Contrast Light', 'high-contrast-light']];
const TAG = '[turn:claude-suggestion-key]';
const NEAR = 0.5;

/* The page's theme, the inks its variables come to, the message box, the placeholder layer over it and the layer's
   words and Tab key, each as drawn: null for a part not shown. */
function readKey() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const colour = (value) => { const p = document.createElement('span'); p.style.color = value; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const box = (e) => { const b = e.getBoundingClientRect(); return { left: r2(b.left), right: r2(b.right), top: r2(b.top), bottom: r2(b.bottom), width: r2(b.width), height: r2(b.height) }; };
  const shown = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
  const cls = document.body.classList;
  const theme = cls.contains('vscode-high-contrast-light') ? 'high-contrast-light' : cls.contains('vscode-high-contrast') ? 'high-contrast'
    : cls.contains('vscode-light') ? 'light' : 'dark';
  const hc = theme.startsWith('high-contrast');
  const input = document.getElementById('input');
  const hint = input && input.parentElement.querySelector(':scope > .input-hint');
  const words = hint && hint.querySelector(':scope > .input-hint-words');
  const key = hint && hint.querySelector(':scope > .input-hint-tab');
  const is = input ? getComputedStyle(input) : null;
  const ws = shown(words) ? getComputedStyle(words) : null;
  const ks = shown(key) ? getComputedStyle(key) : null;
  return {
    theme, status: document.body.dataset.status || '',
    chat: parseFloat(getComputedStyle(document.body).getPropertyValue('--vscode-chat-font-size')) || 13,
    quiet: colour(hc ? 'var(--vscode-descriptionForeground)' : 'var(--cc-quiet)'),
    edge: colour(hc ? 'var(--vscode-contrastBorder)' : 'color-mix(in srgb, var(--cc-quiet) 75%, transparent)'),
    focused: !!input && document.activeElement === input && document.hasFocus(),
    input: input && { placeholder: input.placeholder, label: input.getAttribute('aria-label'), value: input.value, box: box(input), padLeft: parseFloat(is.paddingLeft) },
    hint: hint && { shown: shown(hint), ariaHidden: hint.getAttribute('aria-hidden'), suggestion: hint.classList.contains('has-suggestion'), keys: hint.classList.contains('has-keys'),
      text: hint.textContent, box: shown(hint) ? box(hint) : null },
    words: ws && { text: words.textContent, style: ws.fontStyle, size: parseFloat(ws.fontSize), color: ws.color, family: ws.fontFamily, padEnd: ws.paddingInlineEnd,
      overflow: ws.textOverflow, cut: words.scrollWidth > words.clientWidth, box: box(words) },
    keyThere: !!key,
    key: ks && { text: key.textContent, tag: key.tagName, size: parseFloat(ks.fontSize), weight: ks.fontWeight, style: ks.fontStyle, color: ks.color, family: ks.fontFamily,
      widths: [ks.borderTopWidth, ks.borderRightWidth, ks.borderBottomWidth, ks.borderLeftWidth], styles: [ks.borderTopStyle, ks.borderRightStyle, ks.borderBottomStyle, ks.borderLeftStyle],
      colors: [ks.borderTopColor, ks.borderRightColor, ks.borderBottomColor, ks.borderLeftColor],
      radii: [ks.borderTopLeftRadius, ks.borderTopRightRadius, ks.borderBottomRightRadius, ks.borderBottomLeftRadius],
      pads: [ks.paddingTop, ks.paddingRight, ks.paddingBottom, ks.paddingLeft], fill: ks.backgroundColor, shadow: ks.boxShadow, box: box(key) },
  };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const c = await common.open(t, 'suggestion-key');
  if (!c) return;
  PX = await SP.screenPx(t.page);
  const near = (a, b) => SP.near(a, b, PX, NEAR);
  /* What would make the Tab key `k` after the words `w` rough, the chat's text `chat` high: further from them than a
     letter's height or touching them, too low for its letters inside its edges, higher than a line of the chat's text
     (1.6 of its size) inside them. */
  const keyRough = (k, w, chat) => {
    const rough = [], gap = k.box.left - w.box.right, edges = parseFloat(k.widths[0]) + parseFloat(k.widths[2]);
    if (!(gap > 0.5 && gap <= chat)) rough.push({ what: 'its distance from the words', gap });
    if (k.box.height < k.size * 1.15 + edges - tol(NEAR) || k.box.height > chat * 1.6 + edges + tol(NEAR)) rough.push({ what: 'its height', key: k.box.height, chat });
    return rough;
  };
  const read = () => c.f.evaluate(readKey);
  /* Waits for `pass` to hold of what the page reads, and gives that reading, or the last one when it does not. */
  const reading = async (pass, ms = 20000) => (await until(async () => { const v = await read().catch(() => null); return v && pass(v) ? v : null; }, ms, 200)) || read();
  const suggesting = (words) => (v) => v.status === 'idle' && !!v.input && v.input.placeholder === words && v.input.value === '' && !!v.hint && v.hint.suggestion && !!v.words && v.words.text === words;
  /* Gives the box the keyboard; the readings wait for the page's focus to be on it. */
  const focusBox = async () => { await c.f.click('#input'); };
  try {
    await c.send(`${TAG} short`);
    const ended = await c.ended(KEY.replies.short);
    check(!!ended, 'the turn ends with its reply', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the turn and the suggestion after it');

    for (const [name, tag] of THEMES) {
      await theme(name);
      await c.again();
      await focusBox();
      const v = await reading((x) => x.theme === tag && suggesting(KEY.short)(x) && x.focused && !!x.key);
      check(v.theme === tag && suggesting(KEY.short)(v), `${name}: the empty, idle box shows the suggestion in the layer over it`, { theme: v.theme, input: v.input, hint: v.hint, words: v.words });
      check(!!v.hint && v.hint.ariaHidden === 'true' && !!v.input && v.input.placeholder === KEY.short && v.input.label === 'Message input',
        `${name}: the layer is hidden from a screen reader, and the box, named Message input, keeps the suggestion as its placeholder`, { hint: v.hint, input: v.input });
      const w = v.words, k = v.key;
      check(!!w && w.style === 'italic' && near(w.size, v.chat) && w.color === v.quiet && parseFloat(w.padEnd) > 0 && parseFloat(w.padEnd) <= w.size / 4,
        `${name}: the suggestion is in italics at the chat's text size (${v.chat}px), in the panel's quiet ink, a little room kept at its end for the slant`, { words: w, quiet: v.quiet });
      check(!!w && !!v.input && near(w.box.left, v.input.box.left + v.input.padLeft), `${name}: the words start where the box's words start`, { words: w && w.box, input: v.input });
      if (!check(!!k && k.text === 'Tab' && k.tag === 'KBD', `${name}: the Tab key follows the words while the box has the keyboard`, { key: k, focused: v.focused })) continue;
      check(k.size <= v.chat + tol(NEAR) && k.size >= v.chat * 0.75 && Number(k.weight) >= 500 && k.style === 'normal' && k.color === v.quiet && k.family === w.family,
        `${name}: the key is no bigger than the chat's text, at weight 500 or more, upright, in the words' ink and font`, { key: k, quiet: v.quiet, family: w.family });
      const kw = k.widths.map(parseFloat);
      check(kw.every((x) => near(x, kw[0]) && x >= Math.min(1, PX) - 0.02 && x <= 2) && k.styles.every((x) => x === 'solid') && k.colors.every((x) => x === v.edge),
        `${name}: the key has a thin solid edge in a control's edge colour (${tag.startsWith('high-contrast') ? "the theme's contrast border" : 'the quiet ink at 75%'})`, { widths: k.widths, styles: k.styles, colors: k.colors, edge: v.edge });
      const kr = k.radii.map(parseFloat), kp = k.pads.map(parseFloat);
      check(kr.every((x) => near(x, kr[0]) && x > 0 && x <= k.box.height / 2) && near(kp[1], kp[3]) && kp[1] > 0 && kp[1] <= k.size / 2 && near(kp[0], kp[2]) && k.fill === 'rgba(0, 0, 0, 0)' && k.shadow === 'none',
        `${name}: the key has round corners, as much room at each side, no fill and no shadow`, { radii: k.radii, pads: k.pads, fill: k.fill, shadow: k.shadow });
      const kr2 = keyRough(k, w, v.chat);
      check(kr2.length === 0, `${name}: the key is a little after the words, not touching them, high enough for its letters and no higher than a line of the chat's text`, { rough: kr2, words: w.box, key: k.box });
      check(near((k.box.top + k.box.bottom) / 2, (w.box.top + w.box.bottom) / 2), `${name}: the key is centred on the words' line`, { words: w.box, key: k.box });
      check(k.box.right <= v.hint.box.right + NEAR, `${name}: the key is inside the box`, { key: k.box, hint: v.hint.box });
      await pointerAway(page, c.f, until);
      const opts = { features: ['claude-suggestion-key'], part: common.EDITOR,
        expect: `A Claude Code conversation in ${name}: the message "${TAG} short" and the reply "${KEY.replies.short}". At the foot of the page the empty message box, with the text cursor in it, shows "${KEY.short}" in slanted ${tag.startsWith('high-contrast') ? 'dim' : 'grey'} letters and, a little after them on the same line, a small key cap reading "Tab" with a thin ${tag.startsWith('high-contrast') ? 'contrast-coloured' : 'grey'} outline and rounded corners. Not: upright letters for the suggestion, nor a filled or shadowed key cap.` };
      if (tag === 'dark') await shot('claude-suggestion-key-01-dark', opts);
      else if (tag === 'light') await shot('claude-suggestion-key-02-light', opts);
      else if (tag === 'high-contrast') await shot('claude-suggestion-key-03-high-contrast', opts);
      else await shot('claude-suggestion-key-04-high-contrast-light', opts);
    }

    await theme('Dark 2026');
    await c.again();
    await focusBox();
    await reading((x) => x.theme === 'dark' && suggesting(KEY.short)(x) && x.focused && !!x.key);
    await c.f.evaluate(() => document.getElementById('input').blur());
    const away = await reading((x) => !x.focused && !x.key && suggesting(KEY.short)(x));
    check(!away.focused && away.keyThere && !away.key && !!away.words && away.words.style === 'italic',
      'with the box not having the keyboard, the suggestion shows in italics without the Tab key', { focused: away.focused, keyThere: away.keyThere, key: away.key, words: away.words });
    await pointerAway(page, c.f, until);
    await shot('claude-suggestion-key-05-unfocused-dark', { features: ['claude-suggestion-key'], part: common.EDITOR,
      expect: `The same conversation in Dark 2026 with the keyboard away from the message box: the empty box shows "${KEY.short}" in slanted grey letters and nothing after them. Not: the "Tab" key cap.` });

    await focusBox();
    await c.f.fill('#input', 'x');
    const typed = await reading((x) => !!x.hint && !x.hint.shown);
    check(!!typed.hint && !typed.hint.shown && !typed.words && !typed.key, 'with words in the box, neither the suggestion nor the key shows', { hint: typed.hint, words: typed.words, key: typed.key });
    await c.f.fill('#input', '');
    const emptied = await reading((x) => suggesting(KEY.short)(x) && x.focused && !!x.key);
    check(suggesting(KEY.short)(emptied) && !!emptied.key, 'with the box empty again, the suggestion and its key show again', { hint: emptied.hint, words: emptied.words, key: emptied.key });

    /* Lines selected in an editor beside the chat, the editor having the keyboard: the box offers the keys that bring
       them in, as the Claude Code panel does, and the suggestion waits. */
    const file = path.join(t.folder, 'suggestion-key-selection.txt');
    fs.writeFileSync(file, ['one', 'two', 'three', 'four', 'five'].join('\n') + '\n');
    await call(`const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(arg));
      const ed = await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: false, preview: false });
      ed.selection = new vscode.Selection(1, 0, 3, 2); return true;`, file);
    const picked = await reading((x) => !x.focused && !!x.input && x.input.placeholder === 'Ask Claude' && !!x.hint && x.hint.keys);
    check(!!picked.input && picked.input.placeholder === 'Ask Claude' && !!picked.hint && picked.hint.keys && !picked.hint.suggestion && /to mention selection$/.test(picked.hint.text),
      'with lines selected in an editor that has the keyboard, the box says Ask Claude and the keys that bring them in, not the suggestion',
      { focused: picked.focused, input: picked.input, hint: picked.hint });
    await shot('claude-suggestion-key-07-selection-dark', { features: ['claude-suggestion-key'], part: common.EDITOR,
      expect: `The same conversation in Dark 2026 beside suggestion-key-selection.txt, whose lines two to four are selected, the text cursor in that file: the chat's empty message box shows "Ask Claude" in grey and after it, smaller, the keys that bring the selection in, ending "to mention selection". Not: the suggestion "${KEY.short}" in slanted letters, nor a "Tab" key cap.` });
    await focusBox();
    const back = await reading((x) => suggesting(KEY.short)(x) && x.focused && !!x.key);
    check(suggesting(KEY.short)(back) && !!back.key && !back.hint.keys, 'with the box having the keyboard again, the suggestion and its Tab key are back', { input: back.input, hint: back.hint, key: back.key });
    await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputText && x.input.uri.toString() === vscode.Uri.file(arg).toString());
      await vscode.window.tabGroups.close(tabs); return true;`, file).catch(() => {});

    await c.send(`${TAG} long`);
    const ended2 = await c.ended(KEY.replies.long);
    check(!!ended2, 'the turn with the long suggestion ends with its reply', ended2 && ended2.log.slice(-300));
    await focusBox();
    const long = await reading((x) => suggesting(KEY.long)(x) && x.focused && !!x.key);
    const lw = long.words, lk = long.key;
    check(!!lw && lw.cut && lw.overflow === 'ellipsis', 'a suggestion longer than the box is wide is cut with an ellipsis', lw);
    const lr = lw && lk ? keyRough(lk, lw, long.chat) : ['none'];
    check(lr.length === 0 && lk.box.right <= long.hint.box.right + tol(NEAR),
      'the Tab key stays whole a little after the cut words, inside the box', { rough: lr, words: lw && lw.box, key: lk && lk.box, hint: long.hint && long.hint.box });
    await pointerAway(page, c.f, until);
    await shot('claude-suggestion-key-06-long-dark', { features: ['claude-suggestion-key'], part: common.EDITOR,
      expect: `The conversation in Dark 2026 after the second turn's reply "${KEY.replies.long}": the empty message box shows the start of the long suggestion "Rewrite the parser so that every token..." in slanted grey letters, cut with an ellipsis, and after it the whole "Tab" key cap at the box's right. Not: the suggestion running past the box, nor the key cap cut off or on a second line.` });
    common.drewCleanly(check, ended2 || await c.state(), 'the suggestion turns');
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readKey };
