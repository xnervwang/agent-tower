// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The settings of each agent's new conversations in a window: agentTower.chat.<agent>NewConversationModel and
 * ...NewConversationEffort (src/engines/start-choice.js SETTINGS), '' for the last one used.
 *
 *   newSettings(vscode, engine)       { newModel, newEffort }, as the engine's own settings object gives them to the router
 *   affects(e, engine)                whether configuration change `e` changes them ('' for any agent)
 *   fixedOf(vscode, engine)          what the two fix: { model, modelId, effort, keys }, the model as the setting holds it
 *                                    and as the router names it (start-choice.js modelIdOf), `keys` the full names of
 *                                    those set; null while neither is set. The model menu says so in a row of its own
 *                                    (media/chat.js renderNewDefault)
 *   openFixed(vscode, engine)        opens the Settings editor at the one set, or at both of the agent's; Promise
 *   setNew(vscode, engine, { model, effort })
 *                                    writes the two (Set as default for new conversations, Choose Model for New
 *                                    Conversations), each where it has a value: the workspace's settings when the
 *                                    workspace sets it, else the user's. '' takes a value out. Promise
 *   takeOldModel({ vscode, log })     carries agentTower.chat.model, which named one model for every agent, to the model
 *                                    setting of the agent it names, at each level that sets it (the user's, the
 *                                    workspace's and each folder's), and takes it out there; Promise of what it carried,
 *                                    [[level, to, value]]
 *   takeGone({ vscode, log })        takes agentTower.chat.rememberModelPerConversation and ...EffortPerConversation
 *                                    (GONE) out of each level that sets them, as takeOldModel takes out a value that
 *                                    names no agent's model: every existing conversation keeps its own model and effort
 *                                    now, so neither has anything to carry; Promise of [[level, setting, value]]
 */
const brand = require('../brand');
const startChoice = require('../../../src/engines/start-choice');
const { engineOfModel } = require('../../../src/engines/index');

const OLD = 'model';
/* Settings that are gone with nothing to carry them to: whether a model and an effort picked for a Claude Code
   conversation stayed with it, which every conversation of each agent now does. */
const GONE = Object.freeze(['rememberModelPerConversation', 'rememberEffortPerConversation']);
const keyOf = (engine, part) => (startChoice.SETTINGS[engine] ? startChoice.SETTINGS[engine][part] : '');
const full = (engine, part) => `${brand.prefix}.${keyOf(engine, part)}`;

function newSettings(vscode, engine) {
  const c = vscode.workspace.getConfiguration(brand.prefix);
  const v = (part) => { const k = keyOf(engine, part); const s = k ? c.get(k, '') : ''; return typeof s === 'string' ? s.trim() : ''; };
  return { newModel: startChoice.valueOf(engine, v('model')), newEffort: v('effort') };
}

function fixedOf(vscode, engine) {
  if (!startChoice.SETTINGS[engine]) return null;
  const { newModel, newEffort } = newSettings(vscode, engine);
  if (!newModel && !newEffort) return null;
  const keys = [...(newModel ? [full(engine, 'model')] : []), ...(newEffort ? [full(engine, 'effort')] : [])];
  return { model: newModel, modelId: newModel ? startChoice.modelIdOf(engine, newModel) : '', effort: newEffort, keys };
}

/* The Settings editor searched for the one setting of `engine`'s new conversations set, or for the name both share. */
function openFixed(vscode, engine) {
  const f = fixedOf(vscode, engine);
  const query = f && f.keys.length === 1 ? f.keys[0] : `${brand.prefix}.${keyOf(engine, 'model').replace(/Model$/, '')}`;
  return Promise.resolve(vscode.commands.executeCommand('workbench.action.openSettings', query));
}

function affects(e, engine = '') {
  if (!e || typeof e.affectsConfiguration !== 'function') return false;
  const engines = engine ? [engine] : Object.keys(startChoice.SETTINGS);
  return engines.some((id) => e.affectsConfiguration(full(id, 'model')) || e.affectsConfiguration(full(id, 'effort')));
}

/* Where a write of setting `key` goes: the workspace's settings when they set it, else the user's. */
function targetOf(vscode, conf, key) {
  const T = vscode.ConfigurationTarget;
  let i = null;
  try { i = typeof conf.inspect === 'function' ? conf.inspect(key) : null; } catch (_) { i = null; }
  return i && i.workspaceValue !== undefined && T.Workspace !== undefined ? T.Workspace : T.Global;
}

async function setNew(vscode, engine, { model, effort } = {}) {
  const conf = vscode.workspace.getConfiguration(brand.prefix);
  for (const [part, value] of [['model', model], ['effort', effort]]) {
    if (typeof value !== 'string') continue;
    const key = keyOf(engine, part);
    if (!key) continue;
    const v = part === 'model' ? startChoice.valueOf(engine, value) : value.trim();
    await conf.update(key, v, targetOf(vscode, conf, key));
  }
}

/* The agent setting `value` of agentTower.chat.model was for, and the value it takes there; null for none. */
function carriedOf(value) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (!v) return null;
  const engine = engineOfModel(v);
  /* OpenCode's are provider/model: a word alone names no agent's model. */
  if (!startChoice.SETTINGS[engine] || (engine === 'opencode' && !/^[^/\s]+\/\S+$/.test(v))) return null;
  const model = startChoice.valueOf(engine, v);
  return model ? { engine, model } : null;
}

/* The levels of settings a setting may be set at: the user's, the workspace's and, in a multi-root workspace, each
   folder's, each { name, conf, value, target } for inspect() and update(). */
function levelsOf(vscode) {
  const T = vscode.ConfigurationTarget;
  const levels = [{ name: 'user', conf: vscode.workspace.getConfiguration(brand.prefix), value: 'globalValue', target: T.Global }];
  if (T.Workspace !== undefined && vscode.workspace.workspaceFolders) levels.push({ name: 'workspace', conf: vscode.workspace.getConfiguration(brand.prefix), value: 'workspaceValue', target: T.Workspace });
  if (T.WorkspaceFolder !== undefined && vscode.workspace.workspaceFile) {
    for (const f of vscode.workspace.workspaceFolders || []) {
      levels.push({ name: `folder ${f.name || f.uri.fsPath}`, conf: vscode.workspace.getConfiguration(brand.prefix, f.uri), value: 'workspaceFolderValue', target: T.WorkspaceFolder });
    }
  }
  return levels;
}

async function takeOldModel({ vscode, log = () => {} } = {}) {
  const done = [];
  const T = vscode.ConfigurationTarget;
  if (!T) return done;
  const levels = levelsOf(vscode);
  for (const level of levels) {
    let was;
    try { const i = level.conf.inspect(OLD); was = i ? i[level.value] : undefined; } catch (_) { was = undefined; }
    if (was === undefined) continue;
    const to = carriedOf(was);
    let carried = !to;
    if (to) {
      const key = keyOf(to.engine, 'model');
      let there;
      try { const i = level.conf.inspect(key); there = i ? i[level.value] : undefined; } catch (_) { there = undefined; }
      if (there !== undefined) carried = true;
      else {
        try {
          await level.conf.update(key, to.model, level.target);
          done.push([level.name, `${brand.prefix}.${key}`, to.model]);
          carried = true;
        } catch (e) { log(`${brand.prefix}.${OLD} in the ${level.name} settings was not carried to ${brand.prefix}.${key}: ${(e && e.message) || e}`); }
      }
    } else log(`${brand.prefix}.${OLD} in the ${level.name} settings is ${JSON.stringify(was)}, which names no agent's model: taken out`);
    if (!carried) continue;
    try { await level.conf.update(OLD, undefined, level.target); } catch (e) { log(`${brand.prefix}.${OLD} could not be taken out of the ${level.name} settings: ${(e && e.message) || e}`); }
  }
  if (done.length) log(`carried ${brand.prefix}.${OLD} over: ${done.map(([l, k, v]) => `${k} = ${v} (${l})`).join(', ')}`);
  return done;
}

/* Takes the settings of GONE out of each level that sets them, logging the value each had; Promise of what it took
   out, [[level, setting, value]]. */
async function takeGone({ vscode, log = () => {} } = {}) {
  const done = [];
  if (!vscode.ConfigurationTarget) return done;
  for (const level of levelsOf(vscode)) {
    for (const key of GONE) {
      let was;
      try { const i = level.conf.inspect(key); was = i ? i[level.value] : undefined; } catch (_) { was = undefined; }
      if (was === undefined) continue;
      try {
        await level.conf.update(key, undefined, level.target);
        done.push([level.name, `${brand.prefix}.${key}`, was]);
      } catch (e) { log(`${brand.prefix}.${key} could not be taken out of the ${level.name} settings: ${(e && e.message) || e}`); }
    }
  }
  if (done.length) {
    log(`took out ${done.map(([l, k, v]) => `${k} = ${JSON.stringify(v)} (${l})`).join(', ')}: every existing Claude Code conversation opens with its own model and effort now`);
  }
  return done;
}

module.exports = { newSettings, fixedOf, openFixed, affects, setNew, takeOldModel, takeGone, carriedOf, keyOf, full, GONE };
