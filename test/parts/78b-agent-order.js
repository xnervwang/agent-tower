// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Wherever Agent Tower names its three agents side by side, the order is Claude Code, Codex, OpenCode: the values of
 * agentTower.chat.engine after auto and their descriptions, the New ... Conversation commands and the time-zone
 * settings in package.json (the order the extension's details list them in), the agents named by the switches in the
 * token mode's hover, and every list of the three in the README, the handbook, the walkthrough and package.json's
 * descriptions, in any of these forms: "A, B and C" (or "or"); the three New commands, time-zone settings, engine
 * values or replaced extensions named one after another; "x for A, y for B, z for C"; a paragraph whose sentences start
 * with the three agents in turn; or three consecutive bullets or table rows that each start with one agent. A sentence
 * that sets one agent against the other two ("In OpenCode and Codex, ...; in Claude Code, ...") is not a list and is
 * not read.
 */
const fs = require('fs');
const path = require('path');

const WANT = ['claude', 'codex', 'opencode'];
/* agentTower.chat.engine's values after auto: the order auto looks for the programs in, OpenCode last as it starts when
   none is there (chat/src/host/new-engine.js ORDER). */
const ENGINE_VALUES = ['claude', 'codex', 'antigravity', 'opencode'];
const kindOf = (name) => (/claude/i.test(name) ? 'claude' : /codex/i.test(name) ? 'codex' : /antigravity/i.test(name) ? 'antigravity' : 'opencode');
const AGENT = '(Claude Code|Codex|OpenCode)';
/* The list forms above, as regular expressions over one line of text. */
const LISTS = [
  new RegExp(`(?<![\\w-])${AGENT}, ${AGENT},? (?:and|or) ${AGENT}(?![\\w-])`, 'g'),
  /New (Claude Code|Codex|OpenCode) Conversation[^|]*?New (Claude Code|Codex|OpenCode) Conversation[^|]*?New (Claude Code|Codex|OpenCode) Conversation/g,
  /tell(Claude|Codex|OpenCode)YourTimeZone`?,? (?:or )?`?(?:agentTower\.chat\.)?tell(Claude|Codex|OpenCode)YourTimeZone`?,? (?:or )?`?(?:agentTower\.chat\.)?tell(Claude|Codex|OpenCode)YourTimeZone/g,
  /`auto`, `(claude|codex|opencode)`, `(claude|codex|opencode)`,? (?:or )?`(claude|codex|opencode)`/g,
  /(Claude Code Plus|Codex Plus|OpenCode Agent Plus), (Claude Code Plus|Codex Plus|OpenCode Agent Plus),? (?:and |or )?(Claude Code Plus|Codex Plus|OpenCode Agent Plus)/g,
  new RegExp(`for ${AGENT}, \\S+ for ${AGENT}, \\S+ for ${AGENT}(?![\\w-])`, 'g'),
];
/* OPENS finds an agent that starts a sentence in a paragraph; HEAD, one that starts a bullet or a table row. */
const OPENS = new RegExp(`(?:^|[.!?] )${AGENT}(?![\\w-])`, 'g');
const HEAD = /^(?:- |\| )(?:\*\*|`)?(?:New |agentTower\.chat\.tell)?(Claude Code|Claude|Codex|OpenCode)(?:YourTimeZone|(?![\w-]))/;

/* The lists in `text` whose agents are not in WANT's order, each as "file:line: the list". */
function misordered(file, text) {
  const out = [];
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    for (const re of LISTS) {
      for (const m of line.matchAll(re)) {
        if (m.slice(1, 4).map(kindOf).join() !== WANT.join()) out.push(`${file}:${i + 1}: ${m[0]}`);
      }
    }
    const opens = [...new Set([...line.matchAll(OPENS)].map((m) => kindOf(m[1])))];
    if (opens.length === 3 && opens.join() !== WANT.join()) out.push(`${file}:${i + 1}: sentences start with ${opens.join(', ')}`);
    const heads = lines.slice(i, i + 3).map((l) => { const m = HEAD.exec(l); return m ? kindOf(m[1]) : ''; });
    if (new Set(heads).size === 3 && heads.every(Boolean) && heads.join() !== WANT.join()) out.push(`${file}:${i + 1}: rows start with ${heads.join(', ')}`);
  });
  return out;
}

module.exports = async ({ eq, root }) => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const props = pkg.contributes.configuration.properties;
  const engine = props['agentTower.chat.engine'];
  eq(engine.enum, ['auto', ...ENGINE_VALUES], 'agentTower.chat.engine offers auto first, then Claude Code, Codex, Antigravity and OpenCode');
  eq(engine.enumDescriptions.slice(1).map((d) => kindOf(d.split(/[ :,]/)[0])), ENGINE_VALUES,
    'and each value\'s description is beside its value');
  eq(require(path.join(root, 'chat', 'src', 'host', 'new-engine.js')).ORDER, ENGINE_VALUES, 'auto looks for the programs in that order');
  const commands = pkg.contributes.commands.map((c) => c.command);
  const news = ['agentTower.chat.newClaudeConversation', 'agentTower.chat.newCodexConversation', 'agentTower.chat.newOpenCodeConversation'];
  eq(news.map((c) => commands.indexOf(c)).every((n, i, all) => n >= 0 && (i === 0 || n > all[i - 1])), true,
    'package.json lists the three New ... Conversation commands in that order');
  const keys = Object.keys(props);
  /* One time-zone setting for each agent, in the order of agentTower.chat.engine's values. */
  const zones = ['agentTower.chat.tellClaudeYourTimeZone', 'agentTower.chat.tellCodexYourTimeZone', 'agentTower.chat.tellAntigravityYourTimeZone',
    'agentTower.chat.tellOpenCodeYourTimeZone'];
  eq(zones.map((k) => keys.indexOf(k)).every((n, i, all) => n >= 0 && (i === 0 || n > all[i - 1])), true,
    'its four time-zone settings come in the order Claude Code, Codex, Antigravity, OpenCode');
  const tokenMode = require(path.join(root, 'src', 'token-mode.js'));
  eq(tokenMode.SWITCHES.map((s) => s.key).filter((k) => /^agentTower\.chat\.tell\w+YourTimeZone$/.test(k)), zones,
    'the token mode\'s hover names the agents of the time-zone switches in that order');

  const docs = fs.readdirSync(path.join(root, 'docs')).filter((f) => f.endsWith('.md')).map((f) => path.join('docs', f));
  const walk = fs.readdirSync(path.join(root, 'images', 'walkthrough')).filter((f) => f.endsWith('.md')).map((f) => path.join('images', 'walkthrough', f));
  const found = [];
  for (const rel of ['README.md', ...docs, ...walk]) found.push(...misordered(rel.split(path.sep).join('/'), fs.readFileSync(path.join(root, rel), 'utf8')));
  const described = [];
  for (const [k, p] of Object.entries(props)) {
    for (const f of ['description', 'markdownDescription']) if (p[f]) described.push(`${k} ${f}: ${p[f]}`);
    for (const f of ['enumDescriptions', 'markdownEnumDescriptions']) if (Array.isArray(p[f])) described.push(...p[f].map((d) => `${k} ${f}: ${d}`));
  }
  found.push(...misordered('package.json', [pkg.description, ...described].join('\n')));
  eq(found, [], 'the README, the handbook, the walkthrough and package.json\'s descriptions name the three agents in order');
};
