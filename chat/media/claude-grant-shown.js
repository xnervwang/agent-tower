// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the second answer of a Claude Code request allows, with each character that turns the direction of the text
 * around it written out, as the Claude Code panel's card writes them in that answer, the list it opens under it and
 * their tooltips, so what is allowed cannot read as something else:
 *
 *   a command's rule   Bash, PowerShell and Monitor: «U+202E», as the card's command box shows the command
 *                      (ClaudeCommandEdit.shown)
 *   a path's rule      a tool whose input names a file or a folder (PATH_TOOLS), and each folder the answer gives
 *   and a folder       access to: <U+202E>; a "<" of the path's own that already starts such a name is written <U+003C>
 *   anything else      a tool's name, a rule of another tool, the words around them: \u202E
 *
 * chat.js calls grant() as it words the answer (allowLabel()). The tests require this file; the page loads it as
 * window.ClaudeGrantShown after claude-command-edit.js, whose characters and «U+XXXX» it uses, and before chat.js.
 */
(function (root, factory) {
  const edit = typeof module === 'object' && module.exports ? require('./claude-command-edit.js') : root.ClaudeCommandEdit;
  const api = edit ? factory(edit) : null;
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeGrantShown = api;
}(typeof self !== 'undefined' ? self : this, (edit) => {
  const HIDDEN_ALL = new RegExp(edit.HIDDEN.source, 'g');
  /* The tools whose rule is a command. */
  const COMMAND_TOOLS = Object.freeze(['Bash', 'PowerShell', 'Monitor']);
  /* The tools whose input names a file or a folder, which a rule of theirs is a path of. */
  const PATH_TOOLS = Object.freeze(['Read', 'Edit', 'Write', 'NotebookEdit', 'Glob', 'Grep', 'LSP', 'EnterWorktree']);
  /* A "<" that starts what pathShown() writes for one of those characters, or for a "<". */
  const WRITTEN_START = /<(?=U\+(?:003C|061C|200[EF]|202[A-E]|206[6-9])>)/gi;

  const hex = (c) => c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
  const pathShown = (text) => String(text).replace(WRITTEN_START, '<U+003C>').replace(HIDDEN_ALL, (c) => `<U+${hex(c)}>`);
  const restShown = (text) => String(text).replace(HIDDEN_ALL, (c) => `\\u${hex(c)}`);
  /* A rule as allowSession names it, "Bash(echo hi)" or the tool's name alone. */
  function ruleShown(rule) {
    const m = /^([^(]+)\(([\s\S]*)\)$/.exec(String(rule));
    if (!m) return restShown(rule);
    const content = COMMAND_TOOLS.includes(m[1]) ? edit.shown(m[2]) : PATH_TOOLS.includes(m[1]) ? pathShown(m[2]) : restShown(m[2]);
    return `${restShown(m[1])}(${content})`;
  }

  /*
   * allowSession's `label`, `rules` and `folders` (its directories) as the answer shows them: { label, rules, folders }.
   * The label names some of the rules and folders as `flat` puts them on one line; each written there as itself, the
   * words between them as anything else is.
   */
  function grant(label, rules, folders, flat = (s) => s) {
    const marks = [
      ...rules.map((r) => ({ find: flat(r), show: ruleShown(flat(r)) })),
      ...folders.map((f) => ({ find: flat(f), show: pathShown(flat(f)) })),
    ].filter((m) => m.find);
    let out = '';
    let rest = String(label);
    while (rest) {
      let at = -1;
      let hit = null;
      for (const m of marks) {
        const i = rest.indexOf(m.find);
        if (i >= 0 && (at < 0 || i < at || (i === at && m.find.length > hit.find.length))) { at = i; hit = m; }
      }
      if (!hit) { out += restShown(rest); break; }
      out += restShown(rest.slice(0, at)) + hit.show;
      rest = rest.slice(at + hit.find.length);
    }
    return { label: out, rules: rules.map(ruleShown), folders: folders.map(pathShown) };
  }

  return { COMMAND_TOOLS, PATH_TOOLS, ruleShown, pathShown, restShown, grant };
}));
