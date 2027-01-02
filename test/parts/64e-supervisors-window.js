// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors in a window (src/supervisors/window.js) and the Supervisor panel (src/supervisors/view.js): the window
 * shows the panel, the conversation in front ticks another one there, the core's stewardsOf() and managedBy() answer from Agent Tower's
 * table, the window writes its entry beside the table, and a request of the supervisor it shows is carried out.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const viewModule = require(path.join(root, 'src', 'supervisors', 'view.js'));
  const until = async (fn) => { for (let i = 0; i < 150 && !fn(); i++) await wait(20); };
  const X1 = 'Sup0001', X2 = 'Conv0002';
  const start = () => {
    let views = null;
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false },
      views: (host, o) => { views = require(path.join(root, 'src', 'views.js')).create(host, o); return views; },
      viewOptions: { listWaitMs: 40, refreshMs: 1e9, attentionWarmupMs: 0, attentionBatchMs: 10 } });
    return { b, views: () => views };
  };
  const conv = (sessionId, title) => ({ sessionId, title, cwd: '/w', lastActiveAt: 1000, running: true, state: 'idle', activity: 'stopped' });

  /* ── The window runs them ── */
  {
    const { b, views } = start();
    const madeRequests = [];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [conv(X1, 'Codex supervisor'), conv(X2, 'Port the parser')],
      shows: () => true, canDeliver: () => true,
      deliverAnswer: async () => ({ outcome: 'submitted' }),
      madeRequest: (...a) => { madeRequests.push(a); return true; } });
    const listen = b.api.onDidChangeAllConversations(() => {});
    await until(() => views()._parts.supervisors().service() && views()._parts.supervisors().service().sessions().length === 2);
    const sup = views()._parts.supervisors();
    const svc = sup.service();
    eq([!!svc, b.control.state.context['agentTower.supervisorsKept'], svc.dir], [true, true, path.join(b.home, 'supervisors')],
      'the window runs the supervisors over Agent Tower\'s folder and shows the panel');
    const front = { sourceId: 'codex', sessionId: X1 };
    const m0 = viewModule.model(svc, front);
    eq([m0.why, m0.front.title, m0.groups.map((g) => [g.name, g.rows.map((r) => [r.title, r.ticked])])], ['', 'Codex supervisor', [['Codex', [['Port the parser', false]]]]],
      'with a conversation that can supervise in front, the panel lists the other open conversations by agent, none ticked');
    const f = views()._parts.focus;
    f.sourceId = 'codex'; f.sessionId = X1;
    await sup.view().act({ type: 'tick', key: `codex:${X2}`, on: true });
    const m1 = sup.view().model();
    eq([m1.count, m1.groups[0].rows[0].ticked, m1.groups[0].rows[0].role], [1, true, 'lead'], 'a tick in the panel puts the conversation on its list, and it leads it');
    eq([b.api.stewardsOf('codex', X2).map((s) => [s.sessionId, s.lead, s.title]), b.api.stewardOf('codex', X2)],
      [[[X1, true, 'Codex supervisor']], { sourceId: 'codex', sessionId: X1 }], 'the core\'s stewardsOf() and stewardOf() answer from Agent Tower\'s table');
    const html = viewModule.body(m1);
    eq([/<b><span class="t">Codex supervisor<\/span>[^]*?<\/b> <span class="said">manages 1 conversation<\/span>/.test(html), /data-key="codex:Conv0002" checked/.test(html), /<span class="role lead"[^>]*>Lead<\/span>/.test(html)], [true, true, true],
      'the panel draws the supervisor, the ticked row and its role');
    await sup.view().act({ type: 'switch', which: 'new', on: true });
    eq(!!svc.state().table[`codex:${X1}`].newSince, true, 'a switch in the panel turns New conversations on');

    /* A request of the supervisor this window shows. */
    const dir = svc.dir;
    const id = crypto.randomUUID();
    fs.writeFileSync(path.join(dir, 'relay', `${id}.v4.json`), JSON.stringify({ id, action: 'send', to: `codex:${X2}`, text: 'Run the tests.', at: Date.now(), seq: 1,
      steward: `codex:${X1}`, term: svc.state().leads[`codex:${X2}`].term, caller: `codex:${X1}`, via: 'tool',
      call: { tool: 'supervise_relay', text: 'Run the tests.', to: `codex:${X2}`, action: 'send', asked: false } }));
    await svc.take();
    await until(() => fs.existsSync(path.join(dir, 'relay', `${id}.result.json`)));
    const answer = JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${id}.result.json`), 'utf8'));
    eq([answer.outcome, madeRequests.length && madeRequests[0].slice(0, 3)], ['submitted', [X1, 'relay', 'Run the tests.']],
      'a supervisor\'s request is confirmed by its source in this window and delivered through the core');
    await wait(3100);
    const own = require(path.join(root, 'chat', 'src', 'shared', 'window-entries.js')).fileName(process.pid,
      require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js')).ownDomain());
    const entry = JSON.parse(fs.readFileSync(path.join(dir, 'windows', own), 'utf8'));
    eq([entry.pid, entry.sessions.sort()], [process.pid, [`codex:${X1}`, `codex:${X2}`].sort()], 'the window writes the conversations it shows beside the table, by key');
    listen.dispose();
    b.close();
    eq(fs.existsSync(path.join(dir, 'windows', own)), false, 'and takes its entry away when it closes');
  }

  /* ── A reply not read yet reaches the panel ── The core's list of every conversation carries no unseen, so the
     session table takes it from what the windows report (the attention files), and the panel draws the envelope. */
  {
    const { b, views } = start();
    const X3 = 'Conv0003';
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [conv(X1, 'Codex supervisor'), Object.assign(conv(X3, 'Finished run'), { unseen: true, state: 'unread' })],
      shows: () => true, canDeliver: () => true });
    const listen = b.api.onDidChangeAllConversations(() => {});
    const unseenOf = () => { const s = views()._parts.supervisors().service(); const c = s && s.sessions().find((x) => x.key === `codex:${X3}`); return !!(c && c.unseen); };
    await until(unseenOf);
    const svc = views()._parts.supervisors().service();
    eq(unseenOf(), true, 'a conversation whose reply is not read yet is unseen in the window\'s session table');
    const m = viewModule.model(svc, { sourceId: 'codex', sessionId: X1 });
    const row = m.groups.flatMap((g) => g.rows).find((r) => r.key === `codex:${X3}`);
    eq([!!row && row.unseen, /class="env"|envelope/i.test(viewModule.body(m))], [true, true], 'and the Supervisor panel draws its envelope');
    listen.dispose();
    b.close();
  }

  /* ── A conversation another window on this machine shows ── This window's session list has no row for it (it belongs
     to another project), so its processes, start and archive come from that window's file (attention.js facts). A file
     from a window on another machine is ignored, since its process ids mean nothing here. */
  {
    const { b, views } = start();
    const attention = require(path.join(root, 'src', 'attention.js'));
    const { ownDomain } = require(path.join(root, 'chat', 'src', 'claude-workplan', 'pythons.js'));
    const X6 = 'Conv0006', X7 = 'Conv0007';
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [conv(X1, 'Codex supervisor'), conv(X6, 'Shown in the other project'), conv(X7, 'Shown on another machine')],
      shows: (x) => x === X1, canDeliver: () => true });
    const dir = path.join(b.home, attention.ATTENTION_DIR);
    fs.mkdirSync(dir, { recursive: true });
    const procs = [{ pid: process.pid, startedAt: 1000, kind: 'here', label: 'Agent Tower' }, { pid: process.ppid || 1, startedAt: 2000, kind: 'terminal', label: 'a terminal' }];
    const file = (name, domain, sessionId) => fs.writeFileSync(path.join(dir, name), JSON.stringify({ format: attention.FORMAT, at: Date.now(), items: [], front: [], settled: [],
      project: 'other', needs: [], quiet: [], domain, facts: [{ sourceId: 'codex', sessionId, procs, createdAt: 4242, archived: true }] }));
    file('other-0000aaaa.json', ownDomain(), X6);
    file('far-0000bbbb.json', `${ownDomain()}-another-machine`, X7);
    const listen = b.api.onDidChangeAllConversations(() => {});
    const of = (x) => { const svc = views()._parts.supervisors().service(); return svc ? svc.sessions().find((c) => c.key === `codex:${x}`) || null : null; };
    await until(() => { const c = of(X6); return !!c && c.procs.length === 2; });
    const near = of(X6) || {}, far = of(X7) || {};
    eq([(near.procs || []).map((p) => p.pid), near.createdAt, near.archived], [procs.map((p) => p.pid), 4242, true],
      "a window's session table fills in a conversation that only another window here shows, from that window's file");
    eq([(far.procs || []).length, far.createdAt || 0, far.archived === true], [0, 0, false], 'but not those another machine\'s window reports');
    listen.dispose();
    b.close();
  }

  /* ── The messages this window's chat pages get ── A request only the user may make is refused when the latest
     message typed in the supervisor is one Agent Tower typed there for someone else, as the conversation host checks it;
     and a supervisor's message reaching a conversation is recorded beside the table for the other windows. */
  {
    /* Required after boot, which loads this repository's modules afresh. */
    const { b, views } = start();
    const windowEvents = require(path.join(root, 'src', 'supervisors', 'window-events.js'));
    const typed = require(path.join(root, 'src', 'supervisors', 'typed.js'));
    const table = require(path.join(root, 'src', 'supervisors', 'table.js'));
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['supervise', 'messages', 'shows'],
      listConversations: async () => [Object.assign(conv(X1, 'Codex supervisor'), { lastUserAt: Date.now() }), conv(X2, 'Port the parser')],
      shows: () => true, canDeliver: () => true, deliverAnswer: async () => ({ outcome: 'submitted' }), madeRequest: () => true });
    const listen = b.api.onDidChangeAllConversations(() => {});
    await until(() => views()._parts.supervisors().service() && views()._parts.supervisors().service().sessions().length === 2);
    const svc = views()._parts.supervisors().service();
    const dir = svc.dir;
    table.setManaged(`codex:${X1}`, [`codex:${X2}`], {}, { dir, title: 'Codex supervisor', now: Date.now() });
    await svc.pass();
    const answer = 'Stop managing the parser.';
    typed.noteTyped(dir, answer);
    windowEvents.emit({ key: `codex:${X1}`, ev: { type: 'userMessage', text: answer, at: Date.now() } });
    const id = crypto.randomUUID();
    fs.writeFileSync(path.join(dir, 'relay', `${id}.v4.json`), JSON.stringify({ id, action: 'drop', to: `codex:${X2}`, text: '', at: Date.now(), seq: 1,
      steward: `codex:${X1}`, caller: `codex:${X1}`, via: 'tool', call: { op: 'drop', key: `codex:${X2}`, value: '' } }));
    await svc.take();
    await until(() => fs.existsSync(path.join(dir, 'relay', `${id}.result.json`)));
    const r = (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'relay', `${id}.result.json`), 'utf8')); } catch (_) { return null; } })();
    eq([r && r.outcome, /Agent Tower typed it into this conversation/.test((r && r.reason) || '')], ['refused', true],
      'in a window, a list change is refused when the latest message typed in the supervisor is one Agent Tower typed for someone else');
    const came = Date.now() - 1000;
    windowEvents.emit({ key: `codex:${X2}`, ev: { type: 'userMessage', text: table.withFrom(`codex:${X1}`, 'Codex supervisor', 'Run the tests.'), at: came } });
    const other = typed.createLastTyped({ dir });
    eq(other.arrivedAt(`codex:${X2}`), came,
      'a supervisor\'s message reaching a conversation this window shows is recorded beside the table, for a window that does not show it');
    other.dispose();
    listen.dispose();
    b.close();
  }
};
