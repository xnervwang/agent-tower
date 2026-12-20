// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * hook(name) for a check that runs a piece of chat.js's page on its own, as the page has it: on a page in Codex's look
 * the function the page part media/codex-chat.js makes from the names the check gives the piece (`names`, read when a
 * hook is first asked for, so they may be filled in after this is made), on any other page none. Null for a name the
 * part has no function for.
 */
const CodexChat = require('../../media/codex-chat.js');

function pageHook(names) {
  let part = null;
  return (name) => {
    const look = names.LOOK || (names.AGENT === 'Codex' ? 'codex' : 'panel');
    if (look !== 'codex') return null;
    if (!part) part = CodexChat.create({ P: require('../../media/chat.js'), ...names, LOOK: look });
    return typeof part[name] === 'function' ? part[name] : null;
  };
}

module.exports = { pageHook };
