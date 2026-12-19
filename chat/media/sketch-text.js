// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Sketch editor's text, laid out and edited where it is drawn: the editor loads this file with its others the first
 * time Sketch opens (chat/src/ui/page-files.js SKETCH). The editor has no text tool yet, so it holds only the range of
 * text sizes Codex's Sketch has, which the width slider takes for text.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatSketchText = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SIZE = Object.freeze({ min: 8, max: 128, size: 24 });
  return { SIZE };
}));
