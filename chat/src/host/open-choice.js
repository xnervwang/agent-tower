// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model and effort a supervisor's new conversation starts with (Agent Tower's docs/protocol.md, "Supervisor request
 * kinds", open), checked against what its agent lists: the window's sources and the conversation host both pick with
 * pick(), so a model or effort the agent does not offer is refused the same way wherever the conversation would start.
 *
 * pick(models, engine, { model, effort }): `models` is what the agent's model picker lists, that agent's alone
 * ([{ id, name, invokeId?, efforts? }], `id` with the engine's prefix or without it, ofEngine() picks them from the
 * models of every engine); `engine` the agent's engine id. Gives { model, effort }, the
 * model as the listed entry's id, or { why } with a reason that names the choices, each as the scripts list a model
 * record's choices (`label (model; effort/effort)`, plan_common.model_choice). No model is the agent's default and takes
 * no effort. A model is found by its id with or without the prefix, by the id its program runs it under, or by its
 * name in any letter case. An effort has to be one the model lists; a model listed without efforts, as OpenCode lists a
 * model before a conversation runs it, takes the effort as given, for its agent to use when the model takes it.
 *
 * No editor API here: the conversation host loads this file too.
 */
const registry = require('../../../src/engines/registry');

/* How much of the list of choices a refusal carries. */
const MAX_LIST = 3500;

const text = (v) => (typeof v === 'string' ? v : '');
const label = (engine) => registry.labelOf(engine) || engine;
const bare = (m) => registry.bareModel(text(m && m.id));
const effortsOf = (m) => (m && Array.isArray(m.efforts) ? m.efforts.filter((e) => typeof e === 'string' && e) : []);

/* `label (model; effort/effort)` for each listed model, cut short with how many more there are. */
function choices(models) {
  const out = [];
  let size = 0;
  for (let i = 0; i < models.length; i++) {
    const m = models[i], efforts = effortsOf(m);
    const one = `${text(m.name) || bare(m)} (${[bare(m), ...(efforts.length ? [efforts.join('/')] : [])].join('; ')})`;
    if (size + one.length > MAX_LIST) { out.push(`and ${models.length - i} more`); break; }
    out.push(one);
    size += one.length + 2;
  }
  return out.join(', ');
}

function pick(models, engine, { model = '', effort = '' } = {}) {
  const want = text(model).trim(), level = text(effort).trim();
  if (!want) return level ? { why: 'an effort needs a model: the efforts depend on the model' } : { model: '', effort: '' };
  const mine = (Array.isArray(models) ? models : []).filter((m) => m && typeof m.id === 'string' && m.id);
  if (!mine.length) return { why: `${label(engine)} lists no models here now, so it cannot start with ${want}; open it without a model to start with its default one` };
  const lower = want.toLowerCase();
  const found = mine.find((m) => m.id === want || bare(m) === want) || mine.find((m) => text(m.invokeId) === want)
    || mine.find((m) => text(m.name).toLowerCase() === lower);
  if (!found) return { why: `${label(engine)} cannot start a conversation with ${want}; it can start with: ${choices(mine)}` };
  const efforts = effortsOf(found);
  if (level && efforts.length && !efforts.includes(level)) {
    return { why: `${text(found.name) || bare(found)} takes ${efforts.join(', ')}, not ${level}; ${label(engine)} can start with: ${choices(mine)}` };
  }
  return { model: found.id, effort: level };
}

/* The models of engine `engine` among `models`, which lists those of every engine with their prefixes (ModelInfo[]). */
const ofEngine = (models, engine) => (Array.isArray(models) ? models : []).filter((m) => m && typeof m.id === 'string' && registry.ofModel(m.id) === engine);

module.exports = { pick, choices, ofEngine, MAX_LIST };
