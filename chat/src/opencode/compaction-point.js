// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where OpenCode compacts a conversation on its own, as OpenCode 2.4.1 reckons it: the count of tokens in the context
 * past which its session compaction runs ("auto"), for the box over the context ring, which then says how much is left
 * until then, as the Claude Code panel says it of Claude Code.
 *
 * 2.4.1 takes the tokens a request may hold, the model's input limit where it has one under its window and else the
 * window, and compacts past that less the compaction buffer of its settings (a share of it such as "20%", or a count of
 * tokens) when that leaves some, else less 15% of it, and at least SPARE less from 2 * SPARE up (its calculateCeiling).
 * With compaction.auto off it compacts only when asked. Another version may reckon otherwise (the reckoning is
 * OpenCode's own, not part of what it promises), so for one that is not VERSION there is no point (knows()).
 *
 *   settingsOf(entries)   { auto, buffer } of the configuration OpenCode's config.get gives for a folder: its documents
 *                         ({ type: 'document', info }) from the lowest priority to the highest, each one's
 *                         compaction.auto and compaction.buffer over those before it; `auto` true when none sets it,
 *                         `buffer` undefined when none does. OpenCode gives an old compaction.reserved as `buffer`.
 *   limitOf(models, model, window)   { context, input } of conversation model `model` ("<provider>/<model>") from the
 *                         rows of OpenCode's model.list, `input` 0 when it has none; { context: window, input: 0 } for
 *                         one the rows do not have
 *   ceiling(limit, buffer)   the point for a model of `limit`, 0 when it has no window
 *   pointOf({ version, entries, models, model, window })   the point for that conversation, 0 when there is none:
 *                         compaction.auto off, no settings read (`entries` not an array), no window, or a version
 *                         knows() does not know
 */

const VERSION = Object.freeze({ major: 2, minor: 4, patch: 1 });
const SHARE = 0.15;
const SPARE = 16000;

const num = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);

/* Whether OpenCode `version` ({ major, minor, patch }) reckons the point as this module does. */
function knows(version) {
  return !!version && typeof version === 'object'
    && Number(version.major) === VERSION.major && Number(version.minor) === VERSION.minor && Number(version.patch) === VERSION.patch;
}

function settingsOf(entries) {
  const out = { auto: true, buffer: undefined };
  for (const e of Array.isArray(entries) ? entries : []) {
    const c = e && e.type === 'document' && e.info && typeof e.info === 'object' ? e.info.compaction : null;
    if (!c || typeof c !== 'object') continue;
    if (typeof c.auto === 'boolean') out.auto = c.auto;
    if ((typeof c.buffer === 'string' && c.buffer.trim()) || (typeof c.buffer === 'number' && isFinite(c.buffer))) out.buffer = c.buffer;
  }
  return out;
}

function limitOf(models, model, window) {
  const id = String(model || '');
  const row = (Array.isArray(models) ? models : []).find((m) => m && typeof m.providerID === 'string'
    && [m.id, m.modelID].some((x) => typeof x === 'string' && x && `${m.providerID}/${x}` === id));
  const limit = row && row.limit && typeof row.limit === 'object' ? row.limit : null;
  if (limit && num(limit.context)) return { context: num(limit.context), input: num(limit.input) };
  return { context: num(window), input: 0 };
}

function ceiling(limit, buffer) {
  const context = num(limit && limit.context);
  const input = num(limit && limit.input);
  const room = input && context ? Math.min(input, context) : input || context;
  if (!room) return 0;
  const left = typeof buffer === 'string' ? Math.round((room * Number.parseFloat(buffer)) / 100) : buffer;
  if (typeof left === 'number' && left < room) return room - left;
  return room - Math.max(Math.floor(room * SHARE), room >= 2 * SPARE ? SPARE : 0);
}

function pointOf({ version, entries, models, model, window } = {}) {
  if (!knows(version) || !Array.isArray(entries)) return 0;
  const s = settingsOf(entries);
  if (!s.auto) return 0;
  return ceiling(limitOf(models, model, window), s.buffer);
}

module.exports = { VERSION, SHARE, SPARE, knows, settingsOf, limitOf, ceiling, pointOf };
