// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* For the stand-in app-server (test/fake-codex-app-server.js FAKE_CODEX_EXTRA), for the window step lib/sketch-pages.js:
   each turn/start's image inputs, as Codex receives a picture the page attaches ({ type: 'image', url }), written to
   the file SKETCH_CODEX_INPUT names, one JSON line a turn ({ images: [url, …] }). It answers nothing itself, so the turn
   goes on as the stand-in plays it. */
const fs = require('fs');

function handle(method, params) {
  const file = process.env.SKETCH_CODEX_INPUT || '';
  if (method !== 'turn/start' || !file) return false;
  const images = (Array.isArray(params && params.input) ? params.input : []).filter((c) => c && c.type === 'image').map((c) => String(c.url || ''));
  try { fs.appendFileSync(file, `${JSON.stringify({ images })}\n`); } catch (_) { /* the step reads nothing then */ }
  return false;
}

module.exports = { handle };
