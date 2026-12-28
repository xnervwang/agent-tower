// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Codex's model list offers a signed-in account beyond the models themselves, as the official extension's
 * composer (openai.chatgpt 26.1209) reads it from model/list:
 *
 *   persistentModels(o)   the models that take the "persistent" reasoning effort, which Codex's /persistent (Persistent
 *                         mode, "keep working on long-running tasks") switches to; the composer offers the command only
 *                         when its model commands are on, which needs a model source that takes an OpenAI sign-in
 *                         (account/read's requiresOpenaiAuth), when the efforts it shows include persistent, which for a
 *                         ChatGPT sign-in the ChatGPT backend decides and otherwise they always do, and when one of the
 *                         models it lists without a disabledReason takes that effort. The backend's choice is not in the
 *                         app-server, so a ChatGPT sign-in has the default set, which has no persistent. The conversation
 *                         method usePersistent(model?) moves the conversation to such a model and puts it on that effort.
 *                         Meanwhile Persistent mode stands for Goal (standsForGoal, as the page's Goal row does,
 *                         chat/src/host/codex-composer.js goalCommand), and a new thread starts with Codex's goal tools
 *                         off (persistentGoal, withoutGoalTools; index.js createSession), as Codex's composer starts a
 *                         new chat then (openai.chatgpt 26.1218, the goals: false feature override of a new thread while
 *                         a command replaces Goal) and its terminal interface a fresh thread (Codex 0.178, #67315,
 *                         LaunchOverrides::disable_goals).
 *   modelUpgrade(o)       a model Codex's catalog is retiring or replacing (its upgradeInfo), when its replacement is a
 *                         model the account can use: the data of the composer's upgrade banner ("<model> is retiring",
 *                         "<model> retires on <date>", "<model> was retired") and of its Switch now, which the composer
 *                         shows only for a ChatGPT sign-in.
 *   catalogModel(o)       the model as the catalog has it, hidden or not: the composer adds the model in use to the
 *                         list it names models from, so that a conversation on a model model/list marks hidden has the
 *                         model's name on its pill and the model's own efforts, while its list of models leaves it out.
 *
 * `o` is { sessionId?, channel?, model? }: a conversation open in this window, whose app-server and model are used, or
 * else the channel (the default one when not named) and `model`. They read model/list with the hidden models, as
 * Codex's page does for the model a conversation already runs; persistentModels() then leaves the hidden ones out, as
 * the composer's list does. The composer's other source of upgrades, a remote configuration of the ChatGPT backend that
 * the app-server does not give, is left out.
 */

const { catalog } = require('./model-catalog');
const { modelLabel } = require('./native');

const PERSISTENT = 'persistent';
const str = (v) => (typeof v === 'string' ? v : '');
const effortsOf = (m) => (m && Array.isArray(m.supportedReasoningEfforts) ? m.supportedReasoningEfforts.map((e) => str(e && e.reasoningEffort)).filter(Boolean) : []);
const takesPersistent = (m) => effortsOf(m).includes(PERSISTENT);
const sameModel = (m, id) => !!(m && id && (m.model === id || m.id === id));

/* Whether Persistent mode stands for Goal for a conversation on `model`, given `models`, persistentModels()' list (each
   with `current` for the model asked about): while one takes the persistent effort, unless `model` is a Cyber or
   Daybreak one, by its name, that does not take it itself, for which Codex's composer keeps Goal. */
function standsForGoal(models, model) {
  const list = Array.isArray(models) ? models : [];
  if (!list.length) return false;
  return list.some((m) => m && (m.current === true || sameModel(m, str(model)))) || !/cyber|daybreak/i.test(str(model));
}

/* The `config` of a thread/start with Codex's goal tools off: goals false in a features table the config already has,
   so that its other keys stay, else the dotted key features.goals, as Codex's terminal interface puts it. */
function withoutGoalTools(config) {
  const c = config && typeof config === 'object' ? { ...config } : {};
  if (c.features && typeof c.features === 'object' && !Array.isArray(c.features)) c.features = { ...c.features, goals: false };
  else c['features.goals'] = false;
  return c;
}

/*
 * The banner's data for model `id` from model/list's entries `list`, at `nowMs`: { model, modelName, replacement,
 * retirementAt, hasRetired, upgradeCopy, modelLink, migrationMarkdown }, `replacement` being { id, model, displayName,
 * defaultReasoningEffort, efforts } and retirementAt epoch milliseconds or null; null when the model has no upgrade or
 * its replacement is not in the list. Both names are written as Codex's composer writes a model's name in the banner:
 * "GPT-5.6-Sol" as "GPT-5.6 Sol" (native.js modelLabel).
 */
function upgradeOf(list, id, nowMs) {
  const cur = (list || []).find((m) => sameModel(m, id));
  const info = cur && cur.upgradeInfo && typeof cur.upgradeInfo === 'object' ? cur.upgradeInfo : null;
  const to = info ? str(info.model) : '';
  if (!to || sameModel(cur, to)) return null;
  const repl = list.find((m) => sameModel(m, to));
  if (!repl) return null;
  const at = Number.isFinite(Number(info.retirementAt)) && info.retirementAt !== null ? Number(info.retirementAt) * 1000 : null;
  return {
    model: str(cur.model) || str(cur.id),
    modelName: modelLabel(str(cur.displayName) || str(cur.model) || str(cur.id)),
    replacement: { id: str(repl.id), model: str(repl.model) || str(repl.id), displayName: modelLabel(str(repl.displayName) || str(repl.model) || str(repl.id)),
      defaultReasoningEffort: str(repl.defaultReasoningEffort) || null, efforts: effortsOf(repl) },
    retirementAt: at,
    hasRetired: at !== null && at <= nowMs,
    upgradeCopy: str(info.upgradeCopy) || null,
    modelLink: str(info.modelLink) || null,
    migrationMarkdown: str(info.migrationMarkdown) || null,
  };
}

function create(api) {
  const ctx = api.ctx || {};
  const now = typeof ctx.now === 'function' ? ctx.now : Date.now;
  const modelOfConv = (conv) => String((conv && conv.getModel && conv.getModel()) || '').replace(/^codex\//, '');

  async function where(o = {}) {
    const conv = o && o.sessionId ? api.open.get(String(o.sessionId)) : null;
    if (conv) return { s: conv._server, model: str(o.model) || modelOfConv(conv) };
    const ch = api.pick(o && o.channel ? o.channel : undefined);
    return { s: await api.server(ch.name), model: str(o && o.model) };
  }

  /* The hidden ones among them, read as the rest of the engine reads them (model-catalog.js). */
  const models = (s) => catalog(s);
  /* account/read's answer, or null when Codex could not say. */
  const accountOf = (s) => Promise.resolve(s.request('account/read', {})).catch(() => null);

  /* { models: [{ id, model, displayName, current }] }: `current` for the model `o` names. */
  async function persistentModels(o = {}) {
    const { s, model } = await where(o);
    /* Asked together, so that the model list is the one read shared by every part asking meanwhile. */
    const [acct, all] = await Promise.all([accountOf(s), models(s)]);
    const requiresAuth = !acct || acct.requiresOpenaiAuth !== false;
    const chatgpt = !!(acct && acct.account && acct.account.type === 'chatgpt');
    if (!requiresAuth || chatgpt) return { models: [] };
    const list = all.filter((m) => !m.hidden && !m.disabledReason && takesPersistent(m));
    return { models: list.map((m) => ({ id: str(m.id), model: str(m.model) || str(m.id), displayName: str(m.displayName) || str(m.model) || str(m.id), current: sameModel(m, model) })) };
  }

  return {
    /* Whether Persistent mode stands for Goal (standsForGoal) for a conversation on `o.model`, of channel `o.channel`,
       or for open conversation `o.sessionId` on its own model, as persistentModels() takes them; false where that cannot
       be read. */
    async persistentGoal(o = {}) {
      try {
        const { s, model } = await where(o);
        const want = str(model).replace(/^codex\//, '');
        /* The account is read only where a model the catalog lists takes the persistent effort. */
        if (!(await models(s)).some((m) => !m.hidden && !m.disabledReason && takesPersistent(m))) return false;
        const r = await persistentModels({ ...o, model: want });
        return standsForGoal(r && r.models, want);
      } catch (_) { return false; }
    },
    engine: {
      persistentModels,
      async modelUpgrade(o = {}) {
        const { s, model } = await where(o);
        if (!model) return null;
        const [acct, all] = await Promise.all([accountOf(s), models(s)]);
        if (!acct || !acct.account || acct.account.type !== 'chatgpt') return null;
        return upgradeOf(all, model, now());
      },
      /* { id: 'codex/<model>', model, name, efforts, defaultEffort, hidden }, the name written as the composer writes
         a model's (native.js modelLabel); null for a model the catalog does not have, which the composer calls Custom. */
      async catalogModel(o = {}) {
        const { s, model } = await where(o);
        const want = model.replace(/^codex\//, '');
        if (!want) return null;
        const m = (await models(s)).find((x) => sameModel(x, want));
        if (!m) return null;
        return { id: `codex/${want}`, model: str(m.model) || str(m.id), name: modelLabel(str(m.displayName) || str(m.model) || str(m.id)),
          efforts: effortsOf(m), defaultEffort: str(m.defaultReasoningEffort), hidden: m.hidden === true };
      },
    },
    conversation(conv) {
      return {
        /* Resolves to the model it put the conversation on: `model` when given, else the conversation's own when it
           takes the persistent effort, else the first listed one that does. */
        async usePersistent(model) {
          const list = (await models(conv._server)).filter((m) => !m.hidden);
          const want = str(model);
          let target = null;
          if (want) {
            target = list.find((m) => sameModel(m, want)) || null;
            if (!target || !takesPersistent(target)) throw new Error(`${want} does not take the persistent effort`);
          } else {
            const cur = list.find((m) => sameModel(m, modelOfConv(conv)));
            target = cur && takesPersistent(cur) ? cur : list.find(takesPersistent) || null;
            if (!target) throw new Error('No model Codex offers here takes the persistent effort');
          }
          const id = str(target.model) || str(target.id);
          /* Not for new conversations, as Codex's composer does not save a model picked for Persistent mode. */
          if (!sameModel(target, modelOfConv(conv))) await conv.setModel(id, { forNew: false });
          await conv.setOption('effort', PERSISTENT);
          return id;
        },
      };
    },
  };
}

module.exports = { create, upgradeOf, standsForGoal, withoutGoalTools, PERSISTENT };
