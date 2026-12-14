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
 *                         when one of the models it lists takes that effort. The conversation method usePersistent(model?)
 *                         moves the conversation to such a model and puts it on that effort.
 *   modelUpgrade(o)       a model Codex's catalog is retiring or replacing (its upgradeInfo), when its replacement is a
 *                         model the account can use: the data of the composer's upgrade banner ("<model> is retiring",
 *                         "<model> retires on <date>", "<model> was retired") and of its Switch now.
 *
 * `o` is { sessionId?, channel?, model? }: a conversation open in this window, whose app-server and model are used, or
 * else the channel (the default one when not named) and `model`. Both read model/list with the hidden models, as
 * Codex's page does for the model a conversation already runs; persistentModels() then leaves the hidden ones out, as
 * the composer's list does. The composer's other source of upgrades, a remote configuration of the ChatGPT backend that
 * the app-server does not give, is left out.
 */

const PERSISTENT = 'persistent';
const PAGES = 5;
const str = (v) => (typeof v === 'string' ? v : '');
const effortsOf = (m) => (m && Array.isArray(m.supportedReasoningEfforts) ? m.supportedReasoningEfforts.map((e) => str(e && e.reasoningEffort)).filter(Boolean) : []);
const takesPersistent = (m) => effortsOf(m).includes(PERSISTENT);
const sameModel = (m, id) => !!(m && id && (m.model === id || m.id === id));

/*
 * The banner's data for model `id` from model/list's entries `list`, at `nowMs`: { model, modelName, replacement,
 * retirementAt, hasRetired, upgradeCopy, modelLink, migrationMarkdown }, `replacement` being { id, model, displayName,
 * defaultReasoningEffort, efforts } and retirementAt epoch milliseconds or null; null when the model has no upgrade or
 * its replacement is not in the list.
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
    modelName: str(cur.displayName) || str(cur.model) || str(cur.id),
    replacement: { id: str(repl.id), model: str(repl.model) || str(repl.id), displayName: str(repl.displayName) || str(repl.model) || str(repl.id),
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

  async function models(s) {
    const out = [];
    let cursor = null;
    for (let i = 0; i < PAGES; i++) {
      const r = await s.request('model/list', { includeHidden: true, cursor, limit: 100 });
      out.push(...((r && Array.isArray(r.data)) ? r.data.filter((m) => m && typeof m === 'object') : []));
      cursor = (r && r.nextCursor) || null;
      if (!cursor) break;
    }
    return out;
  }

  return {
    engine: {
      /* { models: [{ id, model, displayName, current }] }: `current` for the model `o` names. */
      async persistentModels(o = {}) {
        const { s, model } = await where(o);
        const list = (await models(s)).filter((m) => !m.hidden && takesPersistent(m));
        return { models: list.map((m) => ({ id: str(m.id), model: str(m.model) || str(m.id), displayName: str(m.displayName) || str(m.model) || str(m.id), current: sameModel(m, model) })) };
      },
      async modelUpgrade(o = {}) {
        const { s, model } = await where(o);
        if (!model) return null;
        return upgradeOf(await models(s), model, now());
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
          if (!sameModel(target, modelOfConv(conv))) await conv.setModel(id);
          await conv.setOption('effort', PERSISTENT);
          return id;
        },
      };
    },
  };
}

module.exports = { create, upgradeOf, PERSISTENT };
