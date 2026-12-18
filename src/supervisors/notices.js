// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notices a supervisor gets about the conversations it manages, worked out from the session table on each pass (the
 * texts in src/supervisors/table.js noticeText):
 *
 *   waiting    the conversation started to wait for the user (a permission, a question form): its lead only
 *   question   its plan has a question for the user the lead was not given yet; `answered` when one the lead was given
 *              is no longer asked: its lead only
 *   done       a turn ended: the supervisor whose message started it (`started`), and every supervisor whose own plan
 *              has an open row waiting on the conversation
 *   typed      the same for a turn the user started by typing in the conversation after the supervisor's last message,
 *              with the first line the user typed (the reply file's `said`): its lead only, and only when its own plan
 *              waits on the conversation or the conversation asks or asked the user something; the supervisor whose
 *              message started an earlier turn is not told of it
 *   unwoken    the same, when only its background work had been running: that work ended and no turn ran since;
 *              one that ran a turn while its background work was counted running, as for a notice its engine gave it of
 *              that work, counts as `done`, and so does one that runs a turn after the change was made and before it is
 *              sent: the turn's end takes its place, and one still in that turn when the notice is due waits for its end
 *   stalled    stopped for STALL_MS with plan rows in progress, no question for the user, no background work and nothing
 *              of its own to wake it (`alarm`), timed from the stop or, for one stopped when first seen, from when it was
 *              last active, whether it was managed then or ticked later: its lead only, once per stop, counted as told
 *              once the notice is sent
 *   closed     once it has stopped, the top-level rows of its plan it closed in turns that neither a supervisor nor the
 *              user started (closedOf): its lead only, each row once
 *   ended      a claude --bg session or claude -p worker it started ended without finishing, as its row's `work` and
 *              `endedWork` say: its lead only, each once, whichever place heard of it first
 *   unwatched  idle for UNWATCHED_IDLE_MS with a plan row waiting on something outside it (a build, someone, other) and
 *              nothing of its own to wake it: no background work and no `alarm`. Only for a conversation no chat page
 *              shows (`here`, `shown`), whose page checks it itself (chat/src/host/unwatched.js), and whose engine reports
 *              its background work (`work`), so that an empty list says none runs. Its lead only, each row once and again
 *              at each of the UNWATCHED_AGAIN_MS marks after that, a reminder that comes due while it is not idle that long
 *              waiting for a later pass; the fourth notice is the last. A row's schedule ends once something wakes the
 *              conversation, the row stops waiting outside, or it is no longer the same row (number and title)
 *   limit      it and another conversation sent each other as many messages in ten minutes as Agent Tower allows, and
 *              the next one was refused (src/messages.js limitNotices, the first refusal of the pair in that time): the
 *              lead of either conversation is told of each refusal record once, while the record is less than
 *              LIMIT_FRESH_MS old; a supervisor that leads both is told once
 *
 * A change of state counts once it has held for STABLE_MS, since a queued or relayed message starts the next turn right
 * away. A turn that starts and ends between two passes is never seen working: a newer `endedAt` than the last pass had,
 * later than the last pass that counted the conversation working or running background work, for one that does not
 * work now, says it ran, and counts as that turn's end, as Codex's own extension tells of each turn's end
 * (turn/completed) whenever it came. A conversation first seen on
 * a pass sends nothing. A supervisor gets at most one notice per GAP_MS, which
 * gathers what changed meanwhile, and only while it is open in a window (`open`) and `actsFor(supervisor)` says this
 * place sends its notices. A notice the supervisor does not take, as while it waits on its own approval card, keeps its
 * changes for the next one. A question or wait given to one supervisor is not given to another one: GIVEN_FILE records
 * which supervisor was given each, and each supervisor's file in NOTICES_DIR what it was told, so that a restart does
 * not tell it again.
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
 *                      or its state file, and the windows, from their chat pages' events or their attention files
 *   latestOf(key, before) optional, as typed.js createLastTyped gives it: the latest message before a time, and why it
 *                      does not count as typed by the user
 *   actsFor(key)       whether this place sends supervisor `key`'s notices
 *   started(key)       { s, at }: the supervisor whose message reached the conversation last and when, or ''
 *   send(key, text)    -> Promise<boolean>: the notice reached the supervisor
 *   limits()           optional: the refusal records of conversation pairs at their message limit, as
 *                      src/messages.js limitNotices gives them, [{ id, a, b, at, n, until, from, titles }], the keys
 *                      as src/messages.js names conversations
 *   now(), log(line)
 *
 * No editor API here: the tests and the conversation host load this file directly.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../files');
const table = require('./table');
const leads = require('./leads');
const keys = require('./keys');
const supervisorLine = require('../supervisor-line');

const NOTICES_DIR = 'steward-notices';
const GIVEN_FILE = 'steward-questions.json';
const GIVEN_KEEP_MS = 24 * 3600000;
const GAP_MS = 60000;
const STABLE_MS = 2000;
const STALL_MS = 20 * 60000;
const MAX_DOING = 2;
const MAX_ROWS = 5;
const MAX_ASK = 300;
const REPLY_LINES = 3;
const MAX_SAID = 200;
/* How much of the command, file or question a waiting conversation names a notice quotes. */
const MAX_WAIT_WORDS = 200;
const BUSY = new Set(['working', 'background']);
/* The states of a plan row that is not closed (src/workplan.js). */
const OPEN_STATES = ['discussing', 'todo', 'doing', 'waiting', 'parked'];
/* The states of a closed plan row, how far back a lead's first look reaches for rows closed before it, and how many
   ended jobs of a conversation the told record keeps. */
const CLOSED_STATES = new Set(['done', 'dropped']);
const CLOSED_LOOK_MS = 60000;
const MAX_ENDED = 50;
/* A plan row waiting on something outside the conversation, as its chat page checks it (chat/src/host/unwatched.js). */
const WAITING_OUTSIDE = new Set(['build', 'other', 'someone']);
const UNWATCHED_IDLE_MS = 30 * 60000;
const UNWATCHED_AGAIN_MS = Object.freeze([60, 120, 240].map((m) => m * 60000));
const MAX_WAIT_ROWS = 5;
const MAX_WAIT_NOTE = 300;
/* How long the leads are still told of a pair's refusal: the ten minutes its refusal record is kept. */
const LIMIT_FRESH_MS = 10 * 60000;
const STATE_WORDS = { working: 'working', background: 'its turn ended; background work runs', waiting: 'waiting for the user', stopped: 'idle' };

const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; } };
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '...' : t; };
const kidsOf = (n) => (n && Array.isArray(n.children) ? n.children : []);

/* What a plan says, for the notices: rows in progress (`doing`, titles; `rows`, { num, title }), questions for the user
   (`asks`, their words; `askRows`, "<num>\n<words>" each), the keys open rows wait on (`awaits`), the titles and notes
   of its open rows (`texts`), its rows waiting on something outside it (`outside`, { num, title, waitingOn, note }) and
   its brief. */
function planOf(file) {
  const d = file ? readJson(file) : null;
  const out = { doing: [], rows: [], asks: [], askRows: [], awaits: new Set(), texts: [], outside: [], brief: null };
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
    }
    if (OPEN_STATES.includes(n.state)) out.texts.push(`${title} ${String(n.note || '')}`);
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

/* The conversations of `ids` that supervisor plan `p` (planOf) waits on: a row waiting on one, and any open row whose
   title or note names one by its key, the first eight characters of a Claude Code conversation's id when no other on
   the list shares them, another agent's session id, or its title of two characters or more (`names`, key -> title). */
function waitedOn(p, ids, names = {}) {
  const out = new Set(p.awaits);
  const all = p.texts.join('\n');
  if (!all.trim()) return out;
  const prefix = (id) => keys.isClaude(id) && ids.filter((x) => x.slice(0, 8) === id.slice(0, 8)).length === 1 && all.includes(id.slice(0, 8));
  const session = (id) => { const q = keys.isOther(id) ? keys.parse(id) : null; return !!q && !!q.sessionId && all.includes(q.sessionId); };
  for (const id of ids) {
    const name = String(names[id] || '').trim();
    if (all.includes(id) || prefix(id) || session(id) || (name.length >= 2 && all.includes(name))) out.add(id);
  }
  return out;
}

/* The first lines of the reply the agent wrote beside the plan at the end of its last turn, when that was at `since` or
   later. */
function replyOf(file, since) {
  const d = file ? readJson(file.replace(/\.json$/, '.reply.json')) : null;
  if (!d || typeof d !== 'object' || typeof d.reply !== 'string' || !(Number(d.at) >= Math.floor(since / 1000) * 1000)) return [];
  return d.reply.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, REPLY_LINES).map((l) => clip(l, 200));
}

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
  const pending = new Map(), sentAt = new Map(), told = new Map();
  /* Each conversation's endedAt as the last pass had it, and when a pass last counted it working or running background
     work. */
  let endedSeen = new Map();
  const busyAt = new Map();
  /* The endedAt each conversation had as a pass first counted it running background work after its turn. */
  const bgFrom = new Map();
  let first = true;

  /* { s, at }: the supervisor whose message reached the conversation last and when; deps.started may give the key alone. */
  const startedOf = (k) => {
    let e = '';
    try { e = deps.started(k); } catch (_) { e = ''; }
    return e && typeof e === 'object' ? { s: String(e.s || ''), at: Number(e.at) || 0 } : { s: String(e || ''), at: 0 };
  };
  const toldFile = (s) => path.join(deps.dir, NOTICES_DIR, keys.fileNameOf(s) + '.json');
  const toldOf = (s) => {
    if (!told.has(s)) {
      const d = readJson(toldFile(s)) || {};
      const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
      told.set(s, { asked: obj(d.asked), stalled: obj(d.stalled), closed: obj(d.closed), ended: obj(d.ended), unwatched: obj(d.unwatched), limits: obj(d.limits) });
    }
    return told.get(s);
  };
  const saveTold = (s) => {
    try { fs.mkdirSync(path.join(deps.dir, NOTICES_DIR), { recursive: true }); writeAtomic(toldFile(s), JSON.stringify(toldOf(s)) + '\n'); } catch (_) { /* told again after a restart */ }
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
      if (BUSY.has(state)) busyAt.set(c.key, at);
      if (state === 'background') { if (!bgFrom.has(c.key)) bgFrom.set(c.key, ends.get(c.key)); } else {
        if (was === 'background' && state === 'stopped' && bgFrom.has(c.key) && ends.get(c.key) > bgFrom.get(c.key)) woke.add(c.key);
        bgFrom.delete(c.key);
      }
    }
    for (const k of busyAt.keys()) if (!ends.has(k)) busyAt.delete(k);
    for (const k of bgFrom.keys()) if (!ends.has(k)) bgFrom.delete(k);
    endedSeen = ends;
    return { after, ran, woke };
  };

  /*
   * The top-level rows of conversation `k`'s plan (file `planFile`) closed, done or dropped, after `mark` ({ at, titles },
   * the told record's) in turns that neither a supervisor nor the user started: { rows, upTo }, rows as { num, title,
   * state } and upTo the mark with every row closed so far accounted for. A row counts in the turn whose message came
   * last before it was closed (deps.latestOf, typed.js): one the user typed, a supervisor's included, is not news; a
   * notice, another conversation's message, a scheduled prompt or a task notification is. The plan stamps a close to
   * the second, so `titles` holds the rows closed in the second of mark.at already accounted for. A row whose message
   * this place has not seen is accounted for without a notice.
   */
  const closedOf = (k, planFile, mark) => {
    const d = planFile ? readJson(planFile) : null;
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
    const by = (when) => { try { return deps.latestOf ? deps.latestOf(k, when + 999) : null; } catch (_) { return null; } };
    const rows = seen.filter((r) => { const m = by(r.at); return !!m && !!m.why; }).map(({ num, title, state }) => ({ num, title, state }));
    return { rows, upTo };
  };

  /* Whether supervisor `s` holds an `unwoken` change of conversation `k`, made before a turn of `k` that ended now
     (`what` 'done'): that turn saw how its background work ended, so `s` is told of the turn in its place, whoever
     started it. */
  const owesTurn = (s, k, what) => what === 'done' && (pending.get(s) || []).some((x) => x.id === k && x.what === 'unwoken');

  /* One pass: works out what changed and sends the notices that are due. Resolves to the supervisors it sent to. */
  async function pass() {
    const at = now();
    const st = table.state(deps.dir), t = st.table;
    let list = [];
    try { list = (deps.sessions() || []).filter((c) => c && c.key); } catch (_) { list = []; }
    const byKey = new Map(list.map((c) => [c.key, c]));
    const { after, ran, woke } = settled(list, at);
    const plans = new Map();
    const plan = (k) => { if (!plans.has(k)) plans.set(k, planOf((byKey.get(k) || {}).plan)); return plans.get(k); };
    const leadOf = (k) => leads.leadNow(t, st.leads, k, leads.candidates(t, k));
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
      const waited = waitedOn(plan(s), t[s].manages, t[s].names || {});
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
      for (const k of t[s].manages) {
        const was = ran.has(k) ? 'working' : states.get(k), cur = after.get(k), c = byKey.get(k);
        if (!c) continue;
        const lead = leadOf(k) === s;
        if (!first && was !== undefined && was !== cur) {
          if (cur === 'waiting' && lead) out.push({ id: k, what: 'waiting' });
          else if (BUSY.has(was) && (cur === 'stopped' || cur === 'background') && (was === 'working' || cur === 'stopped')) {
            const what = was === 'background' && cur === 'stopped' && !woke.has(k) ? 'unwoken' : 'done';
            const by = startedOf(k);
            const p = plan(k), since = Number(c.lastActiveAt) || 0;
            /* A turn the user typed after the supervisor's last message is not the one that message started. */
            const typed = what === 'done' ? typedOf(c.plan, since - 60000, by.at) : null;
            const userTyped = !!typed || (what === 'done' && by.s === s && Number(c.lastUserAt) > by.at);
            const said = what === 'done' && p.brief && p.brief.at >= since - 60000 ? { status: p.brief.status } : { reply: replyOf(c.plan, since - 60000) };
            if (typed && lead && (waited.has(k) || p.asks.length || (mine.asked[k] || []).length)) {
              const first = (typed.text.split(/\r?\n/).find((l) => l.trim()) || '').replace(/\s+/g, ' ').trim();
              out.push(Object.assign({ id: k, what: 'typed', said: first.length > MAX_SAID ? first.slice(0, MAX_SAID) + '...' : first },
                p.brief && p.brief.at >= typed.at ? { status: p.brief.status } : { reply: replyOf(c.plan, since - 60000) }));
            } else if ((by.s === s && !userTyped) || waited.has(k) || owesTurn(s, k, what)) {
              out.push(Object.assign({ id: k, what }, what === 'done' ? said : {}));
            }
          }
        }
        if (!lead) continue;
        const p = plan(k), before = mine.asked[k] || [];
        if (p.asks.some((q) => !before.includes(q)) && !out.some((x) => x.id === k)) out.push({ id: k, what: 'question' });
        const gone = before.filter((q) => !p.asks.includes(q));
        if (gone.length) out.push({ id: k, what: 'answered', questions: gone });
        const since = stoppedAt.get(k);
        /* Not while something of its own will wake it (`alarm`: a scheduled prompt or an alarm). The stop is recorded
           as told once the notice is sent, so that one that reaches no inbox is made again. */
        if (cur === 'stopped' && c.running !== false && !c.alarm && since && at - since >= STALL_MS && p.rows.length && !p.asks.length && Number(mine.stalled[k]) !== since) {
          out.push({ id: k, what: 'stalled', since, now: at, rows: p.rows });
        }
        /* Top-level rows it closed in turns that neither a supervisor nor the user started, looked for once it has
           stopped; the record moves on once the notice is sent, so one that reaches no inbox is made again. */
        if (!mine.closed[k] || !Number.isFinite(mine.closed[k].at)) {
          const from = Math.max(Number((st.leads[k] || {}).at) || 0, at - 2 * CLOSED_LOOK_MS);
          mine.closed[k] = { at: Math.floor(from / 1000) * 1000, titles: [] };
          saveTold(s);
        }
        if (cur === 'stopped' || cur === 'background') {
          const r = closedOf(k, c.plan, mine.closed[k]);
          if (r.rows.length) out.push({ id: k, what: 'closed', rows: r.rows, upTo: r.upTo });
          else if (r.upTo !== mine.closed[k]) { mine.closed[k] = r.upTo; saveTold(s); }
        }
        /* Its claude --bg sessions and claude -p workers that ended without finishing (`work`, as its engine reports
           them, and `endedWork`, as this place heard of them), each told once. */
        for (const w of (Array.isArray(c.work) ? c.work : []).concat(Array.isArray(c.endedWork) ? c.endedWork : [])) {
          if (!w || typeof w.key !== 'string' || w.running !== false || !w.why) continue;
          const seen = Array.isArray(mine.ended[k]) ? mine.ended[k] : [];
          if (seen.includes(w.key)) continue;
          mine.ended[k] = seen.concat(w.key).slice(-MAX_ENDED);
          saveTold(s);
          out.push({ id: k, what: 'ended', why: String(w.why).slice(0, 300) });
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
      }
      if (out.length) pending.set(s, gather(pending.get(s), out));
    }
    states.clear();
    for (const [k, v] of after) states.set(k, v);
    first = false;
    const sent = [];
    for (const [s, items] of [...pending]) {
      if (!t[s] || !deps.actsFor(s)) { pending.delete(s); continue; }
      const me = byKey.get(s);
      if (!me || !me.open || at - (sentAt.get(s) || 0) < GAP_MS) continue;
      /* An `unwoken` change of a conversation in a turn now no longer holds: it waits for that turn's end, which takes its
         place (owesTurn). */
      const inTurn = items.filter((c) => c.what === 'unwoken' && after.get(c.id) === 'working');
      const due = items.filter((c) => !inTurn.includes(c));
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
        const before = mine.asked[c.id] || [], own = [], held = [];
        asks[c.id] = p.asks.slice();
        const holder = (k) => { const g = given[c.id] && given[c.id][k]; return g && g.steward !== s && leadOf(c.id) === g.steward ? g.steward : ''; };
        p.asks.forEach((q, i) => {
          if (before.includes(q)) return;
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
      const shown = due.filter((c) => c.what !== 'question' || (details[c.id] && details[c.id].asks.length));
      pending.delete(s);
      if (inTurn.length) pending.set(s, inTurn);
      if (!shown.length) continue;
      sentAt.set(s, at);
      const text = table.noticeText(shown, names, details, { tools: keys.isOther(s) });
      let ok = false;
      try { ok = (await deps.send(s, text)) === true; } catch (_) { ok = false; }
      say(`supervisor ${s}: ${shown.length} change(s) ${ok ? 'sent' : 'not sent'}`);
      /* Not taken: its changes go in the next notice, after GAP_MS, with any newer one of the same in its place. */
      if (!ok) { pending.set(s, gather(shown, pending.get(s))); continue; }
      sent.push(s);
      for (const c of shown) if (c.what === 'closed' && c.upTo) mine.closed[c.id] = c.upTo;
      for (const c of shown) if (c.what === 'stalled') mine.stalled[c.id] = c.since;
      for (const c of shown) if (c.what === 'limit') mine.limits[c.pair] = c.at;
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

  return { pass, pending: () => pending };
}

const STATE = new Set(['done', 'typed', 'waiting', 'unwoken']);
/* The changes `older` and `newer` hold for one supervisor, a newer change in place of an older one of the same kind for
   the same conversation, and a newer change of state in place of any older one. */
const gather = (older, newer) => {
  const fresh = Array.isArray(newer) ? newer : [];
  return (Array.isArray(older) ? older : []).filter((x) => !fresh.some((y) => y.id === x.id && (y.what === x.what || (STATE.has(y.what) && STATE.has(x.what))))).concat(fresh);
};

module.exports = { WAITING_OUTSIDE, UNWATCHED_IDLE_MS, UNWATCHED_AGAIN_MS, LIMIT_FRESH_MS, create, planOf, replyOf, typedOf, waitingWords, waitedOn, NOTICES_DIR, GIVEN_FILE, GAP_MS, STABLE_MS, STALL_MS };
