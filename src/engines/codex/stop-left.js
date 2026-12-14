// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Everything a Codex conversation left running, stopped at once: what the conversation host does for each of its
 * conversations when the user stops its background conversations (stopLeftOf in src/agent-host/host.js), so that what
 * they were doing stops, as it does for the other engines' conversations.
 *
 * Codex stops the commands it still runs after their turn with thread/backgroundTerminals/clean (the conversation's
 * stopAllBackground()), each with the process group it started it in. A command that left that group (`nohup … &`,
 * `setsid …`) is not among them, and goes on after the app-server too; the engine finds those in /proc
 * (background.js, detached()) and stops each with stopDetached(), /proc being read again first, so that one started
 * since the last reading is among them. A `codex exec` the conversation started is a conversation of its own, and goes
 * on, as a `claude -p` worker does.
 *
 * stopAllBackground() itself stays what Codex's panel's "Stop all background terminals" does.
 */

function create(api) {
  /* The engine's reading of /proc as it is now (background.js), or null where the engine has none. */
  const rescan = () => {
    const f = (api.features || []).find((x) => x && x.engine && typeof x.engine.scanLeftRunning === 'function');
    return f ? f.engine.scanLeftRunning() : null;
  };
  return {
    conversation(conv) {
      return {
        /* Promise of { ok, said }, as stopAllBackground()'s: `said` the sentences of the stops that did not go
           through, joined. */
        async stopAllLeftRunning() {
          const said = [];
          const note = (r) => { if (r && r.ok === false && r.said) said.push(String(r.said)); };
          const fail = (e) => ({ ok: false, said: String((e && e.message) || e) });
          if (typeof conv.stopAllBackground === 'function') note(await Promise.resolve().then(() => conv.stopAllBackground()).catch(fail));
          if (typeof conv.detached === 'function' && typeof conv.stopDetached === 'function') {
            let found = null;
            try {
              await rescan();
              found = await conv.detached();
            } catch (e) { note(fail(e)); }
            const list = found && Array.isArray(found.detached) ? found.detached : [];
            for (const r of await Promise.all(list.map((e) => Promise.resolve().then(() => conv.stopDetached({ pid: e.pid, startedAt: e.startedAt })).catch(fail)))) note(r);
          }
          return { ok: !said.length, said: said.join(' ') };
        },
      };
    },
  };
}

module.exports = { create };
