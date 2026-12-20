// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the host's process (main.js) gives host.js so that the host works with no window, as for a scheduled task that
 * runs while VS Code is closed:
 *
 *   createKeeper()            the part of each window's configure that keeps its engines' settings for its first folder
 *                             (engines-config.js save), with this host's writer stamp. A configure that names no folder
 *                             (a window with no folder open, or of a build before configure named one) keeps nothing.
 *   createNoWindowConfigure() host.js noWindowConfigure: while scheduled tasks are on (schedules/enabled.json, which
 *                             the windows write), the newest settings kept and the login shell's environment
 *                             (login-env.js), as configure takes them; { failed } with reason 'env-failed' when the
 *                             environment cannot be read, so that no program starts with the few variables the launcher
 *                             gave the host; { skip } when scheduled tasks are off or nothing is kept.
 */
const fs = require('fs');
const path = require('path');
const { readJson } = require('./files');
const enginesConfig = require('./engines-config');

/* Whether scheduled tasks are on, as the scheduler reads it (src/schedules/store.js enabled()): schedules/enabled.json
   under the host's folder says enabled true and runInBackground not false, in a format this build reads
   (src/schedules/format.js). A link there counts as off. */
function scheduledTasksOn(d) {
  const file = path.join(d.base, 'schedules', 'enabled.json');
  try { if (fs.lstatSync(file).isSymbolicLink()) return false; } catch (_) { return false; }
  const v = readJson(file);
  return !!v && Number.isInteger(v.format) && v.format >= 1 && !require('../schedules/format').tooNew(v) && v.enabled === true && v.runInBackground !== false;
}

/* (params, from) => void, for each window's configure. `writer()` gives this host's stamp (src/schedules/format.js
   writerStamp()). */
function createKeeper({ d, writer = () => null, log = () => {}, now } = {}) {
  let said = '';
  return (params, from) => {
    const p = params && typeof params === 'object' ? params : {};
    if (typeof p.folder !== 'string' || !p.folder) return;
    try {
      const r = enginesConfig.save(d, { folder: p.folder, engines: p.engines, from, writer: writer(), ...(now ? { now } : {}) });
      const line = r.written ? '' : `${r.why}:${r.file}`;
      if (line && line !== said) log(`the settings of the window for ${p.folder} are not kept: ${r.why === 'newer-format' ? 'a newer build keeps them in a newer format' : r.why === 'newer-window' ? 'a window of a newer build gave them' : r.why === 'link' ? 'their file or folder is a link' : 'the folder cannot be resolved'}`);
      said = line;
    } catch (e) { log(`keeping the settings of the window for ${p.folder}: ${(e && e.message) || e}`); }
  };
}

/* () => Promise of what host.js loadWithoutWindow() takes. `readEnv` is login-env.js read; `on(d)` scheduledTasksOn. */
function createNoWindowConfigure({ d, readEnv = (o) => require('./login-env').read(o), on = scheduledTasksOn } = {}) {
  return async () => {
    if (!on(d)) return { skip: 'scheduled tasks are off' };
    const kept = enginesConfig.newest(d);
    if (!kept) return { skip: 'no window has given settings to keep' };
    const r = await readEnv();
    if (!r || !r.ok) return { failed: { reason: 'env-failed', detail: r ? `${r.reason}: ${r.detail}` : 'no answer' } };
    const l = enginesConfig.loadable(kept, r.env);
    return { params: { engines: l.engines, env: r.env }, incomplete: l.incomplete, folder: String(kept.folder || '') };
  };
}

module.exports = { scheduledTasksOn, createKeeper, createNoWindowConfigure };
