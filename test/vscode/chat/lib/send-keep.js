// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's side of sending a message, the part the three chat pages share, tested on a Codex page (step
 * cx-send-keep) and an OpenCode page (step send-keep) whose conversations run in the conversation host, for
 * test/vscode/chat/run.js: the message kept by the window until the host has it (src/agent-host/remote.js outbox), and
 * the save of the edited files before it is sent, which the window waits for at most SAVE_MS
 * (chat/src/ui/chat-panel.js saveFirst()). Each step runs in a window of its own on the run's home, with agentTower.chat.runInBackground on;
 * Codex runs on the stand-in app-server (test/fake-codex/conv.js, with release-file.js letting the step release its
 * held turn through a file), OpenCode on the fake backend, whose turn the step releases through a file the same way
 * (chat/test/vscode/fake-backend.js AGENT_TOWER_CHAT_FAKE_RELEASE, in the window's OpenCode environment).
 *
 *   SK1  the window's conversations run in the host;
 *   SK2  a turn starts and keeps running, held until the step releases it, and a message sent meanwhile shows Queued;
 *   SK3  after its tab is closed and opened again, and after the window reloads, the message still shows Queued;
 *   SK4  once the turn ends the message is answered exactly once;
 *   SK5  while saving the edited files hangs (an edited file whose file system never finishes writing it, HANG), a
 *        message is still answered exactly once;
 *   SK6  a message sent while the save hangs, so that it has not reached the host yet, and the conversation's tab
 *        closed at once: the window keeps it, and once the tab opens again it is answered exactly once;
 *   SK7  a message sent while the save takes a few seconds, and the window reloaded at once (a reload waits for the
 *        saves under way, so this one ends): the reloaded window sends the kept message, the old window's send may
 *        still reach the host while it closes, and the message is answered exactly once.
 * A message counts as answered exactly once when the page shows it a single time with a reply after it: what the reply
 * says depends on what went with the message, such as the file the user's editor has open.
 *
 * The window, its host and the file system are gone at the end, the edited file put back. Words are made up.
 */
const fs = require('fs');
const path = require('path');
const { hostProcesses, stopHostFirstOnWindows } = require('./agent-host');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const RELEASE_FILE = path.join(ROOT, 'test', 'fake-codex', 'release-file.js');
const EDITOR = '#workbench\\.parts\\.editor';
/* The words of each part of the step, as each page's agent answers them: Codex's stand-in answers "Done: <words>", the
   fake backend "Reply with only the word <word>." with the word, and waits as told. `first` is a turn that runs until
   released: OpenCode's waits at most 90 seconds, ended sooner by the release file. Each `<part>` names words the page
   shows twice once the message is answered: in the message and in its reply. */
const WORDS = {
  codex: { first: 'hold', queued: 'Keep check queued behind the turn', saved: 'Keep check sent while saving hangs', closed: 'Keep check sent as its tab closes',
    reloaded: 'Keep check sent as the window reloads' },
  opencode: { first: 'Wait 90 seconds, then reply with only the word keepfirst.', queued: 'keepqueued', saved: 'keepsaved', closed: 'keepclosed', reloaded: 'keepreload' },
};
const MESSAGE = { codex: (w) => w, opencode: (w) => `Reply with only the word ${w}.` };
/* How long the turn of `first` may still run once it was released, and the queued message's turn after it. On both
   pages it ends as soon as it is released (the fake backend reads its release file every 100 ms, as Codex's stand-in
   does), so both share one bound. */
const FIRST_ENDS_MS = { codex: 30000, opencode: 30000 };

/* In the page: its status, its queued rows, how many of its messages hold `w`, and how many replies come after the
   last of them. */
function readPage(w) {
  const text = (r) => r.innerText.replace(/\s+/g, ' ').trim();
  const rows = [...document.querySelectorAll('#log .msg')].filter((r) => !r.classList.contains('queued-msg'));
  const mine = rows.filter((r) => r.classList.contains('user') && text(r).includes(w));
  const at = mine.length ? rows.indexOf(mine[mine.length - 1]) : -1;
  const replies = at < 0 ? 0 : rows.slice(at + 1).filter((r) => r.classList.contains('reply')).length;
  return { status: document.body.dataset.status || '', queued: [...document.querySelectorAll('#queued .queued-msg')].map(text), users: mine.length, replies };
}

/* The lines of the window's chat logs, every log folder of its user data: the window logs a message it sends again
   from what an earlier tab or window kept (remote.js send()). */
function chatLogLines(user) {
  const out = [];
  const walk = (dir, depth) => {
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const d of names) {
      const p = path.join(dir, d.name);
      if (d.isDirectory() && depth < 6) walk(p, depth + 1);
      else if (d.isFile() && d.name === 'Agent Tower Chat.log') { try { out.push(...fs.readFileSync(p, 'utf8').split('\n').filter(Boolean)); } catch (_) { /* not read */ } }
    }
  };
  walk(path.join(user, 'logs'), 0);
  return out;
}
/* The window sends the messages a closed tab or window kept (chat/index.js resendUnsent()). */
const RESENT = /sending \d+ message\(s\) kept for /;
/* In a window's extension host: an edited file whose save hangs, as on a file system that stops answering. The file
   system `keephang:` holds it. With 'forever' its writes do not finish until released, with a number of ms they take
   that long, and 'release' finishes the writes that wait, puts the file back and closes its tab. Each call but
   'release' edits it. */
const HANG = `const g = globalThis.__keepHang || (globalThis.__keepHang = { ms: 0, waiting: [], sub: null });
  if (!g.sub) {
    const changed = new vscode.EventEmitter();
    g.sub = vscode.workspace.registerFileSystemProvider('keephang', { onDidChangeFile: changed.event, watch: () => ({ dispose() {} }),
      stat: () => ({ type: vscode.FileType.File, ctime: 0, mtime: 0, size: 0 }), readDirectory: () => [], createDirectory: () => {},
      readFile: () => new Uint8Array(), delete: () => {}, rename: () => {},
      writeFile: () => new Promise((resolve) => { if (!g.ms) { resolve(); return; } g.waiting.push(resolve); if (g.ms > 0) setTimeout(resolve, g.ms); }) }, { isCaseSensitive: true });
  }
  const d = await vscode.workspace.openTextDocument(vscode.Uri.parse('keephang:/notes.txt'));
  if (arg === 'release') {
    g.ms = 0;
    for (const r of g.waiting.splice(0)) r();
    if (d.isDirty) { await vscode.window.showTextDocument(d, { preview: false, preserveFocus: true }); await vscode.commands.executeCommand('workbench.action.files.revert'); }
    const tabs = vscode.window.tabGroups.all.flatMap((x) => x.tabs).filter((x) => x.input && x.input.uri && x.input.uri.scheme === 'keephang');
    if (tabs.length) await vscode.window.tabGroups.close(tabs);
    return d.isDirty;
  }
  g.ms = arg === 'forever' ? -1 : Number(arg) || -1;
  const ed = await vscode.window.showTextDocument(d, { preview: false, preserveFocus: true });
  await ed.edit((b) => b.insert(new vscode.Position(0, 0), 'keep check edit\\n'));
  return d.isDirty;`;

/* t: { check, shot, until, sleep, frameWith, second, root, home, folder, out }; `engine` 'codex' or 'opencode'. */
async function run(t, engine) {
  const { check, until, sleep } = t;
  const label = engine === 'codex' ? 'cx-send-keep' : 'send-keep';
  const W = WORDS[engine];
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const base = path.join(t.home, '.agent-tower');
  const d = dirs(base);
  /* No host of an earlier step on this home. */
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  for (const f of [d.stopped]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* none */ } }

  const name = engine === 'codex' ? 'skc' : 'sko';
  const user = path.join(t.root, `user-${name}`);
  const codexLog = path.join(t.root, `${name}-codex.jsonl`);
  const state = path.join(t.root, `${name}-codex-state.json`);
  const release = path.join(t.root, `${name}-release`);
  const settings = engine === 'codex' ? { 'agentTower.chat.runInBackground': true, 'agentTower.chat.engine': 'codex',
    'agentTower.chat.codex.channels': [{ name: 'Codex stand-in', program: process.execPath, args: [FAKE_CODEX],
      env: { FAKE_CODEX_LOG: codexLog, FAKE_CODEX_EXTRA: RELEASE_FILE, FAKE_CONV_STATE: state, FAKE_CODEX_RELEASE: release } }] }
    : { 'agentTower.chat.runInBackground': true, 'agentTower.chat.opencode.environment': { AGENT_TOWER_CHAT_FAKE_RELEASE: release } };
  const w = await t.second(settings, name);
  const reloaded = async () => { await w.reload(); return until(() => w.ext('return !!(api && api.test);').catch(() => false), 60000); };
  const tabs = () => w.call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => x.input.uri.path.split("/")[1]);`).catch(() => []);
  const closeTabs = (ids) => w.call('const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1])); if (t.length) await vscode.window.tabGroups.close(t); return t.length;', ids).catch(() => 0);
  const openConv = (id) => w.call('await vscode.commands.executeCommand("agentTower.chat.openConversation", arg); return true;', id).catch(() => false);
  const page = (id, ms = 30000) => t.frameWith(w.page, '#input', ms, id);
  /* Brings the conversation's tab to the front, found by the id it opened with or by the conversation's own id; opens
     it from the conversation's id when no tab has it. */
  const front = async () => {
    const there = await w.call(`const t = vscode.window.tabGroups.all.flatMap((g) => g.tabs).find((x) => x.input instanceof vscode.TabInputCustom && arg.includes(x.input.uri.path.split("/")[1]));
      if (t) await vscode.commands.executeCommand("vscode.openWith", t.input.uri, "agentTower.chat.chat", { viewColumn: t.group.viewColumn, preview: false }); return !!t;`, [start, id].filter(Boolean)).catch(() => false);
    if (!there && id) await openConv(id);
  };
  const look = async (id, words) => { const f = await page(id, 3000).catch(() => null); return f ? f.evaluate(readPage, words).catch(() => null) : null; };
  const say = async (id, words) => {
    for (let k = 0; k < 2; k++) {
      await front();
      const f = await page(id);
      const ready = f ? await until(() => f.evaluate(() => { const i = document.getElementById('input'); return !!i && !i.disabled && !i.readOnly || null; }).catch(() => null), 20000) : null;
      if (!ready) continue;
      try { await f.fill('#input', words, { timeout: 10000 }); await f.press('#input', 'Enter'); return f; } catch (_) { await sleep(1000); }
    }
    return null;
  };
  /* Waits until the page of `id` is idle with a reply to `words`, then reads it again two seconds later: `ok` when it
     still holds `words` in exactly one message with a reply after it, and `page` what it showed. */
  const answeredOnce = (id, words, ms) => until(async () => { const s = await look(id, words); return s && s.status === 'idle' && s.replies >= 1 ? s : null; }, ms, 300)
    .then(async (s) => { if (!s) return { ok: false, page: await look(id, words) }; await sleep(2000); const again = await look(id, words); return { ok: !!again && again.users === 1 && again.replies >= 1, page: again }; });
  /* The end of the page's log, for a check that fails. */
  const logTail = async (id) => { const f = await page(id, 3000).catch(() => null); return f ? f.evaluate(() => { const l = document.getElementById('log'); return l ? l.innerText.slice(-600) : ''; }).catch(() => '') : ''; };
  const queuedNow = async (id) => { const s = await look(id, W.queued); return s && s.queued.some((q) => q.includes(W.queued)) ? s : null; };
  /* An edited file whose save hangs (HANG): 'forever', a number of ms, or 'release'. */
  const hangSave = (how) => w.call(HANG, how).catch(() => null);
  const resent = () => chatLogLines(user).filter((l) => RESENT.test(l)).length;
  /* The window's log lines that say a message on its way was kept by an earlier tab or window (remote.js send()). */
  const labelled = () => chatLogLines(user).filter((l) => l.includes('(kept by an earlier tab or window)')).length;
  let id = '';
  let start = '';
  try {
    // SK1.
    if (!check(await w.ext('return api.test.usesHost();').catch(() => null) === true, `${label}: the window runs its conversations in the conversation host`)) return;

    // SK2. A turn that does not end yet, and a message queued behind it.
    const known = (await tabs()) || [];
    await w.call(engine === 'codex' ? 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");'
      : 'await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
    start = await until(async () => ((await tabs()) || []).find((x) => !known.includes(x)) || null, 20000) || '';
    const f0 = start ? await page(start) : null;
    if (f0) { await f0.fill('#input', W.first); await f0.press('#input', 'Enter'); }
    /* A Codex page's first message starts a conversation that takes over the page, and the page then carries that
       conversation's id (lib/cx-firstsend.js). */
    id = f0 ? (engine === 'codex' ? await until(async () => { const x = await f0.evaluate(() => document.body.dataset.conversation || '').catch(() => ''); return x && x !== start ? x : null; }, 30000) || start : start) : '';
    const working = !!id && !!(await until(async () => { const s = await look(id, W.queued); return s && s.status === 'working' ? s : null; }, 30000, 300));
    if (!check(working, `${label}: a conversation has a turn running`, { start, id })) return;
    await say(id, MESSAGE[engine](W.queued));
    check(!!await until(() => queuedNow(id), 20000, 300), `${label}: a message sent while the turn runs shows Queued`, await look(id, W.queued));

    // SK3.
    await closeTabs([start, id]);
    await sleep(1500);
    await openConv(id);
    await page(id);
    check(!!await until(() => queuedNow(id), 20000, 300), `${label}: after its tab is closed and opened again the message still shows Queued`, await look(id, W.queued));
    await reloaded();
    await front();
    await page(id, 60000);
    check(!!await until(() => queuedNow(id), 30000, 300), `${label}: after the window reloads the message still shows Queued`, await look(id, W.queued));
    await w.page.mouse.move(2, 450);
    const picture = { on: w.page, part: EDITOR, features: [label],
      expect: `A ${engine === 'codex' ? 'Codex' : 'OpenCode'} chat tab after the window reloaded, its turn still running: at the end of the log the message "${MESSAGE[engine](W.queued)}" in a dashed box marked Queued, over the message box.` };
    if (engine === 'codex') await t.shot('sk1-codex-queued', picture); else await t.shot('sk1-opencode-queued', picture);

    // SK4.
    fs.writeFileSync(release, '1');
    const q = await answeredOnce(id, W.queued, FIRST_ENDS_MS[engine]);
    check(q.ok, `${label}: once the turn ends the queued message is answered exactly once`, q.page);

    // SK5.
    check(await hangSave('forever') === true, `${label}: an edited file's save hangs`);
    const at5 = Date.now();
    const label5 = labelled();
    await say(id, MESSAGE[engine](W.saved));
    const s5 = await answeredOnce(id, W.saved, 45000);
    check(s5.ok, `${label}: while saving the edited files hangs, the message is still answered exactly once`, { ms: Date.now() - at5, page: s5.page });
    check(labelled() === label5, `${label}: the window's log has no line saying an earlier tab or window kept a message from this page`, { lines: labelled() - label5 });

    // SK6. Sent with the save hanging, its tab closed at once and opened again.
    const kept6 = resent();
    const label6 = labelled();
    await hangSave('forever');
    await say(id, MESSAGE[engine](W.closed));
    await sleep(1000);
    await closeTabs([start, id]);
    await sleep(1500);
    await openConv(id);
    await page(id);
    const s6 = await answeredOnce(id, W.closed, 40000);
    const again6 = resent() - kept6;
    check(labelled() > label6, `${label}: the window's log says the message it sends again was kept by an earlier tab`, { lines: labelled() - label6 });
    check(s6.ok && again6 >= 1, `${label}: a message whose tab closed before the host had it is kept by the window, and answered once`,
      { page: s6.page, sentAgain: again6, log: await logTail(id), sends: chatLogLines(user).filter((l) => /sending |message [0-9a-f]+:/.test(l)).slice(-12) });

    // SK7. The same, the window reloaded.
    /* A reload waits for the saves under way to finish, and this save takes a few seconds. */
    const kept7 = resent();
    await hangSave('release');
    await hangSave(5000);
    await say(id, MESSAGE[engine](W.reloaded));
    await sleep(500);
    await reloaded();
    await front();
    await page(id, 60000);
    const s7 = await answeredOnce(id, W.reloaded, 60000);
    const again7 = resent() - kept7;
    check(s7.ok && again7 >= 1, `${label}: a message sent just before the window reloads is sent again by the reloaded window, and answered once`,
      { page: s7.page, sentAgain: again7, log: await logTail(id), sends: chatLogLines(user).filter((l) => /sending |message [0-9a-f]+:/.test(l)).slice(-12) });
  } finally {
    await hangSave('release');
    if (w && w.page) await w.page.screenshot({ path: path.join(t.out, `${label}-last.png`) }).catch(() => {});
    if (engine === 'codex') { try { fs.copyFileSync(codexLog, path.join(t.out, `${label}-codex.jsonl`)); } catch (_) { /* none */ } }
    try { fs.writeFileSync(path.join(t.out, `${label}-chat.log`), `${chatLogLines(user).join('\n')}\n`); } catch (_) { /* none */ }
    try { fs.copyFileSync(path.join(d.run, 'host.log'), path.join(t.out, `${label}-host.log`)); } catch (_) { /* none */ }
    if (id || start) await closeTabs([start, id]);
    await stopHostFirstOnWindows({ askHost, d, base, until });
    await w.close().catch(() => {});
    await askHost('stop', { d }).catch(() => null);
    await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
  }
}

module.exports = { run, readPage, HANG };
