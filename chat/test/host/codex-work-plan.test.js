// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's side of the work plan plugin in Codex (src/host/codex-work-plan.js), against stand-in engine methods that
 * keep a little state of what Codex holds: what a pass does, the trust dialog, the commands, the row above the plan,
 * and that while Codex loads the same plugin from another marketplace Agent Tower's copy is installed beside it and the
 * row says both run. A few checks run the window's own opener (localOpener) against the stand-in app-server
 * (test/fake-codex-app-server.js), with no real Codex.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { createCodexWorkPlan, localOpener, KEYS, OWN_SWITCHES, COMMANDS, CONTEXT } = require('../../src/host/codex-work-plan');
const { KEYS: WORK_PLAN_KEYS } = require('../../src/host/work-plan');
const hookSettings = require('../../src/shared/hook-settings');
const pythons = require('../../src/claude-workplan/pythons');
const runtime = require('../../src/shared/python-runtime');
const { STORE_FILE } = require('../../src/host/codex-plan-store');
const { fakeEngine, PY, OTHER_ID, HOOK } = require('./fake-codex-engine');

const ROOT = path.join(__dirname, '..', '..', '..');
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-host-codex-wp-')));
/* The engine's work plan methods, as src/engines/codex/plugin.js create() gives them. */
const METHODS = ['pluginStatus', 'installPlugin', 'pluginHooks', 'trustPluginHooks', 'setPluginLoaded', 'pluginTokenMode',
  'writePluginSettings', 'writePluginTimeZone', 'uninstallPlugin', 'findPluginPython', 'dropStrayPlugins'];

/* Every file under the folders, with its size and time, for telling that nothing was written. The findings a pass
   keeps for the next window load (src/host/codex-plan-store.js) are the window's own, and are left out. */
function files(...dirs) {
  const out = [];
  const walk = (d) => {
    let names = [];
    try { names = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    for (const e of names) {
      if (e.name === STORE_FILE) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { out.push(`${p}/`); walk(p); } else { const st = fs.statSync(p); out.push(`${p} ${st.size} ${st.mtimeMs}`); }
    }
  };
  dirs.forEach(walk);
  return out.sort();
}

/* `docs` holds the text document providers the plan registers, by scheme, and `bar` each status bar message. */
function make({ config: cfg = {}, find = async () => PY, download, wanted, timing = {}, cacheStarts = async () => [] } = {}) {
  const home = tmp(), codexHome = tmp(), storage = tmp();
  const { vscode, control } = fake.create();
  Object.assign(control.state.config, cfg);
  const f = fakeEngine(codexHome);
  const shown = [];
  const docs = {};
  const bar = [];
  vscode.workspace.openTextDocument = async (uri) => ({ uri });
  vscode.window.showTextDocument = async (doc) => { shown.push(doc.uri); return {}; };
  vscode.workspace.registerTextDocumentContentProvider = (scheme, provider) => { docs[scheme] = provider; return { dispose() {} }; };
  vscode.window.setStatusBarMessage = (text, ms) => { bar.push([text, ms]); return { dispose() {} }; };
  const plan = createCodexWorkPlan({ vscode, storage, open: f.open, find, home, env: { ...process.env, CODEX_HOME: codexHome },
    zone: () => 'America/Los_Angeles', log: process.env.CXW_LOG ? (l) => console.error(l) : undefined, ...(download ? { download } : {}),
    ...(wanted ? { wanted } : {}), ...timing, cacheStarts });
  return { home, codexHome, storage, vscode, control, plan, f, shown, docs, bar };
}
const said = (t, text) => t.control.state.said.filter((s) => s.message.includes(text));
/* config.toml as Codex would leave it after changing it, dated later than any write before. */
const touchConfig = (t, text, later = 5000) => {
  const f = path.join(t.codexHome, 'config.toml');
  fs.writeFileSync(f, text);
  const at = new Date(Date.now() + later);
  fs.utimesSync(f, at, at);
};

test('a pass in a Codex that loads no other copy of the plugin installs it and does what a window does for it, whatever else is on disk', async () => {
  const t = make();
  /* What an earlier build could leave: a record of its own in <home>/.agent-tower, and another copy's plan folder with
     a window's entry in it. Neither is read. */
  fs.writeFileSync(path.join(t.home, 'switch.json'), JSON.stringify({ format: 1, parts: { codex: { state: 'legacy', since: 1, by: 'host' } } }));
  const otherFolder = path.join(t.codexHome, 'plugins', 'data', 'agent-work-plan-elsewhere', 'windows');
  fs.mkdirSync(otherFolder, { recursive: true });
  fs.writeFileSync(path.join(otherFolder, `${process.pid}.json`), '{}');
  await t.plan.start();
  await t.plan.whenIdle();
  assert.deepEqual(t.f.names(), ['pluginStatus', 'installPlugin', 'pluginTokenMode', 'pluginHooks', 'writePluginSettings', 'writePluginTimeZone'],
    'one session: read, install, then keep the plugin');
  assert.equal(t.f.opens, 1);
  const call = (name) => t.f.calls.find((c) => c[0] === name)[1];
  assert.deepEqual([call('installPlugin'), call('pluginTokenMode'), call('writePluginTimeZone')],
    [{ load: 'keep', python: PY }, { unload: false, python: PY, client: 'unknown-editor', mode: 'all', chosen: true, picked: false }, { zone: 'America/Los_Angeles' }],
    'the first look tells the engine the mode as found, for an editor with no machine id');
  const s = call('writePluginSettings');
  assert.deepEqual([s.marker, s.settings.mode, s.settings.workPlan, s.settings.conversationBrief, s.settings.timeZone, s.settings.skillSearch],
    [t.storage, 'all', true, true, true, 'auto']);
  assert.deepEqual([t.f.st.current, t.f.st.loaded, t.plan.planNotice(), t.control.state.context[CONTEXT]], [true, true, null, true]);
  assert.equal(fs.readFileSync(path.join(t.home, 'switch.json'), 'utf8').includes('"legacy"'), true, 'the record is left as it was');
  assert.equal('takeOver' in t.plan, false, 'there is no take-over to run');
  await t.plan.sync();
  assert.equal(t.f.names().filter((n) => n === 'installPlugin').length, 1, 'a later pass finds Codex\'s copy current and does not install it again');
  t.plan.dispose();
});

test('each pass looks at Codex Plus\'s copy left in Codex\'s cache, from config.toml\'s text, before anything that starts Codex', async () => {
  let starts = [];
  const t = make({ cacheStarts: async () => starts });
  const cache = path.join(t.codexHome, 'plugins', 'cache', 'codex-plus', 'agent-work-plan', '1.0.0');
  fs.mkdirSync(cache, { recursive: true });
  const record = path.join(t.codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower', 'cache-left-codex-plus.json');
  await t.plan.start();
  await t.plan.whenIdle();
  const at = JSON.parse(fs.readFileSync(record, 'utf8')).at;
  assert.equal(at > 0 && fs.existsSync(cache), true, 'the first pass records when it found no entry for Codex Plus\'s copy in config.toml, and leaves the cache');
  starts = [at - 1, at + 1];
  await t.plan.sync();
  assert.equal(fs.existsSync(cache), true, 'a later pass leaves it while a codex program that started before that time is still running');
  starts = [at + 1];
  await t.plan.sync();
  for (let i = 0; i < 50 && fs.existsSync(cache); i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(fs.existsSync(path.join(t.codexHome, 'plugins', 'cache', 'codex-plus')), false, 'and removes it once every codex program running started after that time');
  t.plan.dispose();
});

test('a codex program that started before and ends after the pass: the next timer tick removes the cached copy, with no pass between', async () => {
  let starts = [];
  const t = make({ cacheStarts: async () => starts, timing: { everyMs: 50 } });
  const cache = path.join(t.codexHome, 'plugins', 'cache', 'codex-plus');
  fs.mkdirSync(path.join(cache, 'agent-work-plan', '1.0.0'), { recursive: true });
  fs.mkdirSync(path.join(t.codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower'), { recursive: true });
  fs.writeFileSync(path.join(t.codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower', 'cache-left-codex-plus.json'), JSON.stringify({ at: 1000 }));
  starts = [999];
  await t.plan.start();
  await t.plan.whenIdle();
  assert.equal(fs.existsSync(cache), true, 'the pass leaves it while that program runs');
  const opens = t.f.opens;
  starts = [2000];
  for (let i = 0; i < 100 && fs.existsSync(cache); i++) await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual([fs.existsSync(cache), t.f.opens === opens], [false, true], 'once that program has ended, a tick removes it without starting Codex');
  t.plan.dispose();
});

test('a copy from another marketplace that no installed extension keeps has its registration taken out, and this copy is installed instead of holding back', async () => {
  const t = make();
  t.f.st.others = [OTHER_ID];
  t.f.st.strays = [OTHER_ID];
  touchConfig(t, `[plugins."${OTHER_ID}"]\nenabled = true\n`, 0);
  await t.plan.start();
  await t.plan.whenIdle();
  const names = t.f.names();
  assert.deepEqual(names.slice(0, 4), ['pluginStatus', 'dropStrayPlugins', 'pluginStatus', 'installPlugin'],
    'the stray copy goes, Codex is asked again, and the plugin is installed');
  const asked = t.f.calls.find((c) => c[0] === 'dropStrayPlugins')[1];
  assert.equal(typeof asked.installed, 'function', 'it asks this window and the machine whether the copy\'s extension is installed');
  const row = t.plan.planNotice();
  assert.notEqual(row && row.title, 'Another work plan plugin is loaded in Codex', 'and the row does not say the plugin is held back');
  t.plan.dispose();
});

test('while Codex loads the plugin from another marketplace, a pass installs and loads this one beside it, and the row says both run', async () => {
  const t = make();
  t.f.st.others = [OTHER_ID];
  touchConfig(t, `[plugins."${OTHER_ID}"]\nenabled = true\n`, 0);
  await t.plan.start();
  await t.plan.whenIdle();
  const row = t.plan.planNotice();
  assert.deepEqual([t.f.names().slice(0, 3), t.f.st.current, t.f.st.loaded], [['pluginStatus', 'dropStrayPlugins', 'installPlugin'], true, true],
    'one look at what Codex holds and at whether an installed extension still keeps the other copy, then this copy is installed and loaded');
  assert.deepEqual([!!row, row && row.command, row && row.title, row && row.detail.includes(OTHER_ID), /as well as Agent Tower's copy/.test(row && row.detail)],
    [true, COMMANDS.install, 'Another work plan plugin is loaded in Codex', true, true], 'the row names the other copy and says both copies\' hooks run');
  assert.deepEqual(t.plan.plansFrom(), [], 'the plans are this copy\'s');
  assert.equal(await t.control.state.handlers[COMMANDS.install](), true, 'Install goes ahead beside the other copy');
  assert.equal(said(t, 'is not ready in Codex').length, 0, 'and no "not ready" message appears');
  t.f.st.others = [];
  touchConfig(t, '');
  await t.plan.sync();
  await t.plan.whenIdle();
  assert.equal(t.plan.planNotice(), null, 'once Codex loads no other copy, the row is gone');
  t.plan.dispose();
});

test('when Codex loads another copy as well as this one, the row says both run, and Stop Loading leaves only the other', async () => {
  const t = make();
  t.f.st.current = true; t.f.st.python = PY; t.f.st.loaded = true;
  t.f.st.others = [OTHER_ID];
  await t.plan.start();
  await t.plan.whenIdle();
  let row = t.plan.planNotice();
  assert.deepEqual([t.f.writes().includes('installPlugin'), /as well as Agent Tower's copy/.test(row.detail), /Stop Loading the Work Plan Plugin in Codex/.test(row.detail)],
    [false, true, true], 'nothing is installed again, and the row says both plugins\' hooks run and how to stop this one');
  assert.deepEqual(t.plan.plansFrom(), [], 'while this copy runs too, its own plans are read');
  assert.equal(await t.control.state.handlers[COMMANDS.stop](), true);
  row = t.plan.planNotice();
  assert.deepEqual([t.f.st.loaded, t.f.writes().slice(-1), /and not Agent Tower's copy/.test(row.detail)], [false, ['setPluginLoaded'], true]);
  assert.deepEqual(t.plan.plansFrom(), [path.join(t.codexHome, 'plugins', 'data', 'agent-work-plan-elsewhere')], 'once it stops, the other copy\'s plans are read');
  t.plan.dispose();
});

test('an install that fails gives a row that retries it, and the install command loads the plugin', async () => {
  const t = make();
  t.f.st.installFails = 'Codex\'s cache does not hold this copy of the plugin (files differ)';
  await t.plan.start();
  await t.plan.whenIdle();
  const row = t.plan.planNotice();
  assert.deepEqual([row.command, /files differ/.test(row.detail)], [COMMANDS.install, true]);
  t.f.st.installFails = '';
  assert.equal(await t.control.state.handlers[COMMANDS.install](), true);
  await t.plan.whenIdle();
  assert.deepEqual([t.f.calls.filter((c) => c[0] === 'installPlugin').pop()[1].load, t.plan.planNotice()], [true, null], 'the command loads the plugin');
  t.plan.dispose();
});

test('the Trust command\'s dialog has Codex\'s buttons, and Open Codex settings goes to the settings without trusting anything', async () => {
  const t = make();
  t.f.st.review = [HOOK(0), HOOK(1)];
  await t.plan.start();
  await t.plan.whenIdle();
  t.control.state.answers.push(['Trust the work plan hooks in Codex?', 'Show the hooks'], ['listed in', 'Open Codex settings']);
  await t.control.state.handlers[COMMANDS.trust]();
  assert.deepEqual(said(t, 'Trust the work plan hooks in Codex?')[0].buttons, ['Trust them', 'Show the hooks', 'Open Codex settings']);
  assert.equal(said(t, 'Trust the work plan hooks in Codex?')[0].options.modal, true, 'the command asks in a dialog');
  assert.deepEqual(said(t, 'listed in')[0].buttons, ['Trust them', 'Open Codex settings'], 'the ask after the hooks are shown');
  assert.ok(t.control.state.commands.some((c) => c[0] === 'agentTower.chat.openCodexSettings'), 'Codex Settings opened');
  assert.deepEqual([t.f.calls.filter((c) => c[0] === 'trustPluginHooks').length, t.plan.planNotice().command], [0, COMMANDS.trust], 'nothing trusted, the row still offers it');
  t.plan.dispose();
});

test('after the window installed the plugin by itself, nothing asks to trust its hooks, in a dialog or a notification: not the pass, not a Codex conversation starting or opening', async () => {
  const t = make();
  t.f.st.review = [HOOK(0), HOOK(1)];
  await t.plan.start();
  await t.plan.whenIdle();
  assert.ok(t.f.names().includes('installPlugin'), 'the pass installed the plugin');
  assert.deepEqual([said(t, 'Trust the work plan hooks in Codex?').length, said(t, 'work plan hook').length, (t.plan.planNotice() || {}).command],
    [0, 0, COMMANDS.trust], 'no dialog and no notification; the row above a Codex plan says the hooks wait');
  assert.deepEqual(['offerTrust', 'beforeConversation', 'asking'].filter((k) => k in t.plan), [], 'the plan has no method a newly opened conversation could use to ask');
  assert.equal(t.plan.trustAsk(), null, 'and the window\'s Codex pages ask nothing before a turn');
  t.plan.dispose();
});

test('waitingHooks() gives the hooks waiting for trust as the last pass listed them, and a Codex supervisor is told so once by Agent Tower, until it has received it', async () => {
  const t = make();
  assert.deepEqual(t.plan.waitingHooks(), [], 'none before a pass listed them');
  t.f.st.review = [HOOK(0), HOOK(1, 'modified')];
  await t.plan.start();
  await t.plan.whenIdle();
  const waiting = t.plan.waitingHooks();
  assert.deepEqual(waiting.map((h) => [h.key, h.currentHash, h.trustStatus]), [[HOOK(0).key, HOOK(0).currentHash, HOOK(0).trustStatus], [HOOK(1).key, HOOK(1).currentHash, 'modified']]);
  t.plan.dispose();

  const { createCodexHooksNotice, NOTICE, FILE } = require('../../src/host/codex-hooks-notice');
  const table = require('../../../src/supervisors/table');
  const dir = tmp();
  const SUP = 'codex:019a0000-0000-7000-8000-0000000000a1';
  const IDLE = 'codex:019a0000-0000-7000-8000-0000000000b2';
  const CLAUDE = '5a000000-0000-4000-8000-0000000000c3';
  table.setManaged(SUP, [CLAUDE], { [CLAUDE]: 'c3' }, { dir, title: 'Lead', now: Date.now() });
  table.setManaged(CLAUDE, [IDLE], { [IDLE]: 'b2' }, { dir, title: 'Claude lead', now: Date.now() });
  const sent = [];
  let answer = { outcome: 'notReceived', reason: 'it is waiting for an approval' };
  const notice = createCodexHooksNotice({ dir, isCodex: (s) => s === 'codex', deliver: async (sourceId, sessionId, text) => { sent.push([sourceId, sessionId, text]); return answer; } });
  assert.deepEqual(await notice.look(waiting), [], 'a notice not received is not recorded');
  answer = { outcome: 'submitted', reason: '' };
  assert.deepEqual(await notice.look(waiting), [SUP], 'it is tried again at the next look');
  assert.deepEqual(await notice.look(waiting), [], 'and not sent again for the same hooks');
  assert.deepEqual(sent.map(([s, id]) => [s, id]), [['codex', SUP.slice(6)], ['codex', SUP.slice(6)]], 'only the Codex conversation that supervises others is told, not the one it manages nor a Claude Code supervisor');
  assert.match(sent[0][2], /^Supervisor notice from Agent Tower, not a message from the user: the work plan plugin's hooks in Codex are waiting for the user to trust them again/);
  assert.match(sent[0][2], /Call supervise_list for the list, read the supervisor skill again/);
  assert.ok(sent[0][2].endsWith(require('../../src/notices').NOTICE_END), 'with the end line of every notice');
  assert.equal(sent[0][2], NOTICE);
  assert.deepEqual(await notice.look([HOOK(2)]), [SUP], 'hooks that changed again are told again');
  assert.ok(fs.existsSync(path.join(dir, FILE)), 'what was told is kept beside the table, for the other windows');
  assert.deepEqual(await createCodexHooksNotice({ dir, isCodex: (s) => s === 'codex', deliver: async () => { throw new Error('not again'); } }).look([HOOK(2)]), [],
    'another window sharing the folder does not tell it again');
  assert.deepEqual(await notice.look([]), [], 'with no hook waiting, nobody is told');
});

test('two windows that look at the same waiting hooks at once tell a Codex supervisor once, and a note a window that went away left is passed over once it is old', async () => {
  const { createCodexHooksNotice, FILE, SENDING_MS } = require('../../src/host/codex-hooks-notice');
  const table = require('../../../src/supervisors/table');
  const dir = tmp();
  const SUP = 'codex:019a0000-0000-7000-8000-0000000000d4';
  const CLAUDE = '5a000000-0000-4000-8000-0000000000e5';
  table.setManaged(SUP, [CLAUDE], { [CLAUDE]: 'e5' }, { dir, title: 'Lead', now: Date.now() });
  const sent = [];
  let clock = Date.now();
  const gates = [];
  /* Each window's delivery answers only once the check lets it, as one that takes a while does. */
  const windowAt = (name) => createCodexHooksNotice({ dir, now: () => clock, isCodex: (s) => s === 'codex',
    deliver: (sourceId, sessionId) => { sent.push([name, sessionId]); return new Promise((resolve) => { gates.push(() => resolve({ outcome: 'submitted', reason: '' })); }); } });
  const a = windowAt('a');
  const b = windowAt('b');
  const both = Promise.all([a.look([HOOK(3)]), b.look([HOOK(3)])]);
  await new Promise((r) => setTimeout(r, 50));
  for (const open of gates.splice(0)) open();
  const [byA, byB] = await both;
  assert.deepEqual([sent.length, byA.length + byB.length], [1, 1], 'only one of the two windows delivers the notice');
  assert.deepEqual(await b.look([HOOK(3)]), [], 'and neither tells it again afterwards');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8')).sending, {}, 'the note that it was being told is gone once it was answered');

  /* A window noted that it tells the supervisor of other hooks, and went away before the answer. */
  const record = JSON.parse(fs.readFileSync(path.join(dir, FILE), 'utf8'));
  record.sending = { [SUP]: { sig: require('../../src/host/codex-hooks-notice').signatureOf([HOOK(4)]), at: clock } };
  fs.writeFileSync(path.join(dir, FILE), JSON.stringify(record));
  sent.length = 0;
  const pending = a.look([HOOK(4)]);
  assert.deepEqual(await pending, [], 'while that note is young, another window passes the supervisor over');
  clock += SENDING_MS + 1;
  const late = b.look([HOOK(4)]);
  await new Promise((r) => setTimeout(r, 50));
  for (const open of gates.splice(0)) open();
  assert.deepEqual([await late, sent.map(([n]) => n)], [[SUP], ['b']], 'once it is old, the next look tells it');
});

test('when a message starts a turn, the pages ask to trust the waiting hooks and the turn does not wait for the answer; only the hooks named in the request are trusted, and a changed list brings a new request', async () => {
  const t = make();
  t.f.st.review = [HOOK(0), HOOK(1, 'modified')];
  t.f.st.changeOnTrust = [HOOK(0), HOOK(1, 'modified'), HOOK(2)];
  const asks = [];
  t.plan.onDidChangeTrustAsk((a) => asks.push(a));
  await t.plan.start();
  await t.plan.whenIdle();
  await t.plan.beforeTurn();
  const tail = 'Trusted hooks run outside its sandbox, from your next message.';
  assert.deepEqual(t.plan.trustAsk(), { title: 'Trust work plan hooks?', busy: false,
    detail: `Codex skips 2 work plan hooks until you trust them: 1 has changed since you last trusted it, and 1 is not trusted yet. ${tail}` },
  'the turn goes on with the ask up and unanswered');
  assert.deepEqual([asks.length, said(t, 'Trust the work plan hooks in Codex?').length, t.f.calls.filter((c) => c[0] === 'trustPluginHooks').length], [1, 0, 0],
    'the pages received the ask; no dialog was shown and no hook was trusted');
  await t.plan.beforeTurn();
  assert.equal(asks.length, 1, 'the next turn does not ask again while the first ask is still showing');

  const first = t.plan.answerTrustAsk('trust');
  assert.equal(t.plan.trustAsk().busy, true, 'the ask is marked busy while the trust is being written');
  assert.equal(await first, false, 'the list changed: nothing is trusted');
  assert.match(t.plan.trustAsk().detail, /^Codex skips 3 work plan hooks until you trust them/);
  assert.equal(t.plan.trustAsk().busy, false);
  assert.equal(await t.plan.answerTrustAsk('trust'), true);
  const trusts = t.f.calls.filter((c) => c[0] === 'trustPluginHooks').map((c) => c[1].shown);
  assert.deepEqual(trusts.map((s) => s.length), [2, 3], 'each time exactly the hooks the ask named');
  assert.deepEqual(trusts[0][0], { key: HOOK(0).key, currentHash: HOOK(0).currentHash });
  assert.deepEqual([t.plan.trustAsk(), t.plan.planNotice(), asks[asks.length - 1], said(t, 'Trust the work plan hooks in Codex?').length, t.bar],
    [null, null, null, 0, [['The work plan hooks are trusted.', 4000]]], 'trusted: the ask and the row are gone, and the status bar reports it');
  await t.plan.beforeTurn();
  assert.equal(t.plan.trustAsk(), null, 'with nothing waiting, the next turn asks nothing');

  t.f.st.review = [HOOK(5)];
  await t.control.state.handlers[COMMANDS.install]();
  await t.plan.whenIdle();
  assert.deepEqual([t.plan.planNotice().command, said(t, 'Trust the work plan hooks in Codex?').length], [COMMANDS.trust, 1], 'the Install command asks in its dialog; declined, the row offers the Trust command');
  await t.plan.beforeTurn();
  assert.match((t.plan.trustAsk() || {}).detail || '', /^Codex skips one work plan hook until you trust it/, 'a command\'s dialog left unanswered: the next turn has the pages ask');
  t.control.state.answers.push(['Trust the work plan hooks in Codex?', 'Show the hooks'], ['listed in', 'Trust them']);
  await t.control.state.handlers[COMMANDS.trust]();
  await t.plan.whenIdle();
  assert.deepEqual([t.shown.length, t.f.st.review, t.plan.planNotice(), t.plan.trustAsk()], [1, [], null, null], 'the command shows the hooks and trusts them, and the pages\' ask goes');
  await t.control.state.handlers[COMMANDS.trust]();
  assert.ok(said(t, 'trusted already').length === 1, 'with none waiting it says so');
  t.plan.dispose();
});

test('with this copy already in Codex the same: nothing is asked until a turn, which puts up the pages\' ask; the Trust command asks in a dialog', async () => {
  const t = make();
  t.f.st.current = true; t.f.st.python = PY; t.f.st.loaded = true;
  t.f.st.review = [HOOK(0)];
  await t.plan.start();
  await t.plan.whenIdle();
  assert.deepEqual([said(t, 'Trust the work plan hooks in Codex?').length, t.plan.trustAsk(), !t.f.names().includes('installPlugin')], [0, null, true],
    'nothing asked before a turn');
  await t.plan.beforeTurn();
  assert.deepEqual([said(t, 'Trust the work plan hooks in Codex?').length, t.plan.trustAsk().detail === 'Codex skips one work plan hook until you trust it. Trusted hooks run outside its sandbox, from your next message.',
    (t.plan.planNotice() || {}).command], [0, true, COMMANDS.trust], 'the pages ask, in no dialog or notification; the row above a Codex plan offers the command');
  t.control.state.answers.push(['Trust the work plan hooks in Codex?', 'Trust them']);
  assert.equal(await t.control.state.handlers[COMMANDS.trust](), true);
  const asks = said(t, 'Trust the work plan hooks in Codex?');
  assert.deepEqual([asks.length, asks[0].options.modal, t.f.calls.filter((c) => c[0] === 'trustPluginHooks').length, t.plan.trustAsk()], [1, true, 1, null],
    'the command asks in a dialog, and its trust puts the pages\' ask away');
  t.plan.dispose();
});

test('as a message starts a turn, the pass under way lists the hooks first, and the turn goes on with the pages asking', async () => {
  const t = make();
  t.f.st.review = [HOOK(0), HOOK(1)];
  const checks = [];
  t.plan.onDidChangeChecking((v) => checks.push(v));
  const starting = t.plan.start();
  await t.plan.beforeTurn();
  assert.deepEqual([checks, t.f.names().includes('pluginHooks'), !!t.plan.trustAsk(), t.f.calls.filter((c) => c[0] === 'trustPluginHooks').length],
    [[true, false], true, true, 0], 'the turn waited for the pass that lists the hooks, then went on without waiting for the trust');
  await starting;
  t.plan.dispose();
});

test('Not now puts the pages\' ask away for that list in this window; a list that changes, or another Codex home\'s, is asked about at the next turn', async () => {
  const t = make();
  t.f.st.review = [HOOK(0)];
  await t.plan.start();
  await t.plan.whenIdle();
  await t.plan.beforeTurn();
  assert.ok(t.plan.trustAsk());
  assert.equal(await t.plan.answerTrustAsk('later'), false);
  await t.plan.beforeTurn();
  assert.deepEqual([t.plan.trustAsk(), t.f.calls.filter((c) => c[0] === 'trustPluginHooks').length, (t.plan.planNotice() || {}).command, said(t, 'Trust the work plan hooks in Codex?').length],
    [null, 0, COMMANDS.trust, 0], 'no ask at the next turn, nothing trusted, and the row above the plan offers the command');
  assert.equal(await t.plan.answerTrustAsk('trust'), false, 'with no ask up there is nothing to answer');
  t.f.st.review = [HOOK(0), HOOK(1)];
  await t.control.state.handlers[COMMANDS.install]().catch(() => {});
  t.control.state.answers.length = 0;
  await t.plan.whenIdle();
  t.f.st.review = [HOOK(0), HOOK(2)];
  touchConfig(t, '');
  await t.plan.sync();
  await t.plan.whenIdle();
  await t.plan.beforeTurn();
  assert.match((t.plan.trustAsk() || {}).detail || '', /^Codex skips 2 work plan hooks until you trust them/, 'the ask is about the other list');
  t.plan.dispose();
});

test('the pages\' ask goes once no hook waits, as when another window trusted them, and in Restricted Mode', async () => {
  const t = make();
  t.f.st.review = [HOOK(0)];
  await t.plan.start();
  await t.plan.whenIdle();
  await t.plan.beforeTurn();
  assert.ok(t.plan.trustAsk());
  t.f.st.review = [];
  touchConfig(t, '');
  await t.plan.sync();
  await t.plan.whenIdle();
  assert.equal(t.plan.trustAsk(), null, 'trusted elsewhere: the ask goes');
  const u = make();
  u.f.st.review = [HOOK(0)];
  await u.plan.start();
  await u.plan.whenIdle();
  await u.plan.beforeTurn();
  assert.ok(u.plan.trustAsk());
  u.vscode.workspace.isTrusted = false;
  await u.plan.sync();
  assert.equal(u.plan.trustAsk(), null, 'in Restricted Mode nothing asks');
  t.plan.dispose();
  u.plan.dispose();
});

test('the token mode and the chat\'s own settings decide config.json, Interface unloads the plugin, and Stop Loading leaves it unloaded', async () => {
  const t = make();
  t.f.st.current = true; t.f.st.python = PY; t.f.st.loaded = true;
  await t.plan.start();
  assert.ok(!t.f.names().includes('installPlugin'), 'the copy in Codex is this one');
  const last = () => t.f.calls.filter((c) => c[0] === 'writePluginSettings').pop()[1].settings;
  t.control.setConfig('agentTower.tokenMode', 'custom');
  t.control.setConfig(KEYS.conversationBrief, false);
  await t.plan.whenIdle();
  assert.deepEqual([last().mode, last().conversationBrief, KEYS.timeZone], ['custom', false, 'agentTower.chat.tellCodexYourTimeZone']);
  t.control.setConfig('agentTower.tokenMode', 'interface');
  await t.plan.whenIdle();
  assert.deepEqual([t.f.calls.filter((c) => c[0] === 'pluginTokenMode').pop()[1].unload, t.f.st.loaded, last().mode], [true, false, 'interface']);
  t.control.setConfig('agentTower.tokenMode', 'all');
  await t.plan.whenIdle();
  assert.equal(t.f.calls.filter((c) => c[0] === 'pluginTokenMode').pop()[1].unload, false);
  t.f.st.loaded = true;
  assert.equal(await t.control.state.handlers[COMMANDS.stop](), true);
  assert.deepEqual([t.f.calls.filter((c) => c[0] === 'setPluginLoaded').pop()[1], t.f.st.loaded], [{ enabled: false }, false]);
  t.plan.dispose();
});

test('outside Custom, a switch only Codex conversations have says once that it has no effect, with Switch to Custom; the shared ones are left to the OpenCode work plan', async () => {
  assert.deepEqual(OWN_SWITCHES, ['agentTower.chat.tellCodexYourTimeZone', 'agentTower.chat.codex.wakeUps', 'agentTower.chat.codex.detachedEndNotices']);
  assert.deepEqual(OWN_SWITCHES.filter((k) => Object.values(WORK_PLAN_KEYS).includes(k)), [], 'none of them is one src/host/work-plan.js tells about');
  const t = make({ config: { 'agentTower.tokenMode': 'essential' } });
  t.control.state.answers.push(['agentTower.chat.codex.detachedEndNotices', 'Switch to Custom']);
  for (const key of [...OWN_SWITCHES, KEYS.workPlan, KEYS.conversationBrief]) { t.control.setConfig(key, false); t.control.setConfig(key, true); }
  await new Promise((r) => setImmediate(r));
  await t.plan.whenIdle();
  assert.deepEqual(said(t, 'has no effect until the mode is Custom').map((s) => [s.message, s.buttons]),
    OWN_SWITCHES.map((k) => [`The token mode is Essential features, so ${k} has no effect until the mode is Custom.`, ['Switch to Custom']]));
  assert.deepEqual(t.control.state.configWrites.filter((w) => w[0] === 'agentTower.tokenMode').map((w) => w[1]), ['custom'], 'the button switches the mode to Custom');
  t.plan.dispose();
});

test('with no Python the plugin goes in all the same and the row says nothing of Python; a Python found later is passed on, for this machine\'s record', async () => {
  let python = null;
  const t = make({ find: async () => python });
  await t.plan.start();
  const row = t.plan.planNotice();
  assert.deepEqual([t.f.calls.find((c) => c[0] === 'installPlugin')[1].python, !!row && /Python/.test(row.title)], [null, false]);
  python = PY;
  await t.control.state.handlers[COMMANDS.install]();
  await t.plan.whenIdle();
  assert.deepEqual([t.plan.python, t.f.calls.filter((c) => c[0] === 'installPlugin').pop()[1].python, t.plan.planNotice()], [PY, PY, null]);
  t.plan.dispose();
});

test('nothing runs in Restricted Mode until the workspace is trusted, and the commands are not offered there', async () => {
  const t = make();
  t.vscode.workspace.isTrusted = false;
  await t.plan.start();
  assert.deepEqual([t.f.opens, t.control.state.context[CONTEXT]], [0, false]);
  for (const id of Object.values(COMMANDS)) assert.equal(await t.control.state.handlers[id](), false, `${id} does nothing`);
  assert.equal(t.f.opens, 0);
  t.control.grantTrust();
  await new Promise((r) => setTimeout(r, 50));
  await t.plan.whenIdle();
  assert.deepEqual([t.f.st.current, t.control.state.context[CONTEXT]], [true, true]);
  t.plan.dispose();
});

test('a window disposed while its pass runs shows nothing and writes nothing once the pass goes on', async () => {
  const t = make();
  t.f.st.review = [HOOK(0)];
  let release;
  const held = new Promise((r) => { release = r; });
  const status = t.f.e.pluginStatus;
  t.f.e.pluginStatus = async (o) => { await held; return status(o); };
  const started = t.plan.start();
  await new Promise((r) => setImmediate(r));
  t.plan.dispose();
  release();
  await started;
  await t.plan.whenIdle();
  assert.deepEqual([said(t, 'Trust the work plan hooks in Codex?').length, t.f.writes()], [0, []],
    'the pass that was under way asks nothing and changes nothing in Codex after the window is gone');
});

test('the window\'s opener runs the engine\'s methods against one app-server per session, and its status names a copy from another marketplace', async () => {
  const home = tmp(), codexHome = tmp();
  const fakeServer = path.join(ROOT, 'test', 'fake-codex-app-server.js');
  const extra = path.join(ROOT, 'test', 'fake-codex', 'plugin.js');
  fs.writeFileSync(path.join(codexHome, 'config.toml'), `[plugins."${OTHER_ID}"]\nenabled = true\n[plugins."agent-work-plan@stopped"]\nenabled = false\n`);
  const started = [];
  const { startAppServer } = require('../../../src/engines/codex/app-server');
  const open = localOpener({ channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env: { FAKE_CODEX_EXTRA: extra, CODEX_HOME: codexHome } }],
    env: process.env, home, start: async (launch, opts) => { const h = await startAppServer(launch, opts); started.push(h); return h; } });
  const r = await open(async (e) => {
    const methods = Object.keys(e).sort();
    const before = started.length;
    const st = await e.pluginStatus({ python: null });
    const hooks = await e.pluginHooks({ cwds: [] });
    const install = await e.installPlugin({ python: null });
    return { methods, before, st, hooks, install, after: started.length };
  });
  assert.deepEqual(r.methods, METHODS.slice().sort(), 'the engine gives these methods and no others');
  assert.deepEqual([r.before, r.after, r.st.others, r.st.home, r.hooks.review, r.install.skipped, fs.existsSync(path.join(home, 'marketplace'))],
    [0, 1, [OTHER_ID], codexHome, [], undefined, true],
    'one app-server for the session; the copy Codex loads from another marketplace is named, the stopped one is not, and the install goes ahead beside the one Codex loads');
  assert.ok(started[0].exited, 'the app-server is stopped when the session ends');
});

test('the opener logs no end of an app-server it stopped, and one that ended on its own once for each reason, across window loads', async () => {
  const storage = tmp();
  const lines = [];
  const stamp = (n) => `\x1b[2m2026-12-15T16:0${n}:17.588832Z\x1b[0m`;
  let n = 0;
  /* As startAppServer logs it: the end of one stopped, or of one that exited by itself as it started. */
  const start = (own) => async (launch, opts) => {
    n++;
    if (own) opts.log(`codex app-server ended: codex app-server exited (code 1); stderr: ${stamp(n)} ERROR no auth`);
    return { info: {}, request: async () => ({}), stop: async () => { if (!own) opts.log(`codex app-server ended: codex app-server exited (code 0); stderr: ${stamp(n)} ERROR bubblewrap`); } };
  };
  const load = async (own) => {
    const open = localOpener({ channels: () => [{ name: 'Test', program: process.execPath, args: [], env: {} }], env: process.env, storage, home: tmp(),
      log: (l) => lines.push(l), start: start(own) });
    await open(async (e) => { await e.pluginStatus({ python: null }).catch(() => null); });
    return lines.filter((l) => l.includes('app-server ended')).length;
  };
  assert.deepEqual([await load(false), await load(false)], [0, 0], 'the end of an app-server the pass stopped is not logged');
  assert.deepEqual([await load(true), await load(true)], [1, 1], 'one that ended on its own is logged at the first load, not at the next with the same reason');
  assert.equal(await load(false), 1, 'an app-server that ran and was stopped logs nothing');
  assert.equal(await load(true), 2, 'after it, the same reason is logged again');
});

test('agentTower.chat.replyImages goes with the settings config.json is written from, outside Interface features, which adds no note on reply images', async () => {
  const t = make();
  t.f.st.current = true; t.f.st.python = PY; t.f.st.loaded = true;
  await t.plan.start();
  const last = () => t.f.calls.filter((c) => c[0] === 'writePluginSettings').pop()[1].settings;
  assert.equal(last().replyImages, true);
  t.control.setConfig('agentTower.chat.replyImages', false);
  await t.plan.whenIdle();
  assert.equal(last().replyImages, false, 'a change writes it again');
  t.plan.dispose();
  const { settingsValues } = require('../../../src/engines/codex/plugin');
  assert.deepEqual([settingsValues({}).replyImages, settingsValues({ replyImages: false }).replyImages, settingsValues({ mode: 'interface', replyImages: true }).replyImages],
    [true, false, false]);
});

test('agentTower.chat.codex.wakeUps goes with the settings config.json is written from, and a change of it writes them again', async () => {
  const t = make();
  t.f.st.current = true; t.f.st.python = PY; t.f.st.loaded = true;
  await t.plan.start();
  const last = () => t.f.calls.filter((c) => c[0] === 'writePluginSettings').pop()[1].settings;
  assert.equal(last().wakeUps, true);
  t.control.setConfig('agentTower.chat.codex.wakeUps', false);
  await t.plan.whenIdle();
  assert.equal(last().wakeUps, false, 'a change writes it again');
  t.plan.dispose();
});

test('in a Codex home with nothing of the plugin, the window\'s pass installs it through the opener into this plugin\'s plan folder', async () => {
  const home = tmp(), codexHome = tmp(), storage = tmp();
  const fakeServer = path.join(ROOT, 'test', 'fake-codex-app-server.js');
  const extra = path.join(ROOT, 'test', 'fake-codex', 'plugin.js');
  const { vscode, control } = fake.create();
  const plan = createCodexWorkPlan({ vscode, storage, home, find: async () => PY, env: process.env, zone: () => 'America/Los_Angeles',
    channels: () => [{ name: 'Test', program: process.execPath, args: [fakeServer], env: { FAKE_CODEX_EXTRA: extra, CODEX_HOME: codexHome } }] });
  await plan.start();
  await plan.whenIdle();
  const config = fs.readFileSync(path.join(codexHome, 'config.toml'), 'utf8');
  const planDir = path.join(codexHome, 'plugins', 'data', 'agent-work-plan-agent-tower');
  assert.deepEqual([config.includes('[plugins."agent-work-plan@agent-tower"]'), fs.existsSync(path.join(planDir, 'config.json')),
    fs.existsSync(hookSettings.zoneFile(planDir, pythons.machineName())), fs.existsSync(path.join(home, 'switch.json')), plan.planNotice() && plan.planNotice().command],
  [true, true, true, false, COMMANDS.trust], 'registered, its settings and the time zone in its own plan folder, no record written, and its hooks offered for trust');
  control.state.answers.push(['Trust the work plan hooks in Codex?', 'Trust them']);
  assert.equal(await control.state.handlers[COMMANDS.trust](), true);
  assert.deepEqual([plan.planNotice(), /trusted_hash/.test(fs.readFileSync(path.join(codexHome, 'config.toml'), 'utf8'))], [null, true], 'and once trusted, the row is gone');
  plan.dispose();
});

test('Show Status lines: who looks after the plugin, what to fix first, the launcher its hooks start and the plans folder', async () => {
  const t = make();
  const launcher = path.join(t.home, 'bin', process.platform === 'win32' ? 'run-node.cmd' : 'run-node');
  assert.deepEqual((await t.plan.statusLines({ planDir: '/plans' })).slice(2),
    [`Codex work plan, the hooks start: ${launcher}, Agent Tower's Node launcher`, 'Codex plans: /plans'], 'before any pass');
  await t.plan.start();
  await t.plan.whenIdle();
  const lines = await t.plan.statusLines({ planDir: '/plans' });
  assert.equal(lines[0], 'Codex work plan: Agent Tower looks after the plugin');
  assert.match(lines[1], /^Codex work plan, to fix first: /);
  assert.equal(lines[2], `Codex work plan, the hooks start: ${launcher}, Agent Tower's Node launcher`);
  assert.equal(lines[3], 'Codex plans: /plans');
  t.plan.dispose();
  const none = make({ find: async () => null });
  await none.plan.start();
  await none.plan.whenIdle();
  const n = await none.plan.statusLines();
  assert.equal([/Python/.test(n[1]), n[2]].join('\n'), [false, `Codex work plan, the hooks start: ${path.join(none.home, 'bin', process.platform === 'win32' ? 'run-node.cmd' : 'run-node')}, Agent Tower's Node launcher`].join('\n'),
    'with no Python found, nothing about Python is to be fixed first');
  assert.equal(n.length, 3, 'without a plans folder there is no line for it');
  none.plan.dispose();
});

test('a change to Codex\'s config.toml starts a pass soon, without waiting ten minutes', async () => {
  const t = make({ timing: { soonMs: 20, watchMs: 20 } });
  t.f.st.others = [OTHER_ID];
  touchConfig(t, `[plugins."${OTHER_ID}"]\nenabled = true\n`, 0);
  await t.plan.start();
  await t.plan.whenIdle();
  assert.equal(t.plan.planNotice() && t.plan.planNotice().title, 'Another work plan plugin is loaded in Codex');
  t.f.st.others = [];
  /* The watch compares config.toml with the file as it was at its first look, which happens a moment after start()
     returns, with nothing to tell when; a change made before that look is not a change to it. So the file is written
     again, dated later each time, until a pass has looked again: the watch sees every write made after its first look.
     The bound only ends a run that hangs. */
  const looks = () => t.f.names().filter((n) => n === 'pluginStatus').length;
  const first = looks();
  const end = Date.now() + 60000;
  for (let n = 0; looks() === first && Date.now() < end; n++) {
    touchConfig(t, '', 5000 + n * 1000);
    await new Promise((r) => setTimeout(r, 50));
  }
  await t.plan.whenIdle();
  assert.deepEqual([looks() > first, t.plan.planNotice()], [true, null], 'the other copy gone from config.toml, a pass runs again at once and the row disappears');
  t.plan.dispose();
});

test('a change to config.toml made before the watch has taken its first look still starts a pass soon', async () => {
  /* fs.watchFile takes the file as it is at its first look, made later than the call on a busy machine, and a change
     before that look is not one it reports. Here the watch is put on 300 ms late, after the change. */
  const realWatch = fs.watchFile;
  fs.watchFile = (f, opts, fn) => { const t = setTimeout(() => realWatch(f, opts, fn), 300); if (t.unref) t.unref(); };
  try {
    const t = make({ timing: { soonMs: 20, watchMs: 20 } });
    t.f.st.others = [OTHER_ID];
    touchConfig(t, `[plugins."${OTHER_ID}"]\nenabled = true\n`, 0);
    await t.plan.start();
    await t.plan.whenIdle();
    const first = t.f.names().filter((n) => n === 'pluginStatus').length;
    t.f.st.others = [];
    touchConfig(t, '', 5000);
    /* Waits for the next pass to look at Codex. */
    const end = Date.now() + 10000;
    while (t.f.names().filter((n) => n === 'pluginStatus').length === first && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
    await t.plan.whenIdle();
    assert.equal(t.plan.planNotice(), null, 'the change made before the watch\'s first look still starts a pass, which clears the row');
    t.plan.dispose();
  } finally { fs.watchFile = realWatch; }
});

const TRUST_ASK = 'Trust the work plan hooks in Codex?';
/* python.org's build stands in for this machine's while fn runs, as on Windows; with `none`, no build does, as on macOS and Linux. */
async function withBuild(fn, { none = false } = {}) {
  const was = runtime.build;
  runtime.build = none ? () => null : () => ({ name: 'amd64', sha256: '0', size: 1, url: 'https://python.invalid/python-embed-amd64.zip' });
  try { return await fn(); } finally { runtime.build = was; }
}

test('the trust dialog counts the hooks that changed and those not trusted yet with has or have and it or them, and names one hook\'s command or the hooks\' commands', async () => {
  const detailOf = async (review) => {
    const t = make();
    t.f.st.review = review;
    await t.plan.start();
    await t.plan.whenIdle();
    await t.control.state.handlers[COMMANDS.trust]();
    t.plan.dispose();
    return said(t, TRUST_ASK)[0].options.detail;
  };
  const tail = 'Codex runs trusted hooks outside its sandbox. Choose "Show the hooks" to review';
  assert.deepEqual(await Promise.all([
    detailOf([HOOK(0, 'modified'), HOOK(1), HOOK(2)]),
    detailOf([HOOK(0, 'modified'), HOOK(1, 'modified'), HOOK(2)]),
    detailOf([HOOK(0)]),
    detailOf([HOOK(0, 'modified')]),
    detailOf([HOOK(0, 'modified'), HOOK(1, 'modified')]),
  ]), [
    `3 work plan hooks need your trust: 1 has changed since you last trusted it, and 2 are not trusted yet. ${tail} the hooks' commands.`,
    `3 work plan hooks need your trust: 2 have changed since you last trusted them, and 1 is not trusted yet. ${tail} the hooks' commands.`,
    `One work plan hook needs your trust. ${tail} the hook's command.`,
    `One work plan hook needs your trust: it has changed since you last trusted it. ${tail} the hook's command.`,
    `2 work plan hooks need your trust: all 2 have changed since you last trusted them. ${tail} the hooks' commands.`,
  ]);
  const t = make();
  t.f.st.review = [HOOK(0, 'modified')];
  await t.plan.start();
  await t.plan.whenIdle();
  await t.plan.beforeTurn();
  assert.equal(t.plan.trustAsk().detail, 'Codex skips one work plan hook until you trust it: it has changed since you last trusted it. '
    + 'Trusted hooks run outside its sandbox, from your next message.', 'the pages\' ask says why it waits in the dialog\'s words');
  t.plan.dispose();
});

test('when Codex\'s home changes while the trust dialog is open, nothing is trusted there and the hooks are listed and asked about again', async () => {
  const t = make();
  t.f.st.review = [HOOK(0)];
  const moved = tmp();
  let asked = 0;
  const warn = t.vscode.window.showWarningMessage;
  t.vscode.window.showWarningMessage = async (text, ...rest) => {
    await warn(text, ...rest);
    if (!String(text).includes(TRUST_ASK)) return undefined;
    if (++asked === 1) t.f.st.home = moved;
    return 'Trust them';
  };
  await t.plan.start();
  await t.plan.whenIdle();
  await t.control.state.handlers[COMMANDS.trust]();
  const names = t.f.names();
  assert.deepEqual([asked, names.filter((n) => n === 'trustPluginHooks').length, names.filter((n) => n === 'pluginHooks').length], [2, 1, 3],
    'two answers to the trust dialog, the trust written once, and the hooks listed three times');
  assert.ok(names.lastIndexOf('pluginHooks') < names.indexOf('trustPluginHooks'), 'the trust is written after the last list');
  assert.equal(t.plan.planNotice(), null);
  t.plan.dispose();
});

test('when Codex\'s home changes while the pages ask, Trust them writes nothing and the ask names the hooks of the new home', async () => {
  const t = make();
  t.f.st.review = [HOOK(0)];
  await t.plan.start();
  await t.plan.whenIdle();
  await t.plan.beforeTurn();
  t.f.st.home = tmp();
  assert.equal(await t.plan.answerTrustAsk('trust'), false);
  assert.deepEqual([t.f.calls.filter((c) => c[0] === 'trustPluginHooks').length, !!t.plan.trustAsk()], [0, true], 'nothing trusted, the ask still up');
  assert.equal(await t.plan.answerTrustAsk('trust'), true);
  assert.deepEqual([t.f.calls.filter((c) => c[0] === 'trustPluginHooks').length, t.plan.trustAsk(), t.plan.planNotice()], [1, null, null]);
  t.plan.dispose();
});

test('"Work plan hooks" lists the hooks from the plugin, and says what run-event.py runs on each event when a listed hook calls it', async () => {
  const docOf = async (review, command = false) => {
    const t = make();
    t.f.st.review = review;
    await t.plan.start();
    await t.plan.whenIdle();
    if (command) {
      t.control.state.answers.push([TRUST_ASK, 'Show the hooks']);
      await t.control.state.handlers[COMMANDS.trust]();
    } else {
      await t.plan.beforeTurn();
      await t.plan.answerTrustAsk('show');
      assert.ok(t.plan.trustAsk(), 'Show the hooks leaves the ask up');
    }
    t.plan.dispose();
    return { text: t.docs['agenttower-codex-hooks'].provideTextDocumentContent(), home: t.codexHome, shown: t.shown.length };
  };
  const a = await docOf([HOOK(0)]);
  const lines = a.text.split('\n');
  assert.equal(lines[0], `Codex is asking you to trust these hooks from the work plan plugin installed in ${a.home}:`);
  assert.equal(lines[2], `stop (not trusted yet): ${HOOK(0).command}`);
  assert.equal(lines[4], 'For each of the four events below, the listed command calls run-event.py, which runs the plugin\'s other scripts for that event '
    + 'one after another and sends their combined output to Codex.');
  assert.match(a.text, /If Agent Tower's setting for images in replies is on, they tell the model that the chat page shows images and how to link one\./);
  assert.match(a.text, /\nAfter compaction, they repeat the time-zone and reply-image notes that compaction dropped\.\n\nYou can also trust them in Codex: Settings > Hooks\.\n$/);
  assert.equal(a.shown, 1, 'the document is opened');
  const b = await docOf([{ ...HOOK(0), command: 'python3 "/x/hooks/guard-work-plan.py" "/x/data"' }], true);
  assert.equal(/run-event\.py, which runs/.test(b.text), false, 'without a hook that calls run-event.py there is no note');
  assert.equal(b.shown, 1, 'the dialog\'s Show the hooks opens the same document');
});

test('while the work plan does not run, the pass at start installs nothing and asks nothing; the Install command still installs, and a mode that runs it makes the pass', async () => {
  for (const config of [{ 'agentTower.tokenMode': 'interface' }, { 'agentTower.tokenMode': 'custom', [KEYS.workPlan]: false }]) {
    const t = make({ config });
    t.f.st.review = [HOOK(0)];
    await t.plan.start();
    await t.plan.whenIdle();
    assert.deepEqual([t.f.names().filter((n) => /^(installPlugin|pluginHooks|trustPluginHooks)$/.test(n)), said(t, TRUST_ASK).length, t.plan.planNotice()],
      [[], 0, null], `${JSON.stringify(config)}: no install, no list of the hooks, no ask, no row`);
    assert.ok(t.f.names().includes('writePluginSettings'), 'config.json is written all the same');
    t.plan.dispose();
  }
  const t = make({ config: { 'agentTower.tokenMode': 'interface' } });
  await t.plan.start();
  await t.plan.whenIdle();
  t.control.setConfig('agentTower.tokenMode', 'all');
  await t.plan.whenIdle();
  assert.deepEqual(t.f.calls.filter((c) => c[0] === 'installPlugin').map((c) => c[1]), [{ load: 'keep', python: PY }], 'the mode that runs the work plan installs it');
  t.plan.dispose();
  const u = make({ config: { 'agentTower.tokenMode': 'custom', [KEYS.workPlan]: false } });
  await u.plan.start();
  await u.plan.whenIdle();
  assert.equal(await u.control.state.handlers[COMMANDS.install](), true);
  assert.deepEqual(u.f.calls.filter((c) => c[0] === 'installPlugin').map((c) => c[1].load), [true], 'the Install command installs it');
  u.plan.dispose();
});

test('in Restricted Mode each work plan command says that nothing is installed or changed', async () => {
  const t = make();
  t.vscode.workspace.isTrusted = false;
  for (const id of [COMMANDS.install, COMMANDS.stop, COMMANDS.trust]) assert.equal(await t.control.state.handlers[id](), false, id);
  assert.equal(said(t, 'In Restricted Mode nothing is installed or changed. Trust the workspace first.').length, 3);
  assert.equal(t.f.opens, 0);
  t.plan.dispose();
});

test('with no Python found, the Codex work plan shows no Python row and offers no download: its hooks and MCP server start Node', async () => {
  for (const none of [true, false]) {
    await withBuild(async () => {
      const t = make({ find: async () => null, download: async () => { throw new Error('not asked for'); } });
      await t.plan.start();
      await t.plan.whenIdle();
      const row = t.plan.planNotice();
      assert.equal(!row || !/Python/.test(`${row.title} ${row.description} ${row.detail}`), true, `the row above the plan says nothing of Python: ${row && row.title}`);
      assert.deepEqual(t.f.calls.filter((c) => c[0] === 'installPlugin').map((c) => c[1].python), [null], 'the pass installs the plugin all the same');
      t.f.st.current = false;
      await t.control.state.handlers[COMMANDS.install]();
      assert.deepEqual([said(t, 'Work plans need Python 3').length, t.control.state.said.filter((x) => x.options && x.options.modal).length,
        t.control.state.progress.length, t.f.calls.filter((c) => c[0] === 'installPlugin').length],
      [0, 0, 0, 2], 'the Install command installs it with no question about Python and no download');
      assert.equal(Object.keys(t.control.state.handlers).some((id) => /downloadPython/.test(id)), false, 'there is no command to download Python for Codex');
      t.plan.dispose();
    }, none ? { none: true } : undefined);
  }
});

test('Stop Loading says the plugin stays installed with its hooks still trusted', async () => {
  const t = make();
  t.f.st.current = true; t.f.st.python = PY; t.f.st.loaded = true;
  assert.equal(await t.control.state.handlers[COMMANDS.stop](), true);
  assert.deepEqual(said(t, 'will not load the work plan plugin').map((s) => s.message), ['Codex will not load the work plan plugin. It stays installed, '
    + 'with its hooks still trusted; run "Agent Tower: Install the Work Plan Plugin into Codex" to load it again.']);
  t.plan.dispose();
});

test('after the window installs or loads the plugin again and no hook waits for trust, the status bar says so for 4 seconds; not when Codex already held this copy, nor for the Install command', async () => {
  const t = make();
  await t.plan.start();
  await t.plan.whenIdle();
  assert.deepEqual(t.bar, [['The work plan hooks are trusted.', 4000]]);
  t.plan.dispose();
  const c = make();
  c.f.st.current = true; c.f.st.python = PY; c.f.st.loaded = true;
  await c.plan.start();
  await c.plan.whenIdle();
  assert.equal(await c.control.state.handlers[COMMANDS.install](), true);
  assert.deepEqual([c.bar, said(c, 'is installed in Codex, and its hooks are trusted').length], [[], 1]);
  c.control.setConfig('agentTower.tokenMode', 'interface');
  await c.plan.whenIdle();
  c.control.setConfig('agentTower.tokenMode', 'all');
  await c.plan.whenIdle();
  assert.deepEqual(c.bar, [['The work plan hooks are trusted.', 4000]], 'loaded again by the mode, with nothing waiting');
  c.plan.dispose();
});

test('after returning from Interface features, the plugin follows the mode with the Python found at that point, and hooks waiting for trust are asked about at the next turn', async () => {
  let python = null;
  const t = make({ find: async () => python });
  t.f.st.current = true; t.f.st.python = null; t.f.st.loaded = true;
  t.f.st.review = [HOOK(0)];
  await t.plan.start();
  await t.plan.whenIdle();
  t.control.setConfig('agentTower.tokenMode', 'interface');
  await t.plan.whenIdle();
  python = PY;
  t.control.setConfig('agentTower.tokenMode', 'all');
  await t.plan.whenIdle();
  assert.deepEqual(t.f.calls.filter((c) => c[0] === 'pluginTokenMode').pop()[1], { unload: false, python: PY, client: 'unknown-editor', mode: 'all', chosen: false, picked: true },
    'a mode picked in the window is told to the engine as picked');
  assert.deepEqual([said(t, TRUST_ASK).length, t.plan.trustAsk()], [0, null], 'nothing is asked as the mode loads the plugin again');
  await t.plan.beforeTurn();
  assert.ok(t.plan.trustAsk(), 'at the next turn the pages ask');
  t.plan.dispose();
});

test('the row for a failed install says "<step> failed. <reason>", that there was no reason, or that no codex program was found to start', async () => {
  const rowOf = async (set) => {
    const t = make();
    set(t.f.st);
    await t.plan.start();
    await t.plan.whenIdle();
    t.plan.dispose();
    const r = t.plan.planNotice();
    return [r.title, r.detail, r.command];
  };
  const until = 'Until this succeeds nothing writes a work plan, so the plan stays empty.';
  const title = 'The plugin that writes work plans is not installed';
  assert.deepEqual(await rowOf((st) => { st.installFails = 'Codex said no.'; }), [title, `Installing it into Codex failed. Codex said no. ${until}`, COMMANDS.install]);
  assert.deepEqual(await rowOf((st) => { st.installFails = new Error(''); }), [title, `Installing it into Codex failed. It gave no reason. ${until}`, COMMANDS.install]);
  assert.deepEqual(await rowOf((st) => { st.statusFails = Object.assign(new Error('no codex program'), { code: 'ENOCODEX' }); }),
    [title, `Finding the codex program of the Codex extension failed. It is looked for in that extension's bin folder, and on PATH. ${until}`, COMMANDS.install]);
});

test('the MCP server\'s header says the window checks a call against the conversation\'s events', () => {
  for (const name of ['plan-mcp.js']) {
    const text = fs.readFileSync(path.join(ROOT, 'chat', 'codex-plugin', 'agent-work-plan', 'hooks', name), 'utf8').replace(/\n \* ?/g, '\n');
    assert.match(text, /The window checks that this conversation made the call, from its\nevents\./, name);
  }
});
