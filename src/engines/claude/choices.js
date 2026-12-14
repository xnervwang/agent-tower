// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model, effort and permission mode last chosen for each conversation here, kept in a file of the engine's storage
 * folder. `claude --resume` starts with the program's own defaults and not with what the conversation last ran with, so
 * the engine passes these when it starts the conversation again: after its tab is closed and opened, after a reload,
 * after the program stopped.
 *
 * An entry is { model, effort, mode, rewindAt, rewindBefore, at }; `model` is the program's name for it without the
 * engine's prefix, '' for the program's own choice, and so are `effort` and `mode`. `rewindAt` and `rewindBefore` are a
 * rewind to before a message that no message has followed yet (conversation.js rewindTo), '' for none. Only the newest MAX are kept. The windows of one VS Code
 * share the folder, so every change reads the file again and replaces it whole.
 *
 * A conversation opened here with nothing chosen for it keeps the model and effort it was first shown with (keepShown):
 * a later change of the program's own default does not change a conversation the user has seen. A field set before, ''
 * included (the program's own choice, picked as such), is not replaced.
 *
 * userSetting() writes one key of Claude Code's user settings, <config>/settings.json, as Claude Code's own /model does
 * for every conversation started after it.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');

const FILE = 'claude-choices.json';
const MAX = 2000;
const FIELDS = Object.freeze(['model', 'effort', 'mode', 'rewindAt', 'rewindBefore']);

/* dir: the engine's storage folder; without one nothing is kept. */
function createChoices({ dir = '', now = Date.now, log = () => {} } = {}) {
  const file = dir ? path.join(dir, FILE) : '';
  const read = () => {
    if (!file) return {};
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    } catch (_) { return {}; }
  };
  const write = (all) => {
    const kept = Object.entries(all).filter(([, e]) => e && typeof e === 'object').sort((a, b) => (Number(b[1].at) || 0) - (Number(a[1].at) || 0)).slice(0, MAX);
    try {
      fs.mkdirSync(dir, { recursive: true });
      writeAtomic(file, JSON.stringify(Object.fromEntries(kept)));
    } catch (e) { log(`the model and effort chosen for a conversation could not be kept: ${e.message}`); }
  };
  return {
    /* Sets the fields of `choice` that are strings ('' too) for conversation `id`; the others stay as they were. */
    set(id, choice) {
      if (!file || !id || !choice) return;
      const all = read();
      const before = all[id] && typeof all[id] === 'object' ? all[id] : {};
      const next = { ...before };
      let changed = false;
      for (const k of FIELDS) {
        if (typeof choice[k] === 'string' && choice[k] !== before[k]) { next[k] = choice[k]; changed = true; }
      }
      if (!changed && before.at) return;
      next.at = now();
      all[id] = next;
      write(all);
    },
    /* Sets the fields of `shown` (model, effort) that are strings other than '' and that `id` has never had, set to ''
       or not. Returns whether it wrote. */
    keepShown(id, shown) {
      if (!file || !id || !shown) return false;
      const all = read();
      const before = all[id] && typeof all[id] === 'object' ? all[id] : {};
      const next = { ...before };
      let changed = false;
      for (const k of ['model', 'effort']) {
        if (typeof shown[k] === 'string' && shown[k] && typeof before[k] !== 'string') { next[k] = shown[k]; changed = true; }
      }
      if (!changed) return false;
      next.at = now();
      all[id] = next;
      write(all);
      return true;
    },
    /* { model, effort, mode, rewindAt, rewindBefore } kept for `id`, each '' when none was. */
    get(id) {
      const e = read()[id];
      const out = { model: '', effort: '', mode: '', rewindAt: '', rewindBefore: '' };
      if (e && typeof e === 'object') for (const k of FIELDS) if (typeof e[k] === 'string') out[k] = e[k];
      return out;
    },
    drop(id) {
      if (!file || !id) return;
      const all = read();
      if (!(id in all)) return;
      delete all[id];
      write(all);
    },
  };
}

/*
 * Sets `key` of Claude Code's user settings in the folder `config` to `value`, or takes it out for undefined, keeping the
 * file's other keys; nothing is written when the file is there and is not a JSON object. Returns whether it wrote.
 */
function userSetting(config, key, value) {
  if (!config || !key) return false;
  const file = path.join(config, 'settings.json');
  let d = {};
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (!e || e.code !== 'ENOENT') return false; d = {}; }
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  if (value === undefined ? !(key in d) : d[key] === value) return false;
  if (value === undefined) delete d[key]; else d[key] = value;
  fs.mkdirSync(config, { recursive: true });
  writeAtomic(file, JSON.stringify(d, null, 2) + '\n');
  return true;
}

module.exports = { createChoices, userSetting, FILE, MAX };
