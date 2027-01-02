// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A move of conversations (steward-relay.js --transfer, supervise_transfer) to a conversation the Supervisor panel would
 * not make a supervisor is refused, with the panel's words and the reason, whichever place carries it out
 * (src/supervisors/relay.js and service.js; src/supervisors/window.js cannotSupervise; src/agent-host/host-supervisors.js):
 *   - the service refuses a move the user asked for when its place says the target cannot be a supervisor, and moves
 *     nothing; a place that says nothing, or whose check throws, lets it through;
 *   - in a window, with stand-ins for VS Code, the core and the sources, whose 'supervise' follows
 *     chat/src/host/supervises-with.js as the chat pages' sources do: in the token mode's Interface features a move to a
 *     Claude Code supervisor is refused, naming that mode, while the panel with a Claude Code conversation in front says
 *     it cannot be one; a move to a Codex supervisor while Codex does not run the work plan plugin is refused, naming
 *     what Codex needs; once it does, the same move goes through. The window answers the conversation host's
 *     canSupervise the same way, and notHere for a source it does not have;
 *   - in the conversation host, a move is refused when a window answers no, and goes through when one answers yes or
 *     none can say.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const id = (c) => `64${c.repeat(6)}-0000-4000-8000-0000000000${c}${c}`;
const SUP = id('a'), NIGHT = id('b'), PLAIN = id('c'), M1 = id('d'), M2 = id('e'), M3 = id('f');
const CX = '0199ab64-0000-7000-8000-0000000c0c0c', CX_PLAIN = '0199ab64-0000-7000-8000-0000000c0c0d';

module.exports = async ({ eq, tmp, root, wait }) => {
  const service = require(path.join(root, 'src', 'supervisors', 'service.js'));
  const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
  const keys = require(path.join(root, 'src', 'supervisors', 'keys.js'));
  const sources = require(path.join(root, 'src', 'sources.js'));
  const viewModule = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const brand = require(path.join(root, 'chat', 'src', 'brand.js'));
  const { supervisesWith, WHY } = require(path.join(root, 'chat', 'src', 'host', 'supervises-with.js'));
  const CXK = keys.keyOf('codex', CX);
  const until = async (fn, ms = 6000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await wait(20); } };
  const listOf = (d, k) => (table.read(d)[k] || { manages: [] }).manages;
  const outcomes = (r) => ((r && r.results) || []).map((x) => [x.key, x.outcome]);
  /* Writes a request as the script does into the relay folder of `d`, has `svc` take it, and reads its answer. */
  const requestIn = async (d, svc, req) => {
    const rid = crypto.randomUUID();
    fs.mkdirSync(path.join(d, 'relay'), { recursive: true });
    fs.writeFileSync(path.join(d, 'relay', `${rid}.v4.json`), JSON.stringify(Object.assign({ id: rid, at: Date.now(), seq: 1, steward: SUP, caller: SUP, via: 'command' }, req)));
    await svc.take();
    await until(() => fs.existsSync(path.join(d, 'relay', `${rid}.result.json`)));
    try { return JSON.parse(fs.readFileSync(path.join(d, 'relay', `${rid}.result.json`), 'utf8')); } catch (_) { return null; }
  };
  const asked = (to, ids) => ({ action: 'transfer', to, ids, named: ids, text: '', saidAt: Date.now() - 60000,
    call: { tool: 'steward-relay.js', text: '', to, ids: ids.join(' '), auto: false } });
  const auto = (to, one) => ({ action: 'transfer', to, ids: [one], named: [one], text: 'It is night work.', auto: true,
    call: { tool: 'steward-relay.js', text: 'It is night work.', to, ids: one, auto: true } });

  /* ── The service: the place's answer decides ── */
  {
    const d = tmp('sup-cannot-service');
    const titles = { [SUP]: 'Day', [NIGHT]: 'Night', [M1]: 'Build', [M2]: 'Docs' };
    const sessions = Object.keys(titles).map((k) => ({ key: k, title: titles[k], activity: 'stopped', running: true, open: true, lastUserAt: Date.now() - 60000 }));
    let answer = () => WHY.unloaded;
    const asks = [];
    const svc = service.create({ dir: d, pid: process.pid, sessions: () => sessions, actsFor: () => true,
      deliver: async () => ({ outcome: 'submitted', reason: '' }), confirm: async () => true,
      cannotSupervise: (k) => { asks.push(k); return answer(k); } });
    try {
      table.setManaged(SUP, [M1, M2], {}, { dir: d, title: 'Day', now: Date.now() });
      await svc.pass();
      const r = await requestIn(d, svc, asked(NIGHT, [M1]));
      eq([r && r.outcome, r && r.reason, listOf(d, SUP), !!table.read(d)[NIGHT], asks],
        ['refused', `"Night" is a Claude Code conversation, which cannot be a supervisor: ${WHY.unloaded}`, [M1, M2], false, [NIGHT]],
        'a move the user asked for to a conversation its place says cannot be a supervisor is refused with the panel\'s words and the reason, and nothing moves');
      answer = async () => '';
      const ok = await requestIn(d, svc, asked(NIGHT, [M1]));
      eq([ok && ok.outcome, outcomes(ok), listOf(d, NIGHT)], ['submitted', [[M1, 'moved']], [M1]], 'with the place saying it can (a Promise of \'\'), the move goes through');
      answer = () => { throw new Error('no answer'); };
      const thrown = await requestIn(d, svc, asked(NIGHT, [M2]));
      eq([thrown && thrown.outcome, outcomes(thrown)], ['submitted', [[M2, 'moved']]], 'a check that throws counts as can');
    } finally { svc.dispose(); }
  }

  /* ── A window: the sources' 'supervise' decides, as in the Supervisor panel ── */
  {
    const win = require(path.join(root, 'src', 'supervisors', 'window.js'));
    const home = tmp('sup-cannot-window');
    const dir = path.join(home, 'supervisors');
    let mode = 'all', codexRuns = false;
    /* As chat/index.js gives the chat pages' sources `supervises`. */
    const checks = { unloaded: () => mode === 'interface', codex: () => codexRuns, antigravity: () => true };
    const sourceOf = (sid, label, engine) => ({ protocol: 1, id: sid, label, extensionId: `${brand.publisher}.${brand.packageName}`,
      get features() { return ['sessions', 'messages', ...(supervisesWith(engine, checks) ? ['supervise'] : [])]; },
      listSessions: async () => ({ sessions: [], cursor: null }), canDeliver: () => true });
    const claude = sourceOf('claude-code', 'Claude Code', 'claude'), codex = sourceOf('codex', 'Codex', 'codex');
    const registry = { get: (sid) => (sid === 'claude-code' ? claude : sid === 'codex' ? codex : null) };
    const rows = [['claude-code', SUP, 'Day'], ['claude-code', NIGHT, 'Night'], ['claude-code', PLAIN, 'Plain'], ['claude-code', M1, 'Build'], ['claude-code', M2, 'Docs'],
      ['codex', CX, 'Codex night'], ['codex', CX_PLAIN, 'Plain Codex']];
    /* As the core lists them (src/views.js publishEveryone): `supervises` while the source lists 'supervise'. */
    const core = {
      allConversations: () => rows.map(([sourceId, sessionId, title]) => Object.assign({ sourceId, sessionId, title, cwd: home, lastActiveAt: Date.now(), label: registry.get(sourceId).label },
        sources.supports(registry.get(sourceId), 'supervise') ? { supervises: true } : {})),
      planPathOf: () => '',
      onDidChangeAllConversations: () => ({ dispose() {} }),
      confirmRequest: async () => true,
      deliver: async () => ({ outcome: 'submitted', reason: '' }),
    };
    const vscode = {
      workspace: { workspaceFolders: [{ uri: { fsPath: home } }], name: 'night', onDidChangeConfiguration: () => ({ dispose() {} }),
        getConfiguration: (section) => ({ get: (k, dflt) => (section === 'agentTower' && k === 'tokenMode' ? mode : dflt) }) },
      commands: { executeCommand: async () => {} },
    };
    const host = { api: core, registry, say: () => {}, trusted: () => true, closing: () => false };
    /* The window actions it offers the conversation host, taken from the link it makes to ask the host to take over. */
    let actions = null;
    const link = (o) => { actions = o.actions; return { connected: false, running: async () => false, module: async () => { const e = new Error('no host'); e.code = 'ENOENT'; throw e; }, dispose() {} }; };
    const sup = win.create({ vscode, host, home, view: false, hostEngines: ['claude', 'codex'], link, confirmMs: 0, showsHere: () => true });
    try {
      await until(() => sup.service() && sup.service().sessions().length === rows.length);
      const svc = sup.service();
      table.setManaged(SUP, [M1], {}, { dir, title: 'Day', now: Date.now() });
      table.setManaged(NIGHT, [M1], {}, { dir, title: 'Night', now: Date.now() });
      table.setManaged(CXK, [M1], {}, { dir, title: 'Codex night', now: Date.now() });
      table.tick(dir, SUP, M2, { byNew: true, now: Date.now() });
      await svc.pass();
      const cannot = (sid, sessionId) => viewModule.model(svc, { sourceId: sid, sessionId }).why === 'cannot';

      /* Interface features: no agent's conversation can be a supervisor, a Claude Code one included. */
      mode = 'interface';
      svc.refresh();
      const r1 = await requestIn(dir, svc, auto(NIGHT, M2));
      eq([r1 && r1.outcome, r1 && r1.reason, listOf(dir, SUP).includes(M2), listOf(dir, NIGHT).includes(M2), cannot('claude-code', PLAIN)],
        ['refused', `"Night" is a Claude Code conversation, which cannot be a supervisor: ${WHY.unloaded}`, true, false, true],
        'in Interface features a move to a Claude Code supervisor is refused, naming that mode, and the panel with a Claude Code conversation in front says it cannot be one');

      /* Another mode, with Codex not running the work plan plugin. */
      mode = 'all';
      svc.refresh();
      const r2 = await requestIn(dir, svc, auto(CXK, M2));
      eq([r2 && r2.outcome, r2 && r2.reason, listOf(dir, CXK).includes(M2), cannot('codex', CX_PLAIN), cannot('claude-code', PLAIN)],
        ['refused', `"Codex night" is a Codex conversation, which cannot be a supervisor: ${WHY.agent.codex}`, false, true, false],
        'while Codex does not run the work plan plugin, a move to a Codex supervisor is refused, naming what Codex needs, as its panel says a Codex conversation cannot be one');

      /* What the conversation host asks this window, before Codex runs it. */
      const offered = !!actions && typeof actions.canSupervise === 'function';
      eq(offered, true, 'the window offers the conversation host canSupervise');
      const said = offered ? [actions.canSupervise({ sourceId: 'codex', sessionId: CX_PLAIN }), actions.canSupervise({ sourceId: 'claude-code', sessionId: PLAIN }),
        actions.canSupervise({ sourceId: 'opencode', sessionId: 'ses_64none' }).outcome] : [];
      eq(said, [{ outcome: 'no', reason: WHY.agent.codex }, { outcome: 'yes', reason: '' }, 'notHere'],
        'and answers it as its panel judges: no with the reason, yes, and notHere for a source it does not have');

      /* Codex runs it now: the same move goes through. */
      codexRuns = true;
      svc.refresh();
      const r3 = await requestIn(dir, svc, auto(CXK, M2));
      eq([r3 && r3.outcome, outcomes(r3), listOf(dir, CXK).includes(M2), cannot('codex', CX_PLAIN)], ['submitted', [[M2, 'moved']], true, false],
        'once Codex runs the work plan plugin, the move goes through');
    } finally { sup.dispose(); }
  }

  /* ── The conversation host: a window answers ── */
  {
    const { createHostSupervisors } = require(path.join(root, 'src', 'agent-host', 'host-supervisors.js'));
    const shared = tmp('sup-cannot-host');
    const dir = path.join(shared, 'supervisors');
    const titles = { [SUP]: 'Day', [NIGHT]: 'Night', [M1]: 'Build', [M2]: 'Docs', [M3]: 'Tests' };
    const rows = Object.keys(titles).map((k) => ({ key: k, sourceId: 'claude-code', sessionId: k, engine: 'claude', title: titles[k], cwd: shared, activity: 'stopped',
      running: true, lastUserAt: 0, lastActiveAt: 0, plan: '', open: true, shown: true, supervises: true }));
    let answer = { outcome: 'no', reason: WHY.unloaded };
    const asks = [];
    const api = {
      onEvent: () => ({ dispose() {} }),
      hostKeyOf: (sourceId, sessionId) => (sourceId === 'claude-code' && sessionId ? `claude:${sessionId}` : ''),
      engineOfSource: (s) => (s === 'claude-code' ? 'claude' : ''),
      sourceIdOf: () => 'claude-code',
      sessions: () => rows.map((r) => ({ ...r })),
      record: (hk) => ({ key: hk, id: hk.slice(7), engine: 'claude', cwd: shared, status: 'idle', state: 'stopped', attached: 1 }),
      deliver: async () => ({ outcome: 'submitted', reason: '' }),
      windowAction: async (name, args, opts) => {
        if (name !== 'canSupervise') return { outcome: 'opened', reason: '' };
        asks.push([args, opts]);
        return answer;
      },
      rename: async () => ({ outcome: 'done' }), close: () => true, setModel: async () => ({ outcome: 'set' }),
      handle: () => ({ dispose() {} }),
    };
    const sup = createHostSupervisors(api, { checks: { confirm: async () => true, forget() {} }, engines: ['claude'], shared, passMs: 3600000, log: () => {}, tempPassMs: 0 });
    await sup.start();
    const svc = sup.service();
    try {
      table.setManaged(SUP, [M1], {}, { dir, title: 'Day', now: Date.now() });
      table.setManaged(NIGHT, [M1], {}, { dir, title: 'Night', now: Date.now() });
      table.tick(dir, SUP, M2, { byNew: true, now: Date.now() });
      table.tick(dir, SUP, M3, { byNew: true, now: Date.now() });
      await svc.pass();
      const r1 = await requestIn(dir, svc, auto(NIGHT, M2));
      eq([r1 && r1.outcome, r1 && r1.reason, listOf(dir, NIGHT).includes(M2), asks],
        ['refused', `"Night" is a Claude Code conversation, which cannot be a supervisor: ${WHY.unloaded}`, false,
          [[{ sourceId: 'claude-code', sessionId: NIGHT }, { key: `claude:${NIGHT}` }]]],
        'the host asks the windows, first those showing the target, and refuses the move when one answers no');
      answer = { outcome: 'yes', reason: '' };
      const r2 = await requestIn(dir, svc, auto(NIGHT, M2));
      eq([r2 && r2.outcome, outcomes(r2)], ['submitted', [[M2, 'moved']]], 'and carries it out when one answers yes');
      answer = { outcome: 'noWindow', reason: 'no VS Code window is connected to the conversation host' };
      const r3 = await requestIn(dir, svc, auto(NIGHT, M3));
      eq([r3 && r3.outcome, outcomes(r3)], ['submitted', [[M3, 'moved']]], 'or when no window can say');
    } finally { await sup.stop(); }
  }
};
