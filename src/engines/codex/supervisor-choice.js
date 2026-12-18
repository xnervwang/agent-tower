// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A supervisor's choice of model and effort for a Codex conversation no window shows (keepSupervisorChoice,
 * src/engines/contract.js). Codex changes a conversation's settings only while an app-server has it loaded, so the
 * choice is kept in a file of the engine's own folder, which every window on the machine shares, and set on the
 * conversation when a window opens it: the conversation then sends it to Codex's own settings for it
 * (src/engines/codex/conversation.js), and the entry goes. A conversation open in this window takes it at once.
 *
 * An entry is { model, effort, at }; one older than MAX_AGE_MS, or past the newest MAX, is left out.
 */
const fs = require('fs');
const path = require('path');
const replaceFile = require('./replace-file');

const FILE = 'supervisor-choices.json';
const MAX = 200;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function create(api) {
  const { ctx, log } = api;
  /* In the engine's own folder for the whole machine (index.js), else its storage folder. */
  const own = ctx.dataDir || ctx.storageDir;
  const file = own ? path.join(own, FILE) : '';
  const now = () => (typeof ctx.now === 'function' ? ctx.now() : Date.now());
  const read = () => {
    if (!file) return {};
    try {
      const d = JSON.parse(fs.readFileSync(file, 'utf8'));
      return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
    } catch (_) { return {}; }
  };
  const write = (all) => {
    if (!file) return;
    const t = now();
    const kept = Object.entries(all).filter(([, v]) => v && typeof v === 'object' && t - Number(v.at || 0) <= MAX_AGE_MS)
      .sort((a, b) => Number(b[1].at) - Number(a[1].at)).slice(0, MAX);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(kept)));
      replaceFile.renameSync(tmp, file);
    } catch (e) { log(`supervisor choices: ${e.message}`); }
  };

  /* Sets the kept choice of `conv`, if there is one, and forgets it. */
  async function apply(conv) {
    const all = read();
    const k = all[conv.id];
    if (!k) return;
    delete all[conv.id];
    write(all);
    try {
      /* A supervisor's choice is this conversation's alone: the conversations started after it do not take it. */
      if (k.model) await conv.setModel(`codex/${String(k.model).replace(/^codex\//, '')}`, { forNew: false });
      if (k.effort) await conv.setOption('effort', String(k.effort));
      log(`conversation ${conv.id} now uses ${k.model || 'its model'}${k.effort ? ` ${k.effort}` : ''}, as a supervisor chose while no window showed it`);
    } catch (e) { log(`the supervisor's choice for ${conv.id}: ${e.message}`); }
  }

  return {
    engine: {
      /* Keeps the model and effort a supervisor chose for a conversation; false for an id that is not a thread's, or
         when the engine has no folder to keep it in. */
      async keepSupervisorChoice(id, { model = '', effort = '' } = {}) {
        const key = String(id || '');
        if (!THREAD_ID.test(key) || !file || (!model && !effort)) return false;
        const choice = { ...(model ? { model: String(model).replace(/^codex\//, '') } : {}), ...(effort ? { effort: String(effort) } : {}), at: now() };
        const all = read();
        all[key] = choice;
        write(all);
        const conv = api.open.get(key);
        if (conv) await apply(conv);
        return true;
      },
    },
    conversation(conv) {
      Promise.resolve().then(() => apply(conv)).catch(() => {});
      return {};
    },
  };
}

module.exports = { create, FILE };
