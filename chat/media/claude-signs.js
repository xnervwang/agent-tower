// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The marks a Claude Code or OpenCode page draws as the Claude Code panel's new look draws its marks, in lines rather
 * than the icon font's glyphs: the close button's cross, which every dialog's head has (Export session, Status and the
 * other dialogs of claude-extras.js, Slash commands, Context usage, Claude in Chrome), and the check before Export
 * session's "Copied to clipboard", and the chevron after a menu row that opens a dialog (the Output styles menu's
 * Build a custom style). Each is a path in a 16-unit square; claude-look.css sizes, strokes and colours them
 * (.cl-sign). The page loads it as window.ClaudeSigns before the files that draw them; the tests require it.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeSigns = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SIGNS = Object.freeze({
    check: 'M2.625 8 6.75 12.375 13.375 3.625',
    chevron: 'M6 4 10 8 6 12',
    close: 'M3.625 3.625 12.375 12.375M12.375 3.625 3.625 12.375',
  });
  const SVG_NS = 'http://www.w3.org/2000/svg';
  /* The mark `name` as an <svg class="cl-sign cl-sign-<name>">, hidden from a screen reader: what holds it says what it
     is (a close button's own name is Close). */
  function sign(name) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', `cl-sign cl-sign-${name}`);
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS(SVG_NS, 'path');
    line.setAttribute('d', SIGNS[name]);
    svg.append(line);
    return svg;
  }
  return { SIGNS, sign };
}));
