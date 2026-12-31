// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Scheduled tasks view, its form and the summary a window shows when it opens call a run's outcome, a task's
 * state and the reason the scheduler gives, and how they write a time.
 *
 *   outcomeOf(run)        { text, tone, why }: tone 'ok', 'busy', 'warn' (it did not run) or 'bad' (it ran and failed,
 *                         or nobody knows how it ended); `why` the reason in words, '' for none. A run of a task that runs
 *                         a command (one whose record has `command`) says how its command ended: "Exit 0", "Failed: exit
 *                         code 2", "Program not found: exit code 127", "Ended by SIGSEGV", "Timed out", "Could not
 *                         start", "Stopped", and its slots skipped in a row counted ("Skipped 5 times")
 *   durationText(ms)      how long a command ran: "<1 s", "12 s", "1 min 12 s", "2 h 3 min"; '' for none
 *   statusOf(task, state, machine)
 *                         { text, tone, auto }: the state in words ('' for an active task), `auto` true for a pause the
 *                         scheduler made itself
 *   unsuccessful(run)     whether a run's outcome is one the summary counts as not succeeded; a command stopped is not
 *   timeText(ms, tz, now) "Mon, Dec 21, 09:03 PST" in zone `tz`, with the year when it is not `now`'s; '' for no time
 *   frequencyOf(schedule, tz, { lang, now })
 *                         { text, title }: how often a task runs, in the language `lang` (text.js): "Every day at 09:00 ·
 *                         0 9 * * *", "Every 30 minutes", "Once · Dec 22, 14:17"; the words of a cron line come before the
 *                         line as written, and only for its common shapes (cronWords), a line of another shape being
 *                         written alone. The times are wall times in the task's zone `tz`, the zone of its next run.
 *                         `title`, the hover text, is the whole schedule and the zone. Both '' with no schedule.
 *   removalText(at, now, lang)
 *                         how long a one-time task that has run has left before the scheduler removes it at `at`:
 *                         "Removed automatically in 3 days", in days, then hours, then minutes
 *   reasonText(reason)    a reason "<word>: <detail>" in words
 *   closedText(engine, kind)
 *                         why a task of that agent cannot run while VS Code is closed, as the form says it by its
 *                         Run while VS Code is closed box: the host cannot continue the agent's conversations with no
 *                         window (src/engines/registry.js resumesWithoutWindow), or, for kind 'new', start a new one
 *                         (startsWithoutWindow); '' for an agent whose it can
 *   tempText(engine)      why a task cannot start a temporary conversation of that agent, as the form says it by the
 *                         agent and on Save: its agent cannot start temporary conversations (src/engines/registry.js
 *                         deletes); '' for an agent that can, also one that can only with a recent enough program
 *                         (deletesFrom), whose run says so when the program is older (src/agent-host/schedule-dispatch.js)
 *   tempRunText(temp, now)
 *                         what a run of a task whose new conversations are temporary says of its conversation
 *                         (schedules.list's `temporary`, src/agent-host/schedule-temps.js): how long it has left while
 *                         it counts down, that it was deleted once it was; '' otherwise
 *   protectedText(folder, { platform, home })
 *                         what the form says under Run while VS Code is closed for a task whose folder is one macOS
 *                         asks the user about before a program may use it (src/schedules/protected-folder.js): that
 *                         macOS can ask then, naming the program the background process runs with, and that the run needs
 *                         Allow; '' for any other folder, and on other systems
 *   wakeWhenText(when)    a command task's condition to wake its conversation: "when it fails", "when it prints
 *                         something", "every time"
 *   wakeRunText(run, { title, tz, now })
 *                         { text, tone } of what became of run `run`'s wake of conversation `title` (its record's
 *                         `wake`): "Woke Build triage: done — <its reply>", "Not delivered yet: <why>", "Held until the
 *                         task is resumed", "Merged into the run at 07:00", "Not sent: the same failure woke it 3 times in a
 *                         row", "Gave up after 24 hours: <why>", "No wake: it succeeded"; null for a run with none
 *   wakeRowText(item)     { text, tone } of a task's results waiting or not delivered, under its row: its state's
 *                         wakePending, else its latest run's wake given up or held back; null for none
 *   labelOf(name, number) how a title or a message names a task: '#3 "Morning triage"', its number (schedules.list's
 *                         `number`, the scheduler's) before its name in quotes; the name alone, in quotes, for a task
 *                         that holds none; "Untitled task" for one with no name
 *
 * No editor API here.
 */
const registry = require('../engines/registry');
const { placeOf } = require('../schedules/protected-folder');
const { parseCron, wallOf, zoneOk, MACROS } = require('./from-core');
const { textFor } = require('./text');

/* What the scheduler's fixed words for a reason mean (SPEC: the run record's `reason`, the state's `pausedReason`). */
const REASONS = Object.freeze({
  'busy-slot': 'the conversation was busy',
  'queue-timeout': 'it waited over 30 minutes for its turn',
  credentials: 'the agent could not sign in',
  'program-missing': 'the agent\'s program was not found',
  'env-failed': 'the login shell\'s environment could not be read',
  'target-gone': 'the conversation is gone',
  'permission-widened': 'the conversation now runs with wider permissions than when the task was made',
  'folder-changed': 'its folder moved or changed',
  untrusted: 'its folder is not trusted',
  failures: 'it failed three times in a row',
  'approval-needed': 'it waits for your approval',
  'format-newer': 'a newer Agent Tower made it',
  'machine-other': 'it runs on another machine',
  'agent-unknown': 'its agent is not one this version of Agent Tower knows',
  'closed-unsupported': 'its agent cannot continue a conversation while no VS Code window is open',
  'dispatch-stub': 'the scheduler recorded it without sending it',
  'dispatch-error': 'sending it failed',
  'host-stopped': 'the background process stopped before it ran',
  'host-gone': 'the background process stopped while it ran',
  'catch-up-off': 'it was missed and the task does not catch up',
  'too-old': 'it was missed more than 7 days ago',
  'switched-off': 'scheduled tasks were off',
  off: 'scheduled tasks are off', busy: 'it is already running or waiting to run',
  /* What a run that sends its prompt says (src/agent-host/schedule-dispatch.js). */
  'env-incomplete': 'with no VS Code window, the agent lacks part of its settings',
  'engines-not-loaded': 'the background process had no agents loaded',
  'no-window': 'no VS Code window was open, and its agent cannot continue a conversation without one',
  'protected-folder': 'macOS may be waiting for you to allow access to its folder, or access to it was not allowed',
  'target-busy-elsewhere': 'the conversation is open in another program',
  'waiting-approval': 'the conversation was waiting for you to approve or answer something',
  drafted: 'the message waits in the conversation\'s message box in VS Code',
  uncertain: 'whether the conversation took the message is not known',
  'not-received': 'the conversation did not take the message',
  'open-failed': 'the conversation could not be opened',
  'turn-failed': 'the turn ended in an error',
  'host-let-go': 'the background process let go of the conversation before the turn ended',
  aborted: 'the turn was stopped',
  uninstalled: 'Agent Tower is not installed',
  model: 'its conversation asked to stop it',
  /* What a task that starts a new conversation says (src/agent-host/schedule-dispatch.js, schedules.js). */
  'new-off': 'tasks that start a new conversation are turned off',
  'previous-running': 'the conversation its last run started was still running',
  'settings-refused': 'the new conversation does not offer the effort or mode the task names',
  'start-failed': 'the new conversation could not be started',
  'unasked-unconfirmed': 'its new conversations would run every tool without asking, which you have not confirmed',
  'temporary-unsupported': 'its agent cannot start temporary conversations',
  /* What a task that runs a command says (src/agent-host/schedule-commands.js, src/schedules/scheduler.js). */
  exit: 'its command ended with an exit code other than 0',
  'not-found': 'its command\'s program was not found',
  signal: 'its command was ended by a signal',
  'cannot-start': 'its command could not start',
  'registry-failed': 'your user and system environment could not be read from the registry',
  stopped: 'it was stopped',
  'keeper-gone': 'the process that ran its command stopped before it recorded the end; processes it started may be left',
  'command-busy': 'the run before it was still running',
  'commands-off': 'tasks that run a command are turned off',
  'not-running': 'no command of this task is running',
  'wake-unsupported': 'this version of Agent Tower runs a command that wakes no conversation or an existing one',
  /* What a command task's wake says (src/schedules/scheduler.js). */
  'turn-running': 'the conversation was in a turn',
  'task-changed': 'the task no longer wakes that conversation',
  'task-rejected': 'the task was rejected',
  'task-expired': 'the task expired',
  expired: 'it could not be delivered within 24 hours',
  repeat: 'the same result woke the conversation three times in a row',
  quiet: 'it printed nothing',
  succeeded: 'it succeeded',
  paused: 'the task is paused',
  wake: 'it wakes the conversation when its command fails, when it prints something, or every time',
  'command-unsupported': 'a model cannot ask for a task that runs a command in this version of Agent Tower',
  'script-changed': 'its script or a file it uses changed since you approved it',
  'window-old': 'this window shows no command for it; update Agent Tower in this window',
  'command-shape': 'a model\'s command runs one script file with plain arguments',
  'command-script': 'its script cannot run as a model\'s command',
  'command-files': 'a file of its command cannot be fingerprinted',
  'command-off': 'tasks that run a command are turned off',
  'kind-fixed': 'a task keeps its type; make a new task to change it',
});

/* A pause after three runs in a row that ended alike (src/schedules/scheduler.js): pausedReason `failures: <class>`, the
   class the reason's first word of a failed run, or timeout, or waiting-approval, which the view shows as Skipped, so
   those three say they were skipped. The class goes in words as a run for it says it; one with none is named as is. */
function failuresText(cls) {
  if (cls === 'waiting-approval') return `it was skipped three times in a row because ${REASONS['waiting-approval']}`;
  if (cls === 'timeout') return 'it timed out three times in a row';
  if (/^signal /.test(String(cls))) return `its command was ended by ${String(cls).slice(7)} three times in a row`;
  if (/^wake /.test(String(cls))) {
    const w = String(cls).slice(5);
    return `its result could not be delivered three times in a row (${typeof REASONS[w] === 'string' ? REASONS[w] : w})`;
  }
  if (!cls || cls === 'failed') return REASONS.failures;
  return `${REASONS.failures} (${typeof REASONS[cls] === 'string' ? REASONS[cls] : cls})`;
}

/* The reasons whose detail says no more than their words. */
const SAID = new Set(['command-busy', 'turn-running', 'repeat', 'quiet', 'succeeded', 'task-changed', 'task-rejected', 'task-expired']);
function reasonText(reason) {
  const s = String(reason || '').trim();
  if (!s) return '';
  const i = s.indexOf(':');
  const word = i < 0 ? s : s.slice(0, i).trim(), detail = i < 0 ? '' : s.slice(i + 1).trim();
  if (word === 'failures') return failuresText(detail);
  const known = REASONS[word];
  return known ? (detail && !SAID.has(word) ? `${known} (${detail})` : known) : s;
}

const OUTCOMES = Object.freeze({
  dispatched: { text: 'Running', tone: 'busy' },
  done: { text: 'Done', tone: 'ok' },
  failed: { text: 'Failed', tone: 'bad' },
  timeout: { text: 'Timed out', tone: 'bad' },
  unknown: { text: 'Result unknown', tone: 'bad', why: 'the background process stopped after sending the prompt; look at the conversation to see what happened' },
  'waiting-approval': { text: 'Skipped', tone: 'warn', why: 'the conversation was waiting for an approval or an answer' },
  skipped: { text: 'Skipped', tone: 'warn' },
  discarded: { text: 'Not run', tone: 'warn', why: 'it was missed for longer than catching up allows' },
});
const UNSUCCESSFUL = new Set(['failed', 'timeout', 'unknown', 'waiting-approval', 'skipped', 'discarded']);

function durationText(ms) {
  const s = Math.round(Math.max(0, Number(ms) || 0) / 1000);
  if (!(Number(ms) > 0)) return '';
  if (Number(ms) < 1000) return '<1 s';
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/* How a command's run ended, in words, for a record that has `command`; null for another. */
function commandOutcome(run) {
  const c = run && run.command && typeof run.command === 'object' ? run.command : null;
  if (!c) return null;
  const word = String(run.reason || '').split(':')[0].trim();
  const detail = String(run.reason || '').split(':').slice(1).join(':').trim();
  const code = Number.isInteger(c.exitCode) ? c.exitCode : null;
  switch (run.outcome) {
    case 'dispatched': return { text: 'Running', tone: 'busy', why: '' };
    case 'done': return { text: `Exit ${code === null ? 0 : code}`, tone: 'ok', why: '' };
    /* Its own reason says the time limit: "the command ran longer than 30 minutes and was stopped". */
    case 'timeout': return { text: 'Timed out', tone: 'bad', why: detail };
    case 'skipped': {
      const n = Number(c.count) || 1;
      return { text: n > 1 ? `Skipped ${n} times` : 'Skipped', tone: 'warn', why: reasonText(run.reason) };
    }
    case 'failed':
      if (word === 'exit') return { text: `Failed: exit code ${code === null ? detail.replace(/^code /, '').split(',')[0] : code}`, tone: 'bad', why: /ended by a signal/.test(detail) ? 'it may mean it was ended by a signal' : '' };
      if (word === 'not-found') return { text: `Program not found: exit code ${code === null ? detail.replace(/^exit code /, '') : code}`, tone: 'bad', why: '' };
      if (word === 'signal') return { text: `Ended by ${detail || c.signal || 'a signal'}`, tone: 'bad', why: '' };
      if (word === 'stopped') return { text: 'Stopped', tone: 'warn', why: detail };
      if (word === 'cannot-start' || word === 'env-failed' || word === 'registry-failed') return { text: 'Could not start', tone: 'bad', why: reasonText(run.reason) };
      return null;
    default: return null;
  }
}

function outcomeOf(run) {
  const c = commandOutcome(run);
  if (c) return c;
  const o = OUTCOMES[run && run.outcome] || { text: String((run && run.outcome) || 'Unknown'), tone: 'bad' };
  return { text: o.text, tone: o.tone, why: reasonText(run && run.reason) || o.why || '' };
}
/* A command the user stopped (Stop, Delete, the setting, Stop Background Conversations) did not fail. */
const unsuccessful = (run) => !!run && UNSUCCESSFUL.has(run.outcome) && !(run.command && String(run.reason || '').split(':')[0].trim() === 'stopped');

/* An active task says nothing; a pause the user made says Paused. */
function statusOf(task, state, machine = '') {
  const t = task || {}, s = state || {};
  if (t.machine && machine && t.machine !== machine) return { text: `Runs on ${t.machineLabel || 'another machine'}`, tone: 'warn', auto: false };
  switch (s.status) {
    case 'paused': {
      const why = String(s.pausedReason || 'user');
      const word = why.split(':')[0].trim();
      if (word === 'user') return { text: 'Paused', tone: 'warn', auto: false };
      /* A model's delete of a task its conversation did not make stops it; the user deletes it or keeps it. */
      if (word === 'model') return { text: 'Paused: its conversation asked to stop it', tone: 'warn', auto: false };
      return { text: `Paused: ${reasonText(why)}`, tone: 'bad', auto: true };
    }
    /* A model's command whose files changed since the user approved them waits for the approval again, saying which. */
    case 'pending': return String(s.pausedReason || '').split(':')[0].trim() === 'script-changed'
      ? { text: `Waiting for your approval: ${String(s.pausedReason).slice(String(s.pausedReason).indexOf(':') + 1).trim()}`, tone: 'warn', auto: false }
      : { text: 'Waiting for your approval', tone: 'warn', auto: false };
    case 'done': return { text: 'Ran once; finished', tone: 'ok', auto: false };
    case 'expired': return { text: 'Expired', tone: 'warn', auto: false };
    case 'missed': return { text: 'Missed: too late to catch up', tone: 'bad', auto: false };
    case 'cancelled': return { text: 'Cancelled', tone: 'warn', auto: false };
    default: return { text: '', tone: 'ok', auto: false };
  }
}

const formats = new Map();
function formatOf(tz, year) {
  const k = `${tz}\0${year ? 1 : 0}`;
  if (formats.has(k)) return formats.get(k);
  let f = null;
  try {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined, weekday: 'short', month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}),
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'short' });
  } catch (_) { f = null; }
  if (formats.size > 100) formats.clear();
  formats.set(k, f);
  return f;
}

function closedText(engine, kind = 'conversation') {
  const d = registry.byId(engine);
  const starts = kind === 'new';
  if (d && (starts ? d.startsWithoutWindow : d.resumesWithoutWindow)) return '';
  return `${(d && d.label) || 'Its agent'} cannot ${starts ? 'start' : 'continue'} a conversation while no VS Code window is open, so this task runs only while VS Code is open.`;
}

function tempText(engine) {
  const d = registry.byId(engine);
  return d && d.deletes ? '' : `${(d && d.label) || 'Its agent'} cannot start temporary conversations.`;
}

function tempRunText(temp, now = Date.now()) {
  const t = temp && typeof temp === 'object' ? temp : {};
  if (t.state === 'deleted') return 'The temporary conversation was deleted';
  if (t.state !== 'counting' || !(Number(t.deleteAt) > 0)) return '';
  const left = Math.max(1, Math.ceil((Number(t.deleteAt) - now) / 60e3));
  return `Temporary conversation: deleted in ${left} minute${left === 1 ? '' : 's'}`;
}

function protectedText(folder, opts = {}) {
  const p = placeOf(folder, opts);
  if (!p) return '';
  return `When this task runs while VS Code is closed, macOS can ask whether the program the background process runs with, such as node, may access files in ${p.where}. `
    + 'Choose Allow then, or that run fails.';
}

function timeText(ms, tz, now = Date.now()) {
  if (!(Number(ms) > 0)) return '';
  const yearOf = (t) => { const f = formatOf(tz, true); return f ? (f.formatToParts(new Date(t)).find((p) => p.type === 'year') || {}).value : ''; };
  const f = formatOf(tz, yearOf(ms) !== yearOf(now)) || formatOf('', false);
  return f.format(new Date(ms));
}

/*
 * The shapes of a cron line that have words (cronWords), the month always *: every minute (a minute field of *, or a
 * step of N on * for an N that divides the hour, so that the gap is the same across each hour's end), every hour at a
 * minute, and at one minute of one hour every day, on some days of the week (named by number, name or range; the five
 * weekdays and the weekend have words of their own), or on some days of the month (by number). A line with both its
 * days restricted, a range or step anywhere else, a list of minutes or hours, or a month has none: what it does in words
 * would need more than these few forms, and a wrong paraphrase of a schedule is worse than none.
 */
const NUM = /^\d{1,2}$/;
const DATES = /^\d{1,2}(?:,\d{1,2})*$/;
const pad2 = (n) => String(n).padStart(2, '0');
function cronWords(line, t) {
  const full = MACROS[line.toLowerCase()] || line;
  const c = parseCron(full);
  if (c.error) return '';
  const [mi, hr, dom, mon, dow] = full.split(' ');
  if (mon !== '*') return '';
  if (hr === '*' && dom === '*' && dow === '*') {
    if (mi === '*') return t.everyMinute;
    const step = /^\*\/(\d{1,2})$/.exec(mi);
    if (step && Number(step[1]) >= 1 && 60 % Number(step[1]) === 0) return Number(step[1]) === 1 ? t.everyMinute : t.everyMinutes(Number(step[1]));
    if (NUM.test(mi)) return t.hourlyAt(Number(mi));
    return '';
  }
  if (!NUM.test(mi) || !NUM.test(hr)) return '';
  const time = `${pad2(hr)}:${pad2(mi)}`;
  if (dom === '*' && dow === '*') return t.daily(time);
  if (dom === '*' && !dow.startsWith('*')) {
    const days = [...c.dow].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
    const key = [...c.dow].sort().join();
    if (days.length === 7) return t.daily(time);
    if (key === '1,2,3,4,5') return t.weekdays(time);
    if (key === '0,6') return t.weekends(time);
    return t.weekly(days, time);
  }
  if (dow === '*' && DATES.test(dom)) return t.monthly([...c.dom].sort((a, b) => a - b), time);
  return '';
}

const AT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;
function frequencyOf(schedule, tz, { lang = 'en', now = Date.now() } = {}) {
  const s = schedule && typeof schedule === 'object' ? schedule : null;
  const none = { text: '', title: '' };
  if (!s) return none;
  const t = textFor(lang);
  const zone = String(tz || '') || 'UTC';
  if (s.type === 'every') {
    const n = Math.floor(Number(s.minutes)) || 0;
    if (!(n > 0)) return none;
    const words = n === 1 ? t.everyMinute : n === 60 ? t.everyHour : n % 60 === 0 ? t.everyHours(n / 60) : t.everyMinutes(n);
    return { text: words, title: t.zoneTitle(words, zone) };
  }
  if (s.type === 'at') {
    const m = AT.exec(String(s.at || ''));
    if (!m) return none;
    const [year, month, day] = [m[1], m[2], m[3]].map(Number);
    const thisYear = zoneOk(zone) ? wallOf(now, zone).year : new Date(now).getUTCFullYear();
    return { text: t.once({ year, month, day, time: `${m[4]}:${m[5]}` }, year !== thisYear), title: t.zoneTitle(t.onceTitle(`${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}`), zone) };
  }
  if (s.type === 'cron') {
    const line = String(s.cron || '').trim().replace(/\s+/g, ' ');
    if (!line) return none;
    const words = cronWords(line, t);
    return { text: words ? `${words} · ${line}` : line, title: t.zoneTitle(t.cronTitle(line), zone) };
  }
  return none;
}

const MINUTE_MS = 60e3, HOUR_MS = 60 * MINUTE_MS, DAY_MS = 24 * HOUR_MS;
function removalText(at, now = Date.now(), lang = 'en') {
  const r = textFor(lang).removesIn;
  const left = Number(at) - Number(now);
  if (!(left >= MINUTE_MS)) return r.soon;
  /* Hours that round to a whole day are a day. */
  if (left >= DAY_MS || Math.round(left / HOUR_MS) >= 24) return r.days(Math.max(1, Math.round(left / DAY_MS)));
  if (left >= HOUR_MS) return r.hours(Math.round(left / HOUR_MS));
  return r.minutes(Math.ceil(left / MINUTE_MS));
}

function labelOf(name, number) {
  const named = `"${String(name || '').trim() || 'Untitled task'}"`;
  return Number.isSafeInteger(number) && number > 0 ? `#${number} ${named}` : named;
}

/* A command task's condition to wake its conversation, in words. */
const WAKE_WHEN = Object.freeze({ failure: 'when it fails', output: 'when it prints something', always: 'every time' });
const wakeWhenText = (when) => WAKE_WHEN[when] || WAKE_WHEN.failure;
/* The detail of reason `r`, in words where its word is known. */
const detailText = (r) => { const t = reasonText(r); return t.charAt(0).toLowerCase() + t.slice(1); };

function wakeRunText(run, { title = 'the conversation', tz = 'UTC', now = Date.now() } = {}) {
  const w = run && run.wake && typeof run.wake === 'object' ? run.wake : null;
  if (!w) return null;
  const word = String(w.reason || '').split(':')[0].trim();
  const detail = String(w.reason || '').split(':').slice(1).join(':').trim();
  switch (w.state) {
    case 'sent': {
      if (word === 'uncertain') return { text: `Sent to ${title}, perhaps not received: ${detail || REASONS.uncertain}`, tone: 'warn' };
      if (!w.outcome) return { text: `Woke ${title}: its turn is running`, tone: 'busy' };
      if (w.outcome === 'done') return { text: `Woke ${title}: done${w.summary ? ` — ${w.summary}` : ''}`, tone: 'ok' };
      if (w.outcome === 'timeout') return { text: `Woke ${title}: its turn was still running when the task stopped waiting${w.summary ? ` — ${w.summary}` : ''}`, tone: 'warn' };
      return { text: `Woke ${title}: its turn ${w.outcome === 'failed' ? 'failed' : 'ended in a way Agent Tower does not know'}${w.reason ? ` — ${detailText(w.reason)}` : ''}`, tone: 'bad' };
    }
    case 'merged': {
      const into = String(w.mergedInto || '');
      const slot = Number(into.slice(into.lastIndexOf('-') + 1)) || 0;
      return { text: slot ? `Merged into the run at ${timeText(slot, tz, now)}` : "Merged into a later run's message", tone: 'ok' };
    }
    case 'queued': case 'handing': case 'pending':
      return { text: w.reason ? `Not delivered yet: ${detailText(w.reason)}` : 'Not delivered yet', tone: 'warn' };
    case 'held': return { text: 'Held until the task is resumed', tone: 'none' };
    case 'suppressed': return { text: 'Not sent: the same failure woke it 3 times in a row', tone: 'warn' };
    case 'given-up': return { text: word === 'expired' ? `Gave up after 24 hours: ${detailText(detail.replace(/^it was not delivered within \d+ hours;\s*/, '')) || 'it could not be delivered'}`
      : `Not delivered: ${detailText(w.reason) || 'it could not be delivered'}`, tone: 'bad' };
    case 'none': return { text: `No wake: ${word === 'stopped' ? 'it was stopped' : word === 'quiet' ? 'it printed nothing' : word === 'script-changed' ? 'its script changed while it ran' : 'it succeeded'}`, tone: word === 'script-changed' ? 'warn' : 'none' };
    default: return null;
  }
}

function wakeRowText(item) {
  const st = item && item.state && typeof item.state === 'object' ? item.state : {};
  const p = st.wakePending && typeof st.wakePending === 'object' && Number(st.wakePending.count) > 0 ? st.wakePending : null;
  if (p && p.state === 'held') return { text: 'Result held until the task is resumed', tone: 'none' };
  if (p) return { text: p.why ? `Result not delivered yet: ${detailText(p.why)}` : 'Result not delivered yet', tone: 'warn' };
  const runs = item && Array.isArray(item.lastRuns) ? item.lastRuns : [];
  const last = runs.find((r) => r && r.wake && typeof r.wake === 'object' && r.wake.state !== 'none');
  if (last && last.wake.state === 'given-up') return { text: 'Result not delivered', tone: 'bad' };
  const whom = item && item.task && item.task.target && item.task.target.kind === 'new' ? 'a new conversation' : 'the conversation';
  if (last && last.wake.state === 'suppressed') return { text: `The same failure no longer wakes ${whom} until the result changes`, tone: 'warn' };
  return null;
}

module.exports = { wakeWhenText, wakeRunText, wakeRowText, outcomeOf, durationText, statusOf, unsuccessful, timeText, reasonText, closedText, tempText, tempRunText, protectedText, frequencyOf, removalText, labelOf, REASONS };
