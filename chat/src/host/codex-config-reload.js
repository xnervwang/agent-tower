// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the window does once the work plan hooks are trusted in Codex (codex-work-plan.js onTrusted): the trust was
 * written by an app-server of its own, and an app-server that already holds a conversation runs it with the hooks it
 * trusted when it last read config.toml. The Codex engine's reloadUserConfig() (src/engines/codex/config-reload.js) has
 * each of its app-servers read the file again, so the conversations open now run the hooks from their next turn, as
 * those of Codex's own panel do once its Settings > Hooks has trusted them.
 *
 *   engine()   the Codex engine this window has loaded, or the conversation host's view of its own; null when neither
 *              is there, and then no app-server of the engine holds a conversation of this window
 *   log(line)  the log
 *
 * Returns reload(): a Promise of the engine's answer, or null when there was none to ask or it failed (said in the
 * log).
 */
function createConfigReload({ engine, log = () => {} }) {
  const say = (line) => log(`Codex work plan: ${line}`);
  return async function reload() {
    let e = null;
    try { e = engine(); } catch (_) { e = null; }
    if (!e || typeof e.reloadUserConfig !== 'function') {
      say('the hooks are trusted; no Codex app-server holds a conversation here, so none is asked to read config.toml again');
      return null;
    }
    try {
      const r = await e.reloadUserConfig();
      const ok = r && Array.isArray(r.reloaded) ? r.reloaded : [];
      const failed = r && Array.isArray(r.failed) ? r.failed : [];
      say(`the hooks are trusted; config.toml read again by ${ok.length} app-server(s)${failed.length
        ? `, not by ${failed.map((f) => `${f.channel} (${f.error})`).join(', ')}, whose open conversations run the hooks once opened again` : ''}`);
      return r;
    } catch (err) {
      say(`the hooks are trusted, but the app-servers were not asked to read config.toml again: ${(err && err.message) || err}; `
        + 'the conversations open now run the hooks once opened again');
      return null;
    }
  };
}

module.exports = { createConfigReload };
