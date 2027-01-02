// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notification of what the session list archived and deleted on its own (src/session-list.js sweep,
 * src/sweep-words.js, src/attention.js announce, src/views.js): what a pass reports, and nothing for a pass that
 * archived and deleted none; the words for archived, deleted, both, and what an agent did not delete; the rows the
 * list hides while agentTower.sessions.hideBackground is on (background runs, sub-agents and empty conversations, of
 * every agent), counted by agent and kind instead of named, and named like the others while the setting is off, with
 * the log still naming them all; one notification
 * on this machine, in the focused window of the project, none in another window then or once it gets the focus, kept
 * while no window of the project has the focus and shown once one gets it, the passes kept so told as one; and its
 * Show Archived, which opens Archived sessions in the list. Every wait is for the event, with a deadline.
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

const DAY = 24 * 3600e3;

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  /* Each block runs on its own, so that one that throws, as on a build without these files, fails alone. */
  const block = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name}: ${(e && e.stack) || e}`); } };
  const need = (file) => require(path.join(root, file));
  const fake = need('test/fake-vscode.js');

  /* ── what a pass reports ── */
  await block('what a pass reports', async () => {
    const L = need('src/session-list.js');
    const now0 = 400 * DAY;
    let clock = now0;
    const now = () => clock;
    const setup = () => {
      clock = now0;
      const { vscode, control } = fake.create({ trusted: true });
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
      const entries = [];
      const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
      const reports = [];
      const host = { vscode, registry, trusted: () => control.state.trusted, memento: fake.memento(), globalMemento: fake.memento(),
        shared: (() => { const s = tmp('shared'); return (name) => path.join(s, name); })(), asksOf: () => 0, open: async () => 'sent',
        settings: () => ({}), swept: (d) => reports.push(d) };
      return { vscode, control, entries, host, reports };
    };
    const source = (list, refuse = []) => {
      const ev = new fake.EventEmitter();
      const s = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions', 'sessionSeen'], sessions: list, calls: [],
        listSessions: async ({ cursor, limit }) => { const from = cursor ? Number(cursor) : 0; return { sessions: s.sessions.slice(from, from + limit), cursor: null }; },
        onDidChangeSessions: ev.event, noteSeen: () => {},
        sessionActions: { open: ['tab'], create: [], rename: true, delete: true, own: [] },
        runSessionAction: async (action, ids) => {
          s.calls.push([action, ids]);
          if (action === 'delete') s.sessions = s.sessions.filter((x) => !ids.includes(x.sessionId) || refuse.includes(x.sessionId));
          return { results: ids.map((x) => (refuse.includes(x) ? { sessionId: x, outcome: 'refused', reason: 'Not deleted: it is open in codex exec (pid 1). Close it there first.' }
            : { sessionId: x, outcome: 'done' })) };
        } };
      return s;
    };
    const idle = (id, title) => ({ sessionId: id, title, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 60 * DAY,
      lastActiveAt: now0 - 20 * DAY, lastReplyAt: now0 - 20 * DAY, viewedAt: now0 - 20 * DAY });
    const old = (id, title) => Object.assign(idle(id, title), { lastActiveAt: now0 - 200 * DAY, lastReplyAt: now0 - 200 * DAY, viewedAt: now0 - 200 * DAY });
    const fresh = (id, title) => Object.assign(idle(id, title), { lastActiveAt: now0 - DAY, lastReplyAt: now0 - DAY, viewedAt: now0 - DAY });

    {
      const t = setup();
      t.entries.push({ id: 'codex', source: source([idle('i1', 'Sketch the parser'), idle('i2', 'Benchmark the cache'), idle('i3', 'Try a new layout'),
        idle('i4', 'Old spike'), idle('i5', 'Another spike'), old('g1', 'Long archived one'), old('g2', 'Long archived two'), fresh('f1', 'Still going')]) });
      const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
      const st = list.store();
      st.archive([['codex', 'g1'], ['codex', 'g2']], true, { since: now0 - 100 * DAY });
      st.swept();
      st.flush();
      await list.refresh();
      eq(t.reports, [], 'no report while the pass is not due');
      clock = now0 + 2 * 3600e3;
      await list.sweep();
      eq(t.reports, [{ days: 14, archived: 5, deleted: 2, refused: 0,
        titles: { archived: ['“Sketch the parser”', '“Benchmark the cache”', '“Try a new layout”'], deleted: ['“Long archived one”', '“Long archived two”'] }, refusedLine: '' }],
      'a pass that archived and deleted reports how many of each, the first three titles of each as the Delete dialog quotes them, and the days of the rule');
      /* The list reads its sources again before the next pass, as each refresh does before it sweeps. */
      await list.refresh({ relist: true });
      clock += 2 * 3600e3;
      const again = await list.sweep();
      eq([again.ran, t.reports.length], [true, 1], 'a pass that archived and deleted nothing reports nothing');
      list.dispose();
    }
    {
      const t = setup();
      t.entries.push({ id: 'codex', source: source([idle('i1', 'Sketch the parser'), old('h1', 'Held by a terminal')], ['h1']) });
      const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
      const st = list.store();
      st.archive([['codex', 'h1']], true, { since: now0 - 100 * DAY });
      st.swept();
      st.flush();
      await list.refresh();
      clock = now0 + 2 * 3600e3;
      await list.sweep();
      eq(t.reports, [{ days: 14, archived: 1, deleted: 0, refused: 1, titles: { archived: ['“Sketch the parser”'], deleted: [] },
        refusedLine: '“Held by a terminal”: it is open in codex exec (pid 1). Close it there first.' }],
      'a conversation its agent did not delete is reported with the reason, without the "Not deleted:" it begins with');
      await list.refresh({ relist: true });
      clock += 2 * 3600e3;
      const again = await list.sweep();
      eq([again.ran, again.refused, t.reports.length], [true, 1, 1], 'a pass whose only deletion its agent refused, which archived nothing, reports nothing');
      list.dispose();
    }
    {
      /* A conversation with messages and no title, as a Codex thread the user never named, which the list shows as
         (untitled): the notification names it by its agent, not by its id, which the list shows nowhere. */
      const t = setup();
      const UNNAMED = '0000aaaa-0000-4000-8000-00000000aa01';
      t.entries.push({ id: 'codex', source: source([idle(UNNAMED, ''), idle('i1', 'Sketch the parser')]) });
      const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
      list.store().swept();
      list.store().flush();
      await list.refresh();
      clock = now0 + 2 * 3600e3;
      await list.sweep();
      const W = need('src/sweep-words.js');
      const r = t.reports[0] || {};
      const words = (W.wordsOf(t.reports) || {}).text || '';
      eq([r.archived, (r.titles || {}).archived, JSON.stringify(t.reports).includes(UNNAMED), words.includes(UNNAMED)],
        [2, ['an untitled Codex conversation', '“Sketch the parser”'], false, false],
        'an archived conversation with no title is named by its agent, and its id is in neither the report nor the words');
      const one = W.wordsOf([{ days: 14, archived: 1, deleted: 0, refused: 0, titles: { archived: r.titles ? r.titles.archived.slice(0, 1) : [], deleted: [] }, refusedLine: '' }]);
      eq(one && one.text, 'Archived an untitled Codex conversation, inactive for 14 days or more. You can unarchive it in Archived sessions.',
        'alone, the sentence reads with it as with a title');
      list.dispose();
    }
  });

  /* ── the rows the list hides, in a pass ── */
  await block('the rows the list hides, in a pass', async () => {
    const L = need('src/session-list.js');
    const mapper = need('src/engines/codex/mapper.js');
    const now0 = 400 * DAY;
    let clock = now0;
    const now = () => clock;
    /* The kinds Codex's rows get from a thread's source (mapper.js originOf): a review of an approval request Codex
       starts on its own, a `codex exec` run and a spawned sub-agent. */
    const codexKind = (src) => mapper.sessionInfoOf({ id: 'k', preview: 'x', cwd: '/w', createdAt: 1, recencyAt: 1, source: src }).kind;
    const review = codexKind({ subAgent: { other: 'guardian' } });
    const exec = codexKind('exec');
    const spawned = codexKind({ subAgent: { thread_spawn: { parent_thread_id: 'x-u1', agent_nickname: 'Scout' } } });
    eq([review, exec, spawned], ['background', 'background', 'subagent'], 'Codex gives its approval reviews and exec runs the kind background, a spawned sub-agent the kind subagent');
    const setup = (settings) => {
      clock = now0;
      const { vscode, control } = fake.create({ trusted: true });
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(tmp('ws')) }];
      const entries = [];
      const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
      const reports = [], said = [];
      const host = { vscode, registry, trusted: () => control.state.trusted, memento: fake.memento(), globalMemento: fake.memento(), say: (m) => said.push(String(m)),
        shared: (() => { const s = tmp('shared'); return (name) => path.join(s, name); })(), asksOf: () => 0, open: async () => 'sent',
        settings: () => settings, swept: (d) => reports.push(d) };
      return { entries, host, reports, said };
    };
    const source = (id, label, list, refuse = []) => {
      const ev = new fake.EventEmitter();
      const s = { protocol: 1, id, label, features: ['sessions', 'sessionSeen'], sessions: list,
        listSessions: async ({ cursor, limit }) => { const from = cursor ? Number(cursor) : 0; return { sessions: s.sessions.slice(from, from + limit), cursor: null }; },
        onDidChangeSessions: ev.event, noteSeen: () => {},
        sessionActions: { open: ['tab'], create: [], rename: true, delete: true, own: [] },
        runSessionAction: async (action, ids) => {
          if (action === 'delete') s.sessions = s.sessions.filter((x) => !ids.includes(x.sessionId) || refuse.includes(x.sessionId));
          return { results: ids.map((x) => (refuse.includes(x) ? { sessionId: x, outcome: 'refused', reason: 'Not deleted: it is open in codex exec (pid 1). Close it there first.' }
            : { sessionId: x, outcome: 'done' })) };
        } };
      return s;
    };
    const row = (id, title, kind, days) => ({ sessionId: id, title, kind, cwd: '/w', running: false, activity: 'stopped', createdAt: now0 - 300 * DAY,
      lastActiveAt: now0 - days * DAY, lastReplyAt: now0 - days * DAY, viewedAt: now0 - days * DAY });
    const idle = (id, title, kind = 'user') => row(id, title, kind, 20);
    const old = (id, title, kind = 'user') => row(id, title, kind, 200);
    const run = async (t, archivedBefore) => {
      const list = L.createSessionList(t.host, { now, since: now0 - 300 * DAY });
      const st = list.store();
      if (archivedBefore.length) st.archive(archivedBefore, true, { since: now0 - 100 * DAY });
      st.swept();
      st.flush();
      await list.refresh();
      clock = now0 + 2 * 3600e3;
      await list.sweep();
      list.dispose();
    };
    const byName = (a) => [...a].sort((x, y) => `${x.agent}/${x.kind}`.localeCompare(`${y.agent}/${y.kind}`));
    const W = need('src/sweep-words.js');
    const HIDDEN_TITLES = ['Approval review', 'Nightly report', 'Run the linter', 'Scout', 'Explore the repo', 'New conversation', 'opencode run job', 'Helper'];

    {
      /* Every agent's kinds other than the user's, with four approval reviews of one title, as Codex gives them. */
      const t = setup({});
      t.entries.push({ id: 'claude-code', source: source('claude-code', 'Claude Code', [idle('c-u1', 'Fix the flaky test'), idle('c-b1', 'Nightly report', 'background'),
        old('c-b2', 'Nightly report', 'background')]) });
      t.entries.push({ id: 'codex', source: source('codex', 'Codex', [idle('x-u1', 'Sketch the parser'), idle('x-g1', 'Approval review', review), idle('x-g2', 'Approval review', review),
        idle('x-g3', 'Approval review', review), idle('x-g4', 'Approval review', review), idle('x-e1', 'Run the linter', exec), idle('x-s1', 'Scout', spawned),
        old('x-g5', 'Approval review', review), old('x-u2', 'Long archived one')]) });
      t.entries.push({ id: 'opencode', source: source('opencode', 'OpenCode', [idle('o-s1', 'Explore the repo', 'subagent'), idle('o-e1', 'New conversation', 'empty'),
        idle('o-b1', 'opencode run job', 'background')]) });
      t.entries.push({ id: 'antigravity', source: source('antigravity', 'Antigravity', [idle('a-u1', 'Plan the release'), idle('a-s1', 'Helper', 'subagent')]) });
      await run(t, [['claude-code', 'c-b2'], ['codex', 'x-g5'], ['codex', 'x-u2']]);
      const r = t.reports[0] || {};
      eq([t.reports.length, r.archived, r.deleted, r.refused], [1, 14, 3, 0], 'the pass archives and deletes the hidden rows as it does the others, and counts them all');
      eq([[...((r.titles || {}).archived || [])].sort(), (r.titles || {}).deleted],
        [['“Fix the flaky test”', '“Plan the release”', '“Sketch the parser”'], ['“Long archived one”']], 'it names only the rows the list shows');
      eq([byName(((r.background || {}).archived) || []), byName(((r.background || {}).deleted) || [])], [[
        { agent: 'Antigravity', kind: 'subagent', n: 1 }, { agent: 'Claude Code', kind: 'background', n: 1 }, { agent: 'Codex', kind: 'background', n: 5 },
        { agent: 'Codex', kind: 'subagent', n: 1 }, { agent: 'OpenCode', kind: 'background', n: 1 }, { agent: 'OpenCode', kind: 'empty', n: 1 }, { agent: 'OpenCode', kind: 'subagent', n: 1 }],
      [{ agent: 'Claude Code', kind: 'background', n: 1 }, { agent: 'Codex', kind: 'background', n: 1 }]],
      'and counts the hidden rows by agent and kind, whichever agent lists them');
      const words = (W.wordsOf([r]) || { text: '' }).text;
      eq(HIDDEN_TITLES.filter((x) => JSON.stringify(r).includes(x) || words.includes(x)), [], 'no title of a hidden row is in what the pass reports or in the words');
      const deletedLine = t.said.find((m) => m.startsWith('session list: deleted ')) || '';
      eq([t.said.includes('session list: archived 14 conversations inactive for 14 days or more'), ['Nightly report', 'Approval review', 'Long archived one'].filter((x) => !deletedLine.includes(`"${x}"`))],
        [true, []], 'the log still counts all it archived and names all it deleted');
    }
    {
      /* The pass this change is for: only approval reviews, all of one title. */
      const t = setup({});
      t.entries.push({ id: 'codex', source: source('codex', 'Codex', [1, 2, 3, 4].map((i) => idle(`x-g${i}`, 'Approval review', review))) });
      await run(t, []);
      eq(t.reports, [{ days: 14, archived: 4, deleted: 0, refused: 0, titles: { archived: [], deleted: [] }, refusedLine: '',
        background: { archived: [{ agent: 'Codex', kind: 'background', n: 4 }], deleted: [] } }], 'a pass of hidden rows only names none of them');
      eq(W.wordsOf(t.reports), { text: 'Archived 4 Codex background runs inactive for 14 days or more.', archived: 4 },
        'its notification is one sentence that counts them, with Show Archived as before');
    }
    {
      /* With agentTower.sessions.hideBackground off the list shows these rows, and the notification names them as it
         names the others. */
      const t = setup({ hideBackground: false });
      t.entries.push({ id: 'codex', source: source('codex', 'Codex', [1, 2, 3, 4].map((i) => idle(`x-g${i}`, 'Approval review', review))) });
      await run(t, []);
      eq(t.reports, [{ days: 14, archived: 4, deleted: 0, refused: 0, titles: { archived: ['“Approval review”', '“Approval review”', '“Approval review”'], deleted: [] }, refusedLine: '' }],
        'with the setting off, the rows are named as the list shows them');
    }
    {
      /* A hidden row its agent did not delete is counted too, with the reason. */
      const t = setup({});
      t.entries.push({ id: 'codex', source: source('codex', 'Codex', [idle('x-u1', 'Sketch the parser'), old('x-g5', 'Approval review', review)], ['x-g5']) });
      await run(t, [['codex', 'x-g5']]);
      eq(t.reports, [{ days: 14, archived: 1, deleted: 0, refused: 1, titles: { archived: ['“Sketch the parser”'], deleted: [] }, refusedLine: '',
        refusedBackground: { agent: 'Codex', kind: 'background', why: 'it is open in codex exec (pid 1). Close it there first.' } }],
      'a hidden row that was not deleted is reported by its agent and kind, with the reason');
      eq((W.wordsOf(t.reports) || {}).text, 'Archived “Sketch the parser”, inactive for 14 days or more. You can unarchive it in Archived sessions. '
        + 'Couldn’t delete 1 Codex background run: it is open in codex exec (pid 1). Close it there first.', 'and the words say so without its title');
      eq(t.said.some((m) => m.startsWith('session list: left alone "Approval review"')), true, 'while the log names it');
    }
  });

  /* ── the words ── */
  await block('the words', () => {
    const W = need('src/sweep-words.js');
    const pass = (o) => Object.assign({ days: 14, archived: 0, deleted: 0, refused: 0, titles: { archived: [], deleted: [] }, refusedLine: '' }, o);
    eq(W.wordsOf([pass({ archived: 1, titles: { archived: ['“Sketch the parser”'], deleted: [] } })]),
      { text: 'Archived “Sketch the parser”, inactive for 14 days or more. You can unarchive it in Archived sessions.', archived: 1 },
      'one archived: its title, the rule, and where to unarchive it');
    eq(W.wordsOf([pass({ archived: 5, titles: { archived: ['“A”', '“B”', '“C”'], deleted: [] } })]).text,
      'Archived 5 conversations inactive for 14 days or more: “A”, “B”, “C” and 2 more. You can unarchive them in Archived sessions.',
      'several archived: how many, the first three titles and how many more');
    eq(W.wordsOf([pass({ archived: 2, titles: { archived: ['“A”', '“B”'], deleted: [] } })]).text,
      'Archived 2 conversations inactive for 14 days or more: “A” and “B”. You can unarchive them in Archived sessions.', 'two archived: both titles');
    eq(W.wordsOf([pass({ deleted: 1, titles: { archived: [], deleted: ['“D”'] } })]),
      { text: 'Deleted the archived conversation “D”. This can’t be undone.', archived: 0 },
      'one deleted: its title and that it cannot come back, with nothing to unarchive');
    eq(W.wordsOf([pass({ deleted: 4, titles: { archived: [], deleted: ['“D”', '“E”', '“F”'] } })]).text,
      'Deleted 4 archived conversations: “D”, “E”, “F” and 1 more. This can’t be undone.', 'several deleted');
    eq(W.wordsOf([pass({ archived: 2, deleted: 1, titles: { archived: ['“A”', '“B”'], deleted: ['“D”'] } })]),
      { text: 'Archived 2 conversations inactive for 14 days or more: “A” and “B”. You can unarchive them in Archived sessions. '
        + 'Deleted the archived conversation “D”. This can’t be undone.', archived: 2 }, 'both, in one notification');
    eq(W.wordsOf([pass({ deleted: 1, refused: 1, titles: { archived: [], deleted: ['“D”'] }, refusedLine: '“H”: it is open in codex exec (pid 1). Close it there first.' })]).text,
      'Deleted the archived conversation “D”. This can’t be undone. Couldn’t delete “H”: it is open in codex exec (pid 1). Close it there first.',
      'one its agent did not delete, as a deletion by hand tells it');
    eq(W.wordsOf([pass({ archived: 1, refused: 3, titles: { archived: ['“A”'], deleted: [] } })]).text,
      'Archived “A”, inactive for 14 days or more. You can unarchive it in Archived sessions. Couldn’t delete 3 conversations. The Agent Tower output channel lists them with the reasons.',
      'several not deleted: how many, and where the reasons are');
    eq([W.wordsOf([pass({})]), W.wordsOf([pass({ refused: 2 })]), W.wordsOf([])], [null, null, null], 'nothing archived or deleted: no notification');
    eq(W.wordsOf([pass({ archived: 2, titles: { archived: ['“A”', '“B”'], deleted: [] } }), pass({ days: 7, archived: 2, deleted: 1, titles: { archived: ['“C”', '“D”'], deleted: ['“E”'] } })]).text,
      'Archived 4 conversations: “A”, “B”, “C” and 1 more. You can unarchive them in Archived sessions. Deleted the archived conversation “E”. This can’t be undone.',
      'passes told together add up, take the first titles in order, and leave out a rule they did not share');
    eq(W.SHOW_ARCHIVED, 'Show Archived', 'the button that opens Archived sessions');

    /* The rows the list hides, counted by agent and kind (sweep's `background`). */
    const bg = (archived, deleted = []) => ({ background: { archived, deleted } });
    const codexRuns = (n) => ({ agent: 'Codex', kind: 'background', n });
    eq(W.wordsOf([pass({ archived: 4, ...bg([codexRuns(4)]) })]), { text: 'Archived 4 Codex background runs inactive for 14 days or more.', archived: 4 },
      'hidden rows only: one sentence that counts them, and Show Archived');
    eq(W.wordsOf([pass({ archived: 5, titles: { archived: ['“A”'], deleted: [] }, ...bg([codexRuns(4)]) })]).text,
      'Archived “A”, inactive for 14 days or more. You can unarchive it in Archived sessions. Also archived 4 Codex background runs.',
      'one shown row and hidden ones: the shown one named, the hidden ones counted after it');
    eq(W.wordsOf([pass({ archived: 9, titles: { archived: ['“A”', '“B”', '“C”'], deleted: [] }, ...bg([codexRuns(4)]) })]).text,
      'Archived 5 conversations inactive for 14 days or more: “A”, “B”, “C” and 2 more. You can unarchive them in Archived sessions. Also archived 4 Codex background runs.',
      'several shown rows: how many of them, their first three titles, and the hidden ones apart');
    eq(W.wordsOf([pass({ archived: 9, ...bg([{ agent: 'Claude Code', kind: 'background', n: 1 }, codexRuns(2), { agent: 'Codex', kind: 'subagent', n: 1 },
      { agent: 'OpenCode', kind: 'subagent', n: 2 }, { agent: 'OpenCode', kind: 'empty', n: 1 }, { agent: 'OpenCode', kind: 'background', n: 1 }, { agent: 'Antigravity', kind: 'subagent', n: 1 }]) })]).text,
    'Archived 1 Claude Code background run, 2 Codex background runs, 1 Codex sub-agent, 2 OpenCode sub-agents, 1 empty OpenCode conversation, 1 OpenCode background run '
      + 'and 1 Antigravity sub-agent inactive for 14 days or more.', 'each agent and kind counted, in one sentence');
    eq(W.wordsOf([pass({ deleted: 2, ...bg([], [codexRuns(2)]) })]), { text: 'Deleted 2 archived Codex background runs. This can’t be undone.', archived: 0 },
      'hidden rows deleted only: counted, and that they cannot come back');
    eq(W.wordsOf([pass({ deleted: 3, titles: { archived: [], deleted: ['“D”'] }, ...bg([], [codexRuns(2)]) })]).text,
      'Deleted the archived conversation “D”. Also deleted 2 archived Codex background runs. This can’t be undone.', 'a shown row and hidden ones deleted');
    eq(W.wordsOf([pass({ archived: 4, ...bg([codexRuns(4)]) }), pass({ archived: 3, titles: { archived: ['“A”'], deleted: [] }, ...bg([codexRuns(1), { agent: 'Codex', kind: 'subagent', n: 1 }]) })]).text,
      'Archived “A”, inactive for 14 days or more. You can unarchive it in Archived sessions. Also archived 5 Codex background runs and 1 Codex sub-agent.',
      'passes told together add up the hidden rows of each agent and kind');
    eq(W.wordsOf([pass({ archived: 1, refused: 1, titles: { archived: ['“A”'], deleted: [] }, refusedBackground: { agent: 'Codex', kind: 'background', why: 'it is open in codex exec (pid 1). Close it there first.' } })]).text,
      'Archived “A”, inactive for 14 days or more. You can unarchive it in Archived sessions. Couldn’t delete 1 Codex background run: it is open in codex exec (pid 1). Close it there first.',
      'a hidden row its agent did not delete: counted, with the reason');
  });

  /* ── one notification on this machine ── */
  await block('which window tells', async () => {
    const at = need('src/attention.js');
    const dir = path.join(tmp('shared'), 'attention');
    let clock = 9000000;
    const settings = { enabled: true, finished: true, waiting: true, system: false };
    const make = (name, project, { focused = false, writes = true } = {}) => {
      const w = { focused, told: [] };
      w.att = at.createAttention({ dir, windowId: `${name}-00000000`, now: () => clock, focused: () => w.focused, settings: () => settings,
        canWrite: () => writes, warmupMs: 0, batchMs: 10, show: () => {}, project: () => project,
        showNotices: (kind, list) => { w.told.push([kind, list.map((n) => n.data.n)]); } });
      return w;
    };
    const a = make('a', 'p1'), b = make('b', 'p1'), c = make('c', 'p2'), d = make('d', 'p1', { writes: false });
    const all = [a, b, c, d];
    const round = () => { for (let i = 0; i < 2; i++) for (const w of all) { w.att.publish([]); w.att.refresh(); } };
    const told = () => all.map((w) => w.told.splice(0));
    const data = (n) => ({ n, archived: 1 });
    round();

    const id = a.att.announce('swept', data(1));
    round();
    eq([typeof id === 'string' && id !== '', told()], [true, [[], [], [], []]], 'with no window of the project focused, none tells it');
    b.focused = true;
    round();
    eq(told(), [[], [['swept', [1]]], [], []], 'the window of the project that gets the focus tells it, in one notification');
    b.focused = false; a.focused = true;
    round();
    a.focused = false; b.focused = true;
    round();
    eq(told(), [[], [], [], []], 'neither window tells it again, the one that made it getting the focus included');
    eq(JSON.parse(fs.readFileSync(path.join(dir, 'a-00000000.json'), 'utf8')).notices, undefined, 'and the window that made it drops it once told');

    b.focused = false; a.focused = true;
    a.att.announce('swept', data(2));
    eq(told(), [[['swept', [2]]], [], [], []], 'a window of the project with the focus tells its own at once');
    a.focused = false; b.focused = true;
    round();
    eq(told(), [[], [], [], []], 'and the other window does not, once it gets the focus');

    b.focused = false;
    a.att.announce('swept', data(3));
    clock += 3600e3;
    round();
    a.att.announce('swept', data(4));
    round();
    c.focused = true;
    round();
    d.focused = true; c.focused = false;
    round();
    eq(told(), [[], [], [], []], 'a window of another project with the focus leaves it, and so does a window that writes no file, as in Restricted Mode');
    d.focused = false; b.focused = true;
    round();
    eq(told(), [[], [['swept', [3, 4]]], [], []], 'the passes kept while no window of the project had the focus are told together, oldest first, once one gets it');

    b.focused = false;
    a.att.announce('swept', data(5));
    clock += at.SETTLED_MS + 1000;
    round();
    b.focused = true;
    round();
    eq(told(), [[], [], [], []], 'one left untold past SETTLED_MS is dropped');
    for (const w of all) w.att.dispose();
  });

  /* ── the page opens the section it is asked for ── */
  await block('the page shows Archived sessions', () => {
    const vm = require('vm');
    const page = vm.createContext({ document: { getElementById: () => null } });
    vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-row.js'), 'utf8'), page);
    vm.runInContext(fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8'), page);
    const ui = { collapsed: { account: true, closed: true, archived: true, ungrouped: false }, filter: page.filterOf({ active: true, pinned: true }),
      hidden: { codex: true }, search: 'parser', searchOpen: true };
    const next = JSON.parse(JSON.stringify(page.showingSection(ui, 'archived')));
    eq(next, { collapsed: { account: true, closed: true, archived: false, ungrouped: false }, filter: { active: false, statuses: [], tabs: [], pinned: false, scheduled: false },
      search: '', searchOpen: false }, 'the section opens, and the filter and the search that would hide its rows go off; the agents hidden stay hidden');
    const src = fs.readFileSync(path.join(root, 'src', 'page', 'session-list-page.js'), 'utf8');
    eq([/const ask = model\.showSection;/.test(src), /Object\.assign\(ui, showingSection\(ui, asked\.key\)\); keep\(\);/.test(src),
      /se\._p\.head\.scrollIntoView\(\{ block: 'nearest' \}\);\s*send\(\{ kind: 'sectionShown', token: asked\.token \}\);/.test(src)],
    [true, true, true], 'the page does so once for each request the model carries, scrolls to the section and says it did');
  });

  /* ── the notification and its button, in a window ── */
  await block('the notification in a window', async () => {
    const ws = tmp('ws');
    const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 100, attentionMs: 20,
      attentionWarmupMs: 0, attentionBatchMs: 10, debounceMs: 10 } });
    try {
      const { vscode, control } = b;
      vscode.window.state = { focused: true };
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
      const now = Date.now();
      const changed = new vscode.EventEmitter();
      const rows = [{ sessionId: 'idle-one', title: 'Sketch the parser', cwd: ws, activity: 'stopped', running: false, createdAt: now - 60 * DAY,
        lastActiveAt: now - 20 * DAY, lastReplyAt: now - 20 * DAY, viewedAt: now - 20 * DAY }];
      b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], listConversations: async () => [], onDidChangeConversations: changed.event,
        listSessions: async () => ({ sessions: rows.map((r) => Object.assign({}, r)), cursor: null }), onDidChangeSessions: changed.event,
        sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
        runSessionAction: async (action, ids) => ({ results: ids.map((id) => ({ sessionId: id, outcome: 'done' })) }) });
      /* The page's messages go to every listener of the webview, as VS Code's do: the list's view and the notifications of
         the operating system both listen. */
      const listeners = [];
      const hear = (m) => { for (const fn of listeners) fn(m); };
      const sent = [];
      const view = { visible: true, badge: undefined,
        webview: { options: {}, html: '', cspSource: 'vscode-resource:', asWebviewUri: (u) => `webview:${u.path}`,
          postMessage: async (m) => { sent.push(m); return true; }, onDidReceiveMessage: (fn) => { listeners.push(fn); return { dispose() {} }; } },
        onDidChangeVisibility: new fake.EventEmitter().event, onDidDispose: new fake.EventEmitter().event };
      control.state.webviews['agentTower.sessions'].resolveWebviewView(view);
      hear({ kind: 'ready' });
      control.answer('Archived “', 'Show Archived');
      const said = () => control.state.said.filter((m) => /^Archived|^Deleted/.test(String(m.message)));
      for (let t = 0; t < 8000 && !said().length; t += 20) await wait(20);
      eq(said().map((m) => [m.kind, m.message, m.buttons]),
        [['info', 'Archived “Sketch the parser”, inactive for 14 days or more. You can unarchive it in Archived sessions.', ['Show Archived']]],
        'the window with the focus tells what the list archived on its own, with Show Archived');
      const asked = () => sent.filter((m) => m.type === 'model' && m.model.showSection).map((m) => m.model.showSection);
      for (let t = 0; t < 5000 && !asked().length; t += 20) await wait(20);
      const ask = asked()[0];
      eq(ask && ask.key, 'archived', 'Show Archived asks the list\'s page to open Archived sessions');
      const archivedRows = () => ((sent.filter((m) => m.type === 'model').pop() || { model: { sections: [] } }).model.sections.find((s) => s.key === 'archived') || { rows: [] }).rows.map((r) => r.title);
      for (let t = 0; t < 5000 && !archivedRows().length; t += 20) await wait(20);
      eq(archivedRows(), ['Sketch the parser'], 'where the conversation it archived is');
      if (ask) hear({ kind: 'sectionShown', token: ask.token });
      for (let t = 0; t < 5000 && sent.filter((m) => m.type === 'model').pop().model.showSection; t += 20) await wait(20);
      eq(!!sent.filter((m) => m.type === 'model').pop().model.showSection, false, 'once the page says it did, the model no longer asks');
      /* The window notes in its file that it told the notice, in the same step as it tells it; from then on no window
         tells it again, this one included. */
      const at = need('src/attention.js');
      const fileOf = () => {
        const dir = path.join(b.home, at.ATTENTION_DIR);
        for (const n of fs.existsSync(dir) ? fs.readdirSync(dir) : []) { try { return JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch (_) { /* being written */ } }
        return null;
      };
      for (let t = 0; t < 5000 && !(fileOf() && fileOf().noticed); t += 20) await wait(20);
      const file = fileOf() || {};
      eq([(file.noticed || []).length, file.notices, said().length], [1, undefined, 1], 'and the window tells it once, noting that it did');
    } finally { b.close(); }
  });

  /* ── hidden rows, in a window ── */
  await block('hidden rows in a window', async () => {
    const ws = tmp('ws');
    const b = boot(root, tmp, { viewOptions: { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 100, attentionMs: 20,
      attentionWarmupMs: 0, attentionBatchMs: 10, debounceMs: 10 } });
    try {
      const { vscode, control } = b;
      vscode.window.state = { focused: true };
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
      const now = Date.now();
      const changed = new vscode.EventEmitter();
      const at = (id, title, kind) => ({ sessionId: id, title, kind, cwd: ws, activity: 'stopped', running: false, createdAt: now - 60 * DAY,
        lastActiveAt: now - 20 * DAY, lastReplyAt: now - 20 * DAY, viewedAt: now - 20 * DAY });
      const rows = [at('idle-one', 'Sketch the parser', 'user'), ...[1, 2, 3, 4].map((i) => at(`review-${i}`, 'Approval review', 'background'))];
      b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], listConversations: async () => [], onDidChangeConversations: changed.event,
        listSessions: async () => ({ sessions: rows.map((r) => Object.assign({}, r)), cursor: null }), onDidChangeSessions: changed.event,
        sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
        runSessionAction: async (action, ids) => ({ results: ids.map((id) => ({ sessionId: id, outcome: 'done' })) }) });
      const said = () => control.state.said.filter((m) => /^Archived|^Deleted/.test(String(m.message)));
      for (let t = 0; t < 8000 && !said().length; t += 20) await wait(20);
      eq(said().map((m) => [m.kind, m.message, m.buttons]),
        [['info', 'Archived “Sketch the parser”, inactive for 14 days or more. You can unarchive it in Archived sessions. Also archived 4 Codex background runs.', ['Show Archived']]],
        'the window names the row the list shows and counts the ones it hides');
    } finally { b.close(); }
  });

  /* ── with agentTower.notifications.enabled off ── */
  await block('with notifications off', async () => {
    const ws = tmp('ws');
    const b = boot(root, tmp, { config: { 'agentTower.notifications.enabled': false }, viewOptions: { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 100,
      attentionMs: 20, attentionWarmupMs: 0, attentionBatchMs: 10, debounceMs: 10 } });
    try {
      const { vscode, control } = b;
      vscode.window.state = { focused: true };
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(ws) }];
      const now = Date.now();
      const changed = new vscode.EventEmitter();
      b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], listConversations: async () => [], onDidChangeConversations: changed.event,
        listSessions: async () => ({ sessions: [{ sessionId: 'idle-one', title: 'Sketch the parser', cwd: ws, activity: 'stopped', running: false, createdAt: now - 60 * DAY,
          lastActiveAt: now - 20 * DAY, lastReplyAt: now - 20 * DAY, viewedAt: now - 20 * DAY }], cursor: null }), onDidChangeSessions: changed.event,
        sessionActions: { open: ['tab'], create: [], rename: false, delete: false, own: [] },
        runSessionAction: async (action, ids) => ({ results: ids.map((id) => ({ sessionId: id, outcome: 'done' })) }) });
      const at = need('src/attention.js');
      const noted = () => {
        const dir = path.join(b.home, at.ATTENTION_DIR);
        for (const n of fs.existsSync(dir) ? fs.readdirSync(dir) : []) { try { const d = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); if (d.noticed) return d; } catch (_) { /* being written */ } }
        return null;
      };
      for (let t = 0; t < 8000 && !noted(); t += 20) await wait(20);
      eq([!!noted(), control.state.said.filter((m) => /^Archived|^Deleted/.test(String(m.message))).length], [true, 0],
        'the pass is noted as told and dropped, with no notification, as the notifications of conversations are while the setting is off');
    } finally { b.close(); }
  });
};
