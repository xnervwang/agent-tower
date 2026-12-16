// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ground of a Claude Code or OpenCode page when the theme's editor or side bar background is on the other side of
 * the theme's kind (a dark theme with a light side bar, say), as the Claude Code panel's new look works it out. The
 * tests require this file; the page loads it as window.PageGround, first of its scripts, and it starts itself there on
 * any page but Codex's, which follows Codex's own panel.
 *
 * - sideOf: how far a background is on its kind's side, as the logarithm of (its relative luminance + 0.05) over
 *   (DARK_GROUND + 0.05), positive under DARK_GROUND in a dark theme and over it in a light one; NaN for a background
 *   that is not opaque or cannot be read.
 * - groundOf: in a dark or a light theme (not a high contrast one), when one of the two backgrounds is on the kind's
 *   side and the other is not, the ground is the one that is: 'editor' or 'side-bar'. When both are on the other side
 *   by more than BOTH, the ground is 'both'. Otherwise there is none.
 * - follow: sets the ground on the body as data-ground, or takes it away; with 'both' the body has the other kind's
 *   class in place of its own (vscode-light for vscode-dark and back), so that the page's rules for the other kind draw
 *   it, and gets its own back once the ground is another. It does so when it starts and each time VS Code sets the
 *   theme on the body (data-vscode-theme-id, data-vscode-theme-kind), which VS Code does on every change of the
 *   theme's colours. The backgrounds are those VS Code sets on the document's root.
 * - media/chat.css draws a page that has a ground.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.PageGround = api;
    const doc = root.document;
    if (doc && doc.body && doc.body.dataset.agent !== 'Codex') api.follow(doc, root.MutationObserver);
  }
}(typeof self !== 'undefined' ? self : this, () => {
  const DARK_GROUND = 0.18;
  const BOTH = Math.LN2;
  const KINDS = /^vscode-(dark|light)$/;

  /* The channels of colour `text` from 0 to 1, its alpha fourth if it has one, read as the panel reads a theme's
     colour: in hex, from the numbers of an rgb() or rgba(), or transparent. */
  function channelsOf(text) {
    const s = String(text == null ? '' : text).trim();
    if (s === 'transparent') return [0, 0, 0, 0];
    const hex = /^#(.*)/.exec(s);
    if (hex) return (hex[1].match(hex[1].length > 4 ? /../g : /./g) || []).map((h) => parseInt(h.padEnd(2, h), 16) / 255);
    return (s.match(/[\d.]+/g) || []).map((n, i) => Number(n) / (i < 3 ? 255 : 1));
  }
  const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  /* The relative luminance of colour `text`; NaN when it is not opaque or not read. */
  function luminanceOf(text) {
    const c = channelsOf(text);
    const alpha = c.length > 3 ? c[3] : 1;
    if (alpha < 1) return NaN;
    const [r, g, b] = [0, 1, 2].map((i) => c[i] * alpha);
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  }
  /* How far background `bg` is on the side of theme kind `kind` (a body's data-vscode-theme-kind). */
  function sideOf(bg, kind) {
    const away = Math.log((luminanceOf(bg) + 0.05) / (DARK_GROUND + 0.05));
    return kind === 'vscode-light' ? away : -away;
  }
  /* The ground of a page in theme kind `kind` with backgrounds `editor` and `sideBar`: 'editor', 'side-bar', 'both'
     or null. */
  function groundOf({ editor, sideBar, kind }) {
    if (!KINDS.test(kind || '')) return null;
    const e = sideOf(editor, kind);
    const s = sideOf(sideBar, kind);
    if (Math.max(e, s) < -BOTH) return 'both';
    if (e * s < 0) return e > 0 ? 'editor' : 'side-bar';
    return null;
  }

  /* Follows the ground of document `doc`'s page (`Observer`, a MutationObserver, watches the body for the theme). */
  function follow(doc, Observer) {
    const body = doc && doc.body;
    if (!body) return null;
    const rootStyle = doc.documentElement && doc.documentElement.style;
    const read = (name) => (rootStyle && typeof rootStyle.getPropertyValue === 'function' ? rootStyle.getPropertyValue(name) : '');
    let traded = false;
    const apply = () => {
      const kind = body.dataset.vscodeThemeKind || '';
      const ground = groundOf({ editor: read('--vscode-editor-background'), sideBar: read('--vscode-sideBar-background'), kind });
      if (ground) body.dataset.ground = ground;
      else delete body.dataset.ground;
      if (ground === 'both') {
        body.classList.toggle('vscode-dark', kind === 'vscode-light');
        body.classList.toggle('vscode-light', kind === 'vscode-dark');
        traded = true;
      } else if (traded) {
        body.classList.toggle('vscode-dark', kind === 'vscode-dark');
        body.classList.toggle('vscode-light', kind === 'vscode-light');
        traded = false;
      }
    };
    apply();
    let watch = null;
    if (typeof Observer === 'function') {
      watch = new Observer(apply);
      watch.observe(body, { attributes: true, attributeFilter: ['data-vscode-theme-id', 'data-vscode-theme-kind'] });
    }
    return { ground: () => body.dataset.ground || null, stop: () => { if (watch) watch.disconnect(); } };
  }

  return { DARK_GROUND, BOTH, channelsOf, luminanceOf, sideOf, groundOf, follow };
}));
