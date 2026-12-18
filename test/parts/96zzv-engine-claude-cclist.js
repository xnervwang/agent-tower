// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude Code engine gives the session list (src/engines/claude/index.js listSessions, sessions.js), as the
 * other agents give it: where Claude Code's panel of another window has a conversation open, the times of a transcript
 * whose last record is longer than its tail, the folders a list reads and the other working trees of their repository. Against made-up
 * transcripts and session records, with made-up ids, in Claude Code folders of the check's own.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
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
    const storageDir = tmp(`cclist-storage-${name}`);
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
  for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
};
