// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension with an Agent Tower whose scheduled tasks send to a conversation (core.scheduledTasks.targets(), the
 * conversations src/scheduled-tasks/alarms.js marks): its chat tab's title starts with the alarm clock while a task that
 * will run sends to it, and loses it as soon as none does, with nothing reopened; a temporary one has the hourglass
 * first and the clock after it; a title typed in the rename box, or given by a rename from the session list, is kept
 * without the clock.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-ext-alarm-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
test.after(() => extension.deactivate());

const SOURCE = 'opencode';
const ALARM = '\u23F0';
const HOURGLASS = '\u23F3';

/* Agent Tower with the members of its feature 'temporary' and the chat pages' scheduledTasks. */
const listeners = new Set(), changes = new Set();
const core = {
  version: '2.1.0',
  features: ['temporary'],
  ids: new Set(),
  sources: [],
  targets: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  isTemporary: (sourceId, id) => sourceId === SOURCE && core.ids.has(id),
  temporaryIds: (sourceId) => Object.freeze(sourceId === SOURCE ? [...core.ids].sort() : []),
  onDidChangeTemporary(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
  async addTemporary(sourceId, id) { core.ids.add(id); core.tell(); return { ok: true, reason: '' }; },
  tell() { for (const fn of [...listeners]) fn({ sourceId: SOURCE }); },
  scheduledTasks: Object.freeze({
    of: () => ({ on: true, tasks: [], asks: [] }),
    act: async () => false,
    schedule() {},
    targets: () => Object.freeze(core.targets.slice()),
    onDidChange(fn) { changes.add(fn); return { dispose: () => changes.delete(fn) }; },
  }),
  /* The scheduled tasks' list read again: what the window's view does after each change of a task. */
  schedule(keys) { core.targets = keys; for (const fn of [...changes]) fn(); },
};

const memento = (m) => ({ get: (k, d) => (m.has(k) ? m.get(k) : d), update: async (k, v) => { m.set(k, v); }, keys: () => [...m.keys()] });
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: memento(new Map()),
  workspaceState: memento(new Map()),
  extension: { packageJSON: { version: '0.0.1' } },
};
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 30));
  }
};
const fakeDb = () => JSON.parse(fs.readFileSync(path.join(HOME, 'fake-backend.json'), 'utf8'));

test('a chat tab of a conversation a scheduled task sends to has the alarm clock before its title, drawn and never kept', async () => {
  const api = extension.activate(context, { core });
  await api.test.registered;
  const source = core.sources[0];
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => { opened.push(uri); return true; };
  const made = await source.runSessionAction('create', [], { where: 'tab' });
  const id = made.results[0].sessionId;
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(opened[0]), panel);
  assert.strictEqual(panel.title, 'New conversation', 'no task sends to it: no mark');

  core.schedule([`${SOURCE}:${id}`]);
  assert.strictEqual(panel.title, `${ALARM} New conversation`, 'a task that will run sends to it: the clock before its title, at once');
  core.schedule([`${SOURCE}:${id}`, 'codex:another']);
  assert.strictEqual(panel.title, `${ALARM} New conversation`, 'another conversation\'s task changes nothing here');
  core.schedule(['codex:another']);
  assert.strictEqual(panel.title, 'New conversation', 'once none does (paused, deleted, done), the clock goes at once');
  core.schedule([`claude:${id}`]);
  assert.strictEqual(panel.title, 'New conversation', 'a task of another agent\'s conversation with the same id is not this one\'s');

  core.schedule([`${SOURCE}:${id}`]);
  core.ids.add(id);
  core.tell();
  assert.strictEqual(panel.title, `${HOURGLASS} ${ALARM} New conversation`, 'temporary as well: the hourglass first, then the clock');

  control.state.inputAnswer = `${ALARM} ${HOURGLASS} Alarm notes`;
  assert.strictEqual(await control.state.handlers['agentTower.chat.renameConversation'](id), true);
  assert.ok(!String(control.state.inputs[control.state.inputs.length - 1].value).includes(ALARM), 'the rename box has no clock');
  assert.strictEqual(fakeDb().sessions[id].title, 'Alarm notes', 'OpenCode stores the title typed with the marks without them');
  await until(() => panel.title === `${HOURGLASS} ${ALARM} Alarm notes`);
  assert.strictEqual(panel.title, `${HOURGLASS} ${ALARM} Alarm notes`, 'the tab draws both before the new title');
  const listed = await source.runSessionAction('rename', [id], { title: `From the ${ALARM} list` });
  assert.deepStrictEqual(listed.results, [{ sessionId: id, outcome: 'done' }]);
  assert.strictEqual(fakeDb().sessions[id].title, 'From the list', 'a rename from the session list is stored without the clock');

  core.ids.delete(id);
  core.tell();
  await until(() => panel.title === `${ALARM} From the list`);
  assert.strictEqual(panel.title, `${ALARM} From the list`, 'kept, the hourglass goes and the clock stays');
  core.schedule([]);
  assert.strictEqual(panel.title, 'From the list');
  panel.dispose();
});

test('chat/index.js draws the clock wherever it draws the hourglass, and follows the tasks as it follows the temporary ones', () => {
  const src = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  const dressing = src.match(/marks\.withAlarm\(/g) || [];
  assert.ok(dressing.length >= 1, 'the window puts the clock on with title-marks.js withAlarm');
  assert.match(src, /const alarms = scheduledPage\.alarms\(core && core\.scheduledTasks,/, 'from the core\'s scheduledTasks');
  for (const at of ['label: (s) => {', 'titleOf: (id) => {', 'const restoredName = (id, t) => {']) {
    const from = src.indexOf(at);
    assert.ok(from > 0, `${at} is there`);
    assert.match(src.slice(from, from + 400), /dressTitle\(/, `${at} dresses the title with both marks`);
  }
  assert.match(src, /alarm = alarms\.onDidChange\(\(\) => fn\(\)\)/, 'a tab is named again when the clocks change');
  assert.match(src, /subs\.push\(alarms\.onDidChange\(\(\) => nameRestoredSoon\(\)\)\);/, 'and so is a restored tab that has no page yet');
});
