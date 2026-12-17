// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two Codex conversations as Codex's own page shows them, for test/vscode/chat/run.js, against the stand-in app-server
 * (test/fake-codex-app-server.js with test/fake-codex/hidden-model.js) as the first Codex channel:
 *   a hidden model   a conversation Codex runs on gpt-5.6-sol, which model/list marks hidden: its model pill names the
 *                    model, "5.6 Sol High", not "Custom", its popup's list has no row for it and its efforts' row has
 *                    the model's own efforts, Ultra among them; the popup floats over the conversation, the bottom
 *                    bar as high as before, its foot clear of the box and no further from it than one of its rows is
 *                    tall, the whole of it on the page (lib/menu-float.js readFloat)
 *   open elsewhere   a conversation another Codex process holds: its history under a banner with Codex's title "This is
 *                    open in another app" on a line of its own over "Close it there to continue here.", and Retry
 * The channel setting goes back as it was, and the two tabs close.
 */
const path = require('path');
const { readFloat } = require('./menu-float');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EXTRA = path.join(ROOT, 'test', 'fake-codex', 'hidden-model.js');
const HIDDEN_THREAD = '01a2cafe-0000-7000-8000-000000000001';
const HELD_THREAD = '01a2cafe-0000-7000-8000-000000000002';
const CHANNEL = 'Codex stand-in';
const HELD_WORDS = 'This is open in another app\nClose it there to continue here.';
const EDITOR = '#workbench\\.parts\\.editor';

/* The model pill and, while it is open, the model popup's list and efforts. */
function readModel() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const m = document.getElementById('model');
  const menu = document.getElementById('modelMenu');
  const open = !!menu && !menu.hidden;
  return { agent: document.body.dataset.agent || '', name: text(m && m.querySelector('.model-name')), effort: text(m && m.querySelector('.model-effort')), pill: text(m),
    open, rows: open ? [...menu.querySelectorAll('.model-list .model-row .menu-name')].map(text) : [],
    checked: open ? [...menu.querySelectorAll('.model-list .model-row.current .menu-name')].map(text) : [],
    efforts: open ? [...menu.querySelectorAll('.model-effort-box .effort-step')].map((b) => b.dataset.effort) : [] };
}

/* In the page: the model popup's first row's height and the page's width. */
const readPopupRoom = () => {
  const row = document.querySelector('#modelMenu .model-list .model-row');
  return { row: row ? row.getBoundingClientRect().height : 0, page: innerWidth };
};

/* Checks the model popup read open (`open`, lib/menu-float.js readFloat) against the page read before it opened
   (`shut`): it opens out of the bottom bar's flow, the bar and the log's room under its last row as they were, so the
   conversation beside it does not jump; its foot over the message box and the parts joined to its top, not on them,
   and no further from them than one of its rows is tall, so it does not hang loose of the box; all of it on the page. */
function checkPopup(check, shut, open, room) {
  const near = (a, b) => Math.abs(a - b) <= 0.5;
  const seen = { shut, open, room };
  const read = !!shut && !!open && open.open && !!open.menu && !!open.box && !!shut.bar && !!open.bar && !!room && room.row > 0;
  if (!check(read && open.position === 'absolute', 'the model popup opens out of the bottom bar\'s flow', seen)) return;
  check(near(open.bar.height, shut.bar.height) && near(open.bar.top, shut.bar.top) && open.room === shut.room,
    `with the model popup open the bottom bar is as high as before (${Math.round(shut.bar.height)}px) and the log keeps its room under its last row, so the conversation beside it does not jump`, seen);
  const gap = open.box.top - open.menu.bottom;
  check(gap >= -0.5 && gap <= room.row, "the model popup's foot is over the message box, not on it, and no further from it than one of its rows is tall", { gap, row: room.row, ...seen });
  check(open.menu.left >= -0.5 && open.menu.right <= room.page + 0.5, 'the whole of the model popup is on the page, none of it cut off at a side', seen);
}

/* The banner over the history of a conversation another program has, as the page draws it. */
function readHeld() {
  const b = document.getElementById('heldBar');
  const t = b && b.querySelector('.held-text');
  const shown = !!b && !b.hidden && b.getClientRects().length > 0;
  const lineHeight = t ? parseFloat(getComputedStyle(t).lineHeight) || parseFloat(getComputedStyle(t).fontSize) * 1.4 : 0;
  return { agent: document.body.dataset.agent || '', shown, text: t ? t.textContent : '', whiteSpace: t ? getComputedStyle(t).whiteSpace : '',
    lines: t && lineHeight ? Math.round(t.getBoundingClientRect().height / lineHeight) : 0, error: !!b && b.classList.contains('held-error'),
    buttons: b ? [...b.querySelectorAll('button')].filter((x) => !x.hidden).map((x) => x.textContent.trim() || x.getAttribute('aria-label')) : [],
    inert: !!document.getElementById('composer') && document.getElementById('composer').inert === true, log: (document.getElementById('log') || {}).textContent || '',
    inDock: !!b && !!b.closest('#dock'), box: !!document.getElementById('composer') && getComputedStyle(document.getElementById('composer')).display !== 'none' };
}

/* t: { page, call, check, shot, until, sleep, frameWith } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith } = t;
  const { setting } = require('./window').helpers(call);
  const was = await call('const i = vscode.workspace.getConfiguration("agentTower.chat.codex").inspect("channels"); return i && i.globalValue !== undefined ? i.globalValue : null;');
  const open = (id) => call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_EXTRA: EXTRA, FAKE_CODEX_THREAD_MODEL: 'gpt-5.6-sol', FAKE_CODEX_HIDDEN_THREAD: HIDDEN_THREAD, FAKE_CODEX_HELD: HELD_THREAD } }]);

    // H1. A conversation Codex runs on a model it marks hidden.
    await open(HIDDEN_THREAD);
    const chat = await frameWith(page, '#input', 30000, HIDDEN_THREAD);
    if (!check(!!chat, 'a Codex conversation on a hidden model opens in a chat tab')) return;
    const pill = await until(async () => { const m = await chat.evaluate(readModel); return m.agent === 'Codex' && m.name && m.name !== 'Loading models…' && m.effort ? m : null; }, 30000);
    check(!!pill && pill.name === '5.6 Sol' && pill.effort === 'High' && !/Custom/.test(pill.pill),
      "the model pill names the hidden model as Codex's composer does, with the effort Codex runs it at, not Custom", pill || await chat.evaluate(readModel));
    const shut = await chat.evaluate(readFloat, 'modelMenu');
    await chat.click('#model', { timeout: 5000 }).catch(() => {});
    const menu = await until(async () => { const m = await chat.evaluate(readModel); return m.open && m.rows.length ? m : null; }, 10000);
    if (menu) checkPopup(check, shut, await chat.evaluate(readFloat, 'modelMenu'), await chat.evaluate(readPopupRoom));
    check(!!menu && !menu.rows.includes('5.6 Sol') && menu.rows.includes('6.2 Sol') && menu.rows.includes('6.1 Terra') && !menu.checked.length,
      "the popup's list has the models Codex lists, no row for the hidden one and none checked, as Codex's list", menu);
    check(!!menu && menu.efforts.join(',') === 'low,medium,high,xhigh,ultra', "its efforts' row has the hidden model's own efforts, Ultra among them", menu && menu.efforts);
    await page.mouse.move(2, 450);
    await shot('cxh1-hidden-model', { features: ['codex hidden model'], part: EDITOR,
      expect: 'A Codex conversation tab with "Earlier question" and "Earlier answer" in its log, and under them a "Working folder changed" line saying the stand-in\'s folder /w is no longer there. The model popup is open over the message box: under "Model" the rows "6.2 Sol" and "6.1 Terra" (and Default when there is one), the first highlighted as the popup\'s focus, none with a check mark, and no row "5.6 Sol"; under them "Effort (High)" with a row of five stops, the third lit. The model pill under the popup reads "5.6 Sol High". The word "Custom" is nowhere on the page.' });
    await page.keyboard.press('Escape');
    await sleep(300);

    // H2. A conversation another Codex process holds.
    await open(HELD_THREAD);
    const held = await frameWith(page, '#input', 30000, HELD_THREAD);
    if (!check(!!held, 'a Codex conversation another process holds opens a tab with its history')) return;
    /* Codex refuses the resume only once it has waited for the lock, about 20 seconds, the banner saying meanwhile that
       the tab opens the conversation. */
    const bar = await until(async () => { const b = await held.evaluate(readHeld); return b.shown && b.text === HELD_WORDS ? b : null; }, 60000);
    check(!!bar && bar.agent === 'Codex' && !bar.error && bar.buttons.join(', ') === 'Retry',
      "the banner has Codex's title and line and Retry, and no other words", bar || await held.evaluate(readHeld));
    check(!!bar && bar.whiteSpace === 'pre-line' && bar.lines >= 2, 'the title is a line of its own over the line under it', bar && { whiteSpace: bar.whiteSpace, lines: bar.lines });
    check(!!bar && bar.inert && /Earlier answer/.test(bar.log), 'the history shows under it and the message box is out of use', bar && { inert: bar.inert, log: bar.log.slice(0, 200) });
    check(!!bar && bar.inDock && !bar.box, "the notice is in the message box's place, the box out of sight, as Codex's page puts it in place of its composer", bar && { inDock: bar.inDock, box: bar.box });
    await page.mouse.move(2, 450);
    await shot('cxh2-open-elsewhere', { features: ['codex open elsewhere'], part: EDITOR,
      expect: 'A Codex conversation tab: the log shows "Earlier question" and "Earlier answer", and at the bottom, where the message box would be, a box with round corners and a thin grey edge holding a lock and, in two lines, "This is open in another app" standing out over "Close it there to continue here.", with a plain Retry at its right after a short vertical line. There is no message box and no banner over the log. Nothing says "Open in another Codex process" or "Opening this conversation here".' });
    /* What the banner says over the next half minute, longer than Codex waits for a lock, for the log: nothing tells
       the tab the conversation was let go, so nothing should open it again meanwhile. */
    const said = [];
    const watchEnd = Date.now() + 30000;
    while (Date.now() < watchEnd) { const b = await held.evaluate(readHeld).catch(() => null); const s = b && b.shown ? b.text : ''; if (said[said.length - 1] !== s) said.push(s); await sleep(500); }
    console.log(`  note  the held banner over the next 30 s: ${JSON.stringify(said)}`);
  } finally {
    await call('const ids = arg; const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && ids.some((id) => x.input.uri.path.includes(id))); if (tabs.length) await vscode.window.tabGroups.close(tabs); return tabs.length;',
      [HIDDEN_THREAD, HELD_THREAD]).catch(() => {});
    await setting('agentTower.chat.codex.channels', was).catch(() => {});
  }
}

module.exports = { run, readModel, readHeld, HIDDEN_THREAD, HELD_THREAD, HELD_WORDS };
