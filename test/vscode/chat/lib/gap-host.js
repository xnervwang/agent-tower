// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Step 11 of test/vscode/chat/run.js: the message box and the editor. Connect a provider opens OpenCode's sign-in in a
 * terminal (a stand-in program records what it was given) and the models are listed again once it closes; Ctrl+Enter
 * sends when the setting asks for it; the mode pill's Edit automatically lets an edit through without a request and is
 * kept when the tab is reopened; Fork from here (OpenCode 2) opens the history before a message in a new tab; the file
 * the user was in last and its selection go along with a message unless removed (where the page takes files); Cmd+Esc
 * moves between an editor and the message box, Alt+K and Add to Conversation (the editor's and the Explorer's menus) put
 * @ references in it; Fix with Agent Tower in the quick fixes of a JSON error drafts a message after what the box
 * holds; on Linux a process carrying the conversation's OPENCODE_SESSION_ID shows as detached on the background pill and
 * puts the conversation in the background state, a green ring on its tab;
 * a message with only an image is sent (where the page takes images); on OpenCode 2 the effort chosen comes back after a
 * model without it, and stays when OpenCode starts again, in the page and in what OpenCode records; and with no chat tab
 * open, Cmd+Esc starts a conversation.
 *
 * Keys are pressed on Linux and macOS; on Windows the commands are run instead.
 */
const MAP_DIALOG = require('./map-dialog');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const { modelChoices, pickModel } = require('./window');
const { pickMenuItem } = require('./menu-pick');

const ID = 'xnervwang.agent-tower';
const HAIKU = 'amazon-bedrock/us.anthropic.claude-haiku-4-5-20251001-v1:0';

/* A PNG of one colour, base64, for the image-only message. */
function bluePng(size = 32) {
  const zlib = require('zlib');
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = table[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const t = Buffer.from(type, 'ascii');
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, sum]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => [30, 80, 230]).flat())]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64');
}
const MAC = process.platform === 'darwin';
const WINDOWS = process.platform === 'win32';
/* The key of Focus the Message Box and Back to the Editor: Cmd+Esc on macOS, Ctrl+Esc on Linux. */
const FOCUS_KEY = process.platform === 'darwin' ? 'Meta+Escape' : 'Control+Escape';
const FOCUS_NAME = FOCUS_KEY.replace('Escape', 'Esc');
const MOD = MAC ? 'Meta' : 'Control';

async function steps(ctx) {
  const { page, call, ext, check, shot, until, sleep, frameWith, real, line, folder, out, chatUris, front, home } = ctx;
  const note = (text) => console.log(`  note  ${text}`);
  const { setting, exec, viaUi } = require('./window').helpers(call);
  const activeChat = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  /* The page of the chat tab in front, found by its conversation: with chat pages in two editor groups, the page of a
     tab just opened may load after the other group's, which a pick by place alone would take instead. With no chat tab
     in front, the page in the active group. */
  const chatPage = async () => frameWith(page, '#input', 20000, await activeChat());
  const userCount = (f) => f.evaluate(() => document.querySelectorAll('#log .msg.user').length);
  const idle = (f) => f.evaluate(() => document.body.dataset.status === 'idle');
  const inputOf = (f) => f.inputValue('#input');
  const told = async () => (await ext('return api.test.told();')) || [];
  /* Sends what the box holds with `key` and waits for the turn to end; in a run on a real model, requests are allowed. */
  const sendWith = async (f, key, ms = 180000) => {
    const n = await userCount(f);
    await f.press('#input', key);
    return until(async () => {
      if (real) for (const b of await f.$$('button[data-decision="allowOnce"]')) if (await b.isVisible()) await b.click().catch(() => {});
      return (await userCount(f)) > n && await idle(f) ? true : null;
    }, ms, 400);
  };
  const ask = (fakeText, realText) => (real ? realText : `Say: ${fakeText}`);
  /* Opens `file` beside the chat, or where it is already on screen (else in the active group); with `keep`, the focus
     stays where it is. */
  const openFile = (file, opts) => call(`const d = await vscode.workspace.openTextDocument(vscode.Uri.file(arg.file));
    const there = vscode.window.visibleTextEditors.find((x) => x.document.uri.toString() === vscode.Uri.file(arg.file).toString());
    const col = arg.beside ? vscode.ViewColumn.Beside : there ? there.viewColumn : vscode.ViewColumn.Active;
    const e = await vscode.window.showTextDocument(d, { viewColumn: col, preserveFocus: !!arg.keep, preview: false });
    if (arg.sel) e.selection = new vscode.Selection(arg.sel[0], arg.sel[1], arg.sel[2], arg.sel[3]);
    return e.document.uri.fsPath;`, { file, ...opts });
  const clearBox = async (f) => { await f.fill('#input', ''); };
  const closePanel = () => call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});

  const uris = await chatUris();
  if (!uris.length) { check(false, 'step 11 has a chat tab to start from', uris); return; }
  await front(uris[uris.length - 1]);
  let f = await chatPage();
  if (!f) { check(false, 'step 11 finds the chat page in front'); return; }

  // 11a. Connect a provider: the model list offers it, and it runs OpenCode's sign-in in a terminal.
  const record = path.join(out, 'login-stand-in.txt');
  fs.rmSync(record, { force: true });
  const program = path.join(out, WINDOWS ? 'opencode-stand-in.cmd' : 'opencode-stand-in');
  fs.writeFileSync(program, WINDOWS
    ? `@echo %*> "${record}"\r\n@echo AWS_PROFILE=%AWS_PROFILE%>> "${record}"\r\n@echo OPENCODE_DISABLE_AUTOUPDATE=%OPENCODE_DISABLE_AUTOUPDATE%>> "${record}"\r\n@ping -n 5 127.0.0.1 > nul\r\n`
    : `#!/bin/sh\n{ printf '%s\\n' "$*"; printf 'AWS_PROFILE=%s\\n' "$AWS_PROFILE"; printf 'OPENCODE_DISABLE_AUTOUPDATE=%s\\n' "$OPENCODE_DISABLE_AUTOUPDATE"; } > ${JSON.stringify(`${record}.tmp`)}\nmv ${JSON.stringify(`${record}.tmp`)} ${JSON.stringify(record)}\necho "Connect an integration (the window test's stand-in for OpenCode's sign-in)"\nsleep 4\n`,
  { mode: 0o755 });
  const plain = await ext('return api.test.loginLaunch();');
  /* The OpenCode the extension runs: a configured launcher script resolves to the program it starts. */
  const running = await ext('return api.test.backendInfo();');
  const configured = running && running.path ? running.path : real ? await call('return vscode.workspace.getConfiguration("agentTower.chat").get("opencode.path");') : '/fake/opencode';
  const standalone = !real || line >= 2;
  check(!!plain && plain.shellPath === configured && plain.shellArgs.join(' ') === (standalone ? 'auth login --standalone' : 'auth login') && plain.env.OPENCODE_DISABLE_AUTOUPDATE === '1'
    && (!real || plain.env.AWS_PROFILE === 'self'),
  "the sign-in runs auth login with the OpenCode the extension found (not the one on PATH), adds --standalone on OpenCode 2 and uses the extension's environment", plain && { ...plain, env: Object.keys(plain.env) });
  await ext('return api.test.loginProgram(arg);', program);
  const offered = (await modelChoices(f)).actions;
  check(offered.some(([v, t]) => v === 'connect' && t === 'Connect a provider…'), 'the model list offers "Connect a provider…"', offered);
  /* OpenCode restarts only when no turn in this window is running, so the turns from earlier steps must end first. */
  const busy = async () => ((await ext('return api.test.conversations();')) || []).filter((c) => c.activity === 'working' || c.activity === 'waiting')
    .map((c) => ({ title: c.title, activity: c.activity, waitingFor: c.waitingFor }));
  const quiet = await until(async () => ((await busy()).length ? null : true), real ? 300000 : 30000);
  if (!quiet) note(`turns still running before the sign-in: ${JSON.stringify(await busy())}`);
  const refreshedBefore = (await ext('return api.test.logins();')).refreshed;
  /* The fake backend lists the credentials in this file: one before the sign-in, and a second one written while the
     sign-in terminal is open, as when you sign in again to a provider that is already connected. */
  const creds = path.join(home, 'fake-credentials.json');
  const credential = (...ids) => fs.writeFileSync(creds, JSON.stringify([{ id: 'fake', name: 'Fake', credentials: ids }]));
  if (!real) credential('cred_before');
  await pickModel(f, 'connect');
  const term = await until(() => call('const t = vscode.window.terminals.find((x) => x.name === "OpenCode: Connect a Provider"); return t ? { name: t.name, path: t.creationOptions.shellPath, args: t.creationOptions.shellArgs } : null;'), 20000);
  check(!!term && term.path === program && Array.isArray(term.args) && term.args.join(' ') === (standalone ? 'auth login --standalone' : 'auth login'),
    'picking it opens the terminal "OpenCode: Connect a Provider" running the sign-in', term);
  if (!real) credential('cred_before', 'cred_saved');
  const kept = await f.evaluate(() => document.getElementById('model').dataset.current || '');
  check(kept && kept !== 'connect', 'the model pill still shows the earlier model, not Connect a provider…', kept);
  /* The terminal's process starts through VS Code's pty host, whose node-pty needs glibc 2.28: on an older Linux it never
     starts, and the terminal is closed instead. Windows runs the stand-in through cmd, which is not checked here. */
  const pid = await call(`const t = vscode.window.terminals.find((x) => x.name === "OpenCode: Connect a Provider");
    return t ? (await Promise.race([t.processId, new Promise((r) => setTimeout(() => r(0), 15000))])) || 0 : 0;`, undefined, 30000).catch(() => 0);
  if (pid && !WINDOWS) {
    const got = await until(() => (fs.existsSync(record) ? fs.readFileSync(record, 'utf8') : null), 20000);
    await shot('host-01-connect-terminal', { features: ['connect a provider'], settle: 300,
      expect: 'The terminal panel is open at the bottom with a terminal named "OpenCode: Connect a Provider" (a key icon); it shows the line "Connect an integration (the window test\'s stand-in for OpenCode\'s sign-in)". The chat tab is above it.' });
    const lines = (got || '').split('\n');
    check(!!got && lines[0] === (standalone ? 'auth login --standalone' : 'auth login') && lines.includes('OPENCODE_DISABLE_AUTOUPDATE=1') && (!real || lines.includes('AWS_PROFILE=self')),
      'the program got the arguments and the environment OpenCode starts with', lines);
  } else {
    if (!pid) note('the terminal\'s process did not start (VS Code\'s pty host needs glibc 2.28 on Linux), so the stand-in did not run; the terminal is closed instead');
    await sleep(1500);
    await call('const t = vscode.window.terminals.find((x) => x.name === "OpenCode: Connect a Provider"); if (t) t.dispose(); return true;');
  }
  const refreshed = await until(async () => { const l = await ext('return api.test.logins();'); return l.refreshed > refreshedBefore ? l : null; }, 120000);
  const outcome = real ? /^The sign-in closed without saving credentials, so nothing changed\./ : /^Saved new credentials for Fake, which was already connected\./;
  /* The notice follows the restart once OpenCode has listed the credentials again, which takes it a second or more. */
  const words = (refreshed && await until(async () => { const w = (await told()).slice(-3); return w.some((x) => outcome.test(x)) ? w : null; }, 30000))
    || (await told()).slice(-3);
  check(!!refreshed && words.some((w) => outcome.test(w)),
    real ? 'once the terminal closes, OpenCode restarts, and with no credential saved the notice says nothing changed rather than that the sign-in failed'
      : 'once the terminal closes, OpenCode restarts, and the notice says new credentials were saved for the connected provider', { refreshed, words, busy: refreshed ? undefined : await busy() });
  if (!real) fs.rmSync(creds, { force: true });
  f = await chatPage();
  const listed = f ? await until(() => f.evaluate(() => { const n = document.querySelectorAll('#modelMenu [data-model-id]').length; return document.querySelector('#modelMenu [data-action="connect"]') && n > 1 ? n : null; }), 30000) : null;
  check(!!listed, 'the chat page lists the models again, still with "Connect a provider…"', listed);
  /* The command palette's Connect a Model Provider opens the same sign-in; its terminal closes again, and OpenCode
     restarts as after the one above. */
  const refreshedThen = (await ext('return api.test.logins();')).refreshed;
  await exec('agentTower.chat.connectProvider');
  const again = await until(() => call('const t = vscode.window.terminals.find((x) => x.name === "OpenCode: Connect a Provider"); return t ? t.creationOptions.shellPath : null;'), 20000);
  check(again === program, 'Connect a Model Provider from the command palette opens the same sign-in terminal', again);
  await call('const t = vscode.window.terminals.find((x) => x.name === "OpenCode: Connect a Provider"); if (t) t.dispose(); return true;');
  await until(async () => (await ext('return api.test.logins();')).refreshed > refreshedThen || null, 120000);
  await ext('return api.test.loginProgram("");');
  await closePanel();

  // 11b. Ctrl+Enter sends when the setting asks for it; Enter then makes a new line.
  await setting('agentTower.chat.useCtrlEnterToSend', true);
  const hint = await until(() => f.evaluate(() => (/\+Enter to send, Enter for a new line/.test(document.getElementById('input').title) ? document.getElementById('input').title : null)), 10000);
  check(!!hint, 'with the setting on, the box says Ctrl+Enter (Cmd+Enter on macOS) sends', hint);
  const before11b = await userCount(f);
  await f.fill('#input', ask('Sent with Ctrl+Enter.', 'Reply with the single word OK and do not use any tool.'));
  await f.press('#input', 'Enter');
  await f.type('#input', 'Second line.');
  const typed = await inputOf(f);
  check(typed.includes('\nSecond line.') && (await userCount(f)) === before11b, 'Enter makes a new line and sends nothing', typed);
  const sent11b = await sendWith(f, `${MOD}+Enter`);
  check(!!sent11b && (await inputOf(f)) === '', `${MOD}+Enter sends the message`);
  await setting('agentTower.chat.useCtrlEnterToSend', undefined);

  // 11c. The permission modes; Edit automatically lets an edit in the folder through without a request.
  /* The new conversation is the chat tab in front that was not open before, as earlier steps may leave other chat tabs. */
  const known11c = (await chatUris()) || [];
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");');
  const autoId = await until(async () => { const a = await activeChat(); return a && !known11c.includes(`agenttowerchat-session:/${a}`) ? a : null; }, 20000) || '';
  f = await chatPage();
  const modes = f ? await until(() => f.evaluate(() => { const s = document.getElementById('mode'); return s && !s.hidden ? [...s.options].map((o) => o.textContent) : null; }), 20000) : null;
  check(!!modes && modes[0] === 'Ask before edits' && modes[1] === 'Edit automatically' && (!real || line < 2 || modes.includes('Plan')),
    'the mode pill offers Ask before edits, Edit automatically and, on OpenCode 2, Plan', modes);
  await f.selectOption('#mode', 'build:auto');
  const autoOn = await until(() => ext('return api.test.autoEdit(arg) || null;', autoId), 10000);
  const outlined = await f.evaluate(() => document.querySelector('.mode-pick:not(.channel-pick)').classList.contains('auto-edit'));
  check(!!autoOn && outlined, 'picking Edit automatically keeps it for this conversation, and the pill is outlined', { autoOn, outlined });
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  await shot('host-02-edit-automatically', { features: ['edit automatically'], part: '#workbench\\.parts\\.editor',
    expect: 'An empty conversation; in the row under the message box, the mode pill near the right has a thin outline in the focus colour and reads "Edit automatically", cut short with an ellipsis (such as "Edit aut…") where the chat is too narrow; the row does not wrap.' });
  const target = path.join(folder, 'auto-edit.txt');
  fs.rmSync(target, { force: true });
  await f.fill('#input', real ? 'Use your write tool to create the file auto-edit.txt in the current folder, with the single word OTTER as its whole content. Do not run any command.'
    : 'Fix the failing test.');
  /* A file an earlier step left open would go with the message, and the fake backend answers a file by reading it. */
  if (await f.evaluate(() => { const c = document.getElementById('ctxPill'); return !!c && !c.hidden && c.classList.contains('on'); })) await f.click('#ctxDrop');
  let asked = 0;
  const n11c = await userCount(f);
  await f.press('#input', 'Enter');
  const done11c = await until(async () => {
    for (const b of await f.$$('button[data-decision="allowOnce"]')) if (await b.isVisible()) { asked++; await b.click().catch(() => {}); }
    return (await userCount(f)) > n11c && await idle(f) ? true : null;
  }, real ? 240000 : 60000, 300);
  const edited = real ? fs.existsSync(target) && /OTTER/.test(fs.readFileSync(target, 'utf8'))
    : await f.evaluate(() => [...document.querySelectorAll('#log .tool.state-done')].some((t) => t.querySelector('.tool-name').textContent === 'edit_file'
      && t.querySelector('.tool-summary').textContent === 'sum.js'));
  const shownRequests = await f.evaluate(() => document.querySelectorAll('#log .permission').length);
  check(!!done11c && edited && asked === 0 && shownRequests === 0, 'with Edit automatically the edit went through and no request was shown', { done: !!done11c, edited, asked, shownRequests });
  await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg);
    await vscode.window.tabGroups.close(tabs); return true;`, autoId);
  await sleep(800);
  await call('return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', autoId);
  f = await until(async () => ((await activeChat()) === autoId ? chatPage() : null), 20000);
  const reopened = f ? await until(() => f.evaluate(() => (document.getElementById('mode').value === 'build:auto' ? true : null)), 15000) : null;
  check(!!reopened, 'reopened, the tab is still on Edit automatically');

  // 11d. Fork from here (OpenCode 2) opens the history before a message in a new tab, with that message in its box.
  if (await ext('return api.test.canForkBefore();')) {
    const second = 'Reply with the single word SECOND and do not use any tool.';
    await f.fill('#input', second);
    await sendWith(f, 'Enter');
    await f.selectOption('#mode', 'build');
    await until(async () => (!(await ext('return api.test.autoEdit(arg);', autoId)) ? true : null), 10000);
    await f.hover('#log .msg.user >> nth=1');
    await sleep(400);
    /* In the Claude Code panel's new look Fork from here is the first row of the message's Fork or rewind menu. */
    const shown = await f.evaluate(() => {
      const b = document.querySelectorAll('#log .msg.user')[1].querySelector('button.msg-actions');
      if (!b || b.hidden || getComputedStyle(b).visibility !== 'visible') return null;
      b.click();
      return [...document.querySelectorAll('.msg-menu:not([hidden]) .menu-item')].map((r) => r.textContent);
    });
    check(!!shown && /Fork session from here/.test(shown[0] || ''), "hovering a message shows its Fork or rewind button, whose menu starts with Fork session from here", shown);
    await shot('host-03-fork-button', { features: ['fork from here'], part: '#workbench\\.parts\\.editor',
      expect: 'The second user message has a small button at its right, and a small menu open under it: "Fork session from here", a thin line, then "Rewind to here".' });
    await f.evaluate(() => [...document.querySelectorAll('.msg-menu:not([hidden]) .menu-item')].find((r) => r.dataset.act === 'fork').click());
    const forkId = await until(async () => { const a = await activeChat(); return a && a !== autoId ? a : null; }, 60000);
    const g = forkId ? await chatPage() : null;
    const forkView = g ? await until(() => g.evaluate((t) => { const users = document.querySelectorAll('#log .msg.user').length; const box = document.getElementById('input').value;
      return users === 1 && box === t ? { users, box } : null; }, second), 30000) : null;
    const listed2 = forkId ? ((await ext('return api.test.sessions();')) || []).find((s) => s.id === forkId) : null;
    const child = forkId ? await ext('return api.test.isChild(arg);', forkId) : null;
    check(!!forkView && !!listed2 && child === false && /\(fork #\d+\)/.test(listed2.title || ''),
      'Fork from here opens a new tab with the messages before it and that message in the box; the copy is in the list', { forkId, forkView, listed: listed2 && listed2.title, child });
    if (g) await clearBox(g);
    await front(`agenttowerchat-session:/${autoId}`);
    f = await chatPage();
  } else {
    /* The Fork from here button is gone in the new look; the message's Fork or rewind menu has no such row either. */
    const forks = await f.evaluate(() => {
      const pills = [...document.querySelectorAll('#log button.fork:not(.msg-actions)')].every((b) => b.hidden);
      const menu = [...document.querySelectorAll('#log .msg.user button.msg-actions')].find((b) => !b.hidden);
      if (menu) menu.click();
      const rows = [...document.querySelectorAll('.msg-menu:not([hidden]) .menu-item')].map((r) => r.dataset.act);
      if (menu) document.body.click();
      return { pills, rows };
    });
    check(forks.pills && !forks.rows.some((a) => a === 'fork' || a === 'fork-code'), 'without OpenCode 2 there is no Fork from here on a message', forks);
    await f.selectOption('#mode', 'build');
  }

  // 11e. The file open in the editor and the selection go with a message unless removed (where the page takes files).
  //      As in the Claude Code panel, they are those of the file editor the user was in last, so the user goes into the
  //      file and back to the message box each time; a file only opened beside the chat, never in front, does not go.
  /* The box's tooltip names what it takes: "@ for workspace files" where it takes files. */
  const takesFiles = await f.evaluate(() => /@ for workspace files/.test(document.getElementById('input').title));
  const codeword = path.join(folder, 'codeword.txt');
  /* The file of the text editor VS Code reports in front, '' for none. */
  const editorNow = () => call('const e = vscode.window.activeTextEditor; return e ? e.document.uri.fsPath : "";');
  /* Opens `file` as openFile() does, with the focus going to it, then goes back to the message box with Focus the
     Message Box (Ctrl+Esc), which has VS Code bring the chat tab forward and give it the focus; resolves to whether the
     file was the text editor in front, and whether the chat tab is in front again with the focus in its message box.
     A click into the page is not used: VS Code learns that a webview gained the focus by polling it every 250 ms, and a
     click that soon after the file took the focus can fall between two polls, which leaves the file's tab in front.
     VS Code's activeTextEditor is not waited on either: back in the chat it may stay the file, and what goes with a
     message does not depend on it. */
  const visitFile = async (file, opts) => {
    await openFile(file, { ...opts, keep: false });
    const was = await until(async () => { const p = await editorNow(); return p && path.relative(p, file) === '' ? p : null; }, 10000);
    await call('await vscode.commands.executeCommand("agentTower.chat.focusInput"); return true;');
    const conv = await f.evaluate(() => document.body.dataset.conversation || '');
    const inBox = () => f.evaluate(() => document.hasFocus() && document.activeElement === document.getElementById('input'));
    const back = await until(async () => (conv && (await activeChat()) === conv && await inBox() ? true : null), 10000);
    /* What the window and the pages hold, for a failure's record. */
    const own = await f.evaluate(() => ({ conv: document.body.dataset.conversation || '', has: document.hasFocus(),
      act: document.activeElement ? document.activeElement.id || document.activeElement.tagName : '' })).catch((e) => String(e));
    const focused = [];
    for (const fr of page.frames()) {
      try { const x = await fr.evaluate(() => (document.getElementById('input') && document.hasFocus() ? `${document.body.dataset.conversation || ''}:${document.activeElement === document.getElementById('input')}` : '')); if (x) focused.push(x); } catch (_) { /* detached */ }
    }
    return { inFile: !!was, back: !!back, editor: await editorNow(), own, focused };
  };
  if (takesFiles) {
    const visit1 = await visitFile(codeword, { beside: true });
    /* What goes with the message is lit on the pill under the box; until codeword.txt has opened beside the chat, that
       is still the file shown before, so the check waits for it. */
    const pill = (kind) => f.evaluate((k) => { const c = document.querySelector(`#ctxPill.ctx-${k}.on`); return c && !c.hidden ? c.textContent : null; }, kind);
    const fileChip = await until(async () => { const t = await pill('file'); return t && /codeword\.txt/.test(t) ? t : null; }, 15000)
      || await f.evaluate(() => { const c = document.getElementById('ctxPill'); return c && !c.hidden ? `${c.className}: ${c.textContent}` : 'no pill'; });
    const notInBox = await f.evaluate(() => !document.querySelector('#attachments .att-chip'));
    check(visit1.inFile && visit1.back && !!fileChip && /codeword\.txt/.test(fileChip) && notInBox,
      'once the user has been in the file opened beside the chat and is back in the message box, it is lit on the pill under the box as going with the message, and is not among the attachments',
      { ...visit1, fileChip, notInBox });
    await shot('host-04-open-file', { features: ['open file goes along'], part: '#workbench\\.parts\\.editor',
      expect: 'The editor is split: codeword.txt on the right, where the user was a moment ago; in the chat on the left, which has the focus again, in the row under the message box, a lit pill with a file icon, the name codeword.txt (in a chat this narrow cut short with an ellipsis, such as "codew…") and a small ×. Nothing about the file inside the box itself. The row of buttons stays on one line.' });
    const visit2 = await visitFile(codeword, { beside: false, sel: [0, 4, 0, 13] });
    /* In the Claude Code panel's new look the pill counts the lines selected, its file and lines in the tooltip. */
    const selChip = await until(async () => {
      const t = await pill('selection');
      const tip = await f.evaluate(() => { const b = document.getElementById('addSelection'); return b ? b.title : ''; });
      return t && /^1 line selected/.test(t) && /^Showing \w+ line 1 of codeword\.txt\./.test(tip) ? { t, tip } : null;
    }, 15000);
    check(visit2.inFile && visit2.back && !!selChip, 'a selection the user made there takes the file\'s place once the user is back in the message box, as "1 line selected"',
      { ...visit2, selChip: selChip || await pill('selection') });
    await f.click('#ctxDrop');
    const gone = await f.evaluate(() => { const c = document.getElementById('ctxPill'); return !c.classList.contains('on') && c.classList.contains('dropped'); });
    check(gone, 'the pill\'s × takes it out of this message, and the pill shows it struck through');
    await f.fill('#input', ask('Nothing attached.', 'Reply with the single word NOTHING and do not use any tool.'));
    await sendWith(f, 'Enter');
    const noChip = await f.evaluate(() => { const u = [...document.querySelectorAll('#log .msg.user')].pop(); return u ? u.querySelector('.user-att').textContent : 'none'; });
    const back = await until(() => f.evaluate(() => !!document.querySelector('#ctxPill.on') || null), 10000);
    check(!/codeword/.test(noChip) && !!back, 'that message was sent without the file, and the pill is lit again for the next one', { noChip, back: !!back });
    await visitFile(codeword, { beside: false, sel: [0, 0, 0, 0] });
    await until(() => f.evaluate(() => !!document.querySelector('#ctxPill.ctx-file.on') || null), 10000);
    if (real) {
      await f.fill('#input', 'What is the code word in the file attached to this message? Answer with the code word only and do not use any tool.');
      await sendWith(f, 'Enter');
      const reply = await f.evaluate(() => { const r = [...document.querySelectorAll('#log .msg.reply .md')].pop(); return r ? r.textContent : ''; });
      const chips = await f.evaluate(() => { const u = [...document.querySelectorAll('#log .msg.user')].pop(); return u ? u.querySelector('.user-att').textContent : ''; });
      check(/KIWI-93/.test(reply) && /codeword\.txt/.test(chips), 'the model reads the file sent with the message', { reply, chips });
    }
    await setting('agentTower.chat.attachOpenFile', false);
    const off = await until(() => f.evaluate(() => !document.querySelector('#ctxPill.on') || null), 10000);
    check(!!off, 'with attachOpenFile off, the file is not sent with the message');
    await setting('agentTower.chat.attachOpenFile', undefined);
  } else {
    note('this backend takes no files with a message, so the open file and the selection are not offered (the steps that send them run against a real OpenCode)');
  }

  // 11f. Cmd+Esc from an editor to the message box and back; Alt+K puts the file and selection in as an @ reference.
  const notes = path.join(folder, 'notes.txt');
  await clearBox(f);
  await openFile(notes, { beside: true, keep: false, sel: [0, 0, 0, 5] });
  /* On Windows the command, with the argument its key gives it (package.json keybindings), in place of the key. */
  const press = async (key, command, ...args) => {
    if (WINDOWS) await call('return vscode.commands.executeCommand(...arg);', [command, ...args]);
    else await page.keyboard.press(key);
  };
  await sleep(500);
  await viaUi('agentTower.chat.focusInput', () => press(FOCUS_KEY, 'agentTower.chat.focusInput', 'editor'));
  /* The chat page whose message box has the focus, among all those on screen. */
  const focusedBox = async () => {
    for (const fr of page.frames()) {
      try { if (await fr.evaluate(() => !!document.getElementById('input') && document.activeElement === document.getElementById('input') && document.hasFocus())) return fr; } catch (_) { /* detached */ }
    }
    return null;
  };
  const focused = await until(async () => ((await activeChat()) ? focusedBox() : null), 15000);
  check(!!focused, `${WINDOWS ? 'Focus the Message Box' : `${FOCUS_NAME} in the editor`} moves to the message box of the chat tab in front`);
  /* With lines selected in the editor, the key puts them in the box as a reference too, as Claude Code's own focus key
     does (claude-vscode.focus from the editor). */
  const withLines = focused ? await until(() => focused.evaluate(() => (/@notes\.txt#1 /.test(document.getElementById('input').value) ? document.getElementById('input').value : null)), 10000) : null;
  check(!!withLines, `${WINDOWS ? 'Focus the Message Box' : FOCUS_NAME} with lines selected in the editor puts @notes.txt#1 in the box, as Claude Code's key does`, withLines || (focused && await inputOf(focused)));
  const inFront = () => call('const e = vscode.window.activeTextEditor; const t = vscode.window.tabGroups.activeTabGroup.activeTab; return { editor: e ? e.document.uri.fsPath : "", tab: t ? t.label : "", text: !!t && t.input instanceof vscode.TabInputText };');
  const isBack = async () => { const a = await inFront(); return a.text && a.editor && path.relative(a.editor, notes) === '' ? a : null; };
  /* VS Code takes a moment to note that the text editor lost the focus; pressed before it has, the key focuses the box
     again. So if the first press did not take, the key is pressed once more; a person does not press twice that fast. */
  await sleep(400);
  await viaUi('agentTower.chat.blurInput', () => press(FOCUS_KEY, 'agentTower.chat.blurInput'));
  let backInEditor = await until(isBack, 5000);
  if (!backInEditor) {
    note('the first key press to go back came before VS Code noted the box had the focus; pressed again');
    await viaUi('agentTower.chat.blurInput', () => press(FOCUS_KEY, 'agentTower.chat.blurInput'));
    backInEditor = await until(isBack, 15000);
  }
  check(!!backInEditor, `${WINDOWS ? 'Back to the Editor' : `${FOCUS_NAME} again`} goes back to the editor`, backInEditor || await inFront());
  /* The box is emptied of what that key put in, so that what Alt+K puts in is all it holds. */
  f = await chatPage();
  if (f) await clearBox(f);
  await openFile(notes, { beside: false, keep: false, sel: [0, 0, 0, 5] });
  await sleep(400);
  await viaUi('agentTower.chat.insertAtMention', () => press('Alt+k', 'agentTower.chat.insertAtMention'));
  f = await chatPage();
  const mentioned = f ? await until(() => f.evaluate(() => (document.getElementById('input').value === '@notes.txt#1 ' ? document.getElementById('input').value : null)), 15000) : null;
  check(!!mentioned, `${WINDOWS ? 'Insert @-Mention Reference' : 'Alt+K'} puts @notes.txt#1 in the empty message box of the chat tab in front, once`, mentioned || (f && await inputOf(f)));
  await shot('host-05-alt-k', { features: ['alt+k'], part: '#workbench\\.parts\\.editor',
    expect: 'The chat tab is in front on the left with the message box holding "@notes.txt#1" once (the caret may be in its blink-off phase); notes.txt is open on the right. Under the box a lit pill with a lines icon says "1 line selected", or "1 line" where the row is short of room, as the Claude Code panel names a selection.' });

  // 11g. Add to Conversation from the editor's and the Explorer's context menus, as the Claude Code panel's setup has
  // them; no Add to Codex Chat while the chat used last is not a Codex conversation's.
  await clearBox(f);
  await openFile(notes, { beside: false, keep: false });
  const editorArea = page.locator('.editor-group-container.active .monaco-editor .view-lines').first();
  await editorArea.click({ button: 'right' }).catch(() => {});
  const editorMenu = page.locator('.monaco-menu .action-label');
  const menuShown = await editorMenu.first().waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
  const editorItems = menuShown ? await editorMenu.allTextContents() : [];
  if (menuShown) await shot('host-06-editor-menu', { features: ['add to conversation'], settle: 200,
    expect: 'The context menu of the notes.txt editor is open; among its entries is "Add to Conversation", and there is no "Add to Codex Chat": the chat used last is an OpenCode conversation.' });
  check(menuShown && !editorItems.some((t) => /Add to Codex Chat/.test(t)), 'the editor\'s context menu has no Add to Codex Chat for a conversation not Codex\'s', { menuShown, editorItems });
  const item = page.locator('.monaco-menu .action-label', { hasText: 'Add to Conversation' }).first();
  const inMenu = menuShown && await item.isVisible().catch(() => false);
  if (inMenu) await pickMenuItem(page, item, { what: 'Add to Conversation' }); else await page.keyboard.press('Escape');
  f = await chatPage();
  const fromEditor = inMenu && f ? await until(() => f.evaluate(() => (/@notes\.txt\b/.test(document.getElementById('input').value) ? document.getElementById('input').value : null)), 15000) : null;
  check(!!fromEditor, 'the editor\'s Add to Conversation puts @notes.txt in the box of the chat tab in front', { inMenu, editorItems, box: f && await inputOf(f) });
  await clearBox(f);
  await call('await vscode.commands.executeCommand("workbench.view.explorer"); return true;');
  const row = page.locator('.explorer-folders-view .monaco-list-row', { hasText: 'codeword.txt' }).first();
  const rowShown = await row.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false);
  if (rowShown) await row.click({ button: 'right' });
  const item2 = page.locator('.monaco-menu .action-label', { hasText: 'Add to Conversation' }).first();
  const inMenu2 = rowShown && await item2.waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
  if (inMenu2) await shot('host-07-explorer-menu', { features: ['add to conversation'], settle: 200,
    expect: 'The Explorer is open on the left with codeword.txt right-clicked; its context menu lists "Add to Conversation".' });
  if (inMenu2) await pickMenuItem(page, item2, { what: 'Add to Conversation' }); else await page.keyboard.press('Escape');
  f = await chatPage();
  const fromExplorer = inMenu2 && f ? await until(() => f.evaluate(() => (/@codeword\.txt\b/.test(document.getElementById('input').value) ? true : null)), 15000) : null;
  check(!!fromExplorer, 'the Explorer\'s Add to Conversation puts @codeword.txt in the box', { rowShown, inMenu2, box: f && await inputOf(f) });
  await clearBox(f);
  await call(`const u = (p) => vscode.Uri.file(p);
    await vscode.commands.executeCommand("agentTower.chat.addToConversation", u(arg.a), [u(arg.a), u(arg.b)]);
    await vscode.commands.executeCommand("agentTower.chat.addToConversation", u(arg.dir), [u(arg.dir)]); return true;`, { a: notes, b: codeword, dir: path.join(folder, 'src') });
  const both = await until(() => f.evaluate(() => { const v = document.getElementById('input').value; return /@notes\.txt\b/.test(v) && /@codeword\.txt\b/.test(v) && /@src\/(\s|$)/.test(v) ? v : null; }), 10000);
  check(!!both, 'several files picked in the Explorer go in together, and a folder goes in as @src/', { box: both || await inputOf(f) });
  /* Closes the Explorer and any notification, which would otherwise show in the pictures of the next steps. */
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeSidebar"); return true;').catch(() => {});
  await clearBox(f);

  // 11g2. A file tab's context menu has Add File to Codex Chat only while the chat used last is a Codex conversation's;
  // the command, and the editor's Add to Codex Chat with nothing selected, still add to the chat in front.
  await openFile(notes, { beside: false, keep: false });
  const fileTab = page.locator('.tabs-container .tab', { hasText: 'notes.txt' }).first();
  const tabShown = await fileTab.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false);
  if (tabShown) await fileTab.click({ button: 'right' });
  const tabMenu = page.locator('.monaco-menu .action-label');
  const tabMenuShown = tabShown && await tabMenu.first().waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
  const tabItems = tabMenuShown ? await tabMenu.allTextContents() : [];
  if (tabMenuShown) await shot('host-07b-tab-menu', { features: ['add file to conversation'], settle: 200,
    expect: 'The notes.txt editor tab is right-clicked; its context menu has no "Add File to Codex Chat": the chat used last is an OpenCode conversation.' });
  await page.keyboard.press('Escape');
  check(tabMenuShown && !tabItems.some((t) => /Add File to (Codex Chat|Conversation)/.test(t)), 'a file tab\'s context menu has no Add File to Codex Chat while the chat used last is not a Codex conversation\'s', { tabShown, tabItems });
  await call('await vscode.commands.executeCommand("agentTower.chat.addFileToConversation", vscode.Uri.file(arg)); return true;', notes);
  f = await chatPage();
  const fromTab = f ? await until(() => f.evaluate(() => (/@notes\.txt\b/.test(document.getElementById('input').value) ? true : null)), 15000) : null;
  check(!!fromTab, 'Add File to Codex Chat puts @notes.txt in the box of the chat tab in front', { box: f && await inputOf(f) });
  await clearBox(f);
  await openFile(notes, { beside: false, keep: false, sel: [0, 2, 0, 2] });
  await call('await vscode.commands.executeCommand("agentTower.chat.addToCodexChat"); return true;');
  f = await chatPage();
  const cursorLine = f ? await until(() => f.evaluate(() => (/@notes\.txt#1\b/.test(document.getElementById('input').value) ? true : null)), 15000) : null;
  check(!!cursorLine, 'Add to Codex Chat with nothing selected puts the cursor\'s line, @notes.txt#1, in the box', { box: f && await inputOf(f) });
  await clearBox(f);

  // 11h. Fix with Agent Tower among the quick fixes of a JSON error: "Fix this problem in" the place after the text
  // already in the box, and the problem as a card above it.
  const broken = path.join(folder, 'broken.json');
  fs.writeFileSync(broken, '{\n  "a": 1\n  "b": 2\n}\n');
  await f.fill('#input', 'Keep this.');
  await openFile(broken, { beside: false, keep: false });
  const diags = await until(async () => { const d = await call('return vscode.languages.getDiagnostics(vscode.Uri.file(arg)).map((x) => ({ line: x.range.start.line, ch: x.range.start.character, message: x.message, severity: x.severity }));', broken); return d && d.length ? d : null; }, 45000);
  check(!!diags, 'VS Code\'s JSON service reports the missing comma', diags);
  if (diags) {
    const d0 = diags[0];
    const titles = await call(`const r = new vscode.Range(arg.line, arg.ch, arg.line, arg.ch + 1);
      const a = await vscode.commands.executeCommand("vscode.executeCodeActionProvider", vscode.Uri.file(arg.file), r); return (a || []).map((x) => x.title);`, { file: broken, line: d0.line, ch: d0.ch });
    check(titles.includes('Fix with Agent Tower'), 'the quick fixes there include Fix with Agent Tower', titles);
    await call(`const e = vscode.window.activeTextEditor; const p = new vscode.Position(arg.line, arg.ch); e.selection = new vscode.Selection(p, p);
      await vscode.commands.executeCommand("editor.action.quickFix"); return true;`, { line: d0.line, ch: d0.ch });
    const entry = page.locator('.action-widget .monaco-list-row', { hasText: 'Fix with Agent Tower' }).first();
    const inWidget = await entry.waitFor({ state: 'visible', timeout: 8000 }).then(() => true, () => false);
    if (inWidget) {
      await shot('host-08-quick-fix', { features: ['fix with opencode'], settle: 200,
        expect: 'broken.json is open with a red squiggle where a comma is missing; the quick fix menu is open next to it and lists "Fix with Agent Tower".' });
      await viaUi('agentTower.chat.fixWithOpenCode', () => entry.click());
    } else {
      await page.keyboard.press('Escape');
      await viaUi('agentTower.chat.fixWithOpenCode', () => call(`const r = new vscode.Range(arg.line, arg.ch, arg.line, arg.ch + 1);
        const a = (await vscode.commands.executeCommand("vscode.executeCodeActionProvider", vscode.Uri.file(arg.file), r)).find((x) => x.title === "Fix with Agent Tower");
        if (a) await vscode.commands.executeCommand(a.command.command, ...a.command.arguments); return !!a;`, { file: broken, line: d0.line, ch: d0.ch }));
    }
    f = await chatPage();
    const draft = f ? await until(() => f.evaluate(() => { const v = document.getElementById('input').value; return /Fix this problem in @broken\.json#L\d/.test(v) ? v : null; }), 15000) : null;
    const card = f ? await until(() => f.evaluate(() => { const n = document.querySelector('.att-chip.att-document .att-name'); return n && /^Problem: /.test(n.textContent) ? n.textContent : null; }), 15000) : null;
    check(!!draft && draft.startsWith('Keep this.\n\n') && !/Error at/.test(draft) && !!card, 'picking it puts "Fix this problem in" the place after the text already in the box of the chat tab in front, and the problem as a card above the box', { inWidget, draft, card });
    if (draft) await shot('host-09-fix-draft', { features: ['fix with opencode'], part: '#workbench\\.parts\\.editor',
      expect: 'The chat tab is in front; above its message box is a card "Problem: …" with a ×, and the box holds "Keep this.", a blank line, then "Fix this problem in @broken.json#L3". Nothing was sent.' });
    if (card) await f.click('.att-chip.att-document .att-remove');
    await setting('agentTower.chat.showFixActions', false);
    const none = await call(`const r = new vscode.Range(arg.line, arg.ch, arg.line, arg.ch + 1);
      const a = await vscode.commands.executeCommand("vscode.executeCodeActionProvider", vscode.Uri.file(arg.file), r); return (a || []).map((x) => x.title);`, { file: broken, line: d0.line, ch: d0.ch });
    check(!none.includes('Fix with Agent Tower'), 'with showFixActions off it is not offered', none);
    await setting('agentTower.chat.showFixActions', undefined);
  }
  if (f) await clearBox(f);
  /* broken.json's error would stay in the status bar's count of problems for the rest of the run. */
  await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputText && t.input.uri.toString() === vscode.Uri.file(arg).toString());
    await vscode.window.tabGroups.close(tabs); return true;`, broken).catch(() => {});
  fs.rmSync(broken, { force: true });

  // 11i. A process with the conversation's OPENCODE_SESSION_ID outside OpenCode shows as detached in the agent map, and
  // its Stop button ends it (Linux).
  if (process.platform === 'linux') {
    await front(`agenttowerchat-session:/${autoId}`);
    f = await chatPage();
    /* Whether process `pid` still runs; this test's own children are reaped as soon as they end. */
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; } };
    /* The rows of `kind` ('detached' or 'run') in the agent map's Background tasks table, which the pill and the view's
       Table switch show (lib/map-dialog.js): the item's key (its Stop's), its name and second line, and whether its
       Stop is enabled. */
    const rowsOf = (kind) => f.evaluate((k) => [...document.querySelectorAll('#mapView .mv-tables section[data-table="work"] tr.mv-row')].map((tr) => {
      const stop = tr.querySelector('.map-stop');
      const cell = (c) => ((tr.querySelector(`td.mv-col-${c}`) || {}).textContent || '').replace(/\u00a0/g, ' ');
      return { key: stop ? stop.dataset.key : '', text: `${cell('name')} ${cell('details')}`, stop: !!stop && !stop.disabled && stop.getAttribute('aria-disabled') !== 'true' };
    }).filter((r) => r.key.startsWith(`${k}:`)), kind);
    /* The cards of `kind` in the map's list, which a click on such a row shows beside the tables, as a click on its
       card does: work of these kinds has no details of its own. */
    const listed = (kind) => f.evaluate((k) => [...document.querySelectorAll(`#background .map-work .map-item[data-key^="${k}:"]`)]
      .map((it) => ({ key: it.dataset.key, text: it.querySelector('.map-card').textContent.replace(/\u00a0/g, ' ') })), kind);
    const closeSide = () => f.evaluate(() => { const x = document.querySelector('#background .map-close'); if (x) x.click(); });
    const stopRow = (key) => f.click(`#mapView .mv-tables .map-stop[data-key="${key}"]`);
    const child = spawn('sleep', ['287'], { detached: true, stdio: 'ignore', env: { ...process.env, OPENCODE_SESSION_ID: autoId } });
    child.unref();
    try {
      await ext('return api.test.rescanDetached();');
      const pill = await until(() => f.evaluate(() => { const b = document.getElementById('background'); return b && !b.hidden && /1 detached/.test(b.querySelector('summary').textContent) ? b.querySelector('summary').textContent : null; }), 15000);
      check(!!pill, 'the background pill counts the detached command', pill);
      const ringed = await until(async () => { const s = await ext('return api.test.snapshot(arg);', autoId); return s && s.activity === 'background' ? s : null; }, 5000);
      check(!!ringed && ringed.detached === 1, 'the conversation is in the background state once its turn is over', ringed);
      if (pill) await MAP_DIALOG.table(f);
      const rows = pill ? await until(async () => { const r = await rowsOf('detached'); return r.length ? r : null; }, 5000) : [];
      const mine = (rows || []).find((r) => /sleep 287/.test(r.text));
      check(!!mine && / left running · /.test(mine.text), "its row in the agent map's Background tasks table shows the command line and its kind, left running", rows);
      check(!!mine && mine.stop, 'and its Stop button is enabled', rows);
      const side = mine ? await MAP_DIALOG.pick(f, /sleep 287/) : '';
      const cards = side === 'list' ? await until(async () => { const r = await listed('detached'); return r.length ? r : null; }, 5000) : [];
      check((cards || []).some((r) => /sleep 287/.test(r.text) && r.text.includes(`detached · pid ${child.pid} · started `)),
        "a click on the row shows the map's list beside the tables, where its card shows the command line, the pid and when it started", { side, cards });
      if (pill) await shot('host-10-detached', { features: ['detached commands', 'agent map'], part: '#workbench\\.parts\\.editor',
        expect: 'An OpenCode chat tab with the agent map\'s tables in the conversation\'s place, the Table cell of the switch in the column of buttons at the right pressed: a table headed "Background tasks" with "1", its one row "sleep 287" with its kind and a small framed "Stop" at the row\'s right end. Beside the tables at the right, a pane with the map\'s list: the conversation\'s row, then under WORK LEFT RUNNING with a badge "1" a framed card with a green dot, "sleep 287" and the grey line "detached · pid <number> · started <time>, just now". No words of a row run into the next column, and neither line of the card starts or ends with a "·".' });
      await closeSide();
      if (mine && mine.stop) {
        await stopRow(mine.key);
        const ended = await until(() => (alive(child.pid) ? null : true), 10000);
        check(!!ended, "Stop in the command's row of the table ends the detached command", { pid: child.pid });
        const gone = await until(async () => ((await rowsOf('detached')).some((r) => r.key === mine.key) ? null : true), 15000);
        check(!!gone, 'and its row leaves the table, the map closing once nothing is left in it',
          await f.evaluate(() => ({ hidden: document.getElementById('background').hidden, open: document.getElementById('background').open })));
      }
    } finally {
      try { process.kill(child.pid, 'SIGTERM'); } catch (_) { /* gone */ }
      /* The picture again for the next look at the map, and the conversation in place of the view. */
      await MAP_DIALOG.leave(f).catch(() => {});
    }
    await sleep(500);
    await ext('return api.test.rescanDetached();');
    const cleared = await until(() => f.evaluate(() => { const b = document.getElementById('background'); return b.hidden || !/detached/.test(b.querySelector('summary').textContent) ? true : null; }), 15000);
    check(!!cleared, 'once the command has ended, the pill no longer counts it');
    const stopped = await until(async () => { const s = await ext('return api.test.snapshot(arg);', autoId); return s && s.activity === 'stopped' ? s : null; }, 5000);
    check(!!stopped, 'and the conversation is stopped again', stopped);

    // An `opencode run` stand-in: a process whose command line reads `opencode run …`.
    const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-run-'));
    fs.writeFileSync(path.join(runDir, 'run'), 'setTimeout(() => {}, 287000);\n');
    const runner = spawn(process.execPath, ['run', 'look', 'around'], { argv0: 'opencode', cwd: runDir, detached: true, stdio: 'ignore', env: { ...process.env, OPENCODE_SESSION_ID: autoId } });
    runner.unref();
    try {
      await ext('return api.test.rescanDetached();');
      const pill = await until(() => f.evaluate(() => { const b = document.getElementById('background'); return b && !b.hidden && /1 opencode run/.test(b.querySelector('summary').textContent) ? b.querySelector('summary').textContent : null; }), 15000);
      check(!!pill && !/detached/.test(pill), 'the background pill counts it as an opencode run', pill);
      if (pill) await MAP_DIALOG.table(f);
      const rows = pill ? await until(async () => { const r = await rowsOf('run'); return r.length ? r : null; }, 5000) : [];
      const mine = (rows || []).find((r) => /opencode run look around/.test(r.text));
      check(!!mine && /opencode run/.test(mine.text.replace('opencode run look around', '')) && mine.stop, 'its row in the Background tasks table has the command line, its kind, and a Stop button', rows);
      const side = mine ? await MAP_DIALOG.pick(f, /opencode run look around/) : '';
      const cards = side === 'list' ? await until(async () => { const r = await listed('run'); return r.length ? r : null; }, 5000) : [];
      check((cards || []).some((r) => /opencode run look around/.test(r.text) && r.text.includes(`opencode run · pid ${runner.pid} · started `)),
        "and a click on the row shows its card in the map's list with the pid and the start time", { side, cards });
      const ringed = await until(async () => { const s = await ext('return api.test.snapshot(arg);', autoId); return s && s.activity === 'background' ? s : null; }, 5000);
      check(!!ringed, 'the conversation is in the background state while the run lasts', ringed);
      if (pill) await shot('host-10b-opencode-run', { features: ['detached commands', 'opencode run', 'agent map'], part: '#workbench\\.parts\\.editor',
        expect: 'The agent map\'s tables in the conversation\'s place: a table headed "Background tasks" with "1", its one row "opencode run look around" with its kind and a small framed "Stop" at the row\'s right end. Beside them at the right, the map\'s list: under WORK LEFT RUNNING with a badge "1", one framed card with a green dot, "opencode run look around" and the grey line "opencode run · pid <number> · started <time>, just now". No words of a row run into the next column, and neither line of the card starts or ends with a "·".' });
      await closeSide();
      if (mine && mine.stop) {
        await stopRow(mine.key);
        const ended = await until(() => (alive(runner.pid) ? null : true), 10000);
        check(!!ended, "Stop in the run's row of the table ends the opencode run", { pid: runner.pid });
      }
    } finally {
      try { process.kill(runner.pid, 'SIGTERM'); } catch (_) { /* gone */ }
      await MAP_DIALOG.leave(f).catch(() => {});
    }
    await sleep(500);
    await ext('return api.test.rescanDetached();');
    const gone = await until(() => f.evaluate(() => { const b = document.getElementById('background'); return b.hidden || !/opencode run/.test(b.querySelector('summary').textContent) ? true : null; }), 15000);
    check(!!gone, 'once the run has ended, the pill no longer counts it');
    try { fs.rmSync(runDir, { recursive: true, force: true }); } catch (_) { /* left for the system */ }
  } else {
    note('detached commands are found through /proc, so only on Linux');
  }

  // 11k. On OpenCode 2, the effort chosen comes back after a model that lacks it, and stays when OpenCode starts again.
  await front(`agenttowerchat-session:/${autoId}`);
  f = await chatPage();
  const effortShown = f ? await f.evaluate(() => { const e = document.getElementById('effort'); return !!e && !e.hidden && [...e.options].some((o) => o.value === 'low'); }) : false;
  if (real && line >= 2 && effortShown) {
    const model = await call('return vscode.workspace.getConfiguration("agentTower.chat").get("model");');
    const exe = await call('return vscode.workspace.getConfiguration("agentTower.chat").get("opencode.path");');
    const xdg = path.join(out, 'xdg');
    /* The effort OpenCode records for the session (its /api session.list, with a private server). */
    const recorded = () => {
      const r = require('child_process').spawnSync(exe, ['api', 'session.list', '--standalone'], { encoding: 'utf8', timeout: 60000, maxBuffer: 32 << 20,
        env: { ...process.env, XDG_CONFIG_HOME: path.join(xdg, 'config'), XDG_DATA_HOME: path.join(xdg, 'data'), XDG_STATE_HOME: path.join(xdg, 'state'), XDG_CACHE_HOME: path.join(xdg, 'cache'), OPENCODE_DISABLE_AUTOUPDATE: '1' } });
      try { const row = JSON.parse(r.stdout).data.find((x) => x.id === autoId); return row && row.model ? row.model.variant : ''; } catch (_) { return ''; }
    };
    const effortNow = () => f.evaluate(() => document.getElementById('effort').value);
    const onModel = (id) => until(() => f.evaluate((m) => (document.getElementById('model').dataset.current === m ? true : null), id), 20000);
    await f.selectOption('#effort', 'low');
    await until(async () => ((await effortNow()) === 'low' ? true : null), 15000);
    await pickModel(f, HAIKU);
    await onModel(HAIKU);
    const onHaiku = await until(async () => ((await effortNow()) === 'default' ? 'default' : null), 15000) || await effortNow();
    await pickModel(f, model);
    await onModel(model);
    const back = await until(async () => ((await effortNow()) === 'low' ? 'low' : null), 15000) || await effortNow();
    const kept = await until(() => (recorded() === 'low' ? 'low' : null), 20000, 2000) || recorded();
    check(onHaiku === 'default' && back === 'low' && kept === 'low', 'the chosen effort comes back when the model offers it again, and OpenCode records it', { onHaiku, back, kept });
    await ext('return api.test.restartOpenCode();');
    await f.fill('#input', 'Reply with the single word AFTER and do not use any tool.');
    await sendWith(f, 'Enter');
    const afterRestart = { page: await effortNow(), recorded: recorded() };
    check(afterRestart.page === 'low' && afterRestart.recorded === 'low', 'after OpenCode restarts and a turn has run, both the page and OpenCode still have the effort at low', afterRestart);
  } else {
    note('keeping the effort across model changes needs OpenCode 2, so it is checked only against a real OpenCode 2');
  }

  // 11l. A message with only an image is sent, where the page takes images.
  const takesImages = f ? await f.evaluate(() => { const b = document.getElementById('attach'); return !b.hidden && b.dataset.images === 'true'; }) : false;
  if (takesImages) {
    if (real) {
      await pickModel(f, HAIKU);
      await until(() => f.evaluate((m) => (document.getElementById('model').dataset.current === m ? true : null), HAIKU), 20000);
    }
    await clearBox(f);
    await f.evaluate((b64) => {
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const dt = new DataTransfer();
      dt.items.add(new File([bytes], 'square.png', { type: 'image/png' }));
      const box = document.getElementById('input');
      box.focus();
      box.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, bluePng());
    const lit = await until(() => f.evaluate(() => (document.querySelectorAll('#attachments .att-image').length === 1 && !document.getElementById('send').classList.contains('empty') ? true : null)), 10000);
    check(!!lit, 'with an image and no text, the send button is lit');
    const went = await sendWith(f, 'Enter');
    const chips = await f.evaluate(() => { const u = [...document.querySelectorAll('#log .msg.user')].pop(); return u ? u.querySelector('.user-att').textContent : ''; });
    /* Only with a real OpenCode does the sent message show that it had an image. */
    check(!!went && (!real || /Image/.test(chips)), `Enter sends the image alone${real ? ', and the message shows it had one' : ''}`, { went: !!went, chips });
  } else {
    note('this backend takes no images, so the image-only message is not sent here');
  }

  // 11j. With no chat tab open, Cmd+Esc in an editor starts a conversation and focuses its box.
  await call(`const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.viewType === "agentTower.chat.chat");
    await vscode.window.tabGroups.close(tabs); return true;`);
  await until(async () => ((await chatUris()).length === 0 ? true : null), 15000);
  await openFile(notes, { beside: false, keep: false });
  /* The window in front, as the window a user presses the key in is: Playwright has every page it drives say it has the
     focus, but a webview's frames run apart and get the focus only in the system's focused window, which this one may
     not be with the screen locked or another VS Code window in front (two runs on one Mac), and then the new page's
     box could not take it whatever the page did. */
  await page.bringToFront().catch(() => {});
  await sleep(500);
  await viaUi('agentTower.chat.focusInput', () => press(FOCUS_KEY, 'agentTower.chat.focusInput'));
  const started = await until(async () => ((await chatUris()).length === 1 && await focusedBox() ? true : null), 30000);
  const where = started ? undefined : await page.evaluate(() => { const a = document.activeElement; return { window: document.hasFocus(), active: a ? `${a.tagName}.${String(a.className).slice(0, 80)}` : null }; }).catch(() => null);
  check(!!started, 'with no chat tab open, it starts a conversation and focuses its message box', where);

  // 11m. With agentTower.chat.opencode.askPermissions off, OpenCode runs under its own permission rules, so the mode
  //      pill of a tab already open offers Bypass permissions in place of Ask before edits and Edit automatically.
  f = await chatPage();
  const pill = () => f.evaluate(() => { const s = document.getElementById('mode'); return s && !s.hidden ? [...s.options].map((o) => o.textContent) : null; });
  await setting('agentTower.chat.opencode.askPermissions', false);
  const bypass = await until(async () => { const m = await pill(); return m && m[0] === 'Bypass permissions' && !m.includes('Ask before edits') && !m.includes('Edit automatically') ? m : null; }, 20000);
  check(!!bypass, 'with askPermissions off, the open tab\'s mode pill offers Bypass permissions instead of Ask before edits and Edit automatically', bypass || await pill());
  const tips = await f.evaluate(() => { const s = document.getElementById('mode'); return s ? { pill: s.title, option: (s.options[0] || {}).title || '' } : null; });
  const unasked = "OpenCode's own permission rules apply; by default, its build agent runs tools without asking";
  check(!!tips && tips.pill === `${unasked} (Shift+Tab)` && tips.option === unasked,
    "the pill's hover text and the hover text of its Bypass permissions entry say OpenCode's own rules apply and its build agent runs tools unasked by default", tips);
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  await shot('host-11-bypass-permissions', { features: ['bypass permissions'], part: '#workbench\\.parts\\.editor',
    expect: 'An empty conversation; in the row under the message box, the mode pill near the right reads "Bypass permissions", cut short with an ellipsis (such as "Bypass perm…") where the chat is too narrow; the row does not wrap. No error notice.' });
  await setting('agentTower.chat.opencode.askPermissions', undefined);
  const asks = await until(async () => { const m = await pill(); return m && m[0] === 'Ask before edits' && m[1] === 'Edit automatically' ? m : null; }, 20000);
  check(!!asks, 'and with askPermissions back on, the pill offers Ask before edits and Edit automatically', asks || await pill());
  /* The setting restarts OpenCode each time; the next step needs it running. */
  await until(async () => ((await ext('return api.test.backendInfo();').catch(() => null)) ? true : null), 30000);
  void ID;
}

/* The step, and after it, whether it ran to its end or stopped at a failure, the text editors it opened are closed: a
   chat page whose editor in front is one of them takes that file as what goes with its next message, ahead of its
   words, which a later step's stand-in program then does not read as the turn it names. */
async function run(ctx) {
  try {
    await steps(ctx);
  } finally {
    const opened = ['codeword.txt', 'notes.txt'].map((n) => path.join(ctx.folder, n));
    const left = await ctx.call(`const named = (t) => t.input instanceof vscode.TabInputText && arg.some((p) => t.input.uri.fsPath.toLowerCase() === p.toLowerCase());
      await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter(named));
      return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter(named).length;`, opened).catch((e) => String(e && e.message));
    ctx.check(left === 0, 'at its end the text editors the step opened, codeword.txt and notes.txt, are closed', left);
  }
}

module.exports = { run };
