// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A part of the page drawn afresh put in place of what it showed, keeping every node it draws the same: for the parts
 * an update draws again while a turn streams, which the host posts up to once a frame (src/ui/chat-panel.js FLUSH_MS).
 * A button taken out of the page between a press and its release, or moved, gets no click, and its focus goes; a node
 * kept in place keeps both, and an open <details> or a scrolled box stays as it was.
 *
 *   keep(parent, next)   makes the nodes `next`, in order, the children of `parent`. A child of `parent` passed in
 *                        `next` stays as it is. Any other node of `next` takes the place of the first child after the
 *                        last one taken that is the same kind of node (an element of the same tag and the same data-key,
 *                        or id, where it has one; text; a comment), which is kept: its attributes become those of the
 *                        new node, its own properties (what the page put on it, such as a line's times) those of the
 *                        new node, and its children are kept the same way; text takes the new words. A node of `next`
 *                        with nothing to take the place of goes in as it is, and the children nothing took the place of
 *                        go. The children kept are never moved. A property that names a node of the new drawing, or a
 *                        list with such nodes in it, names the node kept in that one's place. Returns whether anything
 *                        changed.
 *   keepNode(old, next)  puts node `next` in the place of `old` the same way: `old` kept and given what `next` has when
 *                        they are the same kind, else `next` in its place. Returns whether anything changed.
 *
 * A kept element keeps its own listeners and drops the new node's, so it is for parts whose clicks a listener on the
 * part, or on something around it, handles by what the clicked node says (its class, its data-*), as the agent map's
 * dialog and picture, the pill and the Skills line have theirs; a listener of a node's own that reaches its parts
 * through such properties (a button's icon) finds the parts shown. The page loads it as window.KeepDrawn.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KeepDrawn = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* What makes two nodes the same kind: their type, and an element's tag and key. */
  function kindOf(n) {
    if (n.nodeType !== 1) return `#${n.nodeType}`;
    const key = n.getAttribute('data-key');
    return `${n.tagName}\u0000${key != null ? `k:${key}` : n.getAttribute('id') != null ? `i:${n.getAttribute('id')}` : ''}`;
  }

  /* The own properties an element of `doc` has before the page puts any on it: none in a browser, whose elements keep
     their state out of sight; a stand-in DOM's own state elsewhere, which is not the page's to carry over. */
  const blank = new WeakMap();
  function ownAtBirth(n) {
    const doc = n.ownerDocument;
    if (!doc || typeof doc.createElement !== 'function') return new Set();
    if (!blank.has(doc)) blank.set(doc, new Set(Object.keys(doc.createElement('div'))));
    return blank.get(doc);
  }

  /* Element `old` takes the attributes and own properties of `n`, the properties noted in `ctx` to be pointed at the
     nodes kept once the whole part is in place; true when an attribute changed. */
  function takeOver(old, n, ctx) {
    let changed = false;
    for (const name of old.getAttributeNames()) if (!n.hasAttribute(name)) { old.removeAttribute(name); changed = true; }
    for (const name of n.getAttributeNames()) {
      const v = n.getAttribute(name);
      if (old.getAttribute(name) !== v) { old.setAttribute(name, v); changed = true; }
    }
    const born = ownAtBirth(old);
    const own = Object.keys(n).filter((k) => !born.has(k));
    for (const k of Object.keys(old)) if (!born.has(k) && !own.includes(k)) delete old[k];
    for (const k of own) ctx.props.push([old, k, n[k]]);
    return changed;
  }

  function keepIn(parent, next, ctx) {
    const old = Array.from(parent.childNodes);
    const list = Array.from(next);
    const passed = new Set(list.filter((n) => n.parentNode === parent));
    const out = [];
    let changed = false;
    let from = 0;
    for (const n of list) {
      if (passed.has(n)) {
        const at = old.indexOf(n);
        if (at >= from) from = at + 1;
        out.push(n);
        continue;
      }
      const kind = kindOf(n);
      let at = -1;
      for (let i = from; i < old.length; i++) if (!passed.has(old[i]) && kindOf(old[i]) === kind) { at = i; break; }
      if (at < 0) { out.push(n); changed = true; continue; }
      const o = old[at];
      from = at + 1;
      if (keepOne(o, n, ctx)) changed = true;
      out.push(o);
    }
    const stays = new Set(out);
    for (const o of old) if (!stays.has(o)) { o.remove(); changed = true; }
    for (let i = 0; i < out.length; i++) {
      const here = parent.childNodes[i] || null;
      if (here !== out[i]) { parent.insertBefore(out[i], here); changed = true; }
    }
    return changed;
  }

  /* Node `o` given what `n`, of its kind, has; `n` noted as drawn in `o`'s place. */
  function keepOne(o, n, ctx) {
    ctx.at.set(n, o);
    if (o.nodeType !== 1) {
      if (o.data === n.data) return false;
      o.data = n.data;
      return true;
    }
    const a = takeOver(o, n, ctx);
    const b = keepIn(o, n.childNodes, ctx);
    return a || b;
  }

  /* The properties noted while the part was kept, each now naming the node kept for the one it named. */
  function settle(ctx) {
    const kept = (v) => (v && typeof v === 'object' && ctx.at.has(v) ? ctx.at.get(v) : v);
    for (const [o, k, v] of ctx.props) o[k] = Array.isArray(v) ? v.map(kept) : kept(v);
  }
  const fresh = () => ({ at: new Map(), props: [] });

  function keep(parent, next) {
    const ctx = fresh();
    const changed = keepIn(parent, next, ctx);
    settle(ctx);
    return changed;
  }

  function keepNode(old, next) {
    if (kindOf(old) !== kindOf(next)) { old.replaceWith(next); return true; }
    const ctx = fresh();
    const changed = keepOne(old, next, ctx);
    settle(ctx);
    return changed;
  }

  return { keep, keepNode };
}));
