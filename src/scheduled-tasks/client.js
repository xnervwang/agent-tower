// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Scheduled tasks view's requests to the conversation host. Only the host's scheduler reads and writes the tasks
 * under <base>/schedules/, so the view and its form change them through these requests alone: each is a `module`
 * request named schedules.<op> on the window's link to the host (src/agent-host/remote.js connectWindow, which never
 * starts a host). A call never rejects. It resolves to the host's answer, or to
 *   { gone: true }          no host answers (none runs, or it went away while asked)
 *   { unsupported: true }   the host that runs has no scheduler: it is of a build from before it
 *   { failed: reason }      anything else, the reason at most 200 characters
 *
 *   list(folder)                  { tasks: [{ task, state, lastRuns, unseen, running, runningSince }], kinds, commands }
 *   create(task)                  { id } or { refused: reason }
 *   update(id, revision, patch)   { revision } or { conflict: revision now }
 *   remove(id)                    { deleted: true }
 *   pause(id), resume(id)         the task's new state
 *   keep(id)                      the task's new state: the user's Keep of a task its conversation asked to delete
 *   runNow(id)                    { runId }, refused for a task that waits for approval
 *   stopRun(id)                   { stopping: runId }: the run under way of a task that runs a command is asked to stop
 *   approve(id, revision, shown?), reject(id, revision)   `shown` { command, fingerprint } of a command task: the hash
 *                        of the command and the key of the files the window showed (schedules.commandView)
 *   commandView(id)      what an approval of a command task shows
 *                                 the task's new state, or { conflict: the revision now } when it changed since
 *                                 `revision`, the one the user was shown, was read: the view's Approve… and Reject, and a
 *                                 chat page's card for a task a model made or changed (chat/src/host/scheduled-page.js);
 *                                 `revision` a whole number from 1, else { failed }
 *   pauseAll()                    { paused: n }
 *   resumeAll()                   { resumed: n }: the tasks the last pauseAll() paused that are still paused so
 *   markSeen(id, runIds)          {}
 *   history(id, page, anchor)     page `page` (from 1) of the task's whole history, newest first, the page numbers
 *                                 standing on `anchor` runs (0 for all there are): { task, running, rows, total,
 *                                 anchor, newer, page, pages, size }
 *   retitle(id, title)            { title }: the task keeps `title` as its conversation's title, with no new revision
 *   entry()                       the host's entry that starts it while VS Code is closed, made again now
 *                                 ({ state, reason, wanted, needed, consent })
 *   newChoices(engine)            what the form offers for a task that starts a new conversation of `engine`:
 *                                 { models, efforts, modes, defaultUnasked } (src/agent-host/schedules.js)
 *   running()                     whether a host answers, connecting when one runs
 *   onChanged(fn)                 fn(id) for each event schedules.changed { id } the host's scheduler sends to the
 *                                 windows (the link's onModuleEvent): { dispose }
 *   onConnect(fn)                 fn() on each connection to a host: { dispose }
 *
 * deps: link() (the link, made when first asked for), log(line).
 */
const { GONE } = require('../agent-host/client');

const EVENT = 'schedules.changed';
const idOk = (id) => typeof id === 'string' && /^[0-9a-f]{12}$/.test(id);

function createClient({ link, log = () => {} }) {
  const ask = (op, args) => Promise.resolve()
    .then(() => link().module(`schedules.${op}`, args))
    .then((r) => (r && typeof r === 'object' && !Array.isArray(r) ? r : { failed: 'the conversation host gave no answer' }), (e) => {
      const code = e && e.code;
      if (GONE.has(code) || code === 'disconnected') return { gone: true };
      if (code === 'unsupported') return { unsupported: true };
      const reason = String((e && e.message) || e).slice(0, 200);
      log(`scheduled tasks: schedules.${op}: ${reason}`);
      return { failed: reason };
    });
  const byId = (op) => (id) => (idOk(id) ? ask(op, { id }) : Promise.resolve({ failed: 'no task was named' }));
  const decide = (op, id, revision) => (!idOk(id) ? Promise.resolve({ failed: 'no task was named' })
    : !Number.isInteger(revision) || revision < 1 ? Promise.resolve({ failed: 'no revision was named' }) : ask(op, { id, revision }));
  return {
    list: (folder) => ask('list', folder ? { folder: String(folder) } : {}),
    create: (task) => ask('create', { task }),
    update: (id, revision, patch) => (idOk(id) ? ask('update', { id, revision, patch }) : Promise.resolve({ failed: 'no task was named' })),
    remove: byId('delete'),
    pause: byId('pause'),
    resume: byId('resume'),
    keep: byId('keep'),
    runNow: byId('runNow'),
    stopRun: byId('stopRun'),
    approve: (id, revision, shown) => (shown && typeof shown === 'object' && Number.isInteger(revision) && idOk(id)
      ? ask('approve', Object.assign({ id, revision }, typeof shown.command === 'string' ? { command: shown.command } : {}, typeof shown.fingerprint === 'string' ? { fingerprint: shown.fingerprint } : {}))
      : decide('approve', id, revision)),
    commandView: byId('commandView'),
    reject: (id, revision) => decide('reject', id, revision),
    pauseAll: () => ask('pauseAll', {}),
    resumeAll: () => ask('resumeAll', {}),
    entry: () => ask('entry', {}),
    newChoices: (engine) => (typeof engine === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(engine) ? ask('newChoices', { engine }) : Promise.resolve({ failed: 'no agent was named' })),
    markSeen: (id, runIds) => (idOk(id) && Array.isArray(runIds) && runIds.length
      ? ask('markSeen', { id, runIds: runIds.filter((r) => typeof r === 'string').slice(0, 200) }) : Promise.resolve({})),
    history: (id, page = 1, anchor = 0) => (idOk(id) ? ask('history', { id, page: Number.isSafeInteger(page) && page > 0 ? page : 1, anchor: Number.isSafeInteger(anchor) && anchor > 0 ? anchor : 0 })
      : Promise.resolve({ failed: 'no task was named' })),
    retitle: (id, title) => (idOk(id) && typeof title === 'string' && title.trim() ? ask('retitle', { id, title: title.slice(0, 400) }) : Promise.resolve({ failed: 'no task or title was named' })),
    running: () => Promise.resolve().then(() => link().running()).catch(() => false),
    onChanged(fn) {
      let l = null;
      try { l = link(); } catch (_) { l = null; }
      if (!l || typeof l.onModuleEvent !== 'function' || typeof fn !== 'function') return { dispose() {} };
      return l.onModuleEvent((name, params) => { if (name === EVENT) fn(params && typeof params.id === 'string' ? params.id : ''); });
    },
    onConnect(fn) {
      let l = null;
      try { l = link(); } catch (_) { l = null; }
      return l && typeof l.onConnect === 'function' ? l.onConnect(() => fn()) : { dispose() {} };
    },
  };
}

module.exports = { createClient, EVENT };
