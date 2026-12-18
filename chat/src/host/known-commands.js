// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The slash commands each agent's program listed last, for ChatPanel's commandsStore: the slash menu of a conversation
 * whose program has not listed them yet (Claude Code's lists them only once it runs) offers these, as Claude Code's
 * panel offers the commands it kept. As there, they are kept in the workspace's state, one record for each agent, with
 * the folder its program ran in and, where there is a choice of channels, the channel it ran on (which stands for the
 * account and the configuration folder the panel keeps them under), for sixty days: a conversation in another folder
 * or on another channel, or after that, gets none until its own program lists them.
 */

const KEY = 'chat.knownCommands';
/* How long a record holds, as Claude Code's panel keeps the commands it was given. */
const KEEP_MS = 60 * 24 * 60 * 60 * 1000;
/* The engines whose lists may still stand in the global state, a bare list under KEY.<engine> for every folder. */
const ENGINES = Object.freeze(['claude', 'opencode', 'codex']);

const placeOf = (where) => ({ folder: String((where && where.folder) || ''), channel: String((where && where.channel) || '') });
/* A folder as compared: a Windows path with its drive letter in upper case and back slashes, since VS Code gives a new
   conversation's folder as c:\... and a conversation opened from an agent's history may carry C:\... for the same
   folder; any other path as it is. */
const folderKey = (f) => (/^[a-zA-Z]:[\\/]/.test(f) ? f[0].toUpperCase() + f.slice(1).replace(/\//g, '\\') : f);

/* `state` a vscode.Memento (the extension's workspaceState); `now` the clock. */
function createCommandsStore({ state, now = Date.now }) {
  const keyOf = (engine) => `${KEY}.${engine}`;
  return {
    /* The commands kept for `engine` and the place `where` { folder, channel }; [] for none. */
    get(engine, where) {
      const r = state.get(keyOf(engine));
      if (!r || typeof r !== 'object' || Array.isArray(r) || !Array.isArray(r.commands)) return [];
      const age = now() - Number(r.savedAt);
      const p = placeOf(where);
      return age >= 0 && age <= KEEP_MS && folderKey(String(r.folder || '')) === folderKey(p.folder) && r.channel === p.channel ? r.commands : [];
    },
    /* Keeps `list` as the commands of `engine` at `where`, in place of the record kept before. */
    set(engine, list, where) {
      Promise.resolve(state.update(keyOf(engine), { savedAt: now(), ...placeOf(where), commands: list })).catch(() => {});
    },
  };
}

/* Drops those lists from `globalState`, which nothing reads: the commands are kept for a folder (createCommandsStore). */
function forgetGlobalLists(globalState) {
  for (const e of ENGINES) {
    if (globalState.get(`${KEY}.${e}`) !== undefined) Promise.resolve(globalState.update(`${KEY}.${e}`, undefined)).catch(() => {});
  }
}

module.exports = { createCommandsStore, forgetGlobalLists, KEEP_MS, KEY };
