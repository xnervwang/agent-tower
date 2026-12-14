// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
'use strict';
/*
 * Keeps tests off the real home folder. The chat pages take Claude Code's plans over, register plugins with the real
 * claude program and write the machine's switch record, all under the home folder, so a test that starts them with the
 * real one changes the user's setup. isolate() points HOME and every folder derived from it into a temporary folder;
 * snapshot() and changed() record and compare what the real home folder holds of Agent Tower's, so a run can say whether
 * it touched it. The real home folder is the account's (os.userInfo()), which no HOME a test sets moves.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const realHome = () => { try { return os.userInfo().homedir; } catch (_) { return ''; } };
/* Variables naming a folder a program keeps its state in; each is derived from HOME when unset. */
const FOLDERS = ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENT_WORK_PLAN_HOME', 'AGENT_TOWER_CHAT_HOME', 'AGENT_TOWER_SUPERVISORS',
  'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME', 'OPENCODE_CONFIG_DIR'];

const real = (p) => { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } };
const under = (p, dir) => { const r = real(p), d = real(dir); return r === d || r.startsWith(d + path.sep); };

/** Points HOME (and USERPROFILE) into a new temporary folder unless it is already a temporary one, and clears any of
    FOLDERS that names a place outside a temporary folder, so that it follows HOME. Returns the home folder in use. */
function isolate(env = process.env) {
  const tmp = os.tmpdir();
  const home = realHome();
  if (!env.HOME || !under(env.HOME, tmp) || (home && under(env.HOME, home))) {
    const made = fs.mkdtempSync(path.join(tmp, 'agent-tower-test-home-'));
    env.HOME = env.USERPROFILE = made;
  }
  for (const k of FOLDERS) if (env[k] && (!under(env[k], tmp) || (home && under(env[k], home)))) delete env[k];
  return env.HOME;
}

/* What the real home folder holds that Agent Tower or its tests write: every file under ~/.agent-tower with its size and
   time, and the work plan plugins' entries in Claude Code's settings and record of installed plugins. */
function snapshot() {
  const home = realHome();
  if (!home) return null;
  const files = {};
  const walk = (dir, rel) => {
    let names;
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
    for (const d of names) {
      const r = rel ? `${rel}/${d.name}` : d.name;
      if (d.isDirectory()) walk(path.join(dir, d.name), r);
      else { try { const s = fs.statSync(path.join(dir, d.name)); files[r] = `${s.size}:${s.mtimeMs}`; } catch (_) { /* gone */ } }
    }
  };
  walk(path.join(home, '.agent-tower'), '');
  const json = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
  const ours = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => /agent-work-plan|agent-tower/.test(k)));
  const settings = json(path.join(home, '.claude', 'settings.json')) || {};
  const installed = json(path.join(home, '.claude', 'plugins', 'installed_plugins.json')) || {};
  return JSON.stringify({ files, enabled: ours(settings.enabledPlugins), markets: ours(settings.extraKnownMarketplaces),
    installed: Object.keys(ours(installed.plugins)) });
}

/** The parts of `before` (a snapshot()) that differ now, as a short text; '' when nothing changed. */
function changed(before) {
  if (before === null) return '';
  const now = snapshot();
  if (now === before) return '';
  const a = JSON.parse(before), b = JSON.parse(now);
  const out = [];
  for (const k of new Set([...Object.keys(a.files), ...Object.keys(b.files)])) if (a.files[k] !== b.files[k]) out.push(`~/.agent-tower/${k}`);
  for (const k of ['enabled', 'markets', 'installed']) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(`Claude Code's ${k} plugins entries`);
  return out.slice(0, 12).join(', ') + (out.length > 12 ? `, and ${out.length - 12} more` : '');
}

module.exports = { isolate, snapshot, changed, realHome };
