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
 * of that record and tried again next time. More than one engine can write the record at once (the host and a window
 * that runs Codex itself, two hosts during a handover, machines sharing the folder): each write Codex takes is put into
 * the record as it is now, under the record's lock (src/supervisors/lock.js), changing only that skill or the budget,
 * rather than the whole record being written back from what was read before the requests. A skill one engine turned
 * off that dropped out of the record would never be turned on again.
 *
 * The settings are applied on an app-server before it opens a conversation (index.js openConfig waits for apply()), and
 * again on every running app-server when the settings change (ctx.onDidChangeSettings). The part gives
 * skillSettings.apply(server), a Promise of the record for that server's CODEX_HOME after the writes.
 *
 * The work plan plugin's resources skill (RESOURCES_SKILL) is turned off the same way while resource registration does
 * not run (ctx.codexSettings().resources false, from the token mode): the plugin's copy stays whole, since Codex keeps
 * each hook's trust by a hash that covers every file of the plugin, and a copy without the skill would have the user
 * trust every hook again. Its entry is kept to what config.toml says rather than to the record: while registration runs
 * and agentTower.chat.codex.disabledSkills does not name the skill, an entry that turns it off by name is taken out,
 * whoever wrote it, so that one left by an uninstall or by another editor's choice does not keep it off.
 */
const fs = require('fs');
const path = require('path');
const { tidy, skillsConfigOf } = require('./codex-config');
const { withLock, writeLocked, readWhole } = require('../../supervisors/lock');
const { RESOURCES_SKILL } = require('./plugin-names');

const STATE_FILE = 'codex-skill-settings.json';

const msgOf = (e) => String((e && e.message) || e || '');

function create(api) {
  const { ctx = {}, log = () => {} } = api;
  /* In the engine's own folder for the whole machine (index.js), else its storage folder. */
  const own = ctx.dataDir || ctx.storageDir;
  const file = own ? path.join(own, STATE_FILE) : '';
  let memory = {};
  const recordOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const load = () => (file ? recordOf(readWhole(file)) : memory);
  const entryOf = (all, home) => {
    const e = all[home] && typeof all[home] === 'object' ? all[home] : {};
    return { maxTokens: +e.maxTokens || 0, disabled: Array.isArray(e.disabled) ? e.disabled.filter((n) => typeof n === 'string') : [] };
  };
  /* Changes the record of `home` as it is now with `change(entry)`, and returns the record of `home` after it. */
  const keep = (home, change) => {
    const put = (all) => {
      const e = entryOf(all, home);
      change(e);
      if (e.maxTokens || e.disabled.length) all[home] = e; else delete all[home];
      return e;
    };
    if (!file) return put(memory);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      return withLock(file, () => {
        const all = recordOf(readWhole(file));
        const e = put(all);
        writeLocked(file, JSON.stringify(all, null, 1));
        return e;
      });
    } catch (e) { log(`the skill settings written to Codex could not be kept: ${msgOf(e)}`); return null; }
  };
  const wanted = () => {
    const raw = typeof ctx.codexSettings === 'function' ? ctx.codexSettings() : {};
    const s = tidy(raw);
    return { maxTokens: s.skillsListBudget, disabled: s.disabledSkills, resources: !(raw && raw.resources === false) };
  };

  /* One CODEX_HOME at a time, in order, so that two changes of the settings do not write past each other. */
  const queues = new Map();
  /* The settings last applied on each app-server: one asked again with the same settings is not written to again. */
  const applied = new WeakMap();

  async function write(s, home, want) {
    const last = entryOf(load(), home);
    const next = { maxTokens: last.maxTokens, disabled: last.disabled.slice() };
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
      if (ok) { next.maxTokens = want.maxTokens; keep(home, (e) => { e.maxTokens = want.maxTokens; }); }
    }
    for (const name of want.disabled.filter((n) => !next.disabled.includes(n))) {
      if (await ask('skills/config/write', { name, enabled: false }, `turn off ${name}`)) {
        next.disabled.push(name);
        keep(home, (e) => { if (!e.disabled.includes(name)) e.disabled.push(name); });
      }
    }
    for (const name of next.disabled.filter((n) => !want.disabled.includes(n))) {
      if (await ask('skills/config/write', { name, enabled: true }, `turn ${name} back on`)) {
        next.disabled = next.disabled.filter((n) => n !== name);
        keep(home, (e) => { e.disabled = e.disabled.filter((n) => n !== name); });
      }
    }
    if (JSON.stringify(next) !== JSON.stringify(last)) {
      log(`skill settings in ${home}: skills.max_context_tokens ${next.maxTokens || 'not set'}, turned off ${next.disabled.join(', ') || 'none'}`);
    }
    const kept = await resourcesSkill(s, home, !want.resources || want.disabled.includes(RESOURCES_SKILL), ask);
    return { next, kept };
  }

  /* The resources skill's entry in config.toml as `off` has it: written when it is not there, taken out when it is.
     Resolves to false when Codex refused the write. */
  async function resourcesSkill(s, home, off, ask) {
    let entries;
    try { entries = skillsConfigOf(await s.request('config/read', { includeLayers: false })); } catch (e) { log(`could not read Codex's config.toml: ${msgOf(e)}`); return true; }
    const has = entries.some((e) => e.name === RESOURCES_SKILL && e.enabled === false);
    if (has === off) return true;
    if (!await ask('skills/config/write', { name: RESOURCES_SKILL, enabled: !off }, off ? `turn off ${RESOURCES_SKILL}` : `turn ${RESOURCES_SKILL} back on`)) return false;
    log(`skill settings in ${home}: ${RESOURCES_SKILL} turned ${off ? 'off, as resource registration does not run' : 'on again'}`);
    return true;
  }

  function apply(s) {
    const home = s && typeof api.codexHomeOf === 'function' ? api.codexHomeOf(s) : '';
    if (!s || !home) return Promise.resolve(null);
    const want = wanted();
    const sig = JSON.stringify(want);
    const asked = JSON.stringify({ maxTokens: want.maxTokens, disabled: want.disabled });
    const was = applied.get(s);
    if (was && was.sig === sig) return was.done;
    const ran = (queues.get(home) || Promise.resolve()).then(() => write(s, home, want)).catch((e) => { log(`skill settings: ${msgOf(e)}`); return null; });
    const done = ran.then((w) => (w ? w.next : null));
    queues.set(home, done);
    applied.set(s, { sig, done });
    /* A write Codex refused is tried again before the next conversation this app-server opens. */
    ran.then((w) => { if (!w || !w.kept || JSON.stringify(w.next) !== asked) { const now = applied.get(s); if (now && now.done === done) applied.delete(s); } });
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

module.exports = { create, STATE_FILE, RESOURCES_SKILL };
