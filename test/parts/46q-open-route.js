// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation of another project, opened from a window that does not show it (src/views.js openAnywhere, homeOf):
 * where another window's session list has it, that window is asked to open it, the one whose folders hold the
 * conversation's folder most closely, and the status bar here says where it opened; where none has it, a notification
 * names its project and offers Open Here and Open Its Folder in a New Window, which leaves a request for the new window;
 * nothing opens here unasked. The session list's Open on a row of another worktree goes to that worktree's window the
 * same way (src/session-list.js opening).
 */
const fs = require('fs');
const path = require('path');
const { boot } = require('../boot');

module.exports = async ({ eq, tmp, root, wait }) => {
  const text = require(path.join(root, 'src', 'open-route-text.js'));
  const viewOptions = { listWaitMs: 40, slowMs: 300, refreshMs: 1e9, openWaitMs: 300, attentionMs: 20, showWaitMs: 800 };
  const S = '01a10000-0000-7000-8000-00000000a001';
  const until = async (fn) => { for (let i = 0; i < 150 && !fn(); i++) await wait(20); return fn(); };

  /* A window whose folder is `here`, with a Codex source that lists nothing and keeps its window entries in `plan`. */
  const start = (here, more = {}) => {
    const b = boot(root, tmp, { viewOptions });
    if (here) b.vscode.workspace.workspaceFolders = [{ uri: b.vscode.Uri.file(here), name: path.basename(here), index: 0 }];
    const plan = tmp('route-plan');
    const opened = [];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['openHere'], planDir: () => plan, listConversations: async () => [],
      reveal: async () => false, openHere: async (id, row, how) => { opened.push([id, row.title, !!how && how.asked === true]); return more.opens !== false; } });
    const requests = () => { try { return fs.readdirSync(path.join(b.home, 'open')).filter((n) => n.endsWith('.json')).map((n) => JSON.parse(fs.readFileSync(path.join(b.home, 'open', n), 'utf8'))); } catch (_) { return []; } };
    /* Another window, process `pid`, whose session list (project `label`) has the conversation and whose folders are
       `folders`. */
    const listing = (pid, label, folders) => {
      const d = path.join(b.home, 'session-list', 'windows');
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, `${pid}.json`), JSON.stringify({ format: 1, at: Date.now(), project: `key-${label}`, label, keys: [['codex', S]] }));
      fs.mkdirSync(path.join(plan, 'windows'), { recursive: true });
      fs.writeFileSync(path.join(plan, 'windows', `${pid}.json`), JSON.stringify({ pid, at: Date.now(), name: label, folders, sessions: [] }));
    };
    /* Takes the show request as the window of process `pid` would, answering `shown`. */
    const answer = async (pid, shown) => {
      const dir = path.join(b.home, 'open');
      const name = await until(() => { try { return fs.readdirSync(dir).find((n) => n.endsWith('.json') && JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')).to === pid); } catch (_) { return undefined; } });
      if (!name) return false;
      const id = name.slice(0, -5);
      fs.renameSync(path.join(dir, name), path.join(dir, id + '.taken'));
      fs.writeFileSync(path.join(dir, id + '.done'), JSON.stringify({ format: 2, at: Date.now(), by: 'other-00000000', shown }));
      return true;
    };
    const notices = () => b.control.state.said.map((m) => [m.message, m.buttons]);
    const open = (over = {}) => b.control.state.handlers['agentTower.openConversation'](Object.assign({ sourceId: 'codex', sessionId: S, title: 'Galaxy' }, over));
    return { b, plan, opened, requests, listing, answer, notices, open };
  };

  /* ── No window of its project is open ── */
  {
    const mine = tmp('this-project'), other = tmp('other-project');
    const w = start(mine);
    await wait(60);
    await w.open({ cwd: other });
    await until(() => w.notices().length);
    eq([w.notices(), w.opened, w.requests()], [[[text.noWindow('Galaxy', path.basename(other)), [text.OPEN_HERE, text.OPEN_NEW]]], [], []],
      'a conversation of a project with no window open is not opened here: a notification names its project and offers the two buttons');
    w.b.control.answer(text.noWindow('Galaxy', path.basename(other)), text.OPEN_HERE);
    await w.open({ cwd: other });
    await until(() => w.opened.length);
    eq(w.opened, [[S, 'Galaxy', true]], 'Open Here opens it in this window, its source told the user asked for it here');
    w.b.control.state.answers.length = 0;
    w.b.control.answer(text.noWindow('Galaxy', path.basename(other)), text.OPEN_NEW);
    await w.open({ cwd: other });
    const folderOpened = () => w.b.control.state.commands.filter((c) => c[0] === 'vscode.openFolder');
    await until(() => folderOpened().length);
    const left = w.requests().filter((r) => r.kind === 'show');
    eq([folderOpened().map((c) => [c[1].fsPath, c[2]]), left.map((r) => [r.sessionId, r.cwd, r.until - r.at >= 60000]), w.opened.length],
      [[[other, { forceNewWindow: true }]], [[S, other, true]], 1],
      'Open Its Folder in a New Window opens the folder in a new window and leaves a show request it can take for minutes');
    w.b.close();
  }
  {
    const w = start(tmp('this-project'));
    await wait(60);
    await w.open({ cwd: '' });
    await until(() => w.notices().length);
    await w.open({ cwd: path.join(tmp('gone-parent'), 'gone') });
    await until(() => w.notices().length > 1);
    eq([w.notices(), w.opened], [[[text.noProject('Galaxy'), [text.OPEN_HERE]], [text.noWindow('Galaxy', 'gone'), [text.OPEN_HERE]]], []],
      'one whose folder is not known gets only Open Here, and so does one whose folder is gone');
    await w.open({ cwd: path.join(tmp('lead-parent'), 'lead'), onlyOpen: true });
    await until(() => w.notices().length > 2);
    eq([w.notices()[2][0], w.opened], [text.noWindow('Galaxy', 'lead'), []], "a supervisor's badge for one of a project with no window gets the same notification");
    w.b.close();
  }

  /* ── A link gives the session id alone: the source's rowOf() tells its title and folder ── */
  {
    const b = boot(root, tmp, { viewOptions });
    const other = tmp('linked-project');
    b.api.registerSource({ protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['openHere'], listConversations: async () => [],
      reveal: async () => false, openHere: async () => true, rowOf: (id) => (id === S ? { title: 'Parser fix', cwd: other } : null) });
    await wait(60);
    await b.control.state.handlers['agentTower.openConversation']({ sourceId: 'claude-code', sessionId: S });
    await until(() => b.control.state.said.length);
    eq(b.control.state.said.map((m) => [m.message, m.buttons]), [[text.noWindow('Parser fix', path.basename(other)), [text.OPEN_HERE, text.OPEN_NEW]]],
      "a link that gives only the session id gets the conversation's title and project from its source's rowOf()");
    b.close();
  }

  /* ── Restricted Mode: no session list writes what it lists, so the source opens it here when it can, as before ── */
  {
    const b = boot(root, tmp, { viewOptions, trusted: false });
    const opened = [];
    b.api.registerSource({ protocol: 1, id: 'codex', label: 'Codex', features: ['openHere'], listConversations: async () => [],
      reveal: async () => false, openHere: async (id) => { opened.push(id); return true; } });
    await wait(60);
    await b.control.state.handlers['agentTower.openConversation']({ sourceId: 'codex', sessionId: S, title: 'Galaxy', cwd: tmp('other-project') });
    await until(() => opened.length);
    eq([opened, b.control.state.said.map((m) => m.message)], [[S], []], 'in Restricted Mode a conversation of another project opens here through its source, with no notification');
    b.close();
  }

  /* ── Another window's session list has it ── */
  {
    const mine = tmp('this-project'), other = tmp('other-project');
    const w = start(mine);
    await wait(60);
    w.listing(process.ppid, 'Other project', [other]);
    const asked = w.open({ cwd: other });
    eq(await w.answer(process.ppid, true), true, 'the window whose session list has it is asked to show it, by its process id');
    await asked;
    eq([w.b.control.state.statusMessages, w.notices(), w.opened], [[[text.openedIn('Other project'), text.STATUS_MS]], [], []],
      'once that window shows it, the status bar here says where it opened, with no notification and nothing opened here');
    const again = w.open({ cwd: '' });
    eq(await w.answer(process.ppid, true), true, 'a link that gives no folder goes there too, the only window whose list has it');
    await again;
    w.b.close();
  }
  {
    const mine = tmp('this-project'), other = tmp('other-project');
    const w = start(mine);
    await wait(60);
    w.listing(process.ppid, 'Other project', [other]);
    await w.open({ cwd: other });
    await until(() => w.notices().length);
    eq([w.notices(), w.opened, w.b.control.state.statusMessages], [[[text.notTaken('Galaxy', 'Other project'), [text.OPEN_HERE]]], [], []],
      'when that window does not take it, a notification says so and offers Open Here; nothing opens here');
    w.b.close();
  }
  {
    /* Two windows list it, one of its repository's main folder and one of the worktree it is in. */
    const repo = tmp('repo'), tree = path.join(repo, '.claude', 'worktrees', 'fix');
    fs.mkdirSync(tree, { recursive: true });
    const w = start(tmp('this-project'));
    await wait(60);
    w.listing(process.ppid, 'repo', [repo]);
    w.listing(1, 'fix', [tree]);
    const asked = w.open({ cwd: tree });
    eq(await w.answer(1, true), true, 'of the windows whose list has it, the one whose folder holds its folder most closely is asked');
    await asked;
    eq(w.b.control.state.statusMessages.map((m) => m[0]), [text.openedIn('fix')], 'and the status bar names that window\'s project');
    w.b.close();
  }
  {
    /* This window's folder holds it as closely as the other window's: it opens here. */
    const both = tmp('same-project');
    const w = start(both);
    await wait(60);
    w.listing(process.ppid, 'same', [both]);
    await w.open({ cwd: both });
    await until(() => w.opened.length);
    eq([w.opened, w.requests(), w.notices()], [[[S, 'Galaxy', false]], [], []], "one of this window's own folder opens here, though another window's list has it too");
    w.b.close();
  }

  /* ── Its agent goes on in the conversation host with no window showing it ── */
  {
    const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
    const base = tmp('route-host');
    const was = process.env.AGENT_TOWER_HOST_HOME;
    process.env.AGENT_TOWER_HOST_HOME = base;
    const other = tmp('other-project');
    const d = path.join(dirs(base).instances, 'live');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'state.json'), JSON.stringify({ format: 1, instanceId: 'live', pid: process.pid, version: '0', protocol: 1, startedAt: 100, at: 100,
      conversations: { [`codex:${S}`]: { engine: 'codex', id: S, state: 'working', title: 'Galaxy', cwd: other, attached: 0, lastActiveAt: 5 } } }));
    try {
      const w = start(tmp('this-project'));
      await wait(60);
      await w.open({ cwd: other });
      await until(() => w.notices().length);
      eq([w.opened, w.notices().map((n) => n[0])], [[], [text.noWindow('Galaxy', path.basename(other))]],
        'one the host holds that belongs to a project with no window open is not opened here at once: the notification is shown');
      w.listing(process.ppid, 'Other project', [other]);
      const asked = w.open({ cwd: other });
      eq(await w.answer(process.ppid, true), true, 'with that project\'s window open, that window is asked to show it');
      await asked;
      eq([w.opened, w.b.control.state.statusMessages.map((m) => m[0])], [[], [text.openedIn('Other project')]], 'and nothing opens here');
      w.b.close();
    } finally { if (was === undefined) delete process.env.AGENT_TOWER_HOST_HOME; else process.env.AGENT_TOWER_HOST_HOME = was; }
  }

  /* ── The session list's Open on a row of another worktree ── */
  {
    const L = require(path.join(root, 'src', 'session-list.js'));
    const fake = require(path.join(root, 'test', 'fake-vscode.js'));
    const { vscode } = fake.create({ trusted: true });
    vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file('/w') }];
    const ran = [], sent = [];
    let goes = true;
    const source = { protocol: 1, id: 'codex', label: 'Codex', features: ['sessions'],
      listSessions: async () => ({ sessions: [{ sessionId: S, title: 'Tree', cwd: '/w-tree', running: false, activity: 'stopped', lastActiveAt: Date.now() - 60000 }], cursor: null }),
      onDidChangeSessions: () => ({ dispose() {} }), sessionActions: { open: ['tab'], create: ['tab'] },
      runSessionAction: async () => { ran.push('open'); return { results: [{ sessionId: S, outcome: 'done' }] }; } };
    const entries = [{ id: 'codex', source }];
    const registry = { entries, get: (id) => (id === 'codex' ? source : null), entry: (id) => entries.find((e) => e.id === id) || null };
    const list = L.createSessionList({ vscode, registry, trusted: () => true, memento: fake.memento(), globalMemento: fake.memento(),
      shared: (n) => path.join(tmp('route-list-shared'), n), asksOf: () => false, open: async () => 'sent', settings: () => ({}),
      sendHome: async (t) => { sent.push([t.sessionId, t.cwd]); return goes; } });
    await list.refresh();
    const key = JSON.stringify(['codex', S]);
    const first = await list.open(key);
    goes = false;
    const second = await list.open(key);
    const quiet = await list.openFor('codex', S);
    eq([first, second, quiet.outcome, sent, ran], ['sent', 'done', 'done', [[S, '/w-tree'], [S, '/w-tree']], ['open', 'open']],
      "a row's Open goes to the window it belongs in when that window takes it, opens here when it does not, and opening for another window's request does not ask");
    list.dispose();
  }
};
