// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Rewinding a Claude Code conversation's code and conversation (src/engines/claude/index.js rewindStage, rewindCommit,
 * forkBefore with `code`, src/engines/claude/rewind.js), against a stand-in program (rewindingProgram below) that
 * answers rewind_files as Claude Code 2.1.346 does, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/*
 * The stand-in. A message is a list of steps separated by ';': `write <file> <word>` writes the word and a newline to
 * the file in the program's folder, `rm <file>` removes it, anything else does nothing; `slow` takes a second and a
 * half; a message with `nocheck` in it keeps no checkpoint. Each message and its reply go to the session's transcript
 * as forkingProgram in 96r does it, --resume, --resume-session-at and --fork-session included. Before a message's
 * steps run, the program keeps a checkpoint of the files it has written so far; a file it writes for the first time
 * joins the checkpoints of every earlier message with what it held then. The checkpoints are kept in the transcript
 * (a record of the stand-in's own), so a program started again has them. rewind_files answers as 2.1.346 does: with no
 * checkpoint { canRewind: false, error }, a dry run { canRewind, filesChanged, insertions, deletions } with absolute
 * paths and the lines the rewind would add and remove, and a rewind { canRewind, skippedLinks } after putting the files
 * back, leaving alone a file that is now a link. rename_session keeps the title in the transcript as Claude Code does.
 * Each start, rewind_files and rename_session is logged to FAKE_LOG.
 */
function rewindingProgram() {
  const fs = require('fs');
  const path = require('path');
  const crypto = require('crypto');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const resume = opt('--resume');
  const fork = args.includes('--fork-session');
  const at = opt('--resume-session-at');
  const sessionId = fork ? opt('--session-id') : resume || opt('--session-id');
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const fileOf = (sid) => path.join(dir, `${sid}.jsonl`);
  const read = (sid) => { try { return fs.readFileSync(fileOf(sid), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  const logged = (o) => { if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, `${JSON.stringify({ pid: process.pid, ...o })}\n`); };
  const whole = resume ? read(resume) : [];
  let chain = whole.filter((r) => r.type === 'user' || r.type === 'assistant');
  if (at) { const i = chain.findIndex((r) => r.uuid === at); if (i >= 0) chain = chain.slice(0, i + 1); }
  /* The checkpoints, by message: { file: what it held then, null when it was not there }. */
  const checkpoints = new Map();
  for (const r of whole) if (r.type === 'fake-checkpoint') checkpoints.set(r.messageId, r.files);
  const tracked = new Set([...checkpoints.values()].flatMap((f) => Object.keys(f)));
  let copied = !fork;
  let last = chain.length ? chain[chain.length - 1].uuid : null;
  const write = (r) => fs.appendFileSync(fileOf(sessionId), `${JSON.stringify({ ...r, sessionId })}\n`);
  logged({ args });
  const out = (m) => process.stdout.write(`${JSON.stringify({ session_id: sessionId, ...m })}\n`);
  const model = 'claude-fake-1';
  const held = (f) => { try { const st = fs.lstatSync(f); return st.isSymbolicLink() ? { link: true, text: null } : { link: false, text: fs.readFileSync(f, 'utf8') }; } catch (_) { return { link: false, text: null }; } };
  const lines = (t) => (t ? t.split('\n').filter(Boolean).length : 0);
  const keep = (id) => write({ type: 'fake-checkpoint', messageId: id, files: checkpoints.get(id) });
  const touch = (f) => {
    if (tracked.has(f)) return;
    tracked.add(f);
    const then = held(f).text;
    for (const [id, files] of checkpoints) if (!(f in files)) { files[f] = then; keep(id); }
  };
  let queue = [], running = false, ended = false;
  const turn = async (m) => {
    const text = (m.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (!copied) { for (const r of chain) write(r); for (const [id] of checkpoints) keep(id); copied = true; }
    write({ type: 'user', message: { role: 'user', content: m.message.content }, uuid: m.uuid, parentUuid: last, timestamp: new Date().toISOString(), cwd: process.cwd() });
    last = m.uuid;
    out({ type: 'system', subtype: 'init', model, permissionMode: 'default', tools: [], cwd: process.cwd(), uuid: crypto.randomUUID() });
    out({ type: 'user', message: { role: 'user', content: m.message.content }, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
    if (!text.includes('nocheck')) {
      const files = {};
      for (const f of tracked) files[f] = held(f).text;
      checkpoints.set(m.uuid, files);
      keep(m.uuid);
    }
    for (const step of text.split(';').map((s) => s.trim().split(/\s+/))) {
      if (step[0] === 'write' && step[1]) { const f = path.join(process.cwd(), step[1]); touch(f); fs.writeFileSync(f, `${step[2] || ''}\n`); }
      if (step[0] === 'rm' && step[1]) { const f = path.join(process.cwd(), step[1]); touch(f); try { fs.unlinkSync(f); } catch (_) { /* gone */ } }
      if (step[0] === 'slow') await new Promise((r) => setTimeout(r, 1500));
    }
    const msgId = `msg_fake_${crypto.randomUUID().slice(0, 8)}`;
    const reply = `done: ${text}`;
    const uuid = crypto.randomUUID();
    const said = { model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text: reply }] };
    out({ type: 'stream_event', event: { type: 'message_start', message: { model, id: msgId, role: 'assistant', content: [] } }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: reply } }, parent_tool_use_id: null, api_message_id: msgId });
    write({ type: 'assistant', message: said, uuid, parentUuid: last, timestamp: new Date().toISOString(), cwd: process.cwd() });
    last = uuid;
    out({ type: 'assistant', message: said, parent_tool_use_id: null, uuid });
    out({ type: 'stream_event', event: { type: 'content_block_stop', index: 0 }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { input_tokens: 10, output_tokens: 5 } }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'message_stop' }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', total_cost_usd: 0.01, usage: { input_tokens: 10, output_tokens: 5 }, num_turns: 1, result: reply, uuid: crypto.randomUUID() });
  };
  const pump = async () => {
    running = true;
    while (queue.length) await turn(queue.shift());
    running = false;
    if (ended) process.exit(0);
  };
  const rewindFiles = (req) => {
    logged({ rewind: { id: req.user_message_id, dry: req.dry_run === true } });
    const files = checkpoints.get(req.user_message_id);
    if (!files) return { canRewind: false, error: 'No file checkpoint found for this message.' };
    const changed = [];
    let insertions = 0, deletions = 0;
    for (const [f, then] of Object.entries(files)) {
      const now = held(f);
      if (!now.link && now.text === then) continue;
      changed.push({ f, then, now });
      insertions += lines(then);
      deletions += lines(now.text);
    }
    if (req.dry_run === true) return { canRewind: true, filesChanged: changed.map((c) => c.f), insertions, deletions };
    let skippedLinks = 0;
    for (const c of changed) {
      if (c.now.link) { skippedLinks++; continue; }
      if (c.then === null) fs.unlinkSync(c.f);
      else fs.writeFileSync(c.f, c.then);
    }
    return { canRewind: true, skippedLinks };
  };
  const onControl = (m) => {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    if (req.subtype === 'initialize') ok({ commands: [], models: [{ value: 'default', resolvedModel: model, displayName: 'Default', supportsEffort: true }], current_permission_mode: 'default', account: {}, claude_code_version: '2.1.346', pid: process.pid });
    else if (req.subtype === 'get_settings') ok({ effective: {}, sources: [], applied: { model, effort: 'medium' } });
    else if (req.subtype === 'rewind_files') ok(rewindFiles(req));
    else if (req.subtype === 'rename_session') { write({ type: 'custom-title', customTitle: req.title }); logged({ renamed: req.title, session: sessionId }); ok({}); }
    else ok({});
  };
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_request') onControl(m);
      else if (m.type === 'user') { queue.push(m); if (!running) pump(); }
    }
  });
  process.stdin.on('end', () => { ended = true; if (!running) process.exit(0); });
}

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const R = require(path.join(root, 'src', 'engines', 'claude', 'rewind.js'));
  const fake = path.join(tmp('claude-rewind-fake'), 'rewinding-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${rewindingProgram.toString()})();\n`);
  const config = tmp('claude-rewind-config');
  const log = path.join(tmp('claude-rewind-log'), 'log.jsonl');
  const cwd = tmp('claude-rewind-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const channels = () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_LOG: log } }];
  const records = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const proj = path.join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  const transcript = (id) => (fs.existsSync(path.join(proj, `${id}.jsonl`)) ? fs.readFileSync(path.join(proj, `${id}.jsonl`), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const typed = (id) => transcript(id).filter((r) => r.type === 'user');
  const disk = () => Object.fromEntries(fs.readdirSync(cwd).sort().map((f) => [f, fs.lstatSync(path.join(cwd, f)).isSymbolicLink() ? 'link' : fs.readFileSync(path.join(cwd, f), 'utf8')]));
  const shown = async (c) => (await c.history()).filter((x) => x.type === 'userMessage').map((x) => x.text);
  const refusal = (p) => p.then(() => 'resolved', (e) => `${e.code}: ${e.message}`);
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const store = tmp('claude-rewind-store');
  const make = (more = {}) => createEngine({ env, storageDir: store, channels, log: () => {}, checkpointDiff: null, ...more });

  /* The panel's words */
  eq([R.doneText(0), R.doneText(1).startsWith('Code rewind completed, but 1 file was skipped: the tracked path is (or became) a link'), R.doneText(2).includes('2 files were skipped'),
    R.failedText('No file checkpoint found for this message.'), R.failedText('')],
  ['Code rewind successful', true, true, 'Couldn’t rewind code: No file checkpoint found for this message.', 'Couldn’t rewind code'],
  'the lines after a rewind of the code and after one that failed are Claude Code\'s panel\'s');
  eq([R.modesOf(R.checkOf({ canRewind: true, filesChanged: ['/w/a'] })), R.modesOf(R.checkOf({ canRewind: true, filesChanged: [] })), R.modesOf(R.checkOf({ canRewind: false, error: 'x' })),
    R.checkOf({ canRewind: true, error: 'x', filesChanged: ['/w/a'] }).canRewind],
  [['both', 'code', 'conversation'], ['conversation'], ['conversation'], false],
  'as in the panel, the code can be rewound only where the dry run found a checkpoint and files that differ from it; the conversation always');

  let engine = make();
  let id = '';
  const u = [];
  try {
    eq([engine.rewindModes(), ['rewindModes', 'rewindStage', 'rewindCommit', 'rewindClear', 'forkBefore'].every((k) => engine.remoteCalls.includes(k))], [['both', 'code', 'conversation'], true],
      'the engine offers the three rewinds of the panel, and a window reaches them with their arguments through the conversation host');
    const c = await engine.createSession(cwd, {});
    id = c.id;
    const events = [];
    c.on((ev) => events.push(ev));
    await withTimeout(c.send('write a.txt alpha; write b.txt one'), 20000, 'the first message');
    await withTimeout(c.send('write a.txt beta; write c.txt gamma'), 20000, 'the second message');
    await withTimeout(c.send('write b.txt two'), 20000, 'the third message');
    u.push(...typed(id).map((r) => r.uuid));
    eq([u.length, disk()], [3, { 'a.txt': 'beta\n', 'b.txt': 'two\n', 'c.txt': 'gamma\n' }], 'three messages changed three files');

    /* Code only, in place */
    const staged = await engine.rewindStage(id, u[2], { mode: 'code' });
    const dry = records().filter((r) => r.rewind).pop();
    eq([staged, dry.rewind, disk()['b.txt']],
      [{ messageId: u[2], tracked: true, files: [{ file: 'b.txt', status: 'modified', additions: 1, deletions: 1, patch: '' }], insertions: 1, deletions: 1, modes: ['both', 'code', 'conversation'] },
        { id: u[2], dry: true }, 'two\n'],
      'staging the code asks the program for a dry run, which changes no file; without checkpoint-diff.js the files are the dry run\'s, relative to the folder');
    const shownBefore = await shown(c);
    const from = events.length;
    const done = await engine.rewindCommit(id);
    const notice = events.slice(from).find((ev) => ev.type === 'other');
    eq([done, disk(), notice && [notice.kind, notice.title, notice.detail], await shown(c), (records().filter((r) => r.rewind).pop() || {}).rewind],
      [undefined, { 'a.txt': 'beta\n', 'b.txt': 'one\n', 'c.txt': 'gamma\n' }, ['codeRewind', 'Code rewind successful', { skippedLinks: 0 }], shownBefore, { id: u[2], dry: false }],
      'committing the code puts the files back and leaves the conversation as it was: it resolves nothing, and the conversation says what the panel says after it');

    /* Nothing left to undo there now: only the conversation */
    const again = await engine.rewindStage(id, u[2], { mode: 'both' });
    eq([again.tracked, again.files, again.modes, await refusal(engine.rewindCommit(id, { mode: 'code' }))],
      [true, [], ['conversation'], 'unsupported: No edits can be undone from here.'],
      'where the files are as the checkpoint has them, only the conversation can be rewound, as the panel offers it');
    await engine.rewindClear(id);
    eq(await refusal(engine.rewindCommit(id, { mode: 'conversation' })), 'badRequest: No rewind of this conversation is staged.', 'a cleared rewind commits nothing');

    /* A rewind while a turn runs */
    await engine.rewindStage(id, u[1], { mode: 'code' });
    const slow = c.send('slow');
    await new Promise((r) => setTimeout(r, 400));
    const busy = await refusal(engine.rewindCommit(id));
    await withTimeout(slow, 20000, 'the slow message');
    eq([busy, disk()['a.txt']], ['busy: Couldn’t rewind code: Stop the turn that runs before rewinding the code.', 'beta\n'], 'the code is not rewound while a turn runs');
    await engine.rewindClear(id);
    await c.rename('Named here');
  } finally {
    await engine.dispose();
  }

  /* Code and conversation, from a window opened again: the program starts for the dry run, and a copy takes the
     original's place */
  engine = make();
  try {
    const n = records().filter((r) => r.args).length;
    const staged = await engine.rewindStage(id, u[1], { mode: 'both' });
    const start = (records().filter((r) => r.args)[n] || { args: [] }).args;
    const r = start.indexOf('--resume');
    eq([start.slice(r, r + 2), staged.files.map((f) => f.file).sort(), staged.modes, disk()['c.txt']], [['--resume', id], ['a.txt', 'c.txt'], ['both', 'code', 'conversation'], 'gamma\n'],
      'with no program running, the dry run starts the conversation\'s program without a message');
    const done = await engine.rewindCommit(id);
    eq([Object.keys(done).sort(), done.id !== id, done.cwd, disk()], [['cwd', 'id'], true, cwd, { 'a.txt': 'alpha\n', 'b.txt': 'one\n' }],
      'Code and conversation puts the files back, then resolves the id and folder of a new conversation');
    const copy = await engine.session(done.id);
    const before = await shown(copy);
    const m = records().filter((x) => x.args).length;
    await withTimeout(copy.send('write d.txt delta'), 20000, 'the copy\'s first message');
    const s = (records().filter((x) => x.args)[m] || { args: [] }).args;
    const i = s.indexOf('--resume');
    const parent = typed(id)[1].parentUuid;
    eq([before, s.slice(i, i + 7), records().some((x) => x.renamed === 'Named here' && x.session === done.id), copy.title, typed(id).length],
      [['write a.txt alpha; write b.txt one'], ['--resume', id, '--fork-session', '--session-id', done.id, '--resume-session-at', parent], true, 'Named here', 4],
      'the copy has the history before the message and goes on from the record before it, under the original\'s title; the original keeps its later messages');

    /* Conversation only: a copy, the files as they are */
    eq((await engine.rewindStage(id, u[1], { mode: 'conversation' })).forks, true, 'a stage whose commit makes a copy says so');
    const files = disk();
    const only = await engine.rewindCommit(id);
    eq([only.id !== id && only.id !== done.id, disk(), records().filter((x) => x.rewind && !x.rewind.dry).length], [true, files, 2],
      'Conversation only makes a copy and leaves the files as they are');
    await engine.rewindStage(id, u[0], { mode: 'conversation' });
    const first = await engine.rewindCommit(id);
    const fresh = await engine.session(first.id);
    eq([first.id !== id, await shown(fresh)], [true, []], 'before the first message the copy is a new conversation');
    eq(await refusal(engine.rewindStage(id, u[0], { mode: 'all' })), 'badRequest: Unknown rewind mode: all', 'a mode the panel does not have is refused');
  } finally {
    await engine.dispose();
  }

  /* No checkpoint for the message; checkpoint-diff.js's files; Fork session and rewind code, with a file now a link */
  const asked = [];
  const diff = { filesAt: async (at) => { asked.push(at); return [{ file: path.join(cwd, 'a.txt'), status: 'modified', additions: 1, deletions: 1, patch: '@@ -1 +1 @@\n-alpha\n+beta\n' }]; } };
  engine = make({ checkpointDiff: diff });
  try {
    const c = await engine.session(id);
    await withTimeout(c.send('nocheck; write a.txt beta'), 20000, 'a message without a checkpoint');
    const nc = typed(id).pop().uuid;
    const none = await engine.rewindStage(id, nc, { mode: 'both' });
    eq([none, await refusal(engine.rewindCommit(id, { mode: 'code' }))],
      [{ messageId: nc, tracked: false, files: [], insertions: 0, deletions: 0, modes: ['conversation'], forks: true, error: 'No file checkpoint found for this message.' },
        'unsupported: Couldn’t rewind code: No file checkpoint found for this message.'],
      'a message the program has no checkpoint for can have its conversation rewound only, and the stage says why');
    await engine.rewindClear(id);
    const withDiff = await engine.rewindStage(id, u[1], { mode: 'code' });
    eq([withDiff.files, asked.map((a) => [a.sessionId, a.messageUuid, a.cwd, a.configDir, path.basename(a.transcript)])],
      [[{ file: 'a.txt', status: 'modified', additions: 1, deletions: 1, patch: '@@ -1 +1 @@\n-alpha\n+beta\n' }], [[id, u[1], cwd, config, `${id}.jsonl`]]],
      'with checkpoint-diff.js the files and their patches are its own');
    await engine.rewindClear(id);
    {
      const check = { canRewind: true, error: '', filesChanged: [path.join(cwd, 'a.txt'), path.join(cwd, 'l.txt')], insertions: 9, deletions: 9 };
      const mixed = { filesAt: async () => [
        { file: path.join(cwd, 'a.txt'), status: 'modified', additions: 2, deletions: 1, patch: 'p' },
        { file: path.join(cwd, 'l.txt'), status: 'skipped', additions: 0, deletions: 0, patch: '' },
        { file: '/elsewhere/gone.txt', status: 'unknown', additions: 0, deletions: 0, patch: '' }] };
      const st = await R.stageOf(check, { cwd }, { diff: mixed });
      eq([st.files.map((f) => [f.file, f.status]), st.insertions, st.deletions],
        [[['a.txt', 'modified'], ['l.txt', 'skipped'], ['/elsewhere/gone.txt', 'unknown']], 2, 1],
        'a file the program will not write or cannot restore keeps its status, and the totals are those of the files the rewind changes');
      const dry = await R.stageOf(check, { cwd }, { diff: null });
      eq([dry.files.length, dry.insertions, dry.deletions], [2, 9, 9], 'without the checkpoints read, the files and totals are the dry run\'s');
    }

    fs.writeFileSync(path.join(cwd, 'elsewhere.txt'), 'kept\n');
    fs.unlinkSync(path.join(cwd, 'a.txt'));
    fs.symlinkSync(path.join(cwd, 'elsewhere.txt'), path.join(cwd, 'a.txt'));
    await withTimeout(c.send('write c.txt gamma'), 20000, 'a message that writes c.txt again');
    const from = typed(id).length;
    const copy = await engine.forkBefore(id, u[1], { code: true });
    eq([copy.id !== id, copy.codeRewind && copy.codeRewind.skippedLinks, copy.codeRewind && copy.codeRewind.text.startsWith('Code rewind completed, but 1 file was skipped'),
      disk(), await shown(copy), typed(id).length === from],
    [true, 1, true, { 'a.txt': 'link', 'b.txt': 'one\n', 'd.txt': 'delta\n', 'elsewhere.txt': 'kept\n' }, ['write a.txt alpha; write b.txt one'], true],
    'Fork session and rewind code puts the files back first, leaving a file that is now a link, then makes the copy; the original is not touched, and a file the copy wrote, which the original has no checkpoint of, stays');
    const plain = await engine.forkBefore(id, u[1]);
    eq([plain.id !== copy.id, plain.codeRewind, (records().filter((r) => r.rewind).pop() || {}).rewind.dry], [true, undefined, false],
      'without `code` a copy from before a message leaves the files alone');
  } finally {
    await engine.dispose();
  }

  /* A copy no message has reached yet has no transcript of its own: its messages and its rewinds are worked out in the
     original's, as far as the copy shows it */
  engine = make();
  try {
    const copy = await engine.forkBefore(id, u[2]);
    const own = fs.existsSync(path.join(proj, `${copy.id}.jsonl`));
    eq([own, (await engine.userMessages(copy.id)).map((m) => m.messageId), await refusal(engine.rewindStage(copy.id, u[1]))],
      [false, [u[0], u[1]], 'notFound: This conversation has no transcript yet.'],
      'before its first message the copy lists the original\'s messages it shows, and a rewind that names no mode still needs its own transcript');
    eq([await engine.rewindStage(copy.id, u[1], { mode: 'conversation' }), await refusal(engine.rewindStage(copy.id, u[2], { mode: 'conversation' }))],
      [{ messageId: u[1], tracked: false, files: [], conversationOnly: true, forks: true }, 'notFound: That message is not in the conversation\'s transcript.'],
      'Conversation only is staged for a message the copy shows, and not for one after where it was made');
    const n = records().filter((r) => r.args).length;
    const both = await engine.rewindStage(copy.id, u[1], { mode: 'both' });
    const start = (records().filter((r) => r.args)[n] || { args: [] }).args;
    const r = start.indexOf('--resume');
    eq([both.messageId, both.forks, both.modes.includes('conversation'), (records().filter((x) => x.rewind).pop() || {}).rewind, start.slice(r, r + 2), start.includes('--fork-session'),
      fs.existsSync(path.join(proj, `${copy.id}.jsonl`))],
    [u[1], true, true, { id: u[1], dry: true }, ['--resume', id], false, false],
    'Code and conversation is staged with a dry run of the original\'s program, which has the checkpoints; the copy does not start');
    const done = await engine.rewindCommit(copy.id, { mode: 'conversation' });
    const next = await engine.session(done.id);
    const src = next.forkSource();
    eq([done.id !== copy.id && done.id !== id, src && src.id, src && src.before, await shown(next)], [true, id, u[1], ['write a.txt alpha; write b.txt one']],
      'committing it makes a copy of the original from before the message, as the copy showed it');
  } finally {
    await engine.dispose();
  }
};
