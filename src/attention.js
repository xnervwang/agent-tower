// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Telling the user when a conversation in any VS Code window on this machine starts to wait for them (a permission
 * prompt, a choice, a question added to its plan since their last message), or stops with a reply they have not read.
 *
 * A source knows a permission prompt only in the window whose agent asked it, so each window writes what its sources
 * report to a file of its own in a folder every window reads, ATTENTION_DIR under sharedHome(): each running
 * conversation that has not stopped, and each stopped one with an unread reply, with its activity and whether it has
 * one.
 *
 * A conversation is announced when it starts to wait, and when it stops with an unread reply after working or after its
 * background work, once it has stayed that way for STABLE_MS: a turn followed at once by another, as a queued message
 * makes it, is not announced. If only the first of the two is the user's, its unread reply is announced when the second
 * ends. A turn that ran between two reads counts as work when the conversation's lastActiveAt is newer than any read
 * before. An unread reply turning up on a conversation that had already stopped, with nothing newer, is not announced.
 * A turn started by the result of the conversation's own background work counts as the user's; one started by a timer
 * or by a message not from the user, in which the user wrote nothing, has `lastTurnByUser` false, and its reply is not
 * announced either but still counts as unread. A conversation that needs the user can ask in its plan; that question is
 * announced as a wait, with its words. Each such question is announced once: a conversation that a timer runs again
 * and again waits on the same question after every turn. A window that tells the user of a plan question notes when
 * the question was asked, next to its note that it told the user about the conversation (below), and no window
 * announces a question of that conversation asked at or before that time. When no window has noted a question, it is
 * announced only within QUESTION_FRESH_MS of being asked; an older one, or one with no time, gets the note without a
 * notification.
 *
 * A stop with an unread reply is not announced at all, whoever started the turn, when no window shows the conversation
 * (it runs on with no tab, as in the conversation host), when a supervisor manages it, or when it is temporary; nor when
 * a supervisor's message for the user started its latest turn and the user typed nothing in it
 * (`lastTurnBySupervisor`), unless the reply of an earlier turn of the user's is still owed. Its reply still counts as
 * unread. A wait is announced in every one of these cases. Each window marks the conversations it reports that it knows
 * a supervisor manages (`led`) or knows to be temporary (`temp`), on those that have stopped, and a report marked so
 * by any window counts. A window that writes no `needs` (below) is of a version from before windows marked `here`: a
 * conversation it reports may be one it shows, so it does not count as shown by no window.
 *
 * Only the window that has the focus shows notifications, so each conversation gets one on the screen however many
 * windows are open. Changes that come within BATCH_MS of each other are shown together, one notification for each
 * conversation. When a source reports why a conversation is waiting, the notification says so (src/wait-reason.js); a
 * window whose panel shows the prompt knows more than one that read a machine-wide list, so the most precise of the
 * reasons the windows report is kept.
 *
 * Each window marks `here` on its reports for conversations it shows, and reports them even once they have stopped with
 * nothing unseen. Where windows report one conversation differently, a report marked `here` wins over one that is not:
 * a machine-wide list can be half a minute old, and a wait it still reports after that window saw the wait end would
 * hide the next one, which then goes unannounced. Whether the latest turn was the user's is taken from the report with
 * the newer activity instead, and when both are equally new, a `lastTurnByUser` of false wins.
 *
 * The user is looking at the conversation the focused window shows in front, so it gets no notification in any window.
 * One that window shows anywhere else, in a tab behind others or a side bar, gets no notification either: the user is
 * already in the window where it is answered, and its tab's dot and the count show it. Once this window stops showing a
 * conversation that waits, as when its tab is closed while the conversation host runs it on (src/unshown-runs.js), the
 * wait is announced after the hold that follows a close, as a new wait is.
 *
 * A window without the focus keeps what it would have shown, and once it gets the focus shows, once, what of that still
 * needs the user. Every window notes in its file, with the time, each conversation it has told the user about or found
 * already in front of them. A window drops what it kept once another window has noted the same conversation since, so
 * the next window the user goes to does not show it again.
 *
 * With agentTower.systemNotifications on, what would be kept so while no window on this machine has the focus is also
 * put up as a notification of the operating system (src/system-notices.js), by one window alone: each window marks its
 * file `focused` while it has the focus and `notifier` while a page of its own can put one up, and the window whose
 * file name sorts first of those marked `notifier` puts it up. Shown in a tab or not, every conversation it would
 * announce gets one, as the user is in none of the windows; its title is the conversation's and its words are those of
 * Claude Code's own (systemNotice()). Such a notification does not count as telling the user: the window that gets the
 * focus next still shows what it kept. So once any window has the focus, or the conversation no longer needs the user
 * that way, the window takes its notification down again.
 *
 * A window of an older version writes `state` alone, and only `prompt` and `unread`, read here as waiting and as
 * stopped with an unread reply. Such a window never reports a turn running, so its unread reply is announced on
 * turning up, after the stable period, as that version announced it.
 *
 * Each window also writes the conversations its session list counts as needing the user (`needs`), the keys of those
 * it would count but hides (`quiet`), and its project's name (`project`), so that the status bar of every window counts
 * the conversations of every project open on this machine by that project's own rules. A window of an older version
 * writes none of them, and only its waits reach the other windows. A window of an older version writes no `led`, `temp`
 * or `lastTurnBySupervisor` either: a conversation only such windows report is announced as that version announced it.
 *
 * A report also carries the background work the conversation started that ended without finishing (`endedWork`, as
 * that window's chat pages heard of it, src/views.js), which the window that carries the conversation's supervisor out
 * tells its lead of (src/supervisors/window.js); the reports of one conversation give every such piece of work once.
 * It carries whether the conversation's latest turn ended with an error as well (`failed`, { at, error }, as that
 * window's chat pages heard it, src/supervisors/turn-ends.js createFailedTurns), the newest of the reports winning.
 *
 * A window's file also carries the notices it made about its project (announce(), `notices`), such as what its session
 * list archived and deleted on its own (src/session-list.js sweep), and the ids of the notices it told the user of
 * (`noticed`, [id, at]). Each notice is told once on this machine, by the first window of the same project that has the
 * focus when it reads it: the window that made it, or the one the user goes to next. That window tells in one go every
 * notice of a kind it has not yet seen told, the window that made each one drops it once it reads that some window told
 * it, and every window leaves alone a notice some window has noted. A notice not told within SETTLED_MS, or still untold
 * when the window that made it closes, is dropped. A window in Restricted Mode, which writes no file, tells none.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic, sharedHome } = require('./files');
const { ACTIVITIES, STATES, activityOfState } = require('./sources');
const titleMarks = require('./title-marks');
const waitReason = require('./wait-reason');
const { mergeEnded, newerFailed } = require('./supervisors/turn-ends');

const ATTENTION_DIR = 'attention';
/* Items gained `activity` and `unseen` within format 1, so that a window of an older version still reads `state`. */
const FORMAT = 1;
/* A window writes its file at least this often, and a file older than STALE_MS is a window that has gone. */
const BEAT_MS = 20000;
const STALE_MS = 60000;
/* A live window rewrites its file at least every BEAT_MS, so a file this old is from a window that was killed or
   crashed and will never remove it. Every window reads every file each second, so readAll() removes such files when
   asked to. */
const DROP_MS = 10 * 60000;
const BATCH_MS = 2000;
/* A window that reads a machine-wide list can hear of a permission prompt before the window whose panel shows it, and
   without the tool's name. A notification of such a prompt waits this long for that window to name the tool. */
const PRECISE_MS = 3000;
const STABLE_MS = 5000;
/* What a window reads in its first seconds was there before it started. */
const WARMUP_MS = 10000;
const REMEMBER_MS = 120000;
/* No "finished" notice when background work ends more than this long after the last reply: no turn has run since that
   reply. */
const FRESH_MS = 10 * 60000;
const HOLD_MS = 5000;
const MAX_ITEMS = 200;
const MAX_SEEN = 2000;
const MAX_TITLE = 120;
const MAX_PROJECT = 120;
const MAX_SHOWN_QUESTION = 120;
/* A window keeps its note that it told the user about a conversation this long: as long as another window may still
   hold a notification of it, kept while no window had the focus. */
const SETTLED_MS = 24 * 3600 * 1000;
const QUESTION_FRESH_MS = 3600 * 1000;
/* The most notices a window's file carries, and the most characters of each one's data. */
const MAX_NOTICES = 48;
const MAX_NOTICE_DATA = 4000;
/* With neither or both marked `here`, the report that needs the user most wins. */
const RANK = { waiting: 0, working: 1, background: 2, stopped: 3 };
const WINDOW = /^[0-9a-z]+-[0-9a-f]{8}\.json$/;

const keyOf = (sourceId, sessionId) => JSON.stringify([String(sourceId), String(sessionId)]);
const clip = (s, n) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '');

/* 'waiting', 'finished' (stopped with an unread reply) or '': how a conversation needs the user, which is also the name
   of the setting for it and of its wording. */
const kindOf = (it) => (it.activity === 'waiting' ? 'waiting' : it.activity === 'stopped' && it.unseen ? 'finished' : '');

/* Whether a stop with an unread reply goes unannounced whoever started the turn: no window shows the conversation, a
   supervisor manages it, or it is temporary. A conversation a window reports that does not mark what it shows
   (`unmarked`) may be shown there. */
const hushed = (it) => (!it.here && !it.unmarked) || it.led === true || it.temp === true;

const askedOf = (it) => (it && it.kind === 'waiting' && it.waitingFor && it.waitingFor.kind === 'planQuestion'
  && Number.isFinite(it.waitingFor.asked) && it.waitingFor.asked > 0 ? it.waitingFor.asked : 0);

/* The activity and unseen of a conversation or an item, worked out from `state` where it has none; `legacy` when it
   had no activity of its own, as an older window's items have not. */
function reading(c) {
  const state = STATES.includes(c.state) ? c.state : '';
  const own = ACTIVITIES.includes(c.activity);
  return { activity: own ? c.activity : state ? activityOfState(state) : '', unseen: typeof c.unseen === 'boolean' ? c.unseen : state === 'unread',
    legacy: !own };
}

/*
 * The running conversations of `lists` that other windows need to hear about: all but those stopped with no reply
 * unseen, unless this window shows them, for the reason given at the top of this file. `lists` is
 * [{ sourceId, label, conversations }]; `shown(item)` says whether this window shows that conversation, which marks
 * it `here`. `led(item)` and `temporary(item)` say whether this window knows a supervisor manages it and whether it is
 * temporary, which mark one that has stopped `led` and `temp`. Past MAX_ITEMS the ones that need the user are kept.
 */
const activeAt = (c) => (Number.isFinite(c.lastReplyAt) && c.lastReplyAt > 0 ? c.lastReplyAt : Number.isFinite(c.lastActiveAt) ? c.lastActiveAt : 0);
const unwritten = (activity, unseen) => !activity || (activity === 'stopped' && !unseen);

function itemsOf(lists, shown = () => false, { led = () => false, temporary = () => false } = {}) {
  const asks = (fn, it) => { try { return fn(it) === true; } catch (_) { return false; } };
  const out = [];
  for (const { sourceId, label, conversations } of lists || []) {
    for (const c of conversations || []) {
      if (!c || c.running === false || !c.sessionId) continue;
      const { activity, unseen } = reading(c);
      if (!activity) continue;
      const it = { sourceId: String(sourceId), source: clip(label, 40) || String(sourceId), sessionId: String(c.sessionId),
        state: STATES.includes(c.state) ? c.state : 'idle', activity, unseen, steward: c.steward === true, lastActiveAt: activeAt(c),
        title: clip(c.title, MAX_TITLE) || String(c.sessionId), cwd: typeof c.cwd === 'string' ? c.cwd : '',
        waitingFor: activity === 'waiting' ? waitReason.reasonOf(c.waitingFor, true) : null };
      // Written only when false, so a file without it, such as an older window's, reads as a turn the user started.
      if (c.lastTurnByUser === false) it.lastTurnByUser = false;
      if (c.lastTurnBySupervisor === true) it.lastTurnBySupervisor = true;
      if (Number.isFinite(c.lastUserAt) && c.lastUserAt > 0) it.lastUserAt = c.lastUserAt;
      if (Number.isFinite(c.lastReplyAt) && c.lastReplyAt > 0) it.lastReplyAt = c.lastReplyAt;
      /* When its latest turn ended, when that turn answered with quiet replies only, which lastReplyAt leaves out: the
         supervisors' notices count it as a turn's end (src/supervisors/window.js). */
      if (Number.isFinite(c.quietAt) && c.quietAt > 0) it.quietAt = c.quietAt;
      if (c.alarm === true) it.alarm = true;
      const ended = mergeEnded(c.endedWork);
      if (ended.length) it.endedWork = ended;
      const failed = newerFailed(c.failed);
      if (failed) it.failed = failed;
      let here = false;
      try { here = shown(it) === true; } catch (_) { here = false; }
      if (unwritten(activity, unseen) && !here) continue;
      if (here) it.here = true;
      /* Asked only of one that has stopped, whose end is what they change, and written only when true. */
      if (activity === 'stopped' && asks(led, it)) it.led = true;
      if (activity === 'stopped' && asks(temporary, it)) it.temp = true;
      out.push(it);
    }
  }
  const need = (it) => { const k = kindOf(it); return k === 'waiting' ? 0 : k ? 1 : 2; };
  return out.sort((a, b) => need(a) - need(b)).slice(0, MAX_ITEMS);
}

/* Reads `needs`, `quiet` and `project` from a window's file: `rows` shaped as src/session-list.js needing() gives them,
   less `listKey`, each tagged with the window's `project`, and `quiet` as keys. */
function needsOf(d) {
  const project = clip(d.project, MAX_PROJECT);
  const rows = [];
  for (const raw of Array.isArray(d.needs) ? d.needs.slice(0, MAX_ITEMS) : []) {
    if (!raw || typeof raw.sourceId !== 'string' || typeof raw.sessionId !== 'string') continue;
    rows.push({ key: keyOf(raw.sourceId, raw.sessionId), sourceId: raw.sourceId, sessionId: raw.sessionId,
      title: clip(raw.title, MAX_TITLE) || raw.sessionId, cwd: typeof raw.cwd === 'string' ? raw.cwd : '', dialog: raw.dialog === true,
      questions: Number.isInteger(raw.questions) && raw.questions > 0 ? raw.questions : 0, waitingFor: waitReason.reasonOf(raw.waitingFor), project });
  }
  const quiet = new Set((Array.isArray(d.quiet) ? d.quiet.slice(0, MAX_ITEMS) : [])
    .filter((p) => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string').map((p) => keyOf(p[0], p[1])));
  /* What the window's session list knows of the conversations it shows (setNeeds `facts`): key -> { procs, createdAt,
     archived }, and `domain`, the pid domain of the machine it runs on, which those process ids belong to. */
  const facts = new Map();
  for (const raw of Array.isArray(d.facts) ? d.facts.slice(0, MAX_ITEMS) : []) {
    if (!raw || typeof raw.sourceId !== 'string' || typeof raw.sessionId !== 'string') continue;
    facts.set(keyOf(raw.sourceId, raw.sessionId), { procs: procsOf(raw.procs), createdAt: Number(raw.createdAt) > 0 ? Number(raw.createdAt) : 0, archived: raw.archived === true });
  }
  return { project, rows, quiet, facts, domain: typeof d.domain === 'string' ? d.domain.slice(0, 200) : '' };
}

/* A notice in a window's file (announce): { id, kind, project, at, data }, or null for one that is not so shaped. */
function noticeOf(raw) {
  if (!raw || typeof raw.id !== 'string' || !/^[0-9a-z-]{1,80}$/.test(raw.id) || typeof raw.kind !== 'string' || !raw.kind
    || typeof raw.project !== 'string' || !raw.project || !(Number.isFinite(raw.at) && raw.at > 0)) return null;
  if (!raw.data || typeof raw.data !== 'object' || Array.isArray(raw.data)) return null;
  let size = Infinity;
  try { size = JSON.stringify(raw.data).length; } catch (_) { return null; }
  if (size > MAX_NOTICE_DATA) return null;
  return { id: raw.id, kind: raw.kind.slice(0, 40), project: raw.project.slice(0, 400), at: raw.at, data: raw.data };
}

/* The processes of a session list row in a window's file, at most 8: { pid, startedAt, kind, label, host?, idle?,
   copy? }. */
const PROC_KINDS = ['here', 'vscode', 'terminal', 'desktop', 'exec', 'other'];
function procsOf(v) {
  return (Array.isArray(v) ? v : []).slice(0, 8).filter((p) => p && Number.isInteger(p.pid) && p.pid > 0).map((p) => Object.assign(
    { pid: p.pid, startedAt: Number(p.startedAt) > 0 ? Number(p.startedAt) : 0, kind: PROC_KINDS.includes(p.kind) ? p.kind : 'other', label: clip(p.label, 80) },
    Number.isInteger(p.host) && p.host > 0 ? { host: p.host } : {}, p.idle === true ? { idle: true } : {},
    p.copy === 'stale' || p.copy === 'current' ? { copy: p.copy } : {}));
}

/*
 * Every live window's items, by key, each with `from` (the windows that reported it), `kind` and `waitingFor`. `live` is
 * the set of windows whose file is fresh; `front` maps each of them to the keys it shows in front while it has the focus;
 * `settled` maps each of them to the conversations it told the user about, key -> time; and `needed` holds what each
 * one's session list counts and hides (needsOf above). `notices` maps each live window to the notices its file
 * carries, and `noticed` each to the notices it told the user of, id -> time.
 */
function readAll(dir, now, kept = null, { dropAfter = 0 } = {}) {
  const merged = new Map(), live = new Set(), front = new Map(), settled = new Map(), asked = new Map(), needed = new Map();
  const notices = new Map(), noticed = new Map();
  /* The live windows marked `focused` and `notifier`. */
  const focusedIn = new Set(), notifiers = new Set();
  let names = [];
  try { names = fs.readdirSync(dir); } catch (_) { return { merged, live, front, settled, asked, needed, focusedIn, notifiers, notices, noticed }; }
  /* `kept` holds each file's parse with its inode, size and modification time, and a file with the same three is not
     read again: every window checks every file each second. On Windows a read can fail while that window renames its
     new copy into place; that read uses the kept copy instead, so the window's conversations stay in the union. */
  if (kept) for (const n of [...kept.keys()]) if (!names.includes(n)) kept.delete(n);
  /* With `dropAfter`, remove each file last written that long ago, going by the modification time of one that cannot be
     read, and keeping one whose modification time cannot be read either. */
  const mtime = (n) => { try { return fs.statSync(path.join(dir, n)).mtimeMs; } catch (_) { return now; } };
  const dropped = (n, at) => {
    if (!dropAfter || !(now - at >= dropAfter)) return false;
    try { fs.unlinkSync(path.join(dir, n)); } catch (_) { /* another window removed it */ }
    if (kept) kept.delete(n);
    return true;
  };
  for (const n of names) {
    if (!WINDOW.test(n)) continue;
    const had = kept ? kept.get(n) : null;
    let stamp = '';
    if (kept) { try { const st = fs.statSync(path.join(dir, n)); stamp = `${st.ino}:${st.size}:${st.mtimeMs}`; } catch (_) { stamp = ''; } }
    let d;
    if (had && stamp && had.stamp === stamp) d = had.d;
    else {
      try { d = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); if (kept) kept.set(n, { stamp, d }); }
      catch (_) { d = had ? had.d : null; if (!d) { if (dropAfter) dropped(n, mtime(n)); continue; } }
    }
    if (dropAfter && dropped(n, d && Number.isFinite(d.at) ? d.at : mtime(n))) continue;
    if (!d || d.format !== FORMAT || !Array.isArray(d.items) || !(now - d.at < STALE_MS)) continue;
    live.add(n);
    if (d.focused === true) focusedIn.add(n);
    if (d.notifier === true) notifiers.add(n);
    front.set(n, new Set((Array.isArray(d.front) ? d.front.slice(0, MAX_ITEMS) : [])
      .filter((p) => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string').map((p) => keyOf(p[0], p[1]))));
    const notes = new Map(), questions = new Map();
    for (const p of Array.isArray(d.settled) ? d.settled.slice(0, MAX_ITEMS) : []) {
      if (!Array.isArray(p) || typeof p[0] !== 'string' || typeof p[1] !== 'string' || !Number.isFinite(p[2])) continue;
      const k = keyOf(p[0], p[1]);
      if (!(notes.get(k) >= p[2])) notes.set(k, p[2]);
      if (Number.isFinite(p[3]) && !(questions.get(k) >= p[3])) questions.set(k, p[3]);
    }
    settled.set(n, notes);
    asked.set(n, questions);
    needed.set(n, needsOf(d));
    notices.set(n, (Array.isArray(d.notices) ? d.notices.slice(0, MAX_NOTICES) : []).map(noticeOf).filter(Boolean));
    const told = new Map();
    for (const p of Array.isArray(d.noticed) ? d.noticed.slice(0, MAX_ITEMS) : []) {
      if (Array.isArray(p) && typeof p[0] === 'string' && Number.isFinite(p[1]) && !(told.get(p[0]) >= p[1])) told.set(p[0], p[1]);
    }
    noticed.set(n, told);
    /* Windows write `needs` since a version that already marked `here`: one with none may show a conversation it
       reports without saying so. */
    const unmarked = !Array.isArray(d.needs);
    for (const raw of d.items.slice(0, MAX_ITEMS)) {
      if (!raw || typeof raw.sourceId !== 'string' || typeof raw.sessionId !== 'string') continue;
      const { activity, unseen, legacy } = reading(raw);
      if (!activity || (activity === 'stopped' && !unseen && raw.here !== true)) continue;
      const k = keyOf(raw.sourceId, raw.sessionId);
      const title = clip(raw.title, MAX_TITLE);
      /* Only `steward` says whether it is a supervisor. A crown that a title in these files may still carry is taken off
         with the other marks and says nothing. */
      const steward = raw.steward === true;
      const it = { key: k, from: new Set([n]), sourceId: raw.sourceId, sessionId: raw.sessionId, source: clip(raw.source, 40) || raw.sourceId,
        title: titleMarks.withMarks(title) || raw.sessionId, steward, cwd: typeof raw.cwd === 'string' ? raw.cwd : '', activity,
        unseen, legacy, here: raw.here === true, lastActiveAt: Number.isFinite(raw.lastActiveAt) ? raw.lastActiveAt : 0,
        lastUserAt: Number.isFinite(raw.lastUserAt) && raw.lastUserAt > 0 ? raw.lastUserAt : 0,
        lastReplyAt: Number.isFinite(raw.lastReplyAt) && raw.lastReplyAt > 0 ? raw.lastReplyAt : 0,
        quietAt: Number.isFinite(raw.quietAt) && raw.quietAt > 0 ? raw.quietAt : 0,
        lastTurnByUser: raw.lastTurnByUser !== false, lastTurnBySupervisor: raw.lastTurnBySupervisor === true,
        waitingFor: activity === 'waiting' ? waitReason.reasonOf(raw.waitingFor, true) : null,
        alarm: raw.alarm === true, endedWork: mergeEnded(raw.endedWork), failed: newerFailed(raw.failed), led: raw.led === true, temp: raw.temp === true, unmarked,
        /* The windows that show it, by their file's name, which the Global Conversations tab names. */
        shownBy: new Set(raw.here === true ? [n] : []) };
      const had = merged.get(k);
      if (!had) { merged.set(k, it); continue; }
      const one = it.here !== had.here;
      const win = one ? (it.here ? it : had) : RANK[activity] < RANK[had.activity] ? it : had;
      win.from = new Set([...had.from, n]);
      win.unseen = had.unseen || unseen;
      win.legacy = had.legacy && legacy;
      win.here = had.here || it.here;
      win.shownBy = new Set([...had.shownBy, ...it.shownBy]);
      win.alarm = had.alarm || it.alarm;
      /* When both reports are equally new, false wins: a report without lastTurnByUser can come from a source that does
         not write it. */
      win.lastTurnByUser = it.lastActiveAt > had.lastActiveAt ? it.lastTurnByUser
        : had.lastActiveAt > it.lastActiveAt ? had.lastTurnByUser : had.lastTurnByUser && it.lastTurnByUser;
      /* The same for lastTurnBySupervisor, true winning between equally new reports. */
      win.lastTurnBySupervisor = it.lastActiveAt > had.lastActiveAt ? it.lastTurnBySupervisor
        : had.lastActiveAt > it.lastActiveAt ? had.lastTurnBySupervisor : had.lastTurnBySupervisor || it.lastTurnBySupervisor;
      win.led = had.led || it.led;
      win.temp = had.temp || it.temp;
      win.unmarked = had.unmarked || it.unmarked;
      win.lastActiveAt = Math.max(had.lastActiveAt, it.lastActiveAt);
      win.lastUserAt = Math.max(had.lastUserAt, it.lastUserAt);
      win.lastReplyAt = Math.max(had.lastReplyAt, it.lastReplyAt);
      win.quietAt = Math.max(had.quietAt, it.quietAt);
      win.endedWork = mergeEnded(had.endedWork, it.endedWork);
      win.failed = newerFailed(had.failed, it.failed);
      win.waitingFor = win.activity !== 'waiting' ? null : one ? win.waitingFor : waitReason.better(had.waitingFor, it.waitingFor);
      merged.set(k, win);
    }
  }
  for (const it of merged.values()) it.kind = kindOf(it);
  return { merged, live, front, settled, asked, needed, focusedIn, notifiers, notices, noticed };
}

/* The text of the notification about conversation `it`. A waiting conversation's reason is named where the source gave
   one, with the plan's question or what the call to approve is about after it; `several` puts the source's name
   first. */
function message(it, { several }) {
  const name = `${several ? it.source + ': ' : ''}"${it.title}"`;
  if (it.kind !== 'waiting') return `${name} finished.`;
  const r = waitReason.reasonOf(it.waitingFor, true);
  let text = r && r.kind === 'planQuestion' && r.text ? r.text : waitReason.subject(r);
  if (text.length > MAX_SHOWN_QUESTION) text = text.slice(0, MAX_SHOWN_QUESTION - 1).trimEnd() + '…';
  return text ? `${name} ${waitReason.predicate(r)}: ${text}${/[.?!…]$/.test(text) ? '' : '.'}` : `${name} ${waitReason.predicate(r)}.`;
}

/* A notification of the operating system has Claude Code's own words: the conversation's title, cut at a word to at
   most SYSTEM_TITLE characters, or the agent's name when it has none, over one line for what it needs. The words call
   the agent what Claude Code's notifications call Claude (AGENT_WORDS), and say that the agent stopped unexpectedly
   when its latest turn ended with an error. */
const SYSTEM_TITLE = 60;
const AGENT_WORDS = { 'Claude Code': 'Claude' };
/* Control characters, and those that change the direction of the text after them. */
const UNSHOWN = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
function shortTitle(text) {
  const chars = Array.from(String(text || '').replace(UNSHOWN, '').replace(/\s+/g, ' ').trim());
  if (chars.length <= SYSTEM_TITLE) return chars.join('');
  const cut = chars.slice(0, SYSTEM_TITLE - 1).join('');
  const space = cut.search(/\s\S*$/);
  const words = space === -1 ? '' : cut.slice(0, space).trimEnd();
  return `${Array.from(words).length > SYSTEM_TITLE / 2 ? words : cut.trimEnd()}…`;
}
function systemNotice(it) {
  const product = clip(it.source, 40) || clip(it.sourceId, 40) || 'Agent Tower';
  const agent = AGENT_WORDS[product] || product;
  const own = it.title && it.title !== it.sessionId ? shortTitle(titleMarks.withoutMarks(it.title)) : '';
  const body = it.kind === 'waiting' ? `${agent} needs your answer.` : it.failed ? `${product} stopped unexpectedly.` : `${agent} is ready for your next message.`;
  return { tag: it.key || keyOf(it.sourceId, it.sessionId), title: own || product, body, sourceId: String(it.sourceId), sessionId: String(it.sessionId), kind: it.kind };
}

/*
 * `lookedAt(item)` answers whether this window shows that conversation in front now, and `shownHere(item)` whether it
 * shows it in any tab or a side bar; `led(item)` whether this window knows a supervisor manages it, and
 * `temporary(item)` whether it is a temporary conversation; `canWrite()` is false in Restricted Mode, where this window
 * writes nothing; `show(text, item)` puts up the notification for that conversation. `settings()` gives { enabled,
 * finished, waiting, system }. `system`, src/system-notices.js's registry or null, puts up the notifications of the
 * operating system: ready(), show(notice) and close(tags). `project()` is the key of this window's project, '' while
 * it has none, and `showNotices(kind, notices)` puts up the one notification of those notices of that kind
 * ([{ id, kind, project, at, data }], oldest first) that this window tells the user of.
 */
function createAttention({ dir = path.join(sharedHome(), ATTENTION_DIR), windowId, now = Date.now, focused, lookedAt = () => false,
  shownHere = () => false, led = () => false, temporary = () => false, settings, canWrite = () => true, show, paint = () => {}, several = () => false, log = () => {},
  system = null, batchMs = BATCH_MS, warmupMs = WARMUP_MS, stableMs = STABLE_MS, preciseMs = PRECISE_MS, project = () => '', showNotices = null }) {
  const ownName = `${windowId}.json`;
  const own = path.join(dir, ownName);
  const startedAt = now();
  let written = '', writtenAt = 0, union = null, timer = null, closed = false, hadFocus = false;
  /* The notices this window made and no window has told yet, and [id, at] of each notice this window told the user of;
     the notices of the other live windows and the ids they told, as of the last refresh. */
  let ownNotices = [], noticed = [], noticeSeq = 0;
  let noticesElsewhere = [], noticedElsewhere = new Map();
  /* What this window marks its file with (`focused`, `notifier`), and the other live windows so marked, as of the last
     refresh. */
  let ownFocused = false, ownNotifier = false, focusedElsewhere = new Set(), notifiersElsewhere = new Set();
  /* key -> kind: the notifications of the operating system this window has up. */
  const posted = new Map();
  const systemReady = () => { try { return !!system && system.ready() === true; } catch (_) { return false; } };
  const lastRead = new Map();
  /* key -> { kind, queuedAt }: what this window would have shown while it did not have the focus. */
  const missed = new Map();
  /* [sourceId, sessionId, at] or [sourceId, sessionId, at, asked]: the conversations this window told the user about,
     newest last. */
  let told = [];
  /* key -> the latest time another live window told the user about that conversation, as of the last refresh. */
  let toldElsewhere = new Map();
  /* key -> the newest `asked` in the other live windows' entries for that conversation. */
  let askedElsewhere = new Map();
  const askedHere = (k) => told.reduce((a, p) => (Number.isFinite(p[3]) && p[3] > a && keyOf(p[0], p[1]) === k ? p[3] : a), 0);
  const known = (it) => { const a = askedOf(it); return a > 0 && Math.max(askedHere(it.key), askedElsewhere.get(it.key) || 0) >= a; };
  const stale = (it, t) => { const a = askedOf(it);
    return !!(it && it.kind === 'waiting' && it.waitingFor && it.waitingFor.kind === 'planQuestion') && !(a > 0 && t - a < QUESTION_FRESH_MS); };
  /* What this window last reported, and the keys it shows in front, sorted. */
  let ownItems = [], ownFront = [];
  /* Each live window's file, by name, with the project it wrote in it, as of the last refresh. */
  let windowNames = new Map();
  /* What this window's session list counts and hides (setNeeds), and the same of the other live windows as of the last
     refresh, each conversation once. */
  let ownNeeds = { project: '', needs: [], quiet: [] };
  let away = { rows: [], quiet: new Set() };
  /* The keys some window with the focus shows in front, as of the last refresh. */
  let looking = new Set();
  const pending = new Map();
  /* key -> { activity, kind, at, from, stoppedAt, byUser, owed }: each conversation as last seen in the union.
     `stoppedAt` is when it stopped with an unread reply after working, until it is announced. */
  const last = new Map();
  /* key -> the newest lastActiveAt this window has read for that conversation. A turn that starts and ends between two
     reads is never seen working, and a newer lastActiveAt is what shows it ran. A source's lastReplyAt, when it gives one,
     is used instead, since a rename or a hook's note also makes a conversation active. */
  const activeSeen = new Map();

  const isFocused = () => { try { return focused() === true; } catch (_) { return false; } };
  /* key -> when this window stopped showing that conversation. The lists held at that moment can still show a wait the
     user answered just before closing its tab, so the conversation is left out of notices and of the count until its
     source answers a request made after the close. */
  const leftAt = new Map();
  let shownBefore = new Set();
  /* The keys of conversations that were waiting when this window stopped showing them, until the hold ends. */
  const leftWaiting = new Set();
  const askedAt = new Map();
  const held = (k) => leftAt.has(k);

  function write() {
    if (closed || !canWrite()) return;
    const front = ownFront.map((k) => JSON.parse(k));
    const text = JSON.stringify([ownItems, front, told, ownNeeds, ownFocused, ownNotifier, ownNotices, noticed]);
    if (text === written && now() - writtenAt < BEAT_MS) return;
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const marks = Object.assign(ownFocused ? { focused: true } : {}, ownNotifier ? { notifier: true } : {},
        ownNotices.length ? { notices: ownNotices } : {}, noticed.length ? { noticed } : {});
      writeAtomic(own, JSON.stringify(Object.assign({ format: FORMAT, at: now(), items: ownItems, front, settled: told }, marks, ownNeeds)) + '\n', 0o600);
      written = text;
      writtenAt = now();
    } catch (e) { log('attention: writing ' + own + ': ' + ((e && e.message) || e)); }
  }

  const seeActive = (k, active) => {
    if (activeSeen.has(k) && !(active > activeSeen.get(k))) return;
    activeSeen.delete(k);
    activeSeen.set(k, active);
    if (activeSeen.size > MAX_SEEN) activeSeen.delete(activeSeen.keys().next().value);
  };

  function publish(lists) {
    if (closed) return;
    for (const l of lists || []) if (l && Number.isFinite(l.askedAt)) askedAt.set(String(l.sourceId), l.askedAt);
    /* A stopped conversation with nothing unseen is left out of this window's file, so its reply time is noted here from
       the list: marked unread later, it would otherwise look like a turn that ran between two reads. */
    for (const { sourceId, conversations } of lists || []) {
      for (const c of conversations || []) {
        if (!c || c.running === false || !c.sessionId) continue;
        const { activity, unseen } = reading(c);
        if (activity && unwritten(activity, unseen)) seeActive(keyOf(sourceId, c.sessionId), activeAt(c));
      }
    }
    if (!canWrite()) return;
    ownItems = itemsOf(lists, here, { led, temporary });
    write();
  }

  /* `rows` as the session list's needing() gives them, `quiet` the [sourceId, sessionId] of the rows it would count but
     hides, `project` the label the list gives the window's project. `facts` is what the list knows of the conversations
     this window shows, [{ sourceId, sessionId, procs, createdAt, archived }], for the Supervisor panel of a window
     whose own list has no row of them (src/supervisors/window.js), and `domain` the pid domain of this machine. */
  function setNeeds({ project = '', rows = [], quiet = [], facts = [], domain = '' } = {}) {
    if (closed) return;
    ownNeeds = { project: clip(project, MAX_PROJECT),
      needs: (rows || []).slice(0, MAX_ITEMS).map((r) => ({ sourceId: String(r.sourceId), sessionId: String(r.sessionId), title: clip(r.title, MAX_TITLE),
        cwd: typeof r.cwd === 'string' ? r.cwd : '', dialog: r.dialog === true, questions: Number.isInteger(r.questions) && r.questions > 0 ? r.questions : 0,
        waitingFor: waitReason.reasonOf(r.waitingFor) })),
      quiet: (quiet || []).slice(0, MAX_ITEMS).filter((p) => Array.isArray(p)).map((p) => [String(p[0]), String(p[1])]),
      ...(facts && facts.length ? { domain: String(domain || '').slice(0, 200), facts: facts.slice(0, MAX_ITEMS).filter((f) => f && f.sourceId && f.sessionId)
        .map((f) => Object.assign({ sourceId: String(f.sourceId), sessionId: String(f.sessionId) }, procsOf(f.procs).length ? { procs: procsOf(f.procs) } : {},
          Number(f.createdAt) > 0 ? { createdAt: Number(f.createdAt) } : {}, f.archived === true ? { archived: true } : {})) } : {}) };
    write();
  }

  const inFront = (it) => { try { return lookedAt(it) === true; } catch (_) { return false; } };
  const here = (it) => { try { return shownHere(it) === true; } catch (_) { return false; } };

  /* Notes in this window's file that the user has been told about `items`, or already had them in front of them. */
  function settle(items) {
    if (!items.length) return;
    const t = now(), keys = new Set(items.map((it) => it.key));
    /* An entry keeps the `asked` it had: a notice of any other wait does not tell the user of a newer plan question. */
    const note = (it) => { const a = Math.max(askedOf(it), askedHere(it.key));
      return a > 0 ? [it.sourceId, it.sessionId, t, a] : [it.sourceId, it.sessionId, t]; };
    const fresh = items.map(note);
    told = told.filter((p) => t - p[2] < SETTLED_MS && !keys.has(keyOf(p[0], p[1]))).concat(fresh).slice(-MAX_ITEMS);
    write();
  }

  /* Shows a notification for each of `items` that this window does not show and no focused window has in front; all of
     them count as told. */
  function tell(items) {
    settle(items);
    const fresh = items.filter((it) => !looking.has(it.key) && !inFront(it) && !here(it));
    if (!fresh.length) return;
    const named = several();
    for (const it of fresh) {
      try { show(message(it, { several: named }), it); } catch (e) { log('attention: showing: ' + ((e && e.message) || e)); }
    }
  }

  /* A notification uses what the windows report when it is shown, which can name a tool no window knew of when the
     change was first seen. */
  function flush() {
    timer = null;
    if (closed) return;
    const s = settings(), t = now();
    const items = [], later = [], old = [];
    for (const it of pending.values()) {
      const cur = union && union.get(it.key);
      if (!cur || cur.kind !== it.kind || s[it.kind] === false || known(cur) || (cur.kind === 'finished' && hushed(cur))) continue;
      if (stale(cur, t)) { old.push(cur); continue; }
      if (held(it.key)) { later.push(it); continue; }
      cur.queuedAt = it.queuedAt;
      if (cur.kind === 'waiting' && waitReason.detail(cur.waitingFor) === 1 && t - it.queuedAt < preciseMs) later.push(cur);
      else items.push(cur);
    }
    pending.clear();
    settle(old);
    for (const it of later) pending.set(it.key, it);
    if (later.length) timer = setTimeout(flush, batchMs);
    if (!s.enabled || !items.length) return;
    if (isFocused()) { tell(items); return; }
    for (const it of items) {
      missed.delete(it.key);
      missed.set(it.key, { kind: it.kind, queuedAt: it.queuedAt });
      if (missed.size > MAX_ITEMS) missed.delete(missed.keys().next().value);
    }
    if (s.system === true && !focusedElsewhere.size && puts()) putUp(items);
  }

  /* Whether this window is the one to put up notifications of the operating system: one that can, whose file name sorts
     first of the live windows marked `notifier`. */
  const puts = () => ownNotifier && systemReady() && [...notifiersElsewhere].every((n) => ownName < n);
  function putUp(items) {
    for (const it of items) {
      const notice = systemNotice(it);
      let up = false;
      try { up = system.show(notice) === true; } catch (e) { log('attention: system notification: ' + ((e && e.message) || e)); }
      if (!up) continue;
      posted.delete(it.key);
      posted.set(it.key, it.kind);
      if (posted.size > MAX_ITEMS) posted.delete(posted.keys().next().value);
    }
  }
  function takeDown(keys) {
    if (!keys.length) return;
    for (const k of keys) posted.delete(k);
    try { system.close(keys); } catch (e) { log('attention: system notification: ' + ((e && e.message) || e)); }
  }

  /* ── Notices about the project, told once on this machine (top of this file) ── */
  const projectKey = () => { try { const k = project(); return typeof k === 'string' ? k : ''; } catch (_) { return ''; } };
  const toldNotice = (id) => noticedElsewhere.has(id) || noticed.some((p) => p[0] === id);
  /* Makes a notice of `kind` about this window's project, with `data` for showNotices(); its id, or '' when this window
     writes no file or has no project. */
  function announce(kind, data) {
    let writes = false;
    try { writes = canWrite() === true; } catch (_) { writes = false; }
    const key = projectKey();
    if (closed || !writes || !key || typeof kind !== 'string' || !kind) return '';
    const n = noticeOf({ id: `${windowId}-${(++noticeSeq).toString(36)}`, kind, project: key, at: now(), data });
    if (!n) { log(`attention: a ${kind} notice not made: its data is not an object of at most ${MAX_NOTICE_DATA} characters`); return ''; }
    const t = n.at;
    ownNotices = ownNotices.filter((x) => t - x.at < SETTLED_MS).concat([n]).slice(-MAX_NOTICES);
    write();
    tellNotices();
    return n.id;
  }
  /* With the focus, tells the user of the notices about this window's project that no window has told yet, one
     notification for each kind, and notes them told. */
  function tellNotices() {
    if (closed || !showNotices || !isFocused()) return;
    let writes = false;
    try { writes = canWrite() === true; } catch (_) { writes = false; }
    const key = projectKey(), t = now();
    if (!writes || !key) return;
    const seen = new Set();
    const due = ownNotices.concat(noticesElsewhere).filter((n) => {
      if (seen.has(n.id)) return false;
      seen.add(n.id);
      return n.project === key && t - n.at < SETTLED_MS && !toldNotice(n.id);
    }).sort((a, b) => a.at - b.at);
    if (!due.length) return;
    const ids = new Set(due.map((n) => n.id));
    noticed = noticed.filter((p) => t - p[1] < SETTLED_MS && !ids.has(p[0])).concat(due.map((n) => [n.id, t])).slice(-MAX_ITEMS);
    ownNotices = ownNotices.filter((n) => !ids.has(n.id));
    write();
    const kinds = new Map();
    for (const n of due) { if (!kinds.has(n.kind)) kinds.set(n.kind, []); kinds.get(n.kind).push(n); }
    for (const [kind, list] of kinds) {
      try { showNotices(kind, list); } catch (e) { log('attention: showing a notice: ' + ((e && e.message) || e)); }
    }
  }
  /* What the other windows' files say of the notices, from a readAll(); drops this window's own notices that another
     window told or that are older than SETTLED_MS, and its notes older than that. */
  function readNotices(notices, told, t) {
    noticesElsewhere = [];
    for (const [n, list] of notices) if (n !== ownName) noticesElsewhere.push(...list);
    noticedElsewhere = new Map();
    for (const [n, ids] of told) {
      if (n === ownName) continue;
      for (const [id, at] of ids) if (!(noticedElsewhere.get(id) >= at)) noticedElsewhere.set(id, at);
    }
    const keep = ownNotices.filter((n) => t - n.at < SETTLED_MS && !noticedElsewhere.has(n.id));
    const notes = noticed.filter((p) => t - p[1] < SETTLED_MS);
    if (keep.length !== ownNotices.length || notes.length !== noticed.length) { ownNotices = keep; noticed = notes; write(); }
  }

  /* On getting the focus, shows what this window kept while it had no focus, leaving out conversations that moved on
     since and those another window told the user about after they were kept. Each window reads the shared files on its own timer, so a window that told
     the user of a change can have done so up to a batch before this one saw it. */
  function replay() {
    if (!missed.size) return;
    const s = settings(), kept = [...missed.entries()];
    missed.clear();
    if (!s.enabled) return;
    const due = [], old = [], t = now();
    for (const [k, m] of kept) {
      const cur = union && union.get(k);
      if (!cur || cur.kind !== m.kind || s[m.kind] === false || known(cur) || (cur.kind === 'finished' && hushed(cur))) continue;
      if (toldElsewhere.get(k) >= m.queuedAt - batchMs) continue;
      if (stale(cur, t)) { old.push(cur); continue; }
      due.push(Object.assign({}, cur, { queuedAt: m.queuedAt }));
    }
    settle(old);
    tell(due);
  }

  /* Reads every window's file and acts on what changed since the last read. Returns the union less the conversations
     the user is looking at. */
  function refresh() {
    if (closed) return [];
    const t = now();
    let writes = false;
    try { writes = canWrite() === true; } catch (_) { writes = false; }
    const { merged: next, live, front, settled, asked, needed, focusedIn, notifiers, notices, noticed: toldIds } = readAll(dir, t, lastRead, { dropAfter: writes ? DROP_MS : 0 });
    readNotices(notices, toldIds, t);
    windowNames = new Map([...live].map((n) => [n, (needed.get(n) || {}).project || '']));
    focusedElsewhere = new Set([...focusedIn].filter((n) => n !== ownName));
    notifiersElsewhere = new Set([...notifiers].filter((n) => n !== ownName));
    const rows = new Map(), quiet = new Set();
    for (const [n, l] of needed) {
      if (n === ownName) continue;
      for (const r of l.rows) if (!rows.has(r.key)) rows.set(r.key, r);
      for (const k of l.quiet) quiet.add(k);
    }
    away = { rows: [...rows.values()], quiet };
    const focus = isFocused();
    let s = {};
    try { s = settings() || {}; } catch (_) { s = {}; }
    const canPut = !!s.enabled && s.system === true && systemReady();
    const mine = focus ? [...next.values()].filter((it) => it.kind && inFront(it)).map((it) => it.key).sort() : [];
    /* A change of the marks goes out at once to a file this window has written already; a window that has written
       none yet puts them in its first. */
    const marked = (focus !== ownFocused || canPut !== ownNotifier) && written !== '';
    ownFocused = focus;
    ownNotifier = canPut;
    if (mine.join('\n') !== ownFront.join('\n') || marked) { ownFront = mine; write(); }
    looking = new Set(mine);
    for (const [n, keys] of front) if (n !== ownName) for (const k of keys) looking.add(k);
    toldElsewhere = new Map();
    for (const [n, notes] of settled) {
      if (n === ownName) continue;
      for (const [k, at] of notes) if (!(toldElsewhere.get(k) >= at)) toldElsewhere.set(k, at);
    }
    askedElsewhere = new Map();
    for (const [n, questions] of asked) {
      if (n === ownName) continue;
      for (const [k, at] of questions) if (!(askedElsewhere.get(k) >= at)) askedElsewhere.set(k, at);
    }
    const shownNow = new Set([...next.values()].filter((it) => here(it)).map((it) => it.key));
    for (const k of shownBefore) {
      if (shownNow.has(k) || !next.has(k)) continue;
      leftAt.set(k, t);
      /* A wait the user had in front of them goes on with no tab of it, as in the conversation host: it is announced
         once the hold below ends, as a new wait would be. */
      if (next.get(k).kind === 'waiting') leftWaiting.add(k);
    }
    for (const k of shownNow) leftWaiting.delete(k);
    for (const k of shownNow) leftAt.delete(k);
    shownBefore = shownNow;
    for (const [k, at] of leftAt) {
      const it = next.get(k), asked = it ? askedAt.get(String(it.sourceId)) || 0 : 0;
      if (!it || asked > at || t - at >= HOLD_MS) leftAt.delete(k);
    }
    const warm = t - startedAt >= warmupMs;
    const queue = (k, it) => {
      const had = pending.get(k);
      it.queuedAt = had ? had.queuedAt : t;
      pending.set(k, it);
      if (!timer) timer = setTimeout(flush, batchMs);
    };
    for (const [k, it] of next) {
      if (held(k)) continue;
      const was = last.get(k);
      const left = leftWaiting.delete(k);
      const seenActive = activeSeen.has(k) ? activeSeen.get(k) : startedAt + warmupMs;
      const rec = { activity: it.activity, kind: it.kind, at: t, from: it.from, stoppedAt: 0, byUser: false, owed: !!(was && was.owed) };
      if (it.kind === 'waiting') {
        if (warm && !known(it) && (left || !(was && was.kind === 'waiting' && t - was.at < REMEMBER_MS))) {
          if (stale(it, t)) settle([it]); else queue(k, it);
        }
      } else if (it.kind === 'finished') {
        const lately = !(it.lastActiveAt > 0) || t - it.lastActiveAt <= FRESH_MS;
        const worked = (!!was && (was.activity === 'working' || (was.activity === 'background' && lately))) || it.lastActiveAt > seenActive;
        if (was && was.stoppedAt) rec.stoppedAt = was.stoppedAt;
        else if (warm && (!was || was.kind !== 'finished') && (worked || it.legacy)) rec.stoppedAt = t;
        /* A turn a supervisor's message for the user started counts here as one the user did not start. */
        const mine = it.lastTurnByUser !== false && it.lastTurnBySupervisor !== true;
        if (rec.stoppedAt) rec.byUser = mine;
        if (rec.stoppedAt && t - rec.stoppedAt >= stableMs) {
          rec.stoppedAt = 0;
          if ((mine || rec.owed) && !hushed(it)) queue(k, it);
          rec.owed = false;
        }
      } else if (it.activity === 'stopped') rec.owed = false;
      else if (was && was.stoppedAt && was.byUser) rec.owed = true;
      last.set(k, rec);
      seeActive(k, it.lastActiveAt);
    }
    /* A conversation that left the union moved on if a window that reported it is still writing; if all its windows
       went, it is remembered for a while. */
    for (const k of leftWaiting) if (!next.has(k)) leftWaiting.delete(k);
    for (const [k, was] of last) {
      if (next.has(k)) continue;
      if ([...was.from].some((w) => live.has(w)) || t - was.at >= REMEMBER_MS) last.delete(k);
    }
    union = next;
    /* The user is back in a window, the setting is off, or the conversation moved on: its notification of the operating
       system comes down. */
    if (posted.size) {
      const back = focus || focusedElsewhere.size > 0 || !s.enabled || s.system !== true;
      takeDown([...posted].filter(([k, kind]) => back || !next.has(k) || next.get(k).kind !== kind).map(([k]) => k));
    }
    if (focus && !hadFocus) replay();
    hadFocus = focus;
    tellNotices();
    const all = [...next.values()].filter((it) => it.kind && !looking.has(it.key) && !held(it.key));
    try { paint(settings().enabled ? all : []); } catch (_) { /* the next refresh */ }
    return all;
  }

  function dispose() {
    if (posted.size) takeDown([...posted.keys()]);
    closed = true;
    if (timer) clearTimeout(timer);
    if (written) { try { fs.unlinkSync(own); } catch (_) { /* gone */ } }
  }

  /* The conversations some window reports waiting for the user, the one in front of the user included, as of the last
     refresh. The notification settings do not change it: they turn off notifications, not the count. */
  const waiting = () => (union ? [...union.values()].filter((it) => it.kind === 'waiting' && !held(it.key)) : []);
  /* The same, each reported by at least one other window. This window's own report comes from its sources' lists as of
     its last refresh, and can still hold a wait answered just before its tab closed. */
  const waitingElsewhere = () => waiting().filter((it) => [...it.from].some((n) => n !== ownName));

  const elsewhere = () => away;

  return { publish, setNeeds, refresh, dispose, waiting, waitingElsewhere, elsewhere, announce,
    items: () => (union ? [...union.values()].filter((it) => it.kind && !looking.has(it.key) && !held(it.key)) : []),
    /* All conversations the live windows reported at the last refresh, not only those that need the user. */
    all: () => (union ? [...union.values()] : []),
    /* The live windows at the last refresh, file name -> the project each wrote, and this window's file name. */
    windows: () => new Map(windowNames), ownWindow: () => ownName };
}

module.exports = { createAttention, itemsOf, readAll, message, systemNotice, shortTitle, keyOf, kindOf, hushed, ATTENTION_DIR, FORMAT, BEAT_MS, STALE_MS, DROP_MS,
  BATCH_MS, STABLE_MS, WARMUP_MS, REMEMBER_MS, SETTLED_MS, PRECISE_MS, HOLD_MS, QUESTION_FRESH_MS, SYSTEM_TITLE, MAX_NOTICES, MAX_NOTICE_DATA };
