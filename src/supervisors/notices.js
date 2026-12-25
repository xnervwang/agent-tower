// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notices a supervisor gets about the conversations it manages, worked out from the session table on each pass (the
 * texts in src/supervisors/table.js noticeText):
 *
 *   waiting    the conversation started to wait for the user (a permission, a question form, its plan's approval):
 *              its lead only
 *   question   its plan has a question for the user the lead was not given yet, a question known by its row (number
 *              and title), so that new words for it are not a new one; `answered` when one the lead was given is no
 *              longer asked: its lead only
 *   done       the first turn to end after the supervisor's latest message reached it (`started`): that supervisor only,
 *              once per message, as its file in NOTICES_DIR records (`reported`); not when the user typed in it after
 *              that message. A message its lead sent it through Agent Tower or with Claude Code's SendMessage counts as
 *              the lead's message, as one it relays does (service.js started); one another conversation sent that way,
 *              an observing supervisor's too, is no supervisor's. A later turn, started by its background work's end, a
 *              notice or a hook, is not told of.
 *              When that turn ended with an error (`failed`, heard no earlier than LATE_MS before the message reached
 *              it and no later than LATE_MS after the pass that saw the turn end), the notice quotes the error, and that
 *              failed turn counts as told, so that no `failed` notice follows for it
 *   unwoken    its background work ended, no turn has run since, and none ran within UNWOKEN_GRACE_MS, as its engine
 *              starts one to look at how the work ended; the claude --bg sessions and claude -p workers it started that
 *              ended without finishing meanwhile (`ended`, as its row's `work` and `endedWork` say, each once) are
 *              named with it: its lead only, once per such end (`unwoken` records the turn's endedAt it came after)
 *   stalled    stopped for STALL_MS with plan rows in progress, no question for the user, no background work and nothing
 *              of its own to wake it (`alarm`), timed from the stop or, for one stopped when first seen, from when it was
 *              last active, whether it was managed then or ticked later: its lead only, once per stop, counted as told
 *              once the notice is sent
 *   failed     its latest turn ended with an error (`failed`, { at, error }: a model call timed out or was refused, its
 *              credentials expired, its program exited), FAILED_MS have passed since, no turn has started since, and its
 *              plan has rows in progress; whether or not background work runs, a question for the user is asked or
 *              an alarm is set. Not while it works or waits for the user, nor once a turn's end later than LATE_MS after
 *              it is known (`endedAt`). Its lead only, once per failed turn: the told record is the failed turn's `at`,
 *              and one heard by another place no more than LATE_MS later is the same turn. Counted as told once the
 *              notice is sent; one held for its batch is dropped once a turn has started since, or the turn was told
 *   closed     once it has stopped, the top-level rows of its plan it closed (closedOf), whoever started the turn: its
 *              lead only, each row once
 *   unwatched  idle for UNWATCHED_IDLE_MS with a plan row waiting on something outside it (a build, someone, other) and
 *              nothing of its own to wake it: no background work and no `alarm`. Only for a conversation no chat page
 *              shows (`here`, `shown`), whose page checks it itself (chat/src/host/unwatched.js), and whose engine reports
 *              its background work (`work`), so that an empty list says none runs. Its lead only, each row once and again
 *              at each of the UNWATCHED_AGAIN_MS marks after that, a reminder that comes due while it is not idle that long
 *              waiting for a later pass; the fourth notice is the last. A row's schedule ends once something wakes the
 *              conversation, the row stops waiting outside, or it is no longer the same row (number and title)
 *   long       working in one turn for LONG_TURN_MS while its plan's rows, their states and its brief's status text stay
 *              as they were (planSig, not the file's modification time alone), with a plan to compare. Timed from the
 *              pass that first counted it working in this stretch of work, which ends with the turn or with a wait for
 *              the user; for one already working when this place first saw it, from the record another place kept of
 *              that stretch, or else from that first pass. Its lead only, once and again at each of the
 *              LONG_TURN_AGAIN_MS marks after the first notice while the same stretch works on with the same plan, the
 *              fourth notice the last; a change of the plan starts the count again from that change. Counted as told
 *              once the notice is sent; one held for its batch is dropped once the stretch has ended or the plan changed
 *   limit      it and another conversation sent each other as many messages in ten minutes as Agent Tower allows, and
 *              the next one was refused, the pair's first refusal in that time (src/messages.js limitNotices): the
 *              lead of either conversation is told of each refusal record once, while the record is less than
 *              LIMIT_FRESH_MS old; a supervisor that leads both is told once
 *   overlap    it and another conversation of the same git repository changed the same files, as src/supervisors/
 *              overlap.js finds once a turn of either ends (`tree`: both changed files in one working tree within the
 *              hour; `branch`: their branches, in two working trees, changed the same paths). The lead of either is
 *              told, a lead of both in one line, with the other's lead named or said to be none; each pair's files
 *              once, and later only the files it was not told of, as its file in OVERLAPS_DIR records once the notice
 *              is sent; a pair not told of or seen overlapping for OVERLAP_KEEP_MS is told again in full. Turn ends
 *              are read only while this place sends the notices of a supervisor with a conversation on its list. What
 *              overlaps now, told or not, is written after each pass for the marks of the Supervisor panel and the
 *              graphs (overlap-marks.js), when it changed
 *
 * A change of state counts once it has held for STABLE_MS, since a queued or relayed message starts the next turn right
 * away. A notice whose delivery is `uncertain` counts as sent (src/supervisors/service.js), as it may have reached the
 * supervisor; and each supervisor's file in NOTICES_DIR is read again whenever another place has written it, so that
 * the window and the conversation host, which take turns at sending, do not tell again what the other told. rebase()
 * makes the next pass a first one, for a place that stops sending while another does. A turn that starts and ends between two passes is never seen working: a newer `endedAt` than the last pass had,
 * later than the last pass that counted the conversation working or running background work, for one that does not
 * work now, says it ran, and counts as that turn's end, as Codex's own extension tells of each turn's end
 * (turn/completed) whenever it came. A conversation first seen on
 * a pass sends nothing. A supervisor gets at most one notice per GAP_MS, most changes waiting longer (notice-batch.js), which
 * gathers what changed meanwhile, and only while it is open in a window (`open`) and `actsFor(supervisor)` says this
 * place sends its notices. A notice the supervisor does not take, as while it waits on its own approval card, keeps its
 * changes for the next one. A question or wait given to one supervisor is not given to another one: GIVEN_FILE records
 * which supervisor was given each, and each supervisor's file in NOTICES_DIR what it was told, so that a restart does
 * not tell it again.
 *
 * Windows of every build read and write a supervisor's file in NOTICES_DIR. The earliest read only `asked`, `stalled`,
 * `closed`, `ended` and `unwatched` from it, take a question as told when its words are in `asked`, and write the file
 * back with what they read. So the file keeps `asked` as the questions' words, and what those builds would lose, the
 * questions' rows, `limits`, `reported` and `unwoken`, is also kept in the supervisor's file in NOTICES_MORE_DIR. A
 * conversation's rows there count while its words are the ones in the first file; the times there count beside the
 * first file's, the later of the two winning. Builds that know NOTICES_MORE_DIR write that file with only the fields
 * they know, so the record of a long turn (`long`) is kept in the first file's `unwatched`, under TURN_KEY and the
 * conversation's key, which is no conversation's key: every build reads `unwatched` and writes it back whole, changing
 * only the entries of the conversations it manages. The record of a failed turn told (`failed`, { at }) is kept there
 * too, under FAILED_KEY and the conversation's key.
 *
 * deps:
 *   dir                the folder of the supervisors' table
 *   sessions()         the session table: [{ key, title, activity, running, waitingFor, lastActiveAt, endedAt, plan, open,
 *                      work }], `activity` one of working, background, waiting, stopped; `endedAt` when its latest turn
 *                      ended as far as this place knows, 0 when it does not; `plan` the plan file, `open` whether a window
 *                      shows the conversation; `work`, optional, the background jobs it started as its engine reports
 *                      them, [{ key, running, why }], `why` saying how one that is no longer running ended without
 *                      finishing ("claude --bg session "<title>" stopped before it finished"), '' when it finished;
 *                      `endedWork`, optional, more of those that ended without finishing, as the places that run the
 *                      conversation heard of them (src/supervisors/turn-ends.js): the conversation host, from its events
 *                      or its state file, and the windows, from their chat pages' events or their attention files;
 *                      `failed`, optional, { at, error } when its latest turn ended with an error, as the same places
 *                      heard it (turn-ends.js createFailedTurns)
 *   actsFor(key)       whether this place sends supervisor `key`'s notices
 *   started(key)       { s, at }: the supervisor whose message reached the conversation last and when, or '': one it
 *                      relayed, or, for its lead, one it sent through Agent Tower or with SendMessage
 *   send(key, text)    -> Promise<boolean>: the notice reached the supervisor
 *   graceMs            optional: UNWOKEN_GRACE_MS in its place
 *   failedMs           optional: FAILED_MS in its place
 *   batchMs            optional: the length of a batch in place of the one notice-batch.js batchOf() reads
 *   limits()           optional: the refusal records of conversation pairs at their message limit, as
 *                      src/messages.js limitNotices gives them, [{ id, a, b, at, n, until, from, titles }], the keys
 *                      as src/messages.js names conversations
 *   overlaps           optional: the reader of the files each conversation changed (overlap.js create()), one made here
 *                      when not given; the session table's `cwd` names each conversation's folder
 *   now(), log(line)
 *
 * No editor API here: the tests and the conversation host load this file directly.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../files');
const table = require('./table');
const leads = require('./leads');
const keys = require('./keys');
const supervisorLine = require('../supervisor-line');
const noticeBatch = require('./notice-batch');
const overlap = require('./overlap');
const overlapMarks = require('./overlap-marks');

const NOTICES_DIR = 'steward-notices';
/* What each supervisor was told of conversations changing the same files: { <pair>: { at, files: { <side>: [path] } } },
   `at` when it was last told or seen to overlap with nothing new (renewed at most every OVERLAP_RENEW_MS), the record
   dropped once OVERLAP_KEEP_MS has passed since. A file of its own, which windows of earlier builds neither read nor
   write back. */
const OVERLAPS_DIR = 'steward-overlaps';
const OVERLAP_KEEP_MS = 24 * 3600000;
const OVERLAP_RENEW_MS = 3600000;
const NOTICES_MORE_DIR = 'steward-notices-more';
const GIVEN_FILE = 'steward-questions.json';
const GIVEN_KEEP_MS = 24 * 3600000;
const GAP_MS = 60000;
const STABLE_MS = 2000;
const STALL_MS = 20 * 60000;
/* How long a conversation whose background work ended has to start a turn of its own before its lead is told; a window
   test shortens it with AGENT_TOWER_CHAT_TEST_UNWOKEN_GRACE_MS, read only beside AGENT_TOWER_CHAT_TEST_CONTROL. */
const UNWOKEN_GRACE_MS = 5 * 60000;
/* How long before a supervisor's message a turn's end may be stamped and still be the turn that message started: the
   two clocks are a pass apart. */
const LATE_MS = 5000;
const graceOf = (deps) => {
  if (Number.isFinite(deps.graceMs)) return deps.graceMs;
  const n = process.env.AGENT_TOWER_CHAT_TEST_CONTROL ? Number(process.env.AGENT_TOWER_CHAT_TEST_UNWOKEN_GRACE_MS) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : UNWOKEN_GRACE_MS;
};
/* How long a conversation whose turn ended with an error has to start another before its lead is told, the time a
   retry of its own or the user's next message usually takes; a window test shortens it with
   AGENT_TOWER_CHAT_TEST_FAILED_GRACE_MS, read only beside AGENT_TOWER_CHAT_TEST_CONTROL. The record of the failed turn
   told is kept in `unwatched` under FAILED_KEY and the conversation's key. */
const FAILED_MS = 2 * 60000;
const FAILED_KEY = 'failed\n';
const failedMsOf = (deps) => {
  if (Number.isFinite(deps.failedMs)) return deps.failedMs;
  const n = process.env.AGENT_TOWER_CHAT_TEST_CONTROL ? Number(process.env.AGENT_TOWER_CHAT_TEST_FAILED_GRACE_MS) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : FAILED_MS;
};
/* The failed turn session-table row `c` names ({ at, error }), or null. */
const failedOf = (c) => {
  const f = c && c.failed;
  return f && typeof f === 'object' && Number(f.at) > 0 && typeof f.error === 'string' && f.error ? { at: Number(f.at), error: f.error } : null;
};
const MAX_DOING = 2;
const MAX_ROWS = 5;
const MAX_ASK = 300;
const REPLY_LINES = 3;
/* How much of the command, file or question a waiting conversation names a notice quotes. */
const MAX_WAIT_WORDS = 200;
const BUSY = new Set(['working', 'background']);
/* The states of a closed plan row, how far back a lead's first look reaches for rows closed before it, and how many
   ended jobs of a conversation the told record keeps. */
const CLOSED_STATES = new Set(['done', 'dropped']);
const CLOSED_LOOK_MS = 60000;
const MAX_ENDED = 50;
/* A plan row waiting on something outside the conversation, as its chat page checks it (chat/src/host/unwatched.js). */
const WAITING_OUTSIDE = new Set(['build', 'other', 'someone']);
const UNWATCHED_IDLE_MS = 30 * 60000;
const UNWATCHED_AGAIN_MS = Object.freeze([60, 120, 240].map((m) => m * 60000));
/* A turn working this long with its plan unchanged is told to its lead, and again at the same marks as an unwatched row;
   its record is kept in `unwatched` under TURN_KEY and the conversation's key. A record another place began counts as
   the stretch of work this place saw begin when it began no more than LONG_TURN_SLACK_MS before, the two places' passes
   coming at different moments. */
const LONG_TURN_MS = 30 * 60000;
const LONG_TURN_AGAIN_MS = UNWATCHED_AGAIN_MS;
const LONG_TURN_SLACK_MS = 2 * 60000;
const TURN_KEY = 'turn\n';
const MAX_WAIT_ROWS = 5;
const MAX_WAIT_NOTE = 300;
/* How long the leads are still told of a pair's refusal: the ten minutes its refusal record is kept. */
const LIMIT_FRESH_MS = 10 * 60000;
const STATE_WORDS = { working: 'working', background: 'its turn ended; background work runs', waiting: 'waiting for the user', stopped: 'idle' };

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '...' : t; };
const kidsOf = (n) => (n && Array.isArray(n.children) ? n.children : []);

/* What a plan says, for the notices: rows in progress (`doing`, titles; `rows`, { num, title }), questions for the user
   (`asks`, their words; `askRows`, "<num>\n<words>" each; `askIds`, "<num>\n<title>" each, what tells one question from
   another), the keys open rows wait on (`awaits`), its rows waiting on something outside it (`outside`, { num, title,
   waitingOn, note }) and its brief. */
function planOf(file) { return planFrom(file ? readJson(file) : null); }

/* planOf for a plan already parsed (`d`, null when there is none or it does not parse). */
function planFrom(d) {
  const out = { doing: [], rows: [], asks: [], askRows: [], askIds: [], awaits: new Set(), outside: [], brief: null };
  if (!d || typeof d !== 'object') return out;
  const walk = (nodes, prefix) => (Array.isArray(nodes) ? nodes : []).forEach((n, i) => {
    if (!n || typeof n !== 'object') return;
    const num = (prefix ? prefix + '.' : '') + (i + 1), title = String(n.title || '');
    if (n.state === 'doing') {
      if (out.doing.length < MAX_DOING) out.doing.push(title);
      if (out.rows.length < MAX_ROWS) out.rows.push({ num, title });
    }
    if (n.waitingOn === 'user' && (n.state === 'waiting' || n.state === 'discussing')) {
      const words = clip(n.question || title, MAX_ASK);
      out.asks.push(words);
      out.askRows.push(num + '\n' + words);
      out.askIds.push(num + '\n' + title);
    }
    if (n.state === 'waiting' && WAITING_OUTSIDE.has(n.waitingOn) && out.outside.length < MAX_WAIT_ROWS) {
      out.outside.push({ num, title: clip(title, 120), waitingOn: n.waitingOn, note: clip(n.note, MAX_WAIT_NOTE) });
    }
    if (n.state === 'waiting' && n.waitingOn === 'session' && n.awaits && typeof n.awaits.session === 'string') {
      const k = keys.managedId(n.awaits.session);
      if (k) out.awaits.add(k);
    }
    walk(kidsOf(n), num);
  });
  walk(d.nodes, '');
  const b = d.brief && typeof d.brief === 'object' ? d.brief : null;
  if (b && b.status && typeof b.status === 'object') {
    const status = {};
    for (const k of ['doing', 'progress', 'next']) if (typeof b.status[k] === 'string' && b.status[k].trim()) status[k] = clip(b.status[k], 200);
    if (Object.keys(status).length) out.brief = { status, at: Date.parse(b.statusAt) || 0 };
  }
  return out;
}

/* What the long-turn notice compares of a plan already parsed (`d`): a digest of each row's number, title and state
   and of its brief's status text (doing, progress, next); '' when there is no plan. */
function planSig(d) {
  if (!d || typeof d !== 'object') return '';
  const rows = [];
  const walk = (nodes, prefix) => (Array.isArray(nodes) ? nodes : []).forEach((n, i) => {
    if (!n || typeof n !== 'object') return;
    const num = (prefix ? prefix + '.' : '') + (i + 1);
    rows.push([num, String(n.title || ''), String(n.state || '')]);
    walk(kidsOf(n), num);
  });
  walk(d.nodes, '');
  const b = d.brief && typeof d.brief === 'object' && d.brief.status && typeof d.brief.status === 'object' ? d.brief.status : {};
  const status = ['doing', 'progress', 'next'].map((k) => (typeof b[k] === 'string' ? b[k] : ''));
  return crypto.createHash('sha256').update(JSON.stringify([rows, status]), 'utf8').digest('hex').slice(0, 16);
}

/* The reply file beside the plan, when it is of a turn that ended at `since` or later: `lines`, the first lines the
   agent wrote in that turn (its `turn`, or `reply` for a file written before `turn` was kept), and `turnAt`, when that
   turn began (0 when not known). null when there is none. */
function turnReplyOf(file, since) {
  const d = file ? readJson(file.replace(/\.json$/, '.reply.json')) : null;
  if (!d || typeof d !== 'object' || !(Number(d.at) >= Math.floor(since / 1000) * 1000)) return null;
  const text = typeof d.turn === 'string' ? d.turn : typeof d.reply === 'string' ? d.reply : '';
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, REPLY_LINES).map((l) => clip(l, 200));
  return { lines, turnAt: typeof d.turn === 'string' ? Number(d.turnAt) || 0 : 0 };
}
/* The first lines of the reply the agent wrote in its latest turn, when that ended at `since` or later. */
const replyOf = (file, since) => { const r = turnReplyOf(file, since); return r ? r.lines : []; };

/* The user's own message that started the conversation's latest turn, { text, at }, when it came after `after`: the last
   of the reply file's `said`, unless that is a supervisor's message. null when there is none, or the reply file is not
   of a turn that ended at `since` or later. */
function typedOf(file, since, after) {
  const d = file ? readJson(file.replace(/\.json$/, '.reply.json')) : null;
  if (!d || typeof d !== 'object' || !Array.isArray(d.said) || !(Number(d.at) >= Math.floor(since / 1000) * 1000)) return null;
  const last = d.said[d.said.length - 1];
  const text = last && typeof last.text === 'string' ? last.text : '';
  if (!text.trim() || supervisorLine.senderOf(text) || !(Number(last.at) > after)) return null;
  return { text, at: Number(last.at) };
}

const oneLine = (v, n = MAX_WAIT_WORDS) => { const t = String(v || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
/* What a notice says conversation `key` waits on: for a Claude Code conversation the call it asks to approve with its
   command, file or address, the question it asked or its plan; for another agent's, what the user answers in its
   window, where a message does not reach it meanwhile. '' when it says nothing. */
function waitingWords(key, w) {
  if (!w || !w.kind || w.kind === 'heldMessage') return '';
  if (keys.isClaude(key)) {
    if (w.kind === 'permission') return `the user's answer to a permission prompt for ${w.tool || 'a tool'}${w.input ? `: ${oneLine(w.input)}` : ''}`;
    if (w.kind === 'question') return `an answer to a question it asked the user${w.text ? `: ${oneLine(w.text)}` : ''}`;
    if (w.kind === 'plan') return 'the user\'s approval of its plan';
    if (w.kind === 'choice') return 'the user\'s answer to a dialog';
    return '';
  }
  const what = w.kind === 'permission' ? `the user to approve ${w.tool || 'a tool'} in its window`
    : w.kind === 'question' ? 'the user\'s answer to a question in its window' : 'the user in its window';
  return `${what}; only the user can answer it there, and a message from you does not reach it meanwhile`;
}

function create(deps) {
  const now = () => (deps.now ? deps.now() : Date.now());
  const say = (l) => { try { if (deps.log) deps.log(l); } catch (_) { /* not logged */ } };
  const states = new Map(), leftAt = new Map(), stoppedAt = new Map();
  const pending = new Map(), sentAt = new Map(), told = new Map(), toldAt = new Map();
  /* Each conversation's endedAt as the last pass had it, and when a pass last counted it working or running background
     work. */
  let endedSeen = new Map();
  const busyAt = new Map();
  /* The pass at which each conversation's current spell of working or background work began; a turn end stamped
     before it is a turn's that ended before that spell. */
  const busyFrom = new Map();
  /* The endedAt each conversation had as a pass first counted it running background work after its turn. */
  const bgFrom = new Map();
  /* The pass at which each conversation's current stretch of work in a turn began, counted working at every pass since
     (`at`), and whether a pass saw it begin (`seen`) or it was working already when this place first saw it. The turn's
     end or a wait for the user ends the stretch. */
  const workFrom = new Map();
  let first = true, lastPassAt = 0;
  const reachedAt = new Map();
  const overlaps = deps.overlaps || overlap.create({ now, log: deps.log });

  /* { s, at }: the supervisor whose message reached the conversation last and when; deps.started may give the key alone. */
  const startedOf = (k) => {
    let e = '';
    try { e = deps.started(k); } catch (_) { e = ''; }
    return e && typeof e === 'object' ? { s: String(e.s || ''), at: Number(e.at) || 0 } : { s: String(e || ''), at: 0 };
  };
  const toldFile = (s) => path.join(deps.dir, NOTICES_DIR, keys.fileNameOf(s) + '.json');
  const moreFile = (s) => path.join(deps.dir, NOTICES_MORE_DIR, keys.fileNameOf(s) + '.json');
  const mtimeOf = (f) => { try { return fs.statSync(f).mtimeMs; } catch (_) { return 0; } };
  const toldSig = (s) => `${mtimeOf(toldFile(s))}:${mtimeOf(moreFile(s))}`;
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  /* The questions `before` (the told record's: a question's row, "<num>\n<title>", and words, or its words alone as an
     older record kept it) that are question `i` of plan `p`. */
  const askedIs = (p, i) => (e) => (e && typeof e === 'object' ? e.row === p.askIds[i] : e === p.asks[i]);
  const askedWords = (e) => (e && typeof e === 'object' ? String(e.text || '') : String(e || ''));
  /* Each conversation's questions in the first file, or their rows from the second while the words are the same. */
  const askedOf = (first, second) => {
    const out = {};
    for (const [k, list] of Object.entries(first)) {
      const rows = second[k];
      const same = Array.isArray(list) && Array.isArray(rows) && rows.length === list.length && rows.every((e, i) => askedWords(e) === askedWords(list[i]));
      out[k] = same ? rows : list;
    }
    return out;
  };
  const later = (a, b) => { const out = { ...obj(a) }; for (const [k, v] of Object.entries(obj(b))) if (!(Number(out[k]) >= Number(v))) out[k] = v; return out; };
  /* Whether `mine` (a supervisor's told record) has conversation `k`'s failed turn heard at `when`: the one told, or one
     another place heard no more than LATE_MS after it, as the places hear a turn's end at moments apart. */
  const failedTold = (mine, k, when) => {
    const r = mine.unwatched[FAILED_KEY + k];
    return when <= (r && typeof r === 'object' ? Number(r.at) || 0 : 0) + LATE_MS;
  };
  /* "done" change `d` with the error of the failed turn row `conv` names, when that is the turn the supervisor's message
     started: heard no earlier than LATE_MS before the message reached the conversation, and no later than LATE_MS after
     the pass that saw the turn end (`madeAt`). */
  const withFailure = (d, conv) => {
    const f = d.failedAt ? null : failedOf(conv);
    if (f && f.at >= d.relay - LATE_MS && f.at <= d.madeAt + LATE_MS) Object.assign(d, { failedAt: f.at, error: f.error });
    return d;
  };
  /* What supervisor `s` was told, read again once another place has written either of its files. */
  const toldOf = (s) => {
    const m = toldSig(s);
    if (!told.has(s) || toldAt.get(s) !== m) {
      const d = readJson(toldFile(s)) || {}, more = readJson(moreFile(s)) || {};
      told.set(s, { asked: askedOf(obj(d.asked), obj(more.asked)), stalled: obj(d.stalled), closed: obj(d.closed), ended: obj(d.ended), unwatched: obj(d.unwatched),
        limits: later(d.limits, more.limits), reported: later(d.reported, more.reported), unwoken: later(d.unwoken, more.unwoken) });
      toldAt.set(s, m);
    }
    return told.get(s);
  };
  /* The second file first, so that a reader that finds the first one new finds its rows. */
  const saveTold = (s) => {
    try {
      const t = toldOf(s);
      const words = {};
      for (const [k, list] of Object.entries(t.asked)) words[k] = Array.isArray(list) ? list.map(askedWords) : list;
      fs.mkdirSync(path.join(deps.dir, NOTICES_MORE_DIR), { recursive: true });
      writeAtomic(moreFile(s), JSON.stringify({ asked: t.asked, limits: t.limits, reported: t.reported, unwoken: t.unwoken }) + '\n');
      fs.mkdirSync(path.join(deps.dir, NOTICES_DIR), { recursive: true });
      writeAtomic(toldFile(s), JSON.stringify({ ...t, asked: words }) + '\n');
      toldAt.set(s, toldSig(s));
    } catch (_) { /* told again after a restart */ }
  };
  /* What supervisor `s` was told of conversations changing the same files, read again once another place has written
     it. */
  const overlapFile = (s) => path.join(deps.dir, OVERLAPS_DIR, keys.fileNameOf(s) + '.json');
  const overlapSig = (f) => { try { const x = fs.statSync(f); return `${x.mtimeMs}:${x.size}`; } catch (_) { return ''; } };
  const overlapsKept = new Map();
  const overlapsOf = (s) => {
    const f = overlapFile(s), sig = overlapSig(f), had = overlapsKept.get(s);
    if (had && had.sig === sig) return had.d;
    const d = {};
    for (const [p, v] of Object.entries(obj(readJson(f)))) if (v && typeof v === 'object') d[p] = { at: Number(v.at) || 0, files: obj(v.files) };
    overlapsKept.set(s, { sig, d });
    return d;
  };
  const saveOverlaps = (s, d) => {
    try {
      fs.mkdirSync(path.join(deps.dir, OVERLAPS_DIR), { recursive: true });
      writeAtomic(overlapFile(s), JSON.stringify(d) + '\n');
      overlapsKept.set(s, { sig: overlapSig(overlapFile(s)), d });
    } catch (_) { /* told again */ }
  };
  /* Each plan file's last parse (`d`) and what planFrom read from it (`plan`), kept while the file's inode, size and
     modification time stay the same, as src/views.js keeps its plans: a pass reads again only the plans that changed.
     A file rewritten in place within the same millisecond to the same size is not seen as changed until it changes
     again. A file no conversation in the list names any more is let go at the start of a pass. */
  const planCache = new Map();
  const planDataOf = (file) => {
    let st = null;
    try { st = file ? fs.statSync(file) : null; } catch (_) { st = null; }
    if (!st) { if (file) planCache.delete(file); return { d: null, plan: planFrom(null), sig: '' }; }
    const had = planCache.get(file);
    if (had && had.ino === st.ino && had.size === st.size && had.mtimeMs === st.mtimeMs) return had;
    const d = readJson(file);
    const got = { ino: st.ino, size: st.size, mtimeMs: st.mtimeMs, d, plan: planFrom(d), sig: planSig(d) };
    planCache.set(file, got);
    return got;
  };
  const loadGiven = () => { const d = readJson(path.join(deps.dir, GIVEN_FILE)); return d && typeof d === 'object' ? d : {}; };
  const saveGiven = (given, at) => {
    for (const id of Object.keys(given)) {
      for (const [k, v] of Object.entries(given[id] || {})) if (!v || !(at - Number(v.at) < GIVEN_KEEP_MS)) delete given[id][k];
      if (!Object.keys(given[id] || {}).length) delete given[id];
    }
    try { writeAtomic(path.join(deps.dir, GIVEN_FILE), JSON.stringify(given) + '\n'); } catch (_) { /* given again */ }
  };

  /* Each conversation's state, with a turn's end counted once it has held for STABLE_MS. `ran` holds the conversations
     whose turn started and ended since the last pass, which counted as working then; `woke` those whose background
     work ended now and that ran a turn while the passes counted that work running, so that the work's end was not left
     unseen. */
  const settled = (list, at) => {
    const after = new Map(), ran = new Set(), ends = new Map(), woke = new Set();
    for (const c of list) {
      let was = states.get(c.key);
      let state = c.running === false ? 'stopped' : c.activity;
      const ended = Number(c.endedAt) || 0, before = endedSeen.get(c.key);
      ends.set(c.key, Math.max(ended, before || 0));
      /* A stop is timed from the turn's end: one that has not held for STABLE_MS yet keeps the conversation working until
         the next pass. Background work left running counts at once, as it does after a turn seen working. */
      if (was !== undefined && was !== 'working' && (state === 'stopped' || state === 'background') && before !== undefined && ended > before && ended > (busyAt.get(c.key) || 0)) {
        if (state === 'background' || at - ended >= STABLE_MS) ran.add(c.key);
        else { was = 'working'; leftAt.set(c.key, ended); }
      }
      if (BUSY.has(was) && !BUSY.has(state) && state !== 'waiting') {
        if (!leftAt.has(c.key)) leftAt.set(c.key, at);
        if (at - leftAt.get(c.key) < STABLE_MS) state = was;
        else leftAt.delete(c.key);
      } else leftAt.delete(c.key);
      after.set(c.key, state);
      if (BUSY.has(state)) { busyAt.set(c.key, at); if (!busyFrom.has(c.key)) busyFrom.set(c.key, at); } else busyFrom.delete(c.key);
      if (state !== 'working') workFrom.delete(c.key);
      else if (!workFrom.has(c.key)) workFrom.set(c.key, { at, seen: was !== undefined });
      if (state === 'background') { if (!bgFrom.has(c.key)) bgFrom.set(c.key, ends.get(c.key)); } else {
        if (was === 'background' && state === 'stopped' && bgFrom.has(c.key) && ends.get(c.key) > bgFrom.get(c.key)) woke.add(c.key);
        bgFrom.delete(c.key);
      }
    }
    for (const k of busyAt.keys()) if (!ends.has(k)) busyAt.delete(k);
    for (const k of busyFrom.keys()) if (!ends.has(k)) busyFrom.delete(k);
    for (const k of bgFrom.keys()) if (!ends.has(k)) bgFrom.delete(k);
    for (const k of workFrom.keys()) if (!ends.has(k)) workFrom.delete(k);
    endedSeen = ends;
    return { after, ran, woke };
  };

  /*
   * The top-level rows of conversation `k`'s plan (file `planFile`) closed, done or dropped, after `mark` ({ at, titles },
   * the told record's), whoever started the turn: { rows, upTo }, rows as { num, title, state } and upTo the mark with
   * every row closed so far accounted for. The plan stamps a close to the second, so `titles` holds the rows closed in
   * the second of mark.at already accounted for. A row closed within a row is progress inside one piece of work and is
   * not told.
   */
  const closedOf = (planFile, mark) => {
    const d = planDataOf(planFile).d;
    const seen = [];
    (Array.isArray(d && d.nodes) ? d.nodes : []).forEach((n, i) => {
      if (!n || !CLOSED_STATES.has(n.state)) return;
      const when = typeof n.closed === 'number' ? n.closed : Date.parse(n.closed) || 0, title = String(n.title || '');
      if (!when || when < mark.at || (when === mark.at && mark.titles.includes(title))) return;
      seen.push({ num: String(i + 1), title, state: n.state, at: when });
    });
    if (!seen.length) return { rows: [], upTo: mark };
    const top = Math.max(mark.at, ...seen.map((r) => r.at));
    const upTo = { at: top, titles: (top === mark.at ? mark.titles : []).concat(seen.filter((r) => r.at === top).map((r) => r.title)) };
    return { rows: seen.map(({ num, title, state }) => ({ num, title, state })), upTo };
  };

  /* One pass: works out what changed and sends the notices that are due. Resolves to the supervisors it sent to. */
  async function pass() {
    const at = now(), failedMs = failedMsOf(deps);
    const st = table.state(deps.dir), t = st.table;
    let list = [];
    try { list = (deps.sessions() || []).filter((c) => c && c.key); } catch (_) { list = []; }
    const byKey = new Map(list.map((c) => [c.key, c]));
    /* The turn ends as the last pass knew them: a job heard of now that ended before a turn this pass sees ran was seen
       by that turn. */
    const endedBefore = new Map(endedSeen), busyFromBefore = new Map(busyFrom);
    const { after, ran, woke } = settled(list, at);
    const named = new Set(list.map((c) => c.plan).filter(Boolean));
    for (const f of [...planCache.keys()]) if (!named.has(f)) planCache.delete(f);
    const plan = (k) => planDataOf((byKey.get(k) || {}).plan).plan;
    const leadOf = (k) => leads.leadNow(t, st.leads, k, leads.candidates(t, k));
    /* The end of each turn that ran, for the files its conversation changed (overlap.js), while this place sends the
       notices of a supervisor with a conversation on its list. A turn is timed from the pass that saw its spell of work
       begin, or, for one that started and ended between two passes, from the pass before. */
    if (!first && Object.keys(t).some((s) => t[s].manages.length && deps.actsFor(s))) {
      for (const c of list) {
        const was = ran.has(c.key) ? 'working' : states.get(c.key), cur = after.get(c.key);
        if (was !== 'working' || (cur !== 'stopped' && cur !== 'background')) continue;
        const from = (!ran.has(c.key) && Number(busyFromBefore.get(c.key))) || lastPassAt || at;
        try { overlaps.ended(c, { from, at }, list); } catch (e) { say(`supervisors: ${(e && e.message) || e}`); }
      }
    }
    let found = [];
    try { found = overlaps.take() || []; } catch (_) { found = []; }
    /* What overlaps now, for the marks: written only when it changed, with no git run for it. */
    if (typeof overlaps.current === 'function') {
      try {
        const now2 = overlaps.current() || [];
        const titles = {};
        for (const p of now2) for (const k of [p.a, p.b]) { const c = byKey.get(k); if (c && c.title) titles[k] = String(c.title); }
        overlapMarks.write(deps.dir, now2, { titles, now: at });
      } catch (e) { say(`supervisors: ${(e && e.message) || e}`); }
    }
    /* When each conversation stopped, followed for every one, so that one stopped before a supervisor ticked it is
       timed from its stop: from the pass that saw it stop, or, for one already stopped when this place first saw it (as
       after a reload), from when it was last active. */
    for (const [k, cur] of after) {
      const was = ran.has(k) ? 'working' : states.get(k), c = byKey.get(k);
      if (cur !== 'stopped') stoppedAt.delete(k);
      else if (BUSY.has(was)) stoppedAt.set(k, at);
      else if (!stoppedAt.has(k) && c && Number(c.lastActiveAt) > 0) stoppedAt.set(k, Number(c.lastActiveAt));
    }
    for (const k of [...stoppedAt.keys()]) if (!after.has(k)) stoppedAt.delete(k);
    let limits = [];
    try { limits = deps.limits ? (deps.limits() || []).filter((l) => l && typeof l.id === 'string' && at - Number(l.at) < LIMIT_FRESH_MS) : []; } catch (_) { limits = []; }
    for (const s of Object.keys(t)) {
      if (!deps.actsFor(s)) { pending.delete(s); continue; }
      const mine = toldOf(s);
      const out = [];
      /* The lead of either conversation of a pair at its message limit is told of each refusal record once; the record
         is marked told once the notice is sent. */
      for (const [id, v] of Object.entries(mine.limits)) if (!(at - Number(v) < LIMIT_FRESH_MS)) { delete mine.limits[id]; saveTold(s); }
      for (const l of limits) {
        const raw = [l.a, l.b], ids = raw.map((k) => keys.managedId(k));
        const i = ids.findIndex((k) => !!k && t[s].manages.includes(k) && leadOf(k) === s);
        if (i < 0 || Number(mine.limits[l.id]) === Number(l.at)) continue;
        const titles = l.titles && typeof l.titles === 'object' ? l.titles : {};
        out.push({ id: ids[i], what: 'limit', pair: l.id, at: Number(l.at), now: at, n: Number(l.n) || 0, until: Number(l.until) || 0,
          other: ids[1 - i] || raw[1 - i], title: String(titles[raw[i]] || ''), otherTitle: String(titles[raw[1 - i]] || ''), byOther: l.from === raw[1 - i] });
      }
      /* Two conversations of one repository that changed the same files: the lead of either is told of the files it was
         not told of yet for that pair, a lead of both in one line. `told` is what the record keeps once it is sent. */
      for (const f of found) {
        const ids = [f.a, f.b], mineOf = ids.map((k) => t[s].manages.includes(k) && leadOf(k) === s);
        if (!mineOf[0] && !mineOf[1]) continue;
        const i = mineOf[0] ? 0 : 1, id = ids[i], other = ids[1 - i], rec = overlapsOf(s)[f.pair];
        const toldTo = (side) => new Set(rec && Array.isArray(rec.files[side]) ? rec.files[side] : []);
        /* A pair seen overlapping again with nothing new keeps its record, renewed at most once an hour. */
        const renew = () => { if (rec && !(at - rec.at < OVERLAP_RENEW_MS)) { rec.at = at; saveOverlaps(s, overlapsOf(s)); } };
        const otherLead = mineOf[1 - i] ? '' : leadOf(other);
        const item = { id, what: 'overlap', kind: f.kind, pair: f.pair, other, otherTitle: String((byKey.get(other) || {}).title || ''), both: mineOf[1 - i],
          otherLead, otherLeadTitle: otherLead ? String((t[otherLead] && t[otherLead].title) || (byKey.get(otherLead) || {}).title || '') : '', again: !!rec, trees: f.trees };
        if (f.kind === 'branch') {
          const was = toldTo('*'), files = f.files.filter((p) => !was.has(p));
          if (files.length) out.push({ ...item, files, told: { '*': f.files } }); else renew();
          continue;
        }
        const mine = (f.files && f.files[id]) || [], theirs = (f.files && f.files[other]) || [];
        const wasMine = toldTo(id), wasTheirs = toldTo(other);
        const newMine = mine.filter((p) => !wasMine.has(p)), newTheirs = theirs.filter((p) => !wasTheirs.has(p));
        if (!newMine.length && !newTheirs.length) { renew(); continue; }
        const same = [...new Set(newMine.concat(newTheirs))].filter((p) => mine.includes(p) && theirs.includes(p)).sort();
        out.push({ ...item, mine: newMine, theirs: newTheirs, same, told: { [id]: mine, [other]: theirs } });
      }
      for (const k of t[s].manages) {
        const was = ran.has(k) ? 'working' : states.get(k), cur = after.get(k), c = byKey.get(k);
        if (!c) continue;
        const lead = leadOf(k) === s;
        if (!first && was !== undefined && was !== cur) {
          if (cur === 'waiting' && lead) out.push({ id: k, what: 'waiting' });
          else if (BUSY.has(was) && (cur === 'stopped' || cur === 'background') && (was === 'working' || cur === 'stopped')) {
            const ended = Number(endedSeen.get(k)) || 0;
            if (was === 'background' && cur === 'stopped' && !woke.has(k)) {
              /* Its background work ended with no turn since: told after UNWOKEN_GRACE_MS unless a turn starts first,
                 once per such end. */
              if (lead && Number(mine.unwoken[k]) !== ended) out.push({ id: k, what: 'unwoken', at, ended });
            } else {
              const by = startedOf(k);
              const p = plan(k), since = Number(c.lastActiveAt) || 0;
              /* Only the first turn to end after the supervisor's message reached it, and not one the user typed in
                 after that message; a turn that ended well before the message, as one seen late, is not its turn. An end
                 stamped before the spell of work that just stopped is an earlier turn's, read before this one's came. */
              const typed = typedOf(c.plan, since - 60000, by.at);
              const userTyped = !!typed || Number(c.lastUserAt) > by.at;
              const spell = Number(busyFromBefore.get(k)) || 0, own = (v) => v > 0 && !(v < spell);
              const endAt = own(ended) ? ended : own(since) ? since : 0;
              const first = by.s === s && by.at > 0 && !(Number(mine.reported[k]) >= by.at) && !(endAt && endAt < by.at - LATE_MS);
              if (first && !userTyped) {
                const r = turnReplyOf(c.plan, since - 60000);
                const from = r && r.turnAt ? r.turnAt : since - 60000;
                const said = p.brief && p.brief.at >= from ? { status: p.brief.status } : { reply: r ? r.lines : [] };
                out.push(withFailure(Object.assign({ id: k, what: 'done', relay: by.at, madeAt: at }, said), c));
              }
            }
          }
        }
        if (!lead) continue;
        const p = plan(k), before = Array.isArray(mine.asked[k]) ? mine.asked[k] : [];
        if (p.asks.some((q, i) => !before.some(askedIs(p, i))) && !out.some((x) => x.id === k)) out.push({ id: k, what: 'question' });
        const gone = before.filter((e) => !p.asks.some((q, i) => askedIs(p, i)(e))).map(askedWords).filter(Boolean);
        if (gone.length) out.push({ id: k, what: 'answered', questions: gone });
        const since = stoppedAt.get(k);
        /* Not while something of its own will wake it (`alarm`: a scheduled prompt or an alarm). The stop is recorded
           as told once the notice is sent, so that one that reaches no inbox is made again. */
        if (cur === 'stopped' && c.running !== false && !c.alarm && since && at - since >= STALL_MS && p.rows.length && !p.asks.length && Number(mine.stalled[k]) !== since) {
          out.push({ id: k, what: 'stalled', since, now: at, rows: p.rows });
        }
        /* Its latest turn ended with an error FAILED_MS ago and none has started since. Background work, a question for
           the user or an alarm does not hold it back: none of them tells it of the error. The record moves on once the
           notice is sent. */
        const failed = failedOf(c);
        if (failed && cur !== 'working' && cur !== 'waiting' && at - failed.at >= failedMs && p.rows.length && !failedTold(mine, k, failed.at)
          && !((Number(endedSeen.get(k)) || 0) > failed.at + LATE_MS)) {
          out.push({ id: k, what: 'failed', failedAt: failed.at, error: failed.error, now: at, rows: p.rows });
        }
        /* Top-level rows it closed, looked for once it has stopped; the record moves on once the notice is sent, so one
           that reaches no inbox is made again. */
        if (!mine.closed[k] || !Number.isFinite(mine.closed[k].at)) {
          const from = Math.max(Number((st.leads[k] || {}).at) || 0, at - 2 * CLOSED_LOOK_MS);
          mine.closed[k] = { at: Math.floor(from / 1000) * 1000, titles: [] };
          saveTold(s);
        }
        if (cur === 'stopped' || cur === 'background') {
          const r = closedOf(c.plan, mine.closed[k]);
          if (r.rows.length) out.push({ id: k, what: 'closed', rows: r.rows, upTo: r.upTo });
          else if (r.upTo !== mine.closed[k]) { mine.closed[k] = r.upTo; saveTold(s); }
        }
        /* Its claude --bg sessions and claude -p workers that ended without finishing (`work`, as its engine reports
           them, and `endedWork`, as this place heard of them), each counted once: named in the `unwoken` notice, after
           the same grace, unless a turn runs first. */
        for (const w of (Array.isArray(c.work) ? c.work : []).concat(Array.isArray(c.endedWork) ? c.endedWork : [])) {
          if (!w || typeof w.key !== 'string' || w.running !== false || !w.why) continue;
          const seen = Array.isArray(mine.ended[k]) ? mine.ended[k] : [];
          if (seen.includes(w.key)) continue;
          mine.ended[k] = seen.concat(w.key).slice(-MAX_ENDED);
          saveTold(s);
          out.push({ id: k, what: 'ended', key: w.key, why: String(w.why).slice(0, 300), at, ended: Number(endedBefore.has(k) ? endedBefore.get(k) : endedSeen.get(k)) || 0 });
        }
        /* Its rows waiting on something outside it, with nothing of its own to wake it. */
        const watchesIt = c.here !== true && c.shown !== true && Array.isArray(c.work);
        const quiet = watchesIt && cur === 'stopped' && !c.alarm && !c.work.some((w) => w && w.running === true);
        const rowsWas = mine.unwatched[k] && typeof mine.unwatched[k] === 'object' ? mine.unwatched[k] : {};
        const rowsNow = {};
        if (watchesIt && quiet) {
          for (const r of p.outside) {
            const id = `${r.num}\n${r.title}`, rec = rowsWas[id] && typeof rowsWas[id] === 'object' ? rowsWas[id] : null;
            rowsNow[id] = rec || { first: 0, sent: 0 };
            const idle = since && at - since >= UNWATCHED_IDLE_MS;
            const sent = Number(rowsNow[id].sent) || 0, firstAt = Number(rowsNow[id].first) || 0;
            const due = sent === 0 || (sent <= UNWATCHED_AGAIN_MS.length && at - firstAt >= UNWATCHED_AGAIN_MS[sent - 1]);
            if (!idle || !due || sent > UNWATCHED_AGAIN_MS.length) continue;
            out.push({ id: k, what: 'unwatched', row: r, since, now: at, told: sent ? firstAt : 0, last: sent === UNWATCHED_AGAIN_MS.length });
            rowsNow[id] = { first: sent ? firstAt : at, sent: sent + 1 };
          }
        } else if (watchesIt && cur === 'stopped' && c.alarm) {
          /* An alarm will wake it: the schedule ends. */
        } else if (watchesIt && cur !== 'stopped' && cur !== 'background') {
          /* A turn of its own: the schedule goes on. */
          for (const r of p.outside) { const id = `${r.num}\n${r.title}`; if (rowsWas[id]) rowsNow[id] = rowsWas[id]; }
        }
        if (JSON.stringify(rowsNow) !== JSON.stringify(rowsWas)) {
          if (Object.keys(rowsNow).length) mine.unwatched[k] = rowsNow; else delete mine.unwatched[k];
          saveTold(s);
        }
        /* Its turn working long with its plan as it was. The record ({ from, plan, changed, first, sent }) says when
           this stretch of work began, the plan's digest and since when it has been the same, and when and how often the
           lead was told; it goes once the stretch ends. One made after the stretch began counts the plan as the same
           only from then, as this place does not know whether it changed before. */
        const turnKey = TURN_KEY + k, work = workFrom.get(k), pd = planDataOf(c.plan);
        const turnWas = mine.unwatched[turnKey] && typeof mine.unwatched[turnKey] === 'object' ? mine.unwatched[turnKey] : null;
        let turnNow = null;
        if (cur === 'working' && work && pd.d && typeof pd.d === 'object') {
          /* A record another place made, or this one before a restart, is this stretch's unless this place saw the
             stretch begin after that record's began: a record of an earlier turn began before that turn ended. */
          const ours = !!turnWas && Number(turnWas.from) > 0 && (!work.seen || Number(turnWas.from) >= work.at - LONG_TURN_SLACK_MS);
          turnNow = ours
            ? { from: Number(turnWas.from), plan: String(turnWas.plan || ''), changed: Number(turnWas.changed) || Number(turnWas.from),
              first: Number(turnWas.first) || 0, sent: Number(turnWas.sent) || 0 }
            : { from: work.at, plan: pd.sig, changed: at === work.at ? work.at : at, first: 0, sent: 0 };
          if (turnNow.plan !== pd.sig) Object.assign(turnNow, { plan: pd.sig, changed: at, first: 0, sent: 0 });
          const sent = turnNow.sent, firstAt = turnNow.first;
          const due = sent === 0 || (sent <= LONG_TURN_AGAIN_MS.length && at - firstAt >= LONG_TURN_AGAIN_MS[sent - 1]);
          if (at - turnNow.changed >= LONG_TURN_MS && due && sent <= LONG_TURN_AGAIN_MS.length) {
            out.push({ id: k, what: 'long', from: turnNow.from, changed: turnNow.changed, sent, now: at, told: sent ? firstAt : 0, last: sent === LONG_TURN_AGAIN_MS.length });
          }
        }
        if (JSON.stringify(turnNow) !== JSON.stringify(turnWas)) {
          if (turnNow) mine.unwatched[turnKey] = turnNow; else delete mine.unwatched[turnKey];
          saveTold(s);
        }
      }
      if (out.length) pending.set(s, gather(pending.get(s), out));
    }
    states.clear();
    for (const [k, v] of after) states.set(k, v);
    first = false;
    lastPassAt = at;
    /* Read each pass, as a window writes it again once the setting changes (notice-batch.js). */
    const sent = [], batchMs = noticeBatch.batchOf(deps, deps.dir);
    for (const [s, items] of [...pending]) {
      if (!t[s] || !deps.actsFor(s)) { pending.delete(s); continue; }
      const me = byKey.get(s);
      if (!me || !me.open || at - (sentAt.get(s) || 0) < GAP_MS) continue;
      /* A background end (`unwoken`, `ended`) waits UNWOKEN_GRACE_MS for a turn of the conversation's own, and is dropped
         once one ran or runs, or its background work runs again; the jobs that ended are named in one line with it. */
      const moved = (c) => (Number(endedSeen.get(c.id)) || 0) > c.ended || after.get(c.id) === 'working'
        || (c.what === 'unwoken' && after.get(c.id) === 'background');
      /* A long turn (`long`) is told only while the same stretch works on with the same plan, and the lead has been told
         of it as often as when the change was made. */
      const turnOf = (id) => { const r = toldOf(s).unwatched[TURN_KEY + id]; return r && typeof r === 'object' ? r : null; };
      const sameTurn = (c, r) => !!r && r.from === c.from && r.changed === c.changed && r.sent === c.sent;
      /* A failed turn (`failed`) is told only while it is still the latest turn to have ended: none has started since,
         no later turn's end is known, and it was not told meanwhile. */
      const stillFailed = (c) => {
        const f = failedOf(byKey.get(c.id)), state = after.get(c.id);
        return !!f && Math.abs(f.at - c.failedAt) <= LATE_MS && state !== 'working' && state !== 'waiting'
          && !((Number(endedSeen.get(c.id)) || 0) > c.failedAt + LATE_MS) && !failedTold(toldOf(s), c.id, c.failedAt);
      };
      const kept = items.filter((c) => (c.what === 'long' ? after.get(c.id) === 'working' && sameTurn(c, turnOf(c.id))
        : c.what === 'failed' ? stillFailed(c)
          : (c.what !== 'unwoken' && c.what !== 'ended') || !moved(c)));
      const inTurn = kept.filter((c) => (c.what === 'unwoken' || c.what === 'ended') && at - c.at < graceOf(deps));
      const due = unwokenWith(kept.filter((c) => !inTurn.includes(c)));
      /* The end of a turn the supervisor's message started that ended with an error says so, and a `failed` change of
         the same turn goes with it. */
      for (const c of due) if (c.what === 'done') withFailure(c, byKey.get(c.id));
      const inDone = (c) => c.what === 'failed' && due.some((d) => d.what === 'done' && d.id === c.id && d.failedAt && c.failedAt <= d.failedAt + LATE_MS);
      const mine = toldOf(s), given = loadGiven(), giving = [], names = {}, details = {}, asks = {};
      for (const c of due) {
        const conv = byKey.get(c.id);
        if (!conv || details[c.id]) continue;
        names[c.id] = conv.title || '';
        const p = plan(c.id), word = STATE_WORDS[after.get(c.id)] || 'idle';
        /* A supervisor that only observes it is told which of its questions and waits its lead was given. */
        if (leadOf(c.id) !== s) {
          const lead = leadOf(c.id), seen = [];
          const givenTo = (k) => { const g = given[c.id] && given[c.id][k]; return g && lead && g.steward === lead ? lead : ''; };
          p.asks.forEach((q, i) => { if (givenTo(p.askRows[i] || q)) seen.push({ text: q, steward: lead, title: (t[lead] && t[lead].title) || '' }); });
          const words = after.get(c.id) === 'waiting' ? waitingWords(c.id, conv.waitingFor || {}) : '';
          if (words && givenTo('wait\n' + words)) seen.push({ text: 'it waits on ' + words, steward: lead, title: (t[lead] && t[lead].title) || '' });
          details[c.id] = { state: word, doing: p.doing, asks: [], waitingOn: '', held: seen };
          continue;
        }
        const before = Array.isArray(mine.asked[c.id]) ? mine.asked[c.id] : [], own = [], held = [];
        asks[c.id] = p.asks.map((q, i) => ({ row: p.askIds[i], text: q }));
        const holder = (k) => { const g = given[c.id] && given[c.id][k]; return g && g.steward !== s && leadOf(c.id) === g.steward ? g.steward : ''; };
        p.asks.forEach((q, i) => {
          if (before.some(askedIs(p, i))) return;
          const k = p.askRows[i] || q, h = holder(k);
          if (h) held.push({ text: q, steward: h, title: (t[h] && t[h].title) || '' });
          else { own.push(q); giving.push([c.id, k]); }
        });
        let waitingOn = '';
        if (after.get(c.id) === 'waiting') {
          waitingOn = waitingWords(c.id, conv.waitingFor || {});
          if (waitingOn) {
            const h = holder('wait\n' + waitingOn);
            if (h) { held.push({ text: 'it waits on ' + waitingOn, steward: h, title: (t[h] && t[h].title) || '' }); waitingOn = ''; } else giving.push([c.id, 'wait\n' + waitingOn]);
          }
        }
        details[c.id] = { state: word, doing: p.doing, asks: own, waitingOn, held };
      }
      const shown = due.filter((c) => (c.what !== 'question' || (details[c.id] && details[c.id].asks.length)) && !inDone(c));
      pending.delete(s);
      if (inTurn.length) pending.set(s, inTurn);
      if (!shown.length) continue;
      if (!noticeBatch.due(shown, { at, reachedAt: reachedAt.get(s) || 0, batchMs })) { pending.set(s, gather(shown, pending.get(s))); continue; }
      sentAt.set(s, at);
      /* How long a turn has worked is said as of this notice, which may have waited for its batch. */
      for (const c of shown) if (c.what === 'long') c.now = at;
      const text = table.noticeText(shown, names, details, { tools: keys.isOther(s) });
      let ok = false;
      try { ok = (await deps.send(s, text)) === true; } catch (_) { ok = false; }
      say(`supervisor ${s}: ${shown.length} change(s) ${ok ? 'sent' : 'not sent'}`);
      /* Not taken: its changes go in the next notice, after GAP_MS, with any newer one of the same in its place. */
      if (!ok) { pending.set(s, gather(shown, pending.get(s))); continue; }
      sent.push(s);
      reachedAt.set(s, at);
      for (const c of shown) if (c.what === 'closed' && c.upTo) mine.closed[c.id] = c.upTo;
      for (const c of shown) if (c.what === 'stalled') mine.stalled[c.id] = c.since;
      for (const c of shown) if (c.what === 'limit') mine.limits[c.pair] = c.at;
      for (const c of shown) if (c.what === 'done' && c.relay) mine.reported[c.id] = c.relay;
      for (const c of shown) if (c.what === 'unwoken' && c.ended !== undefined) mine.unwoken[c.id] = c.ended;
      const ov = overlapsOf(s);
      let ovMoved = false;
      for (const c of shown) {
        if (c.what !== 'overlap' || !c.told) continue;
        const rec = ov[c.pair] || { at: 0, files: {} };
        for (const [side, list] of Object.entries(c.told)) rec.files[side] = [...new Set((Array.isArray(rec.files[side]) ? rec.files[side] : []).concat(list))].slice(-overlap.MAX_FILES);
        rec.at = at;
        ov[c.pair] = rec;
        ovMoved = true;
      }
      for (const [p, rec] of Object.entries(ov)) if (!(at - rec.at < OVERLAP_KEEP_MS)) { delete ov[p]; ovMoved = true; }
      if (ovMoved) saveOverlaps(s, ov);
      for (const c of shown) {
        if ((c.what !== 'failed' && c.what !== 'done') || !c.failedAt) continue;
        const r = mine.unwatched[FAILED_KEY + c.id];
        if (!(r && typeof r === 'object' && Number(r.at) >= c.failedAt)) mine.unwatched[FAILED_KEY + c.id] = { at: c.failedAt };
      }
      for (const c of shown) {
        const r = c.what === 'long' ? mine.unwatched[TURN_KEY + c.id] : null;
        if (sameTurn(c, r)) mine.unwatched[TURN_KEY + c.id] = { ...r, first: c.sent ? r.first : at, sent: c.sent + 1 };
      }
      for (const k of Object.keys(mine.unwatched)) if (k.startsWith(TURN_KEY) && !t[s].manages.includes(k.slice(TURN_KEY.length))) delete mine.unwatched[k];
      for (const k of Object.keys(mine.unwatched)) if (k.startsWith(FAILED_KEY) && !t[s].manages.includes(k.slice(FAILED_KEY.length))) delete mine.unwatched[k];
      for (const k of Object.keys(mine.reported)) if (!t[s].manages.includes(k)) delete mine.reported[k];
      for (const k of Object.keys(mine.unwoken)) if (!t[s].manages.includes(k)) delete mine.unwoken[k];
      Object.assign(mine.asked, asks);
      for (const k of Object.keys(mine.asked)) if (!t[s].manages.includes(k)) delete mine.asked[k];
      saveTold(s);
      if (giving.length) {
        const fresh = loadGiven();
        for (const [id, k] of giving) if (!fresh[id] || !fresh[id][k]) (fresh[id] = fresh[id] || {})[k] = { steward: s, at };
        saveGiven(fresh, at);
      }
    }
    return sent;
  }

  /* The next pass counts as a first one: what changed while another place sent the notices is not told again. */
  const rebase = () => { first = true; pending.clear(); };

  return { pass, rebase, pending: () => pending };
}

const STATE = new Set(['done', 'waiting', 'unwoken']);
/* The changes `older` and `newer` hold for one supervisor, a newer change in place of an older one of the same kind for
   the same conversation (for `ended`, of the same job; for `overlap`, of the same pair), and a newer change of state in
   place of any older one. */
const gather = (older, newer) => {
  const fresh = Array.isArray(newer) ? newer : [];
  const same = (x, y) => y.id === x.id && ((y.what === x.what && (x.what !== 'ended' || x.key === y.key) && (x.what !== 'overlap' || x.pair === y.pair))
    || (STATE.has(y.what) && STATE.has(x.what)));
  return (Array.isArray(older) ? older : []).filter((x) => !fresh.some((y) => same(x, y))).concat(fresh);
};

/* `list` with each conversation's `ended` changes put in its `unwoken` change (`whys`), one made for them when it has
   none. */
const unwokenWith = (list) => {
  const out = [], byId = new Map();
  for (const c of list) {
    if (c.what !== 'unwoken' && c.what !== 'ended') { out.push(c); continue; }
    let u = byId.get(c.id);
    if (!u) { u = { id: c.id, what: 'unwoken', at: c.at, ended: c.ended, whys: [] }; byId.set(c.id, u); out.push(u); }
    if (c.what === 'ended') u.whys.push(c.why);
    else { u.at = c.at; u.ended = c.ended; if (Array.isArray(c.whys)) u.whys.push(...c.whys); }
  }
  return out;
};

module.exports = { WAITING_OUTSIDE, UNWATCHED_IDLE_MS, UNWATCHED_AGAIN_MS, LONG_TURN_MS, LONG_TURN_AGAIN_MS, TURN_KEY, FAILED_MS, FAILED_KEY, UNWOKEN_GRACE_MS, LIMIT_FRESH_MS, create, planOf,
  planSig, replyOf, turnReplyOf, typedOf, waitingWords, NOTICES_DIR, NOTICES_MORE_DIR, OVERLAPS_DIR, OVERLAP_KEEP_MS, GIVEN_FILE, GAP_MS, STABLE_MS, STALL_MS };
