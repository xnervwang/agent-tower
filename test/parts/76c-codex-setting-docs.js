// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Codex settings' descriptions and the handbook say about Codex conversations, against what the code does:
 * which detached work ends in a notice, where wake-ups go and when they pause, expire and show, how leaving Interface
 * features reaches open conversations, the time-zone note beside the page's own, the context ring's work plan line,
 * and what a failed removal of the plugin leaves in Codex's folder.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const props = pkg.contributes.configuration.properties;
  const doc = (name) => fs.readFileSync(path.join(root, 'docs', name), 'utf8');
  const rowOf = (text, start) => text.split('\n').find((l) => l.startsWith(start)) || '';
  /* The body of the section under `heading`, up to the next heading. */
  const sectionOf = (text, heading) => {
    const lines = text.split('\n');
    const at = lines.indexOf(heading);
    if (at < 0) return '';
    const rest = lines.slice(at + 1);
    const end = rest.findIndex((l) => /^#/.test(l));
    return (end < 0 ? rest : rest.slice(0, end)).join('\n');
  };

  {
    const said = props['agentTower.chat.codex.detachedEndNotices'].markdownDescription;
    eq([/codex exec/.test(said), /claude --bg` session it started finishes, fails, stops, dies or waits for an answer/.test(said), /waits up to a day/.test(said),
      /while the conversation is closed is not told when you open it again/.test(said)],
    [false, true, false, true], 'the notice setting names what the engine tells of: a detached command and a claude --bg session, not a codex exec, and nothing that happened while the conversation was closed');
    const row = rowOf(doc('token-costs.md'), '| Detached-command notices (Codex conversations) |');
    eq(/claude --bg/.test(row), true, 'and so does the token chapter\'s row');
    eq([/open in this window/.test(said), /#agentTower\.chat\.runInBackground#/.test(said), /Used only while `#agentTower\.tokenMode#` is Custom\.$/.test(said)],
      [false, true, true], 'it tells the conversations Agent Tower has open, in a window or in the background process, and only in Custom');
  }

  {
    const said = props['agentTower.chat.codex.wakeUps'].markdownDescription;
    eq(['set_wakeup', 'seven days', '**Agent Tower: Show Status**', 'pauses until another turn starts', '#agentTower.chat.runInBackground#']
      .filter((w) => !said.includes(w)), [], 'the wake-up setting says how they are set, that a stopped one waits for a turn, that they expire and where they are listed');
    eq([/a VS Code window shows it/.test(said), /pause until a window shows it again/.test(said), /stays open in the background process/.test(said),
      /Used only while `#agentTower\.tokenMode#` is Custom\.$/.test(said)], [true, true, false, true],
      'and sends them only to a conversation a window shows, the background process keeping it or not, as Codex\'s engine does');
    const row = rowOf(doc('token-costs.md'), '| Wake-ups (Codex conversations) |');
    eq(/while a VS Code window shows the conversation/.test(row), true, 'the token chapter\'s wake-up row says the same');
  }

  {
    const budget = props['agentTower.chat.codex.skillsListBudget'].markdownDescription;
    const skills = props['agentTower.chat.codex.disabledSkills'].markdownDescription;
    eq([/is not changed/.test(budget), /is not changed/.test(skills), /`skills\.max_context_tokens`/.test(budget), /`\[\[skills\.config\]\]` entry with `enabled = false`/.test(skills)],
      [false, false, true, true], 'the two skill settings say they are written into Codex\'s config.toml, as the engine writes them');
    const table = doc('codex.md');
    eq([/config\.toml/.test(rowOf(table, '| `agentTower.chat.codex.skillsListBudget` |')), /config\.toml/.test(rowOf(table, '| `agentTower.chat.codex.disabledSkills` |')),
      /Put both settings back to their defaults before you uninstall/.test(rowOf(doc('uninstall.md'), '| `$CODEX_HOME/config.toml` |'))], [true, true, true],
      'the Codex chapter\'s rows say so too, and the uninstall chapter says what stays in config.toml and how to have it taken out');
  }

  {
    const costs = doc('token-costs.md');
    const zone = rowOf(costs, '| Time-zone note | Your time zone');
    eq(/Codex/.test(zone) && /page/.test(zone), true, 'the time-zone row says that in Codex the note waits for no page to have sent the zone');
  }

  {
    const costs = doc('token-costs.md');
    const when = (/^## When a change applies$([\s\S]*?)(?=^## )/m.exec(costs) || [])[1] || '';
    const unloaded = when.split(/\n\n/).find((p) => /^Interface features/.test(p.trim())) || '';
    eq([/Codex/.test(unloaded), /already (?:had )?open/.test(unloaded), (unloaded.match(/next message/g) || []).length >= 2, /until Codex starts a new conversation/.test(when)],
      [true, true, true, false],
      'in Codex conversations already open, switching to Interface features and away from it both apply from the next message (the hooks read the settings Agent Tower rewrites on each switch)');
  }

  {
    const row = rowOf(doc('skill-search.md'), "| Codex in Agent Tower's [chat pages](chat.md) |");
    eq([/after its first turn/.test(row), /before its first turn/.test(row), /once a minute/.test(row)], [false, true, true],
      'the skill search chapter says a Codex conversation\'s skill list is written before its first turn and looked at again each minute');
  }

  {
    const ring = sectionOf(doc('codex.md'), '### The context ring');
    eq(/work plan/.test(ring) && /since the last compaction/.test(ring), true, 'the context ring\'s hover is said to give what the work plan added since the last compaction');
  }

  {
    const un = doc('uninstall.md');
    eq(['plugins/cache/agent-tower/agent-work-plan/', '[marketplaces.agent-tower]', '[plugins."agent-work-plan@agent-tower"]', '`agent-work-plan@agent-tower:`']
      .filter((w) => !un.includes(w)), [], 'the uninstall chapter names what a failed removal leaves in Codex\'s folder, as the engine names it');
    eq([un.includes('`$CODEX_HOME/agent-work-plan-plans-<time>/`'), un.includes('`~/.agent-tower/backup/plans-<time>/codex/`')], [true, false],
      'and that the plans are copied into CODEX_HOME before the plugin is removed, where the engine copies them');
    const names = require(path.join(root, 'src', 'engines', 'codex', 'plugin-names.js'));
    eq([names.MARKETPLACE, names.PLUGIN, names.PLUGIN_ID, names.DATA_DIR], ['agent-tower', 'agent-work-plan', 'agent-work-plan@agent-tower', 'agent-work-plan-agent-tower'],
      'those are the names the engine installs the plugin under');
  }
};
