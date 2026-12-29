// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The files a Claude Code conversation's shell commands changed, which count among its session changes
 * (src/engines/claude/command-changes.js, session-changes.js and extras.js): a Bash call made in auto or bypass
 * permissions mode in a git repository, which the program's hooks tell before and after it runs; the copies kept of what
 * each file was, in the format Claude Code's panel keeps them in; how they join the file tools' records; and a
 * conversation of the engine giving its program the hooks. The hooks' input is shaped like that of Claude Code 2.1.358,
 * with made-up ids and paths; the program is a stand-in in this process.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');

const SID = '5d4c3b2a-1f0e-4d9c-8b7a-6e5d4c3b2a10';

/* Git as the checks run it on their repositories. Automatic maintenance is off: a commit otherwise starts `git
   maintenance run --auto --detach`, which can write into the repository's objects folder (a commit-graph, a pack) at
   any moment while the checks look at it. */
const git = (cwd, ...args) => cp.execFileSync('git', ['-c', 'user.name=Check', '-c', 'user.email=check@example.com', '-c', 'init.defaultBranch=main',
  '-c', 'maintenance.auto=false', '-c', 'gc.auto=0', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const hasGit = () => { try { git(process.cwd(), '--version'); return true; } catch (_) { return false; } };

/* A repository in `dir`/repo with committed files, one of them changed and not committed, an ignored pattern, and a
   folder beside it in no repository. */
function makeRepo(dir) {
  const r = path.join(dir, 'repo');
  fs.mkdirSync(path.join(r, 'sub'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'outside'), { recursive: true });
  const put = (n, t) => fs.writeFileSync(path.join(r, n), t);
  put('tracked.txt', 'one\ntwo\nthree\n');
  put('gone.txt', 'keep\n');
  put('before.txt', 'old name\n');
  put('dirty.txt', 'first\nsecond\n');
  put('sub/inner.txt', 'inner\n');
  put('.gitignore', '*.log\n');
  fs.writeFileSync(path.join(dir, 'outside', 'out.txt'), 'out\n');
  git(r, 'init', '-q');
  git(r, 'add', '-A');
  git(r, 'commit', '-q', '-m', 'init');
  put('dirty.txt', 'first\nsecond\nedited before the run\n');
  return r;
}
/* What the command of the checks does, as `printf 'four\n' >> tracked.txt && printf 'more\n' >> dirty.txt && ...`. */
function runCommand(r) {
  fs.appendFileSync(path.join(r, 'tracked.txt'), 'four\n');
  fs.appendFileSync(path.join(r, 'dirty.txt'), 'more\n');
  fs.writeFileSync(path.join(r, 'new.txt'), 'brand new\n');
  fs.writeFileSync(path.join(r, 'x.log'), 'ignored\n');
  fs.unlinkSync(path.join(r, 'gone.txt'));
  fs.renameSync(path.join(r, 'before.txt'), path.join(r, 'after.txt'));
  fs.writeFileSync(path.join(r, 'sub', 'inner.txt'), 'changed\n');
  fs.appendFileSync(path.join(r, '..', 'outside', 'out.txt'), 'changed\n');
}
/* The hooks' input for Bash call `id`, as the program gives it. */
const hookInput = (event, { id = 'toolu_check_1', mode = 'bypassPermissions', cwd, command = 'make changes', background = false } = {}) => ({
  session_id: SID, transcript_path: '', cwd, permission_mode: mode, hook_event_name: event, tool_name: 'Bash',
  tool_input: { command, ...(background ? { run_in_background: true } : {}) }, tool_use_id: id,
});
/* The copies a session keeps of the files its commands changed: { <path relative to `base`>: text or null }. */
function copiesOf(config, base) {
  const dir = path.join(config, 'file-history', SID);
  const out = {};
  let text = '';
  try { text = fs.readFileSync(path.join(dir, 'command-copies.jsonl'), 'utf8'); } catch (_) { return out; }
  for (const l of text.split('\n').filter(Boolean)) {
    const r = JSON.parse(l);
    const name = r.backup.backupFileName;
    out[path.relative(base, r.trackingPath).split(path.sep).join('/')] = name === null ? null : fs.readFileSync(path.join(dir, name), 'utf8');
  }
  return out;
}
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
/* The loose objects in objects folder `d`, as "<2 hex>/<rest>", sorted: what git writes when it adds an object. Its
   packs and info files are left out, as maintenance, not a snapshot, writes those. */
const looseObjects = (d) => fs.readdirSync(d).filter((x) => /^[0-9a-f]{2}$/.test(x)).flatMap((x) => fs.readdirSync(path.join(d, x)).map((y) => `${x}/${y}`)).sort();
/* Whether repository `r`'s own object store has object `id`. */
const hasObject = (r, id) => { try { git(r, 'cat-file', '-e', id); return true; } catch (_) { return false; } };
const blobId = (r, text) => cp.execFileSync('git', ['hash-object', '--stdin'], { cwd: r, input: text }).toString().trim();

/* A spawn that starts a stand-in program in this process (as in 96s-engine-claude-extras.js): `script(api)` runs once
   per start; api.next(pred) resolves with the next line the conversation writes that `pred` accepts, api.out(msg)
   writes one to it, api.init is its initialize request and api.args its arguments. */
function scripted(script) {
  const starts = [];
  const spawn = (command, args) => {
    const c = new EventEmitter();
    c.stdin = new PassThrough(); c.stdout = new PassThrough(); c.stderr = new PassThrough(); c.pid = 62000 + starts.length;
    const seen = [], waiting = [];
    const api = {
      args, init: null,
      out: (m) => { if (!c.stdout.writableEnded) c.stdout.write(`${JSON.stringify(m)}\n`); },
      next: (pred = () => true) => new Promise((resolve) => {
        const i = seen.findIndex(pred);
        if (i >= 0) { resolve(seen.splice(i, 1)[0]); return; }
        waiting.push({ pred, resolve });
      }),
    };
    const answer = (id, response) => api.out({ type: 'control_response', response: { subtype: 'success', request_id: id, response } });
    let buf = '';
    c.stdin.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        const sub = m.type === 'control_request' ? m.request.subtype : '';
        if (sub === 'initialize') { api.init = m.request; answer(m.request_id, { commands: [], models: [{ value: 'default', resolvedModel: 'claude-fake-1' }], current_permission_mode: 'default' }); continue; }
        if (sub === 'get_settings') { answer(m.request_id, { applied: { model: 'claude-fake-1', effort: 'medium' }, effective: {} }); continue; }
        if (sub) { answer(m.request_id, {}); continue; }
        const w = waiting.find((x) => x.pred(m));
        if (w) { waiting.splice(waiting.indexOf(w), 1); w.resolve(m); } else seen.push(m);
      }
    });
    c.stdin.on('finish', () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', 0, null)); });
    c.kill = () => { c.stdout.end(); c.stderr.end(); setImmediate(() => c.emit('exit', null, 'SIGTERM')); };
    starts.push(api);
    Promise.resolve().then(() => script(api)).catch(() => {});
    return c;
  };
  return { spawn, starts };
}

module.exports = async ({ eq, bad, note, tmp, root, wait }) => {
  if (!hasGit()) { note('command changes: git is not installed here, so no command\'s changes can be read'); return; }
  const S = require(path.join(root, 'src', 'engines', 'claude', 'session-changes.js'));
  let M = null;
  try { M = require(path.join(root, 'src', 'engines', 'claude', 'command-changes.js')); } catch (e) { bad(`command changes: src/engines/claude/command-changes.js does not load: ${e.message}`); }
  const T0 = Date.parse('2026-12-20T10:00:00.000Z');
  const iso = (ms) => new Date(T0 + ms).toISOString();

  /* ---------- the files a command changed ---------- */
  if (M) {
    const dir = tmp('cmd-repo');
    const r = makeRepo(dir);
    const config = tmp('cmd-config');
    const own = tmp('cmd-own');
    const indexWas = sha(path.join(r, '.git', 'index'));
    const objectsWas = looseObjects(path.join(r, '.git', 'objects')).join('\n');
    const heard = [];
    const cc = M.createCommandChanges({ configDir: () => config, sessionId: () => SID, record: M.createEditorRecord(), tmpdir: () => own, now: () => T0, onChange: () => heard.push(1) });
    eq(Object.keys(cc.hooks.payload), ['PreToolUse', 'PostToolUse', 'PostToolUseFailure'], 'command changes: the program is asked to call back before each Bash call and after it, whether it succeeds or fails');
    eq(cc.hooks.payload.PreToolUse[0].matcher, 'Bash', 'command changes: the hooks are for Bash calls');
    const answers = [];
    answers.push(await cc.hooks.call(M.BEFORE, hookInput('PreToolUse', { cwd: path.join(r, 'sub') })));
    runCommand(r);
    answers.push(await cc.hooks.call(M.AFTER, hookInput('PostToolUse', { cwd: path.join(r, 'sub') })));
    eq(answers, [{ continue: true }, { continue: true }], 'command changes: each hook lets the call go on');
    eq(copiesOf(config, r), { 'after.txt': null, 'before.txt': 'old name\n', 'dirty.txt': 'first\nsecond\nedited before the run\n', 'gone.txt': 'keep\n', 'new.txt': null,
      'sub/inner.txt': 'inner\n', 'tracked.txt': 'one\ntwo\nthree\n' },
    'command changes: a command in bypass mode in a folder of a repository keeps what each file it changed was: a tracked file changed or removed, a new file the repository does not ignore, a rename as the old name removed and the new one created, and for a file changed before and not committed that change; not an ignored file, nor one outside the repository');
    const line = fs.readFileSync(path.join(config, 'file-history', SID, 'command-copies.jsonl'), 'utf8').split('\n')[0];
    const rec = JSON.parse(line);
    eq([rec.type, rec.backup.version, rec.backup.backupTime, path.isAbsolute(rec.trackingPath), rec.backup.backupFileName === null || /^[0-9a-f]{16}@v0$/.test(rec.backup.backupFileName)],
      ['file-history-delta', 1, iso(0), true, true], 'command changes: each copy is named in a file-history-delta line as Claude Code\'s panel names it, with the time the command started');
    eq(heard.length, 1, 'command changes: the session is told once the command\'s files are kept');
    eq([sha(path.join(r, '.git', 'index')) === indexWas, looseObjects(path.join(r, '.git', 'objects')).join('\n') === objectsWas,
      hasObject(r, blobId(r, 'brand new\n')), hasObject(r, blobId(r, 'changed\n'))], [true, true, false, false],
    'command changes: nothing is written to the repository: its index is as it was, no object is added to it, and what the command wrote is not in it');
    fs.appendFileSync(path.join(r, 'tracked.txt'), 'five\n');
    await cc.hooks.call(M.BEFORE, hookInput('PreToolUse', { id: 'toolu_check_2', cwd: r }));
    fs.appendFileSync(path.join(r, 'tracked.txt'), 'six\n');
    await cc.hooks.call(M.AFTER, hookInput('PostToolUse', { id: 'toolu_check_2', cwd: r }));
    eq(copiesOf(config, r)['tracked.txt'], 'one\ntwo\nthree\n', 'command changes: a file is kept as it was the first time a command changed it');
    eq(fs.readdirSync(own).length, 1, 'command changes: the snapshots use one folder of their own for the repository');
    cc.dispose();
    await wait(100);
    eq(fs.readdirSync(own), [], 'command changes: the folder goes once the conversation lets go of them');
  }
  if (M) {
    const config = tmp('cmd-modes-config');
    for (const mode of ['default', 'acceptEdits', 'plan', 'auto']) {
      const r = makeRepo(tmp(`cmd-mode-${mode}`));
      const cc = M.createCommandChanges({ configDir: () => config, sessionId: () => SID, tmpdir: () => tmp('cmd-mode-own') });
      await cc.hooks.call(M.BEFORE, hookInput('PreToolUse', { id: `toolu_${mode}`, mode, cwd: r }));
      runCommand(r);
      await cc.hooks.call(M.AFTER, hookInput('PostToolUse', { id: `toolu_${mode}`, mode, cwd: r }));
      eq(Object.keys(copiesOf(config, r)).includes('tracked.txt'), mode === 'auto', `command changes: a command in ${mode} mode ${mode === 'auto' ? 'counts, as in bypass mode' : 'does not count'}`);
      cc.dispose();
    }
    const plain = path.join(tmp('cmd-plain'), 'work');
    fs.mkdirSync(plain);
    fs.writeFileSync(path.join(plain, 'a.txt'), 'a\n');
    const cc = M.createCommandChanges({ configDir: () => config, sessionId: () => SID, tmpdir: () => tmp('cmd-plain-own') });
    await cc.hooks.call(M.BEFORE, hookInput('PreToolUse', { id: 'toolu_plain', cwd: plain }));
    fs.writeFileSync(path.join(plain, 'a.txt'), 'b\n');
    await cc.hooks.call(M.AFTER, hookInput('PostToolUse', { id: 'toolu_plain', cwd: plain }));
    eq(Object.keys(copiesOf(config, plain)).includes('a.txt'), false, 'command changes: a command in a folder of no repository does not count');
    cc.dispose();
  }
  if (M) {
    const config = tmp('cmd-ends-config');
    const r = makeRepo(tmp('cmd-ends'));
    const cc = M.createCommandChanges({ configDir: () => config, sessionId: () => SID, tmpdir: () => tmp('cmd-ends-own') });
    await cc.hooks.call(M.BEFORE, hookInput('PreToolUse', { id: 'toolu_fail', cwd: r }));
    fs.appendFileSync(path.join(r, 'tracked.txt'), 'four\n');
    await cc.hooks.call(M.AFTER, hookInput('PostToolUseFailure', { id: 'toolu_fail', cwd: r }));
    eq(Object.keys(copiesOf(config, r)), ['tracked.txt'], 'command changes: a command that failed counts the files it changed');
    await cc.hooks.call(M.BEFORE, hookInput('PreToolUse', { id: 'toolu_bg', cwd: r, background: true }));
    await cc.hooks.call(M.AFTER, hookInput('PostToolUse', { id: 'toolu_bg', cwd: r, background: true }));
    fs.writeFileSync(path.join(r, 'later.txt'), 'made in the background\n');
    eq([cc.pending(), Object.keys(copiesOf(config, r)).includes('later.txt')], [1, false], 'command changes: a command run in the background is not compared when its call returns');
    await cc.settle();
    eq([cc.pending(), copiesOf(config, r)['later.txt']], [0, null], 'command changes: it is compared when the turn ends');
    cc.dispose();
  }
  if (M) {
    const config = tmp('cmd-record-config');
    const r = makeRepo(tmp('cmd-record'));
    const record = M.createEditorRecord();
    const f = (n) => path.join(r, n);
    record.noteWritten([f('gone.txt')], Date.now() - 60000, '');
    const cc = M.createCommandChanges({ configDir: () => config, sessionId: () => SID, record, tmpdir: () => tmp('cmd-record-own') });
    await cc.hooks.call(M.BEFORE, hookInput('PreToolUse', { id: 'toolu_rec', cwd: r }));
    fs.appendFileSync(f('tracked.txt'), 'saved in the editor\n');
    record.noteWritten([f('tracked.txt')], Date.now(), '');
    fs.appendFileSync(f('dirty.txt'), 'written by another conversation\n');
    record.noteWritten([f('dirty.txt')], Date.now(), 'another-session');
    fs.appendFileSync(f('sub/inner.txt'), 'written by this conversation\n');
    record.noteWritten([f('sub/inner.txt')], Date.now(), SID);
    fs.writeFileSync(f('made.txt'), 'made in the editor\n');
    record.noteMoved([], [f('made.txt')], Date.now() + 5);
    fs.unlinkSync(f('before.txt'));
    record.noteMoved([f('before.txt')], [], Date.now());
    fs.appendFileSync(f('gone.txt'), 'by the command\n');
    await cc.hooks.call(M.AFTER, hookInput('PostToolUse', { id: 'toolu_rec', cwd: r }));
    eq(Object.keys(copiesOf(config, r)).sort(), ['gone.txt', 'sub/inner.txt'],
      'command changes: a file the user saved, created or removed in the editor, or another conversation wrote, while the command ran is not the command\'s; one saved before it started, or written by the same conversation, is');
    cc.dispose();
  }
  if (M) {
    const config = tmp('cmd-binary-config');
    const r = makeRepo(tmp('cmd-binary'));
    fs.writeFileSync(path.join(r, 'pic.bin'), Buffer.from([0, 1, 2, 0, 3]));
    git(r, 'add', 'pic.bin');
    git(r, 'commit', '-q', '-m', 'pic');
    const cc = M.createCommandChanges({ configDir: () => config, sessionId: () => SID, tmpdir: () => tmp('cmd-binary-own') });
    await cc.hooks.call(M.BEFORE, hookInput('PreToolUse', { id: 'toolu_bin', cwd: r }));
    fs.writeFileSync(path.join(r, 'pic.bin'), Buffer.from([0, 9, 9, 0]));
    fs.appendFileSync(path.join(r, 'tracked.txt'), 'four\n');
    await cc.hooks.call(M.AFTER, hookInput('PostToolUse', { id: 'toolu_bin', cwd: r }));
    eq(Object.keys(copiesOf(config, r)), ['tracked.txt'], 'command changes: a file whose earlier content is not text is not kept');
    cc.dispose();
  }

  /* ---------- the copies among the session's changes ---------- */
  {
    const w = tmp('cmd-merge-work');
    const config = tmp('cmd-merge-config');
    const fh = path.join(config, 'file-history', SID);
    fs.mkdirSync(fh, { recursive: true });
    const file = (n) => path.join(w, n);
    fs.writeFileSync(file('both.txt'), 'v2\n');
    fs.writeFileSync(file('tool-first.txt'), 'b\nc\n');
    fs.writeFileSync(file('cmd-new.txt'), 'made\nby a command\n');
    fs.writeFileSync(file('cmd-bin.dat'), Buffer.from([0, 1, 0, 2]));
    fs.writeFileSync(file('cmd-lost.txt'), 'x\n');
    fs.writeFileSync(path.join(fh, 'aaaaaaaaaaaaaaaa@v0'), 'v0\n');
    fs.writeFileSync(path.join(fh, 'bbbbbbbbbbbbbbbb@v0'), 'by the tool\n');
    const delta = (p, name, at) => JSON.stringify({ type: 'file-history-delta', trackingPath: p, backup: { backupFileName: name, version: 1, backupTime: iso(at) } });
    fs.writeFileSync(path.join(fh, 'command-copies.jsonl'), [
      delta(file('both.txt'), 'aaaaaaaaaaaaaaaa@v0', 1),
      delta(file('tool-first.txt'), 'bbbbbbbbbbbbbbbb@v0', 9),
      delta(file('cmd-new.txt'), null, 2),
      delta(file('cmd-bin.dat'), null, 2),
      delta(file('cmd-lost.txt'), 'cccccccccccccccc@v0', 2),
    ].join('\n') + '\n');
    const sc = S.createSessionChanges({ sessionId: () => SID, transcript: () => '', configDir: () => config, cwd: w });
    sc.note({ type: 'user', timestamp: iso(5), tool_use_result: { filePath: file('both.txt'), oldString: 'v1', newString: 'v2', originalFile: 'v1\n', structuredPatch: [] }, message: { content: [] } });
    sc.note({ type: 'user', timestamp: iso(3), tool_use_result: { filePath: file('tool-first.txt'), oldString: 'a', newString: 'b', originalFile: 'a\nc\n', structuredPatch: [] }, message: { content: [] } });
    sc.dispose();
    const s = await sc.count();
    eq(s.files.map((f) => [path.basename(f.path), f.state, f.added, f.removed]), [['both.txt', 'modified', 1, 1], ['cmd-new.txt', 'created', 2, 0], ['tool-first.txt', 'modified', 1, 1]],
      'command copies: a file a command and a file tool both changed is one file, compared with the earlier of the two; a file a command created counts its lines; a file only commands changed that cannot be compared (not text, or its copy gone) is left out');
    eq([(await sc.text(file('both.txt'))).before, (await sc.text(file('tool-first.txt'))).before], ['v0\n', 'a\nc\n'], 'command copies: the diff shows the earlier record\'s side');
  }
  {
    const real = tmp('cmd-link-real');
    const link = path.join(tmp('cmd-link'), 'work');
    let linked = true;
    try { fs.symlinkSync(real, link, 'dir'); } catch (_) { linked = false; }
    if (!linked) note('command copies: no symbolic link could be made here');
    else {
      const config = tmp('cmd-link-config');
      const fh = path.join(config, 'file-history', SID);
      fs.mkdirSync(fh, { recursive: true });
      fs.writeFileSync(path.join(real, 'a.txt'), 'two\n');
      fs.writeFileSync(path.join(fh, 'dddddddddddddddd@v0'), 'zero\n');
      fs.writeFileSync(path.join(fh, 'command-copies.jsonl'), `${JSON.stringify({ type: 'file-history-delta', trackingPath: path.join(real, 'a.txt'), backup: { backupFileName: 'dddddddddddddddd@v0', version: 1, backupTime: iso(1) } })}\n`);
      const sc = S.createSessionChanges({ sessionId: () => SID, transcript: () => '', configDir: () => config, cwd: link });
      sc.note({ type: 'user', timestamp: iso(4), tool_use_result: { filePath: path.join(link, 'a.txt'), oldString: 'one', newString: 'two', originalFile: 'one\n', structuredPatch: [] }, message: { content: [] } });
      sc.dispose();
      const s = await sc.count();
      eq(s.files.map((f) => [f.path, f.state]), [[path.join(link, 'a.txt'), 'modified']],
        'command copies: a copy names the file by its real path, which is shown under the conversation\'s folder, so that it and a file tool\'s record of the same file are one');
    }
  }

  /* ---------- a conversation of the engine ---------- */
  {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
    const opt = (args, name) => { const i = args.indexOf(name); return i >= 0 ? String(args[i + 1] || '') : ''; };
    /* A turn that runs a Bash call changing tracked.txt, calling every hook initialize gave for Bash around it. */
    const bashTurn = (r) => async (api) => {
      const user = await api.next((m) => m.type === 'user');
      const sid = opt(api.args, '--session-id') || opt(api.args, '--resume') || SID;
      const mode = opt(api.args, '--permission-mode') || 'default';
      api.out({ type: 'system', subtype: 'init', session_id: sid, model: 'claude-fake-1', permissionMode: mode, tools: ['Bash'], cwd: r });
      api.out({ type: 'user', message: user.message, session_id: sid, uuid: user.uuid, isReplay: true });
      const tool = { type: 'tool_use', id: 'toolu_engine_1', name: 'Bash', input: { command: "printf 'four\\n' >> tracked.txt", description: 'Add a line' } };
      api.out({ type: 'assistant', message: { id: 'msg-1', model: 'claude-fake-1', role: 'assistant', content: [tool] }, parent_tool_use_id: null, session_id: sid });
      const hooks = (event) => ((api.init && api.init.hooks && api.init.hooks[event]) || []).filter((h) => new RegExp(`^(?:${h.matcher})$`).test('Bash')).flatMap((h) => h.hookCallbackIds);
      let n = 0;
      const call = async (event) => {
        for (const id of hooks(event)) {
          const rid = `hook-${++n}`;
          api.out({ type: 'control_request', request_id: rid, request: { subtype: 'hook_callback', callback_id: id, tool_use_id: tool.id,
            input: { session_id: sid, transcript_path: '', cwd: r, permission_mode: mode, hook_event_name: event, tool_name: 'Bash', tool_input: tool.input, tool_use_id: tool.id } } });
          await api.next((m) => m.type === 'control_response' && m.response.request_id === rid);
        }
      };
      await call('PreToolUse');
      fs.appendFileSync(path.join(r, 'tracked.txt'), 'four\n');
      await call('PostToolUse');
      api.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tool.id, content: '', is_error: false }] }, parent_tool_use_id: null, session_id: sid,
        tool_use_result: { stdout: '', stderr: '', interrupted: false, isImage: false } });
      api.out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', num_turns: 1, total_cost_usd: 0, usage: {}, session_id: sid });
    };
    const turnIn = async (mode) => {
      const r = makeRepo(tmp(`cmd-engine-${mode}`));
      const config = tmp(`cmd-engine-${mode}-config`);
      const fake = scripted(bashTurn(r));
      const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: tmp(`cmd-engine-${mode}-store`),
        channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }], log: () => {}, spawn: fake.spawn });
      const c = await engine.createSession(r, { permissionMode: mode });
      await withTimeout(c.send('Add a line to tracked.txt.'), 8000, 'the turn');
      await wait(400);
      const s = await c.readSessionChanges();
      const init = fake.starts[0] && fake.starts[0].init;
      if (typeof engine.dispose === 'function') await engine.dispose();
      return { s, init, r };
    };
    const by = await turnIn('bypassPermissions');
    const pre = by.init && by.init.hooks && by.init.hooks.PreToolUse ? by.init.hooks.PreToolUse.map((h) => h.matcher) : [];
    eq(pre.some((m) => new RegExp(`^(?:${m})$`).test('Bash')), true, 'a conversation: its program is told to call back before each Bash call');
    eq(by.s.files.map((f) => [path.relative(by.r, f.path), f.state, f.added, f.removed]), [['tracked.txt', 'modified', 1, 0]],
      'a conversation: in bypass mode the file a Bash call changed in the repository is among the session\'s changes, its line added counted');
    const manual = await turnIn('default');
    eq(manual.s.files.length, 0, 'a conversation: in Manual mode (default) a Bash call\'s change does not count');
  }
};
