// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Scheduled tasks view, its form and the summary a window shows when it opens call a run's outcome, a task's
 * state and the reason the scheduler gives, and how they write a time.
 *
 *   outcomeOf(run)        { text, tone, why }: tone 'ok', 'busy', 'warn' (it did not run) or 'bad' (it ran and failed,
 *                         or nobody knows how it ended); `why` the reason in words, '' for none
 *   statusOf(task, state, machine)
 *                         { text, tone, auto }: the state in words ('' for an active task), `auto` true for a pause the
 *                         scheduler made itself
 *   unsuccessful(run)     whether a run's outcome is one the summary counts as not succeeded
 *   timeText(ms, tz, now) "Mon, Dec 21, 09:03 PST" in zone `tz`, with the year when it is not `now`'s; '' for no time
 *   reasonText(reason)    a reason "<word>: <detail>" in words
 *   closedText(engine, kind)
 *                         why a task of that agent cannot run while VS Code is closed, as the form says it by its
 *                         Run while VS Code is closed box: the host cannot continue the agent's conversations with no
 *                         window (src/engines/registry.js resumesWithoutWindow), or, for kind 'new', start a new one
 *                         (startsWithoutWindow); '' for an agent whose it can
 *   tempText(engine)      why a task cannot start a temporary conversation of that agent, as the form says it by the
 *                         agent and on Save: its agent cannot start temporary conversations (src/engines/registry.js
 *                         deletes); '' for an agent that can
 *   tempRunText(temp, now)
 *                         what a run of a task whose new conversations are temporary says of its conversation
 *                         (schedules.list's `temporary`, src/agent-host/schedule-temps.js): how long it has left while
 *                         it counts down, that it was deleted once it was; '' otherwise
 *   protectedText(folder, { platform, home })
 *                         what the form says under Run while VS Code is closed for a task whose folder is one macOS
 *                         asks the user about before a program may use it (src/schedules/protected-folder.js): that
 *                         macOS can ask then, naming the program the background process runs with, and that the run needs
 *                         Allow; '' for any other folder, and on other systems
 *
 * No editor API here.
 */
const registry = require('../engines/registry');
const { placeOf } = require('../schedules/protected-folder');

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
});

/* A pause after three runs in a row that ended alike (src/schedules/scheduler.js): pausedReason `failures: <class>`, the
   class the reason's first word of a failed run, or timeout, or waiting-approval, which the view shows as Skipped, so
   those three say they were skipped. The class goes in words as a run for it says it; one with none is named as is. */
function failuresText(cls) {
  if (cls === 'waiting-approval') return `it was skipped three times in a row because ${REASONS['waiting-approval']}`;
  if (cls === 'timeout') return 'it timed out three times in a row';
  if (!cls || cls === 'failed') return REASONS.failures;
  return `${REASONS.failures} (${typeof REASONS[cls] === 'string' ? REASONS[cls] : cls})`;
}

function reasonText(reason) {
  const s = String(reason || '').trim();
  if (!s) return '';
  const i = s.indexOf(':');
  const word = i < 0 ? s : s.slice(0, i).trim(), detail = i < 0 ? '' : s.slice(i + 1).trim();
  if (word === 'failures') return failuresText(detail);
  const known = REASONS[word];
  return known ? (detail ? `${known} (${detail})` : known) : s;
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

function outcomeOf(run) {
  const o = OUTCOMES[run && run.outcome] || { text: String((run && run.outcome) || 'Unknown'), tone: 'bad' };
  return { text: o.text, tone: o.tone, why: reasonText(run && run.reason) || o.why || '' };
}
const unsuccessful = (run) => !!run && UNSUCCESSFUL.has(run.outcome);

/* An active task says nothing; a pause the user made says Paused. */
function statusOf(task, state, machine = '') {
  const t = task || {}, s = state || {};
  if (t.machine && machine && t.machine !== machine) return { text: `Runs on ${t.machineLabel || 'another machine'}`, tone: 'warn', auto: false };
  switch (s.status) {
    case 'paused': {
      const why = String(s.pausedReason || 'user');
      const word = why.split(':')[0].trim();
      if (word === 'user') return { text: 'Paused', tone: 'warn', auto: false };
      /* A model's delete of its own task stops it; the user resumes or deletes it. */
      if (word === 'model') return { text: 'Paused: its conversation asked to stop it', tone: 'warn', auto: false };
      return { text: `Paused: ${reasonText(why)}`, tone: 'bad', auto: true };
    }
    case 'pending': return { text: 'Waiting for your approval', tone: 'warn', auto: false };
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

module.exports = { outcomeOf, statusOf, unsuccessful, timeText, reasonText, closedText, tempText, tempRunText, protectedText, REASONS };
