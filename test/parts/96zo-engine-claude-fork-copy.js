// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A copy of a Claude Code conversation written as Claude Code's panel writes one (src/engines/claude/fork.js), and the
 * engine's copies made that way (index.js forkSession, forkBefore, rewindCommit): the copy has a transcript and file
 * checkpoints of its own from the start, so its program resumes it, and a rewind of its code puts back only what its
 * own messages changed; a copy of the whole conversation is refused while a turn runs. The engine runs against a
 * stand-in program (checkpointingProgram below) that keeps checkpoints as Claude Code 2.1.346 does, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/*
 * The stand-in. A message is a list of steps separated by ';': `write <file> <word>` writes the word and a newline to
 * the file in the program's folder, making its folder, `wait <ms>` waits that long, and anything else does nothing. Each message and its reply go to
 * the transcript of the session it resumes (--resume) or starts (--session-id), with their uuids and parents and the
 * entry point of a `claude -p` run, as Claude Code 2.1.346 writes them; it knows no --fork-session. Checkpoints are kept
 * as 2.1.346 keeps them: before a message's steps, a file-history-snapshot record of the message with a backup of each
 * file tracked so far (a new version where the file changed since its last one), and when a step first touches a file,
 * a file-history-delta record that adds its backup (none for a file that is not there) to the message's snapshot; the
 * backups are files in the Claude Code folder's file-history/<session>/. A program started again reads the snapshots
 * and deltas of its transcript and the backups of its session. rewind_files puts back the files of the message's
 * snapshot, and those first tracked after it as they were before that, as 2.1.346 does; a dry run says which, with
 * absolute paths and the lines it would add and remove. Each start and rewind_files is logged to FAKE_LOG with the
 * session.
 */
function checkpointingProgram() {
  const fs = require('fs');
  const path = require('path');
  const crypto = require('crypto');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sessionId = opt('--resume') || opt('--session-id');
  const config = process.env.CLAUDE_CONFIG_DIR;
  const dir = path.join(config, 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const fileOf = (sid) => path.join(dir, `${sid}.jsonl`);
  const read = (sid) => { try { return fs.readFileSync(fileOf(sid), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  const logged = (o) => { if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, `${JSON.stringify({ pid: process.pid, session: sessionId, ...o })}\n`); };
  logged({ args });
  const whole = opt('--resume') ? read(sessionId) : [];
  const turns = whole.filter((r) => r.type === 'user' || r.type === 'assistant');
  let last = turns.length ? turns[turns.length - 1].uuid : null;
  const snaps = new Map();
  for (const r of whole) {
    if (r.type === 'file-history-snapshot') snaps.set(r.messageId, { ...r.snapshot.trackedFileBackups });
    if (r.type === 'file-history-delta' && snaps.has(r.snapshotMessageId)) snaps.get(r.snapshotMessageId)[r.trackingPath] = r.backup;
  }
  const versions = new Map();
  for (const s of snaps.values()) for (const [p, b] of Object.entries(s)) { const v = versions.get(p); if (!v || b.version > v.version) versions.set(p, { version: b.version, name: b.backupFileName }); }
  const backups = path.join(config, 'file-history', sessionId);
  const abs = (p) => path.join(process.cwd(), p);
  const held = (p) => { try { const st = fs.lstatSync(abs(p)); return st.isSymbolicLink() ? { link: true, text: null } : { link: false, text: fs.readFileSync(abs(p), 'utf8') }; } catch (_) { return { link: false, text: null }; } };
  const backupText = (name) => (name ? fs.readFileSync(path.join(backups, name), 'utf8') : null);
  const backup = (p) => {
    const now = held(p).text;
    const v = versions.get(p);
    if (v && backupText(v.name) === now) return { backupFileName: v.name, version: v.version, backupTime: new Date().toISOString() };
    const version = v ? v.version + 1 : 1;
    let name = null;
    if (now !== null) {
      name = `${crypto.createHash('sha256').update(p).digest('hex').slice(0, 16)}@v${version}`;
      fs.mkdirSync(backups, { recursive: true });
      fs.writeFileSync(path.join(backups, name), now);
    }
    versions.set(p, { version, name });
    return { backupFileName: name, version, backupTime: new Date().toISOString() };
  };
  const write = (r) => fs.appendFileSync(fileOf(sessionId), `${JSON.stringify({ ...r, sessionId })}\n`);
  const out = (m) => process.stdout.write(`${JSON.stringify({ session_id: sessionId, ...m })}\n`);
  const model = 'claude-fake-1';
  const lines = (t) => (t ? t.split('\n').filter(Boolean).length : 0);
  let queue = [], running = false, ended = false;
  const turn = async (m) => {
    const text = (m.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    const now = () => new Date().toISOString();
    write({ type: 'user', message: { role: 'user', content: m.message.content }, uuid: m.uuid, parentUuid: last, timestamp: now(), cwd: process.cwd(), entrypoint: 'sdk-cli' });
    last = m.uuid;
    out({ type: 'system', subtype: 'init', model, permissionMode: 'default', tools: [], cwd: process.cwd(), uuid: crypto.randomUUID() });
    out({ type: 'user', message: { role: 'user', content: m.message.content }, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
    const said = crypto.randomUUID();
    const files = {};
    for (const p of versions.keys()) files[p] = backup(p);
    snaps.set(m.uuid, files);
    write({ type: 'file-history-snapshot', messageId: m.uuid, snapshot: { messageId: m.uuid, trackedFileBackups: files, timestamp: now() }, isSnapshotUpdate: false });
    for (const step of text.split(';').map((s) => s.trim().split(/\s+/))) {
      if (step[0] === 'wait') { await new Promise((r) => setTimeout(r, Number(step[1]) || 0)); continue; }
      if (step[0] !== 'write' || !step[1]) continue;
      if (!versions.has(step[1])) {
        const b = backup(step[1]);
        files[step[1]] = b;
        write({ type: 'file-history-delta', messageId: said, snapshotMessageId: m.uuid, trackingPath: step[1], backup: b });
      }
      fs.mkdirSync(path.dirname(abs(step[1])), { recursive: true });
      fs.writeFileSync(abs(step[1]), `${step[2] || ''}\n`);
    }
    const msgId = `msg_fake_${crypto.randomUUID().slice(0, 8)}`;
    const reply = `done: ${text}`;
    const message = { model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text: reply }] };
    out({ type: 'stream_event', event: { type: 'message_start', message: { model, id: msgId, role: 'assistant', content: [] } }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: reply } }, parent_tool_use_id: null, api_message_id: msgId });
    write({ type: 'assistant', message, uuid: said, parentUuid: last, timestamp: now(), cwd: process.cwd(), entrypoint: 'sdk-cli' });
    last = said;
    out({ type: 'assistant', message, parent_tool_use_id: null, uuid: said });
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
    const ids = [...snaps.keys()];
    const at = ids.indexOf(req.user_message_id);
    if (at < 0) return { canRewind: false, error: 'No file checkpoint found for this message.' };
    const target = { ...snaps.get(req.user_message_id) };
    for (const id of ids.slice(at + 1)) for (const [p, b] of Object.entries(snaps.get(id))) if (!(p in target)) target[p] = b;
    const changed = [];
    let insertions = 0, deletions = 0;
    try {
      for (const [p, b] of Object.entries(target)) {
        const then = backupText(b.backupFileName);
        const now = held(p);
        if (!now.link && now.text === then) continue;
        changed.push({ p, then, now });
        insertions += lines(then);
        deletions += lines(now.text);
      }
    } catch (e) { return { canRewind: false, error: `A backup is missing: ${e.message}` }; }
    if (req.dry_run === true) return { canRewind: true, filesChanged: changed.map((c) => abs(c.p)), insertions, deletions };
    let skippedLinks = 0;
    for (const c of changed) {
      if (c.now.link) { skippedLinks++; continue; }
      if (c.then === null) fs.unlinkSync(abs(c.p));
      else { fs.mkdirSync(path.dirname(abs(c.p)), { recursive: true }); fs.writeFileSync(abs(c.p), c.then); }
    }
    return { canRewind: true, skippedLinks };
  };
  const onControl = (m) => {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    if (req.subtype === 'initialize') ok({ commands: [], models: [{ value: 'default', resolvedModel: model, displayName: 'Default', supportsEffort: true }], current_permission_mode: 'default', account: {}, claude_code_version: '2.1.346', pid: process.pid });
    else if (req.subtype === 'get_settings') ok({ effective: {}, sources: [], applied: { model, effort: 'medium' } });
    else if (req.subtype === 'rewind_files') ok(rewindFiles(req));
    else if (req.subtype === 'rename_session') { write({ type: 'custom-title', customTitle: req.title }); ok({}); }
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
  const F = require(path.join(root, 'src', 'engines', 'claude', 'fork.js'));
  const figuresStore = require(path.join(root, 'src', 'engines', 'claude', 'reply-figures.js'));
  const read = (file) => fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const SID = 'c0c0c0c0-0000-4000-8000-000000000000';
  const u = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const at = (s) => `2026-12-01T09:00:${String(s).padStart(2, '0')}.000Z`;
  const W = '/w/project';
  const typed = (n, parent, text, s, extra = {}) => ({ type: 'user', uuid: u(n), parentUuid: parent ? u(parent) : null, timestamp: at(s), cwd: W, sessionId: SID, message: { role: 'user', content: [{ type: 'text', text }] }, ...extra });
  const said = (n, parent, content, s, extra = {}) => ({ type: 'assistant', uuid: u(n), parentUuid: u(parent), timestamp: at(s), cwd: W, sessionId: SID,
    message: { model: 'claude-x', id: `m${n}`, role: 'assistant', content: typeof content === 'string' ? [{ type: 'text', text: content }] : content }, ...extra });
  const stopped = (n, parent, s) => ({ type: 'system', subtype: 'stop_hook_summary', uuid: u(n), parentUuid: u(parent), timestamp: at(s), cwd: W, sessionId: SID });
  const backupOf = (name, version) => ({ backupFileName: name, version, backupTime: at(0) });
  const A1 = `${'a'.repeat(16)}@v1`, A2 = `${'a'.repeat(16)}@v2`, C1 = `${'c'.repeat(16)}@v1`;
  /* A conversation of three messages in Claude Code folder `config`: ONE edits a.txt, TWO creates b.txt and, as a later
     record's delta can, adds c.txt to ONE's snapshot; a stop hook's record follows each reply. */
  const conversation = (config) => {
    const proj = path.join(config, 'projects', 'p');
    fs.mkdirSync(proj, { recursive: true });
    const own = path.join(config, 'file-history', SID);
    fs.mkdirSync(own, { recursive: true });
    fs.writeFileSync(path.join(own, A1), 'a-before\n');
    fs.writeFileSync(path.join(own, A2), 'a-after\n');
    fs.writeFileSync(path.join(own, C1), 'c-before\n');
    const file = path.join(proj, `${SID}.jsonl`);
    const records = [
      { type: 'api-request-route', provider: 'bedrock', credential: 'cloud', sessionId: SID },
      typed(1, 0, 'ONE', 1),
      { type: 'file-history-snapshot', messageId: u(1), snapshot: { messageId: u(1), trackedFileBackups: {}, timestamp: at(1) }, isSnapshotUpdate: false },
      said(2, 1, 'one', 2),
      { type: 'file-history-delta', messageId: u(2), snapshotMessageId: u(1), trackingPath: 'a.txt', backup: backupOf(A1, 1) },
      stopped(3, 2, 3),
      typed(4, 3, 'TWO', 4),
      { type: 'file-history-snapshot', messageId: u(4), snapshot: { messageId: u(4), trackedFileBackups: { 'a.txt': backupOf(A2, 2) }, timestamp: at(4) }, isSnapshotUpdate: false },
      said(5, 4, 'two', 5),
      { type: 'file-history-delta', messageId: u(5), snapshotMessageId: u(4), trackingPath: 'b.txt', backup: backupOf(null, 1) },
      { type: 'file-history-delta', messageId: u(5), snapshotMessageId: u(1), trackingPath: 'c.txt', backup: backupOf(C1, 1) },
      stopped(6, 5, 6),
      typed(7, 6, 'THREE', 7),
      said(8, 7, 'three', 8),
      { type: 'ai-title', aiTitle: 'Counting things', sessionId: SID },
      { type: 'summary', leafUuid: u(2), summary: 'Up to one' },
    ];
    fs.writeFileSync(file, `${records.map((r) => JSON.stringify(r)).join('\n')}\n`);
    return file;
  };
  const NOW = Date.parse('2026-12-02T10:00:00.000Z');
  const now = () => NOW;
  const turnsOf = (recs) => recs.filter((r) => r.type === 'user' || r.type === 'assistant' || r.type === 'system' || r.type === 'attachment');

  /* From before a message: the records up to the last reply above it, their checkpoints, the title and the summary */
  {
    const config = tmp('fork-copy-before');
    const file = conversation(config);
    const w = await F.writeCopy({ file, configDir: config, sourceId: SID, before: u(4), at: u(3), title: 'Counting things', now });
    const recs = read(w.file);
    const turns = turnsOf(recs);
    const snaps = recs.filter((r) => r.type === 'file-history-snapshot');
    const one = turns[0], reply = turns[1];
    eq([path.dirname(w.file), turns.map((r) => r.forkedFrom.messageUuid), [one.parentUuid, reply.parentUuid === one.uuid], turns.every((r) => r.sessionId === w.id && ![u(1), u(2)].includes(r.uuid)),
      [one.timestamp, reply.timestamp], [...w.rows].map(([a, b]) => [a, b === turns.find((r) => r.forkedFrom.messageUuid === a).uuid])],
    [path.dirname(file), [u(1), u(2)], [null, true], true, [at(1), new Date(NOW).toISOString()], [[u(1), true], [u(2), true]]],
    'a copy from before a message holds the records up to the last reply above it, not the stop hook\'s record between, each under a new uuid joined to the one before it; its last record has the time of the copy');
    const linked = (name) => { try { return fs.statSync(path.join(config, 'file-history', w.id, name)).ino === fs.statSync(path.join(config, 'file-history', SID, name)).ino; } catch (_) { return false; } };
    eq([snaps.map((s) => [s.messageId === one.uuid, s.snapshot.messageId === one.uuid, Object.keys(s.snapshot.trackedFileBackups)]), linked(A1), fs.existsSync(path.join(config, 'file-history', w.id, A2)), fs.existsSync(path.join(config, 'file-history', w.id, C1))],
      [[[true, true, ['a.txt']]], true, false, false],
      'the copied message keeps its snapshot under its new uuid, with the delta of its own reply folded in and the one a later record added taken out, and the backup it names is linked into the copy\'s folder');
    eq([recs[0], recs.filter((r) => r.type === 'summary').map((r) => [r.leafUuid === reply.uuid, r.summary]), recs.filter((r) => r.type === 'ai-title' || r.type === 'custom-title')],
      [{ type: 'api-request-route', provider: 'bedrock', credential: 'cloud', sessionId: w.id }, [[true, 'Up to one']], [{ type: 'ai-title', sessionId: w.id, aiTitle: 'Counting things (fork)' }]],
      'the copy keeps the original\'s request route and the summary of its last record, and is titled after the original with " (fork)"');
    const first = await F.writeCopy({ file, configDir: config, sourceId: SID, before: u(1), at: '', title: 'x', now });
    eq(first, null, 'from before the first message there is nothing to copy');
  }

  /* The whole conversation, and one that takes the original's place */
  {
    const config = tmp('fork-copy-whole');
    const file = conversation(config);
    const w = await F.writeCopy({ file, configDir: config, sourceId: SID, title: 'Named here', custom: true, now });
    const recs = read(w.file);
    const turns = turnsOf(recs);
    const backups = Object.fromEntries(recs.filter((r) => r.type === 'file-history-snapshot').map((s) => [turns.find((r) => r.uuid === s.messageId).forkedFrom.messageUuid, Object.keys(s.snapshot.trackedFileBackups).sort()]));
    eq([turns.map((r) => r.forkedFrom.messageUuid), backups, recs.filter((r) => r.type === 'custom-title').map((r) => r.customTitle), recs.some((r) => r.type === 'summary')],
      [[u(1), u(2), u(3), u(4), u(5), u(6), u(7), u(8)], { [u(1)]: ['a.txt', 'c.txt'], [u(4)]: ['a.txt', 'b.txt'] }, ['Named here (fork)'], false],
      'a copy of the whole conversation holds it to its last reply, each snapshot with the deltas of the records it holds; a title the user gave stays one, with " (fork)"');
    const kept = await F.writeCopy({ file, configDir: config, sourceId: SID, before: u(7), title: 'Named here', custom: true, takesPlace: true, now });
    eq(read(kept.file).filter((r) => r.type === 'custom-title').map((r) => r.customTitle), ['Named here'], 'a copy that takes the original\'s place keeps its title as it is');
  }

  /* An assistant message split into records, and a tool result off the chain */
  {
    const config = tmp('fork-copy-split');
    const proj = path.join(config, 'projects', 'p');
    fs.mkdirSync(proj, { recursive: true });
    const file = path.join(proj, `${SID}.jsonl`);
    const call = (n, parent, id, s) => said(n, parent, [{ type: 'tool_use', id, name: 'Read', input: {} }], s, { message: { model: 'claude-x', id: 'mX', role: 'assistant', content: [{ type: 'tool_use', id, name: 'Read', input: {} }] } });
    const result = (n, parent, id, s, extra = {}) => typed(n, parent, '', s, { message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] }, ...extra });
    fs.writeFileSync(file, `${[typed(1, 0, 'Read both', 1), call(2, 1, 't1', 2), call(3, 2, 't2', 3), result(4, 3, 't2', 4), result(5, 2, 't1', 5, { sourceToolAssistantUUID: u(2) }), said(6, 4, 'Both read.', 6)]
      .map((r) => JSON.stringify(r)).join('\n')}\n`);
    const w = await F.writeCopy({ file, configDir: config, sourceId: SID, title: 'Read both', now });
    const turns = turnsOf(read(w.file));
    const answer = turns.find((r) => r.forkedFrom.messageUuid === u(5));
    eq([turns.map((r) => r.forkedFrom.messageUuid), answer && answer.parentUuid === w.rows.get(u(2))], [[u(1), u(2), u(3), u(5), u(4), u(6)], true],
      'the tool result that answers one part of a split assistant message comes with it, joined to the part it answers');
  }

  /* The plan and the session's scheduled tasks */
  {
    const config = tmp('fork-copy-plan');
    const proj = path.join(config, 'projects', 'p');
    fs.mkdirSync(proj, { recursive: true });
    fs.mkdirSync(path.join(config, 'plans'), { recursive: true });
    fs.writeFileSync(path.join(config, 'plans', 'calm-river-delta.md'), '# The plan\n');
    const file = path.join(proj, `${SID}.jsonl`);
    const slug = { slug: 'calm-river-delta' };
    const records = [typed(1, 0, 'Remind me', 1, slug), said(2, 1, [{ type: 'tool_use', id: 'tc1', name: 'CronCreate', input: {} }], 2, slug),
      typed(3, 2, '', 3, { ...slug, toolUseResult: { id: 'cron-1' }, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tc1', content: 'scheduled' }] } }), said(4, 3, 'Scheduled.', 4, slug)];
    fs.writeFileSync(file, `${records.map((r) => JSON.stringify(r)).join('\n')}\n`);
    const w = await F.writeCopy({ file, configDir: config, sourceId: SID, title: 'Remind me', now });
    const recs = turnsOf(read(w.file));
    const names = [...new Set(recs.filter((r) => r.type !== 'attachment').map((r) => r.slug))];
    const carry = recs[recs.length - 1];
    eq([names.length, names[0] !== 'calm-river-delta' && /^[a-z0-9]+(-[a-z0-9]+)+$/.test(names[0]), fs.readFileSync(path.join(config, 'plans', `${names[0]}.md`), 'utf8'),
      carry.type, carry.attachment, carry.parentUuid === w.rows.get(u(4))],
    [1, true, '# The plan\n', 'attachment', { type: 'session_cron_carry', tasks: [], ended: ['cron-1'] }, true],
    'a copy has its plan under a plan name of its own, the plan file copied, and the session\'s scheduled tasks end in it');
    const kept = await F.writeCopy({ file, configDir: config, sourceId: SID, title: 'Remind me', takesPlace: true, now });
    const keptRecs = turnsOf(read(kept.file));
    eq([[...new Set(keptRecs.map((r) => r.slug))], keptRecs.some((r) => r.type === 'attachment')], [['calm-river-delta'], false],
      'a copy that takes the original\'s place keeps its plan name and its scheduled tasks');
    eq([w.notice, kept.notice], ['', ''], 'a copied plan, or one kept, leaves nothing to say');
    fs.unlinkSync(path.join(config, 'plans', 'calm-river-delta.md'));
    const none = await F.writeCopy({ file, configDir: config, sourceId: SID, title: 'Remind me', now });
    eq([turnsOf(read(none.file)).filter((r) => r.type !== 'attachment').some((r) => 'slug' in r), none.notice], [false, ''],
      'without its plan file the copy has no plan name, and nothing is said when no record named a plan');
    const planned = path.join(proj, `${SID}.jsonl`);
    fs.appendFileSync(planned, `${JSON.stringify(typed(5, 4, '', 5, { ...slug, toolUseResult: { filePath: path.join(config, 'plans', 'calm-river-delta.md'), plan: '# The plan' },
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tp1', content: 'plan written' }] } }))}\n`);
    const lost = await F.writeCopy({ file: planned, configDir: config, sourceId: SID, title: 'Remind me', now });
    eq(lost.notice, F.NO_PLAN, 'when a record says there was a plan and its file is gone, the copy says the plan was not copied');
  }

  /* The engine, with the stand-in */
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const fake = path.join(tmp('claude-fork-copy-fake'), 'checkpointing-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${checkpointingProgram.toString()})();\n`);
  const config = tmp('claude-fork-copy-config');
  const log = path.join(tmp('claude-fork-copy-log'), 'log.jsonl');
  const cwd = tmp('claude-fork-copy-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const channels = () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_LOG: log } }];
  const records = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
  const proj = path.join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  const transcript = (id) => (fs.existsSync(path.join(proj, `${id}.jsonl`)) ? read(path.join(proj, `${id}.jsonl`)) : []);
  const typedIn = (id) => transcript(id).filter((r) => r.type === 'user').map((r) => r.uuid);
  const put = (f, text) => { fs.mkdirSync(path.dirname(path.join(cwd, f)), { recursive: true }); fs.writeFileSync(path.join(cwd, f), text); };
  const disk = (f) => (fs.existsSync(path.join(cwd, f)) ? fs.readFileSync(path.join(cwd, f), 'utf8') : null);
  const shown = async (c) => (await c.history()).filter((x) => x.type === 'userMessage').map((x) => x.text);
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const store = tmp('claude-fork-copy-store');
  const make = (more = {}) => createEngine({ env, storageDir: store, channels, log: () => {}, checkpointDiff: null, ...more });
  const ONE = 'write README.md v2', TWO = 'write notes/x.txt hello', THREE = 'just talk';
  put('README.md', 'v1\n');
  let engine = make();
  try {
    const orig = await engine.createSession(cwd, {});
    const heard = [];
    orig.on((ev) => heard.push(ev));
    for (const m of [ONE, TWO, THREE]) await withTimeout(orig.send(m), 20000, `the message ${m}`);
    const u3 = typedIn(orig.id);
    eq([u3.length, disk('README.md'), disk('notes/x.txt')], [3, 'v2\n', 'hello\n'], 'the original changed README.md, then made notes/x.txt, then only talked');

    /* Fork session from here at the second message, then Code only on the copy's first */
    const copy = await engine.forkBefore(orig.id, u3[1]);
    const mine = typedIn(copy.id);
    const events = [];
    copy.on((ev) => events.push(ev));
    eq([await shown(copy), copy.title, mine.length, transcript(copy.id).find((r) => r.type === 'user').forkedFrom.messageUuid, copy.copiedFrom.sessionId, copy.copiedFrom.records[u3[0]] === mine[0]],
      [[ONE], `${ONE} (fork)`, 1, u3[0], orig.id, true],
      'a copy from before the second message shows the first, under the original\'s title with " (fork)", in a transcript of its own, and says which record of the original each of its records is');
    const n = records().length;
    const heardBefore = heard.length;
    const staged = await engine.rewindStage(copy.id, mine[0], { mode: 'code' });
    const start = (records().slice(n).find((r) => r.args) || { args: [] });
    eq([staged.files.map((f) => f.file), staged.modes, start.session, start.args.includes('--resume') && start.args[start.args.indexOf('--resume') + 1], records().slice(n).filter((r) => r.rewind).map((r) => [r.session, r.rewind.dry])],
      [['README.md'], ['both', 'code', 'conversation'], copy.id, copy.id, [[copy.id, true]]],
      'staging Code only in the copy asks the copy\'s own program, from the copy\'s checkpoints: only README.md, which the copy\'s message changed, is listed');
    await engine.rewindCommit(copy.id);
    const line = events.find((ev) => ev.type === 'other' && ev.kind === 'codeRewind');
    eq([disk('README.md'), disk('notes/x.txt'), line && line.title, heard.slice(heardBefore).some((ev) => ev.type === 'other' && ev.kind === 'codeRewind'), typedIn(orig.id).length],
      ['v1\n', 'hello\n', 'Code rewind successful', false, 3],
      'Code only in the copy puts README.md back and leaves notes/x.txt, which only the original made; the panel\'s line is the copy\'s, and the original is not touched');
    put('README.md', 'v2\n');
    await withTimeout(copy.send('just one more'), 20000, 'the copy\'s first message');
    const starts = records().filter((r) => r.args && r.session === copy.id);
    eq([await shown(copy), starts.every((r) => r.args[r.args.indexOf('--resume') + 1] === copy.id && !r.args.includes('--fork-session')), typedIn(orig.id).length],
      [[ONE, 'just one more'], true, 3], 'the copy\'s next message goes on in its own transcript, resumed as it is, after its first message only');

    /* Fork session and rewind code */
    const forked = await engine.forkBefore(orig.id, u3[1], { code: true });
    eq([disk('README.md'), disk('notes/x.txt'), forked.codeRewind, await shown(forked), forked.title], ['v2\n', null, { skippedLinks: 0, text: 'Code rewind successful' }, [ONE], `${ONE} (fork)`],
      'Fork session and rewind code puts the original\'s files back as they were before the message, then makes the copy');
    put('notes/x.txt', 'hello\n');

    /* Code and conversation, in a copy */
    const whole = await engine.forkBefore(orig.id, u3[2]);
    const two = typedIn(whole.id);
    const both = await engine.rewindStage(whole.id, two[1], { mode: 'both' });
    const done = await engine.rewindCommit(whole.id);
    const back = await engine.session(done.id);
    eq([both.files.map((f) => f.file), disk('notes/x.txt'), disk('README.md'), await shown(back), back.title, transcript(done.id).find((r) => r.type === 'user').forkedFrom.sessionId],
      [['notes/x.txt'], null, 'v2\n', [ONE], `${ONE} (fork)`, whole.id],
      'Code and conversation in a copy puts back what the copy\'s second message changed and makes a copy of the copy from before it, under the copy\'s own title');
    const figures = figuresStore.read(path.join(store, figuresStore.DIR, `${whole.id}.json`)).map((r) => r[0]);
    const replies = transcript(whole.id).filter((r) => r.type === 'assistant').map((r) => r.uuid.toLowerCase());
    const hist = path.join(config, 'file-history');
    const names = fs.readdirSync(path.join(hist, whole.id));
    eq([figures.length, figures.every((x) => replies.includes(x)), names.length > 0 && names.every((x) => fs.statSync(path.join(hist, whole.id, x)).ino === fs.statSync(path.join(hist, orig.id, x)).ino)], [2, true, true],
      'a copy keeps the figures of the replies it copied, under their new uuids, and links the backups of its checkpoints');

    /* The whole conversation while a turn runs */
    const slow = orig.send('wait 1500');
    await new Promise((r) => setTimeout(r, 400));
    const refused = await engine.forkSession(orig.id).then(() => 'copied', (e) => `${e.code}: ${e.message}`);
    await withTimeout(slow, 20000, 'the slow message');
    const later = await engine.forkSession(orig.id);
    eq([refused, await shown(later), later.title], ['busy: Claude is still working. Fork the session once it has finished.', [ONE, TWO, THREE, 'wait 1500'], `${ONE} (fork)`],
      'a copy of the whole conversation is refused with the panel\'s words while a turn runs, and made once the turn has ended');
    const ids = [copy.id, forked.id, whole.id, done.id, later.id];
    await engine.dispose();
    engine = make();
    const rows = await engine.listSessions({ folders: [cwd] });
    eq(ids.map((id) => { const r = rows.find((x) => x.id === id); return r ? r.kind || 'user' : 'none'; }), ['user', 'user', 'user', 'user', 'user'],
      'in a window opened again the copies are listed as the user\'s conversations, as the original is');
  } finally {
    await engine.dispose();
  }
};
