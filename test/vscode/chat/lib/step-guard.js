// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Keeps one step of the chat window test (run.js) that throws from ending the run: the run() of every module in lib/
 * is wrapped, once, so that what it throws is handed to `onThrow` (which counts it as a failed check of the step under
 * way and saves a picture) and the run goes on to the steps after it. Only a window that is gone (`gone()`) lets the
 * error through, since every step after would fail the same way. The module objects are those require() keeps, so a
 * step that requires its module afterwards gets the wrapped run().
 */
const fs = require('fs');
const path = require('path');

const GUARDED = Symbol('step-guard');

/* `fn` wrapped: its result, or, when it throws while `gone()` is false, undefined after `onThrow(error)`. */
function guarded(fn, { onThrow, gone }) {
  if (fn[GUARDED]) return fn;
  const wrapped = async function (...args) {
    try {
      return await fn.apply(this, args);
    } catch (e) {
      if (gone()) throw e;
      await onThrow(e);
      return undefined;
    }
  };
  wrapped[GUARDED] = true;
  return wrapped;
}

/* Wraps the run() of each module in `dir` (guarded()), and gives the names of the modules it wrapped. A module that
   does not load is left for its step to require, which fails there as it would have. */
function guardSteps(dir, opts) {
  const names = [];
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js')).sort()) {
    let mod;
    try { mod = require(path.join(dir, name)); } catch (_) { continue; }
    if (!mod || typeof mod.run !== 'function') continue;
    mod.run = guarded(mod.run, opts);
    names.push(name.slice(0, -3));
  }
  return names;
}

module.exports = { guarded, guardSteps };
