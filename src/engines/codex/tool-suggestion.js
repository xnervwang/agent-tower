// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A connector or plugin Codex suggests installing or turning on. Codex asks it through an MCP elicitation whose _meta
 * says codex_approval_kind "tool_suggestion"; the keys below are the ones the official extension (openai.chatgpt
 * 26.1209) requires before it draws one as a suggestion, since the app-server's schema leaves _meta untyped. An
 * elicitation without them stays an ordinary question.
 *
 * suggestionOf(meta) is { kind, action, id, name, reason, installUrl?, remotePluginId?, suggestionId? } or null:
 *   kind      'connector' or 'plugin' (tool_type)
 *   action    'install' or 'enable' (suggest_type)
 *   id, name  tool_id and tool_name
 *   reason    suggest_reason, why Codex suggests it
 *   installUrl  install_url when it is an https address, where the user installs or connects it; a connector has one
 *   remotePluginId, suggestionId  a plugin's remote_plugin_id and suggestion_id when Codex gives them
 * Answering the question accept says the user took the suggestion, decline that they did not.
 */
const KINDS = new Set(['connector', 'plugin']);
const ACTIONS = new Set(['install', 'enable']);
const str = (v) => (typeof v === 'string' ? v : '');

function httpsUrl(v) {
  try {
    const u = new URL(str(v));
    return u.protocol === 'https:' ? u.href : '';
  } catch (_) { return ''; }
}

function suggestionOf(meta) {
  const m = meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : null;
  if (!m || m.codex_approval_kind !== 'tool_suggestion') return null;
  const kind = str(m.tool_type);
  const action = str(m.suggest_type);
  if (!KINDS.has(kind) || !ACTIONS.has(action) || typeof m.suggest_reason !== 'string' || !str(m.tool_id) || !str(m.tool_name)) return null;
  if (kind === 'connector' && typeof m.install_url !== 'string') return null;
  const url = httpsUrl(m.install_url);
  const remote = str(m.remote_plugin_id).trim();
  return {
    kind, action, id: m.tool_id, name: m.tool_name, reason: m.suggest_reason,
    ...(url ? { installUrl: url } : {}),
    ...(kind === 'plugin' && remote ? { remotePluginId: remote } : {}),
    ...(kind === 'plugin' && str(m.suggestion_id) ? { suggestionId: m.suggestion_id } : {}),
  };
}

module.exports = { suggestionOf };
