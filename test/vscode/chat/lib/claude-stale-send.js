// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages sent to a Claude Code conversation whose program no longer knows its whole transcript, for
 * test/vscode/chat/run.js (step claude-stale-send) on the stand-in claude program (helper/claude-stand-in.js, with its
 * transcript) in the conversation host. The program's turn schedules a recurring prompt of its session
 * (helper/stand-in-turns/claude-stale-loop.js), so its pending list is never empty; then another process adds a turn
 * to the transcript (records appended to it, by a helper process this step starts that has the conversation open, as a
 * session record says, and lets it go). The engine has to let that program go and take the next message up in a new
 * one (src/engines/claude/conversation.js catchUp(), relaunchNow()):
 *
 *   CS1  the stand-in's channel, the folder trusted, the conversation host on;
 *   CS2  a turn schedules the prompt;
 *   CS3  another process adds a turn, which the page shows;
 *   CS4  the next message is answered by a new program, though the old one has a prompt scheduled;
 *   CS5  with the program at work of its own as another process adds a turn (a message another conversation sent it,
 *        which it said it started on), a message waits for that work's turn: its row says Queued, a line over it says
 *        what it waits for, a second one that waits too has Remove from queue and no Send now, Remove takes it off and
 *        it is never sent, and Switch now stops the old program and has a new one answer the first;
 *   CS6  with the conversation open in another process (Claude Code's panel, as its session record says) that adds a
 *        turn and keeps it open, a message waits, and the line says why and what to do; the row and the line are
 *        still there after the tab is closed and opened again and after the window reloads, and once that process
 *        lets the conversation go its turn shows and the message is answered, once;
 *   CS7  while saving the edited files hangs (a save participant that never ends), a message still reaches the program.
 *
 * The settings go back as they were and the window reloads with the host off. Ids and words are made up.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const cp = require('child_process');
const crypto = require('crypto');
const { LOOP } = require('../helper/stand-in-turns/claude-stale-loop');

const STAND_IN = path.join(__dirname, '..', 'helper', 'claude-stand-in.js');
const ROOT = path.join(__dirname, '..', '..', '..', '..');
const EDITOR = '#workbench\\.parts\\.editor';
const IDLE = 'setInterval(() => {}, 1e9);';

/* In the page: its status, the text of its log, the rows of its queued messages and the line over them. */
function readPage() {
  const log = document.getElementById('log');
  const wait = document.querySelector('.send-wait');
  return { status: document.body.dataset.status || '', log: log ? log.textContent.replace(/\s+/g, ' ').trim() : '',
    queued: [...document.querySelectorAll('#queued .queued-msg')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()),
    wait: wait && !wait.hidden ? wait.textContent.replace(/\s+/g, ' ').trim() : '',
    switchNow: !!(wait && !wait.hidden && wait.querySelector('.send-wait-switch')) };
}

/* t: { page, call, ext, check, shot, until, sleep, frameWith, reload, home, folder, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, frameWith, reload, home, folder, root } = t;
  if (process.platform !== 'linux') { console.log('  note  claude-stale-send runs on Linux: the session records\' processes are looked at in /proc'); return; }
  const { setting } = require('./window').helpers(call);
  const { transcriptOf } = require('../helper/claude-stand-in');
  const { startOf } = require(path.join(ROOT, 'src', 'engines', 'claude', 'processes.js'));
  const { pidDomain } = require(path.join(ROOT, 'src', 'engines', 'claude', 'machine.js'));
  const sessionsDir = path.join(home, '.claude', 'sessions');
  const cwd = fs.realpathSync(folder);
  const reloaded = async () => { await reload(); return until(() => ext('return !!(api && api.test);'), 60000); };
  const tabs = () => call(`return vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.viewType === "agentTower.chat.chat")
    .map((x) => ({ id: x.input.uri.path.split("/")[1], active: x.isActive }));`);
  const closeTab = (id) => call('await vscode.window.tabGroups.close(vscode.window.tabGroups.all.flatMap((g) => g.tabs).filter((x) => x.input instanceof vscode.TabInputCustom && x.input.uri.path.split("/")[1] === arg)); return true;', id).catch(() => false);
  const openTab = (id) => call('await vscode.commands.executeCommand("agentTower.chat.openConversation", arg); return true;', id).catch(() => false);
  const scheduled = (id) => ext('const s = api.test.snapshot(arg); return s ? (s.scheduled || []).map((x) => x.id) : null;', id).catch(() => null);
  const was = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.claude.channels").globalValue;');
  const log = path.join(root, 'claude-stale-send-stand-in.jsonl');
  const marks = fs.mkdtempSync(path.join(os.tmpdir(), 'stale-send-'));
  const lines = () => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  const programs = (id) => [...new Set(lines().filter((l) => Array.isArray(l.args) && l.args.includes('--input-format') && l.args.includes(id)).map((l) => l.pid))];
  const kids = [];
  let id = '';
  let f = null;
  const state = () => (f ? f.evaluate(readPage).catch(() => null) : Promise.resolve(null));
  const find = async (ms = 30000) => { f = id ? await frameWith(page, '#input', ms, id) : null; return f; };
  const say = async (words) => { await f.fill('#input', words); await f.press('#input', 'Enter'); };
  const answered = (word, ms = 30000) => until(async () => { const s = await state(); return s && s.status === 'idle' && s.log.includes(word) && !s.queued.some((q) => q.includes(word)) ? s : null; }, ms, 300);
  /* Another process's turn appended to the transcript, after its last record, in the order Claude Code writes one. */
  const appendOther = (user, reply) => {
    const file = transcriptOf(id, cwd, { CLAUDE_CONFIG_DIR: path.join(home, '.claude') });
    const rows = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => { try { return JSON.parse(l); } catch (_) { return null; } }).filter((r) => r && r.uuid);
    let parent = rows.length ? rows[rows.length - 1].uuid : null;
    const add = (r) => { const uuid = crypto.randomUUID(); fs.appendFileSync(file, `${JSON.stringify({ parentUuid: parent, isSidechain: false, userType: 'external', cwd, sessionId: id, version: '2.1.351', ...r, uuid, timestamp: new Date().toISOString() })}\n`); parent = uuid; };
    add({ type: 'user', message: { role: 'user', content: user } });
    add({ type: 'assistant', message: { model: 'claude-other-1', id: `msg_other_${Date.now()}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: reply }], stop_reason: 'end_turn', stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 } } });
    add({ type: 'system', subtype: 'turn_duration', durationMs: 1000 });
  };
  /* A process with the conversation open, as Claude Code's panel's process is (its session record), until gone(). */
  const opened = async () => {
    const c = cp.spawn(process.execPath, ['-e', IDLE], { stdio: 'ignore' });
    kids.push(c);
    await until(() => (startOf(c.pid) ? true : null), 5000, 50);
    fs.mkdirSync(sessionsDir, { recursive: true });
    const rec = path.join(sessionsDir, `${c.pid}.json`);
    fs.writeFileSync(rec, JSON.stringify({ pid: c.pid, sessionId: id, cwd, startedAt: Date.now(), kind: 'interactive', entrypoint: 'claude-vscode', procStart: startOf(c.pid),
      pidDomain: pidDomain(), version: '2.1.351', status: 'idle' }));
    /* The record written again with another status, as Claude Code's process rewrites it, which the engine notices. */
    const status = (st) => fs.writeFileSync(rec, JSON.stringify({ ...JSON.parse(fs.readFileSync(rec, 'utf8')), status: st, statusUpdatedAt: Date.now() }));
    return { status, gone: () => { try { fs.unlinkSync(rec); } catch (_) { /* gone */ } try { c.kill(); } catch (_) { /* gone */ } } };
  };
  /* Another process takes the conversation up for a moment and adds a turn: the engine sees the process come and go. */
  const otherTurn = async (n) => {
    const o = await opened();
    await sleep(4000);
    appendOther(`From another process: ${n}.`, `Answered there: ${n}.`);
    o.gone();
    return until(async () => { const s = await state(); return s && s.log.includes(`Answered there: ${n}.`) ? s : null; }, 30000, 300);
  };
  try {
    // CS1.
    await setting('agentTower.chat.claude.channels', [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log, CLAUDE_STAND_IN_TRANSCRIPT: '1' } }]);
    await call(`const e = vscode.extensions.getExtension("xnervwang.agent-tower");
      return require(require("path").join(e.extensionPath, "src", "engines", "claude", "trust.js")).trustFolder(arg).trusted;`, folder);
    await setting('agentTower.chat.runInBackground', true);
    await reloaded();
    if (!check(await ext('return api.test.usesHost();') === true, 'claude-stale-send: with agentTower.chat.runInBackground on, the chat pages use the conversation host')) return;

    // CS2.
    const known = ((await tabs()) || []).map((x) => x.id);
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return vscode.commands.executeCommand("agentTower.chat.newClaudeConversation");');
    id = await until(async () => { const x = ((await tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000) || '';
    if (!check(!!id && !!await find(), 'claude-stale-send: a Claude Code conversation opens in a tab', { id })) return;
    await say('[turn:claude-stale-loop] schedule the check');
    const looped = await until(async () => { const s = await state(); const l = await scheduled(id); return s && s.status === 'idle' && s.log.includes(LOOP.closing) && l && l.includes(LOOP.id) ? l : null; }, 30000, 300);
    if (!check(!!looped, 'claude-stale-send: the turn ends with a recurring prompt of its session scheduled', { scheduled: await scheduled(id), page: await state() })) return;
    const first = programs(id);

    // CS3.
    check(!!await otherTurn('one'), 'claude-stale-send: the turn another process added to the transcript shows in the page', await state());

    // CS4.
    await say('Say the single word staleone');
    const one = await answered('staleone');
    const after = programs(id);
    if (!check(!!one && after.length > first.length, 'claude-stale-send: the next message is answered, by a new program, though the old one has a prompt of its session scheduled',
      { page: await state(), programs: after, first })) {
      /* How the waiting message looks once its tab opens again. */
      await closeTab(id);
      await sleep(1500);
      await openTab(id);
      await find();
      check(false, 'claude-stale-send: (after the tab opened again) the message that waits is still on the page', await state());
      return;
    }

    // CS5. Another conversation's message reaches the new program, which says it started on it (work of its own)
    //      before another process adds a turn; then that work's turn shows, and a message sent waits for it.
    const opening = path.join(marks, 'open'), turn = path.join(marks, 'turn'), release = path.join(marks, 'release');
    await say(`[turn:claude-stale-loop] open=${opening} turn=${turn} release=${release}`);
    check(!!await until(async () => { const s = await state(); return s && s.status === 'idle' && (s.log.match(new RegExp(LOOP.closing, 'g')) || []).length >= 2 ? s : null; }, 30000, 300),
      'claude-stale-send: the new program schedules the prompt again', await state());
    fs.writeFileSync(opening, '1');
    await sleep(1000);
    check(!!await otherTurn('two'), 'claude-stale-send: a second turn of another process shows', await state());
    const before5 = programs(id);
    fs.writeFileSync(turn, '1');
    check(!!await until(async () => { const s = await state(); return s && s.log.includes(LOOP.fired) ? s : null; }, 15000, 200), 'claude-stale-send: the program\'s turn of its own shows, for the other conversation\'s message', await state());
    await say('Say the single word staletwo');
    const waits = await until(async () => { const s = await state(); return s && s.queued.some((q) => q.includes('staletwo')) && /turn/i.test(s.wait) && s.switchNow ? s : null; }, 15000, 300);
    check(!!waits, 'claude-stale-send: the message waits, Queued, under a line that says it waits for the turn the program runs, with Switch now', await state());
    await shot('cl1-stale-wait', { features: ['claude-stale-send'], part: EDITOR,
      expect: 'A Claude Code chat tab. At the end of the log a message "Say the single word staletwo" in a dashed box with Queued; over it a line saying Claude Code takes it in a new process once the turn it runs ends, with a Switch now button.' });
    await say('Say the single word staleremoved');
    check(!!await until(async () => { const s = await state(); return s && s.queued.some((q) => q.includes('staleremoved')) ? s : null; }, 15000, 300),
      'claude-stale-send: a second message waits too, Queued', await state());
    const removed = await f.evaluate(() => {
      const r = [...document.querySelectorAll('#queued .queued-msg')].find((x) => x.textContent.includes('staleremoved'));
      const b = r && r.querySelector('.queued-act[data-action="remove"]');
      const send = r && r.querySelector('.queued-act[data-action="send"]');
      if (b) b.click();
      return { remove: !!b, send: !!send };
    }).catch(() => null);
    check(!!removed && removed.remove && !removed.send, 'claude-stale-send: a message that waits has Remove from queue on its row, and no Send now', removed);
    check(!!await until(async () => { const s = await state(); return s && !s.queued.some((q) => q.includes('staleremoved')) && s.queued.some((q) => q.includes('staletwo')) ? s : null; }, 15000, 300),
      'claude-stale-send: Remove from queue takes it off the page, and the first stays Queued', await state());
    await f.click('.send-wait .send-wait-switch').catch(() => {});
    const two = await answered('staletwo');
    check(!!two && programs(id).length > before5.length, 'claude-stale-send: Switch now stops the old program and a new one answers the message', { page: await state(), programs: programs(id) });
    check(!lines().some((l) => typeof l.received === 'string' && l.received.includes('staleremoved')) && !(two && two.log.includes('staleremoved')),
      'claude-stale-send: the message taken back is sent to no program', { page: await state() });
    fs.writeFileSync(release, '1');

    // CS6. Claude Code's panel takes the conversation up and adds a turn, and keeps it open.
    const panel = await opened();
    await sleep(4000);
    appendOther('From the panel: three.', 'Answered there: three.');
    panel.status('busy');
    await sleep(4000);
    panel.status('idle');
    await sleep(4000);
    await say('Say the single word stalethree');
    const held = async () => { const s = await state(); return s && s.queued.some((q) => q.includes('stalethree')) && /Claude Code.s panel/.test(s.wait) && /close it there/i.test(s.wait) ? s : null; };
    check(!!await until(held, 15000, 300), 'claude-stale-send: with the conversation open in Claude Code\'s panel the message waits, under a line that says so and to close it there', await state());
    await shot('cl1-stale-elsewhere', { features: ['claude-stale-send'], part: EDITOR,
      expect: 'A Claude Code chat tab. At the end of the log a message "Say the single word stalethree" in a dashed box with Queued; over it a line saying the conversation is open in Claude Code\'s panel and the message goes once it is closed there.' });
    await closeTab(id);
    await sleep(1500);
    await openTab(id);
    await find();
    check(!!await until(held, 15000, 300), 'claude-stale-send: after its tab is closed and opened again the message still waits, with the line', await state());
    await reloaded();
    await find(60000);
    check(!!await until(held, 30000, 300), 'claude-stale-send: after the window reloads the message still waits, with the line', await state());
    panel.gone();
    const three = await answered('stalethree', 40000);
    const told = lines().filter((l) => typeof l.received === 'string' && l.received.includes('stalethree')).length;
    check(!!three && told === 1 && three.log.indexOf('Answered there: three.') >= 0 && three.log.indexOf('Answered there: three.') < three.log.lastIndexOf('stalethree'),
      'claude-stale-send: once that process lets the conversation go its turn shows, and the message is answered after it, sent once', { page: await state(), received: told });

    // CS7.
    const readme = path.join(folder, 'README.md');
    if (!fs.existsSync(readme)) fs.writeFileSync(readme, '# Demo project\n');
    await call(`const d = await vscode.workspace.openTextDocument(arg); const ed = await vscode.window.showTextDocument(d, { preview: false, preserveFocus: true });
      await ed.edit((b) => b.insert(new vscode.Position(0, 0), "stale-send edit\\n"));
      globalThis.__staleSave = vscode.workspace.onWillSaveTextDocument((e) => e.waitUntil(new Promise((r) => setTimeout(r, 120000))));
      return d.isDirty;`, readme);
    await openTab(id);
    await find();
    const at = Date.now();
    await say('Say the single word stalefour');
    const got = await until(() => (lines().some((l) => typeof l.received === 'string' && l.received.includes('stalefour')) ? true : null), 25000, 250);
    check(!!got, 'claude-stale-send: while saving the edited files hangs, the message still reaches the program', { ms: Date.now() - at, page: await state() });
    await call(`if (globalThis.__staleSave) globalThis.__staleSave.dispose(); globalThis.__staleSave = null;
      const d = vscode.workspace.textDocuments.find((x) => x.uri.fsPath === arg); if (d && d.isDirty) { await vscode.window.showTextDocument(d); await vscode.commands.executeCommand("workbench.action.files.revert"); }
      await vscode.commands.executeCommand("workbench.action.closeActiveEditor"); return true;`, readme).catch(() => {});
  } finally {
    for (const c of kids) { try { c.kill(); } catch (_) { /* gone */ } }
    for (const n of (() => { try { return fs.readdirSync(sessionsDir); } catch (_) { return []; } })()) {
      try { const r = JSON.parse(fs.readFileSync(path.join(sessionsDir, n), 'utf8')); if (r && r.sessionId === id && kids.some((c) => c.pid === r.pid)) fs.unlinkSync(path.join(sessionsDir, n)); } catch (_) { /* not ours */ }
    }
    if (id) await closeTab(id);
    await setting('agentTower.chat.claude.channels', was).catch(() => {});
    await setting('agentTower.chat.runInBackground', false).catch(() => {});
    await reloaded().catch(() => {});
  }
}

module.exports = { run, readPage };
