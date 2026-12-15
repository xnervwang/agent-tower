// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the work plan runs in Codex, as Codex Plus counts it before its source lists 'supervise' and 'setModel' or
 * gives a plan's path. A window takes the plugin's settings values from its own settings (src/engines/codex/plugin.js
 * settingsValues); the conversation host, which reads no settings, from the config.json a window writes for the hooks
 * (valuesIn). Their `enabled` false or `unloaded` true turns the plan off.
 *
 *   createCodexPlanOn({ home, now, everyMs })
 *     on(values)   whether `values` keep the plan on; null values (none written yet) count as the defaults, on
 *     loaded()     whether Codex has a version of the plugin installed, looked at again at most every `everyMs`,
 *                  since the core reads a source's features often
 *     again()      has the next loaded() look again, as after the plugin is installed
 *   valuesIn(home) the values in that config.json, or null
 */
const fs = require('fs');
const path = require('path');
const names = require('./engines/codex/plugin-names');

/* Reading the plugin's cache folder is cheap; a plugin just installed counts within this. */
const SEEN_MS = 2000;

function valuesIn(home) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(names.planDir(home), 'config.json'), 'utf8'));
    return v && typeof v === 'object' ? v : null;
  } catch (_) { return null; }
}

function createCodexPlanOn({ home = () => names.codexHomeIn(process.env), now = Date.now, everyMs = SEEN_MS } = {}) {
  let seen = { at: -Infinity, on: false };
  return {
    on: (values) => !values || (values.enabled !== false && values.unloaded !== true),
    loaded() {
      const t = now();
      if (t - seen.at < everyMs) return seen.on;
      let on = false;
      try {
        const cache = names.cacheDir(home());
        on = fs.readdirSync(cache).some((v) => fs.existsSync(path.join(cache, v, '.codex-plugin')));
      } catch (_) { on = false; }
      seen = { at: t, on };
      return on;
    },
    again() { seen = { at: -Infinity, on: seen.on }; },
  };
}

module.exports = { createCodexPlanOn, valuesIn, SEEN_MS };
