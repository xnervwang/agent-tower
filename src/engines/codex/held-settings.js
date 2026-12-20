// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Settings picked for a Codex conversation that Codex has not applied yet, kept in a file in the engine's own folder
 * so that they outlive the conversation's object. The conversation host closes a conversation no window has shown for
 * a while (src/agent-host/host.js), and on an app-server without thread/settings/update a model, effort, speed, plan
 * mode or approval mode picked after the last turn exists only in the conversation's object until its next turn/start
 * sends it (conversation.js updateSettings). A conversation opened again starts from what is kept here: its page
 * shows these settings, and its next turn/start sends them.
 *
 * The file holds { <thread id>: { at, settings } }, `settings` as the conversation holds them (conversation.js
 * heldNow). An entry older than MAX_AGE_MS, or past the newest MAX, is left out. The windows of one machine share the
 * folder, so every change reads the file again and replaces it whole. Without a folder they are kept while the engine
 * runs.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');

const FILE = 'held-settings.json';
const MAX = 200;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const isSettings = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/* dir: the engine's own folder. */
function createHeldSettings({ dir = '', now = Date.now, log = () => {} } = {}) {
  const file = dir ? path.join(dir, FILE) : '';
  const own = new Map();
  const read = () => {
    if (!file) return Object.fromEntries(own);
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      return isSettings(d) ? d : {};
    } catch (_) { return {}; }
  };
  const kept = (all) => {
    const t = now();
    return Object.entries(all).filter(([k, v]) => k && isSettings(v) && isSettings(v.settings) && Number.isFinite(Number(v.at)) && t - Number(v.at) <= MAX_AGE_MS)
      .sort((a, b) => Number(b[1].at) - Number(a[1].at)).slice(0, MAX);
  };
  const write = (entries) => {
    if (!file) { own.clear(); for (const [k, v] of entries) own.set(k, v); return; }
    try {
      fs.mkdirSync(dir, { recursive: true });
      writeAtomic(file, JSON.stringify(Object.fromEntries(entries)));
    } catch (e) { log(`the settings Codex has not taken could not be kept: ${e.message}`); }
  };
  return {
    /* The settings held for `id`, or null. */
    get(id) {
      if (!id) return null;
      const e = kept(read()).find(([k]) => k === String(id));
      return e ? { ...e[1].settings } : null;
    },
    /* Stores `settings` for `id`, replacing any earlier entry; an empty object removes the entry. */
    set(id, settings) {
      if (!id) return;
      const k = String(id);
      const all = read();
      const some = isSettings(settings) && Object.keys(settings).length > 0;
      if (!some && !Object.prototype.hasOwnProperty.call(all, k)) return;
      if (some) all[k] = { at: now(), settings: { ...settings } };
      else delete all[k];
      write(kept(all));
    },
  };
}

module.exports = { createHeldSettings, FILE, MAX, MAX_AGE_MS };
