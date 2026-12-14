// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's side of handing a Codex conversation something from elsewhere, as Codex's own extension does it: the
 * Codex source (chat/src/host/engine-source.js) sends a message into the turn that runs, and for a message from another
 * conversation that waits for the user it brings the chat tab forward without the focus while the page adds it after
 * what the box holds (chat/media/codex-composer.js heldText); a conversation that waits for an approval with its tab
 * closed still says which tool it waits for. A supervisor's notice folds to all of its lines on a Codex page
 * (chat/src/notices.js, chat/src/ui/view-model.js, chat/media/agent-own.js). And while the conversation host keeps the
 * supervisors, a window tells its chat pages when the host changes who supervises whom (src/supervisors/table-watch.js).
 * A supervisor's model change in a window that shows a conversation running in the host answers, tells and records the
 * effort it set, before the conversation's own options have caught up (chat/src/host/set-model.js).
 */
const fs = require('fs');
const path = require('path');

const CX = '01a20000-0000-7000-8000-00000000c0e1';
const CX_GONE = '01a20000-0000-7000-8000-00000000c0e2';

module.exports = async ({ eq, root, tmp }) => {
  const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));

  /* ── The Codex source ── */
  {
    const registered = [];
    const core = { registerSource: (s) => { registered.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; } };
    const vscode = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
    const sent = [];
    const revealed = [];
    const drafted = [];
    const snaps = new Map([[CX, { sessionId: CX, title: 'Budget', cwd: '/w', activity: 'stopped' }]]);
    const conv = { unasked: false, runsUnasked() { return this.unasked; } };
    let rows = [];
    const manager = {
      has: (id) => snaps.has(id), snapshot: (id) => (snaps.has(id) ? { ...snaps.get(id) } : null), list: () => [...snaps.values()].map((s) => ({ ...s })),
      get: (id) => (snaps.has(id) ? { conversation: conv } : null),
      panelOf: (id) => (snaps.has(id) ? { viewColumn: 2, reveal: (col, keepFocus) => revealed.push([id, col, keepFocus]) } : null),
      send: (id, text, extra) => sent.push([id, text, extra]), onDidChange: () => ({ dispose() {} }),
    };
    const one = registerAll({ vscode, core, manager, log: () => {}, env: {}, home: tmp('codex-relay-home'), folders: () => ['/w'],
      backend: { listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => 'codex' },
      open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '',
      messages: { madeRequest: async () => true, draft: async (id, text) => { drafted.push([id, text]); return { outcome: 'drafted' }; } } });
    const codex = registered.find((s) => s.id === 'codex');
    eq([await codex.deliverAnswer(CX, 'From the supervisor'), sent], [{ outcome: 'submitted' }, [[CX, 'From the supervisor', { followUp: 'steer' }]]],
      "what is handed to a Codex conversation goes into the turn that runs, as Codex's own extension hands it");
    conv.unasked = true;
    const message = `Message from "Other" (codex:${CX_GONE}), not from the user:\nCheck the totals.`;
    eq([await codex.deliverAnswer(CX, message), drafted, revealed], [{ outcome: 'drafted' }, [[CX, message]], [[CX, 2, true]]],
      'a message from another conversation for the user to send brings its tab forward without the focus, and goes in its box');
    /* A conversation waiting for an approval with no page of it here, as the conversation host runs one. */
    rows = [{ id: CX_GONE, engine: 'codex', title: 'Gone', cwd: '/w', createdAt: 1, lastActiveAt: 2, status: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash' } }];
    const listed = (await codex.listSessions({ folders: ['/w'] })).sessions.find((s) => s.sessionId === CX_GONE);
    eq(listed && [listed.activity, listed.waitingFor], ['waiting', { kind: 'permission', tool: 'Bash' }],
      'one that waits for an approval with its tab closed still says which tool it waits for');
    rows = [{ id: CX_GONE, engine: 'codex', title: 'Gone', cwd: '/w', createdAt: 1, lastActiveAt: 2, status: 'waiting', waitingFor: { kind: 'question', tool: 'x' } }];
    eq((await codex.listSessions({ folders: ['/w'] })).sessions.find((s) => s.sessionId === CX_GONE).waitingFor, { kind: 'question' }, 'and a question names no tool');
    one.dispose();
  }

  /* ── The page: the box, and a notice folded to a line ── */
  {
    const CC = require(path.join(root, 'chat', 'media', 'codex-composer.js'));
    eq([CC.heldText('', 'A'), CC.heldText('Mine', 'A'), CC.heldText('Mine\n', 'A'), CC.heldText('Mine ', 'A')], ['A', 'Mine A', 'Mine\nA', 'Mine A'],
      "the box gets a message from another conversation after what it holds, as Codex's own page adds one");
    const { noticeParts } = require(path.join(root, 'chat', 'src', 'notices.js'));
    const notice = `Supervisor notice from Agent Tower, not a message from the user. Conversations you manage changed:\n- "[B0] Second conversation." (codex:${CX}) finished its turn.\n  Its reply began: "Checked the totals." / "Groceries are over."\n  Now: idle\nRead one with supervise_peek only if you need more.`;
    const p = noticeParts(notice);
    eq([p.label, p.line], ['Supervisor notice from Agent Tower',
      '"[B0] Second conversation." finished its turn. · Its reply began: "Checked the totals." / "Groceries are over." · Now: idle · Read one with supervise_peek only if you need more.'],
    "a notice's line is all of its lines joined with ' · ', the conversations named by title alone, as Codex's own page folds it");
    const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
    const folded = (engine) => {
      let s = vm.initialState();
      s = vm.reduce(s, { type: 'ui.agent', engine }, 1);
      s = vm.reduce(s, { type: 'turnStart', turnId: 't1' }, 2);
      s = vm.reduce(s, { type: 'userMessage', text: notice }, 3);
      return s.items.filter((i) => i.kind === 'aside').pop();
    };
    const O = require(path.join(root, 'chat', 'media', 'agent-own.js'));
    const cx = folded('codex'), oc = folded('opencode');
    eq([O.asideLine(cx), O.asideLine(oc)], [`Supervisor notice from Agent Tower: ${p.line}`, `Supervisor notice from Agent Tower: "[B0] Second conversation." (codex:${CX}) finished its turn.`],
      "a Codex page folds the notice to that line; another agent's page keeps its first line");
  }

  /* ── A model change in a window, for a conversation that runs in the host ── */
  {
    const { createSetModel } = require(path.join(root, 'chat', 'src', 'host', 'set-model.js'));
    const { createModelFiles } = require(path.join(root, 'chat', 'src', 'host', 'model-file.js'));
    const M1 = { id: 'codex/gpt-a', invokeId: 'gpt-a', name: 'GPT A', efforts: ['low', 'high'] }, M2 = { id: 'codex/gpt-b', invokeId: 'gpt-b', name: 'GPT B', efforts: ['low', 'high'] };
    /* What the window reports of the conversation follows the host's events, which come after the call returns. */
    const conv = { modelName: M1.id, effort: 'high', calls: [], options() { return [{ id: 'effort', value: this.effort, values: [{ value: 'low' }, { value: 'high' }] }]; },
      async setModel(m) { this.calls.push(['setModel', m.id]); this.modelName = m.id; }, async setOption(id, v) { this.calls.push(['setOption', id, v]); }, on: () => () => {} };
    const dir = tmp('codex-relay-model');
    const files = createModelFiles({ dir: () => dir, models: () => [M1, M2], as: () => ({ agent: 'codex', prefix: 'codex/' }) });
    const notices = [];
    const s = createSetModel({ manager: { get: () => ({ conversation: conv, state: 'stopped' }) }, models: async () => [M1, M2], engineOf: () => 'codex', files,
      keep: async () => true, title: () => 'Budget', notify: (t) => notices.push(t), language: () => 'en', log: () => {} });
    const r = await s.setModel(CX, { model: 'gpt-b', effort: 'low', by: { key: `codex:${CX_GONE}`, title: 'Lead' } });
    const file = JSON.parse(fs.readFileSync(path.join(dir, `${CX}.model.json`), 'utf8'));
    eq([r.outcome, r.model, r.effort, notices, file.effort, !!file.change], ['set', 'gpt-b', 'low', ['Supervisor "Lead" changed the model of "Budget" to GPT B, effort low, as you asked.'], 'low', true],
      'the answer, the notice and the model file give the effort it set, though the conversation still reports the one before');
  }

  /* ── The supervisors' table while the host keeps them ── */
  {
    const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
    const { createTableWatch } = require(path.join(root, 'src', 'supervisors', 'table-watch.js'));
    const dir = tmp('codex-relay-supervisors');
    fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
    const S = `codex:${CX}`, B = `codex:${CX_GONE}`;
    const stewardsOf = (k) => table.stewardsOf(table.state(dir).table, k).map((s) => ({ key: s, lead: true }));
    const changed = createTableWatch({ dir, stewardsOf });
    const first = changed();
    const again = changed();
    table.setManaged(S, [B], { [B]: 'Gone' }, { dir, title: 'Lead', now: Date.now() });
    eq([first, again, changed(), changed()], [true, false, true, false], 'the window hears once that a supervisor now manages a conversation, and not again while nothing changes');
  }
};
