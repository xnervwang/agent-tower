// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's part of the session list's one-time import (importSessions in src/engines/claude/index.js,
 * earlier-lists.js): Claude Code Plus's title colours and pins, from session-colors.json and session-pins.json in its
 * global storage folder (or its earlier id's), and Claude Code's archive and the groups of the window's first folder,
 * from its global state in a profile's state database. Stand-in files in the layout VS Code gives them, a default
 * profile and another one, against Claude Code folders of the check's own with made-up ids; then through the session
 * list's import (src/session-list.js) twice, and through the Claude Code source of chat/src/host/engine-source.js.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const CREATE = 'create table if not exists ItemTable (key text unique on conflict replace, value blob)';
const PYTHON = 'import json,sqlite3,sys\n'
  + 'c=sqlite3.connect(sys.argv[1])\n'
  + `c.execute("${CREATE}")\n`
  + 'for k,v in json.loads(sys.argv[2]):\n'
  + '    c.execute("insert into ItemTable values (?,?)", (k, v))\n'
  + 'c.commit()\n';
const quote = (v) => `'${String(v).replace(/'/g, "''")}'`;

/* Writes a stand-in VS Code state database with `rows`, [[key, value text]], through python3 or the sqlite3 program;
   whether it could. */
function writeState(file, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  for (const py of process.platform === 'win32' ? ['python', 'python3'] : ['python3', 'python']) {
    try { execFileSync(py, ['-I', '-c', PYTHON, file, JSON.stringify(rows)], { stdio: 'ignore', timeout: 20000 }); return true; } catch (_) { /* another way */ }
  }
  const sql = [CREATE, ...rows.map(([k, v]) => `insert into ItemTable values (${quote(k)}, ${quote(v)})`)].join(';\n');
  try { execFileSync('sqlite3', [file], { input: `${sql};\n`, stdio: ['pipe', 'ignore', 'ignore'], timeout: 20000 }); return true; } catch (_) { return false; }
}

/* Every file under `dir` but those under `except`, with the sha256 of its bytes, and every folder. */
function snapshot(dir, except) {
  const out = {};
  const go = (d) => {
    for (const n of fs.readdirSync(d).sort()) {
      const p = path.join(d, n);
      if (p === except || p.startsWith(except + path.sep)) continue;
      const st = fs.lstatSync(p);
      if (st.isDirectory()) { out[path.relative(dir, p)] = 'dir'; go(p); } else out[path.relative(dir, p)] = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
    }
  };
  go(dir);
  return out;
}

const DAY = 24 * 3600e3;

module.exports = async ({ eq, bad, note, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const E = require(path.join(root, 'src', 'engines', 'claude', 'earlier-lists.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const ID = (n) => `${String(n).padStart(8, '0')}-5555-4555-8555-${String(n).padStart(12, '0')}`;
  const RED = ID(1), PIN = ID(2), ARC = ID(3), GRP = ID(4), SUB = ID(5), LEG = ID(6), PRO = ID(7), PLAIN = ID(8), OUT = ID(9);

  eq([...E.COLORS], [...require(path.join(root, 'src', 'session-store.js')).COLORS], 'the colours the import takes are the ones the shared session list knows');

  /* The scope of a window's groups, and its match, as each system has them, with no file system. */
  const same = (p) => p;
  eq([E.scopeOf('/w/repo/.claude/worktrees/fix-1', { platform: 'linux', realpath: same }), E.scopeOf('', { platform: 'linux', home: '/home/u', realpath: same }),
    E.scopeOf('C:\\w\\repo\\.claude\\worktrees\\fix-1', { platform: 'win32', realpath: same }), E.scopeOf('/Users/u/Cafe\u0301', { platform: 'darwin', realpath: same })],
  ['/w/repo', '/home/u', 'C:\\w\\repo', '/Users/u/Caf\u00e9'],
    'a window\'s groups are kept for its first folder, the home folder without one, a Claude Code worktree\'s for its repository, and on macOS in NFC');
  const winState = JSON.stringify({ 'sessionGroups:c:\\W\\Repo': [{ id: 'g', name: 'Win', collapsed: true, sessionIds: [ID(1)] }], 'sessionUnread:C:\\w\\REPO': [ID(2)] });
  eq([E.officialLists([winState], 'C:\\w\\repo', 'win32'), E.officialLists([winState], 'C:\\w\\repo', 'linux')].map((o) => [o.groups, o.unread]),
    [[[{ name: 'Win', sessionIds: [ID(1)], collapsed: true }], [ID(2)]], [[], []]],
    'on Windows a folder\'s groups and unread marks are found whatever the case of its path, elsewhere only as written');

  /* Claude Code's unread list as Claude Code reads it: session keys, a cloud conversation's prefixed remote:, a key
     that repeats taken once, and only the last 500. */
  const many = Array.from({ length: E.UNREAD_MAX + 3 }, (_, i) => ID(100 + i));
  eq([E.unreadIds([ID(1), `${E.REMOTE}${ID(2)}`, ID(3), ID(1), 'not-an-id', '', 7, null, `${ID(4)}x`, ID(5)]), E.unreadIds(many).length, E.unreadIds(many)[0],
    E.unreadIds([...many, ID(1)]).includes(ID(103)), E.unreadIds([...many, 'x'.repeat(201)]).includes(ID(103)), E.unreadIds({ [ID(1)]: true })],
  [[ID(1), ID(3), ID(5)], E.UNREAD_MAX, ID(103), false, true, []],
    'an unread key is a conversation\'s session id; a cloud conversation\'s key, prefixed remote:, is no conversation here; a repeated key counts once, only the last 500 are read, and a key longer than any id is not counted');

  const top = tmp('claude-earlier-lists');
  const proj = path.join(top, 'proj'), sub = path.join(proj, 'sub'), other = path.join(top, 'other');
  for (const d of [sub, other]) fs.mkdirSync(d, { recursive: true });

  /* A Claude Code folder with the transcripts: all but OUT in the project, SUB in a folder below it. */
  const config = path.join(top, 'claude-config');
  fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
  const line = (o) => JSON.stringify(o) + '\n';
  const transcript = (id, cwd, more = '') => {
    const dir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(dir, { recursive: true });
    const at = '2026-12-01T10:00:00.000Z';
    fs.writeFileSync(path.join(dir, `${id}.jsonl`), line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
      message: { role: 'user', content: `Prompt of ${id.slice(-2)}` }, uuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, timestamp: at, origin: { kind: 'human' } })
      + line({ parentUuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
        message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' }, uuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000002`, timestamp: at })
      + more);
  };
  /* A rename in Claude Code's panel, or in Claude Code Plus's list, which renames through the panel, is a custom-title
     record in the transcript. */
  transcript(RED, proj, line({ type: 'custom-title', customTitle: 'Renamed in the panel', sessionId: RED }));
  for (const id of [PIN, ARC, GRP, LEG, PRO, PLAIN]) transcript(id, proj);
  transcript(SUB, sub);
  transcript(OUT, other);

  /* VS Code's User folder: the default profile's global storage folder holds every extension's own folder and the
     default profile's state database; another profile's is under profiles/. */
  const user = path.join(top, 'User');
  const gs = path.join(user, 'globalStorage');
  const storageDir = path.join(gs, 'xnervwang.agent-tower', 'claude');
  fs.mkdirSync(storageDir, { recursive: true });
  const put = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 1) + '\n'); };
  put(path.join(gs, 'xnervwang.claude-code-plus', 'session-colors.json'), { colors: { [RED]: 'red', [ARC]: 'purple', [GRP]: 'blue', [PLAIN]: 'magenta', [OUT]: 'green', 'not-an-id': 'red' } });
  put(path.join(gs, 'xnervwang.claude-code-plus', 'session-pins.json'), { pinned: [PIN, OUT, 'not-an-id'], times: { [PIN]: { real: 1796000000000, set: 1797000000000 } } });
  /* The earlier id's files beside the present one's are what was copied over to it, and are not read. */
  put(path.join(gs, 'xnervwang.claude-code-extras', 'session-colors.json'), { colors: { [RED]: 'yellow', [PLAIN]: 'cyan' } });
  /* In another profile only the earlier id ran. */
  const p2 = path.join(user, 'profiles', '-7f3e2a1b', 'globalStorage');
  put(path.join(p2, 'xnervwang.claude-code-extras', 'session-colors.json'), { colors: { [LEG]: 'orange', [GRP]: 'pink' } });
  put(path.join(p2, 'xnervwang.claude-code-extras', 'session-pins.json'), { pinned: [PRO] });
  const scope = E.scopeOf(proj);
  /* The unread list holds session keys: PLAIN's entry is the key of a cloud conversation with the same id, OUT is a
     conversation of another folder, NONE one with no transcript; RED is unread only in another folder's list and in
     the other profile. The other profile's lists come after the default profile's. */
  const NONE = ID(30);
  const official = {
    hiddenSessionIds: [ARC, OUT],
    [`sessionGroups:${scope}`]: [{ id: 'g-1', name: '  Parser   work ', collapsed: false, sessionIds: [GRP, SUB, OUT, ARC] }, { id: 'g-2', name: 'Only elsewhere', collapsed: true, sessionIds: [OUT] },
      { id: 'g-4', name: 'Folded away', collapsed: true, sessionIds: [LEG] }, { id: 'g-5', name: 'Fold unknown', collapsed: 'yes', sessionIds: [PRO] },
      { id: 'g-7', name: 'Kept open', collapsed: true, sessionIds: [PLAIN] }],
    [`sessionGroups:${E.scopeOf(other)}`]: [{ id: 'g-3', name: 'Other project', collapsed: true, sessionIds: [OUT] }],
    [`sessionUnread:${scope}`]: [GRP, `remote:${PLAIN}`, OUT, PIN, GRP, 'not-an-id', '', SUB, NONE],
    [`sessionUnread:${E.scopeOf(other)}`]: [OUT, RED],
    thinkingLevel: 'high',
  };
  const wrote = writeState(path.join(gs, 'state.vscdb'), [
    ['anthropic.claude-code', JSON.stringify(official)],
    ['xnervwang.other-extension', JSON.stringify({ hiddenSessionIds: [PLAIN], [`sessionUnread:${scope}`]: [PLAIN] })],
    ['workbench.panel.width', '300'],
  ]) && writeState(path.join(p2, 'state.vscdb'), [
    ['anthropic.claude-code', JSON.stringify({ [`sessionUnread:${scope}`]: [RED, LEG], [`sessionGroups:${scope}`]: [{ id: 'g-6', name: 'Profile two', collapsed: true, sessionIds: [RED] }] })],
  ]);
  if (!wrote) { note('the import of Claude Code\'s archive and groups needs python3 or sqlite3 to write a state database, and neither is here'); return; }
  const before = snapshot(user, storageDir);

  const fakeDir = tmp('claude-earlier-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const start = (dir) => createEngine({ env, storageDir: dir, channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env: {} }], log: () => {} });
  const engines = [];
  const engine = start(storageDir);
  engines.push(engine);
  const want = {
    archived: [{ sessionId: ARC, at: 0 }],
    groups: [{ name: 'Parser work', sessionIds: [GRP, SUB, ARC], collapsed: false }, { name: 'Folded away', sessionIds: [LEG], collapsed: true },
      { name: 'Fold unknown', sessionIds: [PRO], collapsed: false }, { name: 'Kept open', sessionIds: [PLAIN], collapsed: true }],
    pinned: [PIN, PRO],
    colors: { [RED]: 'red', [ARC]: 'purple', [GRP]: 'blue', [LEG]: 'orange' },
    unread: [GRP, PIN, SUB],
  };
  try {
    eq(engine.remoteCalls.includes('importSessions'), true, 'the import is one of the engine\'s remote calls, so that a window reaches it in the conversation host');
    const got = await engine.importSessions({ folders: [proj] });
    eq(got && got.colors, want.colors,
      'the title colours of Claude Code Plus\'s list come over for the project\'s conversations: the default profile\'s winning, the earlier id\'s only where the present one has no file, not a name that is no title colour, nor a conversation of another folder');
    eq(got && got.pinned, want.pinned, 'its pins come over, the other profile\'s too, but not a conversation of another folder');
    eq(got && got.archived, want.archived, 'Claude Code\'s archive comes over for the project\'s conversations, not another extension\'s list');
    eq(got && got.groups, want.groups,
      'the groups Claude Code keeps for the window\'s first folder come over with their members in the project and in folders below it, each with whether it is folded (a fold that is not true is read as open); not a group left with no members, nor another folder\'s groups, nor the other profile\'s');
    eq(got && got.unread, want.unread,
      'Claude Code\'s unread marks for the window\'s first folder come over for the project\'s conversations, once each: not a cloud conversation\'s key, nor another folder\'s list, nor the other profile\'s, nor another extension\'s');
    eq(snapshot(user, storageDir), before, 'the import changes not one byte of Claude Code Plus\'s files or the state databases, and adds no file beside them');
    const everywhere = await engine.importSessions({ folders: [] });
    eq(everywhere && [everywhere.colors[OUT], everywhere.pinned.includes(OUT), everywhere.archived.some((a) => a.sessionId === OUT), everywhere.groups, everywhere.unread],
      ['green', true, true, [], []],
      'without folders, every conversation\'s colour, pin and archive mark comes over, and the groups and unread marks of the home folder, which Claude Code keeps for a window without one: none here');
    const rows = await engine.listSessions({ folders: [proj] });
    eq((rows.find((r) => r.id === RED) || {}).title, 'Renamed in the panel', 'a title given in the panel needs no import: the list reads it from the transcript');
  } catch (e) { bad(`the Claude Code import: ${(e && e.stack) || e}`); }

  /* Through the session list's own import, twice: the second list of the same project imports nothing again. */
  try {
    const fakeVscode = require(path.join(root, 'test', 'fake-vscode.js'));
    const L = require(path.join(root, 'src', 'session-list.js'));
    let shared = tmp('claude-earlier-shared');
    let calls = 0;
    const listOnce = async () => {
      const { vscode, control } = fakeVscode.create({ trusted: true });
      vscode.workspace.workspaceFolders = [{ uri: vscode.Uri.file(proj) }];
      const ev = new fakeVscode.EventEmitter();
      const src = {
        protocol: 1, id: 'claude-code', label: 'Claude Code', features: ['sessions', 'sessionImport'], planDir: () => '',
        listSessions: async () => ({ sessions: (await engine.listSessions({ folders: [proj] })).map((r) => ({ sessionId: r.id, title: r.title, cwd: r.cwd,
          running: false, activity: 'stopped', createdAt: 0, lastActiveAt: Date.now() - DAY, lastReplyAt: Date.now() - DAY })), cursor: null }),
        onDidChangeSessions: ev.event,
        sessionActions: { open: ['tab'], create: ['tab'], rename: true, delete: true, own: [] },
        runSessionAction: async (action, ids) => ({ results: ids.map((x) => ({ sessionId: x, outcome: 'done' })) }),
        importSessions: async (args) => { calls++; return engine.importSessions(args); },
      };
      const entries = [{ id: 'claude-code', source: src }];
      const registry = { entries, get: (id) => (entries.find((e) => e.id === id) || {}).source || null, entry: (id) => entries.find((e) => e.id === id) || null };
      const host = { vscode, registry, trusted: () => control.state.trusted, memento: fakeVscode.memento(), globalMemento: fakeVscode.memento(),
        shared: (name) => path.join(shared, name), asksOf: () => false, open: async () => 'sent', settings: () => ({}) };
      const list = L.createSessionList(host, {});
      await list.refresh();
      const st = list.store();
      st.flush();
      return { list, st };
    };
    const first = await listOnce();
    const st = first.st;
    const g = st.groups();
    const r = (id) => st.record('claude-code', id);
    eq([g.map((x) => x.name), r(GRP).group === (g[0] || {}).id, r(SUB).group === (g[0] || {}).id, r(ARC).archived, r(ARC).group, r(PIN).pinned, r(PRO).pinned,
      r(RED).color, r(ARC).color, r(GRP).color, r(LEG).color, r(PLAIN).color],
    [['Parser work', 'Folded away', 'Fold unknown', 'Kept open'], true, true, true, null, true, true, 'red', 'purple', 'blue', 'orange', null],
      'through the session list, the project\'s record has the groups with their members, the archived conversation out of its group, the pins and the title colours');
    const sec = (n) => first.list.model().sections.find((x) => x.label === n) || {};
    eq([g.map((x) => [x.name, x.folded]), sec('Folded away').folded, sec('Parser work').folded,
      [GRP, PIN, SUB, PLAIN, RED, LEG, OUT].map((id) => r(id).unreadMark)],
    [[['Parser work', false], ['Folded away', true], ['Fold unknown', false], ['Kept open', true]], true, false, [true, true, true, false, false, false, false]],
      'and the groups Claude Code showed folded start folded, the others open; the conversations it showed unread are marked unread, no other');
    eq([st.imported(L.importMark('claude-code')) > 0, st.imported(L.viewMark('claude-code')) > 0], [true, true], 'one import sets both of the list\'s import marks');
    first.list.dispose();
    const second = await listOnce();
    eq([calls, second.st.groups().length, second.st.record('claude-code', PIN).pinned], [1, 4, true], 'a second list of the project does not import again, and no group is doubled');
    second.list.dispose();

    /* A project imported before the session list read unread marks and folds. Its record has the lists' import mark;
       a group with the name of one Claude Code shows folded, its fold never set; a group whose fold was set open here;
       and a conversation seen here and one marked read here. */
    shared = tmp('claude-earlier-shared-old');
    const { createStore, projectOf } = require(path.join(root, 'src', 'session-store.js'));
    const old = createStore({ dir: path.join(shared, 'session-list'), key: projectOf([proj], null).key });
    old.markImported(L.importMark('claude-code'));
    const away = old.newGroup('folded AWAY');
    old.setGroup([['claude-code', LEG]], away);
    const open = old.newGroup('Kept open');
    old.foldGroup(open, false);
    old.seen('claude-code', SUB, Date.now() - 2 * DAY);
    old.markUnread([['claude-code', PIN]], false);
    old.flush();
    old.dispose();
    calls = 0;
    const third = await listOnce();
    const r3 = (id) => third.st.record('claude-code', id);
    eq([calls, [GRP, PIN, SUB].map((id) => r3(id).unreadMark), third.st.groups().map((x) => [x.id === away || x.id === open, x.name, x.folded, x.foldSet]),
      r3(GRP).group, r3(RED).color, third.st.imported(L.viewMark('claude-code')) > 0],
    [1, [true, false, false], [[true, 'folded AWAY', true, true], [true, 'Kept open', false, true]], null, null, true],
      'a project imported before gets the unread marks and folds once: a group with the same name takes the fold if its own fold was never set, but no fold replaces one set here and no unread mark goes on a conversation seen or marked read here; the lists are not imported again');
    third.list.dispose();
  } catch (e) { bad(`the import through the session list: ${(e && e.stack) || e}`); }

  /* A state database that does not answer: null, so that the session list asks again, the first three times in a run;
     then the colours and pins without it. Its bytes are left as they are. */
  try {
    const user3 = path.join(top, 'User3');
    const gs3 = path.join(user3, 'globalStorage');
    const dir3 = path.join(gs3, 'xnervwang.agent-tower', 'claude');
    fs.mkdirSync(dir3, { recursive: true });
    fs.writeFileSync(path.join(gs3, 'state.vscdb'), Buffer.from('this is not a database, only bytes that look like none\n'.repeat(20)));
    put(path.join(gs3, 'xnervwang.claude-code-plus', 'session-colors.json'), { colors: { [RED]: 'cyan' } });
    const before3 = snapshot(user3, dir3);
    const broken = start(dir3);
    engines.push(broken);
    const answers = [];
    for (let i = 0; i < 4; i++) answers.push(await broken.importSessions({ folders: [proj] }));
    eq(answers.map((a) => (a ? a.colors : null)), [null, null, null, { [RED]: 'cyan' }],
      'while a state database cannot be read the import answers null, three times in a run, and then gives what it could read');
    eq(snapshot(user3, dir3), before3, 'reading a state database that is none changes nothing beside it');
    /* An engine storage folder not in a global storage folder, as the conversation host's own data folder. */
    const loose = start(path.join(top, 'host-data', 'claude'));
    engines.push(loose);
    eq(await loose.importSessions({ folders: [proj] }), { archived: [], groups: [], pinned: [], colors: {}, unread: [] },
      'without a VS Code global storage folder above the engine\'s storage folder, the import has nothing, and says so rather than null');
  } catch (e) { bad(`the import with a state database it cannot read: ${(e && e.stack) || e}`); }

  /* The Claude Code source of the chat pages: 'sessionImport', its engine's answer, and null without one. */
  try {
    const { registerAll } = require(path.join(root, 'chat', 'src', 'host', 'engine-source.js'));
    const { createBackend } = require(path.join(root, 'chat', 'src', 'host', 'backend.js'));
    const register = (claude) => {
      const registered = [];
      const backend = createBackend({ load: () => ({ create: () => ({
        listSessions: async () => [], onDidChangeSessions: () => ({ dispose() {} }), engineOf: () => 'claude', engine: (id) => (id === 'claude' ? claude : null),
        renameSession: async () => {}, deleteSession: async () => {}, dispose: async () => {},
      }) }) });
      const vscode = { Uri: { file: (fsPath) => ({ fsPath }) }, extensions: { getExtension: () => undefined }, workspace: { isTrusted: true },
        window: { tabGroups: { activeTabGroup: { activeTab: null }, onDidChangeTabs: () => ({ dispose() {} }) } } };
      const manager = { has: () => false, snapshot: () => null, get: () => null, list: () => [], panelOf: () => null, send: () => {}, onDidChange: () => ({ dispose() {} }) };
      registerAll({ vscode, core: { registerSource: (s) => { registered.push(s); return { accepted: true, registration: { dispose() {} } }; } }, backend, manager,
        open: async () => true, create: async () => '', isChatTab: () => false, sessionOfUri: () => '', folders: () => [proj], log: () => {}, env: {}, home: tmp('claude-earlier-home') });
      return { src: registered.find((s) => s.id === 'claude-code'), backend };
    };
    const asked = [];
    const withIt = register({ importSessions: async (a) => { asked.push(a); return want; } });
    await withIt.backend.listSessions({ folders: [proj] }).catch(() => []);
    eq([withIt.src.features.includes('sessionImport'), await withIt.src.importSessions({ folders: [proj] }), asked], [true, want, [{ folders: [proj] }]],
      'the Claude Code source offers the import and answers with its engine\'s, for the folders it is asked about');
    const without = register({});
    await without.backend.listSessions({ folders: [proj] }).catch(() => []);
    eq(await without.src.importSessions({ folders: [proj] }), null, 'with an engine that has no import, as a conversation host of an earlier build, the source answers null, so that the import waits');
  } catch (e) { bad(`the Claude Code source's import: ${(e && e.stack) || e}`); }

  for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
};
