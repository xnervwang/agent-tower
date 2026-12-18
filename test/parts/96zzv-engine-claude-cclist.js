// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude Code engine gives the session list (src/engines/claude/index.js listSessions, sessions.js), as the
 * other agents give it: where Claude Code's panel of another window has a conversation open, the times of a transcript
 * whose last record is longer than its tail, the folders a list reads and the other working trees of their repository,
 * the parent of a `claude --bg` session, the conversations Agent Tower made, and all the conversations of a large
 * folder. It runs on made-up transcripts and session records, with made-up ids, in Claude Code folders that belong to
 * the check.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, wait, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-7777-4777-8777-${String(n).padStart(12, '0')}`;
  const line = (o) => JSON.stringify(o) + '\n';
  const at = (m) => `2026-12-06T10:${String(m).padStart(2, '0')}:00.000Z`;
  const iso = (ms) => (ms ? new Date(ms).toISOString() : 0);
  /* Records as Claude Code 2.1.346 writes them; `head` is what the first record carries (entry point, session kind). */
  const user = (id, uuid, content, when, cwd, head = {}) => line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content }, uuid, timestamp: when, origin: { kind: 'human' }, ...head });
  const reply = (id, uuid, parent, text, when, cwd, head = {}) => line({ parentUuid: parent, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli',
    type: 'assistant', message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text }], stop_reason: 'end_turn' }, uuid, timestamp: when, ...head });
  /* A conversation of two records started in `cwd`, in its Claude Code project folder under `config`. */
  const conversation = (config, cwd, id, when, head = {}, text = 'Hello') => {
    const dir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${id}.jsonl`);
    fs.writeFileSync(file, user(id, `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, text, when, cwd, head)
      + reply(id, `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000002`, `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, 'Done.', when, cwd, head));
    const d = new Date(Date.parse(when));
    fs.utimesSync(file, d, d);
    return file;
  };
  /* An engine on its own Claude Code folder; its channel never starts the program. */
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const engines = [];
  const setup = (name, more = {}) => {
    const config = tmp(`cclist-config-${name}`);
    fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
    const work = fs.realpathSync(tmp(`cclist-work-${name}`));
    const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const storageDir = more.storageDir || tmp(`cclist-storage-${name}`);
    const engine = createEngine({ env, storageDir, channels: () => [{ name: 'Fake', program: process.execPath, args: ['-e', ''], env: {} }], log: () => {}, ...more });
    engines.push(engine);
    return { config, work, env, engine, storageDir };
  };

  /* ---------- Claude Code's panel of another window ---------- */
  {
    const home = path.join(path.sep, 'h');
    const folder = path.join(path.sep, 'srv', 'p');
    const panel = { pid: 7202, kind: 'interactive', entrypoint: 'claude-vscode', cwd: folder };
    const parents = { 7101: 7000, 7000: 500, 7202: 7200, 7200: 600 };
    const descends = (pid, pids) => { for (let p = pid, i = 0; p > 1 && i < 9; p = parents[p] || 0, i++) if (pids.includes(p)) return true; return false; };
    eq(S.placeOf(panel, { home, hostPids: [500], descends }),
      { kind: 'vscode', label: `another VS Code window in ${folder}`, detail: ['pid 7202'], running: false, pid: 7202, official: 'claude' },
      'a conversation open in another window\'s Claude Code panel is shown as open in that VS Code window, named by its folder and with the panel\'s pid, as for Codex\'s panel');
    const deep = path.join(path.sep, 'srv', 'a'.repeat(80));
    eq(S.placeOf({ ...panel, cwd: deep }, { home, hostPids: [500], descends }),
      { kind: 'vscode', label: 'another VS Code window', detail: ['pid 7202', `in ${deep}`], running: false, pid: 7202, official: 'claude' },
      'a folder too long for the label is named in the hover instead');
    eq(S.placeOf({ ...panel, pid: 7101 }, { home, hostPids: [500], descends }).kind, 'other', 'the panel of the list\'s own window is still Claude Code\'s panel in this window');
  }

  /* ---------- a last record longer than the tail ---------- */
  {
    const dir = tmp('cclist-long-last');
    const id = ID(30);
    const file = path.join(dir, `${id}.jsonl`);
    /* A pasted image of about 600 KB, as base64 in the last message. */
    const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(600 * 1024) } };
    fs.writeFileSync(file, user(id, ID(301), 'Look at the build', at(0), '/w')
      + reply(id, ID(302), ID(301), 'It passes.', at(1), '/w')
      + user(id, ID(303), [{ type: 'text', text: 'And this screen?' }, image], at(9), '/w'));
    const s = S.summarize(file);
    eq([iso(s.lastActiveAt), iso(s.lastUserAt), iso(s.lastReplyAt)], [at(9), at(9), at(1)],
      'when the tail holds no whole message, the transcript is read further back: the last activity and the user\'s last message come from the long record, and the last reply from the record before it');
  }

  /* ---------- the folders a list reads ---------- */
  {
    const t = setup('scope');
    const app = path.join(t.work, 'app');
    const sub = path.join(app, 'sub'), tree = path.join(app, '.claude', 'worktrees', 'wt'), beside = path.join(t.work, 'app-old');
    for (const d of [sub, tree, beside]) fs.mkdirSync(d, { recursive: true });
    const ids = { app: ID(40), sub: ID(41), tree: ID(42), beside: ID(43) };
    conversation(t.config, app, ids.app, at(1));
    conversation(t.config, sub, ids.sub, at(2));
    conversation(t.config, tree, ids.tree, at(3));
    conversation(t.config, beside, ids.beside, at(4));
    const rows = await t.engine.listSessions({ folders: [app] });
    eq(rows.map((r) => [r.id, r.cwd, r.worktree || '']).sort(), [[ids.app, app, ''], [ids.tree, tree, 'wt']],
      'a folder\'s list has the conversations started in it and in the worktrees Claude Code makes in it, not those of a subfolder or a sibling folder');
  }

  /* ---------- the other working trees of the folder's repository ---------- */
  {
    const t = setup('trees');
    /* A repository with a linked working tree beside it, as `git worktree add ../feat` leaves them. */
    const repo = path.join(t.work, 'repo'), feat = path.join(t.work, 'feat'), other = path.join(t.work, 'other');
    for (const d of [path.join(repo, '.git', 'worktrees', 'feat'), feat, other]) fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(repo, '.git', 'worktrees', 'feat', 'gitdir'), `${path.join(feat, '.git')}\n`);
    fs.writeFileSync(path.join(repo, '.git', 'worktrees', 'feat', 'commondir'), '../..\n');
    fs.writeFileSync(path.join(feat, '.git'), `gitdir: ${path.join(repo, '.git', 'worktrees', 'feat')}\n`);
    const ids = { repo: ID(50), feat: ID(51), other: ID(52) };
    conversation(t.config, repo, ids.repo, at(1));
    conversation(t.config, feat, ids.feat, at(2));
    conversation(t.config, other, ids.other, at(3));
    const fromRepo = await t.engine.listSessions({ folders: [repo] });
    eq(fromRepo.map((r) => [r.id, r.cwd, r.worktree || '']).sort(), [[ids.repo, repo, ''], [ids.feat, feat, 'feat']],
      'a folder\'s list also has the conversations of the other working trees of its repository, each named by its tree as Codex and OpenCode list them, but not those of an unrelated folder');
    const fromFeat = await t.engine.listSessions({ folders: [feat] });
    eq(fromFeat.map((r) => [r.id, r.worktree || '']).sort(), [[ids.repo, 'repo'], [ids.feat, '']],
      'a window on the linked tree has the main tree\'s conversations, named by it');
  }

  /* ---------- a `claude --bg` session started by a conversation of this engine ---------- */
  {
    const t = setup('bg-parent');
    const { createLaunches } = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    const lead = ID(60), seen = ID(61), unseen = ID(62), stranger = ID(63);
    conversation(t.config, folder, lead, at(1));
    for (const [id, m] of [[seen, 2], [unseen, 3], [stranger, 4]]) conversation(t.config, folder, id, at(m), { entrypoint: 'sdk-cli', sessionKind: 'bg' }, 'Background work');
    /* The first job's process was seen and its session id kept; the second is known only from its job record. */
    const launches = createLaunches({ dir: t.storageDir });
    launches.add('0a0b0c0d', lead, { pid: 4242, procStart: '77', sessionId: seen });
    launches.add('1a1b1c1d', lead);
    fs.mkdirSync(path.join(t.config, 'jobs', '1a1b1c1d'), { recursive: true });
    fs.writeFileSync(path.join(t.config, 'jobs', '1a1b1c1d', 'state.json'), JSON.stringify({ state: 'done', name: 'Work', sessionId: unseen }));
    const rows = await t.engine.listSessions({ folders: [folder] });
    const parentOf = (id) => (rows.find((r) => r.id === id) || {}).parentId || '';
    eq([parentOf(seen), parentOf(unseen), parentOf(stranger), parentOf(lead)], [lead, lead, '', ''],
      'a `claude --bg` session started from one of this engine\'s conversations gets that conversation as its parent, from the process seen or from its job record; one started elsewhere has no parent');
  }

  /* ---------- the conversations Agent Tower made ---------- */
  {
    const t = setup('sent');
    const { createSentIds } = require(path.join(root, 'src', 'engines', 'claude', 'sent-ids.js'));
    let clock = Date.parse('2026-12-01T00:00:00.000Z');
    const sent = createSentIds({ dir: t.storageDir, now: () => (clock += 1000) });
    const first = ID(70);
    sent.add(first);
    for (let i = 0; i < 2500; i++) sent.add(ID(100000 + i));
    eq([sent.all().has(first), sent.all().size], [true, 2501], 'a conversation that got a message from here stays on record after 2500 more');
    /* Its transcript has the form a `claude -p` run gives it, and the list still has it as the user's. */
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    conversation(t.config, folder, first, at(1), { entrypoint: 'sdk-cli', origin: undefined, turnOrigin: 'sdk' }, 'Made in a chat page');
    const rows = await t.engine.listSessions({ folders: [folder] });
    eq(rows.map((r) => [r.id, r.kind || 'user']), [[first, 'user']], 'the oldest of them is still listed as the user\'s conversation, not as a background run');
    await t.engine.deleteSession(first);
    eq(createSentIds({ dir: t.storageDir }).all().has(first), false, 'a conversation deleted here leaves the record');
  }

  /* ---------- a folder with many conversations ---------- */
  const many = (t, folder, n, from, when, head = {}) => {
    const ids = [];
    for (let i = 0; i < n; i++) {
      const id = ID(from + i);
      const file = conversation(t.config, folder, id, at(5), head, `Old ${i}`);
      fs.utimesSync(file, new Date(when + i * 1000), new Date(when + i * 1000));
      ids.push(id);
    }
    return ids;
  };
  {
    /* 250 transcripts dated later than now, as a copied folder or a clock set ahead produces: a conversation started
       now still comes into the list at once. */
    const t = setup('ahead');
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    const ahead = many(t, folder, 250, 200000, Date.now() + 86400000);
    const first = await t.engine.listSessions({ folders: [folder] });
    const fresh = ID(80);
    conversation(t.config, folder, fresh, new Date().toISOString());
    const rows = await t.engine.listSessions({ folders: [folder] });
    eq([first.length, rows.length, rows.some((r) => r.id === fresh), ahead.every((id) => rows.some((r) => r.id === id))], [250, 251, true, true],
      'every conversation of the folder is listed, and one started now shows at once next to the 250 future-dated ones');
  }
  {
    /* The step that keeps conversations from Claude Code's cleanup moves old transcripts' times forward (retention.js);
       this must not push any of them, or a conversation started now, off the list. */
    const t = setup('kept');
    const retention = require(path.join(root, 'src', 'engines', 'claude', 'retention.js'));
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    const old = many(t, folder, 250, 300000, Date.now() - 60 * 86400000);
    const fresh = ID(81);
    conversation(t.config, folder, fresh, new Date().toISOString());
    const moved = await retention.keep({ entries: old.map((id) => ({ id, configDir: t.config })), folders: [folder], managed: '', days: 30, documents: [] });
    const rows = await t.engine.listSessions({ folders: [folder] });
    eq([moved.moved >= 250, rows.length, rows.some((r) => r.id === fresh)], [true, 251, true],
      'all 250 moved transcripts and the one started now are listed');
  }
  {
    /* A listing that runs out of time answers with what it has read; it reads the rest afterwards and tells the list that
       it changed, so the next listing has every conversation. */
    const t = setup('later', { listReadMs: 0 });
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    const ids = many(t, folder, 40, 400000, Date.now() - 86400000);
    const heard = new Promise((resolve) => t.engine.onDidChangeSessions(resolve));
    const first = await t.engine.listSessions({ folders: [folder] });
    /* The change is announced once the rest is read; the wait is only a bound in case it never comes. */
    await Promise.race([heard, wait(20000)]);
    const next = await t.engine.listSessions({ folders: [folder] });
    eq([first.length, next.length, ids.every((id) => next.some((r) => r.id === id))], [0, 40, true],
      'a listing that runs out of time answers with what it has read, reads the rest afterwards, and tells the list to list again');
  }
  {
    /* Over a thousand transcripts on a first listing: each file is opened once for both its head and tail. */
    const t = setup('thousand');
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    const N = 1200;
    many(t, folder, N, 500000, Date.now() - 86400000, {});
    many(t, folder, 300, 600000, Date.now() - 86400000, { entrypoint: 'sdk-cli', origin: undefined, turnOrigin: 'sdk' });
    const under = (f) => typeof f === 'string' && path.resolve(f).startsWith(t.config + path.sep);
    const real = fs.openSync;
    let opens = 0;
    fs.openSync = function (f, ...rest) { if (under(f)) opens++; return real.call(fs, f, ...rest); };
    let rows;
    const t0 = Date.now();
    try { rows = await t.engine.listSessions({ folders: [folder] }); } finally { fs.openSync = real; }
    const ms = Date.now() - t0;
    eq([rows.filter((r) => r.kind !== 'background').length, rows.filter((r) => r.kind === 'background').length, opens <= N + 300], [N, 300, true],
      `a first listing of ${N + 300} transcripts lists them all, opening each file once and reading its kind from that same head (${opens} opens, ${ms} ms)`);
  }

  /* ---------- the per-conversation model and effort settings ---------- */
  {
    /* The engine keeps one of each for every window and the background process (index.js setRemember), so each is set in
       the user settings only. */
    const conf = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).contributes.configuration;
    const props = (Array.isArray(conf) ? conf : [conf]).flatMap((c) => Object.entries(c.properties || {})).filter(([k]) => /^agentTower\.chat\.remember(Model|Effort)PerConversation$/.test(k));
    eq(props.map(([k, v]) => [k, v.scope || 'window', /one value/.test(v.markdownDescription || v.description || '')]),
      [['agentTower.chat.rememberModelPerConversation', 'application', true], ['agentTower.chat.rememberEffortPerConversation', 'application', true]],
      'the two remember settings are application settings, and their descriptions say one value applies to the whole machine');
  }

  /* ---------- the engine's own files, one folder for the machine ---------- */
  {
    const base = fs.realpathSync(tmp('cclist-profiles'));
    /* Two VS Code profiles' storage folders for the engine, laid out as VS Code does, and the engine's own folder. */
    const ext = 'publisher.agent-tower';
    const plain = path.join(base, 'User', 'globalStorage', ext, 'claude');
    const other = path.join(base, 'User', 'profiles', 'p1', 'globalStorage', ext, 'claude');
    const dataDir = path.join(base, 'agent-tower', 'engines', 'claude');
    for (const d of [plain, path.join(other, 'reply-figures')]) fs.mkdirSync(d, { recursive: true });
    const A = ID(90), B = ID(91), C = ID(92), D = ID(93);
    const json = (file, v) => fs.writeFileSync(file, JSON.stringify(v));
    const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };
    json(path.join(plain, 'claude-sent.json'), { [A]: 1000 });
    json(path.join(other, 'claude-sent.json'), { [B]: 2000 });
    json(path.join(plain, 'claude-choices.json'), { [A]: { model: 'opus', at: 1000 } });
    json(path.join(other, 'claude-choices.json'), { [B]: { model: 'sonnet', at: 2000 } });
    json(path.join(other, 'reply-figures', `${B}.json`), { rows: [] });
    const make = (storageDir) => setup(`data-${engines.length}`, { storageDir, dataDir }).engine;
    make(other);
    eq([Object.keys(readJson(path.join(dataDir, 'claude-sent.json')) || {}).sort(), Object.keys(readJson(path.join(dataDir, 'claude-choices.json')) || {}).sort(),
      fs.existsSync(path.join(dataDir, 'reply-figures', `${B}.json`))], [[A, B].sort(), [A, B].sort(), true],
      'both profiles\' storage folders are merged into the engine\'s machine-wide folder entry by entry, losing neither');
    /* The merge runs once: later writes to a profile's folder stay in that folder, and the engine keeps its own entries. */
    json(path.join(plain, 'claude-sent.json'), { [A]: 1000, [C]: 3000 });
    const { createSentIds } = require(path.join(root, 'src', 'engines', 'claude', 'sent-ids.js'));
    createSentIds({ dir: dataDir }).add(D);
    make(plain);
    eq(Object.keys(readJson(path.join(dataDir, 'claude-sent.json')) || {}).sort(), [A, B, D].sort(), 'a profile\'s folder merged before is not merged again');
    /* The conversation host's engine has no storage folder from a window, so it uses the engine's folder; both engines
       therefore list a conversation made here the same way. */
    const t = setup('data-list', { storageDir: other, dataDir });
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    conversation(t.config, folder, A, at(1), { entrypoint: 'sdk-cli', origin: undefined, turnOrigin: 'sdk' }, 'Made in a chat page');
    const hostEngine = createEngine({ env: t.env, storageDir: dataDir, dataDir, channels: () => [{ name: 'Fake', program: process.execPath, args: ['-e', ''], env: {} }], log: () => {} });
    engines.push(hostEngine);
    const kinds = async (e) => (await e.listSessions({ folders: [folder] })).map((r) => r.kind || 'user');
    eq([await kinds(t.engine), await kinds(hostEngine)], [['user'], ['user']],
      'both engines see the conversation made here');
  }

  /* ---------- a long transcript is read in full only once ---------- */
  {
    const t = setup('back');
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    /* Three transcripts of a few megabytes each, with no rename near their ends; one was renamed early on. */
    const long = (id, renamed) => {
      const file = conversation(t.config, folder, id, at(1), {}, 'A long one');
      const filler = line({ type: 'user', isSidechain: false, cwd: folder, sessionId: id, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'x'.repeat(30000) }] }, timestamp: at(2) });
      fs.appendFileSync(file, (renamed ? line({ type: 'custom-title', customTitle: 'Far back', sessionId: id }) : '') + filler.repeat(100) + reply(id, `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000009`, null, 'Done.', at(3), folder));
      return file;
    };
    const ids = [ID(95), ID(96), ID(97)];
    ids.forEach((id, i) => long(id, i === 0));
    /* Each start gets its own process, so that the second engine has nothing cached from the first. */
    const script = `
      const fs = require('fs'), path = require('path');
      const { createEngine } = require(${JSON.stringify(path.join(root, 'src', 'engines', 'claude', 'index.js'))});
      const config = ${JSON.stringify(t.config)};
      let bytes = 0; const mine = new Set(); const { openSync, closeSync, readSync } = fs;
      fs.openSync = function (p, ...r) { const fd = openSync.call(fs, p, ...r); if (typeof p === 'string' && p.startsWith(config + path.sep)) mine.add(fd); return fd; };
      fs.closeSync = function (fd) { mine.delete(fd); return closeSync.call(fs, fd); };
      fs.readSync = function (fd, ...r) { const n = readSync.call(fs, fd, ...r); if (mine.has(fd)) bytes += n; return n; };
      const e = createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: config }, storageDir: ${JSON.stringify(t.storageDir)}, channels: () => [{ name: 'Fake', program: process.execPath, args: ['-e', ''], env: {} }], log: () => {} });
      e.listSessions({ folders: [${JSON.stringify(folder)}] }).then(async (rows) => { await e.dispose(); console.log(JSON.stringify({ bytes, titles: rows.map((r) => r.title).sort() })); });`;
    const start = () => JSON.parse(require('child_process').execFileSync(process.execPath, ['-e', script], { encoding: 'utf8', env: { ...t.env } }).trim().split('\n').pop());
    const size = ids.reduce((n, id) => n + fs.statSync(path.join(t.config, 'projects', S.projectName(folder), `${id}.jsonl`)).size, 0);
    const first = start();
    const again = start();
    eq([first.titles, again.titles, first.bytes >= size * 0.9, again.bytes < size * 0.3], [['A long one', 'A long one', 'Far back'], ['A long one', 'A long one', 'Far back'], true, true],
      `a rename early in a long transcript still titles it, and a restarted engine reads only its head and tail (${first.bytes} then ${again.bytes} bytes of ${size})`);
  }
  for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
};
