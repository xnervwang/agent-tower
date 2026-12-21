// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Whether the work plan runs in Antigravity, as checked before an Antigravity source lists 'supervise' or gives a plan's
 * path, by a window (src/host/antigravity-work-plan.js planOn) and by the conversation host (src/agent-host/checks.js).
 * A window takes the plugin's settings values from its own settings; the conversation host, which reads no settings,
 * from the config.json a window writes for the hooks (valuesIn). Their `enabled` false or `unloaded` true turns the plan
 * off. The plugin counts as loaded while Agent Tower's copy is in Antigravity's plugins folder and Antigravity loads it
 * (src/engines/antigravity/plugin.js held, which reads only that copy, since the conversation host's copy of the build
 * has none of the plugin's files).
 *
 *   createAntigravityPlanOn({ home, now, everyMs })
 *     on(values)   whether `values` keep the plan on; null values (none written yet) count as the defaults, on
 *     loaded()     whether Antigravity holds and loads Agent Tower's copy, looked at again at most every `everyMs`,
 *                  since the core reads a source's features often
 *     again()      has the next loaded() look again, as after the plugin is installed
 *   valuesIn(home) the values in that config.json, or null
 */
const fs = require('fs');
const path = require('path');
const plugin = require('./engines/antigravity/plugin');

const SEEN_MS = 2000;

function valuesIn(home) {
  try {
    const v = JSON.parse(fs.readFileSync(path.join(plugin.planDir(home), 'config.json'), 'utf8'));
    return v && typeof v === 'object' ? v : null;
  } catch (_) { return null; }
}

function createAntigravityPlanOn({ home = () => plugin.homeIn(process.env), now = Date.now, everyMs = SEEN_MS } = {}) {
  let seen = { at: -Infinity, on: false };
  return {
    on: (values) => !values || (values.enabled !== false && values.unloaded !== true),
    loaded() {
      const t = now();
      if (t - seen.at < everyMs) return seen.on;
      let on = false;
      try { on = plugin.held({ home: home() }).loaded; } catch (_) { on = false; }
      seen = { at: t, on };
      return on;
    },
    again() { seen = { at: -Infinity, on: seen.on }; },
  };
}

module.exports = { createAntigravityPlanOn, valuesIn, SEEN_MS };
