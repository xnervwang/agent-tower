// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude Code engine gives the session list (src/engines/claude/index.js listSessions, sessions.js), as the
 * other agents give it: where Claude Code's panel of another window has a conversation open, the times of a transcript
 * whose last record is longer than its tail, the folders a list reads and the other working trees of their repository,
 * the parent of a `claude --bg` session, the conversations Agent Tower made, and every conversation of a folder
 * however many, read within the listing's time and the rest after it. Against made-up
 * transcripts and session records, with made-up ids, in Claude Code folders of the check's own.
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
  /* A conversation of two records started in `cwd`, in the project folder Claude Code files it under in `config`. */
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
  /* An engine over a Claude Code folder of its own, whose channel's program is never started. */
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
      'a conversation in Claude Code\'s panel of another window is open in that VS Code window, named by its folder, with the panel\'s pid, as Codex\'s panel there');
    const deep = path.join(path.sep, 'srv', 'a'.repeat(80));
    eq(S.placeOf({ ...panel, cwd: deep }, { home, hostPids: [500], descends }),
      { kind: 'vscode', label: 'another VS Code window', detail: ['pid 7202', `in ${deep}`], running: false, pid: 7202, official: 'claude' },
      'a folder too long for the label is named in the hover instead');
    eq(S.placeOf({ ...panel, pid: 7101 }, { home, hostPids: [500], descends }).kind, 'other', 'the panel of the window the list is for is still Claude Code\'s panel in this window');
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
      'when the tail holds no whole message, the transcript is read further back: the last activity and the user\'s last message are the long record\'s, the last reply the one before it');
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
      'a folder\'s list has the conversations started in it and in the worktrees Claude Code makes in it, not those of a folder below it or beside it');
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
      'a folder\'s list has the conversations of the other working trees of its repository, named by the tree, as Codex and OpenCode list them; not those of another folder');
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
    /* One job's process was seen, and its session id kept with it; the other's only its job record names. */
    const launches = createLaunches({ dir: t.storageDir });
    launches.add('0a0b0c0d', lead, { pid: 4242, procStart: '77', sessionId: seen });
    launches.add('1a1b1c1d', lead);
    fs.mkdirSync(path.join(t.config, 'jobs', '1a1b1c1d'), { recursive: true });
    fs.writeFileSync(path.join(t.config, 'jobs', '1a1b1c1d', 'state.json'), JSON.stringify({ state: 'done', name: 'Work', sessionId: unseen }));
    const rows = await t.engine.listSessions({ folders: [folder] });
    const parentOf = (id) => (rows.find((r) => r.id === id) || {}).parentId || '';
    eq([parentOf(seen), parentOf(unseen), parentOf(stranger), parentOf(lead)], [lead, lead, '', ''],
      'a `claude --bg` session a conversation of this engine started has that conversation as its parent, by the process seen or by its job\'s record; one started elsewhere has none');
  }

  /* ---------- the conversations Agent Tower made, however many ---------- */
  {
    const t = setup('sent');
    const { createSentIds } = require(path.join(root, 'src', 'engines', 'claude', 'sent-ids.js'));
    let clock = Date.parse('2026-12-01T00:00:00.000Z');
    const sent = createSentIds({ dir: t.storageDir, now: () => (clock += 1000) });
    const first = ID(70);
    sent.add(first);
    for (let i = 0; i < 2500; i++) sent.add(ID(100000 + i));
    eq([sent.all().has(first), sent.all().size], [true, 2501], 'every conversation a message was sent in from here stays named, however many were sent since');
    /* Its transcript is written as a `claude -p` run writes one, and the list still has it as the user's. */
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    conversation(t.config, folder, first, at(1), { entrypoint: 'sdk-cli', origin: undefined, turnOrigin: 'sdk' }, 'Made in a chat page');
    const rows = await t.engine.listSessions({ folders: [folder] });
    eq(rows.map((r) => [r.id, r.kind || 'user']), [[first, 'user']], 'the oldest of them is still listed as the user\'s conversation, not as a background run');
    await t.engine.deleteSession(first);
    eq(createSentIds({ dir: t.storageDir }).all().has(first), false, 'a conversation deleted here is no longer named');
  }

  /* ---------- every conversation of a folder, however many ---------- */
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
    /* More transcripts than a list used to hold, written later than now, as a copy of the folders or a clock set ahead
       leaves them: a conversation started now still comes into the list at once. */
    const t = setup('ahead');
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    const ahead = many(t, folder, 250, 200000, Date.now() + 86400000);
    const first = await t.engine.listSessions({ folders: [folder] });
    const fresh = ID(80);
    conversation(t.config, folder, fresh, new Date().toISOString());
    const rows = await t.engine.listSessions({ folders: [folder] });
    eq([first.length, rows.length, rows.some((r) => r.id === fresh), ahead.every((id) => rows.some((r) => r.id === id))], [250, 251, true, true],
      'every conversation of a folder is listed, and one started now comes in at once beside 250 written later than now');
  }
  {
    /* The step that keeps conversations from Claude Code's cleanup moves old transcripts' times forward (retention.js);
       none of them, and no conversation started now, leaves the list for it. */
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
      'after the cleanup step moved the times of 250 old transcripts, every one of them and the one started now are listed');
  }
  {
    /* A listing that has read for its time answers with what it read; the rest is read after it, and the list hears it
       changed, its next listing having every conversation. */
    const t = setup('later', { listReadMs: 0 });
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    const ids = many(t, folder, 40, 400000, Date.now() - 86400000);
    const heard = new Promise((resolve) => t.engine.onDidChangeSessions(resolve));
    const first = await t.engine.listSessions({ folders: [folder] });
    /* The change is told once the rest is read; the wait only bounds a listing that never tells it. */
    await Promise.race([heard, wait(20000)]);
    const next = await t.engine.listSessions({ folders: [folder] });
    eq([first.length, next.length, ids.every((id) => next.some((r) => r.id === id))], [0, 40, true],
      'a listing out of time answers with the transcripts it read, reads the others after its answer, and the list is told to read again');
  }
  {
    /* A thousand and more transcripts first listed: each is opened once, for its head and tail together. */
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
      `a first listing of ${N + 300} transcripts lists them all and opens each once, its kind read from the same head (${opens} opens, ${ms} ms)`);
  }

  /* ---------- the switches of what a conversation keeps ---------- */
  {
    /* The engine keeps one of each for every window and the background process (index.js setRemember), so each is set in
       the user settings only. */
    const conf = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).contributes.configuration;
    const props = (Array.isArray(conf) ? conf : [conf]).flatMap((c) => Object.entries(c.properties || {})).filter(([k]) => /^agentTower\.chat\.remember(Model|Effort)PerConversation$/.test(k));
    eq(props.map(([k, v]) => [k, v.scope || 'window', /one value/.test(v.markdownDescription || v.description || '')]),
      [['agentTower.chat.rememberModelPerConversation', 'application', true], ['agentTower.chat.rememberEffortPerConversation', 'application', true]],
      'whether a conversation keeps its model and its effort are application settings, their descriptions saying one value serves the machine');
  }

  /* ---------- the engine's own files, one folder for the machine ---------- */
  {
    const base = fs.realpathSync(tmp('cclist-profiles'));
    /* The engine's storage folders of two VS Code profiles, as VS Code lays them out, and the engine's folder. */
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
      'what the storage folders of two profiles kept comes into the engine\'s folder for the machine, entry by entry: neither profile\'s is lost');
    /* Merged once: what a profile's folder gets afterwards stays there, and what the engine keeps now stays. */
    json(path.join(plain, 'claude-sent.json'), { [A]: 1000, [C]: 3000 });
    const { createSentIds } = require(path.join(root, 'src', 'engines', 'claude', 'sent-ids.js'));
    createSentIds({ dir: dataDir }).add(D);
    make(plain);
    eq(Object.keys(readJson(path.join(dataDir, 'claude-sent.json')) || {}).sort(), [A, B, D].sort(), 'a profile\'s folder merged before is not merged again');
    /* The engine in a window and the one in the conversation host, whose storage folder is the engine's folder when no
       window gave one, list a conversation made here alike: both read the engine's folder. */
    const t = setup('data-list', { storageDir: other, dataDir });
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    conversation(t.config, folder, A, at(1), { entrypoint: 'sdk-cli', origin: undefined, turnOrigin: 'sdk' }, 'Made in a chat page');
    const hostEngine = createEngine({ env: t.env, storageDir: dataDir, dataDir, channels: () => [{ name: 'Fake', program: process.execPath, args: ['-e', ''], env: {} }], log: () => {} });
    engines.push(hostEngine);
    const kinds = async (e) => (await e.listSessions({ folders: [folder] })).map((r) => r.kind || 'user');
    eq([await kinds(t.engine), await kinds(hostEngine)], [['user'], ['user']],
      'the engine in a window and the one in the conversation host read the same record of the conversations made here');
  }

  /* ---------- a long transcript read back once, not again at each start ---------- */
  {
    const t = setup('back');
    const folder = path.join(t.work, 'app');
    fs.mkdirSync(folder, { recursive: true });
    /* Three transcripts of some megabytes with no rename in their tails, one renamed far from its end. */
    const long = (id, renamed) => {
      const file = conversation(t.config, folder, id, at(1), {}, 'A long one');
      const filler = line({ type: 'user', isSidechain: false, cwd: folder, sessionId: id, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: 'x'.repeat(30000) }] }, timestamp: at(2) });
      fs.appendFileSync(file, (renamed ? line({ type: 'custom-title', customTitle: 'Far back', sessionId: id }) : '') + filler.repeat(100) + reply(id, `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000009`, null, 'Done.', at(3), folder));
      return file;
    };
    const ids = [ID(95), ID(96), ID(97)];
    ids.forEach((id, i) => long(id, i === 0));
    /* A process of its own for each start, as an engine started again has none of what an earlier one read. */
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
      `a rename far back names its conversation, and an engine started again reads a long transcript's head and tail, not all of it back again (${first.bytes} then ${again.bytes} bytes of ${size})`);
  }
  for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
};
