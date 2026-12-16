// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's config.toml read again by this engine's app-servers, after it was written by another one.
 *
 * An app-server reads config.toml as it starts, and again when a write asks it to (config/batchWrite with
 * reloadUserConfig). A conversation it has loaded runs the hooks, and the trust in them, of what it read last: a
 * thread/resume of it while it is loaded, or a thread/settings/update, changes nothing, and nothing makes the
 * app-server look at the file again on its own (Codex 0.177 measured). A conversation started after the write reads the
 * file anew. So a trust written by another app-server, as the work plan's trust dialog writes it
 * (chat/src/host/codex-work-plan.js), reaches only the conversations started after it, until the app-server of the
 * others reads the file again. Codex's own panel writes the trust on the app-server its conversations run in, with
 * reloadUserConfig, and they run the hooks from their next turn.
 *
 * The engine method reloadUserConfig() has each app-server of this engine that has started read config.toml again,
 * with a config/batchWrite of no edits, which leaves the file as it is: the conversations it has loaded run the hooks it
 * now trusts from their next turn, and a turn under way ends as it began. What a conversation was opened or set with
 * (its model, effort, approval mode and sandbox, its goal, its queued messages) is its own and stays. No app-server is
 * started for it. Resolves to { reloaded: [channel], failed: [{ channel, error }] }.
 *
 * A page counts the hooks waiting for trust when it loads and when the engine says the hooks changed, and a trust
 * written by another app-server says nothing to this engine. So once a channel's app-server has read the file again,
 * the settings part says the hooks changed (settings.js configReloaded, onDidChangeCodexSettings with what 'hooks'),
 * and each open page reads its hooks again: the Review hooks button goes as soon as none waits, as it does in Codex's
 * own panel once they are trusted.
 */

function create(api) {
  /* The settings part, which tells the pages the hooks changed. */
  const settingsPart = () => (api.features || []).find((f) => f && typeof f.configReloaded === 'function') || null;
  return {
    engine: {
      async reloadUserConfig() {
        const reloaded = [];
        const failed = [];
        await Promise.all(api.ownServers().map(async ({ name }) => {
          try {
            const s = await api.server(name);
            await s.request('config/batchWrite', { edits: [], filePath: null, expectedVersion: null, reloadUserConfig: true });
            reloaded.push(name);
            const part = settingsPart();
            if (part) { try { part.configReloaded(name); } catch (e) { api.log(`after config.toml was read again by ${name}: ${(e && e.message) || e}`); } }
          } catch (e) {
            failed.push({ channel: name, error: String((e && e.message) || e) });
          }
        }));
        api.log(`config.toml read again by the app-server of ${reloaded.length ? reloaded.join(', ') : 'no channel'}`
          + `${failed.length ? `; not by ${failed.map((f) => `${f.channel} (${f.error})`).join(', ')}` : ''}`);
        return { reloaded: reloaded.sort(), failed };
      },
    },
  };
}

module.exports = { create };
