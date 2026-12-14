// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The effort a conversation runs at once another model is picked from the list, as Codex's composer picks it.
 *
 * The composer starts from the effort it shows: the conversation's effort while the model in use offers it, else
 * Medium. A model model/list does not give offers Codex's fixed efforts for such a model (UNLISTED), so the composer
 * names an Ultra conversation on such a model "Custom Medium". Persistent stands for the highest effort the new model
 * offers. The new model then keeps that effort when its efforts in the model controls (OFFERED, Codex's default for
 * them when no ChatGPT account says otherwise) have it, else it takes its default effort among them, else the first of
 * them, and with none of them its default effort.
 *
 *   effortAfterPick({ from, effort, to })   from and to are entries of model/list ({ supportedReasoningEfforts,
 *                                            defaultReasoningEffort }), from null for a model it does not give; the
 *                                            effort the conversation runs at with `to`, '' when there is none
 */

/* The efforts Codex knows, lowest first, Persistent last. */
const ORDER = Object.freeze(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']);
/* The efforts of a model model/list does not give. */
const UNLISTED = Object.freeze(['minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
/* The efforts the model controls offer by default. */
const OFFERED = Object.freeze(['low', 'medium', 'high', 'xhigh', 'ultra', 'persistent']);

const str = (v) => (typeof v === 'string' ? v : '');
/* A listed model's efforts that Codex knows, in model/list's order. */
const effortsOf = (m) => (m && Array.isArray(m.supportedReasoningEfforts) ? m.supportedReasoningEfforts.map((e) => str(e && e.reasoningEffort)).filter((e) => ORDER.includes(e)) : []);

/* The effort the composer shows for `effort` on the model `from` (null when model/list does not give it). */
function shownEffort(from, effort) {
  const list = from ? effortsOf(from) : UNLISTED;
  const e = str(effort);
  return ORDER.includes(e) && list.includes(e) ? e : 'medium';
}

function effortAfterPick({ from = null, effort = '', to = null } = {}) {
  if (!to) return str(effort);
  const def = str(to.defaultReasoningEffort);
  const efforts = effortsOf(to);
  let want = shownEffort(from, effort || (from ? from.defaultReasoningEffort : ''));
  if (want === 'persistent') want = [...ORDER].reverse().find((e) => efforts.includes(e)) || want;
  const offered = efforts.filter((e) => OFFERED.includes(e));
  if (offered.includes(want)) return want;
  if (offered.includes(def)) return def;
  return offered[0] || def;
}

module.exports = { ORDER, UNLISTED, OFFERED, shownEffort, effortAfterPick };
