// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three of the message box's ways on a Claude Code page, as Claude Code's own panel has them, in the window for
 * test/vscode/chat/run.js on the stand-in claude program (helper/stand-in-profiles/claude-h3-composer.js):
 *
 *   H1  the command menu and the Slash commands dialog list the program's built-in /h3-kept and leave out its
 *       /__h3-internal
 *   H2  Up in the empty box brings back the message of three lines sent before with the caret at its end and the box
 *       scrolled to its bottom; one Down empties the box again
 *   H3  with agentTower.chat.enableNewConversationShortcut on, Ctrl+N (Cmd+N on macOS) in the secondary side bar's Claude
 *       Code page starts a new conversation there and opens no Untitled editor; in a chat tab it opens a new chat tab
 *       and leaves the side bar's conversation as it was
 *
 * The channels, the engine for new conversations and the shortcut's setting are put back as they were.
 * The secondary side bar is left shown or closed as the step found it (lib/editor-room.js).
 */
const path = require('path');
const { kit, readMenu } = require('./t1-menu');
const { sideLeftAsFound } = require('./editor-room');

const SIDE = '#workbench\\.parts\\.auxiliarybar';
const EDITOR = '#workbench\\.parts\\.editor';
const VIEW = 'agentTower.chat.sidebarSecondary';
const SENT = 'Reply with the single word H3UP\nline two of three\nline three of three';

/* In the page: the box's words, caret and scroll. */
function readBox() {
  const i = document.getElementById('input');
  return { value: i.value, length: i.value.length, start: i.selectionStart, end: i.selectionEnd, scrollTop: i.scrollTop,
    scrollHeight: i.scrollHeight, clientHeight: i.clientHeight, focused: document.activeElement === i };
}

/* t: { page, call, ext, check, shot, until, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, folder, root } = t;
  const k = kit(t);
  const was = await k.channels();
  const engineWas = await call('return vscode.workspace.getConfiguration("agentTower.chat").inspect("engine").globalValue;');
  const SHORTCUT = 'agentTower.chat.enableNewConversationShortcut';
  const keyWas = await call('return vscode.workspace.getConfiguration().inspect(arg).globalValue;', SHORTCUT);
  const setChat = (name, v) => call('await vscode.workspace.getConfiguration("agentTower.chat").update(arg[0], arg[1] === null ? undefined : arg[1], vscode.ConfigurationTarget.Global); return true;', [name, v === undefined ? null : v]);
  const editors = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).map((x) => x.label);');
  const sidebar = async () => ((await ext('return api.test.sidebar();')) || {}).current || '';
  const log = path.join(root, 'claude-h3-composer.jsonl');
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  const made = [];
  try {
    await k.standIn('Stand-in h3 composer', 'claude-h3-composer', log);
    const trust = await k.trust(folder);
    check(!!trust && trust.trusted, 'the workspace folder is trusted for Claude Code, as Claude Code records it', trust);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await setChat('engine', 'claude');
    const c = await k.open();
    if (c.id) made.push(c.id);
    const f = c.f;
    if (!check(!!f && (await f.evaluate(() => document.body.dataset.agent)) === 'Claude Code', 'New Claude Code Conversation opens a Claude Code page in a tab', c.id)) return;

    // H1. The command menu and the Slash commands dialog.
    const names = (x) => x.sections.flatMap((s) => s.rows.map((r) => r.name.replace(/^\//, '')));
    const menu = await k.menuFor(f, '/h3', (x) => x.open && names(x).includes('h3-kept'), 30000);
    check(!!menu, '(H1) the command menu lists the program\'s built-in /h3-kept for "/h3"', menu || await f.evaluate(readMenu));
    check(!!menu && !names(menu).some((n) => n.startsWith('__')), '(H1) and leaves out its /__h3-internal, which "/h3" matches too, as the Claude Code panel does', menu && names(menu));
    await shot('claude-h3-composer-01-menu', { features: ['claude-h3-composer'], part: EDITOR,
      expect: 'A Claude Code page in a tab with "/h3" in the message box and the command menu open over it, listing /h3-kept with its words "A built-in command the menu lists". No row starts with "/__": there is no /__h3-internal.' });
    await f.fill('#input', '');
    await f.press('#input', 'Escape').catch(() => {});
    await f.fill('#input', '/help');
    await f.press('#input', 'Enter');
    const dialog = await until(() => f.evaluate(() => { const b = [...document.querySelectorAll('.cl-slash-box')].find((x) => x.getClientRects().length); return b ? b.innerText : null; }), 15000, 200);
    check(!!dialog && /h3-kept/.test(dialog) && !/__h3-internal/.test(dialog), '(H1) the Slash commands dialog lists /h3-kept and not /__h3-internal', dialog);
    await f.press('.cl-slash-box .cl-search', 'Escape').catch(() => {});
    await until(() => f.evaluate(() => ![...document.querySelectorAll('.cl-slash-box')].some((x) => x.getClientRects().length) || null), 10000, 200);

    // H2. Up in the empty box.
    const went = await k.send(f, log, SENT);
    check(went, '(H2) a message of three lines goes', await f.evaluate(readMenu));
    const replied = await until(async () => ((await f.evaluate(readMenu)).log.match(/H3UP/g) || []).length >= 2 || null, 30000, 200);
    check(!!replied, '(H2) the stand-in answers it', (await f.evaluate(readMenu)).log.slice(-300));
    await until(async () => (await f.evaluate(readBox)).value === '' || null, 10000, 100);
    await f.focus('#input');
    await f.press('#input', 'ArrowUp');
    const up = await until(async () => { const b = await f.evaluate(readBox); return b.value === SENT ? b : null; }, 10000, 100);
    check(!!up && up.start === up.length && up.end === up.length, '(H2) Up in the empty box brings the message back with the caret at its end, as the Claude Code panel\'s new look puts it', up || await f.evaluate(readBox));
    check(!!up && up.scrollTop + up.clientHeight >= up.scrollHeight - 1, '(H2) and the box scrolled to its bottom', up);
    await shot('claude-h3-composer-02-recalled', { features: ['claude-h3-composer'], part: EDITOR,
      expect: 'The Claude Code page with the three lines "Reply with the single word H3UP", "line two of three", "line three of three" back in the message box and the caret blinking after "line three of three", at the end of the last line; not before "Reply" at the start.' });
    await f.press('#input', 'ArrowDown');
    const down = await until(async () => { const b = await f.evaluate(readBox); return b.value === '' ? b : null; }, 10000, 100);
    check(!!down, '(H2) one Down empties the box again', await f.evaluate(readBox));

    // H3. Ctrl+N in the side bar, and in a tab.
    await k.setting('agentTower.chat.enableNewConversationShortcut', true);
    await call(`await vscode.commands.executeCommand("${VIEW}.focus"); return true;`).catch(() => {});
    const empty = await sidebar();
    await call('return vscode.commands.executeCommand("agentTower.chat.newConversationInSidebar");');
    const first = await until(async () => { const s = await sidebar(); return s && s !== empty ? s : null; }, 30000);
    const g = first ? await until(() => k.pageOf(first), 30000) : null;
    if (!check(!!g && (await g.evaluate(() => document.body.dataset.agent)) === 'Claude Code', '(H3) New Conversation in Side Bar shows a Claude Code page in the secondary side bar', await ext('return api.test.sidebar();'))) return;
    const before = await editors();
    await g.click('#input');
    /* The host hears that the side bar's page took the focus before the key goes. */
    const ahead = await until(async () => ((await ext('return api.test.sidebar();')) || {}).ahead === true || null, 10000, 100);
    check(!!ahead, '(H3) clicking the side bar\'s message box puts its page in front', await ext('return api.test.sidebar();'));
    await page.keyboard.press(`${mod}+n`);
    const second = await until(async () => { const s = await sidebar(); return s && s !== first ? s : null; }, 15000, 200);
    const after = await editors();
    check(!!second, `(H3) ${mod}+N with the side bar's message box in focus starts a new conversation in the side bar, as Claude Code's own shortcut does there`, { first, now: await sidebar() });
    check(!after.some((l) => /^Untitled/.test(l)) && after.length === before.length, '(H3) and opens no Untitled editor nor a tab', { before, after });
    const h = second ? await until(() => k.pageOf(second), 30000) : null;
    if (h) await until(() => h.evaluate(() => document.body.dataset.agent === 'Claude Code' || null), 15000, 200);
    await shot('claude-h3-composer-03-sidebar-new', { features: ['claude-h3-composer'], part: SIDE,
      expect: 'The secondary side bar showing a new, empty Claude Code conversation with its message box; the editor area shows the earlier Claude Code tab and no "Untitled-1" tab.' });
    const tabsBefore = ((await k.tabs()) || []).map((x) => x.id);
    await f.click('#input');
    const behind = await until(async () => ((await ext('return api.test.sidebar();')) || {}).ahead === false || null, 10000, 100);
    check(!!behind, '(H3) clicking the tab\'s message box puts the side bar behind it', await ext('return api.test.sidebar();'));
    await page.keyboard.press(`${mod}+n`);
    const fresh = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !tabsBefore.includes(y.id)); return x ? x.id : null; }, 15000, 200);
    if (fresh) made.push(fresh);
    check(!!fresh, `(H3) ${mod}+N in a chat tab still opens a new chat tab`, await k.tabs());
    check((await sidebar()) === (second || first), '(H3) and leaves the side bar\'s conversation as it was', await sidebar());
  } finally {
    await page.keyboard.press('Escape').catch(() => {});
    for (const id of made) await k.close(id);
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
    await k.setting('agentTower.chat.enableNewConversationShortcut', keyWas).catch(() => {});
    await setChat('engine', engineWas).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run: sideLeftAsFound(run) };
