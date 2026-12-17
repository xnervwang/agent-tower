// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cards of Claude Code's Grep, Glob, Search and Skill requests, worded as on the Claude Code panel's new look, for
 * the chat page (media/chat.js heads the card with ask() and fills its detail box with the fields through
 * claude-input-box.js paint). The tests require this file; the page loads it as window.ClaudeSearchCard after
 * claude-name-breaks.js and claude-grant-words.js, whose line breaks and character escaping it uses, and before
 * chat.js.
 *
 * - Grep: "Allow grep in <path>?", or "Allow this grep command" without a path; Search: "Allow searching in <path>?",
 *   or "Allow this search". Their box lists whichever of Pattern, Glob and Type the input has.
 * - Glob: "Allow glob search in <folder>?", the folder of an absolute pattern (globFolder), else the input's path, or
 *   "Allow this glob command" with neither. Its box lists Pattern, and Path too when the pattern is absolute but names
 *   no folder the card can show (a Windows pattern on another system, or one given together with its own path).
 * - Skill: "Use skill /<name>?", then "Claude may use instructions, code, or files from this skill.", the skill's own
 *   description as the program lists its commands, and a box of its Arguments when it has any.
 * - The path or name in the title is written with its characters that do not show by their codes, "<U+XXXX>", and may
 *   wrap where a name on the card does (claude-name-breaks.js).
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./claude-name-breaks.js') : root.ClaudeNameBreaks, node ? require('./claude-grant-words.js') : root.ClaudeGrantWords);
  if (node) module.exports = api;
  else root.ClaudeSearchCard = api;
}(typeof self !== 'undefined' ? self : this, (NB, words) => {
  const SKILL_NOTE = 'Claude may use instructions, code, or files from this skill.';
  const SEARCHES = Object.freeze({
    Grep: { asks: 'Allow grep in', bare: 'Allow this grep command' },
    Search: { asks: 'Allow searching in', bare: 'Allow this search' },
  });
  const DRIVE = /^[A-Za-z]:[\\/]/;
  const UNC = /^[\\/]{2}([^\\/]+)[\\/]+([^\\/]+)[\\/]?/;
  /* A pattern whose start the card does not read a folder from: on Windows one with a mark that turns text around, on
     another system one that starts with two slashes, has a backslash, or climbs out of a one-letter root. */
  const UNSAFE_DRIVE = /\\u(?:061C|200[EF]|202[A-E]|206[6-9])/;
  const UNSAFE = /^\/\/|\\|^\/[a-z]\/[^]*\.\./i;

  const text = (v) => (typeof v === 'string' ? v : '');
  /* `s` with its invisible characters written as their codes in angle brackets. */
  function marked(s) {
    const t = String(s);
    return words && typeof words.marked === 'function' ? words.marked(t).replace(/\u00ab(U\+[0-9A-F]+)\u00bb/g, '<$1>') : t;
  }

  /* Folder `p` made plain: on Windows "/c/" read as "c:/", ".." taking off the name before it, "." and empty names left
     out; '' for a name ending in a dot or a space, or holding a colon. */
  function plainFolder(p, win) {
    const s = win ? p.replace(/^\/([a-z])\//i, '$1:/') : p;
    const sep = win ? '\\' : '/';
    const unc = win ? UNC.exec(s) : null;
    const drive = DRIVE.test(s) ? s.slice(0, 2) : '';
    const names = [];
    for (const n of s.slice((unc ? unc[0] : drive).length).split(win ? /[\\/]/ : '/')) {
      if (n === '..') names.pop();
      else if (n !== '' && n !== '.') {
        if (/[. ]$|:/.test(n)) return '';
        names.push(n);
      }
    }
    return (unc ? `\\\\${unc[1]}\\${unc[2]}` : drive) + sep + names.join(sep);
  }
  /*
   * The folder a Glob input's absolute pattern searches in, `win` true when the conversation's folders are on Windows:
   * the pattern up to its first wildcard, less its last name (a pattern with no wildcard names a file, whose folder it
   * is). undefined for a pattern that is not absolute; '' for one the card shows no folder for, a Windows pattern on
   * another system or beside a path of its own among them.
   */
  function globFolder(input, win) {
    const pattern = input && input.pattern;
    if (typeof pattern !== 'string') return undefined;
    const windows = DRIVE.test(pattern) || pattern[0] === '\\';
    if (windows && (input.path || !win)) return '';
    if (!windows && pattern[0] !== '/') return undefined;
    const lead = pattern.split(/[*?[{]/, 1)[0];
    if ((windows ? UNSAFE_DRIVE : UNSAFE).test(lead)) return '';
    const sep = (c) => c === '/' || (win && c === '\\');
    let least = DRIVE.test(pattern) ? 3 : 1;
    let end = lead.length;
    if (lead === pattern) {
      const unc = win ? UNC.exec(pattern) : null;
      least = (unc && unc[0].length) || least;
      while (end > least && sep(lead[end - 1])) end--;
    }
    while (end > least && !sep(lead[end - 1])) end--;
    const folder = lead.slice(0, Math.max(least, end - 1)).trim();
    if (win && /^[\\/]{2}/.test(pattern) && !UNC.test(folder)) return '';
    return plainFolder(folder, win);
  }

  /*
   * How the card of Claude Code request `req` (a PermissionRequest of a Grep, Glob, Search or Skill call) asks, `o.win`
   * true when the conversation's folders are on Windows and `o.commands` the program's commands ({ name, description
   * }): { label, place, inputs, note, about }: the title's words, the path or name after them ('' for none, the title
   * then being its words alone), the fields of the box (claude-input-box.js) or null for none, and for a skill the line
   * of what it may use and its description. null for any other request.
   */
  function ask(req, o = {}) {
    const r = req && typeof req === 'object' ? req : {};
    const tool = String(r.tool || '');
    if (r.kind !== 'other' && r.kind !== 'read-outside') return null;
    const input = r.input && typeof r.input === 'object' && !Array.isArray(r.input) ? r.input : {};
    const fields = (f) => (Object.values(f).some((v) => v !== undefined) ? f : null);
    if (SEARCHES[tool]) {
      const place = text(input.path);
      return { label: place ? SEARCHES[tool].asks : SEARCHES[tool].bare, place: marked(place), inputs: fields({ Pattern: input.pattern, Glob: input.glob, Type: input.type }), note: '', about: '' };
    }
    if (tool === 'Glob') {
      const folder = globFolder(input, !!o.win);
      const place = folder !== undefined ? folder : text(input.path);
      return { label: place ? 'Allow glob search in' : 'Allow this glob command', place: marked(place),
        inputs: fields({ Pattern: input.pattern, Path: folder === '' && input.path ? input.path : undefined }), note: '', about: '' };
    }
    if (tool === 'Skill') {
      const name = text(input.skill).replace(/^\//, '');
      const listed = (Array.isArray(o.commands) ? o.commands : []).find((c) => c && c.name === name);
      return { label: 'Use skill', place: `/${name}`, inputs: input.args ? { Arguments: input.args } : null, note: SKILL_NOTE,
        about: listed ? text(listed.description).trim() : '' };
    }
    return null;
  }

  /* The path `place` of a card's title as its nodes, with a break opportunity wherever a name on the card may break; a
     skill's name (`whole`) as it is. */
  function placeNodes(doc, place, whole = false) {
    return !whole && NB && typeof NB.nameNodes === 'function' ? NB.nameNodes(doc, NB.pieces(place)) : [doc.createTextNode(place)];
  }

  return { SKILL_NOTE, globFolder, plainFolder, ask, placeNodes, marked };
}));
