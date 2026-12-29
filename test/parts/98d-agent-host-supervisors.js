// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors in the conversation host (src/agent-host/modules.js, host-supervisors.js), with the fake engine of
 * test/fake-host-engine.js in a host started in this process. With no window connected: a
 * supervisor's request confirmed by its own call and carried out, a notice when the conversation it leads waits, a
 * message held back while it waits, a rename. Then a window booted on the fake VS Code beside the host: it asks the
 * host to take over, its panel's tick goes to the host, a request and a message are carried out by the host alone;
 * with agentTower.chat.runInBackground turned off the window asks the host to hand back, and the next ones are carried
 * out by the window alone. With the setting on again and a conversation under another extension's source, the window
 * asks the host to hand back too, and carries that conversation's message out itself.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const modules = H('modules.js');
  const owner = H('owner.js');
  const messages = require(path.join(root, 'src', 'messages.js'));
  const sourceIds = require(path.join(root, 'src', 'source-ids.js'));
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 8000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  /* A host with the modules, configured by a chat window that is then closed. */
  async function hostWith(base, shared) {
    const d = dirs(base);
    const fake = createFakeEngine();
    const out = { d, fake, api: null, mods: null };
    const make = modules.create({ engines: ['opencode'], shared, confirmMs: 3000, pollMs: 50, passMs: 150,
      claimLaterMs: 0, verifyMs: 4000, messagePollMs: 100, log: () => {} });
    out.host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, actionMs: 1000,
      makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }),
      modules: [(a) => { out.api = a; out.mods = make(a); return out.mods; }], runsUnasked: () => false });
    await out.host.listen();
    const chat = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { opencode: { channels: () => [], storageDir: base } } });
    await chat.listSessions();
    await chat.dispose();
    await until(() => out.api.windows() === 0);
    return out;
  }
  const userTexts = (api, id) => (api.events(`opencode:${id}`, 0) || { events: [] }).events.filter((e) => e.type === 'userMessage').map((e) => e.text);
  /* Conversations made for a check are given a first message: a conversation with no message and no window is not one
     of the user's and is not in the host's session table (module-api.js sessions()). */
  const spoken = async (h, ...ids) => { for (const id of ids) await h.api.send(`opencode:${id}`, 'hello'); };
  const relayCall = (to, text, action = 'send') => `call ${JSON.stringify({ name: 'supervise_relay', input: { to, text, action, asked: false } })}`;
  const writeRelay = (dir, { asker, to, text, action = 'send', term }) => {
    const id = crypto.randomUUID();
    fs.writeFileSync(path.join(dir, 'relay', `${id}.v4.json`), JSON.stringify({ id, action, to, text, at: Date.now(), seq: 1, steward: asker, term, caller: asker, via: 'tool',
      call: { tool: 'supervise_relay', text, to, action, asked: false } }));
    return id;
  };
  const resultOf = async (dir, id, ms = 10000) => {
    const f = path.join(dir, 'relay', `${id}.result.json`);
    await until(() => fs.existsSync(f), ms);
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; }
  };
  const sid = sourceIds.opencodeId();

  /* ── No window: the host carries the supervisors' requests out ── */
  {
    const base = tmp('host-sup');
    const shared = tmp('shared-sup');
    const h = await hostWith(base, shared);
    const S = (await h.api.create(base, {})).id, C = (await h.api.create(base, {})).id;
    await spoken(h, S, C);
    const kS = `${sid}:${S}`, kC = `${sid}:${C}`;
    const link = remote.connectWindow({ dirs: h.d, version: 't', reconnectMs: 100 });
    eq(await link.module('modules.state', null), { running: false, engines: ['opencode'] }, 'the host carries nothing out until a window asks');
    eq(await link.module('modules.run', { on: true }), { running: true }, 'a window asks it to take over');
    const held = owner.holder(owner.fileOf(shared));
    eq(!!held && held.pid === process.pid, true, 'and it holds the record, which names its process');
    await until(() => h.mods.supervisors.service());
    const svc = h.mods.supervisors.service();
    eq(svc && svc.dir, path.join(shared, 'supervisors'), "it runs the supervisors over the shared folder's table");
    const t = await link.module('supervisors.panel', { op: 'tick', args: [kS, kC, true] });
    eq([t && t.outcome, svc.state().table[kS].manages], ['ticked', [kC]], "a panel's tick, asked of the host, makes the conversation a supervisor of the other");
    link.dispose();
    await until(() => h.api.windows() === 0);
    eq(h.api.windows(), 0, 'no window is connected now');

    await h.api.send(`opencode:${S}`, relayCall(kC, 'Check the build.\nask'));
    const term = svc.state().leads[kC] ? svc.state().leads[kC].term : 0;
    const r1 = await resultOf(svc.dir, writeRelay(svc.dir, { asker: kS, to: kC, text: 'Check the build.\nask', term }));
    eq(r1 && r1.outcome, 'submitted', "the supervisor's request, confirmed by its own call, is carried out with no window");
    eq(userTexts(h.api, C).some((x) => x.includes('Check the build.')), true, 'and the conversation it leads gets the message');
    await until(() => (h.api.record(`opencode:${C}`) || {}).status === 'waiting');
    const told = await until(() => userTexts(h.api, S).find((x) => /^Supervisor notice from Agent Tower/.test(x) && /wait/i.test(x)), 12000);
    eq(!!told, true, 'the supervisor is told, with no window, that the conversation it leads waits for the user');

    await h.api.send(`opencode:${S}`, relayCall(kC, 'And then this.'));
    const r2 = await resultOf(svc.dir, writeRelay(svc.dir, { asker: kS, to: kC, text: 'And then this.', term }));
    eq([r2 && r2.outcome, /waiting/.test((r2 && r2.reason) || '')], ['notReceived', true], 'a message is held back while the conversation waits for an approval, saying so');
    for (const ev of h.api.events(`opencode:${C}`, 0).events) if (ev.type === 'permission') h.host.records.get(`opencode:${C}`).conv.respondPermission(ev.requestId, 'allowOnce');
    await until(() => (h.api.record(`opencode:${C}`) || {}).status === 'idle');

    await h.api.send(`opencode:${S}`, relayCall(kC, 'Build check', 'rename'));
    const r3 = await resultOf(svc.dir, writeRelay(svc.dir, { asker: kS, to: kC, text: 'Build check', action: 'rename', term }));
    eq([r3 && r3.outcome, h.fake.records.get(C).title], ['submitted', 'Build check'], 'a rename is carried out through the engine');
    const titleFile = require(path.join(root, 'chat', 'src', 'workplan')).planPath(C).replace(/\.json$/, '.title.json');
    const recorded = (() => { try { const r = JSON.parse(fs.readFileSync(titleFile, 'utf8')); return [r.title, r.by, r.steward]; } catch (e) { return e.code; } })();
    await h.api.send(`opencode:${S}`, relayCall(kC, 'Build checks again', 'rename'));
    const r3b = await resultOf(svc.dir, writeRelay(svc.dir, { asker: kS, to: kC, text: 'Build checks again', action: 'rename', term }));
    eq([recorded, r3b && r3b.outcome, /a supervisor renamed it/.test((r3b && r3b.reason) || ''), h.fake.records.get(C).title],
      [['Build check', 'supervisor', kS], 'refused', true, 'Build check'], 'the host records who set the title, and a supervisor does not rename it again within a day');

    const r4 = await resultOf(svc.dir, writeRelay(svc.dir, { asker: kS, to: kC, text: 'Never asked for.', term }));
    eq(r4 && r4.outcome, 'refused', 'a request the supervisor made no call for is refused');

    /* A model change: the window that shows the conversation makes it, as its chat tab would; with none, the host. */
    const askModel = async (model) => {
      const at = Date.now();
      h.host.records.get(`opencode:${S}`).conv.lastUserAt = at;
      await until(() => (svc.sessions().find((c) => c.key === kS) || {}).lastUserAt === at);
      await h.api.send(`opencode:${S}`, `call ${JSON.stringify({ name: 'supervise_model', input: { key: kC, model } })}`);
      const id = crypto.randomUUID();
      fs.writeFileSync(path.join(svc.dir, 'relay', `${id}.v4.json`), JSON.stringify({ id, action: 'model', to: kC, text: '', model, effort: '', at: Date.now(), seq: 1,
        steward: kS, term, caller: kS, via: 'tool', call: { tool: 'supervise_model', text: '', key: kC, model, effort: '' } }));
      return resultOf(svc.dir, id);
    };
    const shownModel = [];
    const w = remote.connectWindow({ dirs: h.d, version: 't', reconnectMs: 100, actions: {
      setModel: (a) => { shownModel.push([a.sessionId, a.model, a.by && a.by.key]); return { outcome: 'set', reason: '', model: a.model, effort: '', label: 'Fake', from: { model: 'fake/model', effort: '' } }; },
    } });
    await w.running();
    const m1 = await askModel('fake/other');
    eq([m1 && m1.outcome, m1 && m1.label, shownModel], ['set', 'Fake', [[C, 'fake/other', kS]]], 'a window that shows the conversation changes its model, and says how it went');
    w.dispose();
    await until(() => h.api.windows() === 0);
    const m2 = await askModel('fake/model');
    eq([m2 && m2.outcome, shownModel.length], ['unchanged', 1], 'with no window the host does it, and says when the conversation uses that model already');

    await h.host.close({});
    eq(owner.holder(owner.fileOf(shared)), null, 'a host that closes hands everything back');
  }

  /* ── An archived supervisor keeps its leads in the host, as in a window: archiving changes only its place in the
     session list and when the list deletes it, read from the session list's records ── */
  {
    const base = tmp('host-sup-arch');
    const shared = tmp('shared-sup-arch');
    const h = await hostWith(base, shared);
    const S = (await h.api.create(base, {})).id, C = (await h.api.create(base, {})).id;
    await spoken(h, S, C);
    const kS = `${sid}:${S}`, kC = `${sid}:${C}`;
    const link = remote.connectWindow({ dirs: h.d, version: 't', reconnectMs: 100 });
    await link.module('modules.run', { on: true });
    await until(() => h.mods.supervisors.service());
    const svc = h.mods.supervisors.service();
    await link.module('supervisors.panel', { op: 'tick', args: [kS, kC, true] });
    const leadOfC = () => (svc.state().leads[kC] || {}).lead || '';
    eq(await until(() => leadOfC() === kS), true, 'the supervisor leads the conversation it ticked');
    const sessionStore = require(path.join(root, 'src', 'session-store.js'));
    const store = sessionStore.createStore({ dir: path.join(shared, sessionStore.STORE_DIR), key: '0123456789abcdef', label: 'p' });
    store.archive([[sid, S]], true);
    const archivedFile = path.join(shared, sessionStore.STORE_DIR, '0123456789abcdef.json');
    await until(() => { try { return JSON.parse(fs.readFileSync(archivedFile, 'utf8')).s; } catch (_) { return null; } });
    const seen = await until(async () => { await svc.pass(); return (svc.sessions().find((r) => r && r.key === kS) || {}).archived === true; }, 8000);
    await svc.pass();
    eq([seen, leadOfC()], [true, kS], 'once a project archives it, the host reads it as archived and it keeps its lead');
    store.archive([[sid, S]], false);
    await until(async () => { await svc.pass(); return (svc.sessions().find((r) => r && r.key === kS) || {}).archived !== true; }, 8000);
    eq(leadOfC(), kS, 'and unarchived, it still leads the conversation');
    link.dispose();
    await h.host.close({});
  }

  /* ── All, kept by the host, takes in a conversation a window shows that the host does not run: a tab VS Code put back ── */
  {
    const base = tmp('host-sup-all');
    const shared = tmp('shared-sup-all');
    const h = await hostWith(base, shared);
    const S = (await h.api.create(base, {})).id, C = (await h.api.create(base, {})).id, D = (await h.api.create(base, {})).id;
    const kS = `${sid}:${S}`, kC = `${sid}:${C}`, kD = `${sid}:${D}`;
    /* D is listed, but the host no longer runs it, as after the host that ran it stopped. */
    h.host.records.delete(`opencode:${D}`);
    const link = remote.connectWindow({ dirs: h.d, version: 't', reconnectMs: 100 });
    await link.module('modules.run', { on: true });
    await until(() => h.mods.supervisors.service());
    const svc = h.mods.supervisors.service();
    await link.module('supervisors.panel', { op: 'tick', args: [kS, kC, true] });
    await link.module('supervisors.panel', { op: 'setSwitch', args: [kS, 'all', true] });
    const managed = () => (svc.state().table[kS] || { manages: [] }).manages;
    await until(() => (svc.state().table[kS] || {}).all === true);
    await wait(600);
    eq(managed().includes(kD), false, 'All leaves out a conversation the host does not run while no window shows it');
    const windowEntries = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js'));
    const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
    windowEntries.publisher(svc.dir, () => ({ name: 'Other window', folders: [base], sessions: [kD] }), { pid: process.ppid, domain: ownDomain() })();
    eq(await until(() => managed().includes(kD), 8000), true, "once a window's entry lists it as shown there, All takes it in, as that window's own table would");
    link.dispose();
    await h.host.close({});
  }

  /* ── A window and the host, one carrying the requests out at a time ── */
  {
    const base = tmp('host-switch');
    const shared = tmp('shared-switch');
    const had = process.env.AGENT_TOWER_HOST_HOME;
    process.env.AGENT_TOWER_HOST_HOME = base;
    const h = await hostWith(base, shared);
    const S = (await h.api.create(base, {})).id, C = (await h.api.create(base, {})).id;
    const kS = `${sid}:${S}`, kC = `${sid}:${C}`;
    let views = null;
    const b = boot(root, tmp, { home: shared, config: { 'agentTower.notifications.enabled': false, 'agentTower.chat.runInBackground': true },
      views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10, messageClaimLaterMs: 0 } });
    await until(() => views && views._parts.supervisors());
    await views._parts.supervisors().step();
    eq(h.mods.running(), false, 'a window that knows of no conversation yet does not ask the host to take over');
    const asked = [];
    const delivered = [];
    const revealed = [];
    const conv = (sessionId, title) => ({ sessionId, title, cwd: base, lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' });
    b.api.registerSource({ protocol: 1, id: sid, label: 'OpenCode', extensionId: 'xnervwang.agent-tower', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [conv(S, 'Supervisor'), conv(C, 'Worker')], shows: () => true, canDeliver: () => true,
      reveal: async (sessionId) => { revealed.push(sessionId); return true; },
      messaging: { generic: true, channels: [] },
      deliverAnswer: async (sessionId, text) => { delivered.push([sessionId, text]); return { outcome: 'submitted' }; },
      madeRequest: (...a) => { asked.push(a); return true; } });
    const listen = b.api.onDidChangeAllConversations(() => {});
    await until(() => views && views._parts.supervisors().service() && views._parts.supervisors().service().sessions().length === 2);
    const sup = views._parts.supervisors();
    await sup.step();
    await until(() => sup.hostKeeps());
    eq([sup.hostKeeps(), h.mods.running()], [true, true], 'with runInBackground on and every conversation of an agent that runs in the host, the window asks the host to take over');
    const wsvc = sup.service();
    const f = views._parts.focus;
    f.sourceId = sid; f.sessionId = S;
    await until(() => h.mods.supervisors.service());
    await sup.view().act({ type: 'tick', key: kC, on: true });
    eq(wsvc.state().table[kS] && wsvc.state().table[kS].manages, [kC], "the panel's tick goes to the host, which writes the table the window shows");

    await h.api.send(`opencode:${S}`, relayCall(kC, 'Host, carry this.'));
    const hsvc = h.mods.supervisors.service();
    const term = hsvc.state().leads[kC] ? hsvc.state().leads[kC].term : 0;
    const id1 = writeRelay(hsvc.dir, { asker: kS, to: kC, text: 'Host, carry this.', term });
    await wsvc.take();
    const r1 = await resultOf(hsvc.dir, id1);
    eq([r1 && r1.outcome, asked.length, delivered.length, userTexts(h.api, C).filter((x) => x.includes('Host, carry this.')).length], ['submitted', 0, 0, 1],
      'while the host keeps them, it alone carries a request out: the window neither confirms nor delivers it');
    await h.api.send(`opencode:${S}`, `call ${JSON.stringify({ name: 'message_conversation', input: { to: kC, text: 'A note between us.' } })}`);
    const m1 = messages.writeRequest(shared, { kind: 'send', from: { sourceId: sid, sessionId: S }, to: kC, text: 'A note between us.', via: 'tool' });
    await until(() => fs.existsSync(path.join(shared, 'messages', `${m1}.result.json`)));
    const mr1 = JSON.parse(fs.readFileSync(path.join(shared, 'messages', `${m1}.result.json`), 'utf8'));
    eq([mr1.outcome, asked.filter((a) => a[1] === 'send').length, delivered.length], ['submitted', 0, 0], 'and a message between conversations as well');
    const wd = await h.api.windowAction('deliver', { sourceId: sid, sessionId: C, text: 'Into its box.' }, {});
    const wr = await h.api.windowAction('reveal', { sourceId: sid, sessionId: C }, {});
    eq([wd.outcome, wr.outcome, delivered, revealed], ['submitted', 'shown', [[C, 'Into its box.']], [C]],
      'what only a window can do, the host asks of the window whose registered source shows the conversation');
    delivered.length = 0;

    /* A conversation the host has just started, for a supervisor's --open: the window's source takes it once it has
       listed it, so the window reads the list again before it tries again. */
    {
      b.vscode.workspace.workspaceFolders = [{ uri: { fsPath: base } }];
      const fresh = 'ses_fresh0001', got = [];
      let listed = false;
      b.api.registerSource({ protocol: 1, id: 'later-source', label: 'Later', features: ['sessions', 'openHere'],
        listConversations: async () => [], listSessions: async () => { listed = true; return { sessions: [], cursor: null }; },
        openHere: async (sessionId) => { got.push([sessionId, listed]); return listed; } });
      const r = await h.api.windowAction('openHere', { sourceId: 'later-source', sessionId: fresh, folder: base }, {});
      const other = await h.api.windowAction('openHere', { sourceId: 'later-source', sessionId: fresh, folder: path.join(base, 'elsewhere') }, {});
      eq([r.outcome, got, other.outcome], ['opened', [[fresh, false], [fresh, true]], 'noWindow'],
        'the window opens a conversation its source had not listed yet on the next try, and only when its first folder is the folder asked for');
      /* With `near`, as the host asks it for a supervisor's tab: a window whose workspace holds the folder, not first,
         opens it, unless another window holds it more closely than this one does. */
      b.vscode.workspace.workspaceFolders = [{ uri: { fsPath: path.join(base, 'elsewhere') } }, { uri: { fsPath: base } }];
      const near = require(path.join(root, 'src', 'folders.js')).realPath(base).length;
      got.length = 0;
      const held = await h.api.windowAction('openHere', { sourceId: 'later-source', sessionId: fresh, folder: base, near }, {});
      const closer = await h.api.windowAction('openHere', { sourceId: 'later-source', sessionId: fresh, folder: base, near: near + 1 }, {});
      const first = await h.api.windowAction('openHere', { sourceId: 'later-source', sessionId: fresh, folder: base }, {});
      eq([held.outcome, got.length, closer.outcome, first.outcome], ['opened', 1, 'noWindow', 'noWindow'],
        'asked with how closely the nearest window holds the folder, a window whose workspace holds it second opens it; it leaves it to a window that holds it more closely, and without that, to the one whose first folder it is');
      b.vscode.workspace.workspaceFolders = [];
    }

    /* A supervisor's model change the host asks of the window: done by the source of a conversation this window shows,
       left to another window for one it does not. */
    {
      const changed = [];
      b.api.registerSource({ protocol: 1, id: 'model-source', label: 'Models', features: ['shows', 'setModel'], listConversations: async () => [],
        shows: (sessionId) => sessionId === 'ses_shown0001',
        setModel: async (sessionId, a) => { changed.push([sessionId, a.model, a.by && a.by.key, a.shown]); return { outcome: 'set', reason: '', model: a.model, effort: '', label: 'Model B', from: { model: 'model-a', effort: '' } }; } });
      const by = { key: kS, title: 'Supervisor' };
      const shown = await h.api.windowAction('setModel', { sourceId: 'model-source', sessionId: 'ses_shown0001', model: 'model-b', effort: '', by }, {});
      const other = await h.api.windowAction('setModel', { sourceId: 'model-source', sessionId: 'ses_other0001', model: 'model-b', effort: '', by }, {});
      eq([shown.outcome, shown.label, changed, other.outcome], ['set', 'Model B', [['ses_shown0001', 'model-b', kS, true]], 'noWindow'],
        'the window changes the model of a conversation it shows through its source, as its chat tab would, and leaves one it does not show');
    }

    b.control.state.config['agentTower.chat.runInBackground'] = false;
    await sup.step();
    await until(() => !sup.hostKeeps() && !h.mods.running());
    eq([sup.hostKeeps(), h.mods.running(), owner.holder(owner.fileOf(shared))], [false, false, null], 'with runInBackground off the window asks the host to hand back, and it does');
    const id2 = writeRelay(hsvc.dir, { asker: kS, to: kC, text: 'Window, carry this.', term: wsvc.state().leads[kC] ? wsvc.state().leads[kC].term : 0 });
    await wsvc.take();
    const r2 = await resultOf(hsvc.dir, id2);
    eq([r2 && r2.outcome, asked.length, delivered.filter(([s2]) => s2 === C).length, userTexts(h.api, C).filter((x) => x.includes('Window, carry this.')).length], ['submitted', 1, 1, 0],
      'then the window alone carries the next one out, through its own source');

    /* A conversation under another extension's source runs in that extension, not in the host. */
    b.control.state.config['agentTower.chat.runInBackground'] = true;
    await sup.step();
    await until(() => sup.hostKeeps() && h.mods.running());
    eq([sup.hostKeeps(), h.mods.running()], [true, true], 'with runInBackground on again the window asks the host to take over again');
    const otherAsked = [];
    const other = b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', extensionId: 'xnervwang.codex-plus', features: ['messages', 'shows'],
      listConversations: async () => [conv('cx-other', 'Codex conversation')], shows: () => true, canDeliver: () => true,
      messaging: { generic: true, channels: [] }, deliverAnswer: async () => ({ outcome: 'submitted' }),
      madeRequest: (...a) => { otherAsked.push(a); return true; } });
    await until(() => sup.service().sessions().length === 3);
    await sup.step();
    await until(() => !sup.hostKeeps() && !h.mods.running());
    eq([sup.hostKeeps(), h.mods.running(), owner.holder(owner.fileOf(shared))], [false, false, null],
      "with a conversation under another extension's source, the window asks the host to hand back");
    const deliveredBefore = delivered.length;
    const m2 = messages.writeRequest(shared, { kind: 'send', from: { sourceId: 'codex', sessionId: 'cx-other' }, to: kC, text: 'From the other extension.', via: 'tool' });
    await until(() => fs.existsSync(path.join(shared, 'messages', `${m2}.result.json`)));
    let mr2 = null;
    try { mr2 = JSON.parse(fs.readFileSync(path.join(shared, 'messages', `${m2}.result.json`), 'utf8')); } catch (_) { mr2 = null; }
    eq([mr2 && mr2.outcome, otherAsked.filter((a) => a[0] === 'cx-other').length, delivered.length - deliveredBefore], ['submitted', 1, 1],
      "and a message from that conversation is confirmed by its own extension's source and carried out by the window");
    if (other && other.registration) other.registration.dispose();

    listen.dispose();
    b.close();
    await h.host.close({});
    if (had === undefined) delete process.env.AGENT_TOWER_HOST_HOME; else process.env.AGENT_TOWER_HOST_HOME = had;
  }
};
