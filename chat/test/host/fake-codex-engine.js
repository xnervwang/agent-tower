// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stand-ins for the Codex engine's work plan methods (src/engines/codex/plugin.js create), for the checks of
 * src/host/codex-work-plan.js: `st` is what Codex holds, `others` the copies of the plugin from other marketplaces it
 * loads beside Agent Tower's copy (none of them keeps Agent Tower's copy from being installed or loaded), `stagedBy` the
 * build the last install was given (plugin.js STAGED_BY), and every call is recorded with its argument. `open` counts its calls in `opens`, as each would start an app-server.
 * Nothing is written to disk.
 */
const PY = { launcher: ['python3'], executable: '/usr/bin/python3', version: '3.7' };
const OTHER_ID = 'agent-work-plan@elsewhere';
const HOOK = (n, trustStatus = 'untrusted') => ({ key: `agent-work-plan@agent-tower:hooks/hooks.json:stop:0:${n}`, eventName: 'stop',
  command: `python3 "/x/hooks/run-event.py" "/x/data"`, trustStatus, currentHash: `sha256:${n}` });
/* The methods that change something: Codex's config.toml, its cache, the plans or a file for the hooks. */
const WRITES = new Set(['installPlugin', 'trustPluginHooks', 'setPluginLoaded', 'pluginTokenMode', 'writePluginSettings', 'writePluginTimeZone',
  'uninstallPlugin']);

function fakeEngine(codexHome) {
  const calls = [];
  /* `home` in place of codexHome once set; `installFails` a reason or an Error to throw, `statusFails` an Error. */
  const st = { others: [], current: false, loaded: false, review: [], installFails: '', statusFails: null, changeOnTrust: null, python: undefined, home: '' };
  const rec = (name, o) => calls.push([name, o === undefined ? {} : o]);
  const e = {
    pluginStatus: async (o) => {
      rec('pluginStatus', o);
      if (st.statusFails) throw st.statusFails;
      return { home: st.home || codexHome, installed: { current: st.current && (o.python === undefined || o.python === st.python), why: st.current ? 'python differs' : 'not installed',
        versions: st.current ? ['1.0.0'] : [] },
        load: st.current ? (st.loaded ? 'loaded' : 'not loaded') : 'no entry', unloadedByTokenMode: false, others: st.others.slice(), stagedBy: st.stagedBy || null };
    },
    installPlugin: async (o) => {
      rec('installPlugin', o);
      if (st.installFails) throw (st.installFails instanceof Error ? st.installFails : new Error(st.installFails));
      st.current = true; st.python = o.python; st.loaded = o.load !== false; st.stagedBy = o.build || null;
      return { version: '1.0.0', stage: '/stage', python: o.python ? 'python3' : 'no python', loaded: st.loaded, home: codexHome };
    },
    pluginHooks: async (o) => { rec('pluginHooks', o); return { total: 3, review: st.loaded ? st.review.slice() : [] }; },
    trustPluginHooks: async (o) => {
      rec('trustPluginHooks', o);
      if (st.changeOnTrust) { st.review = st.changeOnTrust; st.changeOnTrust = null; return { trusted: 0, changed: true, review: st.review.slice() }; }
      const n = st.review.length;
      st.review = [];
      return { trusted: n, changed: false, review: [] };
    },
    setPluginLoaded: async (o) => {
      rec('setPluginLoaded', o);
      st.loaded = !!o.enabled;
      return { enabled: !!o.enabled };
    },
    /* As plugin.js followTokenMode: a plugin the mode unloaded is loaded again by the next mode. */
    pluginTokenMode: async (o) => {
      rec('pluginTokenMode', o);
      if (o.unload && st.loaded) { st.loaded = false; st.byMode = true; return 'unloaded'; }
      if (!o.unload && st.byMode) { st.byMode = false; st.loaded = true; return 'loaded'; }
      return 'left';
    },
    writePluginSettings: async (o) => { rec('writePluginSettings', o); return true; },
    writePluginTimeZone: (o) => { rec('writePluginTimeZone', o); return true; },
    uninstallPlugin: async (o) => { rec('uninstallPlugin', o); return { kept: '' }; },
    findPluginPython: async () => { rec('findPluginPython'); return null; },
    /* st.strays: the other copies no installed extension keeps, which it takes out. */
    dropStrayPlugins: async (o) => {
      rec('dropStrayPlugins', o);
      const dropped = st.others.filter((id) => (st.strays || []).includes(id));
      st.others = st.others.filter((id) => !dropped.includes(id));
      return { dropped, left: [] };
    },
  };
  const f = { e, calls, st, opens: 0 };
  f.open = async (fn) => { f.opens++; return fn(e); };
  f.names = () => calls.map((c) => c[0]);
  f.writes = () => calls.filter((c) => WRITES.has(c[0])).map((c) => c[0]);
  return f;
}

module.exports = { fakeEngine, PY, OTHER_ID, HOOK, WRITES };
