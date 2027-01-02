// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each conversation's own Focus view and subagent filter (chat/src/host/view-record.js), for test/vscode/chat/run.js on
 * the fake backend, once on OpenCode pages and once on Claude Code pages (the stand-in claude program, writing its
 * transcript so that the conversations come back after a reload). Two conversations, A in the left editor group and B
 * in the right one, each with a turn that asked a subagent: the Focus button on A turns A's on and leaves B's off; Main
 * picked in B's filter leaves A's at All; Ctrl+Alt+F in B turns B's on, and the button on A then turns A's off, B's
 * staying on. A's reply is bookmarked, and A's message box left with words and a Pasted text card. After a reload of
 * the window A is off, showing All, with its bookmark and its draft, card and all, and B on and showing Main. A new conversation C starts as agentTower.chat.focusView says and follows it as it changes, while A
 * and B keep their own. Last, A's and B's tabs are closed and the conversations opened again: each as it was, A's
 * bookmark still there once, A keeping one bookmark and B none (chat/src/host/bookmark-store.js).
 *
 * A page that was not told anything looks the same as one whose message has not come yet. So before a check that a page
 * did not change, the step changes agentTower.chat.userMessageColor and waits until each page shows the new colour: the
 * extension sends it after anything it sent the page before, so by then the page has had all of that.
 */
const path = require('path');
const { CHAT } = require('./window');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const EDITOR = '#workbench\\.parts\\.editor';
/* The words left in A's message box. */
const DRAFT = 'Words left in the box for later.';

/* What a chat page shows of Focus view, and the colour of your own messages it was last told. */
function readFocus() {
  const b = document.getElementById('focusBtn');
  return { on: document.body.classList.contains('focus-view'), pressed: b ? b.getAttribute('aria-pressed') : null,
    color: document.body.style.getPropertyValue('--own-text').trim(), agent: document.body.dataset.agent || '',
    main: document.body.classList.contains('hide-subagents'), filter: (document.getElementById('subBtn') || {}).hidden === false
      ? document.getElementById('subBtn').textContent.trim() : '',
    marks: [...document.querySelectorAll('#log .reply-mark')].filter((x) => x.getAttribute('aria-pressed') === 'true').length,
    markable: document.querySelectorAll('#log .reply-mark').length,
    box: (document.getElementById('input') || {}).value || '', pastes: document.querySelectorAll('#attachments .att-pasted').length,
    status: document.body.dataset.status || '', replies: document.querySelectorAll('#log .msg.reply').length };
}

/* t: { page, call, check, shot, until, sleep, folder, root, reload } */
async function run(t) {
  const { call, check } = t;
  const { setting } = require('./window').helpers(call);
  const was = await call('const c = vscode.workspace.getConfiguration(); return { focus: c.inspect("agentTower.chat.focusView").globalValue, color: c.inspect("agentTower.chat.userMessageColor").globalValue, channels: c.inspect("agentTower.chat.claude.channels").globalValue };');
  const marks = { n: 0 };
  try {
    await setting('agentTower.chat.focusView', undefined);
    await pass(t, 'opencode', marks);
    const trust = await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      const x = require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg);
      return { trusted: x.trusted };`, t.folder);
    if (!check(!!trust && trust.trusted, 'focus per conversation: the workspace folder is trusted for Claude Code, as Claude Code records it', trust)) return;
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN],
      env: { CLAUDE_STAND_IN_LOG: path.join(t.root, 'focus-per-conversation-claude.jsonl'), CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    await pass(t, 'claude', marks);
  } finally {
    await setting('agentTower.chat.focusView', was && was.focus).catch(() => {});
    await setting('agentTower.chat.userMessageColor', was && was.color).catch(() => {});
    await setting('agentTower.chat.claude.channels', was && was.channels).catch(() => {});
  }
}

/* The checks on pages of `engine` ('opencode' or 'claude'). */
async function pass(t, engine, marks) {
  const { page, call, check, shot, until, sleep, reload } = t;
  const { setting, viaUi } = require('./window').helpers(call);
  const label = engine === 'claude' ? 'Claude Code' : 'OpenCode';
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive, column: x.group.viewColumn }));`);
  const pageOf = async (id) => {
    for (const f of page.frames()) {
      try { if (await f.evaluate((x) => !!document.getElementById('input') && document.body.dataset.conversation === x, id)) return f; } catch (_) { /* not ready */ }
    }
    return null;
  };
  const closeAll = (ids) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]))); return true;', ids).catch(() => false);
  const made = [];
  /* A new conversation of this engine in a tab of its own, with one turn in it so that it is kept: { id, f }. With
     `subagent` the turn asks a subagent, which gives the page its subagent filter: the fake OpenCode backend's "Demo:
     subagent", and the stand-in claude program's own turn for any other message. */
  const open = async (name, subagent) => {
    const known = ((await tabs()) || []).map((x) => x.id);
    await call(`return vscode.commands.executeCommand(arg);`, engine === 'claude' ? 'agentTower.chat.newClaudeConversation' : 'agentTower.chat.newConversation');
    const id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    const f = id ? await until(() => pageOf(id), 30000) : null;
    const agent = f ? (await f.evaluate(readFocus)).agent : '';
    if (!check(!!f && agent === label, `focus per conversation: a new ${label} conversation ${name} opens in a tab of its own`, { id, agent })) return null;
    made.push(id);
    /* Without a subagent: the fake OpenCode backend answers "Say: <text>" with <text>, the stand-in claude program
       answers "the single word <word>" with that word alone. */
    const words = subagent ? (engine === 'claude' ? `Look around the folder for ${name}.` : 'Demo: subagent')
      : (engine === 'claude' ? `Reply with the single word ${name.toLowerCase()}word.` : `Say: ${name.toLowerCase()}word`);
    await f.fill('#input', words);
    await f.press('#input', 'Enter');
    const said = await until(async () => { const r = await f.evaluate(readFocus); return r.replies >= 1 && r.status === 'idle' ? r : null; }, 60000, 200);
    check(!!said, `focus per conversation: ${label} conversation ${name} answers its message`, said || await f.evaluate(readFocus));
    return { id, f, name };
  };
  const read = (c) => c.f.evaluate(readFocus);
  /* Changes the colour of your own messages and waits until every page in `list` shows it: each has then had all the
     extension sent it before. */
  const caughtUp = async (list) => {
    marks.n += 1;
    /* Light, so that your messages in the pictures stay as easy to read as in the default colour. */
    const color = `#${(0xd0d8e0 + marks.n * 0x010101).toString(16)}`;
    await setting('agentTower.chat.userMessageColor', color);
    return until(async () => {
      const all = await Promise.all(list.map((c) => read(c).catch(() => null)));
      return all.every((r) => r && r.color === color) ? all : null;
    }, 15000, 150);
  };
  const states = async (list) => { const r = await caughtUp(list); return r ? r.map((x) => x.on) : null; };

  try {
    const a = await open('A', true);
    if (!a) return;
    const b = await open('B', true);
    if (!b) return;
    await call('await vscode.commands.executeCommand("workbench.action.moveEditorToRightGroup"); return true;');
    const sides = await until(async () => { const l = (await tabs()) || []; const x = l.find((y) => y.id === a.id), y = l.find((z) => z.id === b.id); return x && y && x.column !== y.column ? [x.column, y.column] : null; }, 10000);
    b.f = await until(() => pageOf(b.id), 30000);
    if (!check(!!sides && !!b.f, `focus per conversation (${label}): B moves to an editor group of its own beside A`, { sides })) return;
    a.f = await until(() => pageOf(a.id), 30000);
    const start = await states([a, b]);
    check(!!start && start.join() === 'false,false', `focus per conversation (${label}): A and B start with Focus view off, as agentTower.chat.focusView says`, start);

    // P1. The Focus button on A: A on, B off.
    await a.f.click('#focusBtn');
    const aOn = await until(async () => { const r = await read(a); return r.on && r.pressed === 'true' ? r : null; }, 10000, 150);
    const p1 = await states([a, b]);
    check(!!aOn && !!p1 && p1.join() === 'true,false', `focus per conversation (${label}): the Focus button in A turns Focus view on in A, and B stays off`, { a: aOn || await read(a), states: p1 });
    // P1b. Main picked in B's subagent filter: B shows Main, A still All.
    const filters = await Promise.all([read(a), read(b)]);
    if (!check(filters.every((r) => r.filter === 'Show: All'), `focus per conversation (${label}): A and B both have the subagent filter, at All`, filters)) return;
    await b.f.click('#subBtn');
    await b.f.click('#subMenu .sub-view[data-view="main"]');
    const bMain = await until(async () => { const r = await read(b); return r.main ? r : null; }, 10000, 150);
    const caught = await caughtUp([a, b]);
    check(!!bMain && !!caught && !caught[0].main && caught[0].filter === 'Show: All' && caught[1].main && caught[1].filter === 'Show: Main',
      `focus per conversation (${label}): Main picked in B's subagent filter shows Main in B, and A stays at All`, { b: bMain || await read(b), now: caught });
    // P1c. A's reply bookmarked.
    await a.f.evaluate(() => { const l = [...document.querySelectorAll('#log .reply-mark')]; if (l.length) l[l.length - 1].click(); });
    const marked = await until(async () => { const r = await read(a); return r.marks === 1 ? r : null; }, 10000, 150);
    check(!!marked, `focus per conversation (${label}): A's reply takes a bookmark`, marked || await read(a));
    // P1d. Words and a long paste left in A's message box: the paste becomes a Pasted text card. On a Claude Code page
    // only: a session of the fake OpenCode backend takes no text files outside its demo mode, so its box takes a paste
    // as words.
    const pastes = engine === 'claude';
    await a.f.fill('#input', DRAFT);
    if (pastes) await a.f.evaluate((n) => {
      const text = Array.from({ length: n }, (_, i) => `line ${i} of the pasted notes`).join('\n');
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      document.getElementById('input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, 2500);
    const pasted = !pastes ? null : await until(async () => {
      const r = await read(a);
      const kept = await a.f.evaluate(() => { const st = window.ChatVsCodeApi ? window.ChatVsCodeApi().getState() : null; return st && Array.isArray(st.pastes) ? st.pastes.length : -1; });
      return r.pastes === 1 && kept === 1 ? r : null;
    }, 10000, 150);
    if (pastes) check(!!pasted, `focus per conversation (${label}): a long paste in A's message box becomes a Pasted text card, and the draft keeps it`, pasted || await read(a));
    const look = { features: ['focus per conversation'], part: EDITOR,
      expect: `Two ${label} chat tabs side by side, each with a turn that asked a subagent. In the left one Focus view is on: its Focus button under the message box shows as pressed, and the turn's calls are folded into one row with its words on one line (a small line with the row's time over those words is part of the same row); its subagent filter button shows all of the conversation's rows, which it says as "Show: All". The right one is not in Focus view (its Focus button not pressed), and its subagent filter button says "Show: Main": the subagent's own rows are left out.` };
    if (engine === 'claude') await shot('focus-each-01-claude', look);
    else await shot('focus-each-01-opencode', look);

    // P2. Ctrl+Alt+F in B: B on, A stays on. Then the Focus button on A: A off, B stays on.
    /* The key goes to the conversation of the tab in front, which the extension learns a moment after the click. */
    await b.f.click('#input');
    const inFront = await until(async () => ((await call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input && t.input.uri ? t.input.uri.path.split("/")[1] : "";')) === b.id ? true : null), 10000, 100);
    if (!check(!!inFront, `focus per conversation (${label}): a click in B's message box brings B's tab to the front`)) return;
    await viaUi('agentTower.chat.toggleFocusView', () => page.keyboard.press('Control+Alt+KeyF'));
    const bOn = await until(async () => { const r = await read(b); return r.on ? r : null; }, 10000, 150);
    const p2 = await states([a, b]);
    check(!!bOn && !!p2 && p2.join() === 'true,true', `focus per conversation (${label}): Ctrl+Alt+F in B turns Focus view on in B, and A stays as it was`, { b: bOn || await read(b), states: p2 });
    await a.f.click('#focusBtn');
    const aOff = await until(async () => { const r = await read(a); return !r.on && r.pressed === 'false' ? r : null; }, 10000, 150);
    const p3 = await states([a, b]);
    check(!!aOff && !!p3 && p3.join() === 'false,true', `focus per conversation (${label}): the Focus button in A turns it off in A, and B stays on`, { a: aOff || await read(a), states: p3 });
    const setAfter = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.focusView").globalValue;');
    check(setAfter === undefined, `focus per conversation (${label}): turning it in A and B leaves agentTower.chat.focusView as it was, unset`, setAfter);

    // P3. A reload of the window: A off, B on, each as it was.
    await reload();
    a.f = await until(() => pageOf(a.id), 90000);
    b.f = a.f ? await until(() => pageOf(b.id), 60000) : null;
    if (!check(!!a.f && !!b.f, `focus per conversation (${label}): after a reload both tabs have their chat page again`)) return;
    const p4r = await caughtUp([a, b]);
    const p4 = p4r ? p4r.map((x) => x.on) : null;
    check(!!p4 && p4.join() === 'false,true', `focus per conversation (${label}): after a reload A is still off and B still on`, p4);
    check(!!p4r && !p4r[0].main && p4r[1].main, `focus per conversation (${label}): after a reload B's filter still shows Main and A's All`, p4r);
    check(!!p4r && p4r[0].marks === 1 && p4r[1].marks === 0, `focus per conversation (${label}): after a reload A's reply still has its bookmark, and B has none`, p4r);
    check(!!p4r && p4r[0].box === DRAFT && p4r[0].pastes === (pastes ? 1 : 0), `focus per conversation (${label}): after a reload A's message box has its words${pastes ? ' and its Pasted text card' : ''} again`, p4r && p4r[0]);
    await a.f.fill('#input', '');
    await a.f.evaluate(() => { const x = document.querySelector('#attachments .att-pasted button[data-remove]'); if (x) x.click(); });

    // P4. The setting on: a new conversation C starts in Focus view, A and B keep theirs; the setting back: C follows it.
    await setting('agentTower.chat.focusView', true);
    const c = await open('C');
    if (!c) return;
    const cOn = await until(async () => { const r = await read(c); return r.on ? r : null; }, 10000, 150);
    a.f = await until(() => pageOf(a.id), 10000);
    b.f = await until(() => pageOf(b.id), 10000);
    const p5 = await states([a, b, c]);
    check(!!cOn && !!p5 && p5.join() === 'false,true,true', `focus per conversation (${label}): with agentTower.chat.focusView on, a new conversation starts in Focus view, and A and B keep their own`, { c: cOn || await read(c), states: p5 });
    await setting('agentTower.chat.focusView', undefined);
    const cOff = await until(async () => { const r = await read(c); return !r.on ? r : null; }, 10000, 150);
    const p6 = await states([a, b, c]);
    check(!!cOff && !!p6 && p6.join() === 'false,true,false', `focus per conversation (${label}): the setting back off, C follows it, and A and B still keep their own`, { states: p6 });

    // P5. A's and B's tabs closed and the conversations opened again: each as it was.
    for (const x of [a, b]) {
      await closeAll([x.id]);
      await until(async () => (!((await tabs()) || []).some((y) => y.id === x.id) ? true : null), 10000);
      await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', x.id).catch(() => false);
      x.f = await until(() => pageOf(x.id), 30000);
    }
    if (!check(!!a.f && !!b.f, `focus per conversation (${label}): A and B open again in tabs after theirs were closed`)) return;
    const p7 = await caughtUp([a, b]);
    check(!!p7 && !p7[0].on && !p7[0].main && p7[0].marks === 1 && p7[1].on && p7[1].main,
      `focus per conversation (${label}): opened again, A is off, at All and has its bookmark, and B is on and at Main`, p7);
    const kept = await call(`${CHAT} return [api.test.keptBookmarks(arg[0]), api.test.keptBookmarks(arg[1])];`, [a.id, b.id]).catch((e) => String(e.message));
    check(Array.isArray(kept) && Array.isArray(kept[0]) && kept[0].length === 1 && !(kept[1] || []).length,
      `focus per conversation (${label}): and A's bookmark is there once: the conversation keeps one, B none`, kept);
  } finally {
    await closeAll(made);
    await sleep(500);
  }
}

module.exports = { run };
