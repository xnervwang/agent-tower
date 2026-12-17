// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The height Claude Code's second answer keeps once its menu of places has been opened, as the Claude Code panel's new
 * look keeps it, measured in the window (offsetHeight, style.minHeight, getBoundingClientRect) for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-turns/claude-place-menu.js), in Dark Modern and
 * in Light Modern, each on a request of its own:
 *
 *   a new request      nothing held: on a wide page the answer is as high as its one line of words
 *   narrow, opened     on a page about 347px wide the words take more lines; the menu opened from the arrow sets the
 *                      answer's min-height to the height it has then, before the menu is shown, and closing it keeps it
 *   wide again         the words back on one line, the answer stays as high as it was on the narrow page, the words in
 *                      its middle, No still 4px under it
 *   a shorter place    This session picked from the menu opened from the place: the answer keeps that height, on the wide
 *                      page and on the narrow one again
 *
 * Lengths within half a pixel. The place picked is put back before the request is answered, and the theme, the editor
 * layout and the channel setting are put back as they were.
 */
const path = require('path');
const { kit, sentIn } = require('./t1-menu');
const SP = require('./screen-px');

const EDITOR = '#workbench\\.parts\\.editor';
/* The message that asks for the request, one for each theme's run. */
const MESSAGE = (name) => `[turn:claude-place-menu] Make the output folder (${name}).`;
const THEMES = Object.freeze([['dark', 'Default Dark Modern'], ['light', 'Default Light Modern']]);
/* The narrow page's width, about that of a chat beside an editor. */
const NARROW = 347;
const ARROW = '.permission:not(.settled) .perm-actions > button[data-decision] > .perm-more.opens-places';
const PLACE_WORDS = '.permission:not(.settled) .perm-actions > button[data-decision] .perm-place-at > .perm-place';
const ITEM = '.cc-place-menu .cc-place-item';

/* In the page: the open request's second answer, its height, what holds it, how high its words are and where they sit,
   what is under it, and the menu of places when it is shown. */
function readHold() {
  const card = document.querySelector('.permission:not(.settled)');
  const arrow = card && card.querySelector('.perm-actions > button[data-decision] > .perm-more.opens-places');
  if (!arrow) return null;
  const b = arrow.parentElement;
  const words = b.querySelector('.perm-words');
  const r = b.getBoundingClientRect();
  const w = words.getBoundingClientRect();
  const next = b.nextElementSibling;
  const menu = document.querySelector('.cc-place-menu');
  const shown = !!menu && menu.getClientRects().length > 0;
  const checked = shown ? menu.querySelector('.cc-place-item[aria-checked="true"]') : null;
  return {
    view: innerWidth, theme: (document.body.className.match(/vscode-(dark|light|high-contrast)/) || [])[1] || '', status: document.body.dataset.status || '',
    offset: b.offsetHeight, height: r.height, minHeight: b.style.minHeight, words: { top: w.top - r.top, height: w.height },
    under: next ? next.getBoundingClientRect().top - r.bottom : null, arrow: arrow.getBoundingClientRect().height,
    text: b.textContent.replace(/\s+/g, ' ').trim(), menu: shown, checked: checked ? checked.textContent.trim() : null,
  };
}

/* A length as the screen draws it: within one screen pixel too where the window is zoomed out (screen-px.js). */
let PX = 1;
const near = (a, b, d = 0.5) => SP.near(a, b, PX, d);

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  PX = await SP.screenPx(t.page);
  const { page, call, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (id) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', id);
  /* The chat's group `share` of the editor area, an empty group beside it; or the chat alone. */
  const layout = (share) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', share);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;');
  const log = path.join(root, 'claude-place-hold.jsonl');
  let id = '';
  try {
    await k.standIn('Stand-in place hold', '', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    const c = await k.open();
    id = c.id;
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code chat page in a tab of its own', c.id)) return;
    const read = () => f.evaluate(readHold);
    /* The page once `ok` holds for it, or null. */
    const when = (ok, ms = 10000) => until(async () => { const x = await read().catch(() => null); return x && ok(x) ? x : null; }, ms, 100);
    /* The chat alone in the editor area, and the page once it has grown wider than the narrow one. */
    const wide = async () => { await single(); return when((x) => x.view > NARROW + 200); };
    /* The chat's group made about `w` px wide: its share set and the page's width waited for, the share corrected from
       the width it gave. */
    const narrow = async (w) => {
      const area = await page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
      let share = area > 0 ? Math.min(0.8, Math.max(0.15, w / area)) : 0.28;
      for (let i = 0; i < 4; i++) {
        const before = (await read()).view;
        await layout(share);
        const x = await when((y) => y.view !== before || Math.abs(y.view - w) <= 1, 5000);
        const now = x ? x.view : before;
        if (Math.abs(now - w) <= 1) return x;
        share = Math.min(0.8, Math.max(0.15, share * w / now));
      }
      return read();
    };
    /* Opens the menu with a click on `what` and waits for it. */
    const open = async (what) => { await f.locator(what).first().click(); return when((x) => x.menu); };
    /* Closes it with Esc and waits for it to go. */
    const close = async () => { await f.locator(`${ITEM}[aria-checked="true"]`).press('Escape').catch(() => {}); return when((x) => !x.menu); };
    /* Picks the place named `label` from the open menu and waits for the answer to name it. */
    const pick = async (label, words) => { await f.locator(ITEM, { hasText: label }).first().click(); return when((x) => !x.menu && x.text.endsWith(words)); };

    for (const [name, idOf] of THEMES) {
      const tag = `${name === 'dark' ? 'Dark' : 'Light'} Modern`;
      await theme(idOf);
      await until(async () => (await f.evaluate((x) => document.body.classList.contains(x), `vscode-${name}`)) || null, 15000, 100);
      const went = await k.send(f, log, MESSAGE(name));
      const got = went && await until(() => sentIn(log).includes(MESSAGE(name)) || null, 15000, 100);
      check(!!got, `${tag}: the message goes to the stand-in program`, sentIn(log));

      // PH1. A new request: nothing held, as high as its line of words.
      const fresh = await until(async () => { const x = await read(); return x && x.theme === name && x.text.endsWith('for this project (just you)') ? x : null; }, 30000, 200);
      if (!check(!!fresh, `${tag}: the turn asks to run the command, its second answer with a place to change and the arrow at its end`, fresh || await read())) return;
      const atWide = await wide();
      check(!!atWide && !atWide.minHeight && near(atWide.height, atWide.words.height + 10),
        `${tag}: a new request's second answer holds no height, on a page ${atWide && atWide.view}px wide as high as its words and its 5px above and under them`, atWide);

      // PH2. Narrow, then opened from the arrow: held at the height it has then.
      const n0 = await narrow(NARROW);
      if (!check(!!n0 && near(n0.view, NARROW, 1) && n0.words.height > atWide.words.height && !n0.minHeight,
        `${tag}: on a page ${NARROW}px wide its words take more lines and nothing is held yet`, { n0, wide: atWide })) return;
      const held = n0.offset;
      const n1 = await open(ARROW);
      check(!!n1 && n1.minHeight === `${held}px` && n1.offset === held,
        `${tag}: opened from the arrow, the second answer's min-height is the ${held}px it had`, n1 || await read());
      const n2 = await close();
      check(!!n2 && n2.minHeight === `${held}px`, `${tag}: closed again, the height stays held`, n2 || await read());

      // PH3. Wide again: as high as on the narrow page, its words in the middle.
      const w1 = await wide();
      check(!!w1 && near(w1.height, held) && w1.minHeight === `${held}px` && near(w1.words.height, atWide.words.height) && w1.height > atWide.height + 10,
        `${tag}: with the page wide again its words take one line, and the second answer stays ${held}px high, not the ${atWide.height}px of a new request`, { w1, wide: atWide });
      check(!!w1 && near(w1.words.top, (w1.height - w1.words.height) / 2) && near(w1.arrow, w1.height) && near(w1.under, 4),
        `${tag}: its words in its middle, the arrow as high as the answer, No 4px under it`, w1);
      await f.locator('#log').hover({ position: { x: 4, y: 4 }, force: true });
      const look = { features: ['claude-place-hold'], part: EDITOR,
        expect: `A Claude Code chat tab in ${tag}, the chat alone in the editor area, with the request card "Allow this bash command?" over the message box. Its second answer "2 Yes, allow mkdir -p menu/out for this project (just you)" is on one line but its button is about ${held}px high, clearly higher than "1 Yes" and "3 No" (about ${atWide.height}px each), the words in the middle of it and the arrow strip at its right end the whole height of the button. No comes right under it; nothing overlaps and no menu is open.` };
      if (name === 'dark') await shot('place-hold-01-wide-dark', look);
      else await shot('place-hold-03-wide-light', look);

      // PH4. A shorter place picked: the height stays held, wide and narrow.
      const w2 = await open(PLACE_WORDS);
      check(!!w2 && w2.minHeight === `${held}px`, `${tag}: opened again from the place on the wide page, it stays held at ${held}px`, w2 || await read());
      const w3 = await pick('This session', 'for this session');
      check(!!w3 && near(w3.height, held) && w3.minHeight === `${held}px`, `${tag}: This session picked, the second answer names it and stays ${held}px high`, w3 || await read());
      const n3 = await narrow(NARROW);
      check(!!n3 && near(n3.height, held), `${tag}: narrow again with the shorter place, it is still ${held}px high`, n3);
      if (name === 'dark') {
        await f.locator('#log').hover({ position: { x: 4, y: 4 }, force: true });
        await shot('place-hold-02-narrow-session-dark', { features: ['claude-place-hold'], part: EDITOR,
          expect: `The chat about ${NARROW}px wide on the left, an empty group on the right. The request card's second answer now ends "for this session", on two lines or more, its button about ${held}px high with the arrow strip at its right end the whole height; "3 No" right under it. The button has not shrunk round the shorter words, and nothing overlaps.` });
      }

      // Put back the place, then answer with Yes.
      await open(PLACE_WORDS);
      const back = await pick('This project (just you)', 'for this project (just you)');
      check(!!back, `${tag}: This project (just you) picked again`, back || await read());
      await wide();
      await f.locator('.permission:not(.settled) .perm-actions > button[data-decision="allowOnce"]').first().click();
      const done = await until(async () => (await f.evaluate(() => document.body.dataset.status || '')) === 'idle' && !(await read()) || null, 30000, 200);
      check(!!done, `${tag}: the turn ends once the request is answered`, await f.evaluate(() => document.body.innerText.slice(-300)));
    }
  } finally {
    await theme(themeWas || 'Default Dark Modern').catch(() => {});
    await single().catch(() => {});
    if (id) await k.close(id);
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run, readHold };
