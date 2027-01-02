// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The form that makes or changes a scheduled task, a tab in the editor area: New Scheduled Task, or Edit #<number>
 * "<name>" for a task of the view (words.js labelOf; the name alone for one that holds no number). It is a tab rather
 * than a run of input boxes because a prompt runs to several lines and the user should see, while choosing the times,
 * when the task will run next; and it keeps what was typed while the user looks at another tab.
 *
 * Its fields: the name; the conversation it sends the prompt to, one of this machine's conversations of an agent the
 * background host runs, as the session list and the other windows' lists have them, by folder, this window's first;
 * the prompt; when, as every hour, every day, weekdays, every week, once at a time or a cron line; the time zone, the
 * reader's by default; whether a missed time is caught up; and whether it runs while VS Code is closed. Under them the
 * next three times it runs, in the task's zone and, when that is another, in the reader's, worked out each time a
 * field changes (from-core.js nextRuns).
 *
 * Run while VS Code is closed follows what the chosen conversation's agent can do (src/engines/registry.js
 * resumesWithoutWindow): for an agent whose conversations the host cannot continue with no window, the box is off and
 * greyed, with why under it (words.js closedText), and the task made runs only while VS Code is open whatever the box
 * said. Each conversation of the list carries that reason (data-closed-why), for the page to change the box as the
 * choice changes. On macOS, while the box is on and the task's folder (the chosen conversation's, or the new
 * conversation's) is one macOS asks the user about before a program may use it (src/schedules/protected-folder.js),
 * the box says under it that macOS can ask then and that the run needs Allow (words.js protectedText); each
 * conversation and each folder of a new conversation carries that sentence (data-protected-why), for the page to show
 * it as the choice and the box change.
 *
 * While agentTower.chat.scheduledNewConversations is on (deps.newOn()), the list of conversations ends with two choices
 * under Each time, Start a new conversation and Start a new temporary conversation, either of which shows the fields of
 * the new conversation in place of the conversation's: the folder
 * it works in (this window's folders first, then the folders this machine's windows recorded as trusted, deps.folders()),
 * the agent (one the background host runs whose settings are declared, registry inHost and settingsDeclared, of those
 * installed here, deps.missingAgents(), that agentTower.sessions.newConversationAgents leaves on as the form opens,
 * deps.newAgentsValue(), or with none of them the New bar's, deps.newBarAgent(), and always the one a task being
 * changed has; each carrying why it cannot run while VS Code is closed, registry startsWithoutWindow), and its model,
 * effort and mode,
 * each blank for the agent's own default. What the agent offers for those three the page asks the extension for when
 * the agent changes, which asks the host (deps.newChoices, schedules.newChoices) and fills the inputs' suggestions with
 * the answer; any value may be typed, and a run whose new conversation does not offer it fails. When the host answers
 * that the new conversations would run every tool without asking (unasked-unconfirmed), the form asks the user to
 * confirm it (deps.confirmUnasked(task, editing), its button Create Anyway or, for a task being changed, Save Anyway, as the
 * form's own), and sends the task again with the confirmation (permission.unasked).
 *
 * The temporary choice makes the new conversation's target `temporary` (src/agent-host/schedule-temps.js keeps such a
 * conversation out of the Conversations list and deletes it deps.tempMinutes() after its turn ends, unless a window
 * opens it). An agent that cannot start temporary conversations (src/engines/registry.js deletes) says so on its option
 * (data-temp-why), which the page shows under the agent while the temporary choice is made, and such a task is not
 * saved (draftError).
 *
 * While the host has tasks that run a command and agentTower.chat.scheduledCommands is on (deps.commandsOn()), Type
 * under the name chooses a task that sends a prompt or one that runs a command; a task keeps its type, so Type is greyed
 * when one is changed. A command task's fields take the place of the conversation's and the prompt's: the command (one
 * line on Windows, where several go in a .cmd file), the folder it runs in (one of the folders a new conversation may
 * work in, deps.folders(), or a folder inside one, which must exist; on Windows on a drive letter), its time limit in
 * minutes (COMMAND_MINUTES by default, 1 to COMMAND_MINUTES_MAX), and Wake: Don't wake a conversation, or, while the host
 * wakes conversations with a command's result (deps.wakeOn(), schedules.list `wakes`), one of the conversations the
 * prompt task's list offers, grouped by folder alike. A conversation chosen there shows Wake when (It fails, It prints
 * something, Every time; It fails at first, WAKE_HINTS saying what It prints something does to exit codes) and the
 * message the result comes after (the task's prompt, 1 to NOTE_MAX characters), and, for an agent whose conversations
 * the host cannot continue with no window, that its result waits for a window (wakeText, on the option's
 * data-wake-why). Two fixed sentences under the command say that it runs as the user in a shell Agent Tower does not
 * check, and where its environment comes from (COMMAND_HINTS). Such a task runs while VS Code is closed whatever its
 * folder's agent; on macOS the box says what macOS asks of its folder, which the next times that come back with each
 * change carry (fenced). When the host answers that the conversation it wakes runs every tool without asking
 * (unasked-unconfirmed), the form asks the user to confirm it as for a new conversation's mode (deps.confirmUnasked(task, editing),
 * which says why for a command), and sends the task again with the confirmation.
 *
 * While the host also wakes a new conversation each time (deps.wakeNewOn(), schedules.list `wakes`), Wake ends with the
 * two choices of the prompt task's list under Each time, Start a new conversation and Start a new temporary
 * conversation, either of which shows the new conversation's fields under Wake as a prompt task's choice does: its
 * folder, agent, model, effort and mode, checked alike, and for an agent that cannot start a conversation with no
 * window that its result waits for one (wakeNewText, on the agent's data-wake-why). Such a task is confirmed as a
 * prompt task that starts new conversations is when they would run every tool without asking.
 *
 * The page posts the fields as they are (draftOf in its script) and the extension turns them into a task (taskOf),
 * checks them (draftError) and sends schedules.create, or schedules.update with the revision the form was opened at
 * and only the fields that changed. When the scheduler answers that the task changed meanwhile, the form says so and
 * offers to open it again with what it is now.
 *
 *   presetOf(schedule), scheduleOf(draft), draftError(draft, opts), taskOf(draft, choice, opts), patchOf(task, next),
 *   choicesOf(rows, opts), newAgents(), formHtml(m), formShell(content, nonce, cspSource)
 *   createForms({ vscode, client, choices(), readerZone(), now(), say, onSaved(), newOn(), folders(), newChoices(engine),
 *     confirmUnasked(task, editing), newAgentsValue(), newBarAgent(), missingAgents(), commandsOn(), isFolder(path), platform, home })
 *     -> { open(item, opts), isOpen(id),
 *     dispose }
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const words = require('./words');
const editMenu = require('../edit-menu');
const registry = require('../engines/registry');
const { nextRuns, scheduleError, zoneOk, wallOf, atLocal, instantOf } = require('./from-core');

const FORM = 'agentTower.scheduledTaskForm';
const PROMPT_MAX = 20000;
const NAME_MAX = 100;
/* A command's length, and its time limit in minutes (src/schedules/scheduler.js COMMAND_LINE_MAX, COMMAND_MINUTES). */
const COMMAND_MAX = 4000;
const COMMAND_MINUTES = 30;
const COMMAND_MINUTES_MAX = 1440;
const KIND_FIXED = 'A task keeps its type. Make a new task to change it.';
/* The longest a command's message before its result is (src/schedules/scheduler.js NOTE_MAX). */
const NOTE_MAX = 20000;
/* What the form says of waking a conversation with a command's result. */
const WAKE_WHEN = Object.freeze([['failure', 'It fails'], ['output', 'It prints something'], ['always', 'Every time']]);
const WAKE_HINTS = Object.freeze({
  output: 'Exit codes are only recorded: it counts as failed only when it times out, cannot start, cannot find its program or is killed.',
  note: 'Agent Tower adds the result after it: the exit code, how long the command ran, the path of its log and the last 40 lines of its output.',
});
/* Why a command's result waits for a window before it reaches a conversation of agent `engine`, '' where it does not;
   and before it reaches a new one. */
const wakeText = (engine) => { const d = registry.byId(String(engine || '')); return d && !d.resumesWithoutWindow ? `${d.label} cannot continue a conversation while no VS Code window is open: the command runs, and its result waits for a window.` : ''; };
const wakeNewText = (engine) => { const d = registry.byId(String(engine || '')); return d && !d.startsWithoutWindow ? `${d.label} cannot start a conversation while no VS Code window is open: the command runs, and its result waits for a window.` : ''; };
/* What the form says under a command on each system. */
const COMMAND_HINTS = Object.freeze({
  shell: 'Runs as you, with your permissions, in a shell (/bin/sh here; cmd.exe on Windows). Agent Tower does not check what it does.',
  shellWin: 'Runs as you, with your permissions, in a shell (cmd.exe here; /bin/sh on Linux and macOS). Agent Tower does not check what it does.',
  env: "While a VS Code window has its folder open, it gets that window's environment; otherwise it gets your login shell's environment (on Windows, your user and system environment). "
    + 'Variables you set only in a terminal, and the keys Agent Tower keeps for its channels, are not there.',
  /* Under a model's command, as the user edits its task. */
  model: 'A model wrote this command, and it runs only with the files you approved. If you change the command or its folder, it becomes yours and runs in a shell, held to no approved files.',
});
const isCommandDraft = (d) => !!d && d.kind === 'command';
/* The path functions of the system the host runs on. */
const pathsOf = (platform) => (platform === 'win32' ? path.win32 : path.posix);
/* Whether `cwd` is `f` or inside it, as names compare on `platform`. */
function within(cwd, f, platform) {
  const P = pathsOf(platform);
  const fold = platform === 'win32' || platform === 'darwin' ? (x) => x.toLowerCase() : (x) => x;
  const rel = P.relative(fold(P.resolve(f)), fold(P.resolve(cwd)));
  return rel === '' || (!rel.startsWith('..') && !P.isAbsolute(rel));
}
/* What is wrong with a command task's own fields, '' when nothing is: opts { folders, platform, isFolder(path) }. */
function commandError(d, { folders = [], platform = process.platform, isFolder = () => true } = {}) {
  const line = String(d.line || '');
  if (!line.trim()) return 'Write the command it runs.';
  if (line.length > COMMAND_MAX) return 'The command is longer than 4,000 characters.';
  if (platform === 'win32' && /[\r\n]/.test(line)) return 'On Windows, put several commands in a .cmd file.';
  const cwd = String(d.cwd || '').trim();
  if (platform === 'win32' && /^[\\/]{2}/.test(cwd)) return 'Choose a folder on a drive letter: cmd.exe cannot run in a network path.';
  if (!cwd || !pathsOf(platform).isAbsolute(cwd)) return 'Choose the folder the command runs in.';
  if (!folders.some((f) => typeof f === 'string' && f && within(cwd, f, platform))) return 'Choose one of the folders offered, or a folder inside one: a command runs only in a folder VS Code trusts.';
  let there = false;
  try { there = isFolder(cwd) === true; } catch (_) { there = false; }
  if (!there) return 'That folder does not exist.';
  if (int(d.timeout, 1, COMMAND_MINUTES_MAX) === null) return 'The time limit is a whole number of minutes from 1 to 1,440.';
  return '';
}
/* What is wrong with whom a command wakes, '' when nothing is: `choice` the conversation chosen for Wake; for a new
   conversation each time, opts { folders, agents } as draftError's. */
function wakeError(d, choice, { folders = [], agents = newAgents(), modes = modesOf } = {}) {
  if (!d.wake || d.wake === 'none') return '';
  if (startsNew(d.wake)) {
    const why = newError(Object.assign({}, d, { target: d.wake }), { folders, agents, modes });
    if (why) return why;
  } else if (!choice) return 'Choose the conversation its result wakes.';
  if (!WAKE_WHEN.some(([v]) => v === d.wakeWhen)) return 'Choose when its result wakes the conversation.';
  if (!String(d.note || '').trim()) return 'Write the message its result comes after.';
  if (String(d.note).length > NOTE_MAX) return 'The message is longer than 20,000 characters.';
  return '';
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PRESETS = Object.freeze([
  ['hourly', 'Every hour'], ['daily', 'Every day'], ['weekdays', 'Weekdays'], ['weekly', 'Every week'], ['once', 'Once'], ['cron', 'Custom (cron)'],
]);
/* Fields of a task whose change the scheduler counts as a new revision, and the others the form can change; those of a
   task that runs a command. */
const FIELDS = ['name', 'target', 'prompt', 'schedule', 'tz', 'catchUp', 'whenClosed'];
const COMMAND_FIELDS = ['name', 'command', 'target', 'wake', 'prompt', 'schedule', 'tz', 'catchUp', 'whenClosed'];
/* The values of the target list's choices that start a new conversation each time, and a new temporary one. */
const NEW = 'new';
const NEW_TEMP = 'new-temp';
const startsNew = (target) => target === NEW || target === NEW_TEMP;
/* What is wrong with the fields of the new conversation of `d` (its target NEW or NEW_TEMP), '' when nothing is. */
function newError(d, { folders = [], agents = newAgents(), modes = modesOf } = {}) {
  if (!d.folder || !path.isAbsolute(d.folder) || !folders.includes(d.folder)) return 'Choose the folder the new conversation works in.';
  if (!agents.some((a) => a.engine === d.engine)) return 'Choose the agent of the new conversation.';
  if (d.target === NEW_TEMP && words.tempText(d.engine)) return `${words.tempText(d.engine)} Choose another agent, or Start a new conversation.`;
  return modeError(d, modes(d.engine));
}
/* The modes of agent `engine` as the form knows them without its host's answer (page.js modeChoices). */
const modesOf = (engine) => require('./page').modeChoices(String(engine || ''));
/* The value of mode `typed` among `modes` (page.js modeChoices): one of their values as it is, or the one a name of
   it names, whatever the case and with ' for ’; '' for nothing typed, null for neither. */
function modeValueOf(typed, modes) {
  const t = String(typed || '').trim();
  if (!t) return '';
  const list = Array.isArray(modes) ? modes : [];
  if (list.some((m) => m.value === t)) return t;
  const fold = (x) => String(x || '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
  const hit = list.find((m) => [m.value, m.name, ...(m.names || [])].some((n) => n && fold(n) === fold(t)));
  return hit ? hit.value : null;
}
/* What is wrong with the mode of the new conversation's fields `d`, '' when nothing is: a word that is no mode's
   value or name among `modes`, where the agent can have none but those (page.js modeUnlisted); the names listed are
   those its mode menu gives. */
function modeError(d, modes) {
  const t = String(d.mode || '').trim();
  if (!t || modeValueOf(t, modes) !== null || require('./page').modeUnlisted(String(d.engine || ''), t, modes)) return '';
  const names = modes.map((m) => m.name);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}` : names.join('');
  return `Mode: ${registry.labelOf(String(d.engine || '')) || 'The agent'} has no mode "${t}". Write ${list}, or leave it empty for the agent's default.`;
}
/* The agents a task can start a new conversation of: [{ engine, label }], in listing order. Of the agents the background
   host runs whose settings are declared, those installed here (not in `missing`, the engines whose program is not)
   that agentTower.sessions.newConversationAgents (`value`) leaves on; with none of them the New bar's agent
   (`fallback`), which follows the same rules (src/session-list.js newSourceOf), else the first installed, else the
   first; and `keep`, the agent of the task being changed, installed or not. */
function newAgents({ value = {}, keep = '', fallback = '', missing = [] } = {}) {
  const all = registry.ENGINES.filter((d) => d.inHost && d.settingsDeclared);
  const gone = Array.isArray(missing) ? missing : [];
  const here = all.filter((d) => !gone.includes(d.id));
  let on = here.filter((d) => registry.listedForNew(value, d.id));
  if (!on.length) on = all.filter((d) => d.id === fallback);
  if (!on.length) on = (here.length ? here : all).slice(0, 1);
  return all.filter((d) => on.includes(d) || d.id === keep).map((d) => ({ engine: d.id, label: d.label }));
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pad = (n) => String(n).padStart(2, '0');
const int = (v, lo, hi) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };

/* The form's fields for a schedule: the preset it matches, and its minute, time, weekday, moment or cron line. */
function presetOf(schedule) {
  const s = schedule && typeof schedule === 'object' ? schedule : {};
  if (s.type === 'at') return { preset: 'once', at: String(s.at || '') };
  if (s.type === 'every') return { preset: 'every', minutes: Number(s.minutes) || 30 };
  const c = String(s.cron || '').trim().replace(/\s+/g, ' ');
  let m;
  if ((m = /^(\d{1,2}) \* \* \* \*$/.exec(c)) && int(m[1], 0, 59) !== null) return { preset: 'hourly', minute: Number(m[1]) };
  if ((m = /^(\d{1,2}) (\d{1,2}) \* \* (\*|1-5|[0-6])$/.exec(c)) && int(m[1], 0, 59) !== null && int(m[2], 0, 23) !== null) {
    const time = `${pad(m[2])}:${pad(m[1])}`;
    if (m[3] === '*') return { preset: 'daily', time };
    if (m[3] === '1-5') return { preset: 'weekdays', time };
    return { preset: 'weekly', time, weekday: Number(m[3]) };
  }
  return { preset: 'cron', cron: c };
}

/* The schedule the fields give, or { error }. */
function scheduleOf(d) {
  const time = /^(\d{2}):(\d{2})$/.exec(String(d.time || ''));
  const hm = time && int(time[1], 0, 23) !== null && int(time[2], 0, 59) !== null ? { h: Number(time[1]), m: Number(time[2]) } : null;
  switch (d.preset) {
    case 'hourly': { const mi = int(d.minute, 0, 59); return mi === null ? { error: 'the minute is a number from 0 to 59' } : { type: 'cron', cron: `${mi} * * * *` }; }
    case 'daily': return hm ? { type: 'cron', cron: `${hm.m} ${hm.h} * * *` } : { error: 'choose a time' };
    case 'weekdays': return hm ? { type: 'cron', cron: `${hm.m} ${hm.h} * * 1-5` } : { error: 'choose a time' };
    case 'weekly': {
      const day = int(d.weekday, 0, 6);
      return hm && day !== null ? { type: 'cron', cron: `${hm.m} ${hm.h} * * ${day}` } : { error: 'choose a day and a time' };
    }
    case 'once': return Number.isFinite(atLocal(d.at)) ? { type: 'at', at: String(d.at) } : { error: 'choose a date and a time' };
    case 'every': { const n = int(d.minutes, 1, 525600); return n === null ? { error: 'the interval is a whole number of minutes, 1 or more' } : { type: 'every', minutes: n }; }
    case 'cron': return { type: 'cron', cron: String(d.cron || '').trim().replace(/\s+/g, ' ') };
    default: return { error: 'choose when it runs' };
  }
}

/* What is wrong with the fields, '' when nothing is. opts: { choice (the conversation chosen, or null), now, folders
   (the folders a new conversation may work in, and a command run in or inside), agents (those it may be of,
   newAgents()), newFolders (those a new conversation may work in, by default `folders`), platform and isFolder(path) for
   a command's folder, modes(engine) (the modes a new conversation of `engine` has, page.js modeChoices, by default
   those the form knows without the host's answer) }. */
function draftError(d, { choice, now = Date.now(), folders = [], newFolders = folders, agents = newAgents(), platform = process.platform, isFolder, modes = modesOf } = {}) {
  if (!String(d.name || '').trim()) return 'Give the task a name.';
  if (String(d.name).trim().length > NAME_MAX) return `The name is longer than ${NAME_MAX} characters.`;
  if (isCommandDraft(d)) {
    const why = commandError(d, { folders, platform, ...(isFolder ? { isFolder } : {}) }) || wakeError(d, choice, { folders: newFolders, agents, modes });
    if (why) return why;
  } else if (startsNew(d.target)) {
    const why = newError(d, { folders: newFolders, agents, modes });
    if (why) return why;
  } else if (!choice) return 'Choose the conversation it sends the prompt to.';
  if (!isCommandDraft(d) && !String(d.prompt || '').trim()) return 'Write the prompt it sends.';
  if (!isCommandDraft(d) && String(d.prompt).length > PROMPT_MAX) return 'The prompt is longer than 20,000 characters.';
  const tz = String(d.tz || '').trim();
  if (!zoneOk(tz)) return `"${tz}" is not a time zone this machine knows.`;
  const s = scheduleOf(d);
  if (s.error) return `When: ${s.error}.`;
  const why = scheduleError(s, tz);
  if (why) return `When: ${why}.`;
  if (s.type === 'at' && !(instantOf(atLocal(s.at), tz) > now)) return 'That time has passed.';
  return '';
}

/* The target of a new conversation each time the fields `d` give, `kind` NEW or NEW_TEMP: its mode the value the mode
   typed is or names among `modes(engine)`, else as typed. */
const newTargetOf = (d, kind, modes = modesOf) => Object.assign({ kind: 'new', engine: String(d.engine || ''), cwd: String(d.folder || ''),
  settings: { model: String(d.model || '').trim(), effort: String(d.effort || '').trim(), permissionMode: modeValueOf(d.mode, modes(d.engine)) ?? String(d.mode || '').trim() } },
kind === NEW_TEMP ? { temporary: true } : {});

/* The task the fields make, for schedules.create; `choice` the conversation chosen, none for a new conversation or a
   command; opts.platform the system a command's folder is named on, opts.modes(engine) the modes a new conversation's
   Mode is read among (draftError). */
function taskOf(d, choice, { platform = process.platform, modes = modesOf } = {}) {
  if (isCommandDraft(d)) {
    /* Whom it wakes: a new conversation each time, the conversation chosen for Wake, else nobody. */
    const fresh = startsNew(d.wake);
    const wakes = fresh || (d.wake && d.wake !== 'none' && choice);
    return {
      kind: 'command',
      name: String(d.name || '').trim(),
      target: fresh ? newTargetOf(d, d.wake, modes) : wakes ? { kind: 'conversation', key: `${choice.engine}:${choice.sessionId}`, engine: choice.engine, sessionId: choice.sessionId, cwd: choice.cwd, title: choice.title } : { kind: 'none' },
      ...(wakes ? { wake: { when: WAKE_WHEN.some(([v]) => v === d.wakeWhen) ? d.wakeWhen : 'failure' }, prompt: String(d.note || '') } : {}),
      command: { line: String(d.line || ''), cwd: pathsOf(platform).resolve(String(d.cwd || '').trim()), timeoutMinutes: int(d.timeout, 1, COMMAND_MINUTES_MAX) || COMMAND_MINUTES },
      schedule: scheduleOf(d),
      tz: String(d.tz || '').trim(),
      catchUp: d.catchUp === true,
      whenClosed: d.whenClosed === true,
      createdBy: { kind: 'user' },
    };
  }
  if (startsNew(d.target)) {
    return {
      name: String(d.name || '').trim(),
      target: newTargetOf(d, d.target, modes),
      prompt: String(d.prompt || ''),
      schedule: scheduleOf(d),
      tz: String(d.tz || '').trim(),
      catchUp: d.catchUp === true,
      whenClosed: d.whenClosed === true && !words.closedText(d.engine, 'new'),
      createdBy: { kind: 'user' },
    };
  }
  return {
    name: String(d.name || '').trim(),
    target: { kind: 'conversation', key: `${choice.engine}:${choice.sessionId}`, engine: choice.engine, sessionId: choice.sessionId, cwd: choice.cwd, title: choice.title },
    prompt: String(d.prompt || ''),
    schedule: scheduleOf(d),
    tz: String(d.tz || '').trim(),
    catchUp: d.catchUp === true,
    whenClosed: d.whenClosed === true && !words.closedText(choice.engine),
    createdBy: { kind: 'user' },
  };
}

/* The fields of `next` that differ from `task`'s, for schedules.update; a conversation is the same one by its engine,
   session id and folder, whatever its title is now; a new conversation's target is the same by its agent, folder,
   settings and whether it is temporary. */
function patchOf(task, next) {
  const out = {};
  if (task.kind === 'command') {
    const acts = (c) => JSON.stringify({ line: String((c && c.line) || ''), cwd: String((c && c.cwd) || ''), timeoutMinutes: Number(c && c.timeoutMinutes) || 0 });
    /* Whom it wakes is the same conversation by its engine, session id and folder, whatever its title is now; the same
       new conversation by its agent, folder, settings and whether it is temporary. */
    const whom = (t) => JSON.stringify(t && t.kind === 'conversation' ? { kind: t.kind, engine: t.engine, sessionId: t.sessionId, cwd: t.cwd }
      : t && t.kind === 'new' ? { kind: t.kind, engine: t.engine, cwd: t.cwd, settings: t.settings || null, temporary: t.temporary === true } : { kind: 'none' });
    const none = !next.target || next.target.kind === 'none';
    for (const k of COMMAND_FIELDS) {
      if (none && (k === 'wake' || k === 'prompt')) continue;
      const same = k === 'command' ? acts(task.command) === acts(next.command) : k === 'target' ? whom(task.target) === whom(next.target)
        : JSON.stringify(task[k] === undefined ? null : task[k]) === JSON.stringify(next[k] === undefined ? null : next[k]);
      if (!same) out[k] = next[k];
    }
    return out;
  }
  const was = task.target || {};
  const acting = (t) => JSON.stringify({ kind: t.kind, engine: t.engine, cwd: t.cwd, settings: t.settings || null, temporary: t.temporary === true });
  const same = (k) => (k === 'target' ? (was.kind === 'new' || next.target.kind === 'new' ? acting(was) === acting(next.target)
    : was.engine === next.target.engine && was.sessionId === next.target.sessionId && was.cwd === next.target.cwd)
    : JSON.stringify(task[k] === undefined ? null : task[k]) === JSON.stringify(next[k]));
  for (const k of FIELDS) if (!same(k)) out[k] = next[k];
  return out;
}

/*
 * The conversations a task can send to, from `rows` ({ sourceId, sessionId, title, cwd, label, lastActiveAt, kind,
 * temporary }, the session list's rows and the other windows' conversations): those of an agent the host runs
 * (opts.engineOf(sourceId) not ''), not a sub-agent's or a background one's, not temporary, archived or not, one per
 * conversation. The first row of a conversation decides: the other windows' rows carry none of those marks, so a
 * conversation the session list has as temporary is not offered again by another window's row of it. Those in this
 * window's folders (opts.folders) first, a folder's name compared as opts.platform compares names (within(): without
 * case on Windows and macOS), then by when each was last active.
 * [{ key, sourceId, sessionId, engine, title, cwd, agent, here }].
 */
function choicesOf(rows, { folders = [], engineOf = () => '', platform = process.platform } = {}) {
  const seen = new Set(), out = [];
  const here = (cwd) => !!cwd && folders.some((f) => typeof f === 'string' && !!f && within(cwd, f, platform));
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || !r.sourceId || !r.sessionId) continue;
    const key = `${r.sourceId}\n${r.sessionId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const engine = engineOf(r.sourceId);
    if (!engine || (r.kind && r.kind !== 'user') || r.temporary) continue;
    out.push({ key, sourceId: r.sourceId, sessionId: r.sessionId, engine, title: String(r.title || '').trim() || `Conversation ${String(r.sessionId).slice(0, 8)}`,
      cwd: String(r.cwd || ''), agent: String(r.label || ''), here: here(r.cwd), at: Number(r.lastActiveAt) || 0 });
  }
  out.sort((a, b) => (b.here - a.here) || (b.at - a.at) || a.title.localeCompare(b.title));
  return out.slice(0, 500).map(({ at, ...c }) => c);
}

/* The next times of the fields' schedule, in its zone and, when they read otherwise there, the reader's:
   { lines, local, localZone, error }. */
function previewOf(d, { now = Date.now(), readerZone = '' } = {}) {
  const tz = String(d.tz || '').trim();
  const s = scheduleOf(d);
  const why = s.error || scheduleError(s, tz);
  if (why) return { lines: [], error: why };
  const times = nextRuns({ schedule: s, tz, createdAt: now }, { from: now, count: 3 });
  if (!times.length) return { lines: [], error: s.type === 'at' ? 'that time has passed' : 'it never falls due' };
  const lines = times.map((t) => words.timeText(t, tz, now));
  const other = readerZone && zoneOk(readerZone) && readerZone !== tz && times.some((t) => JSON.stringify(wallOf(t, tz)) !== JSON.stringify(wallOf(t, readerZone)));
  return { lines, local: other ? times.map((t) => words.timeText(t, readerZone, now)) : [], localZone: other ? readerZone : '', error: '' };
}

/* The fields as the form starts with them, for task `task` (null for a new one); `folder` the one a new conversation
   is offered first, `agents` the agents it may be of (newAgents()), the first of them chosen. */
function startOf(task, { readerZone = '', front = '', now = Date.now(), folder = '', agents = newAgents() } = {}) {
  const c = task && task.kind === 'command' && task.command ? task.command : null;
  const t = task || {};
  const p = presetOf(t.schedule || { type: 'cron', cron: '0 9 * * 1-5' });
  const tz = zoneOk(t.tz) ? t.tz : zoneOk(readerZone) ? readerZone : 'UTC';
  const soon = wallOf(now + 3600000, tz);
  const nt = t.target && t.target.kind === 'new' ? t.target : null;
  const st = (nt && nt.settings) || {};
  return {
    name: String(t.name || ''), target: nt ? (nt.temporary === true ? NEW_TEMP : NEW) : t.target ? `${t.target.sourceId || ''}\n${t.target.sessionId || ''}` : front, prompt: String(t.prompt || ''),
    folder: nt ? String(nt.cwd || '') : folder, engine: nt ? String(nt.engine || '') : ((agents[0] || {}).engine || ''),
    model: String(st.model || ''), effort: String(st.effort || ''), mode: String(st.permissionMode || ''),
    preset: p.preset, minute: p.minute === undefined ? 0 : p.minute, time: p.time || '09:00', weekday: p.weekday === undefined ? 1 : p.weekday,
    at: p.at || `${soon.year}-${pad(soon.month)}-${pad(soon.day)}T${pad(soon.hour)}:00`, cron: p.cron || '0 9 * * 1-5', minutes: p.minutes || 30,
    tz, catchUp: t.catchUp !== false, whenClosed: t.whenClosed !== false,
    kind: c ? 'command' : 'prompt', line: c ? String(c.line || '') : '', cwd: c ? String(c.cwd || '') : folder,
    timeout: c && Number.isInteger(c.timeoutMinutes) ? c.timeoutMinutes : COMMAND_MINUTES, wake: 'none', origin: c && c.origin === 'model' ? 'model' : 'user',
    wakeWhen: c && t.wake && WAKE_WHEN.some(([v]) => v === t.wake.when) ? t.wake.when : 'failure', note: c ? String(t.prompt || '') : '',
  };
}

/* The form's HTML for m: { title, editing, start (startOf()), choices, missing (the chosen one when it is not among
   them), zones, preview (previewOf()), error, newOn (whether a task may start a new conversation), folders ([{ path,
   here }], the folders a new conversation may work in), agents (the agents it may be of, by default newAgents()),
   tempMinutes (how long a temporary one is kept once its turn has ended, by default 10), commandsOn (whether a new task
   may run a command), wakeOn (whether a command may wake a conversation), wakeNewOn (and a new one each time),
   platform and home (the system and the user's home folder, which say whether macOS asks about a folder, by default
   this process's) }. */
function formHtml(m) {
  const s = m.start;
  const where = { platform: m.platform || process.platform, home: m.home === undefined ? os.homedir() : m.home };
  const opt = (v, label, on, more = '') => `<option value="${esc(v)}"${on ? ' selected' : ''}${more}>${esc(label)}</option>`;
  /* Why a task of a conversation, or a new conversation of an agent, cannot run while VS Code is closed, carried on its
     option. */
  const closedOf = (c, kind) => { const why = words.closedText(c.engine, kind); return why ? ` data-closed-why="${esc(why)}"` : ''; };
  /* What macOS asks of a task of a folder it asks the user about, carried on the option of a conversation or of a
     folder. */
  const fencedOf = (folder) => { const why = words.protectedText(folder, where); return why ? ` data-protected-why="${esc(why)}"` : ''; };
  /* Why an agent cannot start a temporary conversation, carried on its option. */
  const tempOf = (a) => { const why = words.tempText(a.engine); return why ? ` data-temp-why="${esc(why)}"` : ''; };
  const isCommand = s.kind === 'command';
  /* A new conversation each time: the prompt's, or the one a command wakes. */
  const wakeNew = isCommand && startsNew(s.wake);
  const isNew = wakeNew || (!isCommand && startsNew(s.target));
  const isTemp = isCommand ? s.wake === NEW_TEMP : s.target === NEW_TEMP;
  /* Type is offered for a new task while commands are on, and shown greyed for a task being changed that runs one. */
  const offerKind = (m.commandsOn === true && !m.editing) || (m.editing && isCommand);
  const minutes = Number.isInteger(m.tempMinutes) && m.tempMinutes >= 1 ? m.tempMinutes : 10;
  const offerNew = m.newOn === true || isNew;
  const offerWakeNew = (m.wakeNewOn === true && m.newOn === true) || wakeNew;
  /* The conversations by folder, names compared as the system compares them (within()), each folder named as its first
     conversation names it. */
  const P = pathsOf(where.platform);
  const sameFolder = where.platform === 'win32' || where.platform === 'darwin' ? (x) => x.toLowerCase() : (x) => x;
  const groups = new Map();
  for (const c of m.choices) {
    const g = c.cwd ? P.resolve(c.cwd) : '';
    const k = sameFolder(g);
    if (!groups.has(k)) groups.set(k, [g, []]);
    groups.get(k)[1].push(c);
  }
  const target = `<select name="target" id="target"><option value=""${s.target ? '' : ' selected'} disabled>Choose a conversation</option>`
    + (m.missing ? `<optgroup label="Not listed now">${opt(m.missing.key, `${m.missing.title}`, true, closedOf(m.missing) + fencedOf(m.missing.cwd))}</optgroup>` : '')
    + [...groups.values()].map(([g, list]) => `<optgroup label="${esc(g ? P.basename(g) : 'No folder')}${list[0].here ? ' (this window)' : ''}">`
      + list.map((c) => opt(c.key, `${c.title}${c.agent ? ` — ${c.agent}` : ''}`, c.key === s.target, closedOf(c) + fencedOf(c.cwd))).join('') + '</optgroup>').join('')
    + (offerNew ? `<optgroup label="Each time">${opt(NEW, 'Start a new conversation', !isCommand && s.target === NEW)}${opt(NEW_TEMP, 'Start a new temporary conversation', !isCommand && isTemp)}</optgroup>` : '') + '</select>';
  const chosen = (m.missing && m.missing.key === s.target ? m.missing : null) || m.choices.find((c) => c.key === s.target) || null;
  const closedWhy = isCommand ? '' : isNew ? words.closedText(s.engine, 'new') : chosen ? words.closedText(chosen.engine) : '';
  const fencedWhy = s.whenClosed && !closedWhy ? words.protectedText(isCommand ? s.cwd : isNew ? s.folder : chosen ? chosen.cwd : '', where) : '';
  const folders = (Array.isArray(m.folders) ? m.folders : []).concat(isNew && s.folder && !(m.folders || []).some((f) => f.path === s.folder) ? [{ path: s.folder, here: false, missing: true }] : []);
  const folderSelect = `<select name="folder" id="folder">${folders.length ? '' : '<option value="" disabled selected>No trusted folder</option>'}`
    + folders.map((f) => opt(f.path, `${path.basename(f.path) || f.path}${f.here ? ' (this window)' : f.missing ? ' (not trusted now)' : ''} — ${f.path}`, f.path === s.folder, fencedOf(f.path))).join('') + '</select>';
  const agents = Array.isArray(m.agents) ? m.agents : newAgents();
  /* Why the result of a command waits for a window before it reaches a new conversation of an agent, carried on its
     option. */
  const wakeNewOf = (a) => { const why = offerWakeNew ? wakeNewText(a.engine) : ''; return why ? ` data-wake-why="${esc(why)}"` : ''; };
  const agentSelect = `<select name="engine" id="engine">${agents.map((a) => opt(a.engine, a.label, a.engine === s.engine, closedOf(a, 'new') + tempOf(a) + wakeNewOf(a))).join('')}</select>`;
  const tempWhy = isTemp ? words.tempText(s.engine) : '';
  const typed = (name, label, value, hint) => `<div class="field p-new"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="text" list="${name}s" value="${esc(value)}" `
    + `placeholder="The agent's default" spellcheck="false" maxlength="200"><datalist id="${name}s"></datalist>${hint ? `<p class="hint">${esc(hint)}</p>` : ''}</div>`;
  const newFields = offerNew || offerWakeNew ? `<div class="field p-new"><label for="folder"><span class="k-prompt">Folder</span><span class="k-command">Conversation folder</span></label>${folderSelect}<p class="hint">The new conversation works in this folder: this window's folders, then the folders VS Code trusts in this machine's other windows.</p></div>`
    + `<div class="field p-new"><label for="engine">Agent</label>${agentSelect}<p class="hint" id="temp-why"${tempWhy ? '' : ' hidden'}>${esc(tempWhy)}</p></div>`
    + typed('model', 'Model', s.model, '')
    + typed('effort', 'Effort', s.effort, '')
    + typed('mode', 'Mode', s.mode, 'One of the modes the agent offers, by the name its mode menu gives it or as a suggestion fills it in. A mode in which it runs every tool without asking is confirmed when you save the task.') : '';
  const win = where.platform === 'win32';
  const fixed = m.editing ? ` disabled title="${esc(KIND_FIXED)}"` : '';
  const radio = (v, label) => `<label class="check radio"${m.editing ? ` title="${esc(KIND_FIXED)}"` : ''}><input type="radio" name="kind" value="${v}"${s.kind === v ? ' checked' : ''}${fixed}><span>${esc(label)}</span></label>`;
  const kindField = offerKind ? `<div class="field" role="radiogroup" aria-labelledby="kind-label"><span class="label" id="kind-label">Type</span><div class="kinds">${radio('prompt', 'Send a prompt')}${radio('command', 'Run a command')}</div></div>` : '';
  const placesCmd = (Array.isArray(m.folders) ? m.folders : []);
  /* Whom a command wakes: nobody, or one of the conversations, grouped as the prompt task's list is; when, and the
     message its result comes after. */
  const wakeOf = (c) => { const why = wakeText(c.engine); return why ? ` data-wake-why="${esc(why)}"` : ''; };
  const offerWake = m.wakeOn === true || (isCommand && s.wake !== 'none' && !wakeNew);
  const wakeChosen = isCommand && s.wake !== 'none' && !wakeNew ? ((m.missing && m.missing.key === s.wake ? m.missing : null) || m.choices.find((c) => c.key === s.wake) || null) : null;
  const wakeSelect = `<select id="wake" name="wake">${opt('none', "Don't wake a conversation", s.wake === 'none')}`
    + (offerWake ? (m.missing && isCommand ? `<optgroup label="Not listed now">${opt(m.missing.key, m.missing.title, s.wake === m.missing.key, wakeOf(m.missing))}</optgroup>` : '')
      + [...groups.values()].map(([g, list]) => `<optgroup label="${esc(g ? P.basename(g) : 'No folder')}${list[0].here ? ' (this window)' : ''}">`
        + list.map((c) => opt(c.key, `${c.title}${c.agent ? ` — ${c.agent}` : ''}`, isCommand && c.key === s.wake, wakeOf(c))).join('') + '</optgroup>').join('') : '')
    + (offerWakeNew ? `<optgroup label="Each time">${opt(NEW, 'Start a new conversation', s.wake === NEW)}${opt(NEW_TEMP, 'Start a new temporary conversation', s.wake === NEW_TEMP)}</optgroup>` : '') + '</select>';
  const wakeWhy = wakeChosen ? wakeText(wakeChosen.engine) : wakeNew ? wakeNewText(s.engine) : '';
  /* Under Wake, what a new conversation each time is, as under a prompt task's choice of one; classes of their own, so
     that .p-kept and .p-temp stay the prompt task's hints. */
  const wakeNewHints = offerWakeNew ? '<p class="hint p-new w-kept">Each time its result wakes one, it starts a conversation and sends it the message and the result; the latest 20 are kept and older ones archived.</p>'
    + `<p class="hint p-new w-temp">Each time its result wakes one, it starts a temporary conversation and sends it the message and the result. It stays out of the Conversations list and is deleted ${minutes} minute${minutes === 1 ? '' : 's'} after its turn ends, unless you open it from the run.</p>` : '';
  const wakeField = `<div class="field p-command"><label for="wake">Wake</label>${wakeSelect}${wakeNewHints}<p class="hint why-wake" id="wake-why"${wakeWhy ? '' : ' hidden'}>${esc(wakeWhy)}</p></div>`;
  const wakeFields = `<div class="field p-command p-wake"><label for="wakeWhen">Wake when</label><select id="wakeWhen" name="wakeWhen">${WAKE_WHEN.map(([v, l]) => opt(v, l, v === s.wakeWhen)).join('')}</select>`
    + `<p class="hint p-output">${esc(WAKE_HINTS.output)}</p></div>`
    + `<div class="field p-command p-wake"><label for="note">Message before the result</label><textarea id="note" name="note" rows="4" maxlength="${NOTE_MAX}" placeholder="What the conversation should do with the result">${esc(s.note)}</textarea>`
    + `<p class="hint">${esc(WAKE_HINTS.note)}</p></div>`;
  const commandFields = offerKind ? `<div class="field p-command"><label for="line">Command</label>${win
    ? `<input id="line" name="line" type="text" class="mono wide" maxlength="${COMMAND_MAX}" value="${esc(s.line)}" spellcheck="false" placeholder="npm test">`
    : `<textarea id="line" name="line" rows="4" class="mono" maxlength="${COMMAND_MAX}" spellcheck="false" placeholder="npm test">${esc(s.line)}</textarea>`}`
    + `<p class="hint">${esc(win ? COMMAND_HINTS.shellWin : COMMAND_HINTS.shell)}</p><p class="hint">${esc(COMMAND_HINTS.env)}</p>${s.origin === 'model' ? `<p class="hint">${esc(COMMAND_HINTS.model)}</p>` : ''}</div>`
    + `<div class="field p-command"><label for="cwd">Folder</label><input id="cwd" name="cwd" type="text" list="cwds" value="${esc(s.cwd)}" spellcheck="false">`
    + `<datalist id="cwds">${placesCmd.map((f) => `<option value="${esc(f.path)}" label="${esc(`${path.basename(f.path) || f.path}${f.here ? ' (this window)' : ''}`)}">`).join('')}</datalist>`
    + `<p class="hint">The command runs in this folder: one of this window's folders, or of the folders VS Code trusts in this machine's other windows, or a folder inside one.</p></div>`
    + `<div class="field p-command"><label for="timeout">Time limit</label><span class="sub-line"><input id="timeout" name="timeout" type="number" min="1" max="${COMMAND_MINUTES_MAX}" value="${esc(s.timeout)}" class="small"> minutes</span>`
    + '<p class="hint">Time while the machine sleeps does not count.</p></div>'
    + wakeField : '';
  const presets = PRESETS.concat(s.preset === 'every' ? [['every', 'Every N minutes']] : []);
  const when = `<select name="preset" id="preset">${presets.map(([v, l]) => opt(v, l, v === s.preset)).join('')}</select>`;
  const field = (cls, html) => `<span class="sub ${cls}">${html}</span>`;
  const subs = field('p-hourly', `at minute <input name="minute" type="number" min="0" max="59" value="${esc(s.minute)}" class="small">`)
    + field('p-daily p-weekdays p-weekly', `${'<select name="weekday" class="p-weekly-only">' + DAYS.map((d, i) => opt(i, d, i === s.weekday)).join('') + '</select>'}`
      + ` at <input name="time" type="time" value="${esc(s.time)}">`)
    + field('p-once', `<input name="at" type="datetime-local" value="${esc(s.at)}">`)
    + field('p-cron', `<input name="cron" type="text" value="${esc(s.cron)}" spellcheck="false" placeholder="minute hour day month weekday" class="mono">`)
    + field('p-every', `every <input name="minutes" type="number" min="1" value="${esc(s.minutes)}" class="small"> minutes`);
  const box = (name, on, label, hint, off = false) => `<label class="check"><input type="checkbox" name="${name}"${on ? ' checked' : ''}${off ? ' disabled' : ''}><span>${esc(label)}</span></label><p class="hint">${esc(hint)}</p>`;
  return `<form id="form" data-preset="${esc(s.preset)}" data-target="${isNew ? 'new' : 'conversation'}" data-temp="${isTemp}" data-kind="${isCommand ? 'command' : 'prompt'}" data-wake="${!s.wake || s.wake === 'none' ? 'none' : wakeNew ? 'new' : 'conversation'}" data-when="${esc(s.wakeWhen || 'failure')}" autocomplete="off">
<h1>${esc(m.title)}</h1>
<div class="field"><label for="name">Name</label><input id="name" name="name" type="text" maxlength="${NAME_MAX}" value="${esc(s.name)}" placeholder="Morning triage"></div>
${kindField}${commandFields}<div class="field p-prompt"><label for="target">Conversation</label>${target}<p class="hint p-conversation">The prompt is sent to this conversation as a message, marked as coming from this scheduled task.</p>
${offerNew ? '<p class="hint p-new p-kept">Each run starts a conversation and sends it the prompt, marked as coming from this scheduled task; the latest 20 are kept and older ones archived.</p>'
    + `<p class="hint p-new p-temp">Each run starts a temporary conversation and sends it the prompt, marked as coming from this scheduled task. It stays out of the Conversations list and is deleted ${minutes} minute${minutes === 1 ? '' : 's'} after its turn ends, unless you open it from the run.</p>` : ''}</div>
${newFields}${offerKind ? wakeFields : ''}
<div class="field p-prompt"><label for="prompt">Prompt</label><textarea id="prompt" name="prompt" rows="6" maxlength="${PROMPT_MAX}" placeholder="What to ask each time">${esc(s.prompt)}</textarea></div>
<div class="field"><label for="preset">When</label><div class="when">${when}${subs}</div></div>
<div class="field"><label for="tz">Time zone</label><input id="tz" name="tz" type="text" list="zones" value="${esc(s.tz)}" spellcheck="false">
<datalist id="zones">${m.zones.map((z) => `<option value="${esc(z)}">`).join('')}</datalist></div>
<div class="field">${box('catchUp', s.catchUp, 'Catch up on a missed time', 'When this machine was off or the background process was not running at a time, the task runs once when it is back, for a time missed in the last 7 days.')}
${box('whenClosed', s.whenClosed && !closedWhy, 'Run while VS Code is closed', 'The background process runs the task also while no VS Code window is open.', !!closedWhy)}
<p class="hint why" id="closed-why"${closedWhy ? '' : ' hidden'}>${esc(closedWhy)}</p>
<p class="hint why" id="protected-why"${fencedWhy ? '' : ' hidden'}>${esc(fencedWhy)}</p></div>
<div class="field preview" id="preview">${previewHtml(m.preview)}</div>
<p class="error" id="error" role="alert">${esc(m.error || '')}</p>
<div class="buttons"><button type="submit" class="primary" id="save">${m.editing ? 'Save' : 'Create'}</button><button type="button" id="cancel">Cancel</button>
<button type="button" id="reopen" hidden>Open It Again</button></div>
</form>`;
}

function previewHtml(p) {
  if (!p) return '';
  if (p.error) return `<span class="label">Next runs</span><span class="none">${esc(p.error.charAt(0).toUpperCase() + p.error.slice(1))}</span>`;
  return `<span class="label">Next runs</span><ol>${p.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>`
    + (p.local && p.local.length ? `<span class="label">In your time zone (${esc(p.localZone)})</span><ol>${p.local.map((l) => `<li>${esc(l)}</li>`).join('')}</ol>` : '');
}

const CHECK = 'M13.6572 3.13573C13.8583 2.9465 14.175 2.95614 14.3643 3.15722C14.5535 3.35831 14.5438 3.675 14.3428 3.86425L5.84277 11.8642C5.64597 12.0494 5.33756 12.0446 5.14648 11.8535L1.64648 8.35351C1.45121 8.15824 1.45121 7.84174 1.64648 7.64647C1.84174 7.45121 2.15825 7.45121 2.35351 7.64647L5.50976 10.8027L13.6572 3.13573Z';
/* Drawn as VS Code's Settings editor draws its fields: a label over each, the input colours of the theme, a 1px focus
   border; the checkboxes as the Supervisor panel draws them, each in a row with its words, which its label's rule says
   over the block a field's label is; a sub-field shows only for the choice of When it belongs to. */
const STYLE = `body{font-family:var(--vscode-font-family);font-size:var(--vscode-font-size);color:var(--vscode-foreground);padding:12px 24px 24px;max-width:720px}
h1{font-size:1.4em;font-weight:600;margin:4px 0 16px}
.field{margin:0 0 14px}.field>label{display:block;font-weight:600;margin-bottom:4px}
.hint{margin:4px 0 0;opacity:.75;font-size:.92em}
input[type=text],input[type=number],input[type=time],input[type=datetime-local],textarea,select{font:inherit;box-sizing:border-box;color:var(--vscode-input-foreground);
background:var(--vscode-input-background);border:1px solid var(--vscode-input-border,transparent);padding:4px 6px;border-radius:2px}
select{color:var(--vscode-dropdown-foreground);background:var(--vscode-dropdown-background);border-color:var(--vscode-dropdown-border,transparent)}
#name,#target,#tz,textarea{width:100%}textarea{resize:vertical;min-height:6em;font-family:var(--vscode-editor-font-family,var(--vscode-font-family))}
input:focus,textarea:focus,select:focus{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
input::placeholder,textarea::placeholder{color:var(--vscode-input-placeholderForeground)}
.small{width:5em}.mono{font-family:var(--vscode-editor-font-family);width:18em}
input[type=time],input[type=datetime-local]{color-scheme:light dark}
.when{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.sub{display:none;align-items:center;gap:6px}
form[data-preset=hourly] .p-hourly,form[data-preset=daily] .p-daily,form[data-preset=weekdays] .p-weekdays,form[data-preset=weekly] .p-weekly,
form[data-preset=once] .p-once,form[data-preset=cron] .p-cron,form[data-preset=every] .p-every{display:inline-flex}
form:not([data-preset=weekly]) .p-weekly-only{display:none}
form:not([data-target=new]) .p-new,form[data-target=new] .p-conversation{display:none}
form[data-temp=true] .p-kept,form:not([data-temp=true]) .p-temp,form[data-temp=true] .w-kept,form:not([data-temp=true]) .w-temp{display:none}
form[data-kind=command] .p-prompt,form:not([data-kind=command]) .p-command{display:none}
form[data-kind=command] .k-prompt,form:not([data-kind=command]) .k-command{display:none}
form[data-wake=none] .p-wake,form:not([data-when=output]) .p-output{display:none}#wakeWhen,#note{width:100%}
.field>.label{display:block;font-weight:600;margin-bottom:4px}.kinds{display:flex;flex-wrap:wrap;gap:4px 18px}.kinds label.check{display:inline-flex;align-items:center;gap:8px;cursor:pointer;margin:0}
#cwd,#wake,.wide{width:100%}textarea.mono{width:100%}#line{font-family:var(--vscode-editor-font-family,var(--vscode-font-family))}.sub-line{display:inline-flex;align-items:center;gap:6px}
input[type=radio]{appearance:none;box-sizing:border-box;position:relative;flex:0 0 auto;width:18px;height:18px;margin:0;border:1px solid var(--vscode-checkbox-border);border-radius:50%;
background:var(--vscode-checkbox-background);cursor:pointer}
input[type=radio]:checked::before{content:'';position:absolute;left:4px;top:4px;width:8px;height:8px;border-radius:50%;background:var(--vscode-checkbox-foreground)}
input[type=radio]:focus{outline:none}input[type=radio]:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
input[type=radio]:disabled{opacity:.5;cursor:default}
#folder,#engine,#model,#effort,#mode{width:100%}
.field>label.check{display:flex;align-items:center;gap:8px;cursor:pointer;margin:6px 0 0}.check+.hint,.hint.why{margin-left:26px}
input[type=checkbox]{appearance:none;box-sizing:border-box;position:relative;flex:0 0 auto;width:18px;height:18px;margin:0;border:1px solid var(--vscode-checkbox-border);border-radius:3px;
background:var(--vscode-checkbox-background);color:var(--vscode-checkbox-foreground);cursor:pointer}
input[type=checkbox]:checked::before{content:'';position:absolute;left:0;top:0;width:16px;height:16px;background:currentColor;clip-path:path('${CHECK}')}
input[type=checkbox]:focus{outline:none}input[type=checkbox]:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
input[type=checkbox]:disabled{opacity:.5;cursor:default}.check:has(input:disabled){cursor:default}
.preview{padding:8px 10px;border-radius:2px;background:var(--vscode-textBlockQuote-background,var(--vscode-editorWidget-background));border-left:3px solid var(--vscode-textBlockQuote-border,var(--vscode-focusBorder))}
.preview .label{display:block;font-weight:600;margin:0 0 2px}.preview ol{margin:0 0 6px;padding-left:1.4em}.preview .none{opacity:.8}
.error{color:var(--vscode-errorForeground);min-height:1.2em;margin:0 0 10px}.error.notice{color:var(--vscode-editorWarning-foreground,var(--vscode-foreground))}
.buttons{display:flex;gap:8px}
button{font:inherit;color:var(--vscode-button-secondaryForeground);background:var(--vscode-button-secondaryBackground);border:1px solid var(--vscode-button-secondaryBorder,var(--vscode-button-border,transparent));padding:3px 13px;cursor:pointer;border-radius:2px}
button:hover{background:var(--vscode-button-secondaryHoverBackground)}button:disabled{opacity:.5;cursor:default}
button.primary{color:var(--vscode-button-foreground);background:var(--vscode-button-background);border-color:var(--vscode-button-border,transparent)}button.primary:hover{background:var(--vscode-button-hoverBackground)}
button:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:2px}`;

/* The page's script: it sends the fields whenever one changes, and on Create or Save, and shows what comes back. */
const SCRIPT = `
const vscode = acquireVsCodeApi();
const form = document.getElementById('form');
const draftOf = () => {
  const d = {};
  for (const el of Array.from(form.elements)) {
    if (!el.name) continue;
    if (el.type === 'radio') { if (el.checked) d[el.name] = String(el.value); continue; }
    d[el.name] = el.type === 'checkbox' ? el.checked === true : String(el.value);
  }
  return d;
};
let busy = false;
const setBusy = (on) => { busy = on; document.getElementById('save').disabled = on; };
const closedBox = form.elements.whenClosed, closedWhy = document.getElementById('closed-why'), targetBox = form.elements.target, engineBox = form.elements.engine;
/* The type chosen: a command's task runs while VS Code is closed whatever an agent can do. */
const kindNow = () => { const k = Array.from(form.elements).find((el) => el.type === 'radio' && el.name === 'kind' && el.checked); return k ? String(k.value) : 'prompt'; };
const commandNow = () => kindNow() === 'command';
/* The choice of a new conversation each time: a prompt's conversation, or whom a command wakes. */
const newBox = () => (commandNow() ? form.elements.wake : targetBox);
const startsNew = () => { const b = newBox(); return !!b && (b.value === 'new' || b.value === 'new-temp'); };
const startsTemp = () => { const b = newBox(); return !!b && b.value === 'new-temp'; };
/* Why the chosen agent cannot start a temporary conversation, under it while the temporary choice is made. */
const tempWhy = document.getElementById('temp-why');
const temped = () => {
  if (!tempWhy || !engineBox) return;
  const o = engineBox.options ? engineBox.options[engineBox.selectedIndex] : null;
  const why = startsTemp() ? ((o && o.dataset && o.dataset.tempWhy) || '') : '';
  tempWhy.textContent = why;
  tempWhy.hidden = !why;
};
/* Why the result of the command waits for a window, under Wake, for the conversation chosen there, or the agent of a
   new one. */
const wakeBox = form.elements.wake, wakeWhy = document.getElementById('wake-why');
const wakesNew = () => !!wakeBox && (wakeBox.value === 'new' || wakeBox.value === 'new-temp');
const waked = () => {
  if (!wakeBox || !wakeWhy) return;
  const box = wakesNew() && engineBox ? engineBox : wakeBox;
  const o = box.options ? box.options[box.selectedIndex] : null;
  const why = (o && o.dataset && o.dataset.wakeWhy) || '';
  wakeWhy.textContent = why;
  wakeWhy.hidden = !why;
};
/* What macOS asks of the task's folder, under the box while it is on. */
const fencedWhy = document.getElementById('protected-why'), folderBox = form.elements.folder;
const fenced = () => {
  if (!fencedWhy || !closedBox || commandNow()) return;
  const box = startsNew() ? folderBox : targetBox;
  const o = box && box.options ? box.options[box.selectedIndex] : null;
  const why = closedBox.checked && !closedBox.disabled ? ((o && o.dataset && o.dataset.protectedWhy) || '') : '';
  fencedWhy.textContent = why;
  fencedWhy.hidden = !why;
};
const changed = () => {
  form.dataset.preset = String(form.elements.preset.value);
  if (targetBox) { form.dataset.target = startsNew() ? 'new' : 'conversation'; form.dataset.temp = startsTemp() ? 'true' : 'false'; }
  form.dataset.kind = kindNow();
  if (wakeBox) { form.dataset.wake = !wakeBox.value || wakeBox.value === 'none' ? 'none' : wakesNew() ? 'new' : 'conversation'; form.dataset.when = String(form.elements.wakeWhen ? form.elements.wakeWhen.value : 'failure'); }
  waked();
  fenced();
  temped();
  vscode.postMessage({ type: 'preview', draft: draftOf() });
};
/* What the agent offers for a new conversation, asked for once its agent is chosen. */
let asked = '';
const askChoices = () => { if (startsNew() && engineBox && engineBox.value && engineBox.value !== asked) { asked = engineBox.value; vscode.postMessage({ type: 'choices', engine: engineBox.value }); } };
if (closedBox && closedWhy && targetBox && typeof targetBox.addEventListener === 'function') {
  let closedWas = closedBox.disabled ? true : closedBox.checked;
  const reason = () => {
    if (commandNow()) return '';
    const box = startsNew() && engineBox ? engineBox : targetBox;
    const o = box.options ? box.options[box.selectedIndex] : null;
    return (o && o.dataset && o.dataset.closedWhy) || '';
  };
  const follow = () => {
    const why = reason();
    if (why) { if (!closedBox.disabled) closedWas = closedBox.checked; closedBox.checked = false; closedBox.disabled = true; }
    else if (closedBox.disabled) { closedBox.disabled = false; closedBox.checked = closedWas; }
    closedWhy.textContent = why;
    closedWhy.hidden = !why;
    temped();
    askChoices();
  };
  targetBox.addEventListener('change', follow);
  for (const el of Array.from(form.elements)) if (el.type === 'radio' && el.name === 'kind' && typeof el.addEventListener === 'function') el.addEventListener('change', follow);
  if (engineBox && typeof engineBox.addEventListener === 'function') engineBox.addEventListener('change', follow);
  if (wakeBox && typeof wakeBox.addEventListener === 'function') wakeBox.addEventListener('change', follow);
}
askChoices();
form.addEventListener('input', changed);
form.addEventListener('change', changed);
form.addEventListener('submit', (e) => { e.preventDefault(); if (busy) return; setBusy(true); vscode.postMessage({ type: 'save', draft: draftOf() }); });
document.getElementById('cancel').addEventListener('click', () => vscode.postMessage({ type: 'cancel' }));
document.getElementById('reopen').addEventListener('click', () => vscode.postMessage({ type: 'reopen' }));
/* Whether the error shown says what the fields lack, which the next times that come back with each change say again,
   so that it goes once they lack nothing. Another (a refusal, a conflict) stays until Create or Save is pressed. */
let fault = false;
window.addEventListener('message', (e) => {
  const m = e.data || {};
  if (m.type === 'preview') {
    document.getElementById('preview').innerHTML = m.html;
    if (fault && typeof m.fault === 'string') { document.getElementById('error').textContent = m.fault; fault = !!m.fault; }
    if (fencedWhy && commandNow() && typeof m.fenced === 'string') { fencedWhy.textContent = m.fenced; fencedWhy.hidden = !m.fenced; }
  }
  else if (m.type === 'titles' && targetBox && m.titles && typeof m.titles === 'object') {
    for (const o of targetBox.options) if (typeof m.titles[o.value] === 'string') o.textContent = m.titles[o.value];
  }
  else if (m.type === 'choices') {
    for (const k of ['models', 'efforts', 'modes']) { const el = document.getElementById(k); if (el && typeof m[k] === 'string') el.innerHTML = m[k]; }
  }
  else if (m.type === 'error' || m.type === 'conflict') {
    const el = document.getElementById('error');
    el.textContent = m.text;
    el.className = m.type === 'conflict' ? 'error notice' : 'error';
    fault = m.type === 'error' && m.fault === true;
    document.getElementById('reopen').hidden = m.type !== 'conflict';
    setBusy(false);
  }
});
vscode.postMessage({ type: 'ready', zone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { return ''; } })() });
`;
/* After the page's script, whose VS Code API it uses: the form's boxes take the editing keys and the right-click menu. */
const EDIT_INSTALL = `if (window.EditKeys) window.EditKeys.install(document, { mac: /Mac/.test((typeof navigator !== 'undefined' && navigator.platform) || ''), post: (m) => vscode.postMessage(m) });`;

/* The editing keys and the right-click menu of the form's boxes, which every page's boxes share
   (chat/media/edit-keys.js), embedded after the page's script; read once. */
let editKeysText = null;
const editKeys = () => {
  if (editKeysText === null) {
    try { editKeysText = fs.readFileSync(path.join(__dirname, '..', '..', 'chat', 'media', 'edit-keys.js'), 'utf8').replace(/<\/script/gi, '<\\/script'); } catch (_) { editKeysText = ''; }
  }
  return editKeysText;
};

function formShell(content, nonce, cspSource) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>${STYLE}</style></head><body>${content}<script nonce="${nonce}">${SCRIPT}</script><script nonce="${nonce}">${editKeys()}</script><script nonce="${nonce}">${EDIT_INSTALL}</script></body></html>`;
}

let zoneList = null;
const zones = () => {
  if (!zoneList) { try { zoneList = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []; } catch (_) { zoneList = []; } }
  return zoneList;
};

/*
 * deps: vscode, client (client.js), choices() (choicesOf's list now), readerZone() ('' when not known), front() (the
 * choice key of the conversation in front, '' for none), now(), say(line), onSaved(id) (after a create or a save);
 * platform and home, by default this process's, say whether macOS asks about a task's folder (formHtml).
 * open(item, opts) shows the form for item (an entry of schedules.list, null for a new task), the one already open
 * for it when there is one; opts.reopen(id) gives the task's entry as it is now, for Open It Again. For a new task
 * opts.target, a choice key, is the conversation chosen to start with in place of the one in front: a chat page's
 * Schedule a task for this conversation.
 */
function createForms({ vscode, client, choices = () => [], readerZone = () => '', front = () => '', now = () => Date.now(), say = () => {}, onSaved = () => {}, reopen = async () => null,
  newOn = () => false, folders = () => [], newChoices = async () => ({}), confirmUnasked = async () => false, newAgentsValue = () => ({}), newBarAgent = () => '',
  missingAgents = () => [], tempMinutes = () => 10, commandsOn = () => false, wakeOn = () => false, wakeNewOn = () => false, isFolder = (f) => { try { return require('fs').statSync(f).isDirectory(); } catch (_) { return false; } },
  platform = process.platform, home = os.homedir() }) {
  const open = new Map();
  function show(item, opts = {}) {
    const task = item && item.task ? item.task : null;
    const key = task ? task.id : '';
    if (open.has(key)) { try { open.get(key).panel.reveal(); } catch (_) { /* closed meanwhile */ } return open.get(key); }
    let zone = readerZone();
    let places = [];
    try { places = (folders() || []).filter((f) => f && typeof f.path === 'string' && path.isAbsolute(f.path)); } catch (_) { places = []; }
    /* The agents a new conversation may be of, as the setting and the agents installed are when the form opens, for its
       list and its checks alike. */
    const agents = newAgents({ value: (() => { try { return newAgentsValue() || {}; } catch (_) { return {}; } })(),
      keep: task && task.target && task.target.kind === 'new' ? String(task.target.engine || '') : '',
      fallback: (() => { try { return String(newBarAgent() || ''); } catch (_) { return ''; } })(),
      missing: (() => { try { const m = missingAgents(); return Array.isArray(m) ? m.map(String) : []; } catch (_) { return []; } })() });
    const start = startOf(task, { readerZone: zone, front: opts && typeof opts.target === 'string' ? opts.target : front(), now: now(),
      folder: (places[0] || {}).path || '', agents });
    const offerNew = (() => { try { return newOn() === true; } catch (_) { return false; } })();
    const offerCommand = (() => { try { return commandsOn() === true; } catch (_) { return false; } })();
    const offerWake = (() => { try { return wakeOn() === true; } catch (_) { return false; } })();
    const offerWakeNew = (() => { try { return wakeNewOn() === true; } catch (_) { return false; } })();
    const list = choices();
    /* A task names its conversation by engine and session id; the one of the list that is it, else one kept as it was. */
    let missing = null;
    if (task && task.target && task.target.kind !== 'new' && task.target.kind !== 'none') {
      const t = task.target;
      const listed = list.find((c) => c.engine === t.engine && c.sessionId === t.sessionId);
      if (listed) start.target = listed.key;
      else {
        missing = { key: `listed-not\n${String(t.sessionId || '')}`, sourceId: '', sessionId: String(t.sessionId || ''), engine: String(t.engine || ''), cwd: String(t.cwd || ''),
          title: String(t.title || '').trim() || `Conversation ${String(t.sessionId || '').slice(0, 8)}`, agent: '' };
        start.target = missing.key;
      }
    } else if (!startsNew(start.target) && !list.some((c) => c.key === start.target)) start.target = '';
    /* A command's conversation is the one chosen for Wake, or a new one each time, the prompt's list starting with none. */
    if (task && task.kind === 'command') { start.wake = task.target && (task.target.kind === 'conversation' || task.target.kind === 'new') ? start.target : 'none'; start.target = ''; }
    const findChoice = (k) => list.find((c) => c.key === k) || (missing && missing.key === k ? missing : null);
    /* The host's answer of what each agent offers, as the page last asked for it, and the modes a new conversation of
       an agent has with it (page.js modeChoices), which Mode is read among. */
    const offered = new Map();
    const modes = (engine) => { const c = offered.get(engine) || {}; return require('./page').modeChoices(String(engine || ''), { offered: c.modes, unasked: c.defaultUnasked === true }); };
    const title = task ? `Edit ${require('./words').labelOf(task.name, item.number)}` : 'New Scheduled Task';
    const panel = vscode.window.createWebviewPanel(FORM, title, { viewColumn: vscode.ViewColumn ? vscode.ViewColumn.Active : 1, preserveFocus: false },
      { enableScripts: true, retainContextWhenHidden: true });
    const entry = { panel, task, revision: task ? Number(task.revision) || 0 : 0, list };
    open.set(key, entry);
    const draw = () => {
      const p = previewOf(start, { now: now(), readerZone: zone });
      panel.webview.html = formShell(formHtml({ title: task ? `Edit Scheduled Task` : 'New Scheduled Task', editing: !!task, start, choices: list, missing, zones: zones(), preview: p, error: '',
        newOn: offerNew, commandsOn: offerCommand, wakeOn: offerWake, wakeNewOn: offerWakeNew, folders: places, agents, platform, home, tempMinutes: (() => { try { return Number(tempMinutes()) || 10; } catch (_) { return 10; } })() }),
        crypto.randomBytes(16).toString('hex'), panel.webview.cspSource);
    };
    const post = (m) => { try { panel.webview.postMessage(m); } catch (_) { /* closed */ } };
    /* What the fields `d` lack for a task, '' for nothing (draftError), and the conversation they choose. */
    const faultOf = (d) => {
      const choice = isCommandDraft(d) ? (d.wake && d.wake !== 'none' && !startsNew(d.wake) ? findChoice(String(d.wake)) : null) : startsNew(d.target) ? null : findChoice(String(d.target || ''));
      /* A task being changed keeps its folders offered, trusted now or not: the host says it when they are not. */
      const kept = isCommandDraft(d) ? (start.kind === 'command' && start.cwd ? [start.cwd] : []) : startsNew(start.target) && start.folder ? [start.folder] : [];
      const keptNew = startsNew(start.kind === 'command' ? start.wake : start.target) && start.folder ? [start.folder] : [];
      const all = places.map((f) => f.path);
      return { choice, why: draftError(d, { choice, now: now(), folders: all.concat(kept), newFolders: all.concat(keptNew), agents, platform, isFolder, modes }) };
    };
    /* What macOS asks of a command's folder, for the box while it is on. */
    const fencedOf = (d) => (isCommandDraft(d) && d.whenClosed ? words.protectedText(String(d.cwd || '').trim(), { platform, home }) : '');
    const save = async (d) => {
      const { choice, why } = faultOf(d);
      /* `fault`: the page says it again as the fields change, and no more once they lack nothing. */
      if (why) { post({ type: 'error', text: why, fault: true }); return; }
      const next = taskOf(d, choice, { platform, modes });
      const patch = task ? patchOf(task, next) : null;
      if (task && !Object.keys(patch).length) { panel.dispose(); return; }
      const send = () => (task ? client.update(task.id, entry.revision, patch) : client.create(next));
      let r = await send();
      /* The host says the new conversations would run every tool without asking: the user confirms it, or nothing is saved. */
      if (r && typeof r.refused === 'string' && r.refused.split(':')[0] === 'unasked-unconfirmed') {
        if (!(await Promise.resolve(confirmUnasked(next, !!task)).catch(() => false))) {
          post({ type: 'error', text: isCommandDraft(d) && !startsNew(d.wake) ? 'Not saved: the conversation it wakes runs every tool without asking, which you did not confirm.'
            : 'Not saved: the new conversations would run every tool without asking, which you did not confirm.' });
          return;
        }
        const sure = { recorded: '', unasked: true };
        if (task) patch.permission = sure; else next.permission = sure;
        r = await send();
      }
      if (r && (typeof r.id === 'string' || Number.isInteger(r.revision))) { panel.dispose(); onSaved(task ? task.id : r.id); return; }
      if (r && Number.isInteger(r.conflict)) {
        post({ type: 'conflict', text: `This task was changed somewhere else after this form opened (it is at version ${r.conflict} now), so nothing was saved. `
          + 'Open it again to see what it is now; what you typed here is not kept.' });
        return;
      }
      post({ type: 'error', text: r && r.refused ? `Not saved: ${words.reasonText(r.refused)}.` : r && r.gone ? 'Not saved: the background process is not running. It starts when a conversation opens.'
        : r && r.unsupported ? 'Not saved: the background process runs an earlier build of Agent Tower, which has no scheduled tasks.'
          : `Not saved: ${(r && r.failed) || 'the background process gave no answer'}.` });
    };
    const menu = editMenu.watch(panel.webview);
    panel.onDidDispose(() => menu.dispose());
    panel.webview.onDidReceiveMessage((msg) => {
      if (!msg || typeof msg !== 'object') return;
      Promise.resolve().then(async () => {
        if (msg.type === 'ready') { if (!zone && zoneOk(msg.zone)) zone = msg.zone; return; }
        if (msg.type === 'cancel') { panel.dispose(); return; }
        const d = msg.draft && typeof msg.draft === 'object' ? draftFrom(msg.draft) : null;
        if (msg.type === 'preview' && d) { post({ type: 'preview', html: previewHtml(previewOf(d, { now: now(), readerZone: zone })), fault: faultOf(d).why, fenced: fencedOf(d) }); return; }
        if (msg.type === 'choices' && typeof msg.engine === 'string' && agents.some((a) => a.engine === msg.engine)) {
          const c = await newChoices(msg.engine);
          if (c && typeof c === 'object' && !c.refused && !c.failed) offered.set(msg.engine, c);
          post(Object.assign({ type: 'choices' }, choicesHtml(c, msg.engine)));
          return;
        }
        if (msg.type === 'save' && d) { await save(d); return; }
        if (msg.type === 'reopen' && task) {
          const fresh = await reopen(task.id);
          panel.dispose();
          if (fresh) show(fresh);
        }
      }).catch((e) => { say(`scheduled task form: ${(e && e.message) || e}`); post({ type: 'error', text: `Not saved: ${String((e && e.message) || e).slice(0, 200)}.` }); });
    });
    panel.onDidDispose(() => { if (open.get(key) === entry) open.delete(key); });
    draw();
    return entry;
  }
  return {
    open: (item, opts) => show(item || null, opts && typeof opts === 'object' ? opts : {}),
    isOpen: (id) => open.has(id || ''),
    /* The conversations were renamed: each open form's list takes the names `fresh` (choicesOf's list now) gives them,
       for what it shows and for the title a task it saves keeps. */
    retitle(fresh) {
      const by = new Map((Array.isArray(fresh) ? fresh : []).filter((c) => c && typeof c.key === 'string').map((c) => [c.key, c]));
      for (const e of open.values()) {
        const titles = {};
        for (const c of e.list || []) {
          const now = by.get(c.key);
          if (!now || !now.title || now.title === c.title) continue;
          c.title = now.title;
          titles[c.key] = `${c.title}${c.agent ? ` — ${c.agent}` : ''}`;
        }
        if (Object.keys(titles).length) { try { e.panel.webview.postMessage({ type: 'titles', titles }); } catch (_) { /* closed */ } }
      }
    },
    dispose() { for (const e of [...open.values()]) { try { e.panel.dispose(); } catch (_) { /* closed */ } } open.clear(); },
  };
}

/* The page's fields as plain values of the kinds the form has. */
function draftFrom(raw) {
  const str = (k, max = 1000) => (typeof raw[k] === 'string' ? raw[k].slice(0, max) : '');
  return { name: str('name', 200), target: str('target', 400), prompt: str('prompt', PROMPT_MAX + 1), preset: str('preset', 20), minute: str('minute', 4), time: str('time', 8),
    weekday: str('weekday', 2), at: str('at', 20), cron: str('cron', 200), minutes: str('minutes', 8), tz: str('tz', 100), catchUp: raw.catchUp === true, whenClosed: raw.whenClosed === true,
    folder: str('folder', 4096), engine: str('engine', 40), model: str('model', 200), effort: str('effort', 40), mode: str('mode', 60),
    kind: raw.kind === 'command' ? 'command' : 'prompt', line: str('line', COMMAND_MAX + 1), cwd: str('cwd', 4096), timeout: str('timeout', 6), wake: str('wake', 400) || 'none',
    wakeWhen: str('wakeWhen', 20), note: str('note', NOTE_MAX + 1) };
}

/* The suggestions of the model, effort and mode inputs, from schedules.newChoices' answer for agent `engine`:
   { models, efforts, modes }, each the options of its datalist; a mode named as the agent's mode menu names it
   (page.js modeName), else as the host does, one that runs every tool unasked saying so. */
function choicesHtml(c, engine = '') {
  const list = (xs, label) => (Array.isArray(xs) ? xs : []).filter((x) => x && typeof (x.id || x.value) === 'string').slice(0, 300)
    .map((x) => `<option value="${esc(x.id || x.value)}" label="${esc(label(x))}"></option>`).join('');
  const named = (x) => require('./page').modeName(String(engine || ''), x.value, { unasked: !!c && c.defaultUnasked === true }) || x.name || x.value;
  return { models: list(c && c.models, (x) => x.name || x.id), efforts: list(c && c.efforts, (x) => x.name || x.value),
    modes: list(c && c.modes, (x) => `${named(x)}${x.unasked ? ' (runs every tool without asking)' : ''}`) };
}

module.exports = { createForms, presetOf, scheduleOf, draftError, commandError, wakeError, modeValueOf, wakeText, wakeNewText, WAKE_WHEN, WAKE_HINTS, NOTE_MAX, taskOf, patchOf, COMMAND_HINTS, KIND_FIXED, COMMAND_MAX, choicesOf, previewOf, startOf, formHtml, formShell, previewHtml, draftFrom, choicesHtml, newAgents, SCRIPT, FORM, PRESETS, NEW, NEW_TEMP };
