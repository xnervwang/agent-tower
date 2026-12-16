// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where a name on Claude Code's request card may wrap, as the Claude Code panel's new look breaks it, for the chat page
 * (media/chat.js, which puts these parts on its cards). The tests require this file; the page loads it as
 * window.ClaudeNameBreaks before chat.js.
 *
 * - A name (a tool's, a server's, a word of what an answer allows) may wrap after each run of _ / ? & or :, and before
 *   each dot, and nowhere else of its own: each piece of it but the first follows a <wbr>, except a piece of only
 *   asterisks (with a slash after them or not); a name that starts with a slash keeps its first folder with it
 *   (pieces, nameNodes). "mcp__claude-vscode__getDiagnostics" may so wrap after each "__".
 * - The question of a request for an MCP tool, "Allow MCP tool <tool> from <server>?": the tool, and "from <server>?",
 *   each in a block of its own (data-tool-name) that media/claude-look.css moves whole to the next line when it does not
 *   fit after the words before it, the tool and the server in the editor's font (mcpQuestion).
 * - What the second answer allows, a rule's content or a folder: each word of up to 14 characters is kept whole; a longer
 *   one may wrap where a name does, its space before a final " *" kept; one of 15 to 20 characters, when all of what it
 *   allows is plain ASCII, keeps its last name whole (after its last slash, with what follows that name's last letter).
 *   What is longer than 200 characters is left as it is (ruleParts, ruleNodes).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeNameBreaks = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* A piece of a name: a dot or none, the characters up to the next separator, and the run of separators after them. */
  const PIECE = /\.?[^_/?&.:]*[_/?&:]*/g;
  const STARS = /^\*+\/?$/;
  /* A word of what an answer allows, " *" at the very end staying with the word before it. */
  const WORD = /(\S+(?: \*$)?)/;
  /* A word this long or shorter is kept whole; one up to ROW_MAX keeps its last name whole when all of it is PLAIN. */
  const WHOLE_MAX = 14;
  const ROW_MAX = 20;
  const ALL_MAX = 200;
  const PLAIN = /^[ -~\u00ab\u00bb\u2026]*$/;
  /* Where a word's last name starts: after its last slash, its last letter or digit and what follows it. */
  const LAST_NAME = /[^/]*\w\W*$/;

  /* The pieces of name `text`, [{ t, wbr }]: `wbr` for a piece that may start a line. The last piece is empty, a place
     to wrap at the name's end, unless the name has only one piece or is empty: "…/src/" ends so before a last name kept
     whole after it (ruleParts). */
  function pieces(text) {
    const s = String(text == null ? '' : text);
    const from = s.startsWith('/') ? 1 : 0;
    return (s.match(PIECE) || []).map((t, i) => ({ t, wbr: i > from && !STARS.test(t) })).filter((p) => p.t || p.wbr);
  }

  /* The parts of `label`, what the second answer allows, [{ t, wbr?, whole? } | { row: pieces }]: a word kept whole
     (`whole`), a piece of a longer word (pieces), or the last name of a word kept whole (`row`). */
  function ruleParts(label) {
    const all = String(label == null ? '' : label);
    if (!all) return [];
    if (all.length > ALL_MAX) return [{ t: all }];
    const out = [];
    all.split(WORD).forEach((h, i) => {
      if (!h) return;
      if (h.length <= WHOLE_MAX) { out.push(i % 2 ? { t: h, whole: true } : { t: h }); return; }
      const w = h.replace(' ', '\u00a0');
      if (h.length <= ROW_MAX && PLAIN.test(all)) {
        const at = Math.max(0, w.search(LAST_NAME));
        out.push(...pieces(w.slice(0, at)), { row: pieces(w.slice(at)) });
        return;
      }
      out.push(...pieces(w));
    });
    return out;
  }

  /* Pieces `list` as nodes of document `doc`: each piece's text after its <wbr>, which a screen reader skips. */
  function nameNodes(doc, list) {
    return list.flatMap((p) => {
      const t = p.t ? [doc.createTextNode(p.t)] : [];
      if (!p.wbr) return t;
      const w = doc.createElement('wbr');
      w.setAttribute('aria-hidden', 'true');
      return [w, ...t];
    });
  }

  /* What the second answer allows, `label`, as nodes of `doc` to go in its bold name: a word kept whole in a span
     cc-rule-word, a last name kept whole in a span cc-rule-row (media/claude-look.css). */
  function ruleNodes(doc, label) {
    const span = (cls, kids) => {
      const s = doc.createElement('span');
      s.className = cls;
      s.append(...kids);
      return s;
    };
    return ruleParts(label).flatMap((p) => {
      if (p.row) return [span('cc-rule-row', nameNodes(doc, p.row))];
      if (p.whole) return [span('cc-rule-word', [doc.createTextNode(p.t)])];
      return nameNodes(doc, [p]);
    });
  }

  /* The question of a request for MCP tool `tool` on server `server`, as nodes of `doc` to go in the card's title:
     "Allow MCP tool ", the tool, a space, then "from", the server and "?"; the tool, and "from" with the server, each
     in a span data-tool-name, the tool and the server each in a span `mono` that may wrap where a name does; the
     server's "?" is not a place to wrap, as the panel hides the place at the end of the question's last name. */
  function mcpQuestion(doc, tool, server, mono = 'perm-mono') {
    const named = (t, last) => {
      const list = pieces(t);
      if (last && list.length && !list[list.length - 1].t) list.pop();
      const s = doc.createElement('span');
      s.className = mono;
      s.append(...nameNodes(doc, list));
      return s;
    };
    const block = (kids) => {
      const s = doc.createElement('span');
      s.setAttribute('data-tool-name', '');
      s.append(...kids);
      return s;
    };
    return [doc.createTextNode('Allow MCP tool '), block([named(tool)]), doc.createTextNode(' '),
      block([doc.createTextNode('from '), named(server, true), doc.createTextNode('?')])];
  }

  return { pieces, ruleParts, nameNodes, ruleNodes, mcpQuestion, WHOLE_MAX, ROW_MAX, ALL_MAX };
}));
