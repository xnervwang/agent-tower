// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notification a window shows once it has read the scheduled tasks after reaching the conversation host, about
 * what the scheduler did while nobody was looking: with no window open there is nowhere else to say it. It counts the
 * runs nobody has seen and those of them that did not succeed (failed, timed out, skipped, not run, or ended in a way
 * nobody knows), and names the tasks the scheduler paused by itself. It is shown only when there is one of those
 * last two, and only once for each such run or pause on this machine: the keys of what it told are kept in the
 * editor's global state, the latest TOLD_MAX of them. A run a window already warned of as it ended (`told`, a scheduled
 * command's failure that woke no conversation: src/agent-host/schedules.js noticeFor) is counted among the runs and
 * not again among those that did not succeed. It counts apart the runs whose result was to wake a conversation and was
 * given up (the record's wake.state given-up), not told already: a run both failed and not delivered is in both counts,
 * and once among the runs.
 *
 *   summaryOf(list, told)   null, or { runs, unsuccessful, undelivered, paused: [label], failed: [label], lost: [label], ids,
 *                           keys }: `paused` each such task as words.js labelOf names it (#3 "Morning triage"), `failed`
 *                           the tasks of the runs that did not succeed and `lost` those of the results that did not reach
 *                           their conversation, each once, `ids` the tasks it is about, `keys` what it tells that `told`
 *                           (a Set) does not have yet
 *   textOf(s)               its sentence, each count followed by the tasks it counts while there are at most NAMED of them
 *   remember(memo, keys)    adds `keys` to what is kept as told
 *   launcherNews(file, since)   what the launcher wrote to its log (src/agent-host/launcher.js, run/<host>/launcher.log)
 *                           after time `since`: { problems: [{ at, word, detail }], started, latest }, `started` how many
 *                           times it started the host, `latest` the time of its last line; the problems are the lines
 *                           of the words in PROBLEMS
 *   launcherText(news, platform)   its sentence, naming the entry the launcher could not remove as it is on `platform`
 *
 * No editor API here but the memento it is given.
 */
const words = require('./words');

const fs = require('fs');

const TOLD_KEY = 'agentTower.scheduledTasks.told';
/* The launcher's words for what it could not do (launcher.js): what the user may have to see to. */
const PROBLEMS = Object.freeze({
  'no-build': 'found no build of Agent Tower to start',
  'no-copy': 'found the build it was to start gone',
  'no-node': 'found no Node to start it with',
  'nothing-to-start': 'found neither a build of Agent Tower nor a Node to start it with',
  'remove-failed': 'could not remove its crontab lines',
  'start-failed': 'could not start it',
});
/* The entry the launcher removes, on each system (src/agent-host/autostart.js). */
const ENTRY = Object.freeze({ darwin: 'its LaunchAgent', win32: 'its scheduled task' });
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const TOLD_MAX = 500;
/* How many tasks the sentence names after a count; more are only counted. */
const NAMED = 3;

function summaryOf(list, told = new Set()) {
  const items = list && Array.isArray(list.tasks) ? list.tasks.filter((x) => x && x.task && typeof x.task.id === 'string') : [];
  let runs = 0, unsuccessful = 0, undelivered = 0;
  const paused = [], failed = [], lost = [], ids = new Set(), keys = [];
  for (const item of items) {
    const lastRuns = Array.isArray(item.lastRuns) ? item.lastRuns.filter(Boolean) : [];
    const unseen = Number.isInteger(item.unseen) ? item.unseen : lastRuns.filter((r) => r.seen === false && r.outcome !== 'dispatched').length;
    const bad = lastRuns.filter((r) => r.seen === false && r.told !== true && words.unsuccessful(r));
    const counted = Math.max(bad.length, Number.isInteger(item.unseenUnsuccessful) ? item.unseenUnsuccessful : 0);
    const warned = lastRuns.filter((r) => r.seen === false && r.told === true && words.unsuccessful(r)).length;
    runs += Math.max(unseen, counted + warned);
    unsuccessful += counted;
    if (counted > 0) failed.push(words.labelOf(item.task.name, item.number));
    for (const r of bad) { const k = `run:${String(r.runId || '')}`; if (r.runId && !told.has(k)) { keys.push(k); ids.add(item.task.id); } }
    /* Results that did not reach their conversation. */
    const gone = lastRuns.filter((r) => r.seen === false && r.told !== true && r.wake && typeof r.wake === 'object' && r.wake.state === 'given-up');
    undelivered += gone.length;
    if (gone.length) lost.push(words.labelOf(item.task.name, item.number));
    for (const r of gone) { const k = `wake:${String(r.runId || '')}`; if (r.runId && !told.has(k)) { keys.push(k); ids.add(item.task.id); } }
    const st = item.state || {};
    if (words.statusOf(item.task, st).auto) {
      const k = `paused:${item.task.id}:${String(st.pausedReason || '')}`;
      paused.push(words.labelOf(item.task.name, item.number));
      if (!told.has(k)) { keys.push(k); ids.add(item.task.id); }
    }
  }
  return keys.length ? { runs, unsuccessful, undelivered, paused, failed, lost, ids: [...ids], keys } : null;
}

function textOf(s) {
  const parts = [];
  /* The tasks a count is of, after it, while there are few enough to read. */
  const of = (names) => (Array.isArray(names) && names.length && names.length <= NAMED ? ` (${names.join(', ')})` : '');
  if (s.runs > 0) {
    const lost = Number(s.undelivered) > 0 ? `the result${s.undelivered === 1 ? ' of 1 run' : `s of ${s.undelivered} runs`} did not reach ${s.undelivered === 1 ? 'its' : 'their'} conversation${of(s.lost)}` : '';
    const bad = s.unsuccessful ? `${s.unsuccessful} did not succeed${of(s.failed)}` : '';
    const after = bad && lost ? `; ${bad}, and ${lost}` : bad ? ` and ${bad}` : lost ? `; ${lost}` : '';
    parts.push(`While you were away, scheduled tasks ran ${s.runs} time${s.runs === 1 ? '' : 's'}${after}.`);
  }
  if (s.paused.length === 1) parts.push(`${s.paused[0]} paused itself.`);
  else if (s.paused.length > 1) parts.push(`${s.paused.length} tasks paused themselves.`);
  return parts.join(' ');
}

const toldOf = (memo) => { const v = memo && typeof memo.get === 'function' ? memo.get(TOLD_KEY, []) : []; return new Set(Array.isArray(v) ? v.filter((k) => typeof k === 'string') : []); };
function remember(memo, keys) {
  if (!memo || typeof memo.update !== 'function' || !keys.length) return Promise.resolve();
  const all = [...toldOf(memo)].filter((k) => !keys.includes(k)).concat(keys).slice(-TOLD_MAX);
  return Promise.resolve(memo.update(TOLD_KEY, all)).catch(() => {});
}

function launcherNews(file, since = 0) {
  const out = { problems: [], started: 0, latest: 0 };
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (_) { return out; }
  for (const line of text.split('\n')) {
    const [when, word, ...rest] = line.split('\t');
    if (!TIME.test(when || '')) continue;
    const at = Date.parse(when);
    if (!(at > since)) continue;
    out.latest = Math.max(out.latest, at);
    if (word === 'started') out.started++;
    else if (Object.prototype.hasOwnProperty.call(PROBLEMS, word)) out.problems.push({ at, word, detail: rest.join('\t').slice(0, 300) });
  }
  return out;
}

function launcherText(news, platform = process.platform) {
  const words = [...new Set(news.problems.map((p) => p.word))];
  const what = words.map((w) => (w === 'remove-failed' && ENTRY[platform] ? `could not remove ${ENTRY[platform]}` : PROBLEMS[w])).join(', and ');
  const last = news.problems[news.problems.length - 1];
  return `While VS Code was closed, the launcher that starts the background process ${what}${last && last.detail ? ` (${last.detail})` : ''}, so scheduled tasks may not have run.`;
}

module.exports = { summaryOf, textOf, remember, toldOf, launcherNews, launcherText, TOLD_KEY, TOLD_MAX, PROBLEMS };
