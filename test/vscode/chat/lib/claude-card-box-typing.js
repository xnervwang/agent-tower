// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Typing into a Claude Code request card while its diff opens by itself, for test/vscode/chat/run.js on the stand-in
 * claude program (helper/stand-in-turns/claude-stopped-request.js, with its profile). Claude Code's panel opens that
 * diff with the focus kept where it is, so that nothing typed while the card waits is lost; a diff that took the focus
 * as it opened left the keys typed after that moment to its read-only side, the card's box for other words keeping only
 * those typed before it.
 *
 * The step waits until the diff has opened by itself in front of another group and drawn the request's change: VS Code
 * gives an editor that opens with the focus the focus as soon as its input is set, before the frame that draws its
 * lines, so from then on a diff that takes the focus has taken it, however fast or slow the window is. Then:
 *   - the page's message box, which the message was sent from, still has the keyboard, the window's focus being on the
 *     page and not in the diff, and a letter typed goes into it;
 *   - a click in the card's box for other words, then the words typed in one go: each key reaches the page and goes into
 *     the box, which keeps the focus, read in the page after each key;
 *   - Esc in the box declines the request, its words going to the message box whole.
 * The channels and the tabs are put back.
 */
const path = require('path');
const C = require('./t2-cards');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-stopped-request] Count each item in the total.';
const BOX = '#log .permission:not(.settled) input.perm-deny';
/* Words with a digit among them, which a key of the page's answers with while the focus is out of a text field. */
const WORDS = 'use t2 instead';

/* In the page: the message box's text, whether it has the focus, and whether the page has the window's focus. */
function readFocus() {
  const input = document.getElementById('input');
  return { box: document.activeElement === input, page: document.hasFocus(), value: input ? input.value : null, active: document.activeElement ? document.activeElement.tagName : '' };
}

/* In the page: from now on, each key that reaches it and each change of the card's box `sel`, with what the box holds
   then, whether it has the focus and whether the page has the window's; readKeys() gives them. */
function watchKeys(sel) {
  const seen = [];
  window.__cardBoxKeys = seen;
  const note = (kind, e) => {
    const box = document.querySelector(sel);
    seen.push({ kind, key: e.key || '', value: box ? box.value : null, inBox: !!box && document.activeElement === box, page: document.hasFocus(),
      target: e.target === box ? 'box' : (e.target && e.target.tagName) || '' });
  };
  document.addEventListener('keydown', (e) => note('keydown', e), true);
  document.addEventListener('input', (e) => note('input', e), true);
  return true;
}
function readKeys() {
  return (window.__cardBoxKeys || []).slice();
}

/*
 * Whether each key of `words` went into the box, from the records watchKeys() kept ({ kind, key, value, inBox, page,
 * target }): a keydown for each in order, on the box, and after it a change of the box that holds the words up to that
 * key, the box keeping the focus and the page the window's. { ok, at, why }: `at` the index of the first key that did
 * not, with why.
 */
function keysLanded(records, words) {
  const list = Array.isArray(records) ? records : [];
  const keys = list.filter((r) => r.kind === 'keydown');
  const inputs = list.filter((r) => r.kind === 'input');
  const chars = [...String(words)];
  for (let i = 0; i < chars.length; i++) {
    const k = keys[i];
    if (!k) return { ok: false, at: i, why: `the key ${JSON.stringify(chars[i])} did not reach the page` };
    if (k.key !== chars[i]) return { ok: false, at: i, why: `the page got ${JSON.stringify(k.key)} for ${JSON.stringify(chars[i])}` };
    if (k.target !== 'box' || !k.inBox || !k.page) return { ok: false, at: i, why: `the key ${JSON.stringify(chars[i])} came with the focus out of the box` };
    const r = inputs[i];
    const want = chars.slice(0, i + 1).join('');
    if (!r || r.target !== 'box' || r.value !== want) return { ok: false, at: i, why: `the box held ${JSON.stringify(r ? r.value : null)} after ${JSON.stringify(chars[i])}, not ${JSON.stringify(want)}` };
    if (!r.inBox || !r.page) return { ok: false, at: i, why: `the box lost the focus after ${JSON.stringify(chars[i])}` };
  }
  if (keys.length > chars.length) return { ok: false, at: chars.length, why: `the page got ${keys.length - chars.length} more keys than were typed` };
  return { ok: true, at: -1, why: '' };
}

/* In the window: whether the editor `sel` draws a line holding `text`, and where the window's focus is: in a diff
   editor, or on a web view's frame. */
function readWindow([sel, text]) {
  const ed = document.querySelector(sel);
  const drawn = !!ed && [...ed.querySelectorAll('.view-lines .view-line')].some((n) => n.textContent.replace(/\u00a0/g, ' ').includes(text));
  const a = document.activeElement;
  return { drawn, inDiff: !!a && typeof a.closest === 'function' && !!a.closest('.monaco-diff-editor'), frame: !!a && a.tagName === 'IFRAME' };
}

/* t: { page, call, check, shot, until, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const { EDIT } = C.turnOf('claude-stopped-request');
  C.putFiles(folder, { [EDIT.file]: EDIT.before });
  const conv = await C.open(t, { channel: 'Stand-in card box typing', profile: 'claude-stopped-request' });
  if (!conv) return;
  const { f, close } = conv;
  const label = `${path.basename(EDIT.file)}${C.CLAUDE_TAB}`;
  const changed = EDIT.new.trim();
  try {
    // KT1. The message sent from the message box: the Edit's card waits, and its diff opens by itself and draws its change.
    await C.send(f, MESSAGE);
    const card = await until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find((c) => c.label === 'Make this edit to' && c.tool === `${path.basename(EDIT.file)}?`) || null; }, 30000, 100);
    if (!check(!!card, 'the Edit of total.js asks with its card', await f.evaluate(C.readCards))) return;
    const shown = await until(async () => {
      const d = ((await C.diffTabs(call)) || []).find((x) => x.label === label);
      if (!d || !d.active) return null;
      const w = await page.evaluate(readWindow, [C.MODIFIED, changed]);
      return w.drawn ? { diff: d, window: w } : null;
    }, 30000, 100);
    if (!check(!!shown, `the Edit's diff "${label}" opens by itself in front of the active group and draws the change`, { diffs: await C.diffTabs(call), window: await page.evaluate(readWindow, [C.MODIFIED, changed]) })) return;

    // KT2. The keyboard where the message was sent from: the page's message box.
    const kept = await f.evaluate(readFocus);
    const win = await page.evaluate(readWindow, [C.MODIFIED, changed]);
    check(kept.box && kept.page && win.frame && !win.inDiff, 'once the diff that opened by itself has drawn its change, the page\'s message box has the keyboard still, not the diff', { page: kept, window: win });
    await page.keyboard.type('z');
    const typed = await until(async () => { const x = await f.evaluate(readFocus); return x.value === 'z' ? x : null; }, 5000, 100);
    check(!!typed && typed.box, 'a letter typed then goes into the message box', typed || { page: await f.evaluate(readFocus), window: await page.evaluate(readWindow, [C.MODIFIED, changed]) });
    await page.keyboard.press('Backspace');
    await until(async () => ((await f.evaluate(readFocus)).value === '' ? true : null), 5000, 100);

    // KT3. A click in the card's box for other words, then the words typed in one go.
    await f.evaluate(watchKeys, BOX);
    const tapped = await C.tap(f, BOX);
    const inBox = tapped && await until(() => f.evaluate((sel) => { const b = document.querySelector(sel); return !!b && document.activeElement === b && document.hasFocus(); }, BOX), 5000, 100);
    check(!!inBox, 'a click in the card\'s box for other words puts the focus there', { tapped });
    await page.keyboard.type(WORDS);
    await until(() => f.evaluate(([sel, w]) => { const b = document.querySelector(sel); return !!b && b.value === w; }, [BOX, WORDS]), 5000, 100);
    const keys = await f.evaluate(readKeys);
    const landed = keysLanded(keys, WORDS);
    check(landed.ok, `each key of "${WORDS}" typed in one go reaches the page and goes into the box, which keeps the focus`, { ...landed, keys });
    await pointerAway(page, f, until);
    await shot('card-box-typing-01-box', { features: ['claude-card-box-typing'], part: C.EDITOR,
      expect: 'Left, the Claude Code chat tab: the message "[turn:claude-stopped-request] Count each item in the total.", the line "I will count each item in the total." and the row "Edit total.js"; over the empty message box the card "Make this edit to total.js?" with its change, the answers "1 Yes", "2 Yes, allow all edits and deletes this session" and "3 No", and under them the box for other words holding "use t2 instead" in full, "Enter to send" at its right. Right, in a second editor group, the diff tab "total.js \u00b7 Claude Code" in front, its right side with the changed line "for (const item of items) sum += item.price *" on green. Not: the box holding only "u" or part of the words, the words or a "z" in the message box, or a caret in the diff.' });

    // KT4. Esc in the box declines the request, its words going to the message box whole.
    await page.keyboard.press('Escape');
    const ended = await until(async () => {
      const v = await f.evaluate(() => ({ status: document.body.dataset.status || '', cards: document.querySelectorAll('#log .permission:not(.settled)').length,
        input: document.getElementById('input').value, inInput: document.activeElement === document.getElementById('input') }));
      return v.status === 'idle' && v.cards === 0 ? v : null;
    }, 30000, 300);
    check(!!ended && ended.input === WORDS && ended.inInput, 'Esc in the box declines the request and its words go to the message box whole, the focus there', ended);
    check(C.fileText(folder, EDIT.file) === EDIT.before, 'total.js is as it was', C.fileText(folder, EDIT.file));
    await f.fill('#input', '').catch(() => {});
  } finally {
    await close();
  }
}

module.exports = { run, keysLanded, readFocus, watchKeys, readKeys, readWindow, WORDS };
