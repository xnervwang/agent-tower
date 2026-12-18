// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For each conversation, the order in which senders from other conversations first appeared in it. The order gives each
 * sender's round mark its colour (media/chat.js slotOf: the n-th sender takes the palette's n-th colour) and is kept
 * for the whole machine in the extension's global state, so that a sender has the same colour in every tab and window
 * and after the conversation is opened again, also when a page shows only the latest turns of a long conversation first
 * and the earlier ones come later on Show older messages: one first drawn later goes after the others. Each
 * conversation is a key of its own, `${KEY}<conversation id>` holding { keys, at }, so that windows writing at the same
 * time do not undo each other; only the MAX_KEPT most recently written conversations are stored, and at most MAX_KEYS
 * senders of each.
 *
 * createPeerOrder({ memo }): memo is the global state. get(id) is the conversation's senders in order; add(id, keys)
 * appends the keys not yet listed, in the order given, and returns the updated order.
 */
const KEY = 'agentTower.chat.peerOrder:';
const MAX_KEPT = 200;
const MAX_KEYS = 200;
const MAX_KEY = 400;

const keysOf = (v) => (v && Array.isArray(v.keys) ? v.keys.filter((k) => typeof k === 'string' && k && k.length <= MAX_KEY).slice(0, MAX_KEYS) : []);

function createPeerOrder({ memo, max = MAX_KEPT, now = Date.now } = {}) {
  const ok = !!memo && typeof memo.get === 'function' && typeof memo.update === 'function';
  const name = (id) => `${KEY}${String(id || '')}`;
  function get(id) {
    if (!ok || !id) return [];
    return keysOf(memo.get(name(id)));
  }
  function prune() {
    if (typeof memo.keys !== 'function') return;
    const mine = memo.keys().filter((k) => k.startsWith(KEY));
    if (mine.length <= max) return;
    const at = (k) => { const v = memo.get(k); return v && Number.isFinite(v.at) ? v.at : 0; };
    for (const k of mine.sort((a, b) => at(a) - at(b)).slice(0, mine.length - max)) Promise.resolve(memo.update(k, undefined)).catch(() => {});
  }
  function add(id, keys) {
    const was = get(id);
    if (!ok || !id) return was;
    const order = was.slice();
    for (const k of Array.isArray(keys) ? keys : []) {
      if (typeof k !== 'string' || !k || k.length > MAX_KEY || order.includes(k) || order.length >= MAX_KEYS) continue;
      order.push(k);
    }
    if (order.length !== was.length) {
      Promise.resolve(memo.update(name(id), { keys: order, at: now() })).catch(() => {});
      prune();
    }
    return order;
  }
  return { get, add };
}

module.exports = { createPeerOrder, KEY, MAX_KEPT, MAX_KEYS };
