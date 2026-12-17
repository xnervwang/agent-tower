// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tail of a Claude Code conversation's copy (src/engines/claude/fork.js, index.js copyOf, rewindCommit): its last
 * record keeps the time of the copy, as Claude Code's panel writes it, while the reply that record ends shows the time
 * it had in the original and how long it took then (reply-figures.js times, history.js); and the copy a rewind makes
 * to take the original's place comes back with what the copy says of itself (copiedFrom, copyNotice). Against a
 * stand-in program (tailProgram below), with made-up ids.
 */
const fs = require('fs');
const path = require('path');

/*
 * The stand-in. Each message gets a reply that echoes it; the n-th message of the session (from 0) is written to the
 * transcript at BASE + n minutes and its reply two seconds later, so a reply took 2s, long before any copy is made.
 * --resume goes on in the session's transcript. rewind_files answers as Claude Code 2.1.346 does when the files differ
 * from the message's checkpoint: a dry run lists a.txt in the program's folder, a rewind puts nothing back and skips no
 * link. Each start and rewind_files is logged to FAKE_LOG.
 */
function tailProgram() {
  const fs = require('fs');
  const path = require('path');
  const crypto = require('crypto');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const resume = opt('--resume');
  const sessionId = resume || opt('--session-id');
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(dir, { recursive: true });
  const fileOf = (sid) => path.join(dir, `${sid}.jsonl`);
  const read = (sid) => { try { return fs.readFileSync(fileOf(sid), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (_) { return []; } };
  const logged = (o) => { if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, `${JSON.stringify({ pid: process.pid, ...o })}\n`); };
  const whole = resume ? read(resume) : [];
  const chain = whole.filter((r) => r.type === 'user' || r.type === 'assistant');
  let last = chain.length ? chain[chain.length - 1].uuid : null;
  let typedSoFar = whole.filter((r) => r.type === 'user').length;
  const BASE = Date.parse('2026-12-01T09:00:00.000Z');
  const write = (r) => fs.appendFileSync(fileOf(sessionId), `${JSON.stringify({ ...r, sessionId })}\n`);
  logged({ args, session: sessionId });
  const out = (m) => process.stdout.write(`${JSON.stringify({ session_id: sessionId, ...m })}\n`);
  const model = 'claude-fake-1';
  let queue = [], running = false, ended = false;
  const turn = async (m) => {
    const text = (m.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    const sent = BASE + typedSoFar * 60000;
    typedSoFar += 1;
    write({ type: 'user', message: { role: 'user', content: m.message.content }, uuid: m.uuid, parentUuid: last, timestamp: new Date(sent).toISOString(), cwd: process.cwd() });
    last = m.uuid;
    out({ type: 'system', subtype: 'init', model, permissionMode: 'default', tools: [], cwd: process.cwd(), uuid: crypto.randomUUID() });
    out({ type: 'user', message: { role: 'user', content: m.message.content }, parent_tool_use_id: null, uuid: m.uuid, isReplay: true });
    const msgId = `msg_fake_${crypto.randomUUID().slice(0, 8)}`;
    const reply = `said: ${text}`;
    const uuid = crypto.randomUUID();
    const said = { model, id: msgId, type: 'message', role: 'assistant', content: [{ type: 'text', text: reply }] };
    out({ type: 'stream_event', event: { type: 'message_start', message: { model, id: msgId, role: 'assistant', content: [] } }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, parent_tool_use_id: null, api_message_id: msgId });
    out({ type: 'stream_event', event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: reply } }, parent_tool_use_id: null, api_message_id: msgId });
    write({ type: 'assistant', message: said, uuid, parentUuid: last, timestamp: new Date(sent + 2000).toISOString(), cwd: process.cwd() });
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
  const onControl = (m) => {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    if (req.subtype === 'initialize') ok({ commands: [], models: [{ value: 'default', resolvedModel: model, displayName: 'Default', supportsEffort: true }], current_permission_mode: 'default', account: {}, claude_code_version: '2.1.346', pid: process.pid });
    else if (req.subtype === 'get_settings') ok({ effective: {}, sources: [], applied: { model, effort: 'medium' } });
    else if (req.subtype === 'rewind_files') {
      logged({ rewind: { id: req.user_message_id, dry: req.dry_run === true }, session: sessionId });
      ok(req.dry_run === true ? { canRewind: true, filesChanged: [path.join(process.cwd(), 'a.txt')], insertions: 1, deletions: 1 } : { canRewind: true, skippedLinks: 0 });
    } else ok({});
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
  const RF = require(path.join(root, 'src', 'engines', 'claude', 'reply-figures.js'));
  const F = require(path.join(root, 'src', 'engines', 'claude', 'fork.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-7e7e-4f8f-9a9a-${String(n).padStart(12, '0')}`;
  const readLines = (file) => fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const turnsOf = (recs) => recs.filter((r) => r.type === 'user' || r.type === 'assistant');
  /* The figures items the chat page makes of a replay: when each reply ended and how long its turn took. */
  const tails = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => Date.parse('2026-12-14T12:00:00.000Z')).items
    .filter((it) => it.kind === 'figures').map((it) => [new Date(it.at).toISOString(), it.durationMs]);

  /* ---------- the store keeps a copy's times beside the replies' figures ---------- */
  {
    const dir = path.join(tmp('copy-tail-store'), RF.DIR);
    const store = RF.create({ dir });
    const A = ID(1), B = ID(2), C = ID(3);
    store.keep(A, { id: ID(11), costUsd: 0.2, turnCostUsd: 0.1 });
    const plain = JSON.parse(fs.readFileSync(store.fileOf(A), 'utf8'));
    eq(Object.keys(plain), ['v', 'replies'], 'a conversation that is no copy has a file of figures as before, with no times');
    const T1 = Date.parse('2026-12-01T09:00:02.000Z');
    eq([store.copy(A, B, new Map([[ID(11), ID(21)]]), new Map([[ID(21), T1]])), [...store.of([B]).entries()]],
      [true, [[ID(21), { contextUsed: null, contextWindow: null, costUsd: 0.2, turnCostUsd: 0.1, at: T1 }]]],
      'a copy keeps the figures of the reply it copied and the time its stamped record had in the original, under the copy\'s uuid');
    store.keep(B, { id: ID(21), costUsd: 0.3, turnCostUsd: 0.1 });
    store.keep(B, { id: ID(22), costUsd: 0.4, turnCostUsd: 0.1 });
    eq([store.of([B]).get(ID(21)).at, store.of([B]).get(ID(21)).costUsd, 'at' in store.of([B]).get(ID(22))], [T1, 0.3, false],
      'keeping figures for the copy\'s replies later leaves the times it keeps as they are');
    const later = Date.parse('2026-12-14T10:00:00.000Z');
    eq([store.copy(B, C, new Map([[ID(21), ID(31)], [ID(22), ID(32)]]), new Map([[ID(31), later]])), store.of([C]).get(ID(31)).at],
      [true, T1], 'a copy of a copy takes the time the copy kept for a record, not the time of the first copy its transcript has');
    const D = ID(4);
    eq([store.copy(ID(9), D, new Map([[ID(91), ID(41)]]), new Map([[ID(41), T1]])), [...store.of([D]).entries()]],
      [true, [[ID(41), { contextUsed: null, contextWindow: null, costUsd: null, turnCostUsd: null, at: T1 }]]],
      'a copy of a reply with no figures kept still keeps its time, with no figures');
    eq(RF.read(store.fileOf(D)), [], 'and no row of figures');
  }

  /* ---------- the copy hands back the time its stamped record had ---------- */
  const SID = 'e1e1e1e1-0000-4000-8000-000000000000';
  const u = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const at = (s) => `2026-12-01T09:00:${String(s).padStart(2, '0')}.000Z`;
  const typed = (n, parent, text, s) => ({ type: 'user', uuid: u(n), parentUuid: parent ? u(parent) : null, timestamp: at(s), cwd: '/w', sessionId: SID, message: { role: 'user', content: [{ type: 'text', text }] } });
  const said = (n, parent, text, s) => ({ type: 'assistant', uuid: u(n), parentUuid: u(parent), timestamp: at(s), cwd: '/w', sessionId: SID,
    message: { model: 'claude-x', id: `m${n}`, role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 } } });
  const NOW = Date.parse('2026-12-02T10:00:00.000Z');
  {
    const config = tmp('copy-tail-fork');
    const proj = path.join(config, 'projects', 'p');
    fs.mkdirSync(proj, { recursive: true });
    const file = path.join(proj, `${SID}.jsonl`);
    fs.writeFileSync(file, `${[typed(1, 0, 'ONE', 1), said(2, 1, 'one', 3), typed(3, 2, 'TWO', 10), said(4, 3, 'two', 12)].map((r) => JSON.stringify(r)).join('\n')}\n`);
    const whole = await F.writeCopy({ file, configDir: config, sourceId: SID, title: 'x', now: () => NOW });
    const recs = turnsOf(readLines(whole.file));
    const leaf = recs[recs.length - 1];
    eq([leaf.timestamp, [...whole.times], leaf.uuid === whole.rows.get(u(4))], [new Date(NOW).toISOString(), [[leaf.uuid, Date.parse(at(12))]], true],
      'a copy of the whole conversation keeps the time of the copy on its last record, as the panel writes it, and hands back the time that record has in the original');
    const before = await F.writeCopy({ file, configDir: config, sourceId: SID, before: u(3), title: 'x', now: () => NOW });
    eq([...before.times], [[before.rows.get(u(2)), Date.parse(at(3))]], 'a copy from before a message hands back the time of the reply it ends with');

    /* The replay shows the copy's last reply at its own time, with the time it took */
    const shownWith = async (figures) => tails(await H.historyOf(whole.file, figures ? { figures } : {}));
    const copied = new Map([[leaf.uuid, { contextUsed: null, contextWindow: null, costUsd: null, turnCostUsd: null, at: Date.parse(at(12)) }]]);
    eq([await shownWith(null), await shownWith(copied)],
      [[[at(3), 2000], [new Date(NOW).toISOString(), NOW - Date.parse(at(10))]], [[at(3), 2000], [at(12), 2000]]],
      'without its time kept, the copy\'s last reply would end at the time of the copy and take until then; with it, the reply ends when it did and took 2s');
    const handed = [];
    await H.historyOf(whole.file, { figures: copied, onNewest: (f) => handed.push(f) });
    /* The copy's records as the conversation's own (no forkedFrom): a copy works out nothing for replies it copied. */
    const own = readLines(whole.file).map(({ forkedFrom, ...r }) => JSON.stringify(r)).join('\n');
    const costed = path.join(proj, 'costed.jsonl');
    fs.writeFileSync(costed, `${own}\n${JSON.stringify({ type: 'cost-state', sessionId: whole.id, totalCostUSD: 0.02,
      modelUsage: { 'claude-x': { inputTokens: 1000, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.002 } } })}\n`);
    await H.historyOf(costed, { figures: copied, onNewest: (f) => handed.push(f) });
    eq(handed.map((f) => f.id), [leaf.uuid], 'a reply kept only for its time counts as having no figures: the newest one\'s figures are still worked out and handed over for keeping');
  }

  /* ---------- the engine, with the stand-in ---------- */
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const fake = path.join(tmp('copy-tail-fake'), 'tail-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${tailProgram.toString()})();\n`);
  const config = tmp('copy-tail-config');
  const log = path.join(tmp('copy-tail-log'), 'log.jsonl');
  const cwd = tmp('copy-tail-cwd');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const channels = () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_LOG: log } }];
  const proj = path.join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  const transcript = (id) => (fs.existsSync(path.join(proj, `${id}.jsonl`)) ? readLines(path.join(proj, `${id}.jsonl`)) : []);
  const typedIn = (id) => transcript(id).filter((r) => r.type === 'user').map((r) => r.uuid);
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const store = tmp('copy-tail-storage');
  const engine = createEngine({ env, storageDir: store, channels, log: () => {}, checkpointDiff: null });
  const BASE = Date.parse('2026-12-01T09:00:00.000Z');
  const iso = (ms) => new Date(ms).toISOString();
  /* What the copy's page shows under its replies, and the time its transcript's last record has. */
  const tailOf = async (id) => {
    const c = await engine.session(id);
    const recs = turnsOf(transcript(id));
    return { shown: tails(await c.history()), last: Date.parse(recs[recs.length - 1].timestamp) };
  };
  /* Whether `copiedFrom` names `from` and maps each of its records to a record of copy `to`. */
  const namesRecords = (r, from, to) => {
    const theirs = new Set(transcript(from).map((x) => x.uuid).filter(Boolean));
    const mine = new Set(transcript(to).map((x) => x.uuid).filter(Boolean));
    const pairs = Object.entries((r.copiedFrom && r.copiedFrom.records) || {});
    return r.copiedFrom.sessionId === from && pairs.length > 0 && pairs.every(([a, b]) => theirs.has(a) && mine.has(b));
  };
  try {
    const startedAt = Date.now();
    const orig = await engine.createSession(cwd, {});
    for (const m of ['ONE', 'TWO']) await withTimeout(orig.send(m), 20000, `the message ${m}`);
    const u2 = typedIn(orig.id);
    eq(tails(await orig.history()), [[iso(BASE + 2000), 2000], [iso(BASE + 62000), 2000]], 'the original\'s two replies each took 2s');

    /* The whole conversation */
    const whole = await engine.forkSession(orig.id);
    const w = await tailOf(whole.id);
    eq([w.shown, w.last >= startedAt], [[[iso(BASE + 2000), 2000], [iso(BASE + 62000), 2000]], true],
      'a copy of the whole conversation shows its last reply at the time it had and with the 2s it took, while its transcript\'s last record has the time of the copy');
    const again = await engine.forkSession(whole.id);
    eq((await tailOf(again.id)).shown, w.shown, 'so does a copy of that copy, whose last record has the time of the first copy in the copy it was made from');

    /* Rewind session to here (the conversation only), then the code and the conversation */
    await engine.rewindStage(orig.id, u2[1], { mode: 'conversation' });
    const only = await engine.rewindCommit(orig.id);
    const o = await tailOf(only.id);
    eq([namesRecords(only, orig.id, only.id), 'copyNotice' in only, o.shown, o.last >= startedAt], [true, false, [[iso(BASE + 2000), 2000]], true],
      'Rewind session to here resolves the copy with what it says of the original\'s records, and the copy shows its last reply at its own time with its own 2s');
    const staged = await engine.rewindStage(orig.id, u2[1], { mode: 'both' });
    const both = await engine.rewindCommit(orig.id);
    const b = await tailOf(both.id);
    eq([staged.modes.includes('both'), namesRecords(both, orig.id, both.id), Object.keys(both).filter((k) => k !== 'id' && k !== 'cwd'), b.shown],
      [true, true, ['copiedFrom'], [[iso(BASE + 2000), 2000]]],
      'the code and the conversation resolves the copy\'s id and folder with its copiedFrom, and its copy shows its last reply at its own time');

    /* A copy whose plan could not be copied says so, rewound into place too */
    const real = F.writeCopy;
    F.writeCopy = async (opts) => { const r = await real(opts); return r && { ...r, notice: F.NO_PLAN }; };
    let noted;
    try {
      await engine.rewindStage(orig.id, u2[1], { mode: 'conversation' });
      noted = await engine.rewindCommit(orig.id);
    } finally { F.writeCopy = real; }
    eq([noted.copyNotice, noted.copiedFrom.sessionId], [F.NO_PLAN, orig.id], 'a rewind\'s copy whose plan could not be copied resolves with what the panel says then');
  } finally {
    await engine.dispose();
  }
};
