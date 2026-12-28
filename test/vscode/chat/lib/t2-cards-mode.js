// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The permission mode of a new Claude Code conversation and the line that tells of it, for test/vscode/chat/run.js on
 * the stand-in claude program (lib/t2-cards.js) with a profile (stand-in-profiles/t2-cards-auto.js) whose model runs
 * auto mode. With no mode named by the settings, the conversation starts in auto mode, and at the top of the message
 * box a line says "Auto mode is now the default · Runs what it judges lower-risk, blocks the rest, rarely asks", with
 * Learn more and a close button. Learn more puts the longer description and a Permission modes link in its place and
 * becomes Show less. The mode pill under the box opens the Mode menu, which lists each mode with its line and checks
 * auto mode, leaving the focus on the pill; Esc closes it without picking a mode and gives the keys back to the message
 * box. The close button takes the line away, and the extension keeps it closed on pages opened afterwards.
 * Opened with Enter on the pill, Shift+Tab there moves auto mode on to the next mode as in the message box, the menu
 * kept open with that mode checked and the keys on the pill; Tab takes the keys to the menu's first row, the menu kept
 * open, and Esc from there gives them back to the pill. Auto mode is picked again at the end.
 *
 * A closed line stays closed on this computer (lib/claude-mode-line-closed.js), so this step puts the pages' storage of
 * it and the extension's file back as it found them, for the later steps that look at the line.
 *
 * Then the step clears the mode used last (the window tests' handle api.test.claudeLastMode; the mode is put back at
 * the end) and runs a program whose Default model's row in its model list leaves supportsAutoMode out while another
 * model runs auto mode (stand-in-profiles/t2-cards-auto-model.js), as Claude Code's panel takes such a model: a new
 * conversation starts in Manual with no auto mode line; the Mode menu lists Manual, Accept edits and Plan, then Auto
 * greyed with "Not available for the selected model" in place of its line, then Bypass permissions, which the menu
 * always has, and a click on Auto picks nothing; Shift+Tab
 * in the message box goes round the three, passing over Auto, each press sent while the program has yet to answer the
 * ones before it (the stand-in keeps its answers to set_permission_mode until the presses are done,
 * CLAUDE_STAND_IN_HOLD), and the page stays on Manual, where the presses came round to, as the answers come; and the
 * next conversation, once the program has listed its models, starts in Manual too. On the stand-in's built-in model
 * list (no profile), where no model says it runs auto mode, the menu has no Auto at all.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const LC = require('./claude-mode-line-closed');
const { CHAT } = require('./window');

const TITLE = 'Auto mode is now the default';
const LINE = 'Runs what it judges lower-risk, blocks the rest, rarely asks';
const MORE = 'Auto mode lets Claude handle permission prompts automatically.';

/* The mode the page is in, the line at the top of its message box, and the Mode menu when it is open. */
function readMode() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const line = document.querySelector('.cl-mode-line');
  const menu = document.querySelector('.mode-menu');
  const sel = document.getElementById('mode');
  return {
    mode: sel ? sel.value : '',
    line: line && line.getClientRects().length ? { kind: line.dataset.kind || '', words: text(line.querySelector('.cl-mode-line-words')), toggle: text(line.querySelector('.cl-mode-line-more')),
      link: text(line.querySelector('.cl-mode-line-link')), close: !!line.querySelector('.cl-mode-line-close') } : null,
    menu: menu && !menu.hidden ? [...menu.querySelectorAll('.mode-row')].map((r) => ({ mode: r.dataset.mode, name: text(r.querySelector('.menu-name')), desc: text(r.querySelector('.menu-desc')),
      current: r.classList.contains('current'), checked: !!r.querySelector('.codicon-check, .model-check'), off: r.classList.contains('off') })) : null,
  };
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call, check, shot, until, sleep } = t;
  const putFile = await LC.keepFile(call);
  const conv = await C.open(t, { channel: 'Stand-in auto', profile: 't2-cards-auto' });
  if (!conv) { await putFile().catch(() => {}); return; }
  const { f } = conv;
  const putPage = await LC.keepPage(f);
  try {
    // TM1. The conversation starts in auto mode, with the line that says so.
    const auto = await until(async () => { const m = await f.evaluate(readMode); return m.mode === 'auto' && m.line ? m : null; }, 30000, 300);
    check(!!auto && auto.line.kind === 'fromDefault' && auto.line.words === `${TITLE} · ${LINE}` && auto.line.toggle === 'Learn more' && auto.line.close,
      `a new conversation whose model runs auto mode starts in it, with "${TITLE} · ${LINE}", Learn more and a close button at the top of the message box`, auto || await f.evaluate(readMode));
    await shot('cards-mode-01-line', { features: ['claude-mode-line'],
      expect: `An empty Claude Code chat tab; at the top of its message box, inside the box's border, one line: a blue info icon, "${TITLE} · ${LINE}" with its title brighter, and at the right end of that line a small bordered button "Learn more" just before a close cross. At the right of the box's bottom row the mode pill shows the auto mode icon (an A in a ring) and "Auto". Not: Learn more straight after the words.` });

    // TM2. Learn more and Show less.
    await C.tap(f, '.cl-mode-line .cl-mode-line-more');
    const more = await until(async () => { const m = await f.evaluate(readMode); return m.line && m.line.toggle === 'Show less' ? m : null; }, 5000, 200);
    check(!!more && more.line.words.startsWith(`${TITLE} · ${MORE}`) && more.line.link === 'Permission modes', 'Learn more puts the longer description and a Permission modes link in its place, and becomes Show less', more || await f.evaluate(readMode));
    await shot('cards-mode-02-more', { features: ['claude-mode-line'],
      expect: `The line at the top of the message box now reads "${TITLE} · ${MORE} Claude checks each tool call …", wrapped over two lines or more; under them, at the left, an underlined grey "Permission modes" link, and at the right end of that line a bordered button "Show less"; the close cross stays at the right of the first line.` });
    await C.tap(f, '.cl-mode-line .cl-mode-line-more');

    // TM3. The Mode menu from the pill under the box.
    await C.tap(f, '.mode-pick:has(#mode)');
    const menu = await until(async () => { const m = await f.evaluate(readMode); return m.menu ? m : null; }, 5000, 200);
    const now = menu ? menu.menu.filter((r) => r.current) : [];
    check(!!menu && now.length === 1 && now[0].mode === 'auto' && now[0].checked && menu.menu.some((r) => r.mode === 'default') && menu.menu.every((r) => r.name),
      'the mode pill opens the Mode menu, auto mode checked as the mode in use', menu || await f.evaluate(readMode));
    await shot('cards-mode-03-menu', { features: ['claude-mode-line'],
      expect: 'Over the message box a menu headed "Mode" with "Shift Tab to switch" on its right; one row per mode, each with its icon, its name and a grey line under the name: "Manual", "Accept edits", "Plan" and "Auto"; "Auto" has a check at its right end. The line about auto mode is still at the top of the box under the menu.' });
    /* Keyboard focus stays on the mode button while the menu is open, as on the panel. */
    const focusKept = await f.evaluate(() => ({ on: document.activeElement && document.activeElement.id, row: !!(document.activeElement && document.activeElement.closest('.mode-menu')) }));
    check(focusKept.on === 'mode' && !focusKept.row, 'the Mode menu opens with the focus still on the mode pill', focusKept);
    await C.key(f, '#mode', 'Escape');
    const shut = await until(async () => { const m = await f.evaluate(readMode); return !m.menu && m.mode === 'auto' ? m : null; }, 5000, 200);
    const back = await f.evaluate(() => document.activeElement && document.activeElement.id);
    check(!!shut && back === 'input', 'Esc on the mode pill closes the menu, leaves the mode as it was and gives the keys back to the message box', { shut: shut || await f.evaluate(readMode), back });

    // TM4. The close button takes the line away.
    await C.tap(f, '.cl-mode-line .cl-mode-line-close');
    const closed = await until(async () => { const m = await f.evaluate(readMode); return !m.line ? m : null; }, 5000, 200);
    check(!!closed && closed.mode === 'auto', 'the close button takes the line away, the conversation still in auto mode', closed || await f.evaluate(readMode));
    /* Closing the line about the default closes the other kind of line too; the extension keeps both closed in its file
       once the page has told it. */
    const kept = await until(async () => { const k = await LC.closedKinds(call); return k.includes('fromDefault') && k.includes('on') ? k : null; }, 5000, 200);
    check(!!kept, 'the extension keeps the default\'s line and the other one closed for the pages opened later', kept || await LC.closedKinds(call));

    // TM5. Keys on the mode pill with its menu open, as on the panel. A key in the message box first, so that the
    // focus moved to the pill from there shows its ring as after a key.
    await C.key(f, '#input', 'Shift');
    await C.key(f, '#mode', 'Enter');
    const byKeys = await until(async () => { const m = await f.evaluate(readMode); return m.menu ? m : null; }, 5000, 200);
    const order = byKeys ? byKeys.menu.filter((r) => !r.off).map((r) => r.mode) : [];
    /* Shift+Tab goes round the modes but Bypass permissions, which it passes over in a conversation that has not been
       in it. */
    const ring = order.filter((m) => m !== 'bypassPermissions');
    const next = ring.length > 1 ? ring[(ring.indexOf('auto') + 1) % ring.length] : '';
    check(!!byKeys && order.includes('auto') && order.includes('bypassPermissions') && !!next && next !== 'bypassPermissions',
      'Enter on the mode pill opens the Mode menu, auto mode and Bypass permissions in it, a mode other than Bypass permissions after auto mode for Shift+Tab', { menu: byKeys, next });
    await C.key(f, '#mode', 'Shift+Tab');
    const moved = await until(async () => {
      const m = await f.evaluate(readMode);
      const now2 = m.menu ? m.menu.filter((r) => r.current) : [];
      return m.mode === next && now2.length === 1 && now2[0].mode === next && now2[0].checked ? m : null;
    }, 5000, 200);
    const onPill = await f.evaluate(() => ({ on: document.activeElement && document.activeElement.id, keys: !!document.activeElement && document.activeElement.matches(':focus-visible') }));
    check(!!moved && onPill.on === 'mode' && onPill.keys, `Shift+Tab on the mode pill moves auto mode on to the next one (${next}) as in the message box, the menu kept open with it checked and the keys left on the pill`,
      { moved: moved || await f.evaluate(readMode), onPill });
    await shot('cards-mode-04-shift-tab', { features: ['claude-mode-line'],
      expect: 'Over the message box the menu headed "Mode" with "Shift Tab to switch" still open, its rows "Manual", "Accept edits", "Plan", "Auto" and "Bypass permissions", the last one\'s name and icon in red; the check now at the right of "Manual", none at "Auto" or "Bypass permissions". The mode pill under the box shows the Manual icon (a raised hand) and has the keyboard\'s ring round the whole pill.' });
    await C.key(f, '#mode', 'Tab');
    const inRow = await until(() => f.evaluate(() => { const rows = [...document.querySelectorAll('.mode-menu:not([hidden]) .mode-row')]; const a = rows.indexOf(document.activeElement); return a >= 0 ? { a } : null; }), 5000, 200);
    check(!!inRow && inRow.a === 0, 'Tab on the mode pill takes the keys into the menu, to its first row, the menu kept open', inRow || await f.evaluate(readMode));
    await t.page.keyboard.press('Escape');
    const shut2 = await until(async () => { const m = await f.evaluate(readMode); return !m.menu ? m : null; }, 5000, 200);
    const back2 = await f.evaluate(() => ({ on: document.activeElement && document.activeElement.id, keys: !!document.activeElement && document.activeElement.matches(':focus-visible') }));
    check(!!shut2 && shut2.mode === next && back2.on === 'mode' && back2.keys, 'Esc from that row shuts the menu the keys opened and gives them back to the mode pill, with its ring, the mode as it was',
      { shut: shut2 || await f.evaluate(readMode), back: back2 });
    /* Auto mode again, picked with the pointer. */
    await f.focus('#input');
    await C.tap(f, '.mode-pick:has(#mode)');
    await C.tap(f, '.mode-menu:not([hidden]) .mode-row[data-mode="auto"]');
    await until(async () => { const m = await f.evaluate(readMode); return m.mode === 'auto' && !m.menu ? m : null; }, 5000, 200);
  } finally {
    await putPage(f).catch(() => {});
    await conv.close();
    await putFile().catch(() => {});
    await sleep(300);
  }
  await modelOff(t);
}

const MODEL_OFF = 'Not available for the selected model';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* Starts noting each value the page gives its mode select's data-current, the mode the page holds as in use: the
   value before each change, and readModes() adds the one it holds now. */
function watchModes() {
  const sel = document.getElementById('mode');
  if (window.__t2ModeWatch) window.__t2ModeWatch.disconnect();
  window.__t2Modes = [];
  if (!sel) return false;
  window.__t2ModeWatch = new MutationObserver((records) => { for (const r of records) window.__t2Modes.push(r.oldValue || ''); });
  window.__t2ModeWatch.observe(sel, { attributes: true, attributeFilter: ['data-current'], attributeOldValue: true });
  return true;
}
function readModes() {
  const sel = document.getElementById('mode');
  return [...(window.__t2Modes || []), sel ? sel.dataset.current || '' : ''];
}

/* TM6 to TM9: auto mode on a model whose row leaves supportsAutoMode out, and on a program none of whose models says it
   runs auto mode (see the file's header comment). */
async function modelOff(t) {
  const { call, check, shot, until, sleep } = t;
  const ext = (body, arg) => call(`${CHAT} ${body}`, arg);
  const lastWas = await ext('return typeof api.test.claudeLastMode === "function" ? api.test.claudeLastMode() : null;').catch(() => null);
  if (!check(lastWas !== null, 'the window tests\' handle for the mode used last is there', lastWas)) return;
  const noLast = () => ext('return api.test.claudeLastMode(arg);', '').catch(() => false);
  /* The page once the program has said its mode (the page's mode value is '' till then). */
  const said = (f) => until(async () => { const m = await f.evaluate(readMode); return m.mode ? m : null; }, 30000, 300);
  const openMenu = async (f) => {
    await C.tap(f, '.mode-pick:has(#mode)');
    return until(async () => { const m = await f.evaluate(readMode); return m.menu ? m : null; }, 5000, 200);
  };
  const closeMenu = async (f) => {
    await t.page.keyboard.press('Escape');
    await until(async () => { const m = await f.evaluate(readMode); return !m.menu ? m : null; }, 5000, 200);
  };
  let conv = null;
  try {
    // TM6. A first conversation on a model that does not run auto mode, though another model does. Its stand-in
    // answers set_permission_mode while the file `answers` is there (TM7 takes it away and puts it back).
    await noLast();
    const answers = path.join(t.root, 't2-cards-mode-answers');
    fs.writeFileSync(answers, 'go');
    conv = await C.open(t, { channel: 'Stand-in auto model', profile: 't2-cards-auto-model', env: { CLAUDE_STAND_IN_HOLD: `set_permission_mode=${answers}` } });
    if (!conv) return;
    let { f } = conv;
    const first = await said(f);
    check(!!first && first.mode === 'default' && !first.line,
      'a new conversation on a model whose row omits supportsAutoMode starts in Manual, with no auto mode line, even though another model runs auto mode', first || await f.evaluate(readMode));
    const menu = await openMenu(f);
    const picks = menu ? menu.menu.filter((r) => !r.off).map((r) => r.mode) : [];
    const off = menu ? menu.menu.filter((r) => r.off).map((r) => [r.mode, r.name, r.desc]) : [];
    check(!!menu && same(picks, ['default', 'acceptEdits', 'plan', 'bypassPermissions']) && same(off, [['auto', 'Auto', MODEL_OFF]]),
      `the Mode menu lists Manual, Accept edits, Plan and Bypass permissions to pick, and Auto greyed with "${MODEL_OFF}" in place of its line`, menu || await f.evaluate(readMode));
    await shot('cards-mode-05-model-off', { features: ['claude-mode-auto-model'],
      expect: `Over the message box the menu headed "Mode" with "Shift Tab to switch": "Manual" with a check at its right end, "Accept edits" and "Plan", each with its grey line, then "Auto" greyed out, its icon and name dimmer than the others, with "${MODEL_OFF}" as its line, and last "Bypass permissions" with its icon and name in red. No line about auto mode at the top of the message box; the mode pill shows the Manual icon (a raised hand).` });
    await C.tap(f, '.mode-menu:not([hidden]) .mode-row[data-mode="auto"]');
    await sleep(500);
    const still = await f.evaluate(readMode);
    check(still.mode === 'default' && !!still.menu, 'a click on the greyed Auto picks nothing: the menu stays open and the conversation stays in Manual', still);
    await closeMenu(f);

    // TM7. Shift+Tab in the message box goes round the modes the menu offers, skipping Auto, with the program
    // answering none of the presses until the last: each is sent, and as the answers come the page stays on Manual,
    // which is also kept as the mode used last.
    fs.unlinkSync(answers);
    const seen = [];
    for (let i = 0; i < 3; i++) {
      const before = (await f.evaluate(readMode)).mode;
      await C.key(f, '#input', 'Shift+Tab');
      const m = await until(async () => { const x = await f.evaluate(readMode); return x.mode && x.mode !== before ? x : null; }, 5000, 200);
      seen.push(m ? m.mode : '');
    }
    check(same(seen, ['acceptEdits', 'plan', 'default']), 'Shift+Tab in the message box goes from Manual to Accept edits, then Plan, then back to Manual, skipping Auto', seen);
    const watching = await f.evaluate(watchModes);
    fs.writeFileSync(answers, 'go');
    const kept = await until(async () => ((await ext('return api.test.claudeLastMode();').catch(() => '')) === 'default' ? true : null), 15000, 200);
    const shown = await until(async () => { const v = await f.evaluate(readModes); return v.length > 1 && v[v.length - 1] === 'default' ? v : null; }, 5000, 200) || await f.evaluate(readModes);
    check(watching && !!kept && shown.length > 1 && shown.every((v) => v === 'default') && (await f.evaluate(readMode)).mode === 'default',
      'with the program answering the three presses only after the last, the page names Manual as each answer comes, never Accept edits or Plan again, and Manual is kept as the mode used last',
      { kept: !!kept, shown, last: await ext('return api.test.claudeLastMode();').catch(() => null) });
    await conv.close();
    conv = null;

    // TM8. The next conversation, after the program has listed its models, does not start in auto mode either.
    await noLast();
    conv = await C.open(t, { channel: 'Stand-in auto model', profile: 't2-cards-auto-model' });
    if (!conv) return;
    ({ f } = conv);
    const next = await said(f);
    check(!!next && next.mode === 'default' && !next.line, 'the next conversation on that model starts in Manual too', next || await f.evaluate(readMode));
    await conv.close();
    conv = null;

    // TM9. A program none of whose models says it runs auto mode has no Auto in the menu at all.
    await noLast();
    conv = await C.open(t, { channel: 'Stand-in no auto', profile: '' });
    if (!conv) return;
    ({ f } = conv);
    const plain = await said(f);
    const rows = plain ? await openMenu(f) : null;
    check(!!plain && plain.mode === 'default' && !!rows && same(rows.menu.map((r) => [r.mode, r.off]), [['default', false], ['acceptEdits', false], ['plan', false], ['bypassPermissions', false]]),
      'where no model in the program\'s list runs auto mode, the Mode menu has Manual, Accept edits, Plan and Bypass permissions, and no Auto, greyed or not', rows || plain || await f.evaluate(readMode));
    if (rows) await closeMenu(f);
  } finally {
    if (conv) await conv.close().catch(() => {});
    await ext('return api.test.claudeLastMode(arg);', lastWas).catch(() => {});
    await sleep(300);
  }
}

module.exports = { run };
