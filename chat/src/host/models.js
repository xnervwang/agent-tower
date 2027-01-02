// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Lists the models of the providers OpenCode has connected and shows the picker for them. A model is named <provider>/<model> in
 * agentTower.chat.openCodeNewConversationModel, the form of OpenCode's ModelInfo.id; the model part alone also matches. The list comes from the backend each time: OpenCode keeps it, and learns a model's context window once the
 * model has been used.
 */
const brand = require('../brand');
const noticeTime = require('../../../src/notice-time');
const { engineOfModel } = require('../../../src/engines/index');
const { ORDER } = require('./new-engine');
const engineRegistry = require('../../../src/engines/registry');
const { lastOpenCodeModel, keepOpenCodePick, OPENCODE_RECENT_KEY: KEPT_KEY } = require('./recent-models');
const newSettings = require('./new-settings');
const startChoice = require('../../../src/engines/start-choice');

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

/* The OpenCode model picked last is the first of the OpenCode pages' Recent models, in the extension's global state
   (shared by every window and kept across a reload, src/host/recent-models.js): a model picked in an OpenCode page's
   model menu or Recent models goes there, and so does one picked at a conversation's first message; the window keeps it
   as the last one used, where new conversations read it (src/engines/start-choice.js). New OpenCode conversations start
   with it unless agentTower.chat.openCodeNewConversationModel names a model. The model carried over from OpenCode Agent
   Plus also goes there rather than to the setting (src/host/plus-settings.js). That list's key is KEPT_KEY. */
/* The key of the global state the extension once kept that model under alone: a model found there is put first in
   Recent models, unless that list already names a model, and the key is taken out. */
const OLD_KEPT_KEY = 'agentTower.chat.openCodeModel';
function moveOldKept(memo) {
  if (!memo || typeof memo.get !== 'function' || typeof memo.update !== 'function') return;
  let old;
  try { old = memo.get(OLD_KEPT_KEY); } catch (_) { return; }
  if (old === undefined) return;
  const name = typeof old === 'string' ? old.trim() : '';
  const moved = name && !lastOpenCodeModel(memo) ? keepOpenCodePick(memo, { model: name }) : Promise.resolve();
  Promise.resolve(moved).then(() => memo.update(OLD_KEPT_KEY, undefined)).catch(() => {});
}

const groupOf = (m) => (providerOf(m) === OPENCODE ? "OpenCode's free models (opencode.ai)" : (m && (m.vendor || m.providerId)) || 'Other');
/* The heading of a model in the list of every agent's models, where a pick also selects its agent on the New bar: the
   agent's name, OpenCode's models under it with their provider. */
function headingOf(m) {
  const agent = engineOfModel(m);
  const name = engineRegistry.labelOf(agent);
  if (!name) return groupOf(m);
  if (agent !== OPENCODE) return name;
  return `${name} · ${providerOf(m) === OPENCODE ? 'free models (opencode.ai)' : groupOf(m)}`;
}
/* `list` sorted by agent in new-engine.js ORDER (Claude Code, Codex, Antigravity, OpenCode), each agent's models in
   listed order. */
const byAgent = (list) => list.map((m, i) => [m, i]).sort((a, b) => ORDER.indexOf(engineOfModel(a[0])) - ORDER.indexOf(engineOfModel(b[0])) || a[1] - b[1]).map(([m]) => m);
const matches = (m, name) => !!name && (fullId(m) === name || m.id === name || m.invokeId === name);

/*
 * deps:
 *   vscode
 *   listModels()      Promise<ModelInfo[]>
 *   memo              optional: the extension's global state, where the OpenCode model picked last is kept (KEPT_KEY)
 *   kept              optional: the models used last (src/engines/start-choice.js createKept()), for startListed()
 *   startModels()     optional: Promise of { [engine id]: model id }, the model each agent's new conversations start
 *                     with now (src/engines/index.js startModels), which the list of every agent's models marks
 *   log(line)         optional
 */
function createModels({ vscode, listModels, startModels = null, memo, kept: startKept = null, log = () => {} }) {
  let last = [], listed = false;
  moveOldKept(memo);

  function list() {
    const p = Promise.resolve().then(() => listModels());
    p.then((l) => { if (Array.isArray(l)) { last = l; listed = true; } }, () => {});
    return p;
  }

  /* The model set for new OpenCode conversations, '' for the last one used. */
  const setting = () => newSettings.newSettings(vscode, OPENCODE).newModel;
  const mode = () => String(vscode.workspace.getConfiguration(SECTION).get('openCodeModels') || 'auto');
  const kept = () => {
    try { const k = startKept ? startKept.read(OPENCODE).model : ''; return k || (memo ? lastOpenCodeModel(memo) : ''); } catch (_) { return ''; }
  };

  /* `opts.agent`: the models of that agent alone, as for an OpenCode conversation's first message, which cannot run on
     another agent's model. Without it every agent's are listed (Choose Model for New Conversations), and the model
     picked goes in the model setting of its agent's new conversations (new-settings.js setNew). With
     `opts.firstMessage` it is that conversation's choice alone: an OpenCode model is put first in Recent models, as a
     pick on its page is. */
  async function pick(placeHolder, opts) {
    const agent = opts && typeof opts.agent === 'string' ? opts.agent : '';
    /* The list of every agent's models marks the one each agent's new conversations start with now, asked for while the
       models are listed; none where the router cannot say. */
    const asking = !agent && typeof startModels === 'function'
      ? Promise.resolve().then(() => startModels()).then((v) => (v && typeof v === 'object' ? v : {}), (e) => { log(`what new conversations start with could not be read: ${(e && e.message) || e}`); return {}; })
      : Promise.resolve({});
    const [all, starts] = await Promise.all([list(), asking]);
    const l = visibleModels(agent ? (Array.isArray(all) ? all : []).filter((m) => engineOfModel(m) === agent) : all, mode(), setting());
    if (!l.length) {
      noticeTime.warning(vscode, 'OpenCode has not listed any models yet. Open a conversation once, or connect a provider in OpenCode (opencode auth login), then try again.');
      return null;
    }
    const groups = new Map();
    for (const m of byAgent(l)) {
      const g = agent ? groupOf(m) : headingOf(m);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(m);
    }
    /* The groups in the same agent order as byAgent(). */
    const rank = (models) => { const i = engineRegistry.ids().indexOf(engineOfModel(models[0])); return i < 0 ? engineRegistry.ENGINES.length : i; };
    const items = [];
    for (const [g, models] of [...groups].sort((x, y) => rank(x[1]) - rank(y[1]))) {
      if (vscode.QuickPickItemKind) items.push({ label: g, kind: vscode.QuickPickItemKind.Separator });
      for (const m of models) {
        const of = engineOfModel(m);
        /* In the words of the model menu's row of the settings for new conversations (composer.js newFixedRow). */
        const start = typeof starts[of] === 'string' && matches(m, starts[of]) ? `New ${engineRegistry.labelOf(of) || of} conversations start with this model` : '';
        const size = m.contextWindow ? `${Math.round(m.contextWindow / 1000)}K context` : '';
        items.push({ label: m.name || m.id, description: fullId(m), detail: [start, size].filter(Boolean).join(' \u00b7 ') || undefined, model: m });
      }
    }
    const asked = placeHolder || (agent ? 'Model for new conversations' : 'Model for new conversations; picking one also selects its agent on the New bar');
    const picked = await vscode.window.showQuickPick(items, { title: 'Choose a model', placeHolder: asked, matchOnDescription: true, matchOnDetail: true, ignoreFocusOut: true });
    if (!picked) return null;
    const id = fullId(picked.model);
    const of = engineOfModel(picked.model);
    if (opts && opts.firstMessage === true) {
      if (memo && of === OPENCODE) await Promise.resolve().then(() => keepOpenCodePick(memo, { model: id })).catch(() => {});
      return picked.model;
    }
    if (startChoice.SETTINGS[of]) {
      await Promise.resolve().then(() => newSettings.setNew(vscode, of, { model: id }))
        .catch((e) => log(`${id} could not be set for new conversations: ${(e && e.message) || e}`));
    }
    return picked.model;
  }

  async function byName(name) {
    if (!name) return null;
    return (await list()).find((m) => matches(m, name)) || null;
  }

  /* Whether a new OpenCode conversation starts on a model OpenCode lists in the last list: the one set for new
     OpenCode conversations, else the one picked last. While it does not, the conversation's first message asks. */
  function startListed() {
    const listed = (name) => { const m = name ? last.find((x) => matches(x, name)) : null; return !!m && engineOfModel(m) === OPENCODE; };
    return listed(setting()) || listed(kept());
  }

  return {
    list,
    pick,
    startListed,
    byName,
    /* Uses the last list, without asking OpenCode again. */
    cached: (name) => last.find((m) => matches(m, name)) || null,
    /* The last list as the picker shows it, `current` kept in it. */
    shown: (current) => visibleModels(last, mode(), current || setting()),
    state: () => ({ listed, count: last.length }),
    fullId,
  };
}

module.exports = { createModels, fullId, visibleModels, groupOf, KEPT_KEY, byAgent };
