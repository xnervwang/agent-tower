// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * sessionHistory, how the history list of Agent Tower's own chat pages reads this window's session list: its rows as
 * one list, most recently active first, leaving out the rows the list hides and keeping the archived ones separate,
 * with what each waiting one waits for. It also covers opening, archiving and unarchiving a row, as the row menu does.
 */
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const now = Date.now();
  const sessions = [
    { sessionId: 'old', title: 'Old idea', prompt: 'Sketch the import of bank statements', activity: 'stopped', lastActiveAt: now - 3 * 3600e3, createdAt: now - 5 * 3600e3 },
    { sessionId: 'run', title: 'Runs tests', prompt: 'Runs tests', activity: 'working', running: true, lastActiveAt: now - 120e3 },
    { sessionId: 'ask', title: 'Wants a command', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash' }, lastActiveAt: now - 30e3 },
    { sessionId: 'qst', title: 'Has a question', activity: 'waiting', waitingFor: { kind: 'question' }, lastActiveAt: now - 3600e3 },
    { sessionId: 'bg', title: 'Background helper', kind: 'background', parentId: 'run', activity: 'working', running: true, lastActiveAt: now - 10e3 },
  ].map((s) => Object.assign({ cwd: '/w', running: false, lastReplyAt: s.lastActiveAt }, s));
  const source = (vscode, opened) => {
    const ev = new vscode.EventEmitter();
    return { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'], onDidChangeSessions: ev.event,
      listConversations: async () => [], onDidChangeConversations: ev.event,
      listSessions: async () => ({ sessions, cursor: null }),
      sessionActions: { open: ['tab', 'sidebar'], create: [], rename: false, delete: false, own: [] },
      runSessionAction: async (a, ids, args) => { opened.push([a, ids.slice(), args && args.where]); return { results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }; } };
  };

  {
    const b = boot(root, tmp, {});
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-history')) }];
    const opened = [];
    b.api.registerSource(source(b.vscode, opened));
    let fired = 0;
    const sub = b.api.sessionHistory.onDidChange(() => { fired++; });
    await wait(700);
    const h = b.api.sessionHistory.snapshot();
    eq(h.rows.map((r) => r.id), ['ask', 'run', 'qst', 'old'],
      'the history lists the conversations of the session list, most recently active first, without the background one the list hides');
    eq([h.total, h.running, h.waiting, h.restricted, h.sources], [4, 1, 2, false, [{ id: 'codex', label: 'Codex' }]],
      'it counts the conversations it holds, those running and those waiting for the user');
    eq([h.archived, h.archivedTotal], [[], 0], 'none archived yet');
    const by = Object.fromEntries(h.rows.map((r) => [r.id, r]));
    eq([by.ask.wait, by.qst.wait, by.run.wait, by.old.wait, by.ask.dot, by.run.dot, by.run.runs, by.ask.needs],
      ['Needs approval', 'Needs input', '', '', 'red', 'green', true, true],
      'a row waiting for an approval or an answer says so, in the words of Codex\'s list; the dots are the list\'s');
    eq([by.old.time, by.qst.time, by.ask.time, by.ask.s, by.ask.chatOpen, by.ask.depth, 'ctx' in by.ask, typeof by.ask.key],
      ['3h', '1h', 'now', 'codex', true, 0, false, 'string'],
      'a row has the list\'s relative time, its source, whether the chat pages open it, and only what the history draws');
    eq([by.old.createdAt, by.run.createdAt], [now - 5 * 3600e3, 0], 'a row says when its conversation was started, 0 when its agent does not');
    eq([by.old.prompt, 'prompt' in by.run, 'prompt' in by.ask], ['Sketch the import of bank statements', false, false],
      'a row whose title is not its first message carries that message too, for the search');
    eq(Object.keys(h.logos), ['codex'], 'each source has its logo, or null');
    eq(fired > 0, true, 'the history follows the list\'s changes');

    opened.length = 0;
    eq([await b.api.sessionHistory.open(by.old.key, 'sidebar'), await b.api.sessionHistory.open(by.qst.key, 'tab')], ['done', 'done'],
      'open() opens a row as the row menu does');
    eq(opened, [['open', ['old'], 'sidebar'], ['open', ['qst'], 'tab']], 'in the sidebar or in a tab, as asked');
    eq([await b.api.sessionHistory.open('', 'tab'), await b.api.sessionHistory.open(null), opened.length], ['gone', 'gone', 2], 'and nothing without a row');

    await b.api.sessionHistory.archive(by.old.key);
    await wait(400);
    const after = b.api.sessionHistory.snapshot();
    eq([after.rows.map((r) => r.id), after.total], [['ask', 'run', 'qst'], 3], 'an archived conversation leaves the rows');
    const gone = after.archived[0] || {};
    eq([after.archived.map((r) => r.id), after.archivedTotal, gone.archived, gone.key, gone.title, gone.prompt, gone.s, gone.chatOpen, gone.depth],
      [['old'], 1, true, by.old.key, 'Old idea', 'Sketch the import of bank statements', 'codex', true, 0], 'and is listed with the archived ones, with the same fields as any other row');
    eq([await b.api.sessionHistory.unarchive(by.old.key), await b.api.sessionHistory.unarchive('')], ['done', 'gone'], 'unarchive() works like the row menu\'s Unarchive');
    await wait(400);
    const back = b.api.sessionHistory.snapshot();
    eq([back.rows.map((r) => r.id), back.archived.length], [['ask', 'run', 'qst', 'old'], 0], 'unarchived, it is among the others again');
    sub.dispose();
    b.close();
  }
  {
    const b = boot(root, tmp, { trusted: false });
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-history-ro')) }];
    b.api.registerSource(source(b.vscode, []));
    await wait(700);
    const h = b.api.sessionHistory.snapshot();
    const row = h && h.rows.find((r) => r.id === 'old');
    if (row) await b.api.sessionHistory.archive(row.key);
    await wait(300);
    const after = b.api.sessionHistory.snapshot();
    eq([!!h && h.restricted, !!(after && after.rows.some((r) => r.id === 'old'))], [true, true],
      'in Restricted Mode the history says so, and archiving does nothing');
    b.close();
  }
  {
    /* Antigravity's conversations open in the chat pages alone, as Claude Code's and Codex's open there. */
    const b = boot(root, tmp, {});
    b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(tmp('ws-history-agy')) }];
    const s = source(b.vscode, []);
    b.api.registerSource({ ...s, id: 'antigravity', label: 'Antigravity' });
    await wait(700);
    const h = b.api.sessionHistory.snapshot();
    const row = h && h.rows.find((r) => r.id === 'ask');
    eq(row && [row.s, row.chatOpen], ['antigravity', true], "an Antigravity row is one the chat pages open");
    b.close();
  }
  {
    const b = boot(root, tmp, { views: false });
    eq([b.api.sessionHistory.snapshot(), await b.api.sessionHistory.open('["codex","old"]', 'tab'), await b.api.sessionHistory.archive('["codex","old"]'),
      await b.api.sessionHistory.unarchive('["codex","old"]')], [null, 'gone', 'gone', 'gone'], 'without the views there is no history');
    eq([Object.isFrozen(b.api.sessionHistory), b.api.features.includes('sessionHistory')], [true, false],
      'it is for the chat pages, not a feature of the protocol');
    b.close();
  }
  {
    /* A supervisor's icon for each source that gives one, which the history draws after a supervisor's title where its
       rows draw the logo (chat/media/history-list.js stewardMark). */
    const fs = require('fs');
    const path = require('path');
    const { historyOf } = require(path.join(root, 'src', 'session-history.js'));
    const dir = tmp('history-stewards');
    const file = (name) => { const f = path.join(dir, `${name}.svg`); fs.writeFileSync(f, `<svg xmlns="http://www.w3.org/2000/svg"><title>${name}</title></svg>`); return f; };
    const pair = (name) => ({ light: file(`${name}-l`), dark: file(`${name}-d`) });
    const uriOf = (name) => `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><title>${name}</title></svg>`).toString('base64')}`;
    const list = { rows: () => [], model: () => ({ sections: [], restricted: false, sources: [
      { id: 'codex', label: 'Codex', logo: pair('codex'), rowIcons: { stopped: pair('stopped'), stewardStopped: pair('steward') } },
      { id: 'plain', label: 'Plain', logo: pair('plain'), rowIcons: { stopped: pair('stopped2') } },
      { id: 'bare', label: 'Bare', logo: null, rowIcons: null }] }) };
    const h = historyOf(list);
    eq(h.stewards, { codex: { light: uriOf('steward-l'), dark: uriOf('steward-d') }, plain: null, bare: null },
      "each source's supervisor icon, started with no dot, as data: URIs, or null for a source that has none");
  }
};
