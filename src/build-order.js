// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which of two builds of Agent Tower is newer, for the work plan plugin's copy (chat/src/claude-workplan) and the
 * conversation host's handover (agent-host/handoff.js). VS Code stamps every install into the manifest of the copy it
 * installs (__metadata.installedTimestamp): of two stamped builds the one installed later is newer, else the one of the
 * higher version. A build installed again is the user's choice, so the later install counts even when its version is
 * lower.
 */
const fs = require('fs');
const path = require('path');

/** The build of the extension at `root`: its version, and when VS Code installed it (0 when it was not installed by VS Code). */
function buildOrder(root) {
  let pkg = null;
  try { pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); } catch (_) { pkg = null; }
  const stamp = pkg && pkg.__metadata ? Number(pkg.__metadata.installedTimestamp) : 0;
  return { version: pkg && typeof pkg.version === 'string' ? pkg.version : '', installed: Number.isFinite(stamp) && stamp > 0 ? stamp : 0 };
}

/* -1, 0 or 1 as version `a` is lower than, the same as or higher than `b`, by their dotted numbers. */
function compareVersions(a, b) {
  const p = (v) => String(v || '').split(/[-+]/)[0].split('.').map((x) => Number.parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}

/** Whether build `a` ({ version, installed }) is newer than build `b`: installed later when VS Code stamped both, else of a higher version. */
function newerBuild(a, b) {
  if (!a || typeof a !== 'object') return false;
  const at = (x) => (x && Number.isFinite(x.installed) && x.installed > 0 ? x.installed : 0);
  if (at(a) && at(b)) return at(a) > at(b);
  return compareVersions(a.version, b && b.version) > 0;
}

module.exports = { buildOrder, compareVersions, newerBuild };
