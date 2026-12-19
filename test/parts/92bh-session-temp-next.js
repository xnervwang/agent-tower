// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The New bar's hourglass (src/session-list.js armTemp), which the session list keeps for each window: the page's
 * clicks turn it on and off, each with a number, and the model carries it. A conversation the user starts from another
 * New Conversation entry takes it (takeTemporaryNext) only from an agent that starts temporary conversations, and only
 * in a trusted window; taking it turns it off, and so does a temporary conversation the list starts. New Session in the
 * title bar, started by the host because the page has no model yet, is temporary while it is on (session-list-host.js
 * startHere). The chat pages ask through the core's newAgent.takeTemporary (src/host.js).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const fake = require(path.join(root, 'test', 'fake-vscode.js'));
  const L = require(path.join(root, 'src', 'session-list.js'));
  const { vscode, control } = fake.create({ trusted: true });
  vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
  const entries = [];
  const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
  const shared = tmp('shared');
  const host = { vscode, registry, trusted: () => control.state.trusted, memento: fake.memento(), globalMemento: fake.memento(),
    shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({ tempMinutes: 10 }) };
  const source = (id, features) => {
    const ev = new fake.EventEmitter();
    const s = {
      protocol: 1, id, label: id, features, calls: [],
      listSessions: async () => ({ sessions: [], cursor: null }),
      onDidChangeSessions: ev.event,
      sessionActions: { open: ['tab'], create: ['tab', 'sidebar'], rename: true, delete: true, own: [] },
      runSessionAction: async (action, ids, args) => { s.calls.push([action, args]); return { results: [{ sessionId: action === 'create' ? `${id}-new${s.calls.length}` : '', outcome: 'done' }] }; },
    };
    return s;
  };
  const codex = source('codex', ['sessions', 'temporary']);
  const plain = source('plain', ['sessions']);
  entries.push({ id: 'codex', source: codex }, { id: 'plain', source: plain });
  const list = L.createSessionList(host, {});
  let fired = 0;
  list.onDidChange(() => fired++);
  await list.refresh();
  const glass = () => list.model().tempNext;

  eq([glass(), list.temporaryNext()], [{ on: false, seq: 0 }, false], 'the hourglass starts off');
  fired = 0;
  list.armTemp(true, 1);
  eq([glass(), list.temporaryNext(), fired > 0], [{ on: true, seq: 1 }, true, true], "the page's click turns it on with its number, and the list tells its listeners");
  fired = 0;
  list.armTemp(true, 1);
  eq(fired, 0, 'the same state again changes nothing');
  eq([list.takeTemporaryNext('plain'), glass().on], [false, true], 'an agent with no temporary conversations does not take it, and it stays on');
  eq([list.takeTemporaryNext('nobody'), glass().on], [false, true], 'nor does an agent the window does not have');
  control.state.trusted = false;
  eq([list.takeTemporaryNext('codex'), glass().on], [false, true], 'nor anything in Restricted Mode');
  control.state.trusted = true;
  eq([list.takeTemporaryNext('codex'), glass()], [true, { on: false, seq: 1 }], 'an agent that starts temporary conversations takes it, which turns it off');
  eq(list.takeTemporaryNext('codex'), false, 'once off, nothing takes it');

  list.armTemp(true, 4);
  list.armTemp(false, 2);
  eq(glass(), { on: false, seq: 4 }, "a reloaded page, whose clicks are numbered from 1 again, still turns it on or off, and the highest number is kept");
  list.armTemp(true, 5);
  eq(await list.create('codex', 'tab', '', { temporary: true }), 'done', 'the list starts a temporary conversation');
  eq([glass().on, list.isTemporary('codex', 'codex-new1')], [false, true], 'starting it turns the hourglass off');
  list.armTemp(true, 6);
  eq([await list.create('codex', 'tab', ''), glass().on], ['done', true], 'an ordinary conversation the list starts leaves the hourglass on');

  /* The host side: New Session in the title bar started by the host, and the chat pages' question to the core. */
  const hostSrc = fs.readFileSync(path.join(root, 'src', 'session-list-host.js'), 'utf8');
  eq(/return m\.newSource \? list\.create\(m\.newSource, m\.newWhere, '', \{ temporary: list\.takeTemporaryNext\(m\.newSource\) \}\) : 'nowhere';/.test(hostSrc), true,
    'New Session started by the host is temporary while the hourglass is on, which turns the hourglass off');
  const coreSrc = fs.readFileSync(path.join(root, 'src', 'host.js'), 'utf8');
  eq(/takeTemporary: \(sourceId\) => \{[\s\S]{0,400}views\.sessionList\.takeTemporaryNext\(id\) === true/.test(coreSrc), true,
    "the core's newAgent.takeTemporary asks the session list");
  const page = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
  eq([/send\(\{ kind: 'tempNext', on: tempOn, seq: \+\+tempSeq \}\);/.test(page), /if \(!t \|\| !Number\.isInteger\(t\.seq\) \|\| t\.seq < tempSeq\) return;/.test(page),
    /takeTemp\(model\);\n\s+newTemp\.disabled = !cur\.temporary;/.test(page)], [true, true, true],
  "the page sends each click with a number and draws the model's hourglass only once the host has the latest click");
  list.dispose();
};
