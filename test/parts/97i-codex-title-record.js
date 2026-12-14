// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The record beside a Codex conversation's plan of who gave it its title (chat/src/host/title-record.js), kept up to
 * date from Codex's list (chat/src/host/codex-titles.js) each time the Codex source reads it
 * (chat/src/host/engine-source.js): a new conversation's record goes from the placeholder to its first message and to
 * the name Codex makes up from it, as Codex's own; a later change is the user's; a record just written by a rename here
 * is left alone; sub-agents, older conversations with no record and Claude Code's conversations get none.
 */
const fs = require('fs');
const path = require('path');

const NEW = '01a20000-0000-7000-8000-0000000f0001';
const FRESH = '01a20000-0000-7000-8000-0000000f0002';
const OLD = '01a20000-0000-7000-8000-0000000f0003';
const CHILD = '01a20000-0000-7000-8000-0000000f0004';
const CC = 'c1a0d000-1111-4222-8333-4444555500f1';

module.exports = async ({ eq, root, tmp }) => {
  const { createTitleRecords, PLACEHOLDER } = require(path.join(root, 'chat', 'src', 'host', 'title-record.js'));
  const { noteCodexTitles, NAMED_WITHIN_MS, SETTLE_MS } = require(path.join(root, 'chat', 'src', 'host', 'codex-titles.js'));
  const MIN = 60e3;

  /* ── the rule ── */
  {
    const dir = tmp('codex-titles');
    let now = 1_000_000_000_000;
    const records = createTitleRecords({ dir: () => dir, now: () => now });
    const t0 = now;
    records.noteCreated(NEW);
    eq(records.read(NEW) && [records.read(NEW).title, records.read(NEW).by], [PLACEHOLDER, 'extension'], 'a conversation started here is recorded with the placeholder');
    const row = (id, title, more = {}) => ({ id, title, cwd: '/w', kind: 'user', createdAt: t0, lastActiveAt: now, ...more });
    now += 5000;
    noteCodexTitles(records, [row(NEW, '')], { now });
    eq(records.read(NEW).title, PLACEHOLDER, 'before its first message Codex lists no title, and the placeholder stays');
    noteCodexTitles(records, [row(NEW, 'Fix the parser bug in budget.py')], { now });
    eq([records.read(NEW).title, records.read(NEW).by, records.read(NEW).at], ['Fix the parser bug in budget.py', 'extension', now],
      'once Codex lists its first message as its title, the record holds it, as Codex\'s, at once');
    now += 2 * MIN;
    noteCodexTitles(records, [row(NEW, 'Parser bug fix')], { now });
    eq([records.read(NEW).title, records.read(NEW).by], ['Parser bug fix', 'extension'], 'the name Codex makes up from it within ten minutes of the start is Codex\'s too');
    now = t0 + NAMED_WITHIN_MS + MIN;
    noteCodexTitles(records, [row(NEW, 'Budget parser')], { now });
    eq([records.read(NEW).title, records.read(NEW).by], ['Budget parser', 'user'], 'a later change of title, made outside this window, is the user\'s');
    await records.rename(NEW, 'Supervisor title', { by: 'supervisor', steward: 'codex:x' }, async () => {});
    now += 1000;
    noteCodexTitles(records, [row(NEW, 'Budget parser')], { now });
    eq([records.read(NEW).title, records.read(NEW).by], ['Supervisor title', 'supervisor'], 'a record a rename here wrote is left alone while Codex\'s list has not caught up');
    now += SETTLE_MS + 1000;
    noteCodexTitles(records, [row(NEW, 'Supervisor title')], { now });
    eq(records.read(NEW).by, 'supervisor', 'and once the list shows that title, the record is as the rename wrote it');

    noteCodexTitles(records, [row(FRESH, 'Started in a terminal', { createdAt: now - MIN }), row(OLD, 'Long ago', { createdAt: now - 60 * MIN }),
      row(CHILD, 'Hubble', { kind: 'subagent', parentId: NEW, createdAt: now - MIN })], { now });
    eq([records.read(FRESH) && [records.read(FRESH).title, records.read(FRESH).by], records.read(OLD), records.read(CHILD)],
      [['Started in a terminal', 'extension'], null, null],
      'a new conversation with no record gets one, as Codex\'s; an older one with none and a sub-agent get none');
    eq(fs.readdirSync(dir).sort(), [`${NEW}.title.json`, `${FRESH}.title.json`], 'and nothing else is written beside the plans');
  }

  /* ── wired to the Codex source ── */
  {
    const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
    const { createBackend } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));
    const t = Date.now();
    const rows = [
      { id: NEW, title: 'First words of the user', cwd: '/w', createdAt: t - MIN, lastActiveAt: t, status: 'idle', kind: 'user' },
      { id: CC, title: 'A Claude Code one', cwd: '/w', createdAt: t - MIN, lastActiveAt: t, status: 'idle' },
    ];
    const engines = { [NEW]: 'codex', [CC]: 'claude' };
    const backend = createBackend({ load: () => ({ create: () => ({ listSessions: async () => rows, onDidChangeSessions: () => ({ dispose() {} }),
      engineOf: (id) => engines[id] || '', engine: () => null }) }) });
    const registered = [];
    const core = { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } };
    const vscode = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
      window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
    const manager = { has: () => false, snapshot: () => null, get: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
    const dir = tmp('codex-titles-source');
    const records = createTitleRecords({ dir: () => dir });
    records.noteCreated(NEW);
    records.noteCreated(CC);
    registerAll({ vscode, core, backend, manager, open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '',
      folders: () => ['/w'], log: () => {}, env: {}, home: tmp('codex-titles-home'), records });
    await registered.find((s) => s.id === 'codex').listSessions({ folders: ['/w'] });
    await registered.find((s) => s.id === 'claude-code').listSessions({ folders: ['/w'] });
    eq([records.read(NEW) && records.read(NEW).title, records.read(CC) && records.read(CC).title], ['First words of the user', PLACEHOLDER],
      "the Codex source's list read puts a new conversation's first message in its record, which a supervisor's peek reads; the Claude Code source leaves its own as it was");
  }
};
