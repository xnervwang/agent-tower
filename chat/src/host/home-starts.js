// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a conversation started from the chat sidebar's home page begins with, for the mode and model buttons of the
 * message box of a home page other than Codex's (media/home-starts.js draws them; Codex's home page has its own,
 * media/codex-home.js). Each is { value, entries: [{ value, name, description }] }: the choices of that agent's new
 * conversation page as far as they are known before its program has made the conversation, and the one a new
 * conversation starts with, by the same rules as that page.
 *
 *   modesOf(engine, { claudeMode, bypass })
 *       OpenCode's permission modes as its page names them before OpenCode has said its own (media/composer.js
 *       permissionModes): Build under OpenCode's own rules while this window asks nothing first (`bypass`,
 *       agentTower.chat.opencode.askPermissions off), else Ask before edits, where a new conversation starts, and Edit
 *       automatically; then OpenCode's Plan. Claude Code's modes by its panel's names (composer.js claudeModes): Manual,
 *       Accept edits, Plan and Auto, with Bypass permissions only where the settings start a new conversation in it
 *       (`claudeMode`), as its page leaves the way into it to its warning. null for an agent whose modes only its
 *       program names.
 *   modelsOf(engine, listed, chosen, { ofModel, label })
 *       the models of `listed` (every agent's, src/engines/index.js listModels) that are `engine`'s, `chosen` current:
 *       the one a new conversation of it starts on (src/engines/start-choice.js pick). Where that names none, a first
 *       entry with no value, the agent's own default model, is current. null while the agent lists none.
 *   picksOf(told, m)
 *       what the page's first message picked ({ mode, model } of 'start'), only among what `told` offered; the agent's
 *       own default model names no model.
 *
 * No editor API here: tests load it as it is.
 */
const composer = require('../../media/composer.js');
const registry = require('../../../src/engines/registry');

const text = (v) => (typeof v === 'string' ? v : '');
const CLAUDE_START = Object.freeze(['default', 'acceptEdits', 'plan', 'auto']);
/* OpenCode's Plan, as its page names the plan agent OpenCode lists (composer.js permissionModes). */
const OPENCODE_PLAN = Object.freeze({ value: 'plan', name: 'Plan', description: '' });

function modesOf(engine, { claudeMode = 'default', bypass = false } = {}) {
  if (engine === 'opencode') {
    const { entries, value } = composer.permissionModes(null, false, bypass === true);
    return { value, entries: [...entries.map((e) => ({ value: e.value, name: e.name, description: text(e.description) })), { ...OPENCODE_PLAN }] };
  }
  if (engine === 'claude') {
    const values = [...CLAUDE_START, ...(claudeMode === 'bypassPermissions' ? ['bypassPermissions'] : [])];
    const entries = composer.claudeModes(values.map((v) => ({ value: v }))).map((e) => ({ value: e.value, name: e.name, description: text(e.description) }));
    return { value: values.includes(claudeMode) ? claudeMode : 'default', entries };
  }
  return null;
}

function modelsOf(engine, listed, chosen, { ofModel = registry.ofModel, label = registry.labelOf(engine) || engine } = {}) {
  const mine = (Array.isArray(listed) ? listed : []).filter((m) => m && typeof m.id === 'string' && m.id && ofModel(m.id) === engine);
  if (!mine.length) return null;
  const entries = mine.map((m) => ({ value: m.id, name: text(m.name) || registry.bareModel(m.id), description: '' }));
  const want = text(chosen);
  const at = want ? mine.find((m) => m.id === want || registry.bareModel(m.id) === registry.bareModel(want)) : null;
  if (at) return { value: at.id, entries };
  return { value: '', entries: [{ value: '', name: 'Default', description: `${label}'s default model` }, ...entries] };
}

function picksOf(told, m) {
  const out = {};
  const offered = (part, v) => !!told && !!told[part] && Array.isArray(told[part].entries) && typeof v === 'string' && told[part].entries.some((e) => e && e.value === v);
  if (m && offered('mode', m.mode)) out.mode = m.mode;
  if (m && m.model && offered('model', m.model)) out.model = m.model;
  return out;
}

module.exports = { modesOf, modelsOf, picksOf, CLAUDE_START };
