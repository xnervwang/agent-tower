// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model and effort a new Codex conversation starts with, as Codex's composer picks them for a new chat
 * (openai.chatgpt 26.1215):
 *
 *   the model     the one asked for; else config.toml's; else the default of Codex's list. With a ChatGPT sign-in on
 *                 the openai provider (or none named), a model config.toml names that the list does not have gives way
 *                 to the list's default, with config.toml's effort where that model takes it, else the model's own
 *                 default effort. With an API key, or another provider, config.toml's model stays.
 *   the effort    the one asked for; for a model the list does not have, config.toml's, else the default effort of the
 *                 list's default model, else medium; for a listed model, config.toml's, else none (the conversation's
 *                 options then give the model's default).
 *
 * Without a list (Codex could not give one) nothing is replaced and no effort is made up.
 *
 *   newChoice({ asked, askedEffort, config, models, chatgpt })  { model, effort, replaced }: `models` the entries of
 *       model/list Codex's popup lists, `config` config.toml as config/read gives it, `chatgpt` whether the channel is
 *       signed in with ChatGPT; `replaced` true where config.toml's model gave way to the list's default.
 */

const slugOf = (m) => String((m && (m.model || m.id)) || '');
const effortsOf = (m) => (m && Array.isArray(m.supportedReasoningEfforts) ? m.supportedReasoningEfforts.map((e) => String((e && e.reasoningEffort) || '')).filter(Boolean) : []);

function newChoice({ asked = '', askedEffort = '', config = null, models = [], chatgpt = false } = {}) {
  const c = config && typeof config === 'object' ? config : {};
  const list = (Array.isArray(models) ? models : []).filter((m) => m && slugOf(m));
  const find = (name) => list.find((m) => m.id === name || m.model === name) || null;
  const def = list.find((m) => m.isDefault) || null;
  const wanted = String(asked || '').replace(/^codex\//, '');
  const own = String(c.model || '');
  const ownEffort = String(c.model_reasoning_effort || '');
  const given = String(askedEffort || '');
  const openai = c.model_provider == null || c.model_provider === 'openai';
  if (!wanted && own && def && !find(own) && chatgpt === true && openai) {
    const effort = given || (ownEffort && effortsOf(def).includes(ownEffort) ? ownEffort : String(def.defaultReasoningEffort || ''));
    return { model: slugOf(def), effort, replaced: true };
  }
  const model = wanted || own || slugOf(def);
  if (given) return { model, effort: given, replaced: false };
  if (model && list.length && !find(model)) return { model, effort: ownEffort || String((def && def.defaultReasoningEffort) || '') || 'medium', replaced: false };
  return { model, effort: ownEffort, replaced: false };
}

module.exports = { newChoice };
