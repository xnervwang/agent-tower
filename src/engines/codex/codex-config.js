// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three settings that change how Codex runs a conversation, given to it as the `config` of each request that starts,
 * resumes or forks one, so that Codex's config.toml is left as the user wrote it:
 *
 *   contextWindow       model_context_window for each model listed: the window Codex uses instead of its own default
 *   skillsListBudget    skills.max_context_tokens: the tokens Codex may spend on its list of skills each turn. Without
 *                       it Codex spends 2% of the model's context window; 10,000 is the most it takes
 *   disabledSkills      a skills.config entry with enabled = false for each skill named: Codex leaves the skill out of
 *                       its list and does not run it when it is named with $name. A plugin's skill is named with its
 *                       plugin in front ("Plugin:skill"), which is the only form Codex matches
 *
 * The override's skills.config list carries config.toml's own entries as well as those for the skills turned off
 * here, so that the user's entries hold whether Codex adds the override's list to config.toml's or puts it in its
 * place.
 *
 * Codex reads the window when it starts or loads a conversation and keeps it for as long as that conversation stays
 * loaded, even through a change of model.
 */

/*
 * Windows the vendor publishes, which count output as well as input. The value given to Codex is the published window
 * less the model's maximum output, and never more than `input`, which stays below the largest input Amazon Bedrock
 * accepted from each of these models.
 */
const PUBLISHED = [
  { models: ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-sol', 'gpt-6.1-terra', 'gpt-6-astra', 'gpt-6-sol', 'gpt-6-luna',
    'gpt-5.6-sol', 'gpt-5.6-terra', 'gpt-5.6-luna', 'gpt-5.5'], window: 1050000, output: 128000, input: 921000 },
];
const SMALLEST = 16000;
const SKILLS_BUDGET_MAX = 10000;

/* A model name without the Bedrock region and vendor prefix, or the part after the last slash of a namespaced name. */
function baseName(model) {
  return String(model || '').trim().toLowerCase().replace(/^.*\//, '').replace(/^(?:[a-z]{2,7}\.)?openai\./, '');
}
const published = (model) => PUBLISHED.find((p) => p.models.includes(baseName(model))) || null;

/** Tokens from 1050000, "1.05M", "512K" or "400,000"; null for anything else. */
function parseWindow(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 1000 ? Math.floor(raw) : null;
  const m = /^\s*(\d+(?:\.\d+)?)\s*([kKmM])?\s*$/.exec(String(raw == null ? '' : raw).replace(/[,_]/g, ''));
  if (!m) return null;
  const n = Math.floor(Number(m[1]) * (m[2] ? (/m/i.test(m[2]) ? 1e6 : 1e3) : 1));
  return n >= 1000 ? n : null;
}

/* The entry of `map` for `model`: an exact match, else one that names the same model without its region and vendor. */
function entryFor(map, model) {
  if (!map || typeof map !== 'object' || !model) return null;
  const keys = Object.keys(map);
  const key = keys.find((k) => k === model) || keys.find((k) => baseName(k) === baseName(model));
  return key === undefined ? null : map[key];
}

/** The model_context_window for `model` from the contextWindow setting, or 0 when it lists none that can be read. */
function windowFor(map, model) {
  const n = parseWindow(entryFor(map, model));
  if (!n) return 0;
  const p = published(model);
  if (!p) return n;
  const value = Math.min(Math.min(n, p.window) - p.output, p.input);
  return value >= SMALLEST ? value : 0;
}

/* The settings as given, tidied: { contextWindow: {}, skillsListBudget: 0..10000, disabledSkills: [] }. */
function tidy(settings) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const budget = Math.max(0, Math.min(SKILLS_BUDGET_MAX, Math.floor(Number(s.skillsListBudget)) || 0));
  const disabled = [...new Set((Array.isArray(s.disabledSkills) ? s.disabledSkills : []).map((n) => String(n || '').trim()).filter(Boolean))];
  return { contextWindow: s.contextWindow && typeof s.contextWindow === 'object' ? s.contextWindow : {}, skillsListBudget: budget, disabledSkills: disabled };
}

/*
 * The `config` for a request that opens a conversation running `model`, or null when the settings change nothing.
 * `userSkills` is config.toml's skills.config list (config/read), kept in the override.
 */
function configFor(settings, model, userSkills = []) {
  const s = tidy(settings);
  const out = {};
  const win = windowFor(s.contextWindow, model);
  if (win) out.model_context_window = win;
  const skills = {};
  if (s.skillsListBudget) skills.max_context_tokens = s.skillsListBudget;
  if (s.disabledSkills.length) {
    const off = new Set(s.disabledSkills);
    const kept = (Array.isArray(userSkills) ? userSkills : []).filter((e) => e && typeof e === 'object' && !off.has(String(e.name || '')));
    skills.config = kept.concat(s.disabledSkills.map((name) => ({ name, enabled: false })));
  }
  if (Object.keys(skills).length) out.skills = skills;
  return Object.keys(out).length ? out : null;
}

/* config.toml's skills.config list from a config/read answer, [] when it has none. */
function skillsConfigOf(readAnswer) {
  const cfg = readAnswer && readAnswer.config;
  const list = cfg && cfg.skills && cfg.skills.config;
  return Array.isArray(list) ? list.filter((e) => e && typeof e === 'object') : [];
}

module.exports = { configFor, windowFor, parseWindow, baseName, skillsConfigOf, tidy, PUBLISHED, SKILLS_BUDGET_MAX };
