// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a chat page shows of the scheduled tasks that send their prompt to its conversation, which this window's part
 * (window.js `page`) hands to the chat pages through src/host.js scheduledTasks: the tasks its agent map lists
 * (chat/media/scheduled-tasks.js draws them), and those of them a model made or changed that wait for the user's
 * approval, each shown in a card over the page's message box, with the cards of the tasks the page's conversation
 * asked for that send to another conversation or start a new one each time, which its map does not list. A task that has ended (it ran once, expired, was missed,
 * or was rejected) is left to the Scheduled tasks view: it runs no more, and the map's pill counts each task the map
 * lists as a timer.
 *
 *   pageOf(list, key, ctx) -> { on, tasks, asks }
 *     list  the scheduler's last answer to schedules.list, or null before one came
 *     key   the conversation's key as a task's target names it, `<engine>:<session id>`
 *     ctx   { on, now, machine, trusted, background, host, titleOf(target), readerZone, lang }: `on` whether
 *           agentTower.chat.scheduledTasks is on, `readerZone` the reader's zone ('' when not known), `lang` VS Code's
 *           display language (text.js), the rest as the view's model() takes them
 *   A task: { id, number?, name, revision, dot, status: { text, tone }, readOnly, next: { text, zone, local, localZone },
 *     freq: { text, title }, last: { text, tone, why, ago } or null, command, wake, actions, off }. `command` is, for a
 *     task that runs a command and wakes this conversation with its result, { line, title, when }: the command's first
 *     characters as the view's row shows them, the whole command and its folder, and when it wakes the conversation
 *     (words.js wakeWhenText); null for a prompt task. `wake` is { text, tone } of its results that wait to reach the
 *     conversation, are held or were not delivered (words.js wakeRowText), null for none. `dot` is 'timer' while it will
 *     run, 'failed' once the scheduler paused it, 'idle' otherwise; `next` is its next run in its own zone and, where
 *     the reader's zone reads otherwise, in the reader's; `freq` how often it runs, as the view's rows say it
 *     (words.js frequencyOf), in `lang`; `actions` are its buttons in order (run, pause or resume, edit, remove), and `off`
 *     says for each of them that cannot be used now why not, `number` the task's as the view's row has it (absent for none).
 *     The order is the view's: the one due first, then by name.
 *   An ask: { id, revision, number?, name, prompt, made, by: { title, self }, schedule, zone, next, local, localZone, target,
 *     catchUp, whenClosed, expires, permission, mode, runsWith, allowed, warning }: all the task will do, for the user to approve
 *     revision `revision` of it. `made` is 'made' for a task the model made, 'changed' for one it changed; `by` the
 *     conversation it was made in (its title as the lists give it, else as the task keeps it), `self` when that is this
 *     one; `schedule` its schedule in words (scheduleText), and `zone` its zone, which When writes after them, '' where
 *     they name it themselves (a one-time task's time); `next` and `local` its next three times in its zone and in the
 *     reader's; `target` this conversation's title,
 *     or where else it sends as the approval dialog says it (view.js targetText); `expires` '' for a task that does not
 *     expire, `permission` the permission mode the task keeps, in the words its conversation's agent names it by
 *     (modeWords), '' when none was recorded or the task starts new conversations, and `mode` { value, skip } the mode
 *     option value it stands for, which the page names as its mode
 *     menu does (src/schedules/permission.js optionOf), '' for another conversation's; for a task that starts a new
 *     conversation each time, `runsWith` and `allowed` what those run with and may run without asking (view.js
 *     newRunText), '' otherwise; `warning` the words that say its new conversations run every tool without asking, where
 *     they do (view.js unaskedWarning), else ''; for a task that runs a command, `command`, what its approval shows
 *     (approval.js factsOf), from ctx.views(id), the host's command view of it as the window last read it.
 *
 *   scheduleText(schedule, tz, now)   a schedule in words: "Weekdays at 09:03", "Every 30 minutes"; a cron line it
 *                                     has no words for as written, after "cron "; a one-time task's time with its zone,
 *                                     "Once, Sat, Jan 2, 11:27 UTC"
 *   whenText(schedule, tz, now)       those words as When gives them, the zone `tz` after them in brackets where they do
 *                                     not name it: "Weekdays at 09:03 (America/New_York)"
 *   modeName(engine, value, { unasked })   the name `engine`'s page gives mode option value `value` in its mode menu
 *   modeChoices(engine, { offered, unasked })   the modes a task that starts a new conversation of `engine` can keep,
 *                                     each with its value and names, the host's `offered` ones first
 *   modeUnlisted(engine, value, modes)   whether mode `value` can be one that `modes` (modeChoices) does not list
 *   waitsForApproval(task, state)     whether a task waits for the user to approve the revision it is at
 *
 * No editor API here.
 */
const viewPart = require('./view');
const approvalPart = require('./approval');
const words = require('./words');
const permissionModes = require('../schedules/permission');
const { presetOf } = require('./form');
const { nextRuns, zoneOk, wallOf, atLocal, instantOf } = require('./from-core');

/* The states of a task that runs no more. */
const TERMINAL = Object.freeze(['done', 'expired', 'missed', 'cancelled']);
/* How many of its next times an ask shows, as the form's preview does. */
const ASK_RUNS = 3;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MAX_PERMISSION = 100;

const statusOf = (item) => String((item && item.state && item.state.status) || 'active');
const ofKey = (item, key) => !!item && !!item.task && typeof item.task.id === 'string' && !!item.task.target && typeof item.task.target === 'object'
  && item.task.target.kind === 'conversation' && item.task.target.key === key;

/* A model's task, or its change, waits for the user's approval until the revision it is at is approved; a rejected
   one, or one that ended, waits for nothing (src/schedules/scheduler.js approvedNow). */
function waitsForApproval(task, state) {
  const status = String((state && state.status) || 'active');
  if (status === 'pending') return true;
  if (TERMINAL.includes(status)) return false;
  const a = task && task.approval;
  if (!a || typeof a !== 'object' || a.state === 'rejected') return false;
  return !(a.state === 'approved' && Number(a.revision) === Number(task.revision));
}

/* A schedule in words, and whether those words name its zone themselves, as a one-time task's time does:
   { text, zoned }. */
function whenOf(schedule, tz = '', now = Date.now()) {
  const s = schedule && typeof schedule === 'object' ? schedule : {};
  const plain = (text) => ({ text, zoned: false });
  if (s.type === 'at') {
    const at = instantOf(atLocal(s.at), tz || 'UTC');
    return Number.isFinite(at) && at > 0 ? { text: `Once, ${words.timeText(at, tz, now)}`, zoned: true } : plain(`Once, ${String(s.at || '')}`);
  }
  if (s.type === 'every') {
    const n = Number(s.minutes) || 0;
    if (n >= 60 && n % 60 === 0) return plain(n === 60 ? 'Every hour' : `Every ${n / 60} hours`);
    return plain(n === 1 ? 'Every minute' : `Every ${n} minutes`);
  }
  const p = presetOf(s);
  if (p.preset === 'hourly') return plain(`Every hour at :${String(p.minute).padStart(2, '0')}`);
  if (p.preset === 'daily') return plain(`Every day at ${p.time}`);
  if (p.preset === 'weekdays') return plain(`Weekdays at ${p.time}`);
  if (p.preset === 'weekly') return plain(`Every ${DAYS[p.weekday]} at ${p.time}`);
  return plain(`cron ${p.cron}`);
}
const scheduleText = (schedule, tz = '', now = Date.now()) => whenOf(schedule, tz, now).text;
/* What When says of a schedule: its words, then its zone in brackets where they do not name it. */
function whenText(schedule, tz = '', now = Date.now()) {
  const w = whenOf(schedule, tz, now);
  return w.zoned || !tz ? w.text : `${w.text} (${tz})`;
}

/* The modes of Codex's composer and of agy, as their pages name them (src/engines/codex/permission-picks.js, agy's mode
   option). */
const MODE_NAMES = Object.freeze({
  codex: Object.freeze({ ask: 'Ask for approval', 'auto-review': 'Approve for me', 'full-access': 'Full access' }),
  antigravity: Object.freeze({ default: 'Default', plan: 'Plan', 'accept-edits': 'Accept edits', auto: 'Auto' }),
});
const composer = () => require('../../chat/media/composer.js');
/* The name the mode menu of `engine`'s page gives mode option value `value`, '' where it gives none: Claude Code's as
   its panel does (chat/media/composer.js claudeModes), the modes of Codex's composer and of agy (MODE_NAMES), and
   OpenCode's plan and build, build as Ask before edits while its permission prompts are on and as Build while they are
   off (`unasked`: composer.js permissionModes). */
function modeName(engine, value, { unasked = false } = {}) {
  const v = String(value || '');
  if (!v) return '';
  let named = '';
  if (engine === 'claude') named = (composer().claudeModes([{ value: v }])[0] || {}).name || '';
  else if (engine === 'opencode') named = (composer().permissionModes({ values: [{ value: v }] }, false, unasked).entries.find((e) => e.value.split(':')[0] === v) || {}).name || '';
  else named = (MODE_NAMES[engine] || {})[v] || '';
  return named !== v ? named : '';
}
/* The modes a task that starts a new conversation of `engine` can keep (target.settings.permissionMode), which the
   form's Mode box takes by value or by name: [{ value, name, names }], `name` the one the agent's page gives it
   (modeName), else the host's, `names` all it goes by: the page's, OpenCode's build by both its names, and the host's.
   `offered` the modes the host lists for the agent now (schedules.newChoices `modes`, [{ value, name }]), first; then
   those every conversation of Claude Code, Codex and agy has (src/schedules/permission.js CLAUDE, MODE_NAMES), and
   OpenCode's build and plan. `unasked` (newChoices' defaultUnasked) says which name of build OpenCode's page gives. */
function modeChoices(engine, { offered = [], unasked = false } = {}) {
  const out = [];
  const add = (value, hostName) => {
    const v = String(value || ''), host = String(hostName || '');
    if (!v || out.some((m) => m.value === v)) return;
    const page = modeName(engine, v, { unasked });
    const other = engine === 'opencode' ? modeName(engine, v, { unasked: !unasked }) : '';
    out.push({ value: v, name: page || host || v, names: [...new Set([page, other, host])].filter((n) => n && n !== v) });
  };
  for (const m of Array.isArray(offered) ? offered : []) if (m && typeof m.value === 'string') add(m.value, m.name);
  const kept = engine === 'claude' ? Object.keys(permissionModes.CLAUDE) : engine === 'opencode' ? [composer().ASK, 'plan'] : Object.keys(MODE_NAMES[engine] || {});
  for (const v of kept) add(v, '');
  return out;
}
/* Whether a mode of `engine` can be none that modeChoices() lists, as `value`: any of OpenCode, whose modes are the
   agents its folders define, a Codex permission profile of config.toml (profile:<id>) and Codex's custom settings, and
   any of an agent with none listed. */
const modeUnlisted = (engine, value, modes) => engine === 'opencode' || !(Array.isArray(modes) && modes.length) || (engine === 'codex' && (/^profile:/.test(value) || value === 'custom'));

/* The permission mode `recorded` a task keeps for a conversation of `engine`, in the words that agent's page names it
   by: Claude Code's as its panel does (chat/media/composer.js claudeModes), the Codex mode whose settings they are, else
   those settings, whether OpenCode's permission prompts are on, agy's mode and whether agy skips its permissions. The
   kept words themselves where they name nothing. */
function modeWords(engine, recorded) {
  const r = String(recorded || '');
  if (!r) return '';
  if (engine === 'opencode') return r === 'unasked' ? "OpenCode's permission prompts off" : r === 'asks' ? "OpenCode's permission prompts on" : r;
  const o = permissionModes.optionOf(engine, r);
  const named = o.value ? modeName(engine, o.value) : '';
  if (named) return o.skip ? `${named}, agy started with --dangerously-skip-permissions` : named;
  const codex = engine === 'codex' ? /^approval=(\S+) sandbox=(\S+) reviewer=(\S+)$/.exec(r) : null;
  if (codex) return `approval ${codex[1]}, sandbox ${codex[2]}${codex[3] === 'user' ? '' : `, reviewed by ${codex[3]}`}`;
  return r;
}

/* Whether the reader's zone `zone` is another than the task's `tz` and reads any of `times` otherwise. */
const elsewhere = (zone, tz, times) => !!zone && zoneOk(zone) && zone !== tz && times.some((t) => JSON.stringify(wallOf(t, tz)) !== JSON.stringify(wallOf(t, zone)));

/* Why button `act` of a task in state `status` cannot be used now, when nothing else stops it. */
function offWhy(act, status) {
  if (act === 'run') return status === 'pending' ? 'It waits for your approval' : status === 'paused' ? 'Resume it first' : 'It is not active';
  if (act === 'pause') return 'It is not active';
  if (act === 'resume') return 'It is not paused';
  return 'It cannot be changed now';
}

function taskOf(r, item, { now, zone, lock }) {
  const tz = String(item.task.tz || '');
  const due = viewPart.dueOf(item, now);
  const local = due && elsewhere(zone, tz, [due]) ? words.timeText(due, zone, now) : '';
  const status = statusOf(item);
  const actions = ['run', r.can.resume ? 'resume' : 'pause', 'edit', 'remove'];
  const off = {};
  for (const a of actions) if (!r.can[a]) off[a] = lock || r.readOnly || offWhy(a, status);
  return {
    id: r.id, ...(r.number ? { number: r.number } : {}), name: r.name, revision: r.revision,
    dot: status === 'active' && !r.readOnly ? 'timer' : r.status.auto ? 'failed' : 'idle',
    status: { text: r.status.text, tone: r.status.tone }, readOnly: r.readOnly,
    next: { text: r.next.text, zone: r.next.zone, local, localZone: local ? zone : '' },
    freq: { text: r.freq.text, title: r.freq.title },
    last: r.last ? { text: r.last.text, tone: r.last.tone, why: r.last.why, ago: r.last.ago } : null,
    command: r.command && r.command.when ? { line: r.command.preview, title: r.command.title, when: r.command.when } : null,
    wake: r.wake ? { text: r.wake.text, tone: r.wake.tone } : null,
    actions, off,
  };
}

function askOf(r, item, { now, zone, key, titleOf, views, platform }) {
  const t = item.task;
  const tz = String(t.tz || '');
  const times = nextRuns(t, { from: now, count: ASK_RUNS });
  const other = elsewhere(zone, tz, times);
  const by = t.createdBy && typeof t.createdBy.key === 'string' ? t.createdBy.key : '';
  const at = by.indexOf(':');
  let byTitle = '';
  try { byTitle = at > 0 ? String((titleOf({ engine: by.slice(0, at), sessionId: by.slice(at + 1) }) || {}).title || '').trim() : ''; } catch (_) { byTitle = ''; }
  if (!byTitle && t.createdBy && typeof t.createdBy.title === 'string') byTitle = t.createdBy.title.trim().slice(0, 200);
  const recorded = t.permission && typeof t.permission.recorded === 'string' ? t.permission.recorded : '';
  const target = t.target || {};
  /* This page's own conversation is named as before; another, or a new one each time, as the approval dialog says it.
     A mode is named by this page's menu only for this page's conversation, whose menu it is. */
  const own = target.kind === 'conversation' && target.key === key;
  const run = target.kind === 'new' ? viewPart.newRunText(t) : null;
  const when = whenOf(t.schedule, tz, now);
  return {
    id: t.id, revision: Number(t.revision) || 0, ...(r.number ? { number: r.number } : {}), name: r.name, prompt: String(t.prompt || ''), made: Number(t.revision) > 1 ? 'changed' : 'made',
    by: { title: byTitle, self: !!by && by === key },
    schedule: when.text, zone: when.zoned ? '' : tz, next: times.map((x) => words.timeText(x, tz, now)),
    local: other ? times.map((x) => words.timeText(x, zone, now)) : [], localZone: other ? zone : '',
    target: own ? r.target.title : viewPart.targetText(target, target.kind === 'conversation' ? String((titleOf(target) || {}).title || '') : ''),
    catchUp: t.catchUp !== false, whenClosed: t.whenClosed !== false,
    expires: Number(t.expiresAt) > 0 ? words.timeText(Number(t.expiresAt), tz, now) : '',
    permission: run ? '' : modeWords(String(target.engine || ''), recorded).slice(0, MAX_PERMISSION),
    mode: own ? permissionModes.optionOf(String(target.engine || ''), recorded) : { value: '', skip: false },
    runsWith: run ? run.runsWith : '', allowed: run ? run.allowed : '',
    warning: viewPart.unaskedWarning(t),
    /* A task that runs a command: what its approval shows (approval.js factsOf), from the host's command view of it once
       the window has read it; `ready` false until then, and its card cannot be approved. */
    ...(t.kind === 'command' ? { command: approvalPart.factsOf(t, typeof views === 'function' ? views(t.id) : null, { platform }) } : {}),
  };
}

function pageOf(list, key, ctx = {}) {
  if (ctx.on !== true) return { on: false, tasks: [], asks: [] };
  const k = typeof key === 'string' ? key : '';
  /* The tasks that send to this conversation, and those it asked for that send elsewhere, whose cards it shows too. */
  const asked = (x) => !!x && !!x.task && typeof x.task.id === 'string' && !!x.task.createdBy && x.task.createdBy.kind === 'model' && x.task.createdBy.key === k && !!x.task.target && typeof x.task.target === 'object';
  const items = k && list && Array.isArray(list.tasks) ? list.tasks.filter((x) => (ofKey(x, k) || asked(x)) && !TERMINAL.includes(statusOf(x))) : [];
  if (!items.length) return { on: true, tasks: [], asks: [] };
  const now = Number.isFinite(ctx.now) ? ctx.now : Date.now();
  const zone = typeof ctx.readerZone === 'string' ? ctx.readerZone : '';
  const titleOf = typeof ctx.titleOf === 'function' ? ctx.titleOf : () => ({ title: '' });
  const m = viewPart.model({ ...list, tasks: items }, { now, folders: [], machine: ctx.machine || '', trusted: ctx.trusted !== false, background: ctx.background !== false,
    host: ctx.host, titleOf, open: new Set(), lang: typeof ctx.lang === 'string' && ctx.lang ? ctx.lang : 'en' });
  const lock = viewPart.lockWhy(m);
  const byId = new Map(items.map((x) => [x.task.id, x]));
  const tasks = [], asks = [];
  for (const g of m.groups) {
    for (const r of g.rows) {
      const item = byId.get(r.id);
      if (!item) continue;
      if (ofKey(item, k)) tasks.push(taskOf(r, item, { now, zone, lock }));
      if (!r.readOnly && waitsForApproval(item.task, item.state)) asks.push(askOf(r, item, { now, zone, key: k, titleOf, views: ctx.views, platform: ctx.platform }));
    }
  }
  return { on: true, tasks, asks };
}

module.exports = { pageOf, scheduleText, whenText, modeName, modeChoices, modeUnlisted, waitsForApproval, TERMINAL, ASK_RUNS };
