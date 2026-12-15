// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The record beside a Codex conversation's plan of who gave it its title (chat/src/host/title-record.js), kept up to
 * date from Codex's list (chat/src/host/codex-titles.js) each time the Codex source reads it
 * (chat/src/host/engine-source.js): a new conversation's record goes from the placeholder to its first message and to
 * the name Codex makes up from it, as Codex's own; a later change is the user's; a record just written by a rename here
 * is left alone. Whether Codex named it within ten minutes of its start goes by the time Codex named it (the row's
 * namedAt); a name without that time is the user's, however young the conversation. A conversation with no record gets
 * one as Codex's own list records it: Codex's while Codex has not named it or named it that early, else the user's.
 * Sub-agents and Claude Code's conversations get none.
 */
const fs = require('fs');
const path = require('path');

const NEW = '01a20000-0000-7000-8000-0000000f0001';
const FRESH = '01a20000-0000-7000-8000-0000000f0002';
const OLD = '01a20000-0000-7000-8000-0000000f0003';
const CHILD = '01a20000-0000-7000-8000-0000000f0004';
const LATE = '01a20000-0000-7000-8000-0000000f0005';
const UNNAMED = '01a20000-0000-7000-8000-0000000f0006';
const NOTIME = '01a20000-0000-7000-8000-0000000f0007';
const YOUNG = '01a20000-0000-7000-8000-0000000f0009';
const SLOW = '01a20000-0000-7000-8000-0000000f0008';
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
    noteCodexTitles(records, [row(NEW, 'Parser bug fix', { named: true, namedAt: now })], { now });
    eq([records.read(NEW).title, records.read(NEW).by, records.read(NEW).at], ['Parser bug fix', 'extension', now],
      'the name Codex makes up from it within ten minutes of the start is Codex\'s too, kept with the time Codex named it');
    now = t0 + NAMED_WITHIN_MS + 5 * MIN;
    noteCodexTitles(records, [row(NEW, 'Parser bug fix, read late', { named: true, namedAt: t0 + 3 * MIN })], { now });
    eq([records.read(NEW).title, records.read(NEW).by], ['Parser bug fix, read late', 'extension'],
      'a name Codex gave within ten minutes is Codex\'s even when the list is read after them: the time Codex named it counts, not the read');
    now += MIN;
    noteCodexTitles(records, [row(NEW, 'Budget parser', { named: true, namedAt: now })], { now });
    eq([records.read(NEW).title, records.read(NEW).by], ['Budget parser', 'user'], 'a later change of title, made outside this window, is the user\'s');
    await records.rename(NEW, 'Supervisor title', { by: 'supervisor', steward: 'codex:x' }, async () => {});
    now += 1000;
    noteCodexTitles(records, [row(NEW, 'Budget parser')], { now });
    eq([records.read(NEW).title, records.read(NEW).by], ['Supervisor title', 'supervisor'], 'a record a rename here wrote is left alone while Codex\'s list has not caught up');
    now += SETTLE_MS + 1000;
    noteCodexTitles(records, [row(NEW, 'Supervisor title')], { now });
    eq(records.read(NEW).by, 'supervisor', 'and once the list shows that title, the record is as the rename wrote it');

    const old = now - 60 * MIN;
    noteCodexTitles(records, [row(FRESH, 'Started in a terminal', { createdAt: now - MIN }),
      row(OLD, 'Named by Codex long ago', { createdAt: old, named: true, namedAt: old + 2 * MIN }),
      row(LATE, 'Renamed by the user', { createdAt: old, named: true, namedAt: old + 30 * MIN }),
      row(UNNAMED, 'The first words, never named', { createdAt: old }),
      row(NOTIME, 'Named, no time known', { createdAt: old, named: true }),
      row(YOUNG, 'Named a minute in, no time known', { createdAt: now - MIN, named: true }),
      row(CHILD, 'Hubble', { kind: 'subagent', parentId: NEW, createdAt: now - MIN })], { now });
    const got = (id) => { const r = records.read(id); return r && [r.title, r.by, r.at]; };
    eq([got(FRESH), got(OLD), got(LATE), got(UNNAMED), got(NOTIME), got(YOUNG), records.read(CHILD)],
      [['Started in a terminal', 'extension', now - MIN], ['Named by Codex long ago', 'extension', old + 2 * MIN], ['Renamed by the user', 'user', old + 30 * MIN],
        ['The first words, never named', 'extension', old], ['Named, no time known', 'user', now], ['Named a minute in, no time known', 'user', now], null],
      'a conversation with no record gets one as Codex\'s list records it: Codex\'s while unnamed or named within ten minutes of its start, the user\'s when named later or when the time is not known, even a minute after the start; a sub-agent gets none');
    records.write(SLOW, { title: 'Started an hour ago, named now', by: 'extension', at: now - SETTLE_MS - 1000 });
    noteCodexTitles(records, [row(SLOW, 'Codex named it late', { createdAt: old, named: true })], { now });
    eq(records.read(SLOW).by, 'user', 'without the time Codex named it, a new name is the user\'s');
    eq(fs.readdirSync(dir).sort(), [NEW, FRESH, OLD, LATE, UNNAMED, NOTIME, YOUNG, SLOW].map((id) => `${id}.title.json`).sort(), 'and nothing else is written beside the plans');
  }

  /* ── wired to the Codex source ── */
  {
    const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
    const { createBackend, normInfo } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));
    eq([normInfo({ id: NEW, named: true, namedAt: 1234 }), normInfo({ id: NEW, named: 'yes', namedAt: -1 })].map((r) => [r.named, r.namedAt]), [[true, 1234], [undefined, undefined]],
      'the row\'s naming, when Codex has named it, and the time it did, reach the Codex source as the engine gives them');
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
