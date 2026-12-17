// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things the second answer of a Claude Code request card says about what it allows, as the Claude Code panel's
 * new look says them, for the chat page (media/chat.js allowLabel() and putGrant()). Each takes the rules and folders
 * of the request's allowSession as the answer writes them out (claude-grant-shown.js): a rule "Tool(content)" or a
 * tool's name alone, a folder its path.
 *
 *   readOut()   what a screen reader hears after the answer: "Left or Right arrow changes where this is saved", and,
 *               when the answer's words do not name every rule and folder in full, ". Rules and folders, N in all:"
 *               then each one's content in quotes, numbered: (1) "npm test:*" (2) "/w/proj". The answer names them in
 *               full unless it has more than two rules, one of them a folder's rule, a web site's or every web search,
 *               or a name it shortens; a folder it always shortens to its last two names. In the quotes a line break
 *               is " (new line) ", a number in brackets "(number 2)", a character that does not show «U+XXXX», and
 *               one of more than 900 characters keeps its first 600 and its last 300 around the count of those left out.
 *   withNames() the pieces of the answer's words for more than two rules: the first rule, " and " and "N more" marked
 *               as the count (grants: 'count'), "N more" with the others for a tooltip, and before them, when every
 *               rule is short plain words (at most 8 rules, each at most 30 printable ASCII characters with no ", " or
 *               " and " in it), the rules one by one ({ k: 'names', items }): "a, b, c, and d", a folder's rule after
 *               the others as "reading from <folder>". The page shows the names in place of the count while they take
 *               at most five lines of the answer.
 *
 * The tests require this file; the page loads it as window.ClaudeGrantWords before chat.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeGrantWords = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const KEYS = 'Left or Right arrow changes where this is saved';
  /* Most rules the answer names one by one, and the longest name it does. */
  const NAMES_MAX = 8;
  const NAME_MAX = 30;
  /* The longest rule's content the answer shows whole, and how much of a longer one it keeps. */
  const SHOWN_MAX = 20;
  const SHOWN_KEPT = 17;
  /* How much of a long rule or folder the read-out keeps of its start and of its end. */
  const READ_HEAD = 600;
  const READ_TAIL = 300;
  const NEW_LINE = /\r\n|[\r\n\v\f\u0085\u2028\u2029]/g;
  /* A Read rule on a whole folder, //<folder>/**, the folder without any character it would write out. */
  const FOLDER_RULE = /^\/(\/[^/*?[\]{}!\\<\u00ab][^*?[\]{}!\\<\u00ab]*\/\*\*)$/;
  const HOST_RULE = /^domain:([a-z\d-]+\.[a-z\d.-]+)$/i;
  const MCP_NAME = /^mcp__([^_]+(?:_[^_]+)*)__([^_]+(?:_[^_]+)*)$/;
  /* The MCP servers whose tools the panel names by the tool's own words rather than as "this tool". */
  const OWN_SERVERS = Object.freeze(['claude-in-chrome', 'claude-vscode']);
  /* A character that does not show, as the panel writes it out: any control, format or ignorable one, and the two
     separators of lines and paragraphs; a tab and a line break, and the joiners and selectors of an emoji, show. */
  const ODD = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/u;
  const ODD_OR_EMOJI = /(^\u{1F3F4}\u{E0067}\u{E0062}(?:\u{E0065}\u{E006E}\u{E0067}|\u{E0073}\u{E0063}\u{E0074}|\u{E0077}\u{E006C}\u{E0073})\u{E007F}$|\p{Extended_Pictographic}(?:\ufe0e|[\ufe0f\u{1F3FB}-\u{1F3FF}]?(?:\u200d(?=\p{Extended_Pictographic}))?)|^[#*0-9]\ufe0f(?=\u20e3$))|[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\u2028\u2029]/gu;

  const hex = (c) => c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
  /* `s` with each character that does not show as «U+XXXX». */
  function marked(s) {
    const text = String(s);
    if (!ODD.test(text)) return text;
    const parts = typeof Intl === 'object' && Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((x) => x.segment) : [text];
    return parts.map((g) => g.replace(ODD_OR_EMOJI, (m, kept) => (kept !== undefined || m === '\n' || m === '\t' ? m : `\u00abU+${hex(m)}\u00bb`))).join('');
  }
  /* The first `n` units of `s`, less a high surrogate left at its end; the last `n`, less a low one at its start. */
  function head(s, n) {
    if (n <= 0) return '';
    if (s.length <= n) return s;
    const t = s.slice(0, n);
    const c = t.charCodeAt(n - 1);
    return c >= 0xd800 && c <= 0xdbff ? t.slice(0, -1) : t;
  }
  function tail(s, n) {
    if (n <= 0) return '';
    if (s.length <= n) return s;
    const t = s.slice(-n);
    const c = t.charCodeAt(0);
    return c >= 0xdc00 && c <= 0xdfff ? t.slice(1) : t;
  }
  /* `s` whole when it is `front` + `back` units or shorter, else its first `front` and last `back` with gap(n) for
     the n units between them. */
  function middleCut(s, front, back, gap) {
    if (s.length <= front + back) return s;
    const a = head(s, front), b = tail(s, back);
    return `${a}${gap(s.length - a.length - b.length)}${b}`;
  }

  /* A rule as the answer has it, "Tool(content)" or "Tool": { tool, content }. */
  function parse(rule) {
    const m = /^([^(]+)\(([\s\S]*)\)$/.exec(String(rule));
    return m ? { tool: m[1], content: m[2] } : { tool: String(rule), content: '' };
  }
  /* What the panel calls a rule in its own words: a whole folder for Read, a web site for WebFetch when every rule is
     WebFetch's, every web search, a site of Chrome's; null for any other. */
  function plainOf(tool, content, allFetch) {
    if (!content) return tool === 'WebSearch' ? { kind: 'search' } : null;
    if (tool === 'ClaudeInChromeDomain') return { kind: 'site' };
    const folder = tool === 'Read' && !ODD.test(content) && !/[\n\t]/.test(content) ? FOLDER_RULE.exec(content) : null;
    if (folder) return { kind: 'folder', name: folder[1] };
    const host = allFetch ? HOST_RULE.exec(content) : null;
    return host ? { kind: 'host', name: host[1] } : null;
  }
  /* Each rule with its content in full (`full`, the tool's name for a rule on the whole tool), the name the answer
     gives it (`label`) and what the panel calls it (`plain`), a folder's rules after the others. */
  function described(rules) {
    const list = (Array.isArray(rules) ? rules : []).map(parse);
    const allFetch = list.every((r) => r.tool === 'WebFetch');
    const out = list.map(({ tool, content }) => {
      if (!content) return { tool, content, full: tool, label: tool, plain: plainOf(tool, content, allFetch) };
      const prefix = /^(.+):\*$/.exec(content);
      if (prefix) return { tool, content, full: content, label: middleCut(prefix[1], 64, 64, () => '\u2026'), prefix: true, plain: null };
      const units = [...content];
      return { tool, content, full: content, label: units.length > SHOWN_MAX ? `${units.slice(0, SHOWN_KEPT).join('')}\u2026` : content, plain: plainOf(tool, content, allFetch) };
    });
    return [...out.filter((d) => !d.plain || d.plain.kind !== 'folder'), ...out.filter((d) => d.plain && d.plain.kind === 'folder')];
  }
  /* A folder by its last two names, the one before the last cut to 16 units at either end and the last to 32, with
     the separator after it, as the answer names it. */
  function folderLabel(p) {
    const t = String(p);
    const win = /^[A-Za-z]:[\\/]/.test(t) || t.startsWith('\\\\');
    const sep = win ? '\\' : '/';
    const parts = t.split(win ? /[\\/]/ : '/');
    const names = parts.filter(Boolean);
    const lead = names.length > 2 ? ['\u2026'] : parts.slice(0, parts.findIndex(Boolean));
    const kept = names.slice(-2).map((s, i, a) => { const n = i < a.length - 1 ? 16 : 32; return middleCut(s, n, n, () => '\u2026'); });
    return [...lead, ...kept, ''].join(sep);
  }
  /* The words the panel names a rule on a whole MCP tool in, "this tool", for a request of `tool` whose one rule is
     that; '' otherwise. */
  function toolInWords(rules, tool) {
    const list = (Array.isArray(rules) ? rules : []).map(parse);
    if (list.length !== 1 || list[0].content || list[0].tool !== tool) return '';
    const m = MCP_NAME.exec(String(tool));
    return /^[\w-]{1,60}$/.test(String(tool)) && m && m[2].length <= 40 && !OWN_SERVERS.includes(m[1]) ? 'this tool' : '';
  }
  /* What is in the quotes of the read-out. */
  function quoted(full) {
    const numbered = String(full).replace(/[(\uff08]\s*(\p{N}[\p{N}\s]*)[)\uff09]/gu, '(number $1)');
    const lines = numbered.split(NEW_LINE).filter((l) => l.trim());
    const one = marked(lines.join(' (new line) '));
    return JSON.stringify(middleCut(one, READ_HEAD, READ_TAIL, (n) => ` (${n} characters left out) `));
  }

  /* The folder rule `rule` ("Tool(content)") grants reading from, as the answer names it after "reading from ": the
     folder with its "/**" (a whole folder for Read, plainOf), cut to its first 28 and last 22 units round " … " when it
     is longer than 64; '' for any other rule. */
  function folderName(rule) {
    const { tool, content } = parse(rule);
    const plain = content ? plainOf(tool, content, false) : null;
    if (!plain || plain.kind !== 'folder') return '';
    return plain.name.length <= 64 ? plain.name : middleCut(plain.name, 28, 22, () => ' \u2026 ');
  }
  /* What a screen reader hears after the second answer that allows `rules` and `folders` for a request of `tool`. */
  function readOut(rules, folders, tool = '') {
    const descs = described(rules);
    const dirs = (Array.isArray(folders) ? folders : []).map((f) => ({ full: String(f), label: folderLabel(f), plain: null }));
    const all = [...descs, ...dirs];
    const named = descs.length > 2 || all.some((d) => d.plain && d.plain.kind !== 'site') || !!toolInWords(rules, tool) || all.some((d) => d.label !== d.full);
    if (!named || !all.length) return KEYS;
    return `${KEYS}. Rules and folders, ${all.length} in all: ${all.map((d, i) => `(${i + 1}) ${quoted(d.full)}`).join(' ')}`;
  }

  /* The rules one by one, [{ t, title?, comma?, lead? }] each followed by `after` (' ', ' and ' or ''), when the
     answer may name them so; null otherwise. `ruleName(tool, content)` gives a rule's name as the answer shows it. */
  function namesOf(rules, ruleName) {
    const descs = described(rules);
    if (descs.length < 3 || descs.length > NAMES_MAX) return null;
    const fits = (d) => d.plain?.kind !== 'search' && (d.plain?.name ?? d.full).length <= NAME_MAX && /^(?!.*(,| and ))[ -~]+$/.test(d.plain?.name ?? d.full);
    if (!descs.every(fits)) return null;
    const folderAt = descs.findIndex((d) => d.plain && d.plain.kind === 'folder');
    return descs.map((d, r) => {
      const shown = d.plain && d.plain.kind === 'folder' ? { label: d.plain.name } : ruleName ? ruleName(d.tool, d.content) : { label: d.full };
      const item = { t: shown.label, ...(shown.title ? { title: shown.title } : {}) };
      if (d.plain && d.plain.kind === 'folder' && (r === 0 || !(descs[r - 1].plain && descs[r - 1].plain.kind === 'folder'))) item.lead = 'reading from ';
      const i = r + 1;
      if (i === descs.length) return { ...item, after: '' };
      const last = i === folderAt || i === descs.length - 1;
      const bare = folderAt < i ? Math.max(0, folderAt) : 0;
      return { ...item, comma: !(last && r === bare), after: last ? ' and ' : ' ' };
    });
  }
  /*
   * The pieces of an answer's words (chat.js grantParts(): [{ t, k?, title? }], a rule's name k 'b') for `rules`, more
   * than two: its first rule, the " and " after it and "N more" marked { grants: 'count' }, "N more" with the other
   * rules for a tooltip, one to a line after a bullet, and the rules one by one before them ({ k: 'names', items },
   * namesOf()) where the answer may name them so. Pieces of an answer of fewer rules come back as they were.
   */
  function withNames(parts, rules, ruleName) {
    const list = Array.isArray(parts) ? parts : [];
    const at = list.findIndex((p) => p.k === 'b');
    const next = at >= 0 ? list[at + 1] : null;
    /* "N more" a piece of its own after " and " (chat.js grantParts, k 'n'), or still in the words after the rule. */
    const count = next && !next.k && next.t === ' and ' && list[at + 2] && list[at + 2].k === 'n' ? /^(\d+) more$/.exec(list[at + 2].t) : null;
    const m = count || (next && !next.k ? /^ and (\d+) more/.exec(next.t) : null);
    if (!m || !Array.isArray(rules) || rules.length < 3) return list;
    const others = described(rules).slice(1).map((d) => `\u2022 ${d.full.replace(NEW_LINE, '\u23ce')}`).join('\n');
    const names = namesOf(rules, ruleName);
    const head = [...list.slice(0, at), ...(names ? [{ k: 'names', items: names }] : []), { ...list[at], grants: 'count' }, { t: ' and ', grants: 'count' }];
    if (count) return [...head, { ...list[at + 2], grants: 'count', title: others }, ...list.slice(at + 3)];
    return [...head, { t: `${m[1]} more`, grants: 'count', title: others }, ...(next.t.length > m[0].length ? [{ t: next.t.slice(m[0].length) }] : []),
      ...list.slice(at + 2)];
  }

  return { KEYS, NAMES_MAX, NAME_MAX, readOut, namesOf, withNames, folderLabel, folderName, marked, quoted, described, toolInWords };
}));
