// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower src/envelope.js; sync-shared.js copies it, so edit it there.

'use strict';
/* The mark of a reply not read yet: a bell, which a colour emoji font draws as a golden bell that stands out on a dark
   background and a light one alike, so every theme draws the same one. COLOUR and TEXT, the forms earlier builds drew
   in a dark and a light theme, are both the bell now. */
const BELL = '\u{1F514}';
const COLOUR = BELL;
const TEXT = BELL;

function envelope(_vscode) {
  return BELL;
}

function onEnvelopeChange(vscode, changed) {
  const on = vscode.window && vscode.window.onDidChangeActiveColorTheme;
  return typeof on === 'function' ? on(() => changed()) : { dispose() {} };
}

module.exports = { envelope, onEnvelopeChange, BELL, COLOUR, TEXT };
