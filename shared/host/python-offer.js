// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/host/python-offer.js; sync-shared.js copies it, so edit it there.

'use strict';
/** `fn` wrapped so that a call made while an earlier one runs gets the earlier one's promise. The OpenCode download
    (chat/src/host/opencode-download.js) runs its fetch through it. */
function single(fn) {
  let running = null;
  return (...args) => running || (running = Promise.resolve().then(() => fn(...args)).finally(() => { running = null; }));
}

module.exports = { single };
