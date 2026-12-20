// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Show Status's lines about the engines of Agent Tower's chat pages (src/host.js). The chat pages hand the core their
 * backend's engine(id) (chat/index.js, chat/src/host/backend.js), and each engine in ENGINES that has statusRows()
 * gives its own lines (src/engines/claude/program.js, src/engines/codex/status.js, chat/src/antigravity/index.js),
 * Claude Code's first, then Codex's and Antigravity's. Nothing is
 * started for them: statusRows() is called without `start`, and an engine the backend has not loaded yet is not loaded
 * here.
 *
 * Each line starts with the engine's name. When the engine is not there, gives no statusRows(), throws, or does not
 * answer within `waitMs`, its one line says so and the other lines of Show Status are written all the same.
 *
 *   part        { engine(id), started(), lines(id)? }: engine(id) the loaded engine or null, started() whether the
 *               backend has made its engines at all, and lines(id), optional, the chat pages' own lines about that
 *               engine (a Codex conversation's work plan as the window has it), an array or a Promise of one, written
 *               after the engine's whether or not the engine is loaded
 *   waitMs      how long one engine may take; the Codex engine waits up to 5 seconds for each of two steps itself
 */
const engineRegistry = require('./engines/registry');

/* The engines whose own lines Show Status writes (src/engines/registry.js statusLines), in listing order. */
const ENGINES = Object.freeze(engineRegistry.ENGINES.filter((d) => d.statusLines).map((d) => Object.freeze({ id: d.id, label: d.label })));
const WAIT_MS = 12000;

function within(p, ms) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer within ${ms} ms`)), ms); });
  return Promise.race([p, late]).finally(() => clearTimeout(timer));
}

/* An answer as lines: the strings of an array, each split at its line breaks; nothing else. */
function linesOf(got) {
  return (Array.isArray(got) ? got : []).filter((l) => typeof l === 'string').flatMap((l) => l.split(/\r?\n/)).filter((l) => l.trim());
}

/* The part's own lines about engine `id`, within `waitMs`; a line saying why when they do not come. */
async function ownLines(part, id, label, waitMs) {
  let ask = null;
  try { ask = typeof part.lines === 'function' ? part.lines : null; } catch (_) { ask = null; }
  if (!ask) return [];
  try { return linesOf(await within(Promise.resolve().then(() => ask.call(part, id)), waitMs)); } catch (e) {
    return [`${label}: the chat pages gave no status of their own: ${String((e && e.message) || e).split(/\r?\n/)[0].slice(0, 300)}`];
  }
}

async function engineLines(part, { waitMs = WAIT_MS } = {}) {
  const out = [];
  for (const { id, label } of ENGINES) {
    out.push(...await engineOnly(part, id, label, waitMs), ...await ownLines(part, id, label, waitMs));
  }
  return out;
}

/* The lines engine `id` gives itself, or the one line saying why there are none. */
async function engineOnly(part, id, label, waitMs) {
  let started = true;
  try { started = typeof part.started !== 'function' || part.started() !== false; } catch (_) { started = false; }
  let engine = null;
  try { engine = typeof part.engine === 'function' ? part.engine(id) : null; } catch (_) { engine = null; }
  if (!engine) {
    return [started ? `${label}: the chat pages run no ${label} engine in this window`
      : `${label}: the chat pages have not started their engines in this window yet`];
  }
  let ask = null;
  try { ask = typeof engine.statusRows === 'function' ? engine.statusRows : null; } catch (_) { ask = null; }
  if (!ask) return [`${label}: its engine gives no status lines here`];
  try {
    const lines = linesOf(await within(Promise.resolve().then(() => ask.call(engine)), waitMs));
    return lines.length ? lines : [`${label}: its engine gave no status lines`];
  } catch (e) {
    return [`${label}: its engine gave no status: ${String((e && e.message) || e).split(/\r?\n/)[0].slice(0, 300)}`];
  }
}

module.exports = { engineLines, ENGINES, WAIT_MS };
