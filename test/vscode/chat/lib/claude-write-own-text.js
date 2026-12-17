// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of a Claude Code Write over a file that is there, before the call's result, as the Claude Code panel's new
 * look draws it, for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-write-own-text.js; chat/media/claude-whole-file.js, claude-write-lines.css,
 * chat/src/ui/view-model.js): while its request waits, the text the Write writes, its twenty lines numbered 1 to 20 with
 * no line removed, not the change of the file its request brings, and "20 lines" at the row's right in the quiet ink
 * at 12/13 of the chat's text, in a dark, a light and a high contrast theme; once declined, the same text; a second
 * Write of the same text, allowed, shows the lines it changed, numbered as in the file, and its counts "+1 −1". The
 * theme is put back. The row shows the text's first 6 lines while the request waits and its first 4 once declined,
 * as a change not applied, with a button for the rest (chat/media/claude-diff-fold.js).
 */
const C = require('./t2-cards');
const SP = require('./screen-px');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-write-own-text] Change line ten of the plan.';

/* The `nth` (0-based) row of a Write of plan.txt: its state's words, class, colour and size, the colour and size the
   page's quiet ink and 12/13 of the chat's text resolve to there, whether its change is drawn as a whole file, and its
   lines as 'k:n:text' (k '+', '-', ' '), drawn whether the row is open or not, an unchanged line beside another once;
   the theme's kind. Null when there is no such row. */
function readWrite(nth) {
  const tool = [...document.querySelectorAll('#log .tool')].filter((t) => { const h = t.querySelector('.tool-head'); return h && /Write/.test(h.textContent) && /plan\.txt/.test(h.textContent); })[nth];
  if (!tool) return null;
  const st = tool.querySelector('.tool-state');
  const diff = tool.querySelector('.tool-diff');
  const probe = (css) => { const s = document.createElement('span'); s.style.cssText = css; tool.append(s); const c = getComputedStyle(s); const o = { color: c.color, size: parseFloat(c.fontSize) }; s.remove(); return o; };
  const rows = [];
  for (const r of diff ? diff.querySelectorAll('.diff-row') : []) {
    if (r.classList.contains('d-none')) continue;
    const pair = r.closest('.diff-split');
    const k = r.classList.contains('d-add') ? '+' : r.classList.contains('d-del') ? '-' : ' ';
    if (k === ' ' && pair && pair.lastElementChild === r && pair.firstElementChild !== r) continue;
    rows.push(`${k}:${(r.querySelector('.diff-n') || {}).textContent || ''}:${(r.querySelector('.diff-text') || r).textContent}`);
  }
  return { state: st ? st.textContent.trim() : '', lines: !!st && st.classList.contains('write-lines'), color: st ? getComputedStyle(st).color : '', size: st ? parseFloat(getComputedStyle(st).fontSize) : 0,
    quiet: probe('color: var(--cc-quiet)').color, small: probe('font-size: calc(var(--vscode-chat-font-size, 13px) * 12 / 13)').size,
    whole: !!(diff && diff.querySelector('.diff-rows.whole-file')), rows, running: tool.classList.contains('state-running'),
    light: document.body.classList.contains('vscode-light'), contrast: document.body.classList.contains('vscode-high-contrast') };
}

/* Scrolls the log so that the `nth` Write of plan.txt is in its middle, or with `top` near its top, its head under the
   message the log keeps on top; `arg` is nth or [nth, top]. */
function bringIn(arg) {
  const [nth, top] = Array.isArray(arg) ? arg : [arg, false];
  const tool = [...document.querySelectorAll('#log .tool')].filter((t) => { const h = t.querySelector('.tool-head'); return h && /Write/.test(h.textContent) && /plan\.txt/.test(h.textContent); })[nth];
  if (!tool) return false;
  tool.scrollIntoView({ block: top ? 'start' : 'center' });
  let box = tool.parentElement;
  while (top && box && box.scrollHeight <= box.clientHeight) box = box.parentElement;
  if (top && box) box.scrollBy(0, -90);
  return true;
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { call, check, shot, until, folder } = t;
  const { PLAN, DONE } = C.turnOf('claude-write-own-text');
  C.putFiles(folder, { [PLAN.file]: PLAN.before });
  const text = PLAN.after.split('\n').slice(0, -1);
  const whole = text.map((l, i) => `+:${i + 1}:${l}`);
  const asking = whole.slice(0, 6);
  const notApplied = whole.slice(0, 4);
  const themeWas = await call('return vscode.workspace.getConfiguration("workbench").inspect("colorTheme").globalValue;');
  const setTheme = (id) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg === null ? undefined : arg, vscode.ConfigurationTarget.Global); return true;',
    id === undefined ? null : id);
  const conv = await C.open(t, { channel: 'Stand-in write text' });
  if (!conv) return;
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const answer = (request, decision) => C.tap(f, `#log .permission:not(.settled) button[data-decision="${decision}"][data-request="${request}"]`);
  const rowOf = (nth) => f.evaluate(readWrite, nth);
  let changedTheme = false;
  try {
    await C.send(f, MESSAGE);
    const first = await cardWith((x) => x.label === 'Allow write to' && x.tool === 'plan.txt?');
    if (!check(!!first, 'the Write of plan.txt asks with its card', await f.evaluate(C.readCards))) return;

    // WO1. While the request waits: the text the Write writes, numbered from 1, and "20 lines" in the quiet ink.
    const waiting = await until(async () => { const x = await rowOf(0); return x && x.state === '20 lines' ? x : null; }, 15000, 300) || await rowOf(0);
    check(!!waiting && waiting.running && waiting.whole && JSON.stringify(waiting.rows) === JSON.stringify(asking),
      "while its request waits the row holds the text the Write writes, its first 6 of 20 lines numbered from 1, no line removed: not the file's change the request brings", waiting && { whole: waiting.whole, rows: waiting.rows.slice(0, 6), n: waiting.rows.length });
    const inks = (x) => !!x && x.state === '20 lines' && x.lines && x.color === x.quiet && near(x.size, x.small);
    check(inks(waiting), 'and at its right "20 lines", in the quiet ink at 12/13 of the chat\'s text, as the panel writes it', waiting && { state: waiting.state, color: waiting.color, quiet: waiting.quiet, size: waiting.size, small: waiting.small });
    await f.evaluate(bringIn, 0);
    await pointerAway(t.page, f, t.until);
    await shot('write-own-text-01-waiting-dark', { features: ['claude-write-own-text'], part: C.EDITOR,
      expect: 'In the conversation the row "Write plan.txt" with "20 lines" at its right in small grey words, closed; under it the card "Allow write to plan.txt?" with "Overwrites the file." and its change, lines 9 to 11. Not: "+1 −1" or nothing at the row\'s right, or the row open on the lines 9 to 11 of the file.' });

    // WO2. A light and a high contrast theme: the same words in those themes' quiet ink.
    const themes = await call(`const all = vscode.extensions.all.flatMap((e) => (e.packageJSON.contributes && e.packageJSON.contributes.themes) || []);
      const pick = (ui, re) => { const x = all.find((e) => e.uiTheme === ui && re.test(e.path || "")); return x ? (x.id || x.label) : null; };
      return { light: pick("vs", /light_modern|light_plus/), contrast: pick("hc-black", /hc_black/) };`);
    if (check(!!themes && !!themes.light && !!themes.contrast, 'VS Code has its light and its high contrast theme to pick', themes)) {
      for (const which of ['light', 'contrast']) {
        changedTheme = true;
        await setTheme(themes[which]);
        const x = await until(async () => { const v = await rowOf(0); return v && (which === 'light' ? v.light : v.contrast) && v.color !== waiting.color ? v : null; }, 20000, 300) || await rowOf(0);
        check(inks(x) && x.color !== waiting.color && JSON.stringify(x.rows) === JSON.stringify(asking),
          `with the ${which} theme ${themes[which]} the row says "20 lines" in that theme's quiet ink, over the same text`, x && { state: x.state, color: x.color, quiet: x.quiet, size: x.size, small: x.small });
        await f.evaluate(bringIn, 0);
        await pointerAway(t.page, f, t.until);
        if (which === 'light') {
          await shot('write-own-text-02-waiting-light', { features: ['claude-write-own-text'], part: C.EDITOR,
            expect: 'The window in a light theme. The row "Write plan.txt" with "20 lines" at its right in mid-grey words, closed, the request card under it. Not: black words, or nothing at the row\'s right.' });
        } else {
          await shot('write-own-text-03-waiting-high-contrast', { features: ['claude-write-own-text'], part: C.EDITOR,
            expect: 'The window in the high contrast theme, black. The row "Write plan.txt" with "20 lines" at its right in light grey words, the request card under it with its light edges. Not: nothing at the row\'s right.' });
        }
      }
      await setTheme(themeWas);
      changedTheme = false;
      await until(async () => { const v = await rowOf(0); return v && v.color === waiting.color ? v : null; }, 20000, 300);
    }

    // WO3. Declined: the row still holds the text the Write would have written.
    await answer(first.request, 'deny');
    const declined = await until(async () => { const x = await rowOf(0); return x && x.state === 'Declined' ? x : null; }, 15000, 300) || await rowOf(0);
    check(!!declined && declined.state === 'Declined' && !declined.lines && declined.whole && JSON.stringify(declined.rows) === JSON.stringify(notApplied),
      'once declined the row shows the text it would have written, its first 4 of 20 lines, as the panel\'s row of a declined Write', declined && { state: declined.state, whole: declined.whole, rows: declined.rows.slice(0, 6), n: declined.rows.length });
    await f.evaluate(bringIn, [0, true]);
    await pointerAway(t.page, f, t.until);
    await shot('write-own-text-04-declined', { features: ['claude-write-own-text'], part: C.EDITOR,
      expect: 'Near the top of the log, under the message, the row "Write plan.txt" marked Declined, open on the first four lines of the text, "step 01: item number 1" to "step 04: item number 4", each with its number from 1 in grey at the left, no + or − before any line and no green or red fill, and "16 more lines" under them; the card of the second Write over the rest of the log. Not: lines 9 to 11 of the file with a − line and a + line, or "20 lines" at the row\'s right.' });

    // WO4. The second Write, allowed: the lines it changed, numbered as in the file, and its counts.
    const second = await cardWith((x) => x.label === 'Allow write to' && x.tool === 'plan.txt?' && x.request !== first.request);
    if (!check(!!second, 'the second Write of plan.txt asks with its card', await f.evaluate(C.readCards))) return;
    const asked = await rowOf(1);
    check(!!asked && asked.state === '20 lines' && asked.whole, 'it too says "20 lines" while it waits', asked && { state: asked.state, whole: asked.whole });
    await answer(second.request, 'allowOnce');
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    check(C.fileText(folder, PLAN.file) === PLAN.after, 'the second Write was made, the first not', C.fileText(folder, PLAN.file));
    const ran = await until(async () => { const x = await rowOf(1); return x && !x.running && !x.whole ? x : null; }, 15000, 300) || await rowOf(1);
    check(!!ran && !ran.lines && ran.state.replace(/\s+/g, ' ') === '+1 −1' && JSON.stringify(ran.rows) === JSON.stringify([' :9:step 09: item number 9', '-:10:step 10: item number 10', '+:10:step 10: item number ten', ' :11:step 11: item number 11']),
      'once it has run, its row shows the lines it changed, numbered as in the file, and "+1 −1": no longer the text', ran && { state: ran.state, whole: ran.whole, rows: ran.rows });
    await f.evaluate(bringIn, 1);
    await pointerAway(t.page, f, t.until);
    await shot('write-own-text-05-allowed', { features: ['claude-write-own-text'], part: C.EDITOR,
      expect: 'Above, the declined Write\'s first lines numbered from 1 with no + or − and "16 more lines" under them; under it the row "Write plan.txt" with "+1 −1" at its right, open on line 9, line 10 removed ("item number 10") and added ("item number ten") with their − and +, and line 11; then the reply "Line ten of the plan now reads ten.". Not: "20 lines" on the second row, or twenty lines under it.' });
  } finally {
    if (changedTheme) await setTheme(themeWas).catch(() => {});
    await t.page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readWrite };
