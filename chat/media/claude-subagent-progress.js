// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On a Claude Code page, the words a running subagent's progress gives (the agent map's `progress` of the subagent,
 * src/engines/claude/subagent-data.js: { step, tool, summary, toolUses }, what the program's task_progress messages
 * said), as the Claude Code panel's new look writes them in three places:
 *
 *   stepWords(step, tool, short, TN)
 *                   a step as the panel keeps it among a subagent's recent tools (handleTaskProgress, stepWords): a
 *                   step that is only its tool's name is the panel's name of the tool where Claude Code has it, the
 *                   name as it came otherwise; a shell's "Running …" becomes "Bash · …" ("PowerShell · …"), or, `short`,
 *                   what follows "Running "; any other step as it came. `TN` is claude-tool-names.js.
 *   recent(progress, TN)
 *                   the latest of its recent tools (stepWords of `step`), '' before any: what its details say it is at
 *                   when it has no call in flight and no last call to name (the panel's activityText).
 *   listStep(progress, descriptions, TN)
 *                   what its row on the agent map's list says after how it is doing (the panel's stepOf and
 *                   RowFacts): its summary, else recent(), unless that is the description of a subagent the map lists
 *                   (`descriptions`); its first line, cut at LIST_MOST characters, a tab as ␉. { text, verb, path }:
 *                   a step of a verb and a path ("Reading src/a.js") has `verb` "Reading " and `path` "src/a.js", which
 *                   the row draws in a bdi; else `verb` is the whole text and `path` ''. Null for none.
 *   rowEnd(progress, description, TN)
 *                   what the right of its call's row says while it works (the panel's activity of the background
 *                   agent line): its summary, else recent(), unless that is the subagent's own `description`; its first
 *                   line, trimmed, cut at ROW_MOST characters. { verb, words, tip }: a step of a verb and one more word
 *                   has `verb` that verb and its space and `words` the word without its folders ("Reading " "a.js");
 *                   else `verb` '' and `words` the whole; `tip` the whole. `words` is '' where there is nothing to say,
 *                   and the row then says nothing there, as the panel's does.
 *
 * The functions read their arguments alone, so the tests can require this file; the page loads it as
 * window.ClaudeSubagentProgress before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeSubagentProgress = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const SHELLS = new Set(['Bash', 'PowerShell']);
  /* The most characters of the list row's step the panel keeps (its Hs), and of the call row's activity (its Nue). */
  const LIST_MOST = 1000;
  const ROW_MOST = 120;
  /* A step of a verb and a path, which the list row draws apart (the panel's RowFacts). */
  const VERB_PATH = /^(\S+ )(?!\S*:\/\/|[\\/]{2}|https?:)(\S*[\\/]\S+)$/;
  /* A step of a verb and one more word, which the call row draws apart. */
  const VERB_WORD = /^(\S+ )(\S+)$/;

  const text = (v) => (typeof v === 'string' ? v : '');
  const own = (map, key) => !!map && Object.prototype.hasOwnProperty.call(map, key);
  const firstLine = (s) => { const i = s.indexOf('\n'); return i === -1 ? s : s.slice(0, i); };
  /* The list row's cut (the panel's Hs): past `most` UTF-16 units, the first `most` of them, less a lone half of a
     pair at the end, and an ellipsis. */
  function cutUnits(s, most) {
    if (s.length <= most) return s;
    const head = s.slice(0, most);
    const last = head.charCodeAt(most - 1);
    return `${last >= 0xd800 && last <= 0xdbff ? head.slice(0, -1) : head}\u2026`;
  }
  /* The call row's cut (the panel's Nue): past `most` characters, the first `most` - 1 of them and an ellipsis. */
  function cutChars(s, most) {
    const chars = Array.from(s);
    return chars.length > most ? `${chars.slice(0, most - 1).join('')}\u2026` : s;
  }

  function stepWords(step, tool, short = false, TN = null) {
    const s = text(step);
    const t = text(tool);
    if (!s) return '';
    if (s === t) {
      const known = !!TN && ((Array.isArray(TN.TOOLS) && TN.TOOLS.includes(s)) || own(TN.CALLED, s));
      return known && typeof TN.panelName === 'function' ? TN.panelName(s) || s : s;
    }
    return SHELLS.has(t) ? s.replace(/^Running /, short ? '' : `${t} \u00b7 `) : s;
  }

  function recent(progress, TN = null) {
    const p = progress && typeof progress === 'object' ? progress : {};
    return stepWords(p.step, p.tool, false, TN);
  }

  function listStep(progress, descriptions = [], TN = null) {
    const p = progress && typeof progress === 'object' ? progress : {};
    const said = text(p.summary) || recent(p, TN);
    if (!said || (Array.isArray(descriptions) && descriptions.includes(said))) return null;
    const words = cutUnits(firstLine(said.trim()), LIST_MOST).replace(/\t/g, '\u2409');
    if (!words) return null;
    const m = VERB_PATH.exec(words);
    return m ? { text: words, verb: m[1], path: m[2] } : { text: words, verb: words, path: '' };
  }

  function rowEnd(progress, description = '', TN = null) {
    const p = progress && typeof progress === 'object' ? progress : {};
    const said = text(p.summary) || recent(p, TN);
    const activity = said === text(description) ? '' : said;
    const whole = cutChars(firstLine(activity.trim()), ROW_MOST);
    const m = VERB_WORD.exec(whole);
    return m ? { verb: m[1], words: m[2].replace(/^(?!.*:\/\/).*[\\/](?=.)/, ''), tip: whole } : { verb: '', words: whole, tip: whole };
  }

  return { stepWords, recent, listStep, rowEnd, LIST_MOST, ROW_MOST };
}));
