// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Lists the models of the providers OpenCode has connected and shows the picker for them. A model is named <provider>/<model> in
 * agentTower.chat.model, the form of OpenCode's ModelInfo.id; the model part alone also matches. The list comes from the backend each time: OpenCode keeps it, and learns a model's context window once the
 * model has been used.
 */
const brand = require('../brand');
const noticeTime = require('../shared/notice-time');
const { engineOfModel } = require('../../../src/engines/index');
const { ORDER } = require('./new-engine');

const SECTION = brand.prefix;
const fullId = (m) => (String(m.id).includes('/') || !m.providerId ? m.id : `${m.providerId}/${m.id}`);
const OPENCODE = 'opencode';
const providerOf = (m) => (m && m.providerId) || (String((m && m.id) || '').split('/')[0]) || '';
const MODES = ['auto', 'show', 'hide'];

/* At auto the free models are listed while OpenCode has connected no other provider. The window's list has Claude
   Code's and Codex's models too (src/engines/index.js listModels), which are not providers of OpenCode's. */
function visibleModels(list, mode, current) {
  const l = Array.isArray(list) ? list : [];
  const m = MODES.includes(mode) ? mode : 'auto';
  if (m === 'show') return l;
  if (m === 'auto' && !l.some((x) => providerOf(x) !== OPENCODE && engineOfModel(x) === 'opencode')) return l;
  return l.filter((x) => providerOf(x) !== OPENCODE || (current && fullId(x) === current));
}

/* The OpenCode model picked last, in the extension's global state (every window has it, and a reload): new OpenCode
   conversations start with it while agentTower.chat.model names none of OpenCode's models. The picker of an OpenCode
   conversation's first message keeps its choice only here unless agentTower.chat.engine is opencode: in the setting, at
   auto, an OpenCode model would make New Conversation start OpenCode (src/host/new-engine.js chosen). OpenCode Agent
   Plus's model is carried over here, not to the setting, for the same reason (src/host/plus-settings.js). */
const KEPT_KEY = 'agentTower.chat.openCodeModel';

const groupOf = (m) => (providerOf(m) === OPENCODE ? "OpenCode's free models (opencode.ai)" : (m && (m.vendor || m.providerId)) || 'Other');
/* `list` with Claude Code's models first, then Codex's, then OpenCode's (new-engine.js ORDER), each agent's as listed. */
const byAgent = (list) => list.map((m, i) => [m, i]).sort((a, b) => ORDER.indexOf(engineOfModel(a[0])) - ORDER.indexOf(engineOfModel(b[0])) || a[1] - b[1]).map(([m]) => m);
const matches = (m, name) => !!name && (fullId(m) === name || m.id === name || m.invokeId === name);

/*
 * deps:
 *   vscode
 *   listModels()      Promise<ModelInfo[]>
 *   defaultModel()    optional: Promise of a ModelInfo or a model name, or null
 *   memo              optional: the extension's global state, where the OpenCode model picked last is kept (KEPT_KEY)
 */
function createModels({ vscode, listModels, defaultModel, memo }) {
  let last = [], listed = false;

  function list() {
    const p = Promise.resolve().then(() => listModels());
    p.then((l) => { if (Array.isArray(l)) { last = l; listed = true; } }, () => {});
    return p;
  }

  const setting = () => String(vscode.workspace.getConfiguration(SECTION).get('model') || '').trim();
  const mode = () => String(vscode.workspace.getConfiguration(SECTION).get('openCodeModels') || 'auto');
  const engine = () => String(vscode.workspace.getConfiguration(SECTION).get('engine') || 'auto');
  const kept = () => { try { const v = memo && memo.get(KEPT_KEY); return typeof v === 'string' ? v.trim() : ''; } catch (_) { return ''; } };
  const openCodeSetting = () => { const s = setting(); return s && engineOfModel(s) === OPENCODE ? s : ''; };

  /* `opts.agent`: the models of that agent alone, as for an OpenCode conversation's first message, which cannot run on
     another agent's model. Without it every agent's are listed (Choose Model for New Conversations). The model picked
     goes in agentTower.chat.model, except with `opts.firstMessage` (the picker of an OpenCode conversation's first
     message) while agentTower.chat.engine is not opencode; an OpenCode model is kept in the global state as well. */
  async function pick(placeHolder, opts) {
    const agent = opts && typeof opts.agent === 'string' ? opts.agent : '';
    const all = await list();
    const l = visibleModels(agent ? (Array.isArray(all) ? all : []).filter((m) => engineOfModel(m) === agent) : all, mode(), setting());
    if (!l.length) {
      noticeTime.warning(vscode, 'OpenCode has not listed any models yet. Open a conversation once, or connect a provider in OpenCode (opencode auth login), then try again.');
      return null;
    }
    const groups = new Map();
    for (const m of byAgent(l)) {
      const g = groupOf(m);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(m);
    }
    /* Claude Code's groups first, then Codex's, then OpenCode's; within each, in the order the models were listed. */
    const rank = (models) => { const i = ['claude', 'codex', 'opencode'].indexOf(engineOfModel(models[0])); return i < 0 ? 3 : i; };
    const items = [];
    for (const [g, models] of [...groups].sort((x, y) => rank(x[1]) - rank(y[1]))) {
      if (vscode.QuickPickItemKind) items.push({ label: g, kind: vscode.QuickPickItemKind.Separator });
      for (const m of models) {
        items.push({ label: m.name || m.id, description: fullId(m),
          detail: m.contextWindow ? `${Math.round(m.contextWindow / 1000)}K context` : undefined, model: m });
      }
    }
    const picked = await vscode.window.showQuickPick(items, { title: 'Choose a model', placeHolder: placeHolder || 'Model for new conversations', matchOnDescription: true, matchOnDetail: true, ignoreFocusOut: true });
    if (!picked) return null;
    const id = fullId(picked.model);
    if (memo && engineOfModel(picked.model) === OPENCODE) await Promise.resolve().then(() => memo.update(KEPT_KEY, id)).catch(() => {});
    if (!(opts && opts.firstMessage === true) || engine() === OPENCODE) {
      await vscode.workspace.getConfiguration(SECTION).update('model', id, vscode.ConfigurationTarget.Global);
    }
    return picked.model;
  }

  async function byName(name) {
    if (!name) return null;
    return (await list()).find((m) => matches(m, name)) || null;
  }

  async function forNew() {
    const named = setting();
    if (named) {
      const m = await byName(named);
      if (m) return m;
      return pick(`${named} is not among the connected models; choose another`);
    }
    if (typeof defaultModel === 'function') {
      let d = null;
      try { d = await defaultModel(); } catch (_) { d = null; }
      if (d && typeof d === 'object') return d;
      if (typeof d === 'string' && d) { const m = await byName(d); if (m) return m; }
    }
    return pick();
  }

  /* The kept OpenCode model as the last list has it, for a new OpenCode conversation; null while agentTower.chat.model
     names one of OpenCode's models (the setting comes first), when none was kept, or when the list no longer has it,
     so that the conversation's first message asks. */
  function keptListed() {
    if (openCodeSetting()) return null;
    const k = kept();
    const m = k ? last.find((x) => matches(x, k)) : null;
    return m && engineOfModel(m) === OPENCODE ? m : null;
  }

  return {
    list,
    pick,
    keptListed,
    byName,
    forNew,
    /* Uses the last list, without asking OpenCode again. */
    cached: (name) => last.find((m) => matches(m, name)) || null,
    /* The last list as the picker shows it, `current` kept in it. */
    shown: (current) => visibleModels(last, mode(), current || setting()),
    state: () => ({ listed, count: last.length }),
    fullId,
  };
}

module.exports = { createModels, fullId, visibleModels, groupOf, KEPT_KEY, byAgent };
