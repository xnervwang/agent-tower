// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Python environments of the windows' workspace folders, for the programs the engine starts. Claude Code's panel
 * asks the Python extension for the environment of the workspace's first folder and, when it is a virtual environment
 * or a Conda one, starts its program with it activated (launch.js pythonActivated). Only a window can ask the Python
 * extension, so a window reports what it found through the engine's setPythonEnvironments([{ folder, sysPrefix }]);
 * a sysPrefix of '' says the folder has none. A conversation in one of the folders, or below one, starts with the
 * environment of the deepest of them; what a window reports applies to the starts after it.
 */
const path = require('path');

const MAX = 200;

const norm = (p) => path.resolve(String(p));
const within = (child, parent) => {
  const r = path.relative(parent, child);
  return r === '' || (!!r && !r.startsWith('..') && !path.isAbsolute(r));
};

function createPythonEnvironments() {
  const byFolder = new Map();
  return {
    /* Takes a window's report: [{ folder, sysPrefix }], absolute paths. Returns how many folders it named. */
    set(list) {
      let n = 0;
      for (const e of Array.isArray(list) ? list : []) {
        if (!e || typeof e.folder !== 'string' || !path.isAbsolute(e.folder)) continue;
        const prefix = typeof e.sysPrefix === 'string' && path.isAbsolute(e.sysPrefix) ? e.sysPrefix : '';
        byFolder.delete(norm(e.folder));
        if (prefix) byFolder.set(norm(e.folder), prefix);
        n++;
      }
      while (byFolder.size > MAX) byFolder.delete(byFolder.keys().next().value);
      return n;
    },
    /* The sysPrefix of the environment a conversation in `cwd` starts with, or ''. */
    forFolder(cwd) {
      if (typeof cwd !== 'string' || !cwd) return '';
      const at = norm(cwd);
      let best = '';
      for (const f of byFolder.keys()) if (within(at, f) && f.length > best.length) best = f;
      return best ? byFolder.get(best) : '';
    },
  };
}

module.exports = { createPythonEnvironments };
