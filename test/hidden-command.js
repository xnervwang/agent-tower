// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A command with characters in it that would not show as what they are, which the stand-in agents ask to run
 * (test/fake-agy.js `hidden`, test/fake-codex-app-server.js "approve hidden") and the window test of a request card
 * reads back (test/vscode/chat/lib/hidden-command-card.js): a right-to-left override, a zero width space, an escape and
 * a bell. COMMAND is the command as it runs, SHOWN as a request card shows it, each of those characters written as
 * «U+XXXX» (chat/media/command-odd.js visible), and CODES the four escapes in order. The characters are written by their
 * code points, so that none of them is in this file as it is.
 */
const c = (cp) => String.fromCodePoint(cp);
const code = (cp) => `\u{ab}U+${cp.toString(16).toUpperCase().padStart(4, '0')}\u{bb}`;
const HIDDEN = Object.freeze([0x202e, 0x200b, 0x1b, 0x07]);
const of = (w) => `printf 'ab${w(0x202e)}cd' && echo al${w(0x200b)}pha && printf '${w(0x1b)}[31mred${w(0x07)}'`;

module.exports = Object.freeze({ COMMAND: of(c), SHOWN: of(code), CODES: Object.freeze(HIDDEN.map(code)), HIDDEN });
