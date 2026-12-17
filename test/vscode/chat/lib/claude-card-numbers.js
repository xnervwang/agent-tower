// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The numbers of the lines of the change on Claude Code's request card for a Write of a file that is there, as the Claude
 * Code panel's new look draws them, for test/vscode/chat/run.js on the stand-in claude program (lib/t2-cards.js,
 * helper/stand-in-turns/claude-card-diff.js; chat/media/claude-diff-colors.css): the number of a line added or removed
 * in the panel's text colour, fully opaque; the number of an unchanged line in the panel's quiet ink, fully opaque, as
 * a call's row draws every number (lib/claude-row-numbers.js). Each colour is the computed colour of the number against
 * that of a probe in the same box whose colour is the variable, so in the theme's own values. The Write's card is read in Dark Modern, Light
 * Modern and High Contrast, and then, one of its two changes rejected in its diff, with Show Claude's version not
 * applied. The Edit asked before it draws its own strings, unnumbered, as the panel's card does. The theme is put back.
 */
const C = require('./t2-cards');
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-card-diff] Raise the version and count the items in the total.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const HC = 'Default High Contrast';

/* The numbered lines of the change of the open request `request`: each line's kind, number, the number's colour and
   opacity, and its text; the text colour (--cc-primary) and the quiet ink (--cc-quiet) in that box;
   how many lines it draws, numbered or not; whether the change is drawn not applied, and the theme's kind. Null when
   the card shows no change. */
function readNumbers(request) {
  const yes = document.querySelector(`#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  const card = yes && yes.closest('.permission');
  const diff = card && card.querySelector('.perm-diff');
  const list = diff && !diff.hidden && diff.querySelector('.diff-rows');
  if (!list) return null;
  const probe = (css) => {
    const s = document.createElement('span');
    s.style.cssText = css;
    list.append(s);
    const color = getComputedStyle(s).color;
    s.remove();
    return color;
  };
  const rows = [...list.querySelectorAll('.diff-row')].filter((r) => r.querySelector('.diff-n')).map((r) => {
    const n = r.querySelector('.diff-n');
    const t = r.querySelector('.diff-text');
    const s = getComputedStyle(n);
    return { k: r.classList.contains('d-add') ? 'add' : r.classList.contains('d-del') ? 'del' : 'ctx', n: n.textContent, color: s.color, opacity: s.opacity, t: t ? t.textContent : '' };
  });
  return { lines: list.querySelectorAll('.diff-row').length, rows, primary: probe('color: var(--cc-primary)'), quiet: probe('color: var(--cc-quiet)'), plain: diff.classList.contains('not-applied'),
    light: document.body.classList.contains('vscode-light'), hc: document.body.classList.contains('vscode-high-contrast') };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, check, shot, until, folder } = t;
  const { viaUi } = require('./window').helpers(call);
  const { EDIT, WRITE, DONE } = C.turnOf('claude-card-diff');
  C.putFiles(folder, { [EDIT.file]: EDIT.before, [WRITE.file]: WRITE.before });
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme(DARK);
  const conv = await C.open(t, { channel: 'Stand-in card numbers' });
  if (!conv) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const { f } = conv;
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  const yes = (request) => C.tap(f, `#log .permission:not(.settled) button[data-decision="allowOnce"][data-request="${request}"]`);
  /* Reads request `request` until its change is drawn numbered in theme `kind` ('dark', 'light' or 'hc'), and not
     applied when `plain`. */
  const readIn = async (request, kind, plain = false) => (await until(async () => {
    const v = await f.evaluate(readNumbers, request);
    return v && v.rows.length && v.light === (kind === 'light') && v.hc === (kind === 'hc') && v.plain === plain ? v : null;
  }, 20000, 300)) || f.evaluate(readNumbers, request);
  const judge = (tag, v) => {
    const changed = v ? v.rows.filter((r) => r.k !== 'ctx') : [];
    const same = v ? v.rows.filter((r) => r.k === 'ctx') : [];
    check(!!v && changed.some((r) => r.k === 'add') && changed.some((r) => r.k === 'del') && same.length > 0 && v.rows.every((r) => /^\d+$/.test(r.n)),
      `${tag}: the card numbers its lines added, removed and unchanged`, v && v.rows.map((r) => [r.k, r.n, r.t]));
    check(!!v && changed.length > 0 && changed.every((r) => r.color === v.primary && r.opacity === '1'),
      `${tag}: the number of each line added or removed is in the text colour, fully opaque`, v && { primary: v.primary, numbers: changed.map((r) => [r.k, r.n, r.color, r.opacity]) });
    check(!!v && v.quiet !== v.primary && same.length > 0 && same.every((r) => r.color === v.quiet && r.opacity === '1'),
      `${tag}: the number of an unchanged line is in the quiet ink, fully opaque`, v && { quiet: v.quiet, primary: v.primary, numbers: same.map((r) => [r.n, r.color, r.opacity]) });
  };
  try {
    await C.send(f, MESSAGE);

    // CN1. The Edit's card: its own strings, no line numbered, as on the panel's card.
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === 'pyproject.toml?');
    if (!check(!!e, 'an Edit of pyproject.toml asks with its card', await f.evaluate(C.readCards))) return;
    const ed = await until(async () => { const v = await f.evaluate(readNumbers, e.request); return v && v.lines > 0 ? v : null; }, 20000, 300) || await f.evaluate(readNumbers, e.request);
    check(!!ed && ed.lines > 0 && ed.rows.length === 0, "the Edit's card draws its own strings with no line numbered", ed);
    await yes(e.request);
    const edited = await until(() => (C.fileText(folder, EDIT.file) === EDIT.before.replace(EDIT.old, EDIT.new) ? true : null), 15000, 300);
    check(!!edited, 'Yes makes the edit', C.fileText(folder, EDIT.file));

    // CN2. The Write of total.js, a file that is there, in a dark, a light and a high contrast theme.
    const w = await cardWith((c) => c.label === 'Allow write to' && c.tool === 'total.js?');
    if (!check(!!w, 'the Write of total.js asks with its card', await f.evaluate(C.readCards))) return;
    judge('the Write card, dark', await readIn(w.request, 'dark'));
    await pointerAway(page, f, until);
    await shot('card-numbers-01-write-dark', { features: ['claude-card-numbers'], part: C.EDITOR,
      expect: 'The card "Allow write to total.js?": its box numbers each line at the left, 2, 3, 3, 4, then "2 unchanged lines", then 7, 7, 8. The 3s of "for (const item of items) sum += item.price;" on red and of "... item.price * item.count;" on green, and the 7s of "const LIMIT = 10;" on red and "const LIMIT = 12;" on green, are as bright as the plain text of the code; the 2, the 4 and the 8 of the unchanged lines ("let sum = 0;", "return sum;", "module.exports = ...") are a dimmer grey. Not: the 3s and 7s as dim as the 2, 4 and 8.' });
    await theme(LIGHT);
    judge('the Write card, light', await readIn(w.request, 'light'));
    await pointerAway(page, f, until);
    await shot('card-numbers-02-write-light', { features: ['claude-card-numbers'], part: C.EDITOR,
      expect: 'The window in a light theme. The same card: the 3s and 7s of the red and green lines in the dark text colour of the code, the 2, 4 and 8 of the unchanged lines a lighter grey. Not: the 3s and 7s as light as the 2, 4 and 8.' });
    await theme(HC);
    judge('the Write card, high contrast', await readIn(w.request, 'hc'));
    await pointerAway(page, f, until);
    await shot('card-numbers-03-write-high-contrast', { features: ['claude-card-numbers'], part: C.EDITOR,
      expect: 'The window in the high contrast theme, black with white edges. The same card, its lines without fills: the 3s and 7s of the removed and added lines in full white, the 2, 4 and 8 of the unchanged lines dimmer. Not: the 3s and 7s dimmed like the 2, 4 and 8.' });
    await theme(DARK);

    // CN3. One of the Write's two changes rejected in its diff: Show Claude's version, not applied.
    const reject = page.locator(`${C.EDITOR} [aria-label="Reject this change"]`).first();
    const barShown = await reject.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
    check(barShown, "the write's diff opens beside the conversation with a bar on its first change", barShown);
    if (barShown) await viaUi('agentTower.chat.rejectChange', () => reject.click());
    const noted = barShown ? await until(async () => { const c = (await f.evaluate(C.readCards)).cards.find((x) => x.request === w.request); return c && c.version === 'Show Claude’s version' ? c : null; }, 15000, 300) : null;
    check(!!noted, 'one change rejected, the card offers Show Claude’s version', noted);
    if (noted) {
      await C.tap(f, '#log .permission:not(.settled) .cc-file-version');
      judge("Claude's version not applied, dark", await readIn(w.request, 'dark', true));
      await pointerAway(page, f, until);
      await shot('card-numbers-04-not-applied', { features: ['claude-card-numbers'], part: C.EDITOR,
        expect: 'The card "Allow write to total.js?" with the button "Hide Claude’s version": its box shows Claude\'s whole change without red or green fills, the code in the plain text colour; the numbers of the lines Claude adds and removes as bright as that text, those of the unchanged lines a dimmer grey. Not: every number in the same dim grey.' });
    }
    await yes(w.request);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await page.mouse.move(5, 5).catch(() => {});
    await conv.close();
  }
}

module.exports = { run, readNumbers };
