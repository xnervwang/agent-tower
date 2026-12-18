// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The two settings that change how Codex lists skills (ctx.codexSettings(): skillsListBudget and disabledSkills,
 * codex-config.js), written into the config.toml of each CODEX_HOME this engine runs Codex with, through that
 * app-server, which writes it under Codex's own lock. Written there, they hold for every Codex session of that
 * CODEX_HOME: the terminal's, Codex's own panel's, and Codex's skills/list, which the skill list for skill search
 * (skill-list.js) is read from.
 *
 *   skillsListBudget  skills.max_context_tokens through config/value/write; back to 0, the value written earlier is
 *                     taken out (a null value with mergeStrategy replace)
 *   disabledSkills    one skills/config/write { name, enabled: false } for each skill named, which Codex keeps as a
 *                     [[skills.config]] entry; a name taken out of the setting gets { name, enabled: true }, which
 *                     takes that entry out again
 *
 * Only what this engine wrote is undone: what it wrote in each CODEX_HOME is kept in STATE_FILE in the engine's own
 * folder (ctx.dataDir, else ctx.storageDir) ({ [CODEX_HOME]: { maxTokens, disabled } }; in memory when there is none),
 * so a value or an entry the user wrote into config.toml by hand is left as it is. A write Codex refuses is left out
 * of that record and tried again next time.
 *
 * The settings are applied on an app-server before it opens a conversation (index.js openConfig waits for apply()), and
 * again on every running app-server when the settings change (ctx.onDidChangeSettings). The part gives
 * skillSettings.apply(server), a Promise of the record for that server's CODEX_HOME after the writes.
 */
const fs = require('fs');
const path = require('path');
const { tidy } = require('./codex-config');

const STATE_FILE = 'codex-skill-settings.json';

const msgOf = (e) => String((e && e.message) || e || '');

function create(api) {
  const { ctx = {}, log = () => {} } = api;
  /* In the engine's own folder for the whole machine (index.js), else its storage folder. */
  const own = ctx.dataDir || ctx.storageDir;
  const file = own ? path.join(own, STATE_FILE) : '';
  let memory = {};
  const load = () => {
    if (!file) return memory;
    try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (_) { return {}; }
  };
  const save = (all) => {
    if (!file) { memory = all; return; }
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(all, null, 1)); } catch (e) { log(`the skill settings written to Codex could not be kept: ${e.message}`); }
  };
  const wanted = () => {
    const s = tidy(typeof ctx.codexSettings === 'function' ? ctx.codexSettings() : {});
    return { maxTokens: s.skillsListBudget, disabled: s.disabledSkills };
  };

  /* One CODEX_HOME at a time, in order, so that two changes of the settings do not write past each other. */
  const queues = new Map();
  /* The settings last applied on each app-server: one asked again with the same settings is not written to again. */
  const applied = new WeakMap();

  async function write(s, home, want) {
    const all = load();
    const last = all[home] && typeof all[home] === 'object' ? all[home] : { maxTokens: 0, disabled: [] };
    const next = { maxTokens: +last.maxTokens || 0, disabled: Array.isArray(last.disabled) ? last.disabled.filter((n) => typeof n === 'string') : [] };
    const ask = async (method, params, doing) => {
      try {
        const r = await s.request(method, params);
        if (r && r.status === 'okOverridden') { log(`could not ${doing} in Codex's config.toml: another layer of Codex's configuration overrides it`); return false; }
        return true;
      } catch (e) { log(`could not ${doing} in Codex's config.toml: ${msgOf(e)}`); return false; }
    };
    if (want.maxTokens !== next.maxTokens) {
      const ok = want.maxTokens > 0
        ? await ask('config/value/write', { keyPath: 'skills.max_context_tokens', value: want.maxTokens, mergeStrategy: 'upsert' }, 'set the skills list budget')
        : await ask('config/value/write', { keyPath: 'skills.max_context_tokens', value: null, mergeStrategy: 'replace' }, 'take out the skills list budget');
      if (ok) next.maxTokens = want.maxTokens;
    }
    for (const name of want.disabled.filter((n) => !next.disabled.includes(n))) {
      if (await ask('skills/config/write', { name, enabled: false }, `turn off ${name}`)) next.disabled.push(name);
    }
    for (const name of next.disabled.filter((n) => !want.disabled.includes(n))) {
      if (await ask('skills/config/write', { name, enabled: true }, `turn ${name} back on`)) next.disabled = next.disabled.filter((n) => n !== name);
    }
    if (JSON.stringify(next) !== JSON.stringify(last)) {
      const now = load();
      if (next.maxTokens || next.disabled.length) now[home] = next; else delete now[home];
      save(now);
      log(`skill settings in ${home}: skills.max_context_tokens ${next.maxTokens || 'not set'}, turned off ${next.disabled.join(', ') || 'none'}`);
    }
    return next;
  }

  function apply(s) {
    const home = s && typeof api.codexHomeOf === 'function' ? api.codexHomeOf(s) : '';
    if (!s || !home) return Promise.resolve(null);
    const want = wanted();
    const sig = JSON.stringify(want);
    const was = applied.get(s);
    if (was && was.sig === sig) return was.done;
    const done = (queues.get(home) || Promise.resolve()).then(() => write(s, home, want)).catch((e) => { log(`skill settings: ${msgOf(e)}`); return null; });
    queues.set(home, done);
    applied.set(s, { sig, done });
    /* A write Codex refused is tried again before the next conversation this app-server opens. */
    done.then((r) => { if (!r || JSON.stringify(r) !== sig) { const now = applied.get(s); if (now && now.done === done) applied.delete(s); } });
    return done;
  }

  let sub = null;
  if (typeof ctx.onDidChangeSettings === 'function') {
    try {
      sub = ctx.onDidChangeSettings(() => {
        for (const o of typeof api.ownServers === 'function' ? api.ownServers() : []) {
          Promise.resolve(api.server(o.name)).then(apply).catch((e) => log(`skill settings on channel ${o.name}: ${msgOf(e)}`));
        }
      });
    } catch (e) { log(`skill settings: ${msgOf(e)}`); }
  }

  return {
    skillSettings: { apply },
    dispose() { if (sub && typeof sub.dispose === 'function') sub.dispose(); sub = null; },
  };
}

module.exports = { create, STATE_FILE };
