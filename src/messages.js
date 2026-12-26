// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages between conversations (docs/protocol.md, "Messages between conversations"): which channel a message from
 * one conversation to another goes on, the messages each pair has sent in the last ten minutes, and the requests that
 * the plugins' Python (shared/plugin/hooks/messaging.py) writes in the shared folder for a conversation to list the
 * conversations it can reach or to send one a message.
 *
 * A source takes part by listing 'messages' in its features and giving `messaging` ({ generic, channels, addressOf,
 * instructionFor }) and `madeRequest(sessionId, kind, text, details)`. Agent Tower's own channel, 'agent-tower', sends
 * through deliver(), and a source receives on it with canDeliver and deliverAnswer. A native channel is one an agent
 * has of its own, such as Claude Code's SendMessage; Agent Tower never sends on one, it tells the sender's model how.
 *
 * Any window can take a request, by renaming <key>.json to <key>.claimed, as long as the sender's source is registered
 * in it, since that source confirms the request. A window that shows the sender takes it at once and the others after
 * CLAIM_LATER_MS. It writes <key>.result.json and removes <key>.claimed.
 *
 * Machines that share a home folder (a home on NFS) share this folder, and the request carries the pid domain of the
 * machine it was written on (`domain`), which is the sender's: messaging.py runs beside the sender's agent. A window or
 * conversation host of another machine takes it only after ELSEWHERE_LATER_MS, once the sender's own machine had the
 * time to: a conversation open in Agent Tower confirms its calls only where it runs (its checks read its events
 * there), while a message from a window reaches a conversation shown on any machine, through the answers folder that
 * every window reads (src/answers.js). A request without a domain, from an earlier plugin, is taken as before.
 *
 * No editor API here: the tests load this file directly.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const sources = require('./sources');
const sourceIds = require('./source-ids');
const line = require('./message-line');
const { writeAtomic, privateDir } = require('./files');
const { ownDomain } = require('../chat/src/claude-workplan/pythons');

const DIR = 'messages';
const FORMAT = 1;
const GENERIC = 'agent-tower';
const KEY = /^[0-9a-z]{12,40}$/;
const PAIRS = 'pairs.json';
/* pairs.json has a format of its own: a reader of an earlier format takes the file as empty. One of a later format, as a
   later build would write it, is left as it is: nothing here writes it, and none of its counts, limit or refusal
   records are taken up, so a message counted here meanwhile goes as one whose count could not be written. Builds before
   this one, and the plugins' messaging.py, take a file of any other format as empty and write theirs over it, so a
   later format is to be written to a file of another name, leaving this one to the format it has. */
const PAIRS_FORMAT = 2;
/* deliver() takes 20000 characters, and the first line goes before the text. */
const MAX_TEXT = 19000;
/* agentTower.messages.maxPerTenMinutes: how many messages two conversations may send each other in WINDOW_MS, 0 for
   no limit. */
const DEFAULT_MAX = 30;
const MAX_LIMIT = 1000;
const WINDOW_MS = 10 * 60e3;
const CLAIM_LATER_MS = 2000;
/* How long a request written on another machine waits before a window or host here takes it. messaging.py waits at
   least 15 seconds for it to be taken. */
const ELSEWHERE_LATER_MS = 10000;
/* How long the sender's source has to confirm a request: an agent writes the call to its record a moment after making
   it, so a source may read the record again until it appears. */
const VERIFY_MS = 10000;
/* By this age a request has been withdrawn by whoever wrote it: messaging.py waits for a request to be taken for at
   most MESSAGE_LIVE_WAIT, 45 seconds, while a window or the conversation host runs. */
const LATE_MS = 50000;
/* Files left behind in the folder, such as an answer nobody read, are removed after this long. */
const KEEP_MS = 10 * 60e3;
const MAX_LIST = 100;
const MAX_CHANNELS = 16;
const MAX_ADDRESS = 500;
const MAX_INSTRUCTION = 1000;
const MAX_REASON = 300;
const MAX_PAIRS = 1000;
const MAX_TITLE = 200;
const LOCK_STALE_MS = 10000;
const LOCK_WAIT_MS = 2000;

const keyOf = (sourceId, sessionId) => `${sourceId}:${sessionId}`;
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

/* The source's `messaging`, or null when the source does not list 'messages' or gives no object. A part that throws
   when read or called counts as absent. */
function messagingOf(source) {
  if (!source || !sources.supports(source, 'messages')) return null;
  const m = sources.get(source, 'messaging');
  if (!m || typeof m !== 'object') return null;
  const raw = sources.get(m, 'channels');
  const channels = [];
  let n = 0;
  try { n = Array.isArray(raw) ? Math.min(raw.length, MAX_CHANNELS) : 0; } catch (_) { n = 0; }
  for (let i = 0; i < n; i++) {
    const c = sources.get(raw, i);
    const id = sources.get(c, 'id'), reach = sources.get(c, 'reach');
    if (!sources.usableId(id) || id === GENERIC || (reach !== 'machine' && reach !== 'remote')) continue;
    if (channels.some((x) => x.id === id)) continue;
    channels.push({ id, send: sources.get(c, 'send') === true, receive: sources.get(c, 'receive') === true, reach });
  }
  const text = (name, args, max) => {
    const v = sources.call(m, name, args, '');
    return typeof v === 'string' ? clip(v, max) : '';
  };
  return {
    generic: sources.get(m, 'generic') === true,
    channels,
    addressOf: (channelId, sessionId) => text('addressOf', [channelId, sessionId], MAX_ADDRESS),
    instructionFor: (channelId, address) => text('instructionFor', [channelId, address], MAX_INSTRUCTION),
  };
}

/* Whether a source takes messages on Agent Tower's channel: it lists 'messages', so it can tell such messages from the
   user's own, and it can be handed text to type. */
const receivesGeneric = (source) => !!source && sources.supports(source, 'messages')
  && typeof sources.get(source, 'deliverAnswer') === 'function' && typeof sources.get(source, 'canDeliver') === 'function';

/*
 * The channel for a message from conversation `from` to conversation `to`, each { sourceId, sessionId, source, label },
 * `source` null when that agent's extension is not registered in this window (docs/protocol.md, "Choosing the
 * channel").
 */
function route(from, to) {
  const mine = messagingOf(from.source);
  if (!mine) return { channel: '', reason: `${from.label || from.sourceId}'s extension does not send messages to other conversations; it may need updating` };
  const theirs = to.source ? messagingOf(to.source) : null;
  for (const c of mine.channels) {
    if (!c.send || c.reach !== 'machine' || !theirs) continue;
    const there = theirs.channels.find((x) => x.id === c.id);
    if (!there || !there.receive || there.reach !== 'machine') continue;
    const address = theirs.addressOf(c.id, to.sessionId);
    if (!address) continue;
    const instruction = mine.instructionFor(c.id, address);
    if (instruction) return { channel: c.id, address, instruction };
  }
  if (!mine.generic) return { channel: '', reason: `${from.label || from.sourceId}'s extension does not support sending messages through Agent Tower` };
  if (to.source && !receivesGeneric(to.source)) {
    return { channel: '', reason: `${to.label || to.sourceId}'s extension does not take messages from other conversations; it may need updating` };
  }
  return { channel: GENERIC };
}

/* ── The messages of each pair ── */

/*
 * The clock that times the pairs' messages. The window tests, which run with AGENT_TOWER_CHAT_TEST_CONTROL, move it
 * ahead (moveClock) to see a pair's ten minutes pass without waiting them out; anywhere else it is Date.now().
 */
let ahead = 0;
const clock = () => Date.now() + ahead;
function moveClock(ms) {
  if (!process.env.AGENT_TOWER_CHAT_TEST_CONTROL) return false;
  ahead = Number.isFinite(ms) ? ms : 0;
  return true;
}

const time = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const limitOf = (v) => (Number.isInteger(v) && v >= 0 && v <= MAX_LIMIT ? v : DEFAULT_MAX);
/* A pair's refusal record: when the message was refused, how many the pair had sent in the window, when it can send
   again, the sender's key and the two conversations' titles. */
function noticeOf(v) {
  if (!v || typeof v !== 'object' || !(time(v.at) > 0)) return null;
  const titles = {};
  if (v.titles && typeof v.titles === 'object') for (const [k, t] of Object.entries(v.titles)) if (typeof t === 'string') titles[k] = t.slice(0, MAX_TITLE);
  return { at: time(v.at), n: time(v.n), until: time(v.until), from: typeof v.from === 'string' ? v.from : '', titles };
}
/* { max, pairs } from the file, and `newer` when it is of a later format, whose contents are not taken up. */
function readPairs(home) {
  let d = {};
  try { d = JSON.parse(fs.readFileSync(path.join(home, DIR, PAIRS), 'utf8')); } catch (_) { d = {}; }
  const newer = !!d && typeof d === 'object' && typeof d.format === 'number' && d.format > PAIRS_FORMAT;
  if (!d || typeof d !== 'object' || d.format !== PAIRS_FORMAT) d = {};
  const pairs = (Array.isArray(d.pairs) ? d.pairs : []).filter((p) => p && typeof p.a === 'string' && typeof p.b === 'string')
    .map((p) => ({ a: p.a, b: p.b, sent: (Array.isArray(p.sent) ? p.sent : []).map(time).filter((t) => t > 0).sort((x, y) => x - y).slice(-MAX_LIMIT),
      notice: noticeOf(p.notice) }));
  return { max: limitOf(d.max), pairs, ...(newer ? { newer: true } : {}) };
}

/* Runs `fn` holding <pairs.json>.lock, a directory as shared/plugin/hooks/messaging.py makes it. A lock older than
   LOCK_STALE_MS was left by a process that died; after LOCK_WAIT_MS, `fn` runs without the lock rather than holding a
   message up. */
async function withLock(home, fn, { now = Date.now, wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const lock = path.join(home, DIR, `${PAIRS}.lock`);
  const end = now() + LOCK_WAIT_MS;
  let held = false;
  try { privateDir(path.join(home, DIR)); } catch (_) { /* the write below says so */ }
  for (;;) {
    try { fs.mkdirSync(lock); held = true; break; } catch (e) {
      if (!e || e.code !== 'EEXIST') break;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) { fs.rmdirSync(lock); continue; } } catch (_) { /* gone meanwhile */ }
    }
    if (now() >= end) break;
    await wait(20);
  }
  try { return fn(); } finally { if (held) { try { fs.rmdirSync(lock); } catch (_) { /* removed as stale */ } } }
}

/* Throws for counts read from a file of a later format, which is left as it is. */
function writePairs(home, d) {
  if (d.newer) throw new Error(`${PAIRS} is kept by a later build in a newer format`);
  writeAtomic(path.join(home, DIR, PAIRS), JSON.stringify({ format: PAIRS_FORMAT, max: d.max, pairs: d.pairs }), 0o600);
}

const samePair = (p, a, b) => (p.a === a && p.b === b) || (p.a === b && p.b === a);
/* The pairs as of `at`: each pair's messages of the last WINDOW_MS, and the pair itself while it has one of them or a
   refusal record no older than that. At most MAX_PAIRS pairs are kept, those that sent last. */
function current(pairs, at) {
  const out = [];
  for (const p of pairs) {
    const sent = p.sent.filter((t) => at - t < WINDOW_MS);
    const notice = p.notice && at - p.notice.at < WINDOW_MS ? p.notice : null;
    if (sent.length || notice) out.push({ a: p.a, b: p.b, sent, notice });
  }
  const last = (p) => Math.max(p.sent.length ? p.sent[p.sent.length - 1] : 0, p.notice ? p.notice.at : 0);
  return out.sort((x, y) => last(x) - last(y)).slice(-MAX_PAIRS);
}

/*
 * Counts a message sent at `at` from the conversation with key `a` to the one with key `b`, unless the two have sent
 * each other the limit in the last WINDOW_MS. `titles` gives the two conversations' titles by key, for the refusal
 * record. Resolves to { counted, n, max } and, when refused, `retryAt`: when the earliest message that keeps the pair
 * at its limit is WINDOW_MS old. The first refusal of a pair in WINDOW_MS leaves a refusal record (limitNotices), so
 * that the supervisors of the two are told once.
 */
function countMessage(home, a, b, at = clock(), titles = {}) {
  return withLock(home, () => {
    const d = readPairs(home);
    d.pairs = current(d.pairs, at);
    let e = d.pairs.find((p) => samePair(p, a, b));
    if (!e) { e = { a, b, sent: [], notice: null }; d.pairs.push(e); }
    const n = e.sent.length;
    if (d.max > 0 && n >= d.max) {
      const retryAt = e.sent[n - d.max] + WINDOW_MS;
      if (!e.notice) {
        e.notice = { at, n, until: retryAt, from: a, titles: Object.fromEntries([a, b].map((k) => [k, String((titles && titles[k]) || '').slice(0, MAX_TITLE)])) };
        try { writePairs(home, d); } catch (_) { /* its supervisors are not told */ }
      }
      return { counted: false, n, max: d.max, retryAt };
    }
    e.sent = e.sent.concat(at).sort((x, y) => x - y).slice(-MAX_LIMIT);
    try { writePairs(home, d); } catch (_) { /* counted for this message only */ }
    return { counted: true, n: e.sent.length, max: d.max };
  });
}

/* Takes back the message counted at `at` that did not get there. */
function giveBack(home, a, b, at) {
  return withLock(home, () => {
    const d = readPairs(home);
    const e = d.pairs.find((p) => samePair(p, a, b));
    const i = e ? e.sent.lastIndexOf(at) : -1;
    if (i < 0) return false;
    e.sent.splice(i, 1);
    try { writePairs(home, d); } catch (_) { return false; }
    return true;
  });
}

/* Writes the limit where steward-send-guard.py reads it. */
function writeMax(home, max) {
  return withLock(home, () => {
    const d = readPairs(home);
    if (d.newer || (d.max === max && fs.existsSync(path.join(home, DIR, PAIRS)))) return false;
    d.max = max;
    writePairs(home, d);
    return true;
  });
}

/* The pairs' refusal records, each { id, a, b, at, n, until, from, titles }; `id` names the pair, the same in either
   order. src/supervisors/notices.js tells the supervisors of both conversations. */
function limitNotices(home) {
  return readPairs(home).pairs.filter((p) => p.notice).map((p) => Object.assign({ id: [p.a, p.b].sort().join(' '), a: p.a, b: p.b }, p.notice));
}

/* How long until `ms` from now, in words: "in 40 seconds", "in about 3 minutes". messaging.py wait_words() writes the
   same words. */
function waitWords(ms) {
  const s = Math.max(1, Math.ceil(ms / 1000));
  if (s < 60) return `in ${s} second${s === 1 ? '' : 's'}`;
  const m = Math.ceil(s / 60);
  return `in about ${m} minute${m === 1 ? '' : 's'}`;
}

/* Why a message was not sent: the pair is at its limit, and can send again in `waitMs`. Python's
   messaging.limit_reason() gives the same reason. */
const limitReason = (n, max, other, waitMs) => `this conversation and "${other}" have sent each other ${n} message${n === 1 ? '' : 's'} `
  + `in the last 10 minutes, the most the agentTower.messages.maxPerTenMinutes setting allows (now ${max}). `
  + `They can message each other again ${waitWords(waitMs)}`;

/* ── Requests ── */

const file = (dir, key, ext) => path.join(dir, key + ext);
function readRequest(dir, name) {
  let r;
  try { r = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')); } catch (_) { return null; }
  const key = name.slice(0, -'.json'.length);
  if (!r || typeof r !== 'object' || r.key !== key || !Number.isInteger(r.format) || r.format < 1 || r.format > FORMAT) return null;
  if (r.kind !== 'send' && r.kind !== 'list') return null;
  const from = r.from || {};
  if (!sources.usableId(from.sourceId) || !sources.usableId(from.sessionId)) return null;
  return { key, kind: r.kind, from: { sourceId: from.sourceId, sessionId: from.sessionId }, to: typeof r.to === 'string' ? r.to : '',
    text: typeof r.text === 'string' ? r.text : '', at: Number.isFinite(r.at) ? r.at : 0, via: r.via === 'tool' ? 'tool' : 'command',
    domain: typeof r.domain === 'string' ? r.domain : '' };
}

/* `key` as { sourceId, sessionId }, split at its first colon, or null. */
function parseKey(key) {
  const s = typeof key === 'string' ? key.trim() : '';
  const i = s.indexOf(':');
  if (i < 0) return null;
  const sourceId = s.slice(0, i), sessionId = s.slice(i + 1);
  return sources.usableId(sourceId) && sources.usableId(sessionId) ? { sourceId, sessionId } : null;
}

/* Resolves to `p`'s value, or `fallback` once `ms` have passed or when it rejects. */
function within(p, ms, fallback, later = setTimeout, cancel = clearTimeout) {
  let t = null;
  return Promise.race([Promise.resolve(p).catch(() => fallback), new Promise((r) => { t = later(() => r(fallback), ms); })])
    .finally(() => cancel(t));
}

/*
 * The source's madeRequest, read once, as a function (sessionId, kind, text, details) that resolves to true only when
 * the source answers `true`, or a promise of it, within `ms`; any other answer, a throw, a rejection or no answer in
 * time is false. Null when the source gives no madeRequest. src/confirm-request.js asks it the same way.
 */
function madeRequestOf(source, { ms = VERIFY_MS, later = setTimeout, cancel = clearTimeout } = {}) {
  const made = sources.get(source, 'madeRequest');
  if (typeof made !== 'function') return null;
  return (sessionId, kind, text, details) => within(Promise.resolve().then(() => made.call(source, sessionId, kind, text, details)),
    ms, false, later, cancel).then((v) => v === true);
}

/*
 * What one window does with the requests. `deliver(target)` is deliver() with the record marked as a message; `index()`
 * gives every conversation this window knows of, on this machine, as [{ sourceId, sessionId, title, label, open,
 * running, lastActiveAt }]: `open` while a window shows it, `background` (optional) while the conversation host runs it
 * with no window showing it, so that a message reaches it, and `unstarted` (optional) for one that takes no message
 * yet, which the list leaves out; `showsSender(sourceId, sessionId)` whether this window shows that conversation;
 * `claiming()` whether this window may take requests now (not in Restricted Mode, not closing); `domain` this machine's
 * pid domain; `countNow()` the clock a message is counted by. `stoppedListedMs`, 0 by default, is given where
 * `deliver` starts a conversation that does not run (the conversation host, host-messages.js): the list then also names
 * those an index row marks `stopped` that were active in that long, marked stopped, after those that run.
 */
function createMessages({ home, registry, deliver, index = () => [], showsSender = () => false, max = () => DEFAULT_MAX,
  claiming = () => true, say = () => {}, now = Date.now, claimLaterMs = CLAIM_LATER_MS, elsewhereLaterMs = ELSEWHERE_LATER_MS,
  verifyMs = VERIFY_MS, domain = ownDomain(), later = setTimeout, cancel = clearTimeout, countNow = clock, stoppedListedMs = 0 }) {
  const dir = path.join(home, DIR);
  const handling = new Set();
  /* request file -> the timer that looks at it again once the other windows' wait is over */
  const timers = new Map();
  let closed = false;

  const answer = (key, result) => {
    try { writeAtomic(file(dir, key, '.result.json'), JSON.stringify(Object.assign({ format: FORMAT, key, at: now() }, result)), 0o600); }
    catch (e) { say(`message ${key}: the answer could not be written: ${(e && e.message) || e}`); }
    try { fs.unlinkSync(file(dir, key, '.claimed')); } catch (_) { /* already gone */ }
  };
  const find = (list, sourceId, sessionId) => list.find((c) => c.sourceId === sourceId && c.sessionId === sessionId) || null;
  /* A key may carry OpenCode's other id (src/source-ids.js); the party takes the id its source registered here. */
  const party = (list, given, sessionId) => {
    const entry = registry.entry(given);
    const sourceId = entry ? entry.id : given;
    const source = entry ? entry.source : null;
    const known = find(list, sourceId, sessionId);
    return { sourceId, sessionId, source, label: (source && sources.labelOf(source)) || (known && known.label) || sourceId,
      title: line.cleanTitle(known && known.title, sessionId), known };
  };
  /* The conversation of the list that has `to`'s session id under another source, when none has it under `to`'s, as a
     party; else null. Such a key names one agent's source with another agent's conversation, which the source it names
     may have open in its window as well: handed the message, it would take it with its own checks, not those of the
     conversation's own source. */
  const ownedElsewhere = (list, to) => {
    const same = list.filter((c) => c.sessionId === to.sessionId);
    if (!same.length || same.some((c) => sourceIds.same(c.sourceId, to.sourceId))) return null;
    return party(list, same[0].sourceId, to.sessionId);
  };

  async function send(r) {
    const refused = (reason) => ({ outcome: 'refused', reason });
    const list = index();
    const from = party(list, r.from.sourceId, r.from.sessionId);
    const target = parseKey(r.to);
    if (!target) return refused('give the conversation to send to as <source id>:<session id>, the key the list gives');
    if (party(list, target.sourceId, target.sessionId).sourceId === from.sourceId && target.sessionId === from.sessionId) return refused('a conversation cannot send a message to itself');
    const owner = ownedElsewhere(list, party(list, target.sourceId, target.sessionId));
    if (owner) return refused(`"${owner.title}" is ${owner.label}'s conversation: send to ${keyOf(owner.sourceId, owner.sessionId)}, the key the list gives`);
    const text = r.text;
    if (!text.trim()) return refused('the message is empty');
    if (text.length > MAX_TEXT) return refused(`the message is ${text.length} characters long; at most ${MAX_TEXT} fit`);
    const made = madeRequestOf(from.source, { ms: verifyMs, later, cancel });
    if (!made) return refused(`${from.label}'s extension cannot confirm that this conversation asked to send it`);
    if (!(await made(from.sessionId, 'send', text, { to: r.to.trim(), at: r.at, via: r.via }))) {
      return refused(`${from.label} found no record that this conversation asked to send this message`);
    }
    const to = party(list, target.sourceId, target.sessionId);
    const way = route(from, to);
    if (way.channel && way.channel !== GENERIC) return { outcome: 'native', reason: '', channel: way.channel, instruction: way.instruction, to: keyOf(to.sourceId, to.sessionId), title: to.title };
    if (!way.channel) return refused(way.reason);
    const body = line.compose({ title: from.title, sourceId: from.sourceId, sessionId: from.sessionId, text });
    if (!body) return refused('this conversation\'s id cannot be named in a message');
    const a = keyOf(from.sourceId, from.sessionId), b = keyOf(to.sourceId, to.sessionId);
    const at = countNow();
    const counted = await countMessage(home, a, b, at, { [a]: from.title, [b]: to.title });
    if (!counted.counted) {
      return Object.assign(refused(limitReason(counted.n, counted.max, to.title, counted.retryAt - at)),
        { to: b, title: to.title, count: counted.n, max: counted.max, retryAt: counted.retryAt });
    }
    const got = await deliver({ sourceId: to.sourceId, sessionId: to.sessionId, text: body });
    const outcome = sources.get(got, 'outcome'), reason = sources.get(got, 'reason');
    if (outcome === 'notReceived') await giveBack(home, a, b, at);
    return { outcome: typeof outcome === 'string' ? outcome : 'uncertain', reason: clip(reason, MAX_REASON), to: b, title: to.title,
      count: outcome === 'notReceived' ? counted.n - 1 : counted.n, max: counted.max };
  }

  function listFor(r) {
    const list = index();
    const from = party(list, r.from.sourceId, r.from.sessionId);
    const out = [];
    const at = now();
    for (const c of list) {
      /* One that does not run now is listed when a message would start it (deliver() opens it first) and it was active
         lately. */
      const stopped = !c.open && !c.running && c.stopped === true && stoppedListedMs > 0 && at - (Number(c.lastActiveAt) || 0) < stoppedListedMs;
      if ((c.sourceId === from.sourceId && c.sessionId === from.sessionId) || !(c.open || c.running || stopped) || c.unstarted) continue;
      const to = party(list, c.sourceId, c.sessionId);
      const way = route(from, to);
      out.push(Object.assign({ key: keyOf(c.sourceId, c.sessionId), title: to.title, agent: to.label, open: !!c.open, running: !!c.running,
        background: !c.open && !!c.background,
        lastActiveAt: c.lastActiveAt || 0, channel: way.channel }, stopped ? { stopped: true } : {},
      way.instruction ? { instruction: way.instruction } : {}, way.reason ? { reason: way.reason } : {}));
    }
    /* Those a window shows first, then those that run, then those that do not; each the latest active first. */
    const rank = (c) => (c.open ? 0 : c.stopped ? 2 : 1);
    out.sort((x, y) => (rank(x) === rank(y) ? y.lastActiveAt - x.lastActiveAt : rank(x) - rank(y)));
    return { outcome: 'listed', reason: '', conversations: out.slice(0, MAX_LIST).map(({ lastActiveAt, ...c }) => c), max: max() };
  }

  async function handle(r) {
    let result;
    try { result = r.kind === 'list' ? listFor(r) : await send(r); } catch (e) {
      result = { outcome: 'refused', reason: clip(String((e && e.message) || e), MAX_REASON) };
    }
    say(`message ${r.key} (${r.kind} from ${keyOf(r.from.sourceId, r.from.sessionId)}${r.kind === 'send' ? ` to ${r.to}` : ''}): ${result.outcome}`
      + (result.reason ? ` (${result.reason})` : ''));
    answer(r.key, result);
  }

  const takes = (sourceId) => sources.supports(registry.get(sourceId), 'messages');
  function pump() {
    if (closed) return;
    let may = false;
    try { may = claiming() === true; } catch (_) { may = false; }
    if (!may) return;
    let names = [];
    try { names = fs.readdirSync(dir); } catch (_) { return; }
    for (const n of names) {
      if (!n.endsWith('.json') || n.endsWith('.result.json') || !KEY.test(n.slice(0, -5)) || handling.has(n)) continue;
      const r = readRequest(dir, n);
      if (!r || !takes(r.from.sourceId)) continue;
      const age = now() - r.at;
      if (age > LATE_MS) {
        try { fs.renameSync(path.join(dir, n), file(dir, r.key, '.claimed')); fs.unlinkSync(file(dir, r.key, '.claimed')); } catch (_) { /* another window took it */ }
        continue;
      }
      const elsewhere = !!r.domain && r.domain !== domain;
      let shows = false;
      if (!elsewhere) { try { shows = showsSender(r.from.sourceId, r.from.sessionId) === true; } catch (_) { shows = false; } }
      const wait = elsewhere ? elsewhereLaterMs : shows ? 0 : claimLaterMs;
      if (age < wait) {
        if (!timers.has(n)) timers.set(n, later(() => { timers.delete(n); pump(); }, wait - age + 50));
        continue;
      }
      try { fs.renameSync(path.join(dir, n), file(dir, r.key, '.claimed')); } catch (_) { continue; }
      handling.add(n);
      handle(r).finally(() => { handling.delete(n); });
    }
  }

  /* Removes what was left behind: answers nobody read, requests a closed window had taken. */
  function sweep() {
    let names = [];
    try { names = fs.readdirSync(dir); } catch (_) { return 0; }
    let gone = 0;
    for (const n of names) {
      if (n === PAIRS || n.startsWith(`${PAIRS}.`)) continue;
      try { if (now() - fs.statSync(path.join(dir, n)).mtimeMs > KEEP_MS) { fs.unlinkSync(path.join(dir, n)); gone++; } } catch (_) { /* removed meanwhile */ }
    }
    return gone;
  }

  return {
    dir, pump, sweep, handling: () => handling.size,
    dispose() { closed = true; for (const t of timers.values()) cancel(t); timers.clear(); },
  };
}

/* Writes a request in messaging.py's format, for the tests and for a caller in JavaScript. */
function writeRequest(home, request, at = Date.now()) {
  const dir = path.join(home, DIR);
  privateDir(dir);
  const key = at.toString(16) + crypto.randomBytes(6).toString('hex');
  writeAtomic(path.join(dir, `${key}.json`), JSON.stringify(Object.assign({ format: FORMAT, via: 'command' }, request, { key, at })), 0o600);
  return key;
}

module.exports = { DIR, FORMAT, PAIRS_FORMAT, GENERIC, PAIRS, MAX_TEXT, DEFAULT_MAX, MAX_LIMIT, WINDOW_MS, CLAIM_LATER_MS, ELSEWHERE_LATER_MS, VERIFY_MS,
  LATE_MS, KEEP_MS, MAX_LIST, messagingOf, receivesGeneric, route, clock, moveClock, readPairs, countMessage, giveBack, writeMax, limitNotices,
  waitWords, limitReason, parseKey, madeRequestOf, createMessages, writeRequest };
