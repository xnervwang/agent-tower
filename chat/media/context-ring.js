// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The context ring's words that need no DOM, so the tests can require it. The page loads it as window.ChatRing, after
 * Agent Tower's kit (window.agentTowerKit), whose token and share formats it uses.
 *
 * meterLines() is the hover of a conversation whose agent says where it compacts on its own (head().compactAt; Codex
 * does), in the layout of Codex Plus's context box: the model and the share in use, the window, what is in it and what
 * is free, where the agent compacts and how far off that is, the conversation's tokens so far, and what the work plan
 * has added to the context, which the page reads from the agent's information box (meterInfo). A conversation
 * without that point keeps the ring's plain hover. lowBeforeCompact() outlines such a ring ahead of that point instead
 * of when little of the window is left. compactHint() is the hover's line for any conversation that compacts from its
 * ring.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./kit.js') : root.agentTowerKit);
  if (node) module.exports = api;
  else root.ChatRing = api;
}(typeof self !== 'undefined' ? self : this, (kit) => {
  const kfmt = kit && typeof kit.kfmt === 'function' ? kit.kfmt : (n) => String(Math.round(n));
  const pct = kit && typeof kit.pct === 'function' ? kit.pct : () => '';
  const num = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);
  /* What sets the compaction point (view-model.js head().compactSource), as Codex Plus words it. */
  const SOURCES = Object.freeze({ limit: 'model_auto_compact_token_limit in config.toml', window: "90% of the model's full window" });

  /* A row of the box: its name, the count, and the count's share of the window when there is one. */
  const row = (name, n, window) => {
    const share = window ? pct(n, window) : '';
    return `${name}: ${kfmt(n)}${share ? ` (${share})` : ''}`;
  };

  /* The hover's lines for a head (view-model.js head()) with a compaction point and a window, `effort` being the effort
     the conversation is set to ('' for none) and `plan` what the work plan has added to the context, as the agent's
     information box words it ('' when it says nothing); [] without a point or a window. */
  function meterLines(h, effort, plan) {
    const at = h ? num(h.compactAt) : 0;
    const window = h ? num(h.contextWindow) : 0;
    if (!at || !window) return [];
    const used = num(h.contextUsed);
    const share = Math.round(Math.max(0, Math.min(100, (100 * used) / window)));
    const model = h.model ? h.model.short || h.model.name || h.model.id || '' : '';
    const who = [model, typeof effort === 'string' ? effort : ''].filter(Boolean).join(' ');
    const figures = `${kfmt(used)} / ${kfmt(window)} tokens (${share}%)`;
    const lines = [who ? `${who} · ${figures}` : figures, '', row('Context window', window)];
    const from = windowNote(h.windowFrom, model);
    if (from) lines.push(from);
    lines.push(row('In context', used, window), row('Free', Math.max(0, window - used), window), row('Auto-compact at', at, window));
    const source = SOURCES[h.compactSource] || '';
    lines.push([used < at ? `${kfmt(at - used)} to go` : 'reached', source].filter(Boolean).join(' · '));
    const t = h.totals;
    if (t && typeof t === 'object') {
      lines.push('', 'This conversation', row('Input', num(t.input)), row('Cached input', num(t.cacheRead)), row('Output', num(t.output)),
        row('Reasoning', num(t.reasoning)), row('Total', num(t.total)));
    }
    if (typeof plan === 'string' && plan.trim()) lines.push('', `Work plan: ${plan.trim()}`);
    return lines;
  }

  /* Where the window comes from, under its row, as Codex Plus writes it: Codex reports 95% of the window it works with,
     which the contextWindow setting asked for, config.toml's model_context_window gave, or Codex has for the model. */
  function windowNote(f, model) {
    if (!f || typeof f !== 'object') return '';
    /* Codex works with less than the window asked for when the model allows no more: Codex's maximum. */
    const most = f.most === true || (num(f.asked) > 0 && num(f.value) > 0 && num(f.asked) > num(f.value));
    const of = num(f.value) ? `95% of ${kfmt(num(f.value))}${most ? ", Codex's maximum" : ''} · ` : '';
    const forModel = model ? ` for ${model}` : '';
    if (f.kind === 'setting') return `${of}agentTower.chat.codex.contextWindow${forModel}${num(f.asked) ? `, ${kfmt(num(f.asked))}` : ''}`;
    if (f.kind === 'config') return `${of}model_context_window in ${f.file ? f.file : 'config.toml'}`;
    if (f.kind === 'default') return `${of}Codex's default${forModel}`;
    return '';
  }

  /* Whether a Codex conversation's ring is outlined: from LOW_AT% of the window in use, as Codex Plus outlines its
     meter, wherever Codex compacts. */
  const LOW_AT = 80;
  const lowAt = (pct) => typeof pct === 'number' && pct >= LOW_AT;

  /* How far before the compaction point, as a share of the window, the ring is outlined: Codex compacts at about 94.7% of
     the window it reports, so the outline comes at about 80%, where Codex Plus outlines its meter. */
  const LOW_BEFORE = 0.15;
  /* Whether the ring of a head with a compaction point and a window is outlined, once some context is in use; null
     without them, for the page's own rule (composer.js ringLow). */
  function lowBeforeCompact(h) {
    const at = h ? num(h.compactAt) : 0;
    const window = h ? num(h.contextWindow) : 0;
    if (!at || !window) return null;
    const used = num(h.contextUsed);
    return used > 0 && used >= at - LOW_BEFORE * window;
  }

  /* The hover's last line for a conversation that compacts when its ring is clicked (`can`, the page's caps.compact),
     by the head's status: '' for one that cannot. Whatever the agent, a click compacts only while no turn runs. */
  function compactHint(can, status) {
    if (can !== true) return '';
    return status === 'idle' ? 'Click to compact this conversation now.' : 'Once the turn ends, a click here compacts this conversation.';
  }

  return { meterLines, lowBeforeCompact, lowAt, LOW_AT, compactHint, SOURCES, LOW_BEFORE, windowNote };
}));
