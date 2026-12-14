// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat pages ship copies of Agent Tower's shared files: the work plan plugin's Python, the page fragments and a few
 * host modules, because shared/ is not packed and the plugin is copied into the agent's folder as one directory. Each
 * copy here has to be the same as the file it is copied from; a change goes into that file, then is copied over.
 * The skills' SKILL.md files are filled in for OpenCode from templates and plan_agent.py is the chat's own, so neither
 * is listed.
 */
const fs = require('fs');
const path = require('path');

/* [copy, the file it is copied from], from the repository root. */
const COPIES = Object.freeze([
  ['chat/src/shared/files.js', 'src/files.js'],
  ['chat/src/shared/switch-record.js', 'src/switch-record.js'],
  ['chat/src/shared/source-ids.js', 'src/source-ids.js'],
  ['chat/src/shared/hook-settings.js', 'shared/host/hook-settings.js'],
  ['chat/src/shared/python-runtime.js', 'shared/host/python-runtime.js'],
  ['chat/src/shared/python-offer.js', 'shared/host/python-offer.js'],
  ['chat/src/shared/load-tabs.js', 'shared/host/load-tabs.js'],
  ['chat/src/shared/installed-copies.js', 'shared/host/installed-copies.js'],
  ['chat/src/shared/token-mode.js', 'src/token-mode.js'],
  ['chat/src/shared/notice-time.js', 'src/notice-time.js'],
  ['chat/opencode-plugin/agent-work-plan/hooks/plan_path.py', 'shared/plugin/hooks/plan_path.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/claude_data.py', 'shared/plugin/hooks/claude_data.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/switch_record.py', 'shared/plugin/hooks/switch_record.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/plan_common.py', 'shared/plugin/hooks/plan_common.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/plan-row.py', 'shared/plugin/hooks/plan-row.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/changes.py', 'shared/plugin/hooks/changes.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/inject-work-plan.py', 'shared/plugin/hooks/inject-work-plan.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/resume-work-plan.py', 'shared/plugin/hooks/resume-work-plan.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/tell-time-zone.py', 'shared/plugin/hooks/tell-time-zone.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/tell-reply-images.py', 'shared/plugin/hooks/tell-reply-images.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/nudge-work-plan.py', 'shared/plugin/hooks/nudge-work-plan.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/remind-work-plan.py', 'shared/plugin/hooks/remind-work-plan.py'],
  ['chat/src/shared/title-marks.js', 'src/title-marks.js'],
  ['chat/src/shared/envelope.js', 'src/envelope.js'],
  ['chat/src/shared/window-entries.js', 'shared/host/window-entries.js'],
  ['chat/src/shared/text-width.js', 'shared/host/text-width.js'],
  ['chat/media/plan-bar.js', 'shared/page/plan-bar.js'],
  ['chat/media/kit.js', 'shared/page/kit.js'],
  ['chat/src/shared/message-line.js', 'src/message-line.js'],
  ['chat/opencode-plugin/agent-work-plan/hooks/messaging.py', 'shared/plugin/hooks/messaging.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/tell-message-from.py', 'shared/plugin/hooks/tell-message-from.py'],
  ['chat/src/shared/supervisor-line.js', 'src/supervisor-line.js'],
  ['chat/opencode-plugin/agent-work-plan/hooks/supervisor_line.py', 'shared/plugin/hooks/supervisor_line.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/source_ids.py', 'shared/plugin/hooks/source_ids.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/supervising.py', 'shared/plugin/hooks/supervising.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/peeking.py', 'shared/plugin/hooks/peeking.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/steward_table.py', 'shared/plugin/claude/steward_table.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/agent_states.py', 'shared/plugin/claude/agent_states.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/proc_alive.py', 'shared/plugin/claude/proc_alive.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/steward.py', 'shared/plugin/claude/steward.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/skill-search.py', 'shared/plugin/hooks/skill-search.py'],
  ['chat/opencode-plugin/agent-work-plan/hooks/tell-skill-search.py', 'shared/plugin/hooks/tell-skill-search.py'],
  ['chat/opencode-plugin/agent-work-plan/vendor/skillfind/LICENSE.txt', 'shared/vendor/skillfind/LICENSE'],
  ['chat/opencode-plugin/agent-work-plan/vendor/skillfind/skillfind/__init__.py', 'shared/vendor/skillfind/skillfind/__init__.py'],
  ['chat/opencode-plugin/agent-work-plan/vendor/skillfind/skillfind/__main__.py', 'shared/vendor/skillfind/skillfind/__main__.py'],
  ['chat/opencode-plugin/agent-work-plan/vendor/skillfind/skillfind/cli.py', 'shared/vendor/skillfind/skillfind/cli.py'],
  ['chat/opencode-plugin/agent-work-plan/vendor/skillfind/skillfind/core.py', 'shared/vendor/skillfind/skillfind/core.py'],
  ['chat/opencode-plugin/agent-work-plan/vendor/skillfind/skillfind/frontmatter.py', 'shared/vendor/skillfind/skillfind/frontmatter.py'],
  ['chat/opencode-plugin/agent-work-plan/vendor/skillfind/skillfind/reader.py', 'shared/vendor/skillfind/skillfind/reader.py'],
  ['chat/opencode-plugin/agent-work-plan/vendor/skillfind/skillfind/store.py', 'shared/vendor/skillfind/skillfind/store.py'],
]);

module.exports = async ({ eq, root }) => {
  const differ = COPIES.filter(([copy, from]) => {
    try { return !fs.readFileSync(path.join(root, copy)).equals(fs.readFileSync(path.join(root, from))); } catch (_) { return true; }
  }).map(([copy, from]) => `${copy} (copy ${from} over it)`);
  eq(differ, [], `the chat's ${COPIES.length} copies of shared files match their originals`);
};

module.exports.COPIES = COPIES;
