// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's model change, its unwatched-wait notices and its wait notices, as a window and the conversation host
 * carry them out for a Claude Code conversation:
 *   - with rememberModelPerConversation or rememberEffortPerConversation off, a change that needs it is refused in the
 *     same words in a window (chat/src/host/set-model.js) and in the host (src/agent-host/module-api.js), and nothing
 *     is set or kept; with them on, the change is made, and the chat tabs that show the conversation are told the new
 *     model at once (`changed`), which a tab shows as if the model had been picked there (ChatPanel modelChanged);
 *   - a Claude Code conversation idle 30 minutes with a plan row waiting on a build is reported to its lead, under its
 *     own source id, unless its engine's pending event lists something it waits for
 *     (chat/src/host/unwatched.js, session-manager.js `waits`); its plan is read from its own agent's folder;
 *   - a notice of a conversation waiting for an approval says that only the user can answer it and that a message
 *     does not reach it meanwhile (src/supervisors/table.js noticeText);
 *   - the Answer view's courier records each text it hands a source as typed for someone else (src/answers.js
 *     throughSources, src/supervisors/typed.js).
 */
const fs = require('fs');
const path = require('path');

const CL = '6b000000-0000-4000-8000-0000000000a1';
const LEAD = { sourceId: 'claude-code', sessionId: '6b000000-0000-4000-8000-0000000000b2', title: 'Lead', open: true };

module.exports = async ({ eq, tmp, root, wait }) => {
  const { createSetModel, rememberRefusal } = require(path.join(root, 'chat', 'src', 'host', 'set-model.js'));
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const { createUnwatched, IDLE_MS } = require(path.join(root, 'chat', 'src', 'host', 'unwatched.js'));
  const createManager = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js')).createSessionManager;
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const answers = require(path.join(root, 'src', 'answers.js'));
  const typed = require(path.join(root, 'src', 'supervisors', 'typed.js'));

  /* ── Model changes and the remember settings ── */
  const OPUS = { id: 'claude/opus-x', name: 'Opus X', efforts: ['low', 'high'] };
  const SONNET = { id: 'claude/sonnet-x', name: 'Sonnet X', efforts: ['low', 'high'] };
  const conv = { modelName: OPUS.id, effort: 'high', set: [],
    options() { return [{ id: 'effort', value: this.effort, values: [{ value: 'low' }, { value: 'high' }] }]; },
    async setModel(m) { this.set.push(m.id); this.modelName = m.id; },
    async setOption(id, v) { if (id === 'effort') { this.set.push(v); this.effort = v; } } };
  const written = [], kept = [], changed = [];
  const files = { currentOf: (c) => ({ model: c.modelName, effort: c.effort, efforts: ['low', 'high'] }), write: (id) => written.push(id), writeKept: (id) => written.push(id), read: () => ({}) };
  let remember = { model: false, effort: true };
  let entry = { conversation: conv, state: 'stopped' };
  const s = createSetModel({ manager: { get: () => entry }, models: async () => [OPUS, SONNET], engineOf: () => 'claude', files, keep: async (id, c) => { kept.push(c); return true; },
    title: () => 'Budget', notify: () => {}, language: () => 'en', log: () => {}, changed: (id, m) => changed.push([id, m ? m.id : null]), remember: () => remember, section: 'agentTower.chat' });
  const r1 = await s.setModel(CL, { model: 'claude/sonnet-x', by: { key: LEAD.sessionId, title: 'Lead' } });
  eq([r1.outcome, r1.reason, conv.set, written, changed], ['refused', 'agentTower.chat.rememberModelPerConversation is off in this window, so a model chosen for one conversation would not be kept for it', [], [], []],
    'with rememberModelPerConversation off, a supervisor does not change a Claude Code conversation\'s model, saying why');
  remember = { model: true, effort: false };
  const r2 = await s.setModel(CL, { effort: 'low', by: { key: LEAD.sessionId, title: 'Lead' } });
  eq([r2.outcome, /rememberEffortPerConversation is off/.test(r2.reason), conv.set], ['refused', true, []], 'with rememberEffortPerConversation off, nor its effort');
  entry = null;
  const r3 = await s.setModel(CL, { effort: 'low', by: { key: LEAD.sessionId, title: 'Lead' } });
  eq([r3.outcome, kept], ['refused', []], 'nor is a choice kept for a conversation no window shows');
  entry = { conversation: conv, state: 'stopped' };
  remember = { model: true, effort: true };
  const r4 = await s.setModel(CL, { model: 'claude/sonnet-x', by: { key: LEAD.sessionId, title: 'Lead' } });
  eq([r4.outcome, conv.set, changed], ['set', [SONNET.id], [[CL, SONNET.id]]], 'with both on, the model changes and the tabs that show it are told the new model at once');
  eq(rememberRefusal({ model: false, effort: false }, { model: '', effort: '' }), '', 'a request that changes nothing the settings keep is not refused for them');

  /* The conversation host, with no window showing the conversation. */
  let hostRemember = { model: false, effort: true };
  const choices = [];
  const backend = { engine: (e) => (e === 'claude' ? { setRemember: async () => ({ ...hostRemember }) } : null), listModels: async () => [OPUS, SONNET],
    keepSupervisorChoice: async (id, c) => { choices.push([id, c]); return true; } };
  const { api } = createModuleApi({ records: new Map(), backend: () => backend, stateOf: () => 'stopped', log: () => {} });
  const h1 = await api.setModel(`claude:${CL}`, { model: 'sonnet-x', effort: '' });
  eq([h1.outcome, /rememberModelPerConversation is off/.test(h1.reason), choices], ['refused', true, []], 'the host refuses it the same way, keeping nothing');
  hostRemember = { model: true, effort: true };
  const h2 = await api.setModel(`claude:${CL}`, { model: 'sonnet-x', effort: '', by: { key: LEAD.sessionId, title: 'Lead' } });
  eq([h2.outcome, choices.length], ['set', 1], 'and keeps the choice once the setting is on');
  {
    /* A conversation the host runs: the change is for it alone, which the Claude Code engine takes as a change that
       leaves the user settings as they are (src/engines/claude/index.js setModel). */
    const ID2 = '6b000000-0000-4000-8000-0000000000a3';
    const calls = [];
    const running = { modelName: OPUS.id, getModel() { return this.modelName; }, options: () => [], async setModel(m, how) { calls.push([m.id, how]); this.modelName = m.id; } };
    const recs = new Map([[`claude:${ID2}`, { conv: running, engine: 'claude', id: ID2 }]]);
    const { api: hostApi } = createModuleApi({ records: recs, backend: () => backend, stateOf: () => 'idle', log: () => {} });
    const h3 = await hostApi.setModel(`claude:${ID2}`, { model: 'sonnet-x', effort: '', by: { key: LEAD.sessionId, title: 'Lead' } });
    eq([h3.outcome, calls], ['set', [[SONNET.id, { forNew: false }]]], 'the host changes the model of a Claude Code conversation it runs for that conversation alone');
  }
  {
    const { planOf } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
    const file = path.join(path.dirname(planOf('claude', CL)), `${CL}.model.json`);
    const kept = (() => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { error: e.code }; } })();
    const change = kept.change || {};
    eq([kept.agent, kept.model, change.by, change.byTitle, change.told], ['claude-code', 'sonnet-x', LEAD.sessionId, 'Lead', false],
      'its model file records the new model and the supervisor\'s change, not told yet, for the window that next shows it');
  }

  /* A tab shows the new model at once. */
  const { ChatPanel } = require(path.join(root, 'chat', 'src', 'ui', 'chat-panel.js'));
  const posted = [];
  const tab = Object.create(ChatPanel.prototype);
  Object.assign(tab, { disposed: false, ready: true, state: {}, models: [OPUS, SONNET], options: [], conversation: { id: CL, options: () => [{ id: 'effort', value: 'low' }] },
    dispatch(ev) { posted.push(ev.type === 'ui.model' ? ['model', ev.model.id] : [ev.type]); if (ev.type === 'ui.model') this.state = Object.assign({}, this.state, { model: ev.model }); },
    post(msg) { posted.push([msg.type, msg.type === 'models' ? msg.current : msg.type === 'options' ? msg.options.map((o) => o.value) : '']); } });
  tab.modelChanged(SONNET);
  eq(posted, [['model', SONNET.id], ['options', ['low']], ['models', SONNET.id]], 'a chat tab told of the change names the new model, its options and its model list at once');

  /* ── Unwatched waits of a Claude Code conversation ── */
  {
    const base = tmp('unwatched-claude');
    const dir = path.join(base, 'opencode-plans'), cdir = path.join(base, 'claude-plans'), store = path.join(base, 'store');
    fs.mkdirSync(dir, { recursive: true });
    fs.mkdirSync(cdir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${CL}.steward.json`), JSON.stringify({ format: 1, sourceId: 'claude-code', sessionId: CL, stewards: [LEAD], lead: LEAD }));
    fs.writeFileSync(path.join(cdir, `${CL}.json`), JSON.stringify({ nodes: [{ title: 'Wait for the nightly build', state: 'waiting', waitingOn: 'build' }] }));
    const T0 = Date.UTC(2026, 0, 15, 9, 0, 0);
    let snap = { activity: 'stopped', lastReplyAt: T0, lastUserAt: T0, background: [], detached: 0, waits: 1 };
    const sent = [];
    const u = createUnwatched({ dir: () => dir, planDir: () => cdir, engineOf: () => 'claude', sourceOf: () => 'claude-code', store: () => store,
      ids: () => [CL], snapshot: () => snap, title: () => 'Charlie', seesDetached: () => true, log: () => {} });
    u.attach({ deliver: async (a) => { sent.push(a); return { outcome: 'submitted', reason: '' }; } });
    const w1 = await u.check(T0 + IDLE_MS + 60000);
    eq([w1.length, sent.length], [0, 0], 'a Claude Code conversation whose pending event lists something it waits for is not reported');
    snap = Object.assign({}, snap, { waits: 0 });
    await u.check(T0 + IDLE_MS + 60000);
    eq(sent.map((a) => [a.sessionId, /- "Charlie" \(6b0+-0+-4000-8000-0+a1\) has been idle for 31 minutes, since 09:00 UTC, and row 1 of its plan, "Wait for the nightly build", waits on the build\. It runs no background command, claude --bg or claude -p job, subagent, scheduled prompt or alarm that would wake it\./.test(a.text)]),
      [[LEAD.sessionId, true]], 'with nothing pending it is reported to its lead after 30 minutes, by the key supervisors use, its plan read from its agent\'s folder');
    u.dispose();

    /* The record of a Claude Code conversation's lead is written from what Agent Tower lists under Claude Code's source,
       which is where its supervisors are. */
    const { createStewards } = require(path.join(root, 'chat', 'src', 'host', 'steward.js'));
    const sdir = path.join(base, 'steward-plans');
    fs.mkdirSync(sdir, { recursive: true });
    const st = createStewards({ dir: () => sdir, ids: () => [CL], title: () => 'Charlie', sourceOf: () => 'claude-code', log: () => {}, pollMs: 3600000 });
    st.attach({ features: ['stewardList', 'stewardLead'], onDidChangeStewards: () => ({ dispose() {} }),
      stewardsOf: (source, id) => (source === 'claude-code' && id === CL ? [Object.assign({ lead: true }, LEAD)] : []) });
    st.refresh();
    const rec = (() => { try { return JSON.parse(fs.readFileSync(path.join(sdir, `${CL}.steward.json`), 'utf8')).lead; } catch (e) { return e.code; } })();
    eq(rec && [rec.sourceId, rec.sessionId], ['claude-code', LEAD.sessionId], 'a Claude Code conversation\'s lead is recorded beside the plans, as unwatched.js reads it');
    st.dispose();

    /* The session manager keeps how many things the latest pending event lists. */
    const listeners = new Set();
    const mgr = createManager({ makeConversation: () => ({ id: CL, on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); }, history: async () => [] }), isLooking: () => false, log: () => {} });
    await mgr.open(CL);
    const emit = (ev) => { for (const fn of [...listeners]) fn(ev); };
    emit({ type: 'pending', items: [{ kind: 'command', label: 'build watcher' }, { kind: 'monitor', label: 'logs' }] });
    const n1 = (mgr.snapshot(CL) || {}).waits;
    emit({ type: 'pending', items: [] });
    eq([n1, (mgr.snapshot(CL) || {}).waits], [2, undefined], 'the session manager counts what the latest pending event lists, and none once it lists nothing');
    mgr.dispose();
  }

  /* ── A wait notice ── */
  const other = 'the user to approve Bash in its window; only the user can answer it there, and a message from you does not reach it meanwhile';
  const text = table.noticeText([{ id: CL, what: 'waiting' }], { [CL]: 'Charlie' }, { [CL]: { state: 'waiting for the user', doing: [], asks: [], waitingOn: other, held: [] } });
  eq(text.includes(`  Waiting on ${other}`), true,
    'a wait notice gives what the conversation waits on as worked out for its agent: for another agent\'s, that only the user can answer it there and that a message does not reach it meanwhile');

  /* ── The Answer view's courier records what it hands over ── */
  {
    const base = tmp('typed-courier');
    const got = [];
    const src = { label: 'Claude Code', deliverAnswer: async (id, t) => { got.push([id, t, typed.typedForOthers(base, t)]); return { outcome: 'submitted' }; }, canDeliver: () => true };
    const via = answers.throughSources(() => src, { typed: (t) => typed.noteTyped(base, t) });
    via.hand({ id: 'a1', sourceId: 'claude-code', sessionId: CL, text: 'Start with EMEA.' }, () => {});
    await wait(20);
    eq(got, [[CL, 'Start with EMEA.', true]], 'an answer is recorded as typed for someone else before its source is handed it');
  }
};
