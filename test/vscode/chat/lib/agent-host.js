// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations in the conversation host (agentTower.chat.runInBackground, src/agent-host/), on the fake backend, which
 * then runs in the host. The rest of the run has the setting off, so this step turns it on and reloads. A conversation
 * stops at a permission request and the window reloads: the request is still open afterwards and answering it ends the
 * turn. A question answered in the page still has its answer picked after the next reload, the page drawn again from
 * the events the host kept. A reply that streams for several seconds is under way when the window reloads again: afterwards the page has it
 * whole, each word once. Through both reloads one host process runs, and it holds the conversation once; the session
 * list has one row of it and the host's state file one entry. Restart Background Process with nothing busy asks nothing;
 * another host process takes over and the open page goes on with it, and Show Logs brings in the host's lines for the
 * message the page sent it, its length and not its words, and when the conversation took it. Restarted while a turn runs
 * with a message held behind it, the command asks first, and afterwards the page shows nothing Queued and its message
 * box holds that message's words again, this backend's program having stopped with the host; a message sent then is
 * answered by the new host. With the conversation's tab closed, after a
 * reload the same host still holds it once with no window on it, and the list still has one row of it besides Recently
 * closed. Last, Stop Background Conversations asks, names the conversation, and stops the host, and the window starts
 * no other by itself; nor does another window on the same home, opened and reloaded since, until a message sent there
 * starts it. A third window, Agent Tower installed into it after the other two and then made a build of its own, has
 * the host hand over to that build, and this window, reloaded since, leaves the host there; a conversation started in it
 * then is answered by that host. The setting goes back off.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FIRST = 'Hello there, please fix the failing test';
const WORDS = Array.from({ length: 24 }, (_, i) => `w${i + 1}`);
const SLOW = `Slowly: ${WORDS.join(' ')}`;
const ASK = 'Use the question tool to ask me whether I prefer red or blue (two options).';
const EDITOR = '#workbench\\.parts\\.editor';
/* The message held behind a turn as Restart Background Process restarts the host (H3b3): one of the fake backend's
   prompts, which waits for the turn before it as a model's message does (a "Say: " one is answered at once). */
const RESTART_HELD = 'Wait 1 seconds, then reply with only the word backinbox.';

/* The processes that run src/agent-host/main.js for the folder `base`: [{ pid, args }]. */
function hostProcesses(base) {
  let lines = [];
  if (process.platform === 'win32') {
    const r = cp.spawnSync('powershell', ['-NoProfile', '-Command',
      "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*main.js*' } | ForEach-Object { \"$($_.ProcessId) $($_.CommandLine)\" }"], { encoding: 'utf8', windowsHide: true });
    lines = String(r.stdout || '').split(/\r?\n/);
  } else {
    /* -ww: without a terminal ps cuts each line at 80 columns, before the folder. */
    lines = String(cp.spawnSync('ps', ['-A', '-ww', '-o', 'pid=,args='], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout || '').split('\n');
  }
  return lines.map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter((m) => m && /agent-host[\\/]+main\.js/.test(m[2]) && m[2].includes(base)).map((m) => ({ pid: Number(m[1]), args: m[2] }));
}

/* The lines of the host's log `file` from byte `from` on, each { at, pid, text }. */
function hostLines(file, from) {
  let s = '';
  try { const b = fs.readFileSync(file); s = b.subarray(Math.min(from, b.length)).toString('utf8'); } catch (_) { s = ''; }
  return s.split('\n').map((l) => /^(\S+Z) \[(\d+)\] (.*)$/.exec(l)).filter(Boolean).map((m) => ({ at: Date.parse(m[1]), pid: Number(m[2]), text: m[3] }));
}

/*
 * The host that runs for the folder `base` once it runs alone, as the one that took over gives it: the one process
 * hostProcesses() lists, not one of `not` (a pid or pids), that `ok(proc)` takes, and the latest to say in the host's
 * log (from byte `from` on) that it listens on the host's entry ("listening on ..."). After a host was killed,
 * restarted or handed over, each window that finds none answering may start one: the one that gets the entry stays and
 * the others exit a moment on ("another conversation host answers already"), one of them perhaps after it took the
 * earlier host's stale lock, and for that moment it may be the only one listed. [proc] or null, for until().
 */
function soleHost(base, { not = [], ok = () => true, from = 0 } = {}) {
  const now = hostProcesses(base);
  if (now.length !== 1 || [].concat(not).includes(now[0].pid) || !ok(now[0])) return null;
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const listening = hostLines(path.join(dirs(base).run, 'host.log'), from).filter((l) => /^listening on /.test(l.text));
  const last = listening[listening.length - 1];
  return last && last.pid === now[0].pid ? now : null;
}

/* The processes whose command line holds `word`: [{ pid, args }]. On Windows they are read from Win32_Process, as
   hostProcesses() reads them: a ps there, Git's, lists only the processes of its own runtime. The word reaches
   PowerShell through its environment, so that its own command line does not hold it. */
function processesWith(word) {
  let lines = [];
  if (process.platform === 'win32') {
    const r = cp.spawnSync('powershell', ['-NoProfile', '-Command',
      'Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:AT_PROCESS_WORD) } | ForEach-Object { "$($_.ProcessId) $($_.CommandLine)" }'],
    { encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, env: { ...process.env, AT_PROCESS_WORD: String(word) } });
    lines = String(r.stdout || '').split(/\r?\n/);
  } else {
    lines = String(cp.spawnSync('ps', ['-A', '-ww', '-o', 'pid=,args='], { encoding: 'utf8', maxBuffer: 64 << 20 }).stdout || '').split('\n');
  }
  return lines.map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter((m) => m && m[2].includes(String(word))).map((m) => ({ pid: Number(m[1]), args: m[2] }));
}

/* The build a host process runs, read from the copy its main.js is in (src/agent-host/install.js): { build, installed },
   `installed` the install stamp in the copy's manifest. */
function copyOf(proc) {
  const m = /([^\s"]*[\\/]host[\\/][^\\/\s"]+-([0-9a-f]{12}))[\\/]+src[\\/]+agent-host[\\/]+main\.js/.exec(proc ? proc.args : '');
  if (!m) return { build: '', installed: 0 };
  return { build: m[2], installed: require(path.join(ROOT, 'src', 'build-order.js')).buildOrder(m[1]).installed };
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, home, chatUris, front, second? } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, home, chatUris, front, second } = t;
  const { setting } = require('./window').helpers(call);
  const { dirs } = require(path.join(ROOT, 'src', 'agent-host', 'dirs.js'));
  const { askHost } = require(path.join(ROOT, 'src', 'agent-host', 'remote.js'));
  const { readClaim } = require(path.join(ROOT, 'src', 'agent-host', 'handoff.js'));
  const base = path.join(home, '.agent-tower');
  const d = dirs(base);
  const inFront = () => call('const t = vscode.window.tabGroups.activeTabGroup.activeTab; return t && t.input instanceof vscode.TabInputCustom ? t.input.uri.path.split("/")[1] : "";');
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const pageOf = async (id) => {
    await until(async () => ((await chatUris()) || []).includes(`agenttowerchat-session:/${id}`) || null, 30000);
    await front(`agenttowerchat-session:/${id}`);
    /* The page of `id` itself: an earlier step's chat tab may be in front of the other editor group, and its page may
       load before this one after a reload. */
    return frameWith(page, '#input', 30000, id);
  };
  const held = async (id) => {
    const list = (await askHost('conversations', { d }).catch(() => null)) || [];
    return list.filter((c) => c.id === id);
  };
  /* The entries of `id` in the state file of the host that runs, which the windows' lists read. */
  const { readStates } = require(path.join(ROOT, 'src', 'agent-host', 'state.js'));
  const stated = (id) => {
    const live = (readStates(d.instances) || []).find((s) => s && s.pid > 0 && hostProcesses(base).some((h) => h.pid === s.pid));
    return live ? Object.values(live.conversations || {}).filter((c) => c && c.id === id).length : 0;
  };
  /* The session list's rows of `id`, apart from Recently closed: { rows, closed }, once the list has read them. */
  const list = require('./session-list').create({ page, call, until, sleep });
  const rowsOf = async (id, want) => {
    await list.show();
    const got = await list.wait((r) => r.filter((x) => x.id === id && x.section !== 'closed').length === want, 20000) || await list.rows().catch(() => []);
    return { rows: got.filter((x) => x.id === id && x.section !== 'closed').length, closed: got.filter((x) => x.id === id && x.section === 'closed').length };
  };

  // H1. The setting on, after a reload.
  await setting('agentTower.chat.runInBackground', true);
  await reloaded();
  check(await ext('return api.test.usesHost();') === true, 'with agentTower.chat.runInBackground on, after a reload the chat pages use the conversation host');

  // H2. A conversation stops at a permission request, and the window reloads.
  const known = (await chatUris()) || [];
  await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const id = await until(async () => { const x = await inFront(); return x && !known.includes(`agenttowerchat-session:/${x}`) ? x : null; }, 15000) || '';
  let f = id ? await frameWith(page, '#input', 30000, id) : null;
  check(!!id && !!f, 'a new conversation opens in a chat tab', id);
  if (!id || !f) { await setting('agentTower.chat.runInBackground', false); await reloaded(); return; }
  await f.fill('#input', FIRST);
  await f.press('#input', 'Enter');
  check(!!await until(() => f.$('button[data-decision="allowOnce"]'), 30000), 'its turn stops at a permission request');
  const hosts = hostProcesses(base);
  check(hosts.length === 1, 'one conversation host runs, apart from VS Code', hosts);
  await reloaded();
  f = await pageOf(id);
  const open = f ? await until(() => f.$('#log .permission:not(.settled) button[data-decision="allowOnce"]'), 30000) : null;
  check(!!open, 'after a reload the permission request is still open on the restored page: the turn did not stop with the window');
  const after = hostProcesses(base);
  check(after.length === 1 && hosts.length === 1 && after[0].pid === hosts[0].pid, 'the same host process runs after the reload, and no other', { before: hosts, after });
  const once = await held(id);
  check(once.length === 1 && once[0].state === 'waiting' && once[0].attached === 1, 'the host holds the conversation once, waiting, shown in one window', once);
  const listed = await rowsOf(id, 1);
  check(listed.rows === 1 && stated(id) === 1, 'after the reload the session list has one row of it, and the host\'s state file one entry', { listed, stated: stated(id) });
  if (open) await open.click();
  const answered = f ? await until(() => f.evaluate(() => document.body.dataset.status === 'idle' && !document.querySelector('#log .permission:not(.settled)') || null), 30000) : null;
  check(!!answered, 'answering it there ends the turn');

  // H2b. A question answered in the page, and the window reloads: the page drawn again from the events the host kept
  //      has the answer picked on the question's card.
  if (f) {
    await f.fill('#input', ASK);
    await f.press('#input', 'Enter');
  }
  const form = f ? await until(() => f.$('#log .question:not(.settled) input[type="radio"]'), 30000) : null;
  check(!!form, "the question tool's form shows in the page");
  if (form) {
    await f.evaluate(() => {
      const card = [...document.querySelectorAll('#log .question:not(.settled)')].pop();
      const blue = [...card.querySelectorAll('label.q-option')].find((l) => /blue/i.test(l.textContent));
      if (blue) blue.querySelector('input').click();
      card.querySelector('.q-submit').click();
    });
  }
  /* The choices checked on each answered question's card, once the turn has ended. */
  const pickedOf = (g) => until(() => g.evaluate(() => {
    const cards = [...document.querySelectorAll('#log .question.settled.decision-answered')];
    return document.body.dataset.status === 'idle' && cards.length ? cards.map((q) => [...q.querySelectorAll('input:checked')].map((i) => i.value)) : null;
  }), 30000);
  const pickedBefore = form ? await pickedOf(f) : null;
  check(JSON.stringify(pickedBefore) === '[["Blue"]]', 'answered, its card has Blue picked', pickedBefore);
  await reloaded();
  f = await pageOf(id);
  const pickedAfter = f ? await pickedOf(f) : null;
  check(JSON.stringify(pickedAfter) === '[["Blue"]]', 'after a reload, with the host keeping the conversation, the answered question\'s card still has the answer picked',
    { before: pickedBefore, after: pickedAfter });
  if (f) await f.evaluate(() => { const q = [...document.querySelectorAll('#log .question.settled')].pop(); if (q) q.scrollIntoView({ block: 'center' }); });
  await page.mouse.move(2, 450);
  await shot('ah0-question-reload', { part: EDITOR, features: ['background conversations', 'reload', 'question answered'],
    expect: 'The chat tab in front, after a reload. In its log, the question "Do you prefer red or blue?": its time line with a start and an end time, "Question" alone and, at the right, "Answered" with a chevron, then its box with the question once and "Blue" picked (a filled radio button). Below it the reply "Blue". No error notice.' });

  // H3. A reply under way when the window reloads comes back whole.
  await f.fill('#input', SLOW);
  await f.press('#input', 'Enter');
  check(!!await until(() => f.evaluate(() => /\bw2\b/.test(document.getElementById('log').textContent) || null), 20000), 'a reply starts streaming word by word');
  await reloaded();
  f = await pageOf(id);
  /* A reply's text without the line of its time and figures above it, which ends with the model's name. */
  const whole = f ? await until(() => f.evaluate((last) => {
    const replies = [...document.querySelectorAll('#log .msg.reply')].map((r) => { const c = r.cloneNode(true); c.querySelectorAll('.meta').forEach((m) => m.remove()); return c.textContent; });
    const done = document.body.dataset.status === 'idle' && replies.some((r) => r.includes(last));
    return done ? replies.find((r) => r.includes(last)) : null;
  }, WORDS[WORDS.length - 1]), 40000) : null;
  /* w1 is not counted inside w10 to w19, nor w2 inside w20 to w24. */
  const counts = whole ? WORDS.map((w) => (whole.match(new RegExp(`(?<![0-9])${w}(?![0-9])`, 'g')) || []).length) : [];
  check(!!whole && counts.every((n) => n === 1), 'after a reload in the middle of a reply, the page has the reply whole, each word once', { counts, whole: whole && whole.slice(0, 300) });
  const still = hostProcesses(base);
  check(still.length === 1 && hosts.length === 1 && still[0].pid === hosts[0].pid && (await held(id)).length === 1, 'still one host process, holding the conversation once', still);
  const again = await rowsOf(id, 1);
  check(again.rows === 1 && stated(id) === 1, 'and the session list still one row of it, the state file one entry', { again, stated: stated(id) });
  await page.mouse.move(2, 450);
  await shot('ah1-after-reload', { part: EDITOR, features: ['background conversations', 'reload'],
    expect: `The chat tab in front (tabs of earlier steps may be beside it). Its page shows "${FIRST}" with the scripted reply and its tool rows, the permission request answered (no open request box above the message box), the question "Do you prefer red or blue?" answered with Blue, then "${SLOW}" and a reply of the words w1 to w24, each once, in order. No error notice.` });

  // H3b. Restart Background Process with nothing busy: no question, a new host process, and the open page goes on. The
  //      window counts the host it starts (H4 counts on that).
  const startsThen = await ext('return api.test.hostStarts();');
  call('return vscode.commands.executeCommand("agentTower.chat.restartBackgroundHost");', undefined, 60000).catch(() => {});
  const restarted = await until(() => { const now = hostProcesses(base); return now.length === 1 && now[0].pid !== still[0].pid ? now : null; }, 30000);
  check(!!restarted, 'Restart Background Process with no conversation busy ends the host process, and the open chat tab starts another one by itself', hostProcesses(base));
  const startsNow = await ext('return api.test.hostStarts();');
  check(Number.isInteger(startsThen) && Number.isInteger(startsNow) && startsNow > startsThen, 'the window counts the host it started', { startsThen, startsNow });
  if (f) {
    await f.fill('#input', 'Say: after the restart');
    await f.press('#input', 'Enter');
  }
  const goesOn = f ? await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && /after the restart/.test([...document.querySelectorAll('#log .msg.reply')].map((r) => r.textContent).join('\n'))) || null), 40000) : null;
  check(!!goesOn && (await held(id)).length === 1, 'after the restart the page sends to the new host and gets the reply, and the host holds the conversation once');

  // H3b2. Show Logs brings in what the conversation host logged since: each message a window handed it, by its id and
  //       length and never its words, and how soon the conversation took it.
  await call('return vscode.commands.executeCommand("agentTower.chat.showLogs");').catch(() => {});
  const chatLog = () => call(`const d = vscode.workspace.textDocuments.find((x) => x.uri.scheme === "output" && /Agent Tower Chat/.test(decodeURIComponent(x.uri.toString())));
    return d ? d.getText() : "";`).catch(() => '');
  const key = `opencode:${id}`;
  const handed = new RegExp(`${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: message \\S+ from a window, ${'Say: after the restart'.length} characters$`, 'm');
  const took = new RegExp(`${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}: the conversation took a message \\([^)]*\\) \\d+ ms after it was handed$`, 'm');
  const logged = await until(async () => { const x = await chatLog(); return x.includes("The conversation host's log (") && handed.test(x) && took.test(x) ? x : null; }, 15000) || await chatLog();
  const fromWindow = logged.split('\n').filter((l) => / from a window, \d+ characters/.test(l));
  check(handed.test(logged) && took.test(logged) && fromWindow.length > 0 && fromWindow.every((l) => !l.includes('after the restart')),
    "Show Logs puts the conversation host's log in the chat pages' log: a line for the message the page handed the host, with its length and not its words, and one for when the conversation took it",
    { fromWindow, took: (logged.match(took) || [])[0] || '' });
  const twoTimes = logged.split('\n').filter((l) => /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z \[\d+\]/.test(l));
  check(!twoTimes.length && fromWindow.every((l) => / host \d+ at \d\d:\d\d:\d\d\.\d{3}: /.test(l)),
    "each line taken from the host's log has one time after the log's own: the host's process and when it wrote it, in this machine's time, not the file's UTC stamp",
    { twoTimes: twoTimes.slice(0, 3), fromWindow: fromWindow.slice(0, 3) });
  /* The Output view's filter box narrowed to the conversation's key, as the user would look for its lines. */
  await call('await vscode.commands.executeCommand("notifications.clearAll"); return true;').catch(() => {});
  const filter = page.locator('#workbench\\.parts\\.panel input[placeholder^="Filter"]').first();
  await filter.fill(key).catch(() => {});
  await sleep(1000);
  await shot('ah1b-host-log', { part: '#workbench\\.parts\\.panel', features: ['background conversations', 'show logs', 'host log'],
    expect: `The Output panel at the bottom shows the channel "Agent Tower Chat", its filter box holding ${key.slice(0, 16)}…, and only lines naming that conversation, each with a time and [info], then "host", a process number, "at" and the time the host wrote it. Among them, one ending "message … from a window, 22 characters" and, after it, one ending "the conversation took a message (sent) … ms after it was handed". No line shows the words "after the restart".` });
  await filter.fill('').catch(() => {});
  await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});

  // H3b3. Restart Background Process while a turn runs with a message held behind it: the command asks first, and
  //       once another host process runs, the page shows nothing Queued and its message box holds the message's words
  //       again: this backend's program stops with the host that goes, and nothing sends the message.
  const shownDialog = () => page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; });
  if (f) {
    await f.fill('#input', 'Wait 60 seconds, then reply with only the word restartheld.');
    await f.press('#input', 'Enter');
  }
  const waits = f ? await until(() => f.evaluate(() => document.body.dataset.status === 'working' || null).catch(() => null), 20000) : null;
  if (f && waits) {
    await f.fill('#input', RESTART_HELD);
    await f.press('#input', 'Enter');
  }
  const queuedThen = f && waits ? await until(() => f.evaluate(() => document.querySelectorAll('.queued-state').length > 0 || null).catch(() => null), 20000) : null;
  check(!!queuedThen, 'a message sent while a turn runs is shown Queued behind it');
  const hostThen = hostProcesses(base);
  call('return vscode.commands.executeCommand("agentTower.chat.restartBackgroundHost");', undefined, 60000).catch(() => {});
  const askedRestart = await until(async () => { const x = await shownDialog(); return /Restart the background process/.test(x) ? x : null; }, 15000);
  await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: /^Restart$/ }).first().click().catch(() => {});
  const newHost = await until(() => { const now = hostProcesses(base); return now.length === 1 && hostThen.length === 1 && now[0].pid !== hostThen[0].pid ? now : null; }, 30000);
  const heldNow = () => (f ? f.evaluate(() => ({ queued: document.querySelectorAll('.queued-state').length, input: document.getElementById('input').value })).catch(() => null) : Promise.resolve(null));
  const backInBox = await until(async () => { const s = await heldNow(); return s && s.queued === 0 && s.input.includes(RESTART_HELD) ? s : null; }, 20000);
  check(!!askedRestart && !!newHost && !!backInBox, 'Restart Background Process asks first while that turn runs; after it, the page shows nothing Queued, and its message box holds the held message\'s words again',
    { askedRestart, hosts: hostProcesses(base), page: await heldNow() });
  /* With nothing of its own left to send, the page reaches the new host once it sends something, as after H3b's restart:
     H3c needs that host to have the conversation. */
  if (f) {
    await f.fill('#input', 'Say: back after the restart').catch(() => {});
    await f.press('#input', 'Enter').catch(() => {});
  }
  const backAgain = f ? await until(() => f.evaluate(() => (document.body.dataset.status === 'idle' && /back after the restart/.test([...document.querySelectorAll('#log .msg.reply')].map((r) => r.textContent).join('\n'))) || null), 40000) : null;
  check(!!backAgain && (await held(id)).length === 1, 'and a message sent then reaches the new host and is answered, the host holding the conversation once');

  // H3c. Its tab closed and the window reloaded: the host still holds it once and no window shows it, and the list
  //      has one row of it besides Recently closed.
  const hostNow = hostProcesses(base);
  await call('const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((t) => t.input instanceof vscode.TabInputCustom && t.input.uri.path.split("/")[1] === arg); await vscode.window.tabGroups.close(tabs); return true;', id).catch(() => {});
  await until(async () => !((await chatUris()) || []).includes(`agenttowerchat-session:/${id}`) || null, 15000);
  await reloaded();
  const away = await until(async () => { const h = await held(id); return h.length === 1 && h[0].attached === 0 ? h : null; }, 20000);
  const closedRows = await rowsOf(id, 1);
  const afterHosts = hostProcesses(base);
  check(!!away && closedRows.rows === 1 && stated(id) === 1 && afterHosts.length === 1 && hostNow.length === 1 && afterHosts[0].pid === hostNow[0].pid,
    'with its tab closed, after a reload the same host holds the conversation once with no window on it, its state file has one entry, and the list one row besides Recently closed',
    { away: away || await held(id), closedRows, stated: stated(id), before: hostNow, after: afterHosts,
      hostLog: away ? [] : hostLines(path.join(d.run, 'host.log'), 0).filter((l) => l.text.includes(id)).slice(-20).map((l) => `${l.pid}: ${l.text}`) });
  /* The host keeps it idle, so the list counts it closed from when its tab closed, as the Claude Code panel's
     conversation is once its process leaves with the tab (src/session-list.js closedAt). */
  const liveRows = await list.wait((r) => r.some((x) => x.id === id && x.section === 'closed') && r.some((x) => x.id === id && x.section !== 'closed' && x.stripe === 'closed'), 20000);
  check(!!liveRows, 'and though the host keeps it, idle, it is in Recently closed and its row is placed as closed',
    liveRows ? liveRows.filter((x) => x.id === id).map((x) => [x.section, x.stripe]) : {
      rows: (await list.rows().catch(() => [])).filter((x) => x.id === id).map((x) => [x.section, x.stripe]),
      hover: await list.hoverOf(id),
      backend: ((await ext('return api.test.sessions();').catch(() => null)) || []).filter((r) => r.id === id)
        .map((r) => ({ status: r.status, open: r.open, live: r.live, elsewhere: r.elsewhere })) });

  // H4. Stop Background Conversations asks, then stops the host. The chat tabs of earlier steps opened in the host too
  //     when the window came back, so the count is the host's. Afterwards the window starts no other host by itself:
  //     the session list, read again as it is when the host's conversations close, keeps its rows and starts none.
  const n = ((await askHost('conversations', { d }).catch(() => null)) || []).length;
  const was = hostProcesses(base);
  const startsBefore = await ext('return api.test.hostStarts();');
  const ids = (rows) => (Array.isArray(rows) ? rows.map((r) => r.id).sort().join() : null);
  const listedBefore = ids(await ext('return api.test.sessions();').catch(() => null));
  const dialog = () => page.evaluate(() => { const b = [...document.querySelectorAll('.monaco-dialog-box')].find((e) => e.offsetParent); return b ? b.innerText : ''; });
  call('return vscode.commands.executeCommand("agentTower.chat.stopBackgroundConversations");', undefined, 60000).catch(() => {});
  const asked = await until(async () => { const x = await dialog(); return /background/.test(x) ? x : null; }, 15000);
  check(!!asked && n > 0 && asked.includes(`Stop the ${n} conversation${n === 1 ? '' : 's'} running in the background?`), 'Stop Background Conversations asks first, naming how many conversations run', { n, asked });
  await shot('ah2-stop-background', { features: ['background conversations', 'stop'],
    expect: `A dialog in the middle of the window: "Stop the ${n} conversation${n === 1 ? '' : 's'} running in the background?", a line saying none of them is doing anything (or naming those that are and what each is doing), and Stop and Cancel buttons.` });
  await page.locator('.monaco-dialog-box .dialog-buttons .monaco-button', { hasText: /^Stop$/ }).first().click().catch(() => {});
  const gone = was.length === 1 ? await until(() => (!hostProcesses(base).some((h) => h.pid === was[0].pid) ? true : null), 20000) : null;
  check(!!gone, 'after Stop the host process is gone', { was, now: hostProcesses(base) });
  const listedAfter = ids(await ext('return api.test.sessions();').catch(() => null));
  const startsAfter = await ext('return api.test.hostStarts();');
  const left = hostProcesses(base);
  check(Number.isInteger(startsBefore) && startsAfter === startsBefore && left.length === 0 && !!listedBefore && listedAfter === listedBefore,
    'and the window starts no other: its session list, read again, keeps its rows', { startsBefore, startsAfter, left, listedBefore, listedAfter });
  check(await askHost('conversations', { d }).catch(() => null) === null, 'and nothing answers on its entry');
  /* The window reads its session list on timers of its own; it is read here once, rather than waited for. */
  const listedOnce = await ext('return (await api.test.sessions()).length;').catch((e) => e.message);
  const startedAgain = hostProcesses(base);
  check(!!gone && startedAgain.length === 0 && await askHost('conversations', { d }).catch(() => null) === null,
    'reading the session list after Stop starts no host', { listed: listedOnce, startedAgain });

  // H5. Another window on the same home, opened after the Stop and so never told of it: its session list, the Supervisor
  //     panel and a reload of it start no host, since the user stopped it (src/agent-host/stopped.js), and neither does
  //     this window.
  // H6. A message sent there is what the user does: the host starts, and the mark goes.
  if (second) {
    check(fs.existsSync(d.stopped), 'Stop Background Conversations leaves the mark that the user stopped the host', d.stopped);
    let b = null, c = null;
    try {
      b = await second({ 'agentTower.chat.runInBackground': true });
      const listB = require('./session-list').create({ page: b.page, call: b.call, until, sleep });
      /* The session list shown and read, and read again through the backend, as the list does by itself. */
      const listed = async () => { await listB.show(); await listB.wait(() => true, 15000); return b.ext('return api.test.sessions();').catch(() => null); };
      check(await b.ext('return api.test.usesHost();') === true, 'the other window runs its conversations in the host too');
      await listed();
      await b.call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
      const panel = await until(async () => {
        /* With no conversation in front the panel says to open one (src/supervisors/view.js body()). */
        for (const f of b.page.frames()) { try { if (await f.evaluate(() => !!document.querySelector('#body') && /The conversations ticked here are the ones it manages|supervisor/i.test(document.body.innerText))) return f; } catch (_) { /* not that frame */ } }
        return null;
      }, 20000);
      const first2 = await b.ext('return api.test.hostStarts();');
      check(!!panel && first2 === 0 && hostProcesses(base).length === 0,
        'in another window opened since, its session list and the Supervisor panel start no host', { panel: !!panel, starts: first2, hosts: hostProcesses(base) });
      await b.reload();
      await until(() => b.ext('return !!(api && api.test);').catch(() => false), 60000);
      await listed();
      const reloaded2 = await b.ext('return api.test.hostStarts();');
      const here = await ext('return api.test.hostStarts();');
      check(reloaded2 === 0 && here === startsAfter && hostProcesses(base).length === 0,
        'nor after it reloads, and this window starts none either', { other: reloaded2, here, before: startsAfter, hosts: hostProcesses(base) });
      await b.call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      const fb = await frameWith(b.page, '#input', 30000);
      if (fb) {
        await fb.fill('#input', 'Say: after the stop');
        await fb.press('#input', 'Enter');
      }
      const up = await until(() => soleHost(base), 30000);
      const sent2 = await b.ext('return api.test.hostStarts();');
      check(!!fb && !!up && sent2 === 1 && !fs.existsSync(d.stopped), 'a message the user sends there starts the host, once, and the mark goes',
        { page: !!fb, hosts: hostProcesses(base), starts: sent2, mark: fs.existsSync(d.stopped) });

      // H7. A third window on the same home, Agent Tower installed into its folder after the other two. A build leaves
      //     VS Code's install stamp out, so the same package would be the first window's build again: one of the files
      //     the host copies gets a comment in that folder (lib/own-build.js), and the third window's build is the one
      //     installed last. Once nothing is busy the host hands over to it. Then this window, of the build installed
      //     first, reloads and so loads after the others: the host stays on the build installed last.
      const from = up ? up[0] : null;
      c = await second({ 'agentTower.chat.runInBackground': true }, '3', { ownBuild: true });
      await c.ext('return api.test.sessions();').catch(() => null);
      const moved = from ? await until(() => soleHost(base, { not: from.pid }), 30000) : null;
      const was = copyOf(from), last = copyOf(moved && moved[0]);
      check(!!moved && !!was.build && !!last.build && last.build !== was.build && last.installed > was.installed && (readClaim(d) || {}).build === last.build,
        'a window of the build installed last, opened since, has the host hand over to that build once nothing is busy', { from, was, now: hostProcesses(base), last, claim: readClaim(d) });
      await reloaded();
      await ext('return api.test.sessions();').catch(() => null);
      /* A handover back would follow within seconds of this window's connecting: the host is watched for 10 s. */
      let kept = !!moved;
      for (const end = Date.now() + 10000; kept && Date.now() < end; await sleep(500)) { const now = hostProcesses(base); kept = now.length === 1 && now[0].pid === moved[0].pid; }
      check(kept && (readClaim(d) || {}).build === last.build, 'this window, of the build installed first, reloaded since, leaves the host on the build installed last',
        { moved, now: hostProcesses(base), claim: readClaim(d) });
      // H7b. A conversation started here then runs in that host: its message is answered, and the host stays.
      const knownNow = (await chatUris()) || [];
      await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
      const after7 = await until(async () => { const x = await inFront(); return x && !knownNow.includes(`agenttowerchat-session:/${x}`) ? x : null; }, 15000) || '';
      const f7 = after7 ? await frameWith(page, '#input', 30000, after7) : null;
      if (f7) {
        await f7.fill('#input', 'Say: after the handover');
        await f7.press('#input', 'Enter');
      }
      const answered7 = f7 ? await until(() => f7.evaluate(() => (document.body.dataset.status === 'idle' && /after the handover/.test([...document.querySelectorAll('#log .msg.reply')].map((r) => r.textContent).join('\n'))) || null), 40000) : null;
      const still7 = hostProcesses(base);
      check(!!answered7 && (await held(after7)).length === 1 && !!moved && still7.length === 1 && still7[0].pid === moved[0].pid,
        'a conversation started in this window afterwards runs in that host: its message is answered, the host holds it once, and the host is still the one on the build installed last',
        { after7, answered: !!answered7, held: await held(after7), still7, moved });
      /* Read in front, its reply leaves no bell on its session list row once the list has seen it shown a moment. */
      const rowUnread = () => list.sl.evaluate((id) => {
        const r = ['opencode', 'opencode-plus'].map((src) => document.querySelector(`.sl-section:not([data-key="closed"]) .sl-row[data-key='${JSON.stringify([src, id])}']`)).find(Boolean);
        return r ? !!r.querySelector('.sl-unread') : null;
      }, after7).catch(() => null);
      await list.show().catch(() => null);
      const read7 = after7 ? await until(async () => ((await rowUnread()) === false ? true : null), 20000) : null;
      check(!!read7, 'and with its reply read in front, its session list row has no bell', { unread: await rowUnread() });
      await page.mouse.move(2, 450);
      await shot('ah3-after-handover', { part: EDITOR, features: ['background conversations', 'host handover'],
        expect: 'A chat tab in front (tabs of earlier steps may be beside it), its page holding the user\'s "Say: after the handover" and under it the reply "after the handover". No error notice and no notification.' });
    } finally {
      if (c) await c.close().catch(() => {});
      if (b) await b.close().catch(() => {});
      /* The host H6 started goes, stopped the way a window hands a host over, which leaves no mark. */
      await askHost('stop', { d }).catch(() => null);
      await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
      try { fs.rmSync(d.stopped, { force: true }); } catch (_) { /* gone */ }
    }
  }
  await setting('agentTower.chat.runInBackground', false);
  await reloaded();
  check(await ext('return api.test.usesHost();') === false, 'with the setting back off, the chat pages run their engines in the window again');
}

/* For a step that stops the conversation host after closing its window: on Windows that close ends VS Code's process
   tree (window.js close()), the host with it, which leaves the host's lock for the next step's host to wait out
   (its log says the lock "is stale; taking it"). There the host is stopped, and its exit waited for, before the window
   closes. Elsewhere the host outlives the window as it does when the user quits VS Code, and the step stops it once no
   window is left: an open window starts it again for a user's action after the stop, such as a send it retries. */
async function stopHostFirstOnWindows({ askHost, d, base, until }) {
  if (process.platform !== 'win32') return;
  await askHost('stop', { d }).catch(() => null);
  await until(() => (hostProcesses(base).length === 0 ? true : null), 20000);
}

module.exports = { run, hostProcesses, processesWith, stopHostFirstOnWindows, hostLines, soleHost };
