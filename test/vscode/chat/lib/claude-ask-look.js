// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How Claude Code's questions look on Agent Tower's page beside Claude Code's panel, on the stand-in claude program (its
 * ask turn, helper/stand-in-turns/cc-probe.js), for test/vscode/chat/run.js:
 *   AL1 in a tab: a question whose options have previews keeps its header over the card, and the preview of the option
 *       picked, under that option's name, beside the options; answered, its row lists both its options and no Show all
 *       options, as a question of two options is drawn;
 *   AL2 a turn that asks two questions in one call, then Focus view on with its key (Ctrl+Alt+F): the turn's line says
 *       it asked 2 questions; a turn whose question was declined, Focus view still on: its line has the grey ring of a
 *       declined call, not the warning dot; Focus view off with the key at the end of the log: the log stays at its end;
 *  AL2b with Focus view on, a turn with a command declined and one stopped while it ran: its line counts only the
 *       declined one among the commands tried and has the ring, and the row after it is the turn's Interrupted row,
 *       which stays after the Collapse row once the line is opened; a turn whose command's request is stopped with
 *       the stop button: its line "1 tool call · 1 stopped", then the Interrupted row; a turn whose plan is sent back
 *       to planning: its line says "1 tool call · 1 failed" with the warning dot, the count not in red; Focus view
 *       off, the two stopped turns have no Interrupted row, their calls' rows ending in Stopped and Interrupted;
 *   AL3 in the secondary side bar, narrower: the preview under the options and the header over the card; with the
 *       focus in its message box, Ctrl+Alt+F turns Focus view on and off, the keys of your message before and after go
 *       up and down to them (Ctrl+Alt+Up and Down, Cmd+Option+Up and Down on a Mac), and the key back to the editor
 *       (Ctrl+Esc, Cmd+Esc on a Mac, Alt+Y on Windows) goes back to the file editor.
 * Each key is pressed as package.json binds it on the system the step runs on (keysOf, lib/bound-key.js), and each check
 * names the key it pressed. The channels, the engine for new conversations, the tabs and the side bar are put back as
 * they were.
 */
const fs = require('fs');
const path = require('path');
const C = require('./t2-cards');
const { helpers, pendingFrame, NEW_IN_SIDEBAR } = require('./window');
const { sideLeftAsFound } = require('./editor-room');
const { ASKROWS, ENDS } = require('../helper/stand-in-turns/cc-probe');
const { boundKey } = require('./bound-key');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const QCARD = '.question.cc-ask.docked:not(.settled)';
const SIDE = '#workbench\\.parts\\.auxiliarybar';
const VIEW = 'agentTower.chat.sidebarSecondary';
const [LAYOUT] = ASKROWS.cases.notes;
/* The keys the step presses, as package.json binds them on `platform` (a process.platform value): Focus view in a chat
   tab and in the side bar, and in the side bar your message before and after, and back to the editor. */
function keysOf(platform) {
  return Object.freeze({
    focusTab: boundKey('agentTower.chat.toggleFocusView', { platform }),
    focusSide: boundKey('agentTower.chat.toggleFocusView', { args: { where: 'sidebar' }, platform }),
    up: boundKey('agentTower.chat.previousPrompt', { args: { where: 'sidebar' }, platform }),
    down: boundKey('agentTower.chat.nextPrompt', { args: { where: 'sidebar' }, platform }),
    back: boundKey('agentTower.chat.blurInput', { when: "focusedView == 'agentTower.chat.sidebarSecondary'", platform }),
  });
}
const KEY = keysOf(process.platform);

/* In the page: the waiting card (its header and whether it is cut, the box of its options, its preview pane), the
   answered question rows (the options each lists, whether a Show all options button shows, whether a preview shows),
   the Focus view lines, how far the log is from its end, and the page's status. */
function readLook(card) {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden';
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; };
  const c = document.querySelector(card);
  let waiting = null;
  if (c) {
    const field = c.querySelector('.q-field:not([hidden])');
    const opts = field ? [...field.querySelectorAll('label.q-option')].filter(shown).map(box) : [];
    const pane = field && field.querySelector('.q-preview');
    const head = c.querySelector('.q-tab-one');
    waiting = {
      head: head && shown(head) ? tidy(head.textContent) : '', cut: c.dataset.oneHead === 'cut',
      options: opts.length ? { left: Math.min(...opts.map((o) => o.left)), top: Math.min(...opts.map((o) => o.top)), right: Math.max(...opts.map((o) => o.right)), bottom: Math.max(...opts.map((o) => o.bottom)) } : null,
      pane: pane && shown(pane) ? { ...box(pane), label: tidy((pane.querySelector('.q-preview-label') || {}).textContent), text: (pane.querySelector('.q-preview-text') || {}).textContent || '' } : null,
    };
  }
  const rows = [...document.querySelectorAll('#log .question.cc-ask:not(.docked)')].filter(shown).map((q) => ({
    state: tidy((q.querySelector('.q-state') || {}).textContent),
    fields: [...q.querySelectorAll('.q-field')].map((f) => ({
      options: [...f.querySelectorAll('label.q-option')].filter(shown).map((l) => tidy(l.textContent)),
      showAll: [...f.querySelectorAll('.q-show-all')].some(shown),
    })),
    preview: [...q.querySelectorAll('.q-preview')].some(shown),
  }));
  const log = document.getElementById('log');
  return {
    width: window.innerWidth, waiting, rows,
    focus: document.body.classList.contains('focus-view'),
    lines: [...document.querySelectorAll('#log .focus-line')].filter(shown).map((l) => ({ words: tidy((l.querySelector('.focus-words') || l).textContent), state: (/\bstate-(\S+)/.exec(l.className) || [])[1] || '' })),
    left: log ? Math.round(log.scrollHeight - log.clientHeight - log.scrollTop) : -1,
    room: log ? Math.round(log.scrollHeight - log.clientHeight) : -1,
    status: document.body.dataset.status || '',
  };
}
/* In the page: marks with data-al-hit the control of the waiting card that `spec` names (`tab`, a question's header;
   `label`, an option of the question shown; `submit`, its Submit button) and says whether it found it. */
function markLook([card, spec]) {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0;
  for (const x of document.querySelectorAll('[data-al-hit]')) x.removeAttribute('data-al-hit');
  const c = document.querySelector(card);
  if (!c) return false;
  let el = null;
  if (spec.tab) el = [...c.querySelectorAll('button.q-tab')].find((b) => shown(b) && tidy((b.querySelector('.q-tab-label') || b).textContent) === spec.tab);
  else if (spec.submit) el = [...c.querySelectorAll('button.q-submit')].find((b) => shown(b) && !b.disabled);
  else el = [...c.querySelectorAll('.q-field:not([hidden]) label.q-option')].find((r) => shown(r) && [...r.querySelectorAll('input')].some((i) => i.value === spec.label));
  if (!el) return false;
  el.setAttribute('data-al-hit', '');
  return true;
}

/* In the page: for the last Focus view line whose words are `words`, the first row shown after it, and once the line is
   open the first shown after its Collapse row, each its classes and words; with data-al-line on the line. Null when
   there is no such line. */
function afterLine(words) {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  for (const x of document.querySelectorAll('[data-al-line]')) x.removeAttribute('data-al-line');
  const lines = [...document.querySelectorAll('#log .focus-line')].filter(shown).filter((l) => tidy((l.querySelector('.focus-words') || l).textContent) === words);
  const line = lines[lines.length - 1];
  if (!line) return null;
  line.setAttribute('data-al-line', '');
  const next = (from) => { let x = from.nextElementSibling; while (x && !shown(x)) x = x.nextElementSibling; return x; };
  const say = (x) => (x ? { cls: String(x.className), words: tidy(x.textContent).slice(0, 80) } : null);
  let end = null;
  for (let x = line.nextElementSibling; x && !(x.classList.contains('msg') && x.classList.contains('user')); x = x.nextElementSibling) {
    if (x.classList.contains('focus-end')) { end = x; break; }
  }
  return { open: line.classList.contains('open'), next: say(next(line)), afterEnd: end && shown(end) ? say(next(end)) : null };
}
/* In the page: how many Interrupted rows are shown between your message whose words are `words` (the last such) and
   your next message. */
function stopRowsAfter(words) {
  const tidy = (t) => String(t || '').replace(/\s+/g, ' ').trim();
  const shown = (e) => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
  const users = [...document.querySelectorAll('#log .msg.user')].filter((m) => tidy(m.textContent).includes(words));
  const from = users[users.length - 1];
  if (!from) return -1;
  let n = 0;
  for (let x = from.nextElementSibling; x && !(x.classList.contains('msg') && x.classList.contains('user')); x = x.nextElementSibling) if (x.classList.contains('interrupted-row') && shown(x)) n += 1;
  return n;
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, folder, root } = t;
  const { setting } = helpers(call);
  const LOG = path.join(root, 'claude-ask-look.jsonl');
  const gates = path.join(root, 'claude-ask-look-gates');
  fs.mkdirSync(gates, { recursive: true });
  const gate = path.join(gates, ASKROWS.gate);
  const was = {
    channels: await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;'),
    engine: await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;'),
  };
  const engine = (v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update("engine", arg, vscode.ConfigurationTarget.Global); return true;', v);
  const chatTabs = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")'
    + '.map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));');
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const read = (f) => f.evaluate(readLook, QCARD);
  const hit = async (f, spec) => {
    const there = await f.evaluate(markLook, [QCARD, spec]).catch(() => false);
    if (there) await f.click('[data-al-hit]', { timeout: 5000 }).catch(() => {});
    await sleep(450);
    return there;
  };
  /* The frame of the page of conversation `id` that VS Code shows over the side bar (as lib/claude-ask-escape.js finds it). */
  const inSide = (id, ms) => until(async () => {
    const area = await page.locator(SIDE).first().boundingBox().catch(() => null);
    if (!area) return null;
    for (const fr of page.frames()) {
      try {
        if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.conversation || '')) !== id) continue;
        if (await pendingFrame(fr)) continue;
        let top = fr;
        while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
        const el = top.parentFrame() ? await top.frameElement() : null;
        const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
        if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
      } catch (_) { /* detached */ }
    }
    return null;
  }, ms);
  /* A turn of the ask turn's case `which` sent on page `f`; resolves to the page with its card waiting, or null. */
  const ask = async (f, which) => {
    try { fs.unlinkSync(gate); } catch (_) { /* shut */ }
    await f.fill('#input', '');
    await C.send(f, `[turn:cc-probe] ask ${which}`);
    return until(async () => { const v = await read(f); return v.waiting ? v : null; }, 30000, 200);
  };
  /* The rest of the turn: its command after the answer let through, until the page is idle. */
  const finish = async (f) => {
    fs.writeFileSync(gate, 'go');
    return until(async () => { const v = await read(f); return v.status === 'idle' && !v.waiting ? v : null; }, 30000, 300) || read(f);
  };
  /* Focus view's key `key` (a chat tab's by default) with the focus in page `f`'s message box; resolves to the page once
     Focus view is `on`, or as it is. */
  const focusKey = async (f, on, key = KEY.focusTab) => {
    await C.tap(f, '#input');
    await sleep(300);
    await page.keyboard.press(key.press);
    return until(async () => { const v = await read(f); return v.focus === on ? v : null; }, 5000, 200) || read(f);
  };
  /* The preview pane `w` against the options' box: beside them (to their right, from above their bottom) or under them. */
  const beside = (w) => !!w && !!w.pane && !!w.options && w.pane.left >= w.options.right - 1 && w.pane.top < w.options.bottom;
  const under = (w) => !!w && !!w.pane && !!w.options && w.pane.top >= w.options.bottom - 1 && w.pane.left < w.options.right;

  let id = '';
  try {
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in ask look', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: LOG, CLAUDE_STAND_IN_PROFILE: 'cc-probe', T7_BG_GATES: gates } }]);
    const trusted = await call('const e = vscode.extensions.getExtension("xnervwang.agent-tower");'
      + 'return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;', folder);
    check(trusted === true, 'claude-ask-look: the folder is trusted for Claude Code', trusted);
    const known = ((await chatTabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await until(async () => { const x = ((await chatTabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    const f = id ? await frameWith(page, '#input', 30000, id) : null;
    if (!check(!!f, 'claude-ask-look: a new Claude Code conversation opens in a tab', { id })) return;

    // AL1. A question whose options have previews, in a tab.
    let v = await ask(f, 'notes');
    if (check(!!v, 'AL1: the turn asks the question whose options have previews', await read(f))) {
      check(v.waiting.head === LAYOUT.header && !v.waiting.cut, `AL1: its header "${LAYOUT.header}" stays over the card, as Claude Code's panel shows it over a question with previews`, v.waiting);
      check(beside(v.waiting) && v.waiting.pane.label === LAYOUT.options[0].label && v.waiting.pane.text === LAYOUT.options[0].preview,
        'AL1: in a tab the first option\'s preview, under its name, is beside the options', { width: v.width, ...v.waiting });
      await hit(f, { label: LAYOUT.options[1].label });
      v = await until(async () => { const x = await read(f); return x.waiting && x.waiting.pane && x.waiting.pane.label === LAYOUT.options[1].label ? x : null; }, 3000, 150) || await read(f);
      check(!!v.waiting && !!v.waiting.pane && v.waiting.pane.text === LAYOUT.options[1].preview && beside(v.waiting), 'AL1: another option picked, the pane shows its preview', v.waiting);
      await shot('claude-ask-look-01-preview-tab', { features: ['claude-ask-look'], part: C.EDITOR,
        expect: `A Claude Code chat tab with the question card over the message box: its header "${LAYOUT.header}" at its top, the question "${LAYOUT.question}", the options ${LAYOUT.options.map((o) => `"${o.label}"`).join(' and ')} with "${LAYOUT.options[1].label}" picked, and to their right a box headed "${LAYOUT.options[1].label}" holding "${LAYOUT.options[1].preview}".` });
      await hit(f, { submit: true });
      v = await finish(f);
      const row = v.rows[v.rows.length - 1];
      check(!!row && row.state === 'Answered' && !row.preview && row.fields.length === 1 && row.fields[0].options.length === 2 && !row.fields[0].showAll,
        'AL1: answered, its row lists both its options, with no preview and no Show all options, as Claude Code\'s panel draws a question of two options', row);
    }

    // AL2. Two questions in one call, Focus view on; a declined question; Focus view off at the end of the log.
    v = await ask(f, 'two');
    if (check(!!v, 'AL2: the turn asks two questions in one call', await read(f))) {
      for (const [q, label] of [[ASKROWS.cases.two[0], 'Both'], [ASKROWS.cases.two[1], 'docs/releases/']]) {
        await hit(f, { tab: q.header });
        await hit(f, { label });
      }
      await hit(f, { submit: true });
      await finish(f);
      v = await focusKey(f, true);
      const line = v.lines[v.lines.length - 1];
      check(v.focus && !!line && /asked 2 questions/.test(line.words) && line.state === 'done',
        'AL2: Focus view on, the turn\'s line says it asked 2 questions, with the dot of a turn that ended well, as Claude Code\'s panel says', { focus: v.focus, lines: v.lines });
    }
    v = await ask(f, 'esc');
    if (check(!!v, 'AL2: with Focus view on, a turn asks a question', await read(f))) {
      await C.tap(f, '#input');
      await page.keyboard.press('Escape');
      v = await until(async () => { const x = await read(f); return x.status === 'idle' && !x.waiting && x.lines.length ? x : null; }, 30000, 300) || await read(f);
      const line = v.lines[v.lines.length - 1];
      check(!!line && /1 declined/.test(line.words) && line.state === 'declined',
        'AL2: its question declined, the turn\'s line has the grey ring of a declined call, not the warning dot', v.lines);
      await shot('claude-ask-look-02-focus-lines', { features: ['claude-ask-look'], part: C.EDITOR,
        expect: 'Focus view on: under the earlier turns, a line "Ran 2 commands, asked 2 questions" with a green dot, then the last turn\'s line ending in "1 declined" with a hollow grey ring. Not: an orange or pale yellow dot on the declined turn\'s line.' });
      await f.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; });
      await sleep(600);
      const atEnd = await read(f);
      const off = await focusKey(f, false);
      await sleep(900);
      const after = await read(f);
      check(atEnd.left <= 3 && !off.focus && after.room > 50 && after.left <= 3,
        `AL2: Focus view turned off with ${KEY.focusTab.name} at the end of the log, the log, longer than the page, stays at its end, as Claude Code's panel keeps it`, { before: atEnd.left, after: after.left, room: after.room });
    }

    /* AL2b. With Focus view on, a turn whose command is declined and whose next one is stopped while it runs, then one
       whose plan is sent back to planning: their lines say and mark them as Claude Code's panel does. */
    await focusKey(f, true);
    await f.fill('#input', '');
    await C.send(f, '[turn:cc-probe] ends deny-stop');
    if (await until(() => f.evaluate((w) => document.body.innerText.includes(w), ENDS.deny.command).catch(() => false), 20000, 300)) {
      await sleep(1200);
      await C.tap(f, '#input');
      await page.keyboard.press('Escape');
      await until(() => f.evaluate(() => /Running a command/.test(document.body.innerText)).catch(() => false), 20000, 300);
      await sleep(1200);
      await C.tap(f, '#input');
      await page.keyboard.press('Escape');
    }
    v = await until(async () => { const x = await read(f); const l = x.lines[x.lines.length - 1]; return x.status === 'idle' && l && /stopped/.test(l.words) ? x : null; }, 30000, 300) || await read(f);
    let line = v.lines[v.lines.length - 1];
    check(!!line && line.words === 'Tried to run a command · 1 declined · 1 stopped' && line.state === 'declined',
      'AL2b: a command declined and one stopped: the line counts only the declined one among the commands tried, with the ring, as Claude Code\'s panel draws it', v.lines.slice(-2));
    /* The turn ends with the stopped command, which its line folds away: the Interrupted row follows the line, and once
       the line is opened the Collapse row, as on Claude Code's panel. */
    const STOPPED_LINE = 'Tried to run a command · 1 declined · 1 stopped';
    let after = await until(async () => { const a = await f.evaluate(afterLine, STOPPED_LINE).catch(() => null); return a && a.next && /\binterrupted-row\b/.test(a.next.cls) ? a : null; }, 5000, 200)
      || await f.evaluate(afterLine, STOPPED_LINE).catch(() => null);
    check(!!after && !after.open && !!after.next && /\binterrupted-row\b/.test(after.next.cls) && after.next.words === 'Interrupted',
      'AL2b: the turn ends with the command stopped while it ran, folded on its line: the row after the line is Interrupted, as Claude Code\'s panel ends a stopped turn in Focus view', after);
    await f.click('[data-al-line]', { timeout: 5000 }).catch(() => {});
    after = await until(async () => { const a = await f.evaluate(afterLine, STOPPED_LINE).catch(() => null); return a && a.open && a.afterEnd ? a : null; }, 5000, 200)
      || await f.evaluate(afterLine, STOPPED_LINE).catch(() => null);
    check(!!after && after.open && !!after.afterEnd && /\binterrupted-row\b/.test(after.afterEnd.cls) && after.afterEnd.words === 'Interrupted',
      'AL2b: its line opened, the stopped command shown, the Interrupted row stays, after the Collapse row', after);
    /* The turn is the log's last: at the log's end its rows, the Collapse row and the Interrupted row are in view. */
    await f.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; });
    await sleep(600);
    await shot('claude-ask-look-05-stopped-open', { features: ['claude-ask-look'], part: C.EDITOR,
      expect: 'Focus view on, the last turn\'s line "Tried to run a command · 1 declined · 1 stopped" opened: under it the two Bash rows of the turn, the first ending in "Declined", the second in "Stopped", then a row "Collapse", then a row "Interrupted" with a small hollow grey ring. Not: "Interrupted" between the Bash rows and "Collapse", or no "Interrupted" row.' });
    await f.click('[data-al-line]', { timeout: 5000 }).catch(() => {});
    after = await until(async () => { const a = await f.evaluate(afterLine, STOPPED_LINE).catch(() => null); return a && !a.open ? a : null; }, 5000, 200)
      || await f.evaluate(afterLine, STOPPED_LINE).catch(() => null);
    check(!!after && !after.open && !!after.next && /\binterrupted-row\b/.test(after.next.cls), 'AL2b: folded again, the Interrupted row is again the row after the line', after);
    /* A command whose request is still waiting when the stop button is pressed: its line, then the Interrupted row. */
    await f.fill('#input', '');
    await C.send(f, '[turn:cc-probe] ends wait-stop');
    if (await until(() => f.evaluate(() => !!document.querySelector('#log .permission:not(.settled)')).catch(() => false), 20000, 300)) {
      await sleep(1200);
      await C.tap(f, '#stop');
    }
    v = await until(async () => { const x = await read(f); const l = x.lines[x.lines.length - 1]; return x.status === 'idle' && l && l.words === '1 tool call · 1 stopped' ? x : null; }, 30000, 300) || await read(f);
    after = await until(async () => { const a = await f.evaluate(afterLine, '1 tool call · 1 stopped').catch(() => null); return a && a.next && /\binterrupted-row\b/.test(a.next.cls) ? a : null; }, 5000, 200)
      || await f.evaluate(afterLine, '1 tool call · 1 stopped').catch(() => null);
    check(!!after && !!after.next && /\binterrupted-row\b/.test(after.next.cls) && after.next.words === 'Interrupted',
      'AL2b: a command\'s request stopped with the stop button while it waited: the line "1 tool call · 1 stopped", then the Interrupted row, as on Claude Code\'s panel', { after, lines: v.lines.slice(-2) });
    await f.fill('#input', '');
    await C.send(f, '[turn:cc-probe] ends deny-plan');
    const planNo = await until(() => f.evaluate(() => [...document.querySelectorAll('.permission:not(.settled) button, .permission:not(.settled) [role="option"]')]
      .find((b) => b.getClientRects().length && /No, keep planning/.test(b.textContent)) ? true : null).catch(() => null), 20000, 300);
    if (planNo) {
      await sleep(800);
      await f.evaluate(() => { for (const x of document.querySelectorAll('[data-al-hit]')) x.removeAttribute('data-al-hit'); const b = [...document.querySelectorAll('.permission:not(.settled) button, .permission:not(.settled) [role="option"]')].find((x) => x.getClientRects().length && /No, keep planning/.test(x.textContent)); if (b) b.setAttribute('data-al-hit', ''); });
      await f.click('[data-al-hit]', { timeout: 5000 }).catch(() => {});
    }
    v = await until(async () => { const x = await read(f); return x.status === 'idle' && x.lines.some((l) => l.words === '1 tool call · 1 failed') ? x : null; }, 30000, 300) || await read(f);
    line = [...v.lines].reverse().find((l) => l.words === '1 tool call · 1 failed');
    const soft = await f.evaluate(() => { const ls = [...document.querySelectorAll('#log .focus-line')].filter((l) => /1 tool call/.test(l.textContent)); const st = ls.length ? ls[ls.length - 1].querySelector('.focus-state.failed') : null;
      return st ? { soft: st.classList.contains('soft'), colour: getComputedStyle(st).color, ink: getComputedStyle(st.parentElement).color } : null; }).catch(() => null);
    check(!!planNo && !!line && line.state === 'warning' && !!soft && soft.soft && soft.colour === soft.ink,
      'AL2b: a plan sent back to planning: "1 tool call · 1 failed" with the warning dot and its count in the row\'s own ink, not red, as Claude Code\'s panel draws it', { planNo, line, soft });
    await shot('claude-ask-look-04-ended-lines', { features: ['claude-ask-look'], part: C.EDITOR,
      expect: 'Focus view on: a line "Tried to run a command · 1 declined · 1 stopped" with a hollow grey ring, and later a line "1 tool call · 1 failed" with a pale yellow dot and "1 failed" in the ordinary grey of the line, not red.' });
    await focusKey(f, false);
    /* Focus view off, the two stopped turns end with their calls' rows, Stopped and Interrupted, and no row after them. */
    const ends = await until(async () => {
      const n = [await f.evaluate(stopRowsAfter, '[turn:cc-probe] ends deny-stop').catch(() => -1), await f.evaluate(stopRowsAfter, '[turn:cc-probe] ends wait-stop').catch(() => -1)];
      return n[0] === 0 && n[1] === 0 ? n : null;
    }, 5000, 200) || [await f.evaluate(stopRowsAfter, '[turn:cc-probe] ends deny-stop').catch(() => -1), await f.evaluate(stopRowsAfter, '[turn:cc-probe] ends wait-stop').catch(() => -1)];
    check(ends[0] === 0 && ends[1] === 0, 'AL2b: Focus view off, the turns whose last call was stopped have no Interrupted row, their calls\' rows ending in Stopped and Interrupted, as on Claude Code\'s panel', { ends });
    await closeTab(id);
    id = '';

    // AL3. The secondary side bar.
    await engine('claude');
    await call(`await vscode.commands.executeCommand("${VIEW}.focus"); return true;`).catch(() => {});
    const sideBefore = ((await ext('return api.test.sidebar();')) || {}).current || '';
    await call(NEW_IN_SIDEBAR);
    const side = await until(async () => { const s = (await ext('return api.test.sidebar();')) || {}; return s.current && s.current !== sideBefore ? s.current : null; }, 30000);
    const s = side ? await inSide(side, 30000) : null;
    if (check(!!s && (await s.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'AL3: New Conversation in Side Bar shows a new Claude Code conversation in the secondary side bar', await ext('return api.test.sidebar();'))) {
      v = await ask(s, 'notes');
      if (check(!!v, 'AL3: in the side bar the turn asks the question whose options have previews', await read(s))) {
        check(v.waiting.head === LAYOUT.header && !v.waiting.cut && under(v.waiting) && v.waiting.pane.label === LAYOUT.options[0].label,
          'AL3: in the narrower side bar the header stays over the card and the preview is under the options', { width: v.width, ...v.waiting });
        await shot('claude-ask-look-03-preview-side', { features: ['claude-ask-look'], part: SIDE,
          expect: `In the secondary side bar, the question card: its header "${LAYOUT.header}", the question, the options "${LAYOUT.options[0].label}" and "${LAYOUT.options[1].label}", and under them a box headed "${LAYOUT.options[0].label}" holding the table "${LAYOUT.options[0].preview.split('\n')[0]}" and its rows.` });
        await hit(s, { label: LAYOUT.options[0].label });
        await hit(s, { submit: true });
        await finish(s);
      }
      const on = await focusKey(s, true, KEY.focusSide);
      check(on.focus === true, `AL3: ${KEY.focusSide.name} with the focus in the side bar's message box turns its Focus view on`, { focus: on.focus });
      const off = await focusKey(s, false, KEY.focusSide);
      check(off.focus === false, 'AL3: and again turns it off', { focus: off.focus });

      /* The side bar's other keys, the focus in its message box: your message before and after, and back to the file
         editor. */
      await s.fill('#input', '');
      await C.send(s, 'Say hello.');
      await until(async () => { const x = await read(s); return x.status === 'idle' && !x.waiting ? x : null; }, 30000, 300);
      const logAt = () => s.evaluate(() => { const l = document.getElementById('log'); return l ? { top: Math.round(l.scrollTop), room: Math.round(l.scrollHeight - l.clientHeight) } : null; });
      await s.evaluate(() => { const l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; });
      await sleep(600);
      const end = await logAt();
      await C.tap(s, '#input');
      await sleep(300);
      await page.keyboard.press(KEY.up.press);
      const up = await until(async () => { const x = await logAt(); return x && x.top < end.top - 20 ? x : null; }, 3000, 150) || await logAt();
      check(!!end && end.room > 50 && !!up && up.top < end.top - 20, `AL3: ${KEY.up.name} with the focus in the side bar's message box goes up to your message before`, { key: KEY.up.key, end, up });
      await C.tap(s, '#input');
      await sleep(300);
      await page.keyboard.press(KEY.down.press);
      const down = await until(async () => { const x = await logAt(); return x && up && x.top > up.top + 20 ? x : null; }, 3000, 150) || await logAt();
      check(!!down && !!up && down.top > up.top + 20, `AL3: and ${KEY.down.name} goes down to the one after`, { key: KEY.down.key, up, down });
      const notes = path.join(folder, 'ask-look-notes.txt');
      fs.writeFileSync(notes, 'Notes for the release.\n');
      await call('const d = await vscode.workspace.openTextDocument(arg); await vscode.window.showTextDocument(d, { viewColumn: vscode.ViewColumn.One, preserveFocus: true }); return true;', notes);
      await C.tap(s, '#input');
      await sleep(400);
      const held = await s.evaluate(() => document.hasFocus()).catch(() => null);
      await page.keyboard.press(KEY.back.press);
      const onFile = () => call('const e = vscode.window.activeTextEditor; return !!e && e.document.uri.fsPath === vscode.Uri.file(arg).fsPath;', notes).catch(() => false);
      const back = await until(async () => ((await onFile()) && (await s.evaluate(() => document.hasFocus()).catch(() => null)) === false ? true : null), 4000, 200);
      check(held === true && back === true, `AL3: ${KEY.back.name} with the focus in the side bar's message box goes back to the file editor`, { key: KEY.back.key, held, file: await onFile(), pageHasFocus: await s.evaluate(() => document.hasFocus()).catch(() => null) });
      await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
      try { fs.unlinkSync(notes); } catch (_) { /* gone */ }
    }
    await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
  } finally {
    try { fs.writeFileSync(gate, 'go'); } catch (_) { /* gone */ }
    if (id) await closeTab(id);
    await engine(was.engine === undefined ? null : was.engine).catch(() => {});
    await setting('agentTower.chat.claude.channels', was.channels === undefined ? null : was.channels).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run), keysOf };
