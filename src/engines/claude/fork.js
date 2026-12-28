// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A copy of a Claude Code conversation, written the way Claude Code's panel writes one when it forks (its
 * forkSession): the copy gets a transcript of its own at once, so it is an ordinary conversation from then on, which
 * its program resumes (--resume <copy>), and rewinds work on the copy's own checkpoints.
 *
 * The copy holds the conversation's active chain from its first record up to and with the record it goes on from (the
 * last user or assistant record before the message it is made before, else the conversation's last one, or what a
 * command the program ran by itself printed after it; the last one on the branch the program goes on with, which the
 * conversation's history shows, when two processes each wrote a branch of their own), each record
 * under a new uuid and joined to the new uuid of the record before it on the chain, and saying where it came from
 * (forkedFrom). The other records an assistant message was split into, and the tool results that answer it, come with
 * it; a compaction's preserved messages come with its boundary when they lie before that record. A trailing compaction
 * boundary is left out, and the last record is stamped with the time of the copy, by which the conversation list puts
 * the copy first; the time it had is handed back, for the copy's history to show the reply at its own time.
 *
 * Each copied message keeps its file checkpoint: its snapshot, with the later records' deltas the copy holds folded in
 * and those of the records after the copy's end taken out, under the message's new uuid, and the backup files it names
 * linked (else copied) into the copy's own file-history folder. A rewind in the copy so changes only what the copy's
 * messages changed. The copies of the files the original's commands changed up to the copy's last message go with them
 * (command-changes.js inheritCopies()), as Claude Code's panel gives them to a fork.
 *
 * Also written: the title, the original's with " (fork)" after it unless the copy takes the original's place (a rewind),
 * kept as a name the user gave when the original has one, else as a generated title; the summary of the last record;
 * the original's request routes, organizations, restricted owner and session marks. The plan file is copied under a
 * plan name of the copy's own, with a plan-mode note where the copy's last plan-mode record names another plan, and the
 * session's scheduled tasks are ended in the copy; a copy that takes the original's place keeps its plan name and its
 * tasks, and the worktree it works in, which a copy keeps too when its first record is in one. Subagent transcripts
 * stay with the original, as the panel leaves them.
 *
 * The transcript is read in two passes and never as one string (readIndex() below): a transcript of any length is
 * copied, holding in memory an index of its records and the record being written.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MESSAGE_TYPES = new Set(['user', 'assistant', 'attachment', 'system', 'progress']);
/* A plan name (a record's `slug`), and the end a subagent's plan name has. */
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)+$/;
const SLUG_END = /-of-[0-9a-f-]{36}$/;
const BACKUP = /^[0-9a-f]{16}(?:[0-9a-f]{48})?@v\d+$/;
const WORKTREE = /[/\\]\.claude[/\\]worktrees[/\\]([^/\\]+)$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNRECORDED = Object.freeze({ provider: 'unrecorded', credential: 'unrecorded' });
const PLAN_COMMAND = '<command-name>/plan</command-name>';
/* What Claude Code's panel says when a copy's plan could not be copied. */
const NO_PLAN = 'Plan not copied: The new session starts without a plan file.';
const LINKED_PLANS = "Plan not copied: Claude's plans folder is a link or couldn't be checked. Make it a real folder to keep plans in forks.";
const FORK_TITLE = 'Forked session';
const PLAN_WORDS = [
  ['amber', 'brisk', 'calm', 'clear', 'early', 'fair', 'gentle', 'hazel', 'ivory', 'jade', 'keen', 'lunar', 'misty', 'noble', 'olive', 'quiet', 'rapid', 'silver', 'tidy', 'vivid', 'warm'],
  ['badger', 'cedar', 'delta', 'ember', 'falcon', 'grove', 'harbor', 'island', 'juniper', 'kestrel', 'lantern', 'meadow', 'nectar', 'orchid', 'pebble', 'quartz', 'river', 'spruce', 'thistle', 'willow'],
];

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const timeOf = (r) => new Date(r && r.timestamp).getTime();
const isTurn = (r) => r.type === 'user' || r.type === 'assistant';
/* What a command the program ran by itself (/rename, /model) printed, when it printed anything: the panel shows that as
   a reply of its own, so a copy of the whole conversation goes on to it. */
const OUTPUT = /^<(local-command-std(?:out|err))>([\s\S]*)<\/\1>$/;
const printed = (r) => {
  if (r.type !== 'system' || r.subtype !== 'local_command' || typeof r.content !== 'string') return false;
  const m = OUTPUT.exec(r.content);
  return !!m && m[2].replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '').trim() !== '';
};

/*
 * The transcript is read in two passes and never as one string, so that one of any length is copied (a string holds
 * at most about 512 MiB, which the transcript of a conversation kept for months passes) and what stays in memory is an
 * index of its records. The first pass reads the lines CHUNK bytes at a time and keeps, in file order, the records the
 * copy looks at: the system records and those of the kinds in KEPT whole, as they are few and small; each other message
 * record (a user's, an assistant's, an attachment, a progress record) as what finding the copy's chain asks of it
 * (slim()), with where its line is. The second reads back the line of each record the copy holds as it writes it. A
 * line the program writes after the first pass is not in the copy, as one written after a read of the whole file was
 * not.
 */
const CHUNK = 4 << 20;
/* Where the line of a record of the index that holds less than the record is in the transcript: [offset, bytes]. */
const LOC = Symbol('line');
/* The kinds of record besides the messages that the copy looks at. */
const KEPT = new Set(['file-history-snapshot', 'file-history-delta', 'worktree-state', 'summary', 'history-suppression', 'curious-sprout', 'hybrid-organization',
  'api-request-route', 'last-prompt', 'session-owner']);
const PLAN_TOOLS = new Set(['EnterPlanMode', 'ExitPlanMode']);
/* How much of the copy is held before it is written out. */
const WRITE_AT = 8 << 20;

/* The record on `line`, a Buffer without its line end, as the transcript read whole gives it: the object after a byte
   order mark; null for a line that is none (one cut short, a blank one). */
function recordOn(line) {
  const s = line.toString('utf8');
  const l = s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
  if (!l.trim()) return null;
  try { const r = JSON.parse(l); return isObj(r) ? r : null; } catch (_) { return null; }
}

/* Calls take(line, offset) for each line of the file open in `fh`, first to last: `line` a Buffer without its line end,
   `offset` where it starts. A line longer than a read is joined from the reads it spans. */
async function eachLine(fh, take) {
  const buf = Buffer.allocUnsafe(CHUNK);
  let pos = 0, start = 0, held = [];
  for (;;) {
    const { bytesRead } = await fh.read(buf, 0, CHUNK, pos);
    if (!bytesRead) break;
    const data = buf.subarray(0, bytesRead);
    let at = 0, nl;
    while ((nl = data.indexOf(0x0a, at)) >= 0) {
      take(held.length ? Buffer.concat([...held, data.subarray(at, nl)]) : data.subarray(at, nl), start);
      held = [];
      at = nl + 1;
      start = pos + at;
    }
    /* The buffer is read into again, so the start of a line it ends in is kept apart. */
    if (at < bytesRead) held.push(Buffer.from(data.subarray(at)));
    pos += bytesRead;
  }
  if (held.length) take(Buffer.concat(held), start);
}

/* Whether path `p` is that of a plan file, <plan name>.md, which planWasThere() looks for. */
const planNamed = (p) => { if (typeof p !== 'string') return false; const b = path.basename(p); return b.endsWith('.md') && SLUG.test(b.slice(0, -3)); };
const isCall = (b) => isObj(b) && (b.type === 'tool_use' || b.type === 'tool_result');

/*
 * What writeCopy() asks of message record `r`, whose line is `bytes` long at `offset`, until it writes the copy: its
 * place in the chain, the ids of its message and of the tools it calls and answers, a scheduled task it deletes, the
 * command it carries, the plan file it names and, of a user record, what history.js activeBranch() asks (TURN). The
 * record is read back whole from its line for the copy.
 */
function slim(r, offset, bytes, H) {
  const m = isObj(r.message) ? r.message : null;
  const a = r.type === 'attachment' && isObj(r.attachment) ? r.attachment : null;
  const res = r.type === 'user' && isObj(r.toolUseResult) ? r.toolUseResult : null;
  const s = {
    type: r.type, uuid: r.uuid, parentUuid: r.parentUuid, logicalParentUuid: r.logicalParentUuid, timestamp: r.timestamp, isSidechain: r.isSidechain, agentId: r.agentId,
    sourceToolAssistantUUID: r.sourceToolAssistantUUID, slug: r.slug,
    /* An id that is an object equals no other; an empty object, which equals none either, stands in for it. */
    message: m ? { id: m.id !== null && typeof m.id === 'object' ? {} : m.id,
      content: Array.isArray(m.content) ? m.content.filter(isCall).map((b) => (b.type === 'tool_use'
        ? { type: b.type, id: b.id, name: b.name, input: b.name === 'CronDelete' && isObj(b.input) ? { id: b.input.id } : undefined }
        : { type: b.type, tool_use_id: b.tool_use_id })) : undefined } : undefined,
    attachment: a ? { type: a.type, source_uuid: a.type === 'queued_command' ? a.source_uuid : undefined,
      ended: a.type === 'session_cron_carry' && Array.isArray(a.ended) ? a.ended.filter((x) => typeof x === 'string') : undefined,
      planFilePath: planNamed(a.planFilePath) ? a.planFilePath : undefined, planExists: a.planExists !== false, plan: a.plan === null ? null : undefined } : undefined,
    toolUseResult: res && planNamed(res.filePath) ? { filePath: res.filePath, planExists: res.planExists !== false, plan: res.plan === null ? null : undefined } : undefined,
    [LOC]: [offset, bytes],
  };
  if (r.type === 'user') s[H.TURN] = H.turnOf(r);
  return s;
}

/* The index of the transcript open in `fh` (above): the records writeCopy() looks at, in file order. */
async function indexIn(fh) {
  const H = require('./history');
  const all = [];
  await eachLine(fh, (line, offset) => {
    const r = recordOn(line);
    if (!r) return;
    const message = MESSAGE_TYPES.has(r.type) && typeof r.uuid === 'string' && r.uuid !== '';
    if (KEPT.has(r.type) || (message && r.type === 'system')) all.push(r);
    else if (message) all.push(slim(r, offset, line.length, H));
  });
  return all;
}

/* The index of transcript `file`. */
async function readIndex(file) {
  const fh = await fs.promises.open(file, 'r');
  try { return await indexIn(fh); } finally { await fh.close().catch(() => {}); }
}

/* Record `r` of the index of the transcript open in `fh`, read back whole from its line. */
async function readBack(fh, r) {
  const [offset, bytes] = r[LOC];
  const buf = Buffer.allocUnsafe(bytes);
  let got = 0;
  while (got < bytes) {
    const { bytesRead } = await fh.read(buf, got, bytes - got, offset + got);
    if (!bytesRead) break;
    got += bytesRead;
  }
  const whole = got === bytes ? recordOn(buf) : null;
  if (!whole || whole.uuid !== r.uuid) throw new Error('The transcript changed while it was copied.');
  return whole;
}

/* Returns the records in `d` that belong to the branch the program continues, which is also the branch the
   conversation's history replays (history.js activeBranch). `all` is every record of the transcript; the branch ends
   at the record that the last last-prompt record names. */
function branchKept(all, d) {
  let leaf = '';
  for (const r of all) if (r.type === 'last-prompt' && typeof r.leafUuid === 'string') leaf = r.leafUuid;
  return require('./history').activeBranch(d.map((r) => ({ r })), { leaf }).map((x) => x.r);
}

/* The records from the first one to `rec`, each the parent of the next. */
function chainOf(rec, byUuid) {
  const out = [];
  const seen = new Set();
  for (let r = rec; r;) {
    if (seen.has(r.uuid)) break;
    seen.add(r.uuid);
    out.push(r);
    const p = r.parentUuid ?? r.logicalParentUuid;
    r = p ? byUuid.get(p) : undefined;
  }
  return out.reverse();
}

/* The queued command a record carries: a voice call's, or a queued_command attachment. */
function commandOf(r) {
  if (r.type === 'system' && r.subtype === 'voice_call_talk') return isObj(r.fold) && isObj(r.fold.command) ? r.fold.command : undefined;
  const a = r.type === 'attachment' ? r.attachment : undefined;
  return isObj(a) && a.type === 'queued_command' ? a : undefined;
}
const sourceOf = (r) => { const c = commandOf(r); return c && typeof c.source_uuid === 'string' && c.source_uuid ? c.source_uuid : undefined; };
/* Where record `uuid` is in `list`, by its own uuid or the message its command was queued as; -1 when it is not. */
const indexOf = (list, uuid) => { const i = list.findIndex((r) => r.uuid === uuid); return i !== -1 ? i : list.findIndex((r) => sourceOf(r) === uuid); };
const messageIdOf = (r) => (r.type === 'assistant' && isObj(r.message) && typeof r.message.id === 'string' ? r.message.id : undefined);
/* The `field` of each `type` block of a record's content. */
const blocksOf = (r, type, field) => (isObj(r.message) && Array.isArray(r.message.content)
  ? r.message.content.filter((b) => isObj(b) && b.type === type && typeof b[field] === 'string').map((b) => b[field]) : []);
const answersTools = (r) => r.type === 'user' && !!r.parentUuid && isObj(r.message) && Array.isArray(r.message.content) && r.message.content.some((b) => isObj(b) && b.type === 'tool_result');

/*
 * `chain` with, after each assistant record, the records of the same message the chain does not have and the tool
 * results that answer it from elsewhere: those `before` holds, a Map by uuid of the records up to the copy's last.
 * `kept`, the uuids the copy has, gets theirs.
 */
function withSiblings(before, chain, kept) {
  const replies = chain.filter((r) => r.type === 'assistant');
  if (!replies.length) return chain;
  const lead = new Map();
  for (const r of replies) { const m = messageIdOf(r); if (m) lead.set(m, r); }
  const parts = new Map();
  const children = new Map();
  const caller = new Map();
  const answers = [];
  for (const r of before.values()) {
    const m = messageIdOf(r);
    if (m) {
      if (parts.has(m)) parts.get(m).push(r); else parts.set(m, [r]);
      for (const t of blocksOf(r, 'tool_use', 'id')) { const had = caller.get(t); caller.set(t, had === undefined || (had !== null && messageIdOf(had) === m) ? r : null); }
    } else if (answersTools(r)) answers.push(r);
  }
  const linked = new Set();
  const link = (p, r) => {
    if (linked.has(`${p}\n${r.uuid}`)) return;
    linked.add(`${p}\n${r.uuid}`);
    if (children.has(p)) children.get(p).push(r); else children.set(p, [r]);
  };
  const sameSide = (a, b) => (a.isSidechain ?? false) === (b.isSidechain ?? false) && a.agentId === b.agentId;
  for (const r of answers) {
    link(r.parentUuid, r);
    const src = typeof r.sourceToolAssistantUUID === 'string' && r.sourceToolAssistantUUID !== r.parentUuid ? before.get(r.sourceToolAssistantUUID) : undefined;
    if (src && sameSide(r, src)) link(src.uuid, r);
    for (const t of blocksOf(r, 'tool_result', 'tool_use_id')) { const c = caller.get(t); if (c && sameSide(r, c)) link(c.uuid, r); }
  }
  const answered = new Set();
  for (const r of chain) for (const t of blocksOf(r, 'tool_result', 'tool_use_id')) answered.add(t);
  let order;
  const rank = (r) => {
    if (!order) { order = new Map(); let n = 0; for (const k of before.keys()) order.set(k, n++); }
    return order.has(r.uuid) ? order.get(r.uuid) : Number.MAX_SAFE_INTEGER;
  };
  const when = (r) => (typeof r.timestamp === 'string' ? r.timestamp : '');
  const byTime = (a, b) => when(a).localeCompare(when(b));
  const done = new Set();
  const after = new Map();
  let added = 0;
  for (const r of replies) {
    const m = messageIdOf(r);
    if (!m || done.has(m)) continue;
    done.add(m);
    const group = parts.get(m) || [r];
    const ids = new Set(group.map((x) => x.uuid));
    const missing = group.filter((x) => !kept.has(x.uuid));
    const inside = [], outside = [], seen = new Set();
    for (const x of group) {
      for (const y of children.get(x.uuid) || []) {
        if (kept.has(y.uuid) || seen.has(y.uuid)) continue;
        seen.add(y.uuid);
        if (ids.has(y.parentUuid)) inside.push(y); else outside.push(y);
      }
    }
    if (outside.length) {
      const have = new Set(answered);
      for (const y of inside) for (const t of blocksOf(y, 'tool_result', 'tool_use_id')) have.add(t);
      outside.sort((a, b) => rank(a) - rank(b));
      for (const y of outside) {
        const ts = blocksOf(y, 'tool_result', 'tool_use_id');
        if (!ts.some((t) => { const c = caller.get(t); return !have.has(t) && !!c && ids.has(c.uuid); })) continue;
        for (const t of ts) have.add(t);
        inside.push(y);
      }
    }
    if (!missing.length && !inside.length) continue;
    missing.sort(byTime);
    inside.sort(byTime);
    const more = [...missing, ...inside];
    for (const x of more) kept.add(x.uuid);
    added += more.length;
    after.set(lead.get(m).uuid, more);
  }
  if (!added) return chain;
  const out = [];
  for (const r of chain) { out.push(r); if (after.has(r.uuid)) out.push(...after.get(r.uuid)); }
  return out;
}

/* The uuids a compaction boundary says it preserved. */
function preservedOf(r) {
  const m = r.compactMetadata;
  if (typeof m !== 'object' || m === null) return [];
  const p = 'preservedMessages' in m ? m.preservedMessages : undefined;
  const s = 'preservedSegment' in m ? m.preservedSegment : undefined;
  return [...(typeof p === 'object' && p !== null && Array.isArray(p.uuids) ? p.uuids : []),
    ...(typeof s === 'object' && s !== null ? ['headUuid' in s ? s.headUuid : undefined, 'tailUuid' in s ? s.tailUuid : undefined] : [])];
}

/* A compaction boundary's metadata with the uuids it names in the copy's, its running sends left out. */
function compactIn(r, rows) {
  const m = r.compactMetadata;
  if (r.type !== 'system' || !isObj(m)) return undefined;
  const { preservedMessages: p, preservedSegment: s, runningTurnSends: q, ...rest } = m;
  if (p === undefined && s === undefined && q === undefined) return undefined;
  const one = (v) => (typeof v === 'string' ? rows.get(v) ?? v : v);
  const each = (o, keys) => {
    if (!isObj(o)) return o;
    const c = { ...o };
    for (const k of keys) if (k in c) c[k] = Array.isArray(c[k]) ? c[k].map(one) : one(c[k]);
    return c;
  };
  return { compactMetadata: { ...rest, ...(p !== undefined ? { preservedMessages: each(p, ['anchorUuid', 'uuids', 'allUuids']) } : {}),
    ...(s !== undefined ? { preservedSegment: each(s, ['headUuid', 'anchorUuid', 'tailUuid']) } : {}) } };
}

/* The session an assistant record's model request was made in. */
function requestSessionOf(r) {
  if (r.type !== 'assistant') return undefined;
  const from = isObj(r.forkedFrom) ? r.forkedFrom.sessionId : undefined;
  return [r.requestSessionId, from, r.sessionId].find((v) => typeof v === 'string');
}

/* Folds a delta into the snapshot it names, in `snaps`. */
function fold(snaps, d) {
  const s = snaps.get(d.snapshotMessageId);
  if (s) snaps.set(d.snapshotMessageId, { ...s, snapshot: { ...s.snapshot, trackedFileBackups: { ...s.snapshot.trackedFileBackups, [d.trackingPath]: d.backup } } });
}

/* Links each backup file `snapshot` names from conversation `from`'s file-history folder into `to`'s, else copies it. */
async function linkBackups(snapshot, { configDir, from, to, seen, log }) {
  for (const b of Object.values(snapshot.trackedFileBackups)) {
    const name = isObj(b) ? b.backupFileName : null;
    if (!name || seen.has(name)) continue;
    seen.add(name);
    if (typeof name !== 'string' || !BACKUP.test(name)) { log(`a copy skips the backup ${JSON.stringify(name)}: not a backup file's name`); continue; }
    const src = path.join(configDir, 'file-history', from, name);
    const dst = path.join(configDir, 'file-history', to, name);
    let st;
    try { st = await fs.promises.lstat(src); } catch (e) { log(`a copy skips the backup ${src}: ${e.code === 'ENOENT' ? 'it is not there' : e.message}`); continue; }
    if (!st.isFile()) { log(`a copy skips the backup ${src}: not a file`); continue; }
    await fs.promises.mkdir(path.dirname(dst), { recursive: true });
    try { await fs.promises.link(src, dst); } catch (e) {
      if (e.code === 'EEXIST') continue;
      if (e.code === 'ENOENT') { log(`a copy skips the backup ${src}: it is not there`); continue; }
      try { await fs.promises.copyFile(src, dst); } catch (e2) { log(`the backup ${src} could not be copied: ${e2.message}`); }
    }
  }
}

/* The ids of the session's scheduled tasks `records` made and did not make durable, and those a carry names. */
function tasksOf(records) {
  const made = new Set();
  for (const r of records) if (r.type === 'assistant' && isObj(r.message) && Array.isArray(r.message.content)) for (const b of r.message.content) if (isObj(b) && b.type === 'tool_use' && b.name === 'CronCreate') made.add(b.id);
  const ids = new Set();
  for (const r of records) {
    if (r.type === 'user' && isObj(r.message) && Array.isArray(r.message.content)) {
      const res = r.toolUseResult;
      if (isObj(res) && typeof res.id === 'string' && res.durable !== true && r.message.content.some((b) => isObj(b) && b.type === 'tool_result' && made.has(b.tool_use_id))) ids.add(res.id);
    } else if (r.type === 'attachment' && isObj(r.attachment) && r.attachment.type === 'session_cron_carry' && Array.isArray(r.attachment.tasks)) {
      for (const t of r.attachment.tasks) if (isObj(t) && typeof t.id === 'string') ids.add(t.id);
    }
  }
  return [...ids];
}

/* The ids of the scheduled tasks `records` deleted or a carry says ended. */
function endedIn(records) {
  const out = new Set();
  for (const r of records) {
    if (r.type === 'assistant' && isObj(r.message) && Array.isArray(r.message.content)) {
      for (const b of r.message.content) if (isObj(b) && b.type === 'tool_use' && b.name === 'CronDelete' && isObj(b.input) && typeof b.input.id === 'string') out.add(b.input.id);
    } else if (r.type === 'attachment' && isObj(r.attachment) && r.attachment.type === 'session_cron_carry' && Array.isArray(r.attachment.ended)) {
      for (const x of r.attachment.ended) if (typeof x === 'string') out.add(x);
    }
  }
  return out;
}
const fromElsewhere = (r) => r.remoteSourced === true || r.version === '1.0';

/*
 * What the end of a copy asks of record `rec` it has written (writeCopy): what its last records take from the one before
 * them, the scheduled tasks it makes and carries (tasksOf()), its plan-mode attachment and what inPlanMode() reads of a
 * message: the calls to plan mode's tools, the results of those `planCalls` names, and its mode. The rest is not kept,
 * as a copy can be as long as its transcript.
 */
function writtenOf(rec, planCalls) {
  const m = isObj(rec.message) ? rec.message : null;
  const a = isObj(rec.attachment) ? rec.attachment : undefined;
  const res = isObj(rec.toolUseResult) ? rec.toolUseResult : undefined;
  const task = !!res && typeof res.id === 'string' && res.durable !== true;
  const keep = (b) => isObj(b) && (b.type === 'tool_use' ? b.name === 'CronCreate' || PLAN_TOOLS.has(b.name)
    : b.type === 'tool_result' && (task || (!b.is_error && planCalls.has(b.tool_use_id))));
  const c = m ? m.content : undefined;
  return {
    type: rec.type, uuid: rec.uuid, userType: rec.userType, cwd: rec.cwd, version: rec.version, gitBranch: rec.gitBranch, entrypoint: rec.entrypoint,
    remoteSourced: rec.remoteSourced, permissionMode: rec.permissionMode, isMeta: rec.isMeta, origin: isObj(rec.origin) ? { kind: rec.origin.kind } : undefined,
    message: m ? { content: Array.isArray(c) ? c.filter(keep).map((b) => (b.type === 'tool_use' ? { type: b.type, id: b.id, name: b.name } : { type: b.type, tool_use_id: b.tool_use_id, is_error: b.is_error }))
      : typeof c === 'string' ? (c.includes(PLAN_COMMAND) ? PLAN_COMMAND : '') : undefined } : undefined,
    toolUseResult: res && { id: res.id, durable: res.durable, awaitingLeaderApproval: res.awaitingLeaderApproval },
    attachment: a && (a.type === 'plan_mode' || a.type === 'plan_mode_exit' ? a : a.type === 'session_cron_carry' ? { type: a.type, tasks: a.tasks } : { type: a.type }),
  };
}

const planPath = (configDir, slug) => path.join(configDir, 'plans', `${slug}.md`);
const isFile = async (p) => { try { return (await fs.promises.lstat(p)).isFile(); } catch (_) { return false; } };
const pickWord = (list) => list[crypto.randomInt(list.length)];
const planName = () => `${pickWord(PLAN_WORDS[0])}-${pickWord(PLAN_WORDS[1])}-${pickWord(PLAN_WORDS[1])}`;

/* Whether the last of `records` that names the plan file of plan name `slug` says it holds a plan. */
function planWasThere(records, slug) {
  for (const r of [...records].reverse()) {
    const a = r.type === 'attachment' ? r.attachment : null;
    const o = r.type === 'user' ? r.toolUseResult : a;
    if (!isObj(o)) continue;
    const p = a ? o.planFilePath : o.filePath;
    if (typeof p === 'string' && path.basename(p) === `${slug}.md`) return o.planExists !== false && o.plan !== null;
  }
  return false;
}

/* The plan file of plan name `slug` copied under a new plan name: { name }, or { notice } when it could not be copied,
   the notice '' when `records` say there was no plan to copy. */
async function copyPlan(slug, records, { configDir, log }) {
  const from = planPath(configDir, slug);
  const missed = () => ({ notice: planWasThere(records, slug) ? NO_PLAN : '' });
  let st;
  try { st = await fs.promises.lstat(from); } catch (_) { return missed(); }
  if (!st.isFile()) return missed();
  const end = (SLUG_END.exec(slug) || [''])[0];
  try {
    const dir = path.dirname(from);
    const d = await fs.promises.lstat(dir);
    if (d.isSymbolicLink() || !d.isDirectory()) { log(`the plan ${from} was not copied: its folder is a link`); return { notice: LINKED_PLANS }; }
    const data = await fs.promises.readFile(from);
    for (let i = 0; i < 5; i++) {
      const name = `${planName()}${end}`;
      try { await fs.promises.writeFile(planPath(configDir, name), data, { flag: 'wx', mode: st.mode & 0o777 }); return { name }; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    log(`the plan ${from} was not copied: no free plan name`);
  } catch (e) { log(`the plan ${from} was not copied: ${e.message}`); }
  return missed();
}

/* Whether the records end in plan mode, as the last plan-mode tool answered or the last mode the user set says;
   undefined when they do not say. */
function inPlanMode(records) {
  const answered = new Set();
  for (const r of [...records].reverse()) {
    if (!isTurn(r)) continue;
    const content = isObj(r.message) ? r.message.content : undefined;
    const res = r.type === 'user' ? r.toolUseResult : null;
    const waits = isObj(res) && res.awaitingLeaderApproval;
    for (const b of Array.isArray(content) ? [...content].reverse() : []) {
      if (isObj(b) && b.type === 'tool_result' && !b.is_error && !waits) answered.add(b.tool_use_id);
      else if (isObj(b) && b.type === 'tool_use' && answered.has(b.id)) { if (b.name === 'EnterPlanMode') return true; if (b.name === 'ExitPlanMode') return false; }
    }
    if (r.type === 'assistant') continue;
    if (r.permissionMode === 'plan' || (typeof content === 'string' && content.includes(PLAN_COMMAND))) return true;
    const human = !r.isMeta && ((isObj(r.origin) && r.origin.kind) || 'human') === 'human';
    if (r.permissionMode && human) return false;
  }
  return undefined;
}

/* The plan-mode attachment the copy ends with when its last plan-mode record names a plan other than the copy's
   plan name `slug`, saying where the copy's plan is, or that it has none; undefined when none is needed. */
async function planNote(records, slug, configDir) {
  let n = -1;
  for (let i = records.length - 1; i >= 0; i--) {
    const a = records[i].type === 'attachment' ? records[i].attachment : null;
    if (isObj(a) && (a.type === 'plan_mode' || a.type === 'plan_mode_exit')) { n = i; break; }
  }
  const o = n >= 0 ? records[n].attachment : undefined;
  if (!o || typeof o.planFilePath !== 'string' || path.basename(o.planFilePath, '.md') === slug) return undefined;
  const p = slug ? planPath(configDir, slug) : undefined;
  const there = p !== undefined && (await isFile(p));
  if (!(inPlanMode(records.slice(n)) ?? o.type === 'plan_mode')) {
    return there ? { type: 'plan_mode_exit', planFilePath: p, planExists: true } : o.type === 'plan_mode' ? { type: 'plan_mode_exit', planExists: false } : undefined;
  }
  if (o.type === 'plan_mode_exit') return undefined;
  return there ? { ...o, reminderType: 'full', planFilePath: p, planExists: true } : { type: 'plan_mode', reminderType: 'sparse', isSubAgent: false, planGoesToExitTool: true, planExists: false };
}

/* The marks of a session, folded from its curious-sprout records: who began it, or that it is mixed. */
function markOf(prev, r) {
  const { began, account, organization, isMixed } = r;
  if ([began, account, organization, isMixed].every((v) => v === undefined)) return prev ?? {};
  if ((prev && prev.isMixed) || isMixed !== undefined || typeof began !== 'string' || typeof account !== 'string' || typeof organization !== 'string' || Number.isNaN(Date.parse(began))) return { isMixed: true };
  if (!prev || prev.began === undefined) return { began, account, organization };
  if (prev.account !== account || prev.organization !== organization) return { isMixed: true };
  const d = Date.parse(prev.began) - Date.parse(began);
  return d > 0 || (d === 0 && began < prev.began) ? { ...prev, began } : prev;
}

/* The first owner record of the session that restricts it, as the copy keeps it; undefined when none does. */
function restrictedOwner(records) {
  for (const r of records) {
    if (r.type !== 'session-owner' || typeof r.accountUuid !== 'string' || !r.accountUuid || !Array.isArray(r.restricted)) continue;
    const restricted = r.restricted.filter((x) => typeof x === 'string');
    if (!restricted.length) continue;
    return { accountUuid: r.accountUuid, organizationUuid: typeof r.organizationUuid === 'string' ? r.organizationUuid : undefined, restricted,
      ...(r.via === 'login' || r.via === 'console' ? { via: r.via } : {}), ...(typeof r.workspaceId === 'string' && r.workspaceId.startsWith('wrkspc_') ? { workspaceId: r.workspaceId } : {}),
      ...(typeof r.profileAccountUuid === 'string' && r.profileAccountUuid ? { profileAccountUuid: r.profileAccountUuid } : {}) };
  }
  return undefined;
}

const inside = (p, dir) => { const rel = path.relative(dir, p); return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel); };
const samePath = (a, b) => path.resolve(a) === path.resolve(b);
const isDir = async (p) => { try { return (await fs.promises.stat(p)).isDirectory(); } catch (_) { return false; } };

/* The record before typed message `before` the copy goes on from: the first user or assistant record up its parents. */
function anchorBefore(byUuid, before) {
  const m = byUuid.get(before);
  let p = m ? m.parentUuid ?? m.logicalParentUuid : undefined;
  const seen = new Set();
  while (p && !seen.has(p)) {
    seen.add(p);
    const r = byUuid.get(p);
    if (!r) return '';
    if (isTurn(r) && r.isSidechain !== true) return r.uuid;
    p = r.parentUuid ?? r.logicalParentUuid;
  }
  return '';
}

/*
 * Writes the copy of the conversation `sourceId`, whose transcript is `file` in Claude Code folder `configDir`, next to
 * it. opts:
 *   before       the uuid of a typed message: the copy ends before it, with the last user or assistant record above it
 *   at           without `before` (or with one the transcript does not have): the uuid of the record the copy ends with
 *                ('' with neither: the conversation as it is, to its last user or assistant record, or the output
 *                of a command the program ran by itself after it, as Claude Code's panel forks at its last message)
 *   title        the original's title, '' for none; custom whether the user gave it
 *   takesPlace   the copy takes the original's place (a rewind): it keeps the title, the plan name, the scheduled
 *                tasks and the worktree
 *   now, log     for checks
 * Resolves { id, file, rows, notice, times }: the copy's id and transcript, a Map of each copied record's uuid to its
 * uuid in the copy, what Claude Code's panel says when the plan the copied records name could not be copied ('' else),
 * and a Map of the uuid in the copy of the record stamped with the time of the copy to the time it has in the original,
 * in ms (empty when that time is not one), for what shows the reply it ends (reply-figures.js); null when there is
 * nothing before the message to copy. Rejects when the transcript has no record to copy.
 */
async function writeCopy(opts) {
  const fh = await fs.promises.open(opts.file, 'r');
  try { return await copyRecords(await indexIn(fh), opts, (r) => readBack(fh, r)); } finally { await fh.close().catch(() => {}); }
}

/* writeCopy() with `all`, the records of the transcript's index (readIndex()), read(r) resolving record `r` of it whole;
   without read(), `all` holds the transcript's records whole, and the copy keeps those it has written whole too, as a
   copy was made before its transcript was read in two passes. */
async function copyRecords(all, { file, configDir, sourceId, before = '', at = '', title = '', custom = false, takesPlace = false, now = Date.now, log = () => {} }, read) {
  const messages = new Map();
  for (const r of all) if (MESSAGE_TYPES.has(r.type) && typeof r.uuid === 'string' && r.uuid) messages.set(r.uuid, r);
  const d = [...messages.values()];
  /* The newest record, as Claude Code's panel finds it, except that among records written in the same
     millisecond the one later in the file wins. The panel takes the first of them, which would leave out a reply
     written in the same millisecond as its message. A copy of the whole conversation looks only at the branch its
     history shows: the panel copies up to the last message it shows, and a branch another process wrote at the same
     time may have newer records. */
  const among = before || at ? d : branchKept(all, d);
  let latest = null;
  for (const r of among.length ? among : d) { const t = timeOf(r); if (!Number.isNaN(t) && (!latest || t >= timeOf(latest))) latest = r; }
  if (!latest) latest = d[d.length - 1];
  if (!latest) throw new Error('The conversation has no messages to copy.');
  let f = chainOf(latest, messages);
  let t = before && messages.has(before) ? anchorBefore(messages, before) : at;
  if (before && messages.has(before) && !t) return null;
  if (!t) { const last = [...f].reverse().find((r) => (isTurn(r) || printed(r)) && r.isSidechain !== true); t = last ? last.uuid : ''; }
  if (t) {
    const side = d.filter((r) => !r.isSidechain);
    const lastTurn = [...f].reverse().find(isTurn) || latest;
    const along = f.concat(side.slice(side.indexOf(lastTurn) + 1));
    const k = indexOf(along, t);
    if (k !== -1 && k < f.length) f = f.slice(0, k + 1);
    else {
      const z = (k !== -1 ? along[k] : undefined) ?? messages.get(t) ?? side[indexOf(side, t)];
      if (!z) throw new Error(`The message ${t} is not in the conversation.`);
      f = chainOf(z, messages);
    }
  }
  const end = t ? f[f.length - 1].uuid : undefined;
  let lastTurnAt = -1;
  for (let i = f.length - 1; i >= 0; i--) if (isTurn(f[i])) { lastTurnAt = i; break; }
  const boundary = f.findIndex((r, i) => i > lastTurnAt && r.type === 'system' && r.subtype === 'compact_boundary');
  if (boundary > 0) f = f.slice(0, boundary);
  const y = f[f.length - 1];
  f = withSiblings(new Map(d.slice(0, d.indexOf(y) + 1).map((r) => [r.uuid, r])), f, new Set(f.map((r) => r.uuid))).filter((r) => r !== y).concat(y);
  /* A compaction's preserved messages come with its boundary, unless they would be split by the copy's end. */
  const byUuid = new Map(d.map((r) => [r.uuid, r]));
  const kept = new Set(f.map((r) => r.uuid));
  const chained = f;
  f = [];
  for (const z of chained) {
    const meta = z.type === 'system' && z.subtype === 'compact_boundary' && isObj(z.compactMetadata) ? z.compactMetadata : null;
    const seg = meta ? meta.preservedMessages ?? meta.preservedSegment : null;
    if (!seg) { f.push(z); continue; }
    const pres = new Set(preservedOf(z));
    const later = new Set(chained.slice(chained.indexOf(z) + 1).map((r) => r.uuid));
    const split = t !== '' && [...pres].some((x) => later.has(x)) && [...pres].some((x) => !later.has(x));
    if (split) f = f.filter((r) => !pres.has(r.uuid));
    if (!kept.has(seg.anchorUuid) || seg.anchorUuid === end || split) {
      f.push({ ...z, compactMetadata: { ...meta, preservedMessages: undefined, preservedSegment: undefined } });
      continue;
    }
    for (const id of preservedOf(z)) {
      const up = [];
      for (let q = byUuid.get(id); q && !kept.has(q.uuid); q = byUuid.get(q.parentUuid)) { kept.add(q.uuid); up.push(q); }
      for (const q of up.reverse()) f.push(q);
    }
    f.push(z);
  }

  const id = crypto.randomUUID();
  const out = path.join(path.dirname(file), `${id}.jsonl`);
  const summaries = new Map();
  const snaps = new Map();
  const deltas = [];
  const routes = new Map();
  const orgs = new Set();
  let worktree = null, suppressed = false, mark;
  for (const r of all) {
    if (r.type === 'file-history-snapshot' && isObj(r.snapshot) && isObj(r.snapshot.trackedFileBackups)) snaps.set(r.messageId, r);
    else if (r.type === 'file-history-delta') deltas.push(r);
    else if (r.type === 'worktree-state' && r.sessionId === sourceId) worktree = r.worktreeSession;
    else if (r.type === 'summary' && r.leafUuid) summaries.set(r.leafUuid, r.summary);
    else if (r.type === 'history-suppression') suppressed = true;
    else if (r.type === 'curious-sprout') mark = markOf(mark, r);
    else if (r.type === 'hybrid-organization' && typeof r.organizationUuid === 'string' && ID.test(r.organizationUuid)) orgs.add(r.organizationUuid.toLowerCase());
    else if (r.type === 'api-request-route' && typeof r.provider === 'string' && typeof r.credential === 'string') routes.set(`${r.provider}:${r.credential}`, { provider: r.provider, credential: r.credential });
  }
  const summary = f.length ? summaries.get(f[f.length - 1].uuid) : undefined;
  const rows = new Map();
  for (const r of f) rows.set(r.uuid, crypto.randomUUID());
  const place = new Map();
  f.forEach((r, i) => place.set(r.uuid, i));
  /* A delta of a record after the copy's end leaves the snapshot it was added to; one of a copied record joins the
     snapshot of its message, or the last copied one before it. */
  const afterEnd = new Set(d.slice(d.indexOf(y) + 1).map((r) => r.uuid));
  for (const z of deltas) { const s = snaps.get(z.snapshotMessageId); if (s && afterEnd.has(z.messageId)) delete s.snapshot.trackedFileBackups[z.trackingPath]; }
  for (const z of deltas) {
    const i = place.get(z.messageId);
    if (i === undefined) continue;
    let to = snaps.has(z.snapshotMessageId) && (place.get(z.snapshotMessageId) ?? Infinity) <= i ? z.snapshotMessageId : undefined;
    if (to === undefined) for (let j = i; j >= 0; j--) if (snaps.has(f[j].uuid)) { to = f[j].uuid; break; }
    if (to !== undefined) fold(snaps, { ...z, snapshotMessageId: to });
  }
  const shown = f.filter((r) => r.type !== 'progress');
  if (!shown.length) throw new Error('The conversation has no messages to copy.');
  /* The calls to plan mode's tools the copy makes, whose results inPlanMode() reads (writtenOf()). */
  const planCalls = new Set();
  for (const r of f) {
    if (isObj(r.message) && Array.isArray(r.message.content)) for (const b of r.message.content) if (isObj(b) && b.type === 'tool_use' && PLAN_TOOLS.has(b.name)) planCalls.add(b.id);
  }

  let text = '';
  const line = (o) => { text += `${JSON.stringify(o)}\n`; };
  const nowIso = new Date(now()).toISOString();
  const owner = restrictedOwner(all);
  if (owner) line({ type: 'session-owner', sessionId: id, ...owner });
  for (const o of orgs) line({ type: 'hybrid-organization', sessionId: id, organizationUuid: o });
  if (suppressed) line({ type: 'history-suppression', sessionId: id, cause: 'fork_inherit', ts: nowIso });
  if (mark) line({ type: 'curious-sprout', sessionId: id, ...mark });
  for (const r of routes.size ? routes.values() : [UNRECORDED]) line({ type: 'api-request-route', ...r, sessionId: id });
  const planned = [...f].reverse().find((r) => typeof r.slug === 'string' && SLUG.test(r.slug));
  const plan = takesPlace || !planned ? { name: planned && planned.slug } : await copyPlan(planned.slug, f, { configDir, log });
  const slug = plan.name;
  const written = [];
  const linkedNames = new Set();
  /* The copy is written under its name with .part after it, which no list of conversations reads, and named once it is
     whole; a copy that fails leaves nothing. */
  const draft = `${out}.part`;
  const fh = await fs.promises.open(draft, 'wx');
  let done = false;
  try {
    const flush = async () => {
      const b = Buffer.from(text, 'utf8');
      text = '';
      for (let o = 0; o < b.length;) o += (await fh.write(b, o, b.length - o)).bytesWritten;
    };
    for (const [n, z] of shown.entries()) {
      const r = z[LOC] ? await read(z) : z;
      let parent = null;
      if (r.parentUuid) {
        let p = r.parentUuid, below = place.get(r.uuid);
        while (p) {
          const k = place.get(p);
          if (k === undefined || k >= below) break;
          if (f[k].type !== 'progress') { parent = rows.get(p) || null; break; }
          below = k;
          p = f[k].parentUuid;
        }
      }
      const i = place.get(r.uuid);
      const prev = f[i - 1];
      const via = r.type === 'user' ? r.sourceToolAssistantUUID
        : r.type === 'assistant' && prev && prev.type === 'assistant' && isObj(prev.message) && isObj(r.message) && prev.message.id === r.message.id ? prev.uuid : undefined;
      if (parent === null && r.parentUuid && via && (place.get(via) ?? Infinity) < i) parent = rows.get(via) ?? null;
      const queued = sourceOf(r) !== undefined ? rows.get(sourceOf(r)) : undefined;
      const rec = {
        ...r,
        ...(r.type === 'system' && r.subtype === 'model_refusal_fallback' ? { neutralizedByFork: true } : {}),
        ...compactIn(r, rows),
        ...(queued !== undefined && r.type === 'attachment' && r.attachment.type === 'queued_command' ? { attachment: { ...r.attachment, source_uuid: queued } } : {}),
        ...(queued !== undefined && r.type === 'system' ? { fold: { ...r.fold, command: { ...commandOf(r), source_uuid: queued } } } : {}),
        uuid: rows.get(r.uuid),
        parentUuid: parent,
        logicalParentUuid: r.logicalParentUuid == null ? r.logicalParentUuid : rows.get(r.logicalParentUuid) ?? null,
        sessionId: id,
        requestSessionId: requestSessionOf(r),
        forkedFrom: { sessionId: sourceId, messageUuid: r.uuid },
        timestamp: n === shown.length - 1 ? nowIso : r.timestamp,
        sessionKind: undefined,
        slug,
        entrypointInherited: undefined,
        nestedSession: undefined,
      };
      written.push(read ? writtenOf(rec, planCalls) : rec);
      line(rec);
      const s = snaps.get(r.uuid);
      if (s) {
        line({ ...s, messageId: rec.uuid, snapshot: { ...s.snapshot, messageId: rec.uuid } });
        await linkBackups(s.snapshot, { configDir, from: sourceId, to: id, seen: linkedNames, log });
      }
      if (text.length >= WRITE_AT) await flush();
    }
    const leaf = written[written.length - 1];
    const leafId = leaf.uuid;
    const stampedFrom = timeOf(shown[shown.length - 1]);
    /* The copies the original kept of the files its commands changed, up to the copy's last message
       (command-changes.js). */
    await require('./command-changes').inheritCopies({ configDir, from: sourceId, to: id, until: Number.isNaN(stampedFrom) || stampedFrom <= 0 ? Infinity : stampedFrom, log })
      .catch((e) => log(`the copies of the original's command changes could not be given to the copy: ${e.message}`));
    const times = new Map(Number.isNaN(stampedFrom) || stampedFrom <= 0 ? [] : [[leafId, stampedFrom]]);
    const ended = takesPlace ? endedIn(d) : null;
    const stop = tasksOf(written).filter((x) => (ended ? ended.has(x) : true));
    const tail = (attachment, extra = {}) => {
      const last = written[written.length - 1];
      const rec = { type: 'attachment', attachment, uuid: crypto.randomUUID(), parentUuid: last.uuid, timestamp: nowIso, sessionId: id, isSidechain: false,
        userType: last.userType, cwd: last.cwd, version: last.version, gitBranch: last.gitBranch, entrypoint: last.entrypoint, ...extra };
      written.push(rec);
      line(rec);
    };
    if (stop.length) {
      const carry = takesPlace ? [...written].reverse().find((r) => r.type === 'attachment' && isObj(r.attachment) && r.attachment.type === 'session_cron_carry') : undefined;
      tail({ type: 'session_cron_carry', tasks: carry && Array.isArray(carry.attachment.tasks) && !fromElsewhere(carry) ? carry.attachment.tasks : [], ended: stop });
    }
    const note = await planNote(written, slug, configDir);
    if (note) tail(note, { slug });
    if (summary) line({ type: 'summary', leafUuid: leafId, summary });
    const named = String(title || '').trim() || FORK_TITLE;
    const copyTitle = takesPlace ? named : `${named} (fork)`;
    line(custom ? { type: 'custom-title', sessionId: id, customTitle: copyTitle } : { type: 'ai-title', sessionId: id, aiTitle: copyTitle });
    const startedIn = isObj(worktree) ? worktree.preEnterOriginalCwd ?? worktree.originalCwd : undefined;
    const first = written[0];
    if ((takesPlace || WORKTREE.test(String((first && first.cwd) || ''))) && isObj(worktree) && typeof worktree.worktreePath === 'string' && typeof startedIn === 'string'
      && typeof leaf.cwd === 'string' && (samePath(leaf.cwd, worktree.worktreePath) || inside(leaf.cwd, worktree.worktreePath)) && WORKTREE.test(path.resolve(worktree.worktreePath))
      && (await isDir(worktree.worktreePath))) {
      line({ type: 'worktree-state', sessionId: id, worktreeSession: { ...worktree, sessionId: id, enteredExisting: true } });
    }
    await flush();
    await fh.close();
    await fs.promises.rename(draft, out);
    done = true;
    return { id, file: out, rows, notice: plan.notice || '', times };
  } finally {
    if (!done) {
      await fh.close().catch(() => {});
      await fs.promises.unlink(draft).catch(() => {});
    }
  }
}

module.exports = { writeCopy, copyRecords, readIndex, chainOf, withSiblings, anchorBefore, FORK_TITLE, NO_PLAN, LINKED_PLANS };
