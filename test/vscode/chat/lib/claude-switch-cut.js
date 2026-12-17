// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When the words of a Claude Code page's switch line become a button, as the Claude Code panel's new look decides it,
 * for test/vscode/chat/run.js, on the stand-in claude program (lib/t3-replies-common.js) with the profile
 * stand-in-profiles/claude-switch-default.js. Sonnet is picked from the model menu after a first reply, in Dark Modern:
 *   wide page      "Switched to Sonnet 5.5" fits on its line: plain words, with no role, no tab stop, no
 *                  aria-expanded, the arrow pointer, no chevron and no short words in them
 *   page 220px     the chat's editor group narrowed until the words are cut short: a button (role, tab stop,
 *                  aria-expanded false) under the pointer's hand, a 12px chevron at its end, and, the page being 330px
 *                  wide or less, the short words "Switched model" in place of the full ones
 *   a click        opens them: aria-expanded true, the full words shown and wrapped, the short ones gone
 *   Enter          on the focused words closes them again
 *   wide again     the words stay a button, now showing their full words, as the panel's line stays one
 * Lengths within half a pixel. The editor layout, the channel setting, the theme and the tab are put back as they were.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { pointerAway } = require('./pointer-away');

const PROFILE = 'claude-switch-default';
const SONNET = 'claude/us.anthropic.claude-sonnet-5-5';
/* A page this wide leaves the line too little room for "Switched to Sonnet 5.5" between its waves. */
const NARROW = 220;

/* In the page: the last switch line's words and their parts. */
function readCut() {
  const menu = document.getElementById('modelMenu');
  const lines = [...document.querySelectorAll('#log .switch-line')].filter((e) => e.getClientRects().length);
  const line = lines[lines.length - 1];
  const out = { width: innerWidth, menuOpen: !!menu && !menu.hidden, count: lines.length };
  if (!line) return out;
  const label = line.querySelector('.switch-label');
  const box = (e) => { const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width, height: b.height }; };
  const shown = (e) => !!e && e.getClientRects().length > 0;
  const full = label.querySelector('.switch-full'), short = label.querySelector('.switch-short'), chev = label.querySelector('.switch-chevron');
  const words = document.createRange();
  words.selectNodeContents(full || label);
  const s = getComputedStyle(label);
  return { ...out, text: label.textContent, fullText: full ? full.textContent : null, role: label.getAttribute('role'), tab: label.getAttribute('tabindex'),
    expanded: label.getAttribute('aria-expanded'), classes: label.className, cursor: s.cursor, whiteSpace: s.whiteSpace,
    fullShown: shown(full), shortShown: shown(short), shortText: short ? short.textContent : null, chevron: shown(chev) ? box(chev) : null,
    label: box(label), line: box(line), wordsWidth: words.getBoundingClientRect().width, focused: document.activeElement === label };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { page, call, check, shot, until } = t;
  const log = path.join(t.root, 'claude-switch-cut-control.jsonl');
  const moved = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).model); } catch (_) { return []; } };
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const single = () => call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;');
  await theme('Default Dark Modern');
  const c = await common.open(t, 'switch-cut', { CLAUDE_STAND_IN_PROFILE: PROFILE, CLAUDE_DEFAULT_LABEL_LOG: log });
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  const read = () => c.f.evaluate(readCut);
  const when = async (ok, ms = 20000) => (await until(async () => { const r = await read().catch(() => null); return r && ok(r) ? r : null; }, ms, 200)) || read().catch(() => null);
  const near = (a, b) => typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 0.5;
  /* The chat's group the share of the editor area that leaves its page `px` wide, an empty group beside it, found by
     setting a share and reading the page's width once its frame and the page inside it have taken it. */
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const area = await page.evaluate((s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().width : 0; }, common.EDITOR);
  const pageWidth = () => (c.f ? c.f.evaluate(() => innerWidth).catch(() => 0) : 0);
  const frameWidth = async () => { const fe = c.f ? await c.f.frameElement().catch(() => null) : null; const b = fe ? await fe.boundingBox() : null; return b ? Math.round(b.width) : 0; };
  const sizeTo = async (px) => {
    let share = area > 0 ? Math.min(0.8, Math.max(0.1, px / area)) : 0.2;
    let w = 0;
    for (let i = 0; i < 6; i++) {
      const was = await frameWidth();
      await layout(share);
      await c.again(5000);
      w = await until(async () => { const v = await pageWidth(); const fw = await frameWidth(); return v && fw === v && (fw !== was || fw === px) ? v : null; }, 15000, 100) || await pageWidth();
      if (!w || Math.abs(w - px) <= 2) break;
      share = Math.min(0.8, Math.max(0.1, share + (px - w) / area));
    }
    return w;
  };
  try {
    await c.send('Reply with the single word READY');
    check(!!(await c.ended('READY')), 'the stand-in answers a first message', await c.state().catch(() => null));
    await pointerAway(page, c.f, until);
    await c.f.click('#model');
    check(!!(await when((r) => r.menuOpen)).menuOpen, 'the model menu opens', await read());
    const before = moved().length;
    await c.f.click(`#modelMenu .model-row[data-model-id="${SONNET}"]`);
    await until(() => (moved().slice(before).includes(SONNET.replace(/^claude\//, '')) ? true : null), 15000, 200);

    // SC1. A wide page: the words fit and are plain.
    const wide = await when((r) => !r.menuOpen && r.count === 1);
    check(!!wide && wide.text === 'Switched to Sonnet 5.5' && wide.wordsWidth <= wide.label.width + 0.5,
      `on a page ${wide && wide.width}px wide the line reads "Switched to Sonnet 5.5", its words fitting (${wide && wide.wordsWidth}px in ${wide && wide.label && wide.label.width}px)`, wide);
    check(!!wide && wide.role === null && wide.tab === null && wide.expanded === null && wide.cursor === 'auto' && !wide.chevron && wide.shortText === null && !/\bopenable\b/.test(wide.classes),
      'words that fit are plain: no role, no tab stop, no aria-expanded, the arrow pointer, no chevron and no short words', wide);
    await shot('claude-switch-cut-01-wide', { features: ['claude-switch-cut'], part: common.EDITOR,
      expect: 'A Claude Code chat tab in a dark theme: the first message and its reply READY, then a line across the log reading "Switched to Sonnet 5.5" in small grey text between two thin wavy lines. No chevron ("›") after the words, and no "Switched model".' });

    // SC2. The page narrowed: the words cut short become a button.
    const w = await sizeTo(NARROW);
    check(w > 0 && w <= NARROW + 2, `the chat's group narrowed, its page is ${w}px wide (${NARROW}px wanted)`, { w, area });
    const cut = await when((r) => r.count === 1 && r.role === 'button');
    check(!!cut && cut.role === 'button' && cut.tab === '0' && cut.expanded === 'false' && /\bopenable\b/.test(cut.classes),
      'the words cut short are a button: role button, a tab stop, aria-expanded false', cut);
    check(!!cut && cut.cursor === 'pointer', `under the pointer they take the hand (${cut && cut.cursor})`, cut);
    check(!!cut && !!cut.chevron && near(cut.chevron.width, 12) && near(cut.chevron.height, 12) && cut.chevron.right <= cut.label.right + 0.5 && cut.chevron.left >= cut.label.left,
      'a 12px chevron at the end of the words', cut && { chevron: cut.chevron, label: cut.label });
    check(!!cut && cut.width <= 330 && cut.shortShown && cut.shortText === 'Switched model' && !cut.fullShown && cut.fullText === 'Switched to Sonnet 5.5',
      `on a page ${cut && cut.width}px wide, 330px or less, they read "Switched model" in place of "Switched to Sonnet 5.5"`, cut);
    await shot('claude-switch-cut-02-narrow', { features: ['claude-switch-cut'], part: common.EDITOR,
      expect: 'The same Claude Code chat tab, its editor group narrowed to a thin strip with an empty group beside it: the line across the log reads "Switched model" in small grey text followed by a small chevron pointing right ("›"), between two short wavy lines; the short words may end in an ellipsis where the strip is too narrow for them. Not "Switched to Sonnet 5.5" there.' });

    // SC3. A click opens them whole, Enter closes them again.
    await c.f.click('#log .switch-line .switch-label');
    const open = await when((r) => r.expanded === 'true');
    check(!!open && open.expanded === 'true' && /\bopen\b/.test(open.classes) && open.fullShown && !open.shortShown && open.whiteSpace === 'pre-wrap',
      'a click opens the words: aria-expanded true, "Switched to Sonnet 5.5" shown whole and wrapped, "Switched model" gone', open);
    await shot('claude-switch-cut-03-open', { features: ['claude-switch-cut'], part: common.EDITOR,
      expect: 'The narrowed Claude Code chat tab: the line across the log now shows the whole words "Switched to Sonnet 5.5", centred and wrapped onto more than one line if they need it, with the chevron after them turned to point down. Not "Switched model".' });
    check(!!open && open.focused, 'the click leaves the focus on the words', open);
    await page.keyboard.press('Enter');
    const shut = await when((r) => r.expanded === 'false');
    check(!!shut && shut.expanded === 'false' && !/\bopen\b/.test(shut.classes) && shut.shortShown && !shut.fullShown,
      'Enter on them closes them again, "Switched model" shown', shut);

    // SC4. Wide again: still a button, its full words shown.
    await pointerAway(page, c.f, until);
    await single();
    await c.again(5000);
    const back = await when((r) => r.width > 400 && r.count === 1);
    check(!!back && back.role === 'button' && back.fullShown && !back.shortShown && back.text.startsWith('Switched to Sonnet 5.5'),
      `back on a page ${back && back.width}px wide the words stay a button, reading "Switched to Sonnet 5.5"`, back);
  } finally {
    await single().catch(() => {});
    await pointerAway(page, c.f, until).catch(() => {});
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run, readCut };
