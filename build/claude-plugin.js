// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Makes the work plan plugin for Claude Code that the chat pages install (chat/claude-plugin/agent-work-plan) from
 * Agent Tower's shared files. The scripts and the vendored skillfind are copied as they are. Each skill's SKILL.md is
 * rendered from its template with Claude Code's fill (shared/build/sync-shared.js render), and the data folder Claude
 * Code Plus's plugin gets is named in it as the one Agent Tower's plugin gets. The supervisor skill is left out until
 * Agent Tower carries out a supervisor's requests. hooks.json, plugin-host.json and the two manifests are the plugin's
 * own and are not made here: hooks.json names every hook through gated.py, which runs it only while the machine's switch
 * record gives Agent Tower the claude part.
 *
 *   node build/claude-plugin.js           write the made files
 *   node build/claude-plugin.js --check   exit 1 if a made file differs from what would be written
 */
const fs = require('fs');
const path = require('path');
const { render } = require('../shared/build/sync-shared');

const PLUGIN = 'chat/claude-plugin/agent-work-plan';
const CC_PLUS_DATA = 'agent-work-plan-claude-code-plus';
const DATA = 'agent-work-plan-agent-tower';

const HOOKS = ['plan_path.py', 'claude_data.py', 'source_ids.py', 'plan_common.py', 'plan-row.py', 'retitle.py', 'messaging.py',
  'message.py', 'changes.py', 'inject-work-plan.py', 'resume-work-plan.py', 'tell-time-zone.py', 'tell-reply-images.py',
  'tell-message-from.py', 'nudge-work-plan.py', 'remind-work-plan.py', 'hook_runner.py', 'supervisor_line.py', 'supervising.py',
  'peeking.py', 'skill-search.py', 'tell-skill-search.py', 'switch_record.py'];
const CLAUDE = ['plan_agent.py', 'steward-relay.py', 'steward.py', 'steward-peek.py', 'steward_table.py', 'steward-send-guard.py',
  'proc_alive.py', 'agent_states.py', 'guard-work-plan.py', 'record-background.py', 'refresh-work-plan.py', 'run-event.py',
  'skill-list.py', 'gated.py'];
const SKILLS = ['maintain', 'retitle', 'messages', 'skill-search'];
const VENDOR = ['skillfind/__init__.py', 'skillfind/__main__.py', 'skillfind/cli.py', 'skillfind/core.py', 'skillfind/frontmatter.py',
  'skillfind/reader.py', 'skillfind/store.py'];

/* { path, from, fill? } from the repository root. */
const FILES = Object.freeze([
  ...HOOKS.map((f) => ({ path: `${PLUGIN}/hooks/${f}`, from: `shared/plugin/hooks/${f}` })),
  ...CLAUDE.map((f) => ({ path: `${PLUGIN}/hooks/${f}`, from: `shared/plugin/claude/${f}` })),
  ...SKILLS.map((s) => ({ path: `${PLUGIN}/skills/${s}/SKILL.md`, from: `shared/plugin/skills/${s}/SKILL.md`, fill: `shared/plugin/claude/${s}-skill.txt` })),
  ...VENDOR.map((f) => ({ path: `${PLUGIN}/vendor/skillfind/${f}`, from: `shared/vendor/skillfind/${f}` })),
  { path: `${PLUGIN}/vendor/skillfind/LICENSE.txt`, from: 'shared/vendor/skillfind/LICENSE' },
].map((f) => Object.freeze(f)));

/** What the file at `f.path` should hold. */
function made(root, f) {
  if (!f.fill) return fs.readFileSync(path.join(root, f.from));
  const text = render(fs.readFileSync(path.join(root, f.from), 'utf8'), fs.readFileSync(path.join(root, f.fill), 'utf8'));
  return Buffer.from(text.split(CC_PLUS_DATA).join(DATA));
}

/** The made files that differ from what would be written, or are missing. */
function check(root) {
  return FILES.filter((f) => {
    try { return !fs.readFileSync(path.join(root, f.path)).equals(made(root, f)); } catch (_) { return true; }
  }).map((f) => f.path);
}

function write(root) {
  const changed = [];
  for (const f of FILES) {
    const to = path.join(root, f.path);
    const data = made(root, f);
    let same = false;
    try { same = fs.readFileSync(to).equals(data); } catch (_) { /* not there yet */ }
    if (same) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, data);
    fs.chmodSync(to, fs.statSync(path.join(root, f.from)).mode & 0o777);
    changed.push(f.path);
  }
  return changed;
}

module.exports = { PLUGIN, DATA, CC_PLUS_DATA, FILES, made, check, write };

if (require.main === module) {
  const root = path.join(__dirname, '..');
  if (process.argv.includes('--check')) {
    const off = check(root);
    for (const p of off) console.log(`differs: ${p} (run node build/claude-plugin.js)`);
    process.exit(off.length ? 1 : 0);
  }
  const changed = write(root);
  console.log(changed.length ? `wrote ${changed.join(', ')}` : 'every file already matched');
}
