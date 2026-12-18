// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a chat page keeps for its conversation in its saved state (media/view-state.js: the list of your messages left
 * open, the folded requests, the plans answered and their comments), handed to the page that opens in its place. Before
 * VS Code 1.106, where a tab shows only the name its resource carries, a conversation's tab is opened again under its
 * title (chat/index.js retitleTab), and the page of the new tab starts with nothing saved; it takes what the one before
 * it kept instead (ChatPanel's data-views). So does the page of a tab VS Code restored after a reload that is put under
 * a resource carrying its conversation's title before it has a page (src/host/restored-front.js): the restored tab's
 * saved state is read from it first, and what it held for the conversation is given to the new tab's page.
 *
 *   clean(views)       the views a page reported, as an object of at most MAX_BYTES once written, else null
 *   hold(id, views)    keeps them for the page of conversation `id` that opens next
 *   take(id)           gives them once, or null
 */
const MAX_BYTES = 64 * 1024;
const HELD_MAX = 50;

function clean(views) {
  if (!views || typeof views !== 'object' || Array.isArray(views)) return null;
  let text = '';
  try { text = JSON.stringify(views); } catch (_) { return null; }
  if (!text || text === '{}' || text.length > MAX_BYTES) return null;
  return JSON.parse(text);
}

const held = new Map();
function hold(id, views) {
  const key = String(id || '');
  const v = clean(views);
  if (!key || !v) return;
  held.delete(key);
  held.set(key, v);
  while (held.size > HELD_MAX) held.delete(held.keys().next().value);
}
function take(id) {
  const key = String(id || '');
  const v = held.get(key) || null;
  held.delete(key);
  return v;
}

module.exports = { clean, hold, take, MAX_BYTES };
