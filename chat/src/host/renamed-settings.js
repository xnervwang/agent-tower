// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower's own settings that were renamed (RENAMED), each value carried to the new name, as src/host/plus-settings.js
 * carries the settings of the extensions Agent Tower replaces:
 *
 *   agentTower.chat.codex.commentCodeLens   true, false   ->   agentTower.chat.commentCodeLens   'codex', 'off'
 *
 * The user's value is carried once, when the user's settings do not set the new name, and the old name is then recorded
 * in the global state (KEPT), so that a new setting the user later puts back to its default stays there. This
 * workspace's value is carried the same way into the same file, once per workspace (KEPT_HERE in the workspace state),
 * when the workspace does not set the new name: before that write the file is copied into
 * ~/.agent-tower-migration/workspace-settings-<time>/, and `tell` names the file and the copy. A folder's own value in a
 * multi-root workspace is not carried. The old names stay in the files; nothing reads them any more.
 */
const os = require('os');
const { workspaceSettingsFile, backUp } = require('./plus-settings');

const RENAMED = Object.freeze([
  Object.freeze({ from: 'agentTower.chat.codex.commentCodeLens', to: 'agentTower.chat.commentCodeLens',
    value: (v) => (v === true ? 'codex' : v === false ? 'off' : undefined) }),
]);
const KEPT = 'agentTower.chat.renamedSettingsTaken';
const KEPT_HERE = 'agentTower.chat.renamedSettingsTakenHere';

const keptIn = (store, key) => new Set(store && Array.isArray(store.get(key)) ? store.get(key).filter((k) => typeof k === 'string') : []);
const valueOf = (conf, key, level) => { try { const i = conf.inspect(key); return i ? i[level] : undefined; } catch (_) { return undefined; } };

/*
 * The renamed settings that one level holds and the new names it does not, as [{ from, to, was, value }], each old name
 * added to `kept`; one whose value the new setting has no counterpart for is logged and not carried.
 */
function wantedAt({ conf, level, kept, renamed, log, where }) {
  const wanted = [];
  for (const r of renamed) {
    if (kept.has(r.from)) continue;
    const was = valueOf(conf, r.from, level);
    if (was === undefined) continue;
    kept.add(r.from);
    if (valueOf(conf, r.to, level) !== undefined) continue;
    const value = r.value(was);
    if (value === undefined) { log(`not carried over${where}: ${r.from} is ${JSON.stringify(was)}, which ${r.to} has no value for`); continue; }
    wanted.push({ from: r.from, to: r.to, was, value });
  }
  return wanted;
}

/**
 * Carries the renamed settings over. `state` is the extension's global state (get, update) and `workspaceState` the
 * workspace's; without it no workspace value is carried. Resolves to what it set, as [[from, to, value]], an entry set
 * in the workspace's settings with a fourth item, { workspace: true }. Never rejects.
 */
async function takeRenamedSettings({ vscode, state, workspaceState = null, log = () => {}, tell = () => {}, home = os.homedir(), renamed = RENAMED }) {
  const done = [];
  try {
    const conf = vscode.workspace.getConfiguration();
    const kept = keptIn(state, KEPT);
    const before = kept.size;
    for (const w of wantedAt({ conf, level: 'globalValue', kept, renamed, log, where: '' })) {
      try {
        await conf.update(w.to, w.value, vscode.ConfigurationTarget.Global);
        done.push([w.from, w.to, w.value]);
      } catch (e) { kept.delete(w.from); log(`carrying ${w.from} over to ${w.to} failed: ${(e && e.message) || e}`); }
    }
    if (kept.size !== before) await state.update(KEPT, [...kept].sort());
    if (done.length) log(`carried over to the new names of renamed settings: ${done.map(([from, to]) => `${from} -> ${to}`).join(', ')}`);
    if (workspaceState) done.push(...await takeHere({ vscode, conf, workspaceState, renamed, log, tell, home }));
  } catch (e) { log(`carrying renamed settings over failed: ${(e && e.message) || e}`); }
  return done;
}

/* This workspace's values, into its settings file (see the top). */
async function takeHere({ vscode, conf, workspaceState, renamed, log, tell, home }) {
  const done = [];
  const file = workspaceSettingsFile(vscode);
  if (!file || !vscode.ConfigurationTarget || vscode.ConfigurationTarget.Workspace === undefined) return done;
  const kept = keptIn(workspaceState, KEPT_HERE);
  const before = kept.size;
  const wanted = wantedAt({ conf, level: 'workspaceValue', kept, renamed, log, where: ' in this workspace' });
  let copy = '';
  if (wanted.length) {
    try { copy = backUp(file, home); } catch (e) {
      log(`not carrying this workspace's renamed settings over: copying ${file} first failed: ${(e && e.message) || e}`);
      return done;
    }
  }
  for (const w of wanted) {
    try {
      await conf.update(w.to, w.value, vscode.ConfigurationTarget.Workspace);
      done.push([w.from, w.to, w.value, { workspace: true }]);
    } catch (e) { kept.delete(w.from); log(`carrying ${w.from} over to ${w.to} in this workspace failed: ${(e && e.message) || e}`); }
  }
  if (kept.size !== before) await workspaceState.update(KEPT_HERE, [...kept].sort());
  if (done.length) {
    const one = done.length === 1;
    log(`carried over in this workspace's settings (${file}): ${done.map(([from, to]) => `${from} -> ${to}`).join(', ')}`);
    tell(`Agent Tower copied ${one ? 'a renamed setting' : `${done.length} renamed settings`} in this workspace's settings, ${file}, to ${one ? 'its new name' : 'their new names'}: ${done.map(([from, to]) => `${from} to ${to}`).join(', ')}. The old ${one ? 'one stays' : 'ones stay'} there, unused.${copy ? ` The file as it was is in ${copy}.` : ''}`);
  }
  return done;
}

module.exports = { takeRenamedSettings, RENAMED, KEPT, KEPT_HERE };
