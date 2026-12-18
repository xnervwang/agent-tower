// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Why the settings, a hook, Don't ask mode, auto mode or the program turned a Claude Code call down, in the sentence
 * the Claude Code panel's new look writes in the call's box in place of the program's words (refusalOf), its label in
 * bold before it:
 *
 *   Auto mode: The check timed out.            auto mode could not check the call (the engine's `checkFailure`)
 *   Claude Code: This long wait was refused…   a shell call refused as a long wait (`longSleep`)
 *   Safety check: This could delete…           a delete the safety check refused (`removalRisk`)
 *   Hook: <its words>                          a hook refused it (`refusedBy` hook), the hook's event and script in a
 *                                              line under it (`foot`), or in the box after a line break where long
 *   Privacy check: This call seems to include… the privacy plugin's hook refused it
 *   Deny rule: Matches this command.           a deny rule refused the command, or the file (Matches this path, A Read
 *                                              rule matches this path); another refusal of a rule's in its own words
 *   Don’t ask mode: This needed approval.      Don't ask mode refused it
 *
 * The first three, and those whose sentence stands for the program's words (`folds`), fold those words under the
 * sentence, which opens and folds them again, unless they are too long to read at once (FOLD_CHARS, FOLD_LINES); those,
 * and the others, show the refuser's label before the program's words. Only for
 * a failed call the user's answer did not end (no `outcome`); the refusers' sentences only where the engine says the
 * settings or auto mode turned it down (`turnedDown`). A call auto mode refused keeps its own box (claude-extras.js
 * blockOf), with the line autoFoot() gives under it where the program says a permission rule would let it run.
 *
 * It has no DOM but paint() and clear(), so the tests can require it; the page loads it as window.ClaudeRefusalWords
 * before chat.js, which draws the sentence in the call's OUT box (paint).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeRefusalWords = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const CHECKS = Object.freeze({
    timed_out: 'The check timed out.', rate_limited: 'The check was rate limited.', overloaded: 'The check was overloaded.',
    server_error: 'The check had a server error.', connection_failed: 'The check lost its connection.',
    response_ended: 'Claude\u2019s reply ended before the check.', other: 'The check had no usable answer.',
  });
  const RISKS = Object.freeze({
    top_folder: 'This could delete or empty your home folder, a drive, or something at the top level of one.',
    working_folder: 'This could delete or empty a folder you work in, or one above it.',
    variable_target: 'The target depends on a value that could make it the root or another protected folder.',
    command_output: 'The target comes from another command and can\u2019t be checked first.',
    unknown_target: 'It\u2019s unclear what this would delete.',
    unread_command: 'This command couldn\u2019t be fully checked for deletes.',
  });
  const LONG_WAIT = 'This long wait was refused. Claude can wait in the background instead.';
  /* A file the settings deny, in the program's words, and the sentence for each. */
  const PATH_RULES = new Map([
    ['File is in a directory that is denied by your permission settings.', 'Matches this path.'],
    ['File is covered by a Read deny rule in your permission settings and cannot be edited.', 'A Read rule matches this path.'],
    ['File is covered by a Read deny rule in your permission settings and cannot be written.', 'A Read rule matches this path.'],
  ]);
  /* How a hook's refusal begins: its event and the tool, and where the program names it, the hook's script in brackets. */
  const HOOK_LEAD = /^(PreToolUse):[\w-]{1,200} hook error: (?=\S)/;
  const HOOK_SCRIPT = /^(PreToolUse:\S+ hook error: )\[(?:[^[\]]|\[[^[\]]*\])*\]: \s*(?=\S)(?![\s\S]*\]: )/;
  /* The longest script name the line under the sentence holds; a longer one goes into the box after a line break. */
  const SCRIPT_SHORT = /^.{0,70}$/;
  /* The privacy plugin's refusal of a shell call: the plugins that refused it, then its words. */
  const PLUGIN_LEAD = /^Permission to use \w{1,20} denied by plugins? ((?:cc-plugin-[a-z-]{1,40}, ){0,9}cc-plugin-[a-z-]{1,40}): /;
  const PRIVACY_PLUGIN = 'cc-plugin-privacy';
  const PRIVACY_SAID = 'This call was refused: it, or a script it names, holds or reads the account\'s email address or the person\'s git one beside what looks like a client\'s identity, or puts the address in a URL. Use a generic client name. If a site needs a real contact, ask the person which to use. To send this address, the person sets it themselves in an environment variable the script reads, or runs the command themselves with `!`.';
  const PRIVACY = 'This call seems to include or read your email address, so it didn\u2019t run. You can run it yourself.';
  /* The program's sentence under a refusal of auto mode's that names the tool a permission rule would let run. */
  const allowRule = (tool) => `To allow this type of action in the future, the user can add a permission rule for ${tool} to their settings.`;
  /* Where the program's words stand folded under a sentence only while short enough to read at once. */
  const FOLD_CHARS = 800;
  const FOLD_LINES = 12;
  const SHELLS = new Set(['Bash', 'PowerShell']);

  const isFailed = (item) => !!item && typeof item === 'object' && item.kind === 'tool' && item.state === 'error' && !item.outcome;
  const said = (item) => String((item && item.result) || '').replace(/\r\n?/g, '\n').trim();

  /* The sentence of the refuser of call `item`, `command` the command it ran (null for none): { label, words, foot?,
     folds } or null. */
  function refuserSentence(item, text, command) {
    const tool = String(item.name || '');
    switch (item.refusedBy) {
      case 'hook': {
        const plugins = PLUGIN_LEAD.exec(text);
        if (plugins && SHELLS.has(tool) && text.slice(plugins[0].length) === PRIVACY_SAID && plugins[1].split(', ').includes(PRIVACY_PLUGIN)) {
          return { label: 'Privacy check', words: PRIVACY, folds: true };
        }
        const lead = HOOK_LEAD.exec(text);
        if (!lead) return { label: 'Hook', words: text, folds: false };
        const named = HOOK_SCRIPT.exec(text);
        const script = named ? named[0].slice(lead[0].length).trimEnd().slice(1, -2) : '';
        const source = script ? `${lead[1]} \u00b7 ${script}` : lead[1];
        const words = text.slice((named ? named[0] : lead[0]).length);
        return SCRIPT_SHORT.test(script) ? { label: 'Hook', words, foot: source, folds: true } : { label: 'Hook', words: `${words}\n${source}`, folds: true };
      }
      case 'rule': {
        const matched = typeof command === 'string'
          ? (!text.endsWith('\u2026') && [command, command.trim()].some((c) => text === `Permission to use ${tool} with command ${c} has been denied.`) ? 'Matches this command.' : '')
          : PATH_RULES.get(text) || '';
        return matched ? { label: 'Deny rule', words: matched, folds: true } : { label: 'Deny rule', words: text, folds: false };
      }
      case 'dont_ask': return { label: 'Don\u2019t ask mode', words: 'This needed approval.', folds: true };
      default: return null;
    }
  }

  /*
   * The sentence the box of call `item` shows in place of its result, `command` what it ran (a string, null for a call
   * with no command): { label, words, foot?, folds, said, text }, `said` the program's words it folds or stands for,
   * `text` the box's line ("Label: words"); null where the panel shows the result as it is.
   */
  function refusalOf(item, command = null) {
    if (!isFailed(item)) return null;
    const text = said(item);
    if (!text) return null;
    let found = null;
    if (item.endWord === 'Not run' && CHECKS[item.checkFailure]) found = { label: 'Auto mode', words: CHECKS[item.checkFailure], folds: true };
    else if (text.endsWith('\u2026')) return null;
    else if (item.longSleep === true) found = { label: 'Claude Code', words: LONG_WAIT, folds: true };
    else if (RISKS[item.removalRisk]) found = { label: 'Safety check', words: `${RISKS[item.removalRisk]} Manual mode asks you first.`, folds: true };
    else if (item.turnedDown === true && item.refusedBy !== 'auto_mode' && item.rewritten !== true) found = refuserSentence(item, text, command);
    if (!found) return null;
    /* Words too long to fold under the sentence show whole after its label, in its place. */
    const folds = found.folds && text.length <= FOLD_CHARS && text.split('\n').length <= FOLD_LINES;
    const words = found.folds && !folds ? text : found.words;
    return { ...found, words, folds, said: text, text: `${found.label}: ${words}` };
  }

  /* The line under the box of call `item` that auto mode refused, where the program says a permission rule for a tool
     (the engine's `ruleTool`) would let it run; '' for none. */
  function autoFoot(item) {
    const it = item && typeof item === 'object' ? item : {};
    if (!isFailed(it) || it.refusedBy !== 'auto_mode' || typeof it.ruleTool !== 'string' || !it.ruleTool) return '';
    return said(it).includes(` ${allowRule(it.ruleTool)}`) ? `To allow it, add a permission rule for ${it.ruleTool}.` : '';
  }

  /*
   * Draws refusal `r` (refusalOf), or the line `foot` alone (autoFoot), in the OUT box of tool row `entry` (chat.js:
   * outBox, outPre), whose text is `r.text`: its label in bold, and where it folds the program's words, an arrow after it
   * that opens them under it and folds them again (`refill` draws the row again), then the line under it. A row that has
   * neither any more has its box back as it was.
   */
  function paint(entry, r, { foot = '', refill = null, doc = typeof document !== 'undefined' ? document : null } = {}) {
    if (!entry || !entry.outBox || !entry.outPre || !doc) return;
    const under = r ? r.foot || '' : foot;
    entry.outBox.classList.toggle('rw-refusal', !!r);
    if (!r && !under) { clear(entry); return; }
    const pre = entry.outPre;
    const first = pre.firstChild;
    if (r && first && first.nodeType === 3 && first.nodeValue.startsWith(`${r.label}: `)) {
      first.nodeValue = first.nodeValue.slice(r.label.length + 1);
      const b = doc.createElement('b');
      b.className = 'rw-lead';
      b.textContent = `${r.label}:`;
      pre.insertBefore(b, first);
    }
    if (r && r.folds && !pre.querySelector(':scope > .rw-chev')) {
      const chev = doc.createElement('span');
      chev.className = 'rw-chev';
      chev.setAttribute('aria-hidden', 'true');
      pre.append(chev);
    }
    pre.classList.toggle('rw-folds', !!(r && r.folds));
    if (r && r.folds) {
      pre.setAttribute('role', 'button');
      pre.tabIndex = 0;
      pre.setAttribute('aria-expanded', entry.rwOpen ? 'true' : 'false');
      pre.setAttribute('aria-label', `${r.text}${/[.?!]$/.test(r.text) ? '' : '.'} Full text`);
      if (!entry.rwToggle) {
        entry.rwToggle = (e) => {
          if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
          if (!entry.outPre.classList.contains('rw-folds')) return;
          e.preventDefault();
          e.stopPropagation();
          entry.rwOpen = !entry.rwOpen;
          if (typeof refill === 'function') refill();
        };
        pre.addEventListener('click', entry.rwToggle);
        pre.addEventListener('keydown', entry.rwToggle);
      }
    } else if (pre.getAttribute('role') === 'button') {
      pre.removeAttribute('role');
      pre.removeAttribute('tabindex');
      pre.removeAttribute('aria-expanded');
      pre.removeAttribute('aria-label');
    }
    /* The line and the program's words go right after the sentence, in what holds it (chat.js out-wrap). */
    if (!entry.rwSaid) {
      entry.rwSaid = doc.createElement('pre');
      entry.rwSaid.className = 'rw-said';
      entry.rwFoot = doc.createElement('div');
      entry.rwFoot.className = 'rw-foot';
      const holder = pre.parentNode || entry.outBox;
      const next = pre.nextSibling || null;
      holder.insertBefore(entry.rwFoot, next);
      holder.insertBefore(entry.rwSaid, next);
    }
    entry.rwSaid.hidden = !(r && r.folds && entry.rwOpen);
    if (!entry.rwSaid.hidden && entry.rwSaid.textContent !== r.said) entry.rwSaid.textContent = r.said;
    entry.rwFoot.hidden = !under;
    if (entry.rwFoot.textContent !== under) entry.rwFoot.textContent = under;
  }

  /* Takes the refusal's parts off row `entry`'s box. */
  function clear(entry) {
    if (!entry || !entry.outBox) return;
    entry.outBox.classList.remove('rw-refusal');
    if (entry.outPre) {
      entry.outPre.classList.remove('rw-folds');
      for (const c of [...entry.outPre.querySelectorAll(':scope > .rw-chev')]) c.remove();
      if (entry.outPre.getAttribute('role') === 'button') {
        entry.outPre.removeAttribute('role');
        entry.outPre.removeAttribute('tabindex');
        entry.outPre.removeAttribute('aria-expanded');
        entry.outPre.removeAttribute('aria-label');
      }
    }
    if (entry.rwSaid) entry.rwSaid.hidden = true;
    if (entry.rwFoot) entry.rwFoot.hidden = true;
  }

  return { refusalOf, autoFoot, paint, clear, CHECKS, RISKS, LONG_WAIT, PRIVACY };
}));
