// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Loaded into the stand-in app-server through FAKE_CODEX_EXTRA (test/fake-codex-app-server.js) for the window step
   lib/sketch-pages.js. For each turn/start it appends one JSON line ({ images: [url, …] }) to the file
   SKETCH_CODEX_INPUT names, with the url of each { type: 'image', url } input, which is how a picture the page
   attaches reaches Codex. */
const fs = require('fs');

function handle(method, params) {
  const file = process.env.SKETCH_CODEX_INPUT || '';
  if (method !== 'turn/start' || !file) return false;
  const images = (Array.isArray(params && params.input) ? params.input : []).filter((c) => c && c.type === 'image').map((c) => String(c.url || ''));
  try { fs.appendFileSync(file, `${JSON.stringify({ images })}\n`); } catch (_) { /* the step reads nothing then */ }
  return false;
}

module.exports = { handle };
