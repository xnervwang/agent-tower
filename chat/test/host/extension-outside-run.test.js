// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, with the window tests' fake backend: a process whose command line is `opencode run --session
 * <id>` stands in for an `opencode run` that continues the conversation from a terminal. A tab open before it starts,
 * once OpenCode's record changes, and a tab that opens the conversation meanwhile, show its history under the banner of
 * a page another program holds and send nothing; once that process ends, the banner goes and the page shows the turn
 * the run added. A turn another program added unseen, which OpenCode's record has and the page does not, shows once
 * another tab of it opens.
 */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-outside-run-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
const extension = require('../../index');
test.after(() => extension.deactivate());

const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 25)); } };
const DB = path.join(process.env.AGENT_TOWER_CHAT_HOME, 'fake-backend.json');
const readDb = () => JSON.parse(fs.readFileSync(DB, 'utf8'));

/* The fake backend's record of the last turn of `id` once more, as another program would have added it: its user's
   words `said` and its reply `reply`, ending at `at`. */
function addTurn(id, said, reply, at) {
  const db = readDb();
  const s = db.sessions[id];
  let from = s.events.length - 1;
  while (from > 0 && s.events[from].type !== 'turnStart') from--;
  const turn = s.events.slice(from);
  const user = turn.find((e) => e.type === 'userMessage');
  let text = JSON.stringify(turn).split(JSON.stringify(user.text).slice(1, -1)).join(said);
  for (const [, v] of text.matchAll(/"(?:turnId|messageId|id)":"([^"]+)"/g)) text = text.split(`"${v}"`).join(`"${v}-again"`);
  const added = JSON.parse(text).map((e) => ({ ...e, ...(e.at ? { at } : {}) }));
  for (const e of added) {
    if (typeof e.delta === 'string') e.delta = reply;
    if (typeof e.text === 'string' && e.type !== 'userMessage') e.text = reply;
  }
  s.events.push(...added);
  s.lastUserAt = at - 100;
  s.lastReplyAt = at;
  s.lastActiveAt = at;
  fs.writeFileSync(DB, JSON.stringify(db));
}

const LINUX_ONLY = { skip: process.platform !== 'linux' && 'the processes that write a conversation are read from /proc here; elsewhere a reading starts ps or PowerShell' };

test('a tab of a conversation an opencode run writes is held until the run ends, then shows its turn; another tab shows a turn added unseen', LINUX_ONLY, async (t) => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  const id = opened[0].slice('agenttowerchat-session:/'.length).split('/')[0];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const uri = vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` });
  const first = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(uri), first);
  first.fromPage({ type: 'ready' });
  const rowsOf = (p) => {
    const rows = [];
    for (const m of p.webview.posted) {
      if (m.type === 'reset') rows.splice(0, rows.length, ...m.items);
      else if (m.type === 'update') for (const it of m.items) { const i = rows.findIndex((r) => r.id === it.id); if (i >= 0) rows[i] = it; else rows.push(it); }
    }
    return rows;
  };
  const shows = (p, words) => JSON.stringify(rowsOf(p)).includes(words);
  const banners = (p) => p.webview.posted.filter((m) => m.type === 'readOnly');
  first.fromPage({ type: 'send', text: 'Say: first' });
  const idle = () => { const s = api.test.snapshot(id); return !!s && s.activity === 'stopped'; };
  assert.ok(await until(() => shows(first, '"text":"first"') && idle()), 'the first turn ends');

  /* `opencode run --session <id>`: node, under the name opencode, runs the script named run in its folder. */
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'at-outside-bin-'));
  fs.writeFileSync(path.join(bin, 'run'), 'setTimeout(() => {}, 120000);\n');
  fs.symlinkSync(process.execPath, path.join(bin, 'opencode'));
  const run = cp.spawn(path.join(bin, 'opencode'), ['run', '--session', id, 'go on'], { cwd: bin, stdio: 'ignore' });
  t.after(() => { try { run.kill('SIGKILL'); } catch (_) { /* gone */ } fs.rmSync(bin, { recursive: true, force: true }); });
  await until(() => { try { return fs.readFileSync(`/proc/${run.pid}/cmdline`, 'utf8').includes(id); } catch (_) { return false; } });
  /* As the run starts on its turn, OpenCode's record of the conversation changes. */
  const began = readDb();
  began.sessions[id].lastUserAt = Date.now();
  fs.writeFileSync(DB, JSON.stringify(began));
  assert.ok(await until(() => banners(first).length > 0, 15000), 'the tab open before the run is held once the record changes');

  /* A second tab of it, which follows the conversation from the moment it opens. */
  const held = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(uri), held);
  held.fromPage({ type: 'ready' });
  assert.ok(await until(() => banners(held).some((m) => /^Open in opencode run in .+\. This tab opens it here once it is closed there\.$/.test(m.text))), 'the tab says where the conversation runs');
  held.fromPage({ type: 'send', text: 'Say: mine' });
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!readDb().sessions[id].events.some((e) => e.type === 'userMessage' && e.text === 'Say: mine'), 'nothing is sent while the run writes it');

  /* The session list reads what runs elsewhere now, for the first time: its row runs there, as a second process. */
  const folder = api.test.snapshot(id).cwd;
  const rowOf = async () => (await api.test.source.listSessions({ folders: [folder] })).sessions.find((r) => r.sessionId === id) || null;
  const listed = await rowOf();
  assert.ok(listed && listed.processes === 2 && listed.activity === 'working', 'the list\'s row runs there, with this window as a second process');

  addTurn(id, 'go on', 'OCRUN-DONE', Date.now());
  run.kill('SIGKILL');
  assert.ok(await until(() => banners(held).some((m) => m.clear === true)), 'the banner goes once the run has ended');
  /* Within the 10 seconds in which a change of OpenCode's database alone would not have the processes read again. */
  const freed = await until(async () => { const r = await rowOf(); return r && !r.processes && !r.elsewhere ? r : null; }, 3000);
  assert.ok(freed, 'and the list\'s row no longer has the run within moments, not at its next reading of the processes');
  assert.ok(await until(() => shows(held, 'OCRUN-DONE') && shows(first, 'OCRUN-DONE')), 'both tabs show the turn the run added');

  /* A turn another program added that nothing here saw: the record has it, and a tab that opens reads it. */
  addTurn(id, 'once more', 'UNSEEN-DONE', Date.now() + 20000);
  const third = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(uri), third);
  third.fromPage({ type: 'ready' });
  assert.ok(await until(() => shows(third, 'UNSEEN-DONE') && shows(first, 'UNSEEN-DONE')), 'the new tab and the others show it');
  third.fromPage({ type: 'send', text: 'Say: after' });
  assert.ok(await until(() => readDb().sessions[id].events.some((e) => e.type === 'userMessage' && e.text === 'Say: after')), 'and the conversation takes messages again');
  extension.deactivate();
});
