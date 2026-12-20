// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How long each key typed into the message box takes to show, which every agent's page times while
 * agentTower.chat.typingDelay is on. The page loads it as window.KeyTimes before chat.js; the tests require it.
 *
 * A key is timed from its keydown event's time stamp, when the browser took the key in, so the time it waited behind a
 * busy page counts, to the end of the first frame after it: on the key the page asks for that frame's animation
 * callback, and from the callback posts itself a message on a channel of its own, which the browser hands over once
 * the frame's style, layout and paint are done. The callback alone would end the count before the frame's work, which
 * is where a long log's layout takes its time. Keys that come before the same frame share its callback and its message.
 * Nothing else runs for a key: no timer, no observer, no query of the page.
 *
 * The page keeps the latest SIZE times in memory, overwriting the oldest, and never writes them anywhere. A key slower
 * than the threshold (agentTower.chat.typingDelayLogAbove, SLOW_MS by default) is told to the extension, which writes
 * it to the Agent Tower Chat log: its kind, its time and how many rows the log had, never what it typed.
 *
 * kindOf(e) gives a keydown's kind: 'letter' for a key that types one character (a digit or a sign too), 'Space', the
 * name of a key that edits or moves (Enter, Backspace, Delete, Tab, Escape, the arrows, Home, End, PageUp, PageDown,
 * Insert), 'other' for any other key, each after the modifiers held ('Ctrl+', 'Cmd+', 'Alt+', and 'Shift+' before a
 * named key: 'Shift+Enter'); 'composition' for a key an input method takes; '' for a modifier alone, which is not timed.
 * isKind(k) says whether `k` is one of those kinds. ring(size) keeps the latest `size` times with their kinds. figures(list, slowMs) gives the count, median, 95th
 * percentile, how many were over `slowMs`, and the slowest SLOWEST, of [{ ms, kind }].
 * create({ raf, now, channel, post, rows, size }) makes the page's timer: key(e) on each keydown in the box, set({ on,
 * slowMs }) from the settings (off until told), hidden() when the page is hidden (a frame asked for then would only come
 * once it shows again), and figures() for Show Typing Delay. `raf` is requestAnimationFrame, `now` performance.now,
 * `channel` makes a MessageChannel, `post` sends a message to the extension and `rows` counts the log's rows.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.KeyTimes = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SIZE = 300;
  const SLOW_MS = 50;
  const SLOWEST = 5;
  /* The threshold the settings may set, in milliseconds. */
  const MIN_MS = 1;
  const MAX_MS = 10000;
  const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'OS', 'Super', 'Hyper', 'Fn', 'FnLock', 'CapsLock', 'NumLock', 'ScrollLock', 'Symbol', 'SymbolLock']);
  const NAMED = new Set(['Enter', 'Backspace', 'Delete', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Insert']);

  function kindOf(e) {
    if (!e || typeof e.key !== 'string' || !e.key) return '';
    if (e.isComposing === true || e.keyCode === 229 || e.key === 'Process' || e.key === 'Dead') return 'composition';
    if (MODIFIERS.has(e.key)) return '';
    const held = `${e.ctrlKey ? 'Ctrl+' : ''}${e.metaKey ? 'Cmd+' : ''}${e.altKey ? 'Alt+' : ''}`;
    if (e.key === ' ') return `${held}Space`;
    if ([...e.key].length === 1) return `${held}letter`;
    return `${held}${e.shiftKey ? 'Shift+' : ''}${NAMED.has(e.key) ? e.key : 'other'}`;
  }

  /* Whether `k` is a kind kindOf() gives, for the extension, which writes no other words of the page's to its log. */
  const KIND = new RegExp(`^(?:composition|(?:Ctrl\\+)?(?:Cmd\\+)?(?:Alt\\+)?(?:letter|Space|(?:Shift\\+)?(?:${[...NAMED, 'other'].join('|')})))$`);
  const isKind = (k) => typeof k === 'string' && KIND.test(k);

  function ring(size = SIZE) {
    const n = Math.max(1, Math.floor(size) || SIZE);
    const ms = new Float64Array(n);
    const kinds = new Array(n).fill('');
    let at = 0, count = 0;
    return {
      push(v, kind) {
        ms[at] = v;
        kinds[at] = kind;
        at = (at + 1) % n;
        if (count < n) count++;
      },
      clear() { at = 0; count = 0; },
      get size() { return count; },
      /* Oldest first. */
      list() {
        const out = [];
        for (let i = 0; i < count; i++) {
          const j = (at - count + i + n) % n;
          out.push({ ms: ms[j], kind: kinds[j] });
        }
        return out;
      },
    };
  }

  const tenth = (x) => (x === null ? null : Math.round(x * 10) / 10);

  function figures(list, slowMs = SLOW_MS, slowest = SLOWEST) {
    const all = (Array.isArray(list) ? list : []).filter((x) => x && Number.isFinite(x.ms));
    const v = all.map((x) => x.ms).sort((a, b) => a - b);
    const at = (q) => (v.length ? v[Math.min(v.length - 1, Math.max(0, Math.ceil(q * v.length) - 1))] : null);
    return {
      count: v.length,
      median: tenth(at(0.5)),
      p95: tenth(at(0.95)),
      slow: all.filter((x) => x.ms > slowMs).length,
      slowest: all.slice().sort((a, b) => b.ms - a.ms).slice(0, slowest).map((x) => ({ ms: tenth(x.ms), kind: String(x.kind || '') })),
    };
  }

  const thresholdOf = (v) => {
    const ms = Number(v);
    return Number.isFinite(ms) && ms >= MIN_MS ? Math.min(MAX_MS, ms) : SLOW_MS;
  };

  function create({ raf, now, channel, post, rows = () => null, size = SIZE } = {}) {
    let on = false;
    let slowMs = SLOW_MS;
    /* Keys timed since the page opened or the setting was turned on, beyond those kept. */
    let total = 0;
    const kept = ring(size);
    /* The keys typed since the last frame's callback, as their time stamps and kinds in turn; null when none waits. */
    let waiting = null;
    /* The keys of each frame whose message has not come yet, by the message's number. */
    const drawing = new Map();
    let seq = 0;
    let port = null;
    const drawn = (e) => {
      const keys = drawing.get(e && e.data);
      if (!keys) return;
      drawing.delete(e.data);
      if (!on) return;
      const end = now();
      for (let i = 0; i < keys.length; i += 2) {
        const ms = Math.max(0, end - keys[i]);
        kept.push(ms, keys[i + 1]);
        total++;
        if (ms > slowMs) {
          let n = null;
          try { n = rows(); } catch (_) { n = null; }
          post({ type: 'slowKey', kind: keys[i + 1], ms: Math.round(ms), rows: Number.isInteger(n) && n >= 0 ? n : null });
        }
      }
    };
    const frame = () => {
      const keys = waiting;
      waiting = null;
      if (!keys || !on) return;
      seq = (seq + 1) % 0x40000000;
      drawing.set(seq, keys);
      port.postMessage(seq);
    };
    function key(e) {
      if (!on || !e || e.isTrusted === false || typeof e.timeStamp !== 'number' || !(e.timeStamp > 0)) return false;
      const kind = kindOf(e);
      if (!kind) return false;
      if (!port) {
        const ch = channel();
        ch.port1.onmessage = drawn;
        port = ch.port2;
      }
      if (!waiting) {
        waiting = [];
        raf(frame);
      }
      waiting.push(e.timeStamp, kind);
      return true;
    }
    function set(s) {
      const was = on;
      on = !!s && s.on === true;
      slowMs = thresholdOf(s && s.slowMs);
      if (was && !on) {
        waiting = null;
        drawing.clear();
        kept.clear();
        total = 0;
      }
    }
    function hidden() {
      waiting = null;
      drawing.clear();
    }
    return {
      key,
      set,
      hidden,
      figures: () => ({ on, slowMs, total, size: Math.max(1, Math.floor(size) || SIZE), ...figures(kept.list(), slowMs) }),
      get on() { return on; },
    };
  }

  return { kindOf, isKind, ring, figures, create, thresholdOf, SIZE, SLOW_MS, SLOWEST };
}));
