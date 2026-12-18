// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The lines of the change in Claude Code's request card for a file, as the Claude Code panel's new look draws them, for
 * the chat page (media/chat.js drawChange, for the card media/claude-request-card.js fileCard gives). The panel draws
 * the change on an edit's or a write's row the same way, and so does the page: the card, and the row on a Claude Code
 * or an OpenCode page, each stretch between counts of lines left out by itself (changePainter), the row once the change
 * is in view (whenSeen), with the change of a call that ended in an error drawn not applied (rowNotApplied); and a
 * Claude Code reply's code blocks take the same kinds and colours (blockHtml). The
 * tests require this file; the page loads it as window.ClaudeCardDiff before chat.js.
 *
 * - The characters a changed line changed (changedIn): a removed line and an added line of the same run are paired when
 *   they look alike (partners), the two are cut into words, runs of spaces and single other characters, and the pieces
 *   of one that the other lacks are marked, the marks between which only spaces lie joined. A single word changed into
 *   another that keeps most of its letters marks the letters that differ. Two lines that keep less than half of what
 *   they say are not alike enough, and none of theirs is marked. A line that a call's row cuts short is compared by
 *   what the row shows of it plus the characters it keeps from its cut-off end (media/claude-line-cut.js), so the same
 *   line can be marked on a narrow row and not on a wide one, as on the panel's new look.
 * - Its code in colour (codeOf): the lines of each side, the old one without the added lines and the new one without
 *   the removed ones, are coloured by highlight.js in the language the file's name gives (languageOf), as one text so
 *   that what runs over a line end is coloured on both; each piece takes the kind of code it is (kindOf), the names and
 *   marks highlight.js gives none told as the panel tells them (media/claude-code-kinds.js), drawn in that kind's colour
 *   (media/claude-card-diff.css). A side over SIDE_LINES lines or SIDE_CHARS characters is coloured
 *   that far, one with a line over LINE_CHARS characters not at all. Notes and plain text stay plain. A stretch of a
 *   call's row that begins after lines left out, inside a string running over several lines, is coloured from the
 *   quotes that open it, told from its first line and the line above that (openingOf).
 * - A call's row colours its lines as it draws them (colorsOf), as the panel's new look does: only the lines it shows,
 *   each line it cuts short (media/claude-line-cut.js) in a stretch of its own and from the characters it keeps, so that
 *   a line is over LINE_CHARS only when what is drawn of it is; a line whose start it cuts off stays plain.
 * - The theme's colours for those kinds (followThemeColors): asked of the extension for the theme the page is drawn in
 *   (src/host/claude-code-colors.js), again whenever the theme changes, and set on the page, each first taken to one
 *   that stands out enough from the page's ground (fitted).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./claude-code-kinds.js'));
  else root.ClaudeCardDiff = factory(root.ClaudeCodeKinds);
}(typeof self !== 'undefined' ? self : this, (CK) => {
  /* ---------- the characters a line changed ---------- */

  /* A word (letters, marks, digits, underscores; a letter of a script written without spaces between its words stands
     alone), a run of spaces, or any other character with the marks over it. */
  const UNSPACED = '\\p{sc=Han}\\p{sc=Hiragana}\\p{sc=Katakana}\\p{sc=Bopomofo}\\p{sc=Thai}\\p{sc=Lao}\\p{sc=Khmer}\\p{sc=Myanmar}\\u30fc\\uff70';
  const PIECE = new RegExp(`(?:(?![${UNSPACED}])[\\p{L}\\p{M}\\p{Nd}_\\u00ad])+|[^\\S\\r\\n]+|[^]\\p{M}*`, 'gu');
  const piecesOf = (s) => String(s).match(PIECE) || [];
  /* The most pieces two lines are compared by, multiplied: past it their characters are not marked. */
  const DIFF_CELLS = 250000;
  /* How far down the longer run a removed line looks for the added one like it, or the other way round. */
  const LOOK_AHEAD = 8;
  /* The letters two changed words have between them before only the letters that differ are marked. */
  const NARROW_MIN = 11;

  const textOf = (r) => String(r && r.t != null ? r.t : '');
  const numbered = (r) => !!r && (r.o != null || r.n != null);

  /* Pieces `a` turned into pieces `b`, as parts { value: pieces, added, removed } in order, a run of changes giving
     what it removes before what it adds; null when the two are too long to compare. */
  function diffPieces(a, b) {
    let p = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    let q = 0;
    while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    const A = a.slice(p, a.length - q);
    const B = b.slice(p, b.length - q);
    if (A.length * B.length > DIFF_CELLS) return null;
    const w = B.length + 1;
    const L = new Uint32Array((A.length + 1) * w);
    for (let i = A.length - 1; i >= 0; i--) {
      for (let j = B.length - 1; j >= 0; j--) L[i * w + j] = A[i] === B[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
    }
    const parts = [];
    const put = (kind, x) => {
      const last = parts[parts.length - 1];
      if (last && last.kind === kind) last.value.push(x);
      else parts.push({ kind, value: [x] });
    };
    for (const x of a.slice(0, p)) put('same', x);
    let i = 0;
    let j = 0;
    while (i < A.length || j < B.length) {
      if (i < A.length && j < B.length && A[i] === B[j]) { put('same', A[i]); i++; j++; } else if (j >= B.length || (i < A.length && L[(i + 1) * w + j] >= L[i * w + j + 1])) put('removed', A[i++]);
      else put('added', B[j++]);
    }
    for (const x of a.slice(a.length - q)) put('same', x);
    /* Within a run of changes, what is removed goes first. */
    const out = [];
    for (let k = 0; k < parts.length;) {
      if (parts[k].kind === 'same') { out.push({ value: parts[k].value }); k++; continue; }
      const gone = [];
      const come = [];
      while (k < parts.length && parts[k].kind !== 'same') { (parts[k].kind === 'removed' ? gone : come).push(...parts[k].value); k++; }
      if (gone.length) out.push({ value: gone, removed: true });
      if (come.length) out.push({ value: come, added: true });
    }
    return out;
  }

  /* Whether lines `a` and `b` (their spaces at the ends left out) look alike: what they start and end with in common is
     half the longer at least. */
  function alike(a, b) {
    const n = Math.min(a.length, b.length);
    let o = 0;
    while (o < n && a[o] === b[o]) o++;
    for (let r = 1; o < n && a[a.length - r] === b[b.length - r]; r++) o++;
    return o >= 0.5 * Math.max(a.length, b.length);
  }

  /* The partner of each removed and added row of `rows` ({ k, t }), by index both ways: in each run of removed rows
     followed by added ones, each row of the shorter list goes with the first row of the other, a few rows ahead at
     most, that looks alike, else with the next one. */
  function partners(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const out = new Map();
    for (let t = 0; t < list.length;) {
      const take = (k) => { const s = t; while (t < list.length && list[t] && list[t].k === k) t++; return Array.from({ length: t - s }, (_, i) => s + i); };
      const dels = take('-');
      const adds = take('+');
      if (!dels.length && !adds.length) { t++; continue; }
      const [few, many] = dels.length <= adds.length ? [dels, adds] : [adds, dels];
      let at = 0;
      few.forEach((i, s) => {
        const slack = many.length - at - (few.length - s);
        const found = many.slice(at, at + 1 + Math.min(slack, LOOK_AHEAD)).findIndex((j) => alike(textOf(list[i]).trim(), textOf(list[j]).trim()));
        at += Math.max(0, found);
        const j = many[at++];
        if (j === undefined) return;
        out.set(i, j);
        out.set(j, i);
      });
    }
    return out;
  }

  /* For one word `e` changed into `t`: [letters they start with in common, letters they end with] when those are two
     thirds of the two together, else null. A change of a capital letter between two words joined in camel case keeps
     the small letters after it with it. */
  function letterTrim(e, t) {
    const n = /^\w+$/.test(e + t) ? Math.min(e.length, t.length) : 0;
    let o = 0;
    while (o < n && e[o] === t[o]) o++;
    let r = 0;
    while (o + r < n && e[e.length - 1 - r] === t[t.length - 1 - r]) r++;
    const back = /^[A-Z]{2}$/.test(e.charAt(o) + t.charAt(o)) ? e.slice(e.length - r).search(/[^a-z]|$/) : 0;
    return 2 * (o + r) >= (2 / 3) * (e + t).length ? [o, r - back] : null;
  }

  /* The characters row `row` changed against its partner `partner` (both { k, t, o?, n?, follows? }), as [start, end]
     ranges of its text in order; [] for two lines not alike enough. For a line cut short (media/claude-line-cut.js),
     its `follows` are compared too, and its ranges stop at the end of its shown text: two such lines are alike enough
     when they have half their characters in common counting those, or half of what each of them shows. */
  function changedIn(row, partner) {
    if (!row || !partner || (row.k !== '-' && row.k !== '+')) return [];
    const own = textOf(row);
    const theirs = textOf(partner);
    const [was, now] = row.k === '-' ? [row, partner] : [partner, row];
    const del = textOf(was) + (was.follows || '');
    const add = textOf(now) + (now.follows || '');
    const mine = row.k === '-' ? del : add;
    const parts = diffPieces(piecesOf(del), piecesOf(add));
    if (!parts) return [];
    const changes = parts.filter((x) => x.added || x.removed);
    const [g = '', k = ''] = changes.map((x) => x.value.join(''));
    const swap = changes.length === 2 && parts.some((x, i) => x.removed && parts[i + 1] && parts[i + 1].added);
    const trimmed = swap ? letterTrim(g, k) : null;
    const [pre, suf] = trimmed || [0, 0];
    /* A number changed is narrowed to its digits only when the two have as many digits, before and after its first
       character that is not a digit. */
    const digits = (s) => [s, s.replace(/[^\d_].*/, '')].map((u) => u.replaceAll('_', '').length).join();
    const narrow = g.length + k.length >= NARROW_MIN && (!/^\d/.test(g) || digits(g) === digits(k));
    const isAdd = row.k === '+';
    const out = [];
    let at = 0;
    let kept = 0;
    for (const x of parts) {
      const s = x.value.join('');
      if (!x.added && !x.removed) kept += s.trim().length;
      else if (!!x.added !== isAdd) continue;
      else {
        const whole = !narrow || (s.length - pre - suf <= 1 && s.length < Math.max(g.length, k.length));
        const a = at + (whole ? 0 : pre);
        const b = at + s.length - (whole ? 0 : suf);
        const last = out[out.length - 1];
        if (last && mine.slice(last[1], a).trim() === '') last[1] = b;
        else out.push([a, b]);
      }
      at += s.length;
    }
    /* A line of a file that only gained or lost indentation marks what it has more, not its whole indentation. */
    if (numbered(row) && numbered(partner) && out.length && out[0][0] === 0) {
      const lead = (t) => /^[ \t]*/.exec(t)[0];
      const M = lead(own);
      const D = lead(theirs);
      if (out[0][1] <= M.length) {
        if (D.startsWith(M)) out.shift();
        else if (M.startsWith(D)) out[0][0] = D.length;
      }
    }
    for (const r of out) {
      const n = mine.slice(r[0], r[1]).trimEnd().length;
      if (n > 0 && r[1] < mine.length) r[1] = r[0] + n;
    }
    const solid = (t) => t.replace(/\s/g, '').length;
    const half = (...texts) => 0.5 * Math.max(...texts.map(solid));
    /* Whether the shown text of the two lines has at least half of the longer one's characters in common; checked when
       either line is cut short. */
    const shownAlike = () => {
      const p = diffPieces(piecesOf(textOf(was)), piecesOf(textOf(now)));
      return !!p && p.filter((x) => !x.added && !x.removed).reduce((n, x) => n + x.value.join('').trim().length, 0) >= half(textOf(was), textOf(now));
    };
    if (!(kept >= half(del, add) || !!trimmed || (!!(was.follows || now.follows) && shownAlike()))) return [];
    return out.filter(([s, e]) => s < own.length && e > s).map(([s, e]) => [s, Math.min(e, own.length)]);
  }

  /* For each changed row of `rows`, by index, the ranges of its changed characters: { index: [[start, end], …] }.
     `drawn(i)`, where it gives one, is row i as a call's row draws it, cut short (media/claude-line-cut.js): the row is
     paired as it is, its characters told from what is drawn of it and given as ranges of its whole text. */
  function marksOf(rows, drawn) {
    const list = Array.isArray(rows) ? rows : [];
    const out = new Map();
    const as = (i) => (drawn && drawn(i)) || list[i];
    for (const [i, j] of partners(list)) {
      const row = as(i);
      const from = row !== list[i] && row.cut ? row.cut[0] : 0;
      const r = changedIn(row, as(j));
      if (r.length) out.set(i, from ? r.map(([s, e]) => [s + from, e + from]) : r);
    }
    return out;
  }

  /* ---------- code in colour ---------- */

  /* The kinds of code the card colours, each with a colour of its own (media/claude-card-diff.css). */
  const KINDS = ['control', 'declaration', 'modifier', 'keyword', 'constant', 'self', 'primitive', 'type', 'function', 'variable', 'property', 'string', 'number',
    'regexp', 'comment', 'operator', 'wordOperator', 'tag', 'attribute', 'selector', 'style', 'key', 'inserted', 'deleted', 'header', 'styleValue', 'foreground'];
  /* The kind of each of highlight.js's scopes; one not listed takes the kind of the scope it is part of
     ("title.function" that of "title"), or of the piece it is in. */
  const SCOPE_KINDS = new Map([
    ['built_in', 'function'], ['type', 'type'], ['literal', 'constant'], ['symbol', 'constant'], ['number', 'number'], ['regexp', 'regexp'], ['string', 'string'],
    ['subst', 'foreground'], ['title', 'function'], ['title.class', 'type'], ['comment', 'comment'], ['meta', 'control'], ['section', 'tag'], ['name', 'tag'],
    ['attr', 'variable'], ['attribute', 'style'], ['property', 'property'], ['variable', 'variable'], ['variable.language', 'self'], ['template-variable', 'variable'],
    ['operator', 'operator'], ['selector-tag', 'selector'], ['selector-id', 'selector'], ['selector-class', 'selector'], ['selector-pseudo', 'selector'],
    ['addition', 'inserted'], ['deletion', 'deleted'],
  ]);
  /* A keyword's kind by the word it is, the first that fits; any other keyword is of the kind "keyword". */
  const WORDS = (list) => new RegExp(`^(?:${list.join('|')})$`);
  const KEYWORD_KINDS = [
    ['control', WORDS(['if', 'else', 'elif', 'elsif', 'elseif', 'unless', 'guard', 'for', 'foreach', 'while', 'until', 'do', 'loop', 'repeat', 'switch', 'case', 'default',
      'when', 'match', 'select', 'break', 'continue', 'next', 'fallthrough', 'return', 'throw', 'raise', 'try', 'catch', 'except', 'rescue', 'finally', 'ensure', 'await',
      'yield', 'with', 'pass', 'assert', 'del', 'goto', 'defer', 'go', 'range', 'then', 'fi', 'done', 'esac', 'begin', 'end', 'import', 'export', 'from', 'as', 'use',
      'using', 'package'])],
    ['constant', WORDS(['true', 'false', 'null', 'undefined', 'nil', 'nullptr', 'None', 'True', 'False'])],
    ['self', WORDS(['this', 'self', 'super'])],
    ['wordOperator', WORDS(['new', 'delete', 'typeof', 'keyof', 'instanceof', 'in', 'of', 'is', 'and', 'or', 'not'])],
    ['primitive', WORDS(['string', 'number', 'boolean', 'any', 'unknown', 'never', 'void', 'object', 'symbol', 'bigint', 'u?int\\d*', 'float\\d*', 'double', 'bool',
      'char', 'long', 'short', 'byte', 'rune', 'error', 'str', 'list', 'dict', 'tuple'])],
    ['declaration', WORDS(['const', 'let', 'var', 'val', 'function', 'func', 'fun', 'fn', 'def', 'lambda', 'class', 'interface', 'struct', 'enum', 'type', 'trait',
      'impl', 'namespace', 'module', 'constructor'])],
    ['modifier', WORDS(['public', 'private', 'protected', 'internal', 'static', 'readonly', 'async', 'abstract', 'extends', 'implements', 'final', 'override',
      'virtual', 'declare', 'pub', 'mut', 'global', 'nonlocal'])],
  ];
  const PRIMITIVE = KEYWORD_KINDS.find(([k]) => k === 'primitive')[1];
  /* The kind of a key in the languages whose keys are not variables, by highlight.js's name of the language. */
  const KEY_KINDS = new Map([['JSON', 'key'], ['YAML', 'tag'], ['TOML, also INI', 'tag'], ['HTML, XML', 'attribute']]);

  /* The kind of a piece of code of highlight.js's scope `scope` whose text is `text`, in language `language`
     (highlight.js's name of it); '' for none of its own. */
  function kindOf(scope, text, language) {
    const s = String(scope || '');
    if (!s) return '';
    if (s === 'attr' && KEY_KINDS.has(language)) return KEY_KINDS.get(language);
    if (s === 'keyword') { const hit = KEYWORD_KINDS.find(([, re]) => re.test(text)); return hit ? hit[0] : 'keyword'; }
    if (s === 'built_in' && PRIMITIVE.test(text)) return 'primitive';
    if (s === 'string' && String(text).startsWith('{')) return '';
    if (SCOPE_KINDS.has(s)) return SCOPE_KINDS.get(s);
    const dot = s.lastIndexOf('.');
    return dot < 0 ? '' : kindOf(s.slice(0, dot), text, language);
  }

  /* highlight.js's scope of a span of its HTML by its classes: "hljs-title function_" is "title.function". */
  function scopeOf(cls) {
    const [first = '', ...rest] = String(cls || '').split(/\s+/).filter(Boolean);
    if (!first.startsWith('hljs-')) return '';
    return [first.slice(5), ...rest.map((x) => x.replace(/_+$/, ''))].join('.');
  }
  const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#x27;': "'", '&#39;': "'" };
  const unescape = (s) => s.replace(/&(?:amp|lt|gt|quot|#x27|#39);/g, (m) => ENTITIES[m]);
  /* The tree of highlight.js's HTML `html`: { scope, children }, a child being text or another such node. */
  function treeOf(html) {
    const root = { scope: '', children: [] };
    const stack = [root];
    const re = /<span class="([^"]*)">|<\/span>|([^<]+)/g;
    let m;
    while ((m = re.exec(String(html || '')))) {
      const top = stack[stack.length - 1];
      if (m[1] !== undefined) { const n = { scope: scopeOf(m[1]), children: [] }; top.children.push(n); stack.push(n); } else if (m[2] !== undefined) top.children.push(unescape(m[2]));
      else if (stack.length > 1) stack.pop();
    }
    return root;
  }
  /* The lines of the text of tree `tree`, each a list of pieces { text, kind }, in language `language`; the names and
     marks highlight.js gives no kind of their own told as the Claude Code panel's new look tells them
     (claude-code-kinds.js). */
  function linesOf(tree, language) {
    const lines = [[]];
    const whole = (n) => (typeof n === 'string' ? n : n.children.map(whole).join(''));
    const walk = (n, kind, sub) => {
      for (const c of n.children) {
        if (typeof c !== 'string') { walk(c, kindOf(c.scope, whole(c), language) || kind, c.scope === 'subst' ? c : sub); continue; }
        c.split('\n').forEach((t, i) => {
          if (i) lines.push([]);
          if (t) lines[lines.length - 1].push({ text: t, kind, scope: n.scope, sub });
        });
      }
    };
    walk(tree, '', null);
    return CK ? lines.map((l) => CK.refine(l, language)) : lines.map((l) => l.map(({ text, kind }) => ({ text, kind })));
  }

  /* The lines of a side coloured, the characters of them, and the longest a line coloured may be. */
  const SIDE_LINES = 900;
  const SIDE_CHARS = 12000;
  const LINE_CHARS = 500;
  /* File types that are words, not code: their lines stay plain. */
  const PLAIN = /^(?:text|txt|plain|plaintext|log|out|output|none|md|markdown|mdx|rmd|m|cfg|config)$/;

  /* The name highlight.js knows the language of file `path` by, from what its name ends with; '' for none. */
  function languageOf(hl, path) {
    const name = String(path || '').split(/[\\/]/).pop() || '';
    const end = name.split('.').pop().toLowerCase();
    if (!hl || typeof hl.getLanguage !== 'function' || !end || PLAIN.test(end)) return '';
    try { return hl.getLanguage(end) ? end : ''; } catch (_) { return ''; }
  }

  /* ---------- a stretch that begins inside a string ---------- */

  /* The quotes that open and close a string running over several lines, by what a file's name ends with (languageOf's
     name): three double or three single quotes in Python, three double quotes in Java, Kotlin, Scala and Swift, a
     backquote in JavaScript, TypeScript and Go. */
  const LONG_QUOTES = [
    [/\bpy[iw]?$/i, ['"""', "'''"]],
    [/\b(?:java|kts?|scala|swift)$/i, ['"""']],
    [/\b(?:[cm]?[jt]sx?|go)$/i, ['`']],
  ];
  /* What, at the end of the text before such quotes (the line above and their line up to them), makes them open a
     string: an assignment, an opening bracket, a comma, a colon, an operator, an arrow, a word a value follows, or a
     comment line; followed by up to three letters of the string's prefix and spaces. */
  const OPENERS = ['[=([{,:+\\\\&|]', '[-=]>', '\\b(?:return|yield|else|or|and|in)', '[\\n:][ \\t]*(?:#|//).*'];
  const OPENS = new RegExp(`(?:${OPENERS.join('|')})\\s*[a-z]{0,3}$`, 'i');
  /* What may follow quotes that close a string on their line: nothing, a comma, a semicolon, a closing bracket, or a
     member of the string taken. */
  const CLOSED = /^(?:[,;)\]}]|\.\w|$)/;
  /* Characters on the quotes' line, before them or after, that leave unclear which the quotes do. */
  const UNCLEAR = /['"`#\\/]|\$\{/;

  /* The quotes that open the string text `text`, of a side of a stretch of a change in language `language`, is in at
     its start, as the Claude Code panel's new look tells it from the stretch's first line and the line above that,
     `above`, which the stretch leaves out: its first line holds the language's quotes, the only ones in the side, and
     they close the string, nothing that opens one before them and what may end one after them. '' for none. */
  function openingOf(text, language, above) {
    const kinds = LONG_QUOTES.find(([re]) => re.test(String(language || '')));
    if (!kinds || typeof above !== 'string') return '';
    const s = String(text == null ? '' : text);
    const first = s.split('\n', 1)[0];
    const hits = kinds[1].map((q) => [q, first.indexOf(q)]).filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1]);
    if (!hits.length) return '';
    const [quotes, at] = hits[0];
    if (s.split(quotes).length > 2) return '';
    const before = first.slice(0, at);
    const after = first.slice(at + quotes.length).trim();
    /* A word right before a backquote that ends its line is the tag of a template it opens. */
    if (quotes === '`' && after === '' && /\S[ \t]*$/.test(before)) return '';
    if (UNCLEAR.test(before + after) || !CLOSED.test(after) || OPENS.test(`\n${above}\n${before}`)) return '';
    return quotes;
  }

  /* Whether row `r` is a line a call's row drew with its start cut off (claude-line-cut.js, its `cut`). */
  const startCut = (r) => !!r && Array.isArray(r.cut) && r.cut[0] > 0;

  /* The coloured pieces of each row of `rows` ({ k, t }) with text, by index, in language `language` (languageOf's),
     coloured by highlight.js `hl`: a removed row from the old side, any other from the new one, a line whose start was
     cut off from neither (startCut). When the first row of those carries the line above it (`above`, as the card's
     rows and a call's row keep it, claude-request-card.js cardRows), a side that begins inside a string running over
     several lines is coloured from the quotes that open it (openingOf). */
  function codeOf(hl, rows, language) {
    const list = Array.isArray(rows) ? rows : [];
    const out = new Map();
    if (!hl || !language || typeof hl.highlight !== 'function') return out;
    let name = '';
    try { const l = hl.getLanguage(language); name = (l && l.name) || ''; } catch (_) { return out; }
    const first = list.find((r) => r && (r.k === ' ' || r.k === '-' || r.k === '+') && !startCut(r));
    const above = first && typeof first.above === 'string' ? first.above : null;
    for (const side of ['-', '+']) {
      const at = [];
      list.forEach((r, i) => { if (r && (r.k === ' ' || r.k === side) && !startCut(r)) at.push(i); });
      const shown = at.slice(0, SIDE_LINES);
      const text = shown.map((i) => textOf(list[i]).replaceAll('\r', ' ')).join('\n').slice(0, SIDE_CHARS);
      if (!text.trim() || text.split('\n').some((l) => l.length > LINE_CHARS)) continue;
      const open = above == null ? '' : openingOf(text, language, above);
      let html;
      try { html = hl.highlight(open ? `${open}\n${text}` : text, { language, ignoreIllegals: true }).value; } catch (_) { continue; }
      const lines = linesOf(treeOf(html), name).slice(open ? 1 : 0);
      shown.forEach((i, n) => {
        if (!lines[n] || !lines[n].some((x) => x.kind)) return;
        if (list[i].k === side || (side === '+' && list[i].k === ' ')) out.set(i, lines[n]);
      });
    }
    return out;
  }

  /* ---------- drawing a line ---------- */

  /* Text `text` cut where its coloured pieces `tokens` ({ text, kind }) and its marks `marks` ([start, end]) begin and
     end: [{ kind, parts: [{ text, mark, start, end }] }], `mark` saying the part is marked, `start` and `end` that it
     begins or ends its mark. What the pieces do not reach is plain. */
  function pieces(text, tokens, marks) {
    const s = String(text == null ? '' : text);
    const spans = [];
    let at = 0;
    for (const t of Array.isArray(tokens) ? tokens : []) {
      if (at >= s.length) break;
      const len = String(t && t.text != null ? t.text : '').length;
      const end = Math.min(s.length, at + len);
      if (end > at) spans.push({ a: at, b: end, kind: (t && t.kind) || '' });
      at += len;
    }
    if (at < s.length) spans.push({ a: at, b: s.length, kind: '' });
    const ranges = (Array.isArray(marks) ? marks : []).filter((m) => Array.isArray(m) && m[1] > m[0]);
    return spans.map(({ a, b, kind }) => {
      const cuts = [...new Set([a, b, ...ranges.flat().filter((x) => x > a && x < b)])].sort((x, y) => x - y);
      const parts = [];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const p = cuts[i];
        const q = cuts[i + 1];
        const m = ranges.find(([x, y]) => x <= p && q <= y);
        parts.push({ text: s.slice(p, q), mark: !!m, start: !!m && p === m[0], end: !!m && q === m[1] });
      }
      return { kind, parts };
    });
  }

  /* Fills `span`, the text of a row of kind `k` ('-' or '+' for a changed one), with `text` in its coloured pieces
     (span.cc-code-<kind>) and its marked characters in ins or del (.cc-word, data-start and data-end at the ends of a
     mark), with document `doc`. Nothing to colour or mark leaves the span as it is. */
  function paintText(doc, span, text, tokens, marks, k) {
    const hasTokens = Array.isArray(tokens) && tokens.some((t) => t && t.kind);
    const hasMarks = Array.isArray(marks) && marks.length > 0 && (k === '-' || k === '+');
    if (!hasTokens && !hasMarks) return;
    const tag = k === '-' ? 'del' : 'ins';
    const nodes = [];
    for (const p of pieces(text, hasTokens ? tokens : [], hasMarks ? marks : [])) {
      const kids = p.parts.map((x) => {
        if (!x.mark) return doc.createTextNode(x.text);
        const w = doc.createElement(tag);
        w.className = 'cc-word';
        if (x.start) w.setAttribute('data-start', '');
        if (x.end) w.setAttribute('data-end', '');
        w.textContent = x.text;
        return w;
      });
      if (!p.kind) { nodes.push(...kids); continue; }
      const c = doc.createElement('span');
      c.className = `cc-code-${p.kind}`;
      c.append(...kids);
      nodes.push(c);
    }
    span.replaceChildren(...nodes);
  }

  /* What draws the rows of a change of file `path` (media/chat.js drawChange): given the change's rows, a function that
     fills the text span of row `i` with the coloured pieces `tokens` (colorsOf's) or, without them, its own colouring,
     and marks the characters `marked` (changePainter's marksOf) or, without them, those marksOf finds. */
  function painter(hl, path, doc) {
    const language = languageOf(hl, path);
    return (rows) => {
      const list = Array.isArray(rows) ? rows : [];
      const marks = marksOf(list);
      let code = null;
      return (i, span, tokens, marked) => {
        const r = list[i];
        if (!r) return;
        if (!tokens && !code) code = language ? codeOf(hl, list, language) : new Map();
        paintText(doc, span, textOf(r), tokens || code.get(i) || [], marked || marks.get(i) || [], r.k);
      };
    };
  }

  /* The file a row naming one of the files of a change names ({ k: 'f', t }: "Update a/b.js", "Move to c.js", or the
     path alone). */
  const FILE_HEAD = /^(?:(?:Add|Update|Delete) |Move to )/;
  const headPath = (r) => textOf(r).replace(FILE_HEAD, '').trim();

  /* The stretches rows `rows` of a change of file `path` are coloured in, as the Claude Code panel's new look takes those
     of a diff, each [file, start, end] (rows start to end, the end not in it): a row naming a file, starting a hunk or
     standing for unchanged lines left out ends one and is in none, and a line a call's row cut short (its `cut`) is a
     stretch of its own; `file` the file the change names or, after a row naming another, that one. */
  function stretchesOf(rows, path) {
    const list = Array.isArray(rows) ? rows : [];
    const out = [];
    let file = String(path || '');
    let start = 0;
    const close = (end, next) => {
      if (end > start) out.push([file, start, end]);
      start = next;
    };
    list.forEach((r, i) => {
      if (!r) return;
      if (r.k === 'f' || r.k === '@' || r.k === '~') {
        close(i, i + 1);
        if (r.k === 'f' && headPath(r)) file = headPath(r);
      } else if (r.cut) {
        close(i, i);
        close(i + 1, i + 1);
      }
    });
    close(list.length, list.length);
    return out;
  }

  /* The path that sets which language change `change` is coloured in: its `colorPath` when it has one (a notebook
     cell's, src/ui/view-model.js cellChange), else its own path; '' for none. */
  const paintPath = (change) => (change && typeof change.colorPath === 'string' && change.colorPath ? change.colorPath
    : change && typeof change.path === 'string' ? change.path : '');

  /* The coloured pieces of each of rows `rows` of change `change` ({ path }), by index, as a call's row draws them
     (media/claude-diff-fold.js painterOf): each stretch (stretchesOf) coloured by itself from its rows' text as drawn,
     in its file's language; a row of no stretch, or of one in no language highlight.js knows, has none. */
  function colorsOf(hl, change, rows) {
    const list = Array.isArray(rows) ? rows : [];
    const out = new Map();
    for (const [file, start, end] of stretchesOf(list, paintPath(change))) {
      const language = languageOf(hl, file);
      if (!language) continue;
      for (const [j, tokens] of codeOf(hl, list.slice(start, end), language)) out.set(start + j, tokens);
    }
    return out;
  }

  /* What draws the rows of change `change` ({ path, rows }) on a call's row or a request card (media/chat.js
     drawChange), as painter does those of one file: each stretch of the rows (stretchesOf), as the Claude Code panel's
     new look colours each stretch between those of a diff by itself, coloured and marked by itself, in the language of
     its file. The function it gives for the rows takes the same arguments as painter's. Its colorsOf(shown) gives the
     colours of rows `shown` as a call's row draws them (colorsOf above), and its marksOf(shown, index) gives, by index,
     the characters each row changed, worked out from the rows as drawn, `shown`, where `index` gives the change's row
     each of them draws (marksOf above). */
  function changePainter(hl, change, doc) {
    const path = paintPath(change);
    return (rows) => {
      const list = Array.isArray(rows) ? rows : [];
      const at = new Map();
      const stretches = stretchesOf(list, path);
      for (const [file, start, end] of stretches) {
        const paint = painter(hl, file, doc)(list.slice(start, end));
        for (let i = start; i < end; i++) at.set(i, [paint, i - start]);
      }
      const paint = (i, span, tokens, marked) => { const x = at.get(i); if (x) x[0](x[1], span, tokens, marked); };
      paint.colorsOf = (shown) => colorsOf(hl, change, shown);
      paint.marksOf = (shown, index) => {
        const drawnAt = new Map();
        (Array.isArray(index) ? index : []).forEach((x, k) => { if (x >= 0 && shown && shown[k]) drawnAt.set(x, shown[k]); });
        const out = new Map();
        for (const [, start, end] of stretches) for (const [j, m] of marksOf(list.slice(start, end), (k) => drawnAt.get(start + k))) out.set(start + j, m);
        return out;
      };
      return paint;
    };
  }

  /* Runs `draw` once box `box` is in view, as the Claude Code panel colours a change only once it is scrolled into view:
     watched by one IntersectionObserver (`Observer`) for all boxes, a box hidden (a closed row) never in view until it
     shows. Called again for the same box before that, the later `draw` takes the place of the earlier. Without an
     Observer, `draw` runs at once. */
  let seen = null;
  const waiting = new WeakMap();
  function whenSeen(box, draw, Observer) {
    if (typeof Observer !== 'function' || !box) { draw(); return; }
    if (!seen) {
      seen = new Observer((entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const d = waiting.get(e.target);
          waiting.delete(e.target);
          seen.unobserve(e.target);
          if (d) d();
        }
      });
    }
    waiting.set(box, draw);
    seen.unobserve(box);
    seen.observe(box);
  }

  /* Whether a call's row draws its change not applied, as the Claude Code panel's new look draws the change of a call
     that ended in an error (declined, failed, blocked, stopped): nothing in it coloured or filled. `item` is the call
     ({ state, outcome }). */
  function rowNotApplied(item) {
    const it = item && typeof item === 'object' ? item : {};
    return it.state === 'error' || it.state === 'aborted' || it.outcome === 'declined' || it.outcome === 'interrupted';
  }

  /* ---------- a reply's code block ---------- */

  /* A code block longer than these, in characters or lines, or with a line over LINE_CHARS, stays plain, as on the
     Claude Code panel. */
  const BLOCK_CHARS = 15000;
  const BLOCK_LINES = 1000;
  const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => HTML_ESCAPES[c]);

  /* The fence names the panel's new look takes for a shell: shell and shellscript are coloured as Bash; a terminal
     session (console, shell-session, terminal) is too, but only on its lines after a prompt, and so is a shell block
     that starts with a prompt ("$ "). */
  const SHELL_FENCES = new Set(['bash', 'sh', 'zsh', 'shell', 'shellscript']);
  const SESSION_FENCES = new Set(['console', 'shell-session', 'terminal']);
  /* For each of `lines`, whether a terminal session colours it: a line that starts with a prompt ("$ "), and the lines
     it continues onto through a backslash at its end. */
  function promptLines(lines) {
    let on = false;
    return lines.map((l) => { const mine = l.startsWith('$ ') || on; on = mine && /\\$/.test(l); return mine; });
  }

  /* The HTML of code block `code` of a reply in language `lang` (the first word after its fence), coloured by
     highlight.js `hl` in the kinds the change's lines are (span.cc-code-<kind>, media/claude-card-diff.css); '' to
     leave it plain: no language highlight.js knows, or a block over the bounds. A shell block (SHELL_FENCES) is
     coloured as Bash; in a terminal session (SESSION_FENCES) only the lines after a prompt are, and the rest stay as
     written. */
  function blockHtml(hl, code, lang) {
    const text = typeof code === 'string' ? code : '';
    let name = String(lang || '').trim().split(/\s+/)[0].toLowerCase();
    if (!hl || !name || !text || typeof hl.highlight !== 'function' || typeof hl.getLanguage !== 'function' || text.length > BLOCK_CHARS) return '';
    const lines = text.replace(/(?:\r\n|\r|\n)$/, '').split(/\r\n|\r|\n/);
    if (lines.length > BLOCK_LINES || lines.some((l) => l.length > LINE_CHARS)) return '';
    const session = SESSION_FENCES.has(name) || (SHELL_FENCES.has(name) && text.startsWith('$ '));
    if (session || SHELL_FENCES.has(name)) name = 'bash';
    const shown = session ? promptLines(lines) : null;
    /* A session's other lines go to highlight.js as spaces, so that they colour nothing and change no line's place. */
    const source = shown ? lines.map((l, i) => (shown[i] ? l : ' '.repeat(l.length))).join('\n') : text;
    let html;
    let language;
    try {
      language = hl.getLanguage(name);
      if (!language) return '';
      html = hl.highlight(source, { language: name, ignoreIllegals: true }).value;
    } catch (_) { return ''; }
    return linesOf(treeOf(html), language.name || '')
      .map((line, i) => (shown && !shown[i] ? escapeHtml(lines[i] || '')
        : line.map((p) => (p.kind ? `<span class="cc-code-${p.kind}">${escapeHtml(p.text)}</span>` : escapeHtml(p.text))).join('')))
      .join('\n');
  }

  /* ---------- the theme's colours ---------- */

  const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
  /* The kinds a theme colours; the text of code (foreground) takes the editor's text colour. */
  const THEME_KINDS = KINDS.filter((k) => k !== 'foreground');

  /* ---------- the contrast of those colours ---------- */

  /* A colour of code is drawn as it is when it stands out READABLE times from the ground it is weighed against; one
     that stands out less, down to VISIBLE, is taken towards black on a ground lighter than DARK_GROUND (in relative
     luminance), towards white on a darker one, a twentieth of the way at a time (STEPS) until it does; one that stands
     out less than VISIBLE gives way to the colour of the text around it. As the Claude Code panel's new look does. */
  const READABLE = 4.5;
  const VISIBLE = 1.5;
  const DARK_GROUND = 0.18;
  const STEPS = 20;

  /* The channels of colour `text` from 0 to 1, its alpha last if it has one: written in hex, as rgb() or rgba(), or
     transparent; null for anything else. */
  function channelsOf(text) {
    const s = String(text == null ? '' : text).trim();
    if (/^transparent$/i.test(s)) return [0, 0, 0, 0];
    if (HEX.test(s)) return (s.length > 5 ? s.slice(1).match(/../g) : [...s.slice(1)].map((c) => c + c)).map((h) => parseInt(h, 16) / 255);
    const m = /^rgba?\(([^()]*)\)$/i.exec(s);
    const parts = m ? m[1].trim().split(/\s*[,/]\s*|\s+/) : [];
    if (parts.length < 3 || parts.length > 4) return null;
    const out = parts.map((p, i) => {
      const n = Number.parseFloat(p);
      if (p.endsWith('%')) return n / 100;
      return i < 3 ? n / 255 : n;
    });
    return out.every(Number.isFinite) ? out : null;
  }
  /* Colour `top` laid over colour `under` (channels), opaque; null when neither of the two covers the other. */
  function laidOver(under, top) {
    const a = top.length > 3 ? top[3] : 1;
    const b = under.length > 3 ? under[3] : 1;
    if (a < 1 && b < 1) return null;
    return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a));
  }
  const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  /* How many times the lighter of two opaque colours stands out from the darker (1 to 21). */
  function contrastOf(a, b) {
    const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
    return (hi + 0.05) / (lo + 0.05);
  }
  /* Colour `color` (in hex) as it is drawn on opaque `ground`: itself, the colour it is taken to (as rgb()), or null
     to give way to the colour of the text. */
  function fitted(ground, color) {
    const drawn = laidOver(ground, channelsOf(color));
    const contrast = drawn ? contrastOf(ground, drawn) : NaN;
    if (!(contrast >= VISIBLE)) return null;
    if (contrast >= READABLE) return color;
    const to = luminance(ground) > DARK_GROUND ? 0 : 255;
    let step = drawn;
    for (let i = 1; i <= STEPS && contrastOf(ground, step) < READABLE; i++) step = drawn.map((v) => Math.round(v * 255 + (to - v * 255) * i / STEPS) / 255);
    return `rgb(${step.map((v) => Math.round(v * 255)).join(', ')})`;
  }
  /* The ground the colours of code are weighed against, as the panel weighs them: the page's background (--at-bg: the
     editor's in a tab, the side bar's elsewhere) under the well the panel lays there (--cc-code-well,
     media/claude-card-diff.css), wherever on the page the code is; null when the page's style cannot be read or
     neither of the two covers the other. */
  function groundOf(view, body) {
    let style = null;
    try { style = view && typeof view.getComputedStyle === 'function' ? view.getComputedStyle(body) : null; } catch (_) { style = null; }
    if (!style) return null;
    const page = channelsOf(style.getPropertyValue('--at-bg'));
    const well = channelsOf(style.getPropertyValue('--cc-code-well'));
    return page ? laidOver(page, well || [0, 0, 0, 0]) : null;
  }
  /* A colour named by a word ("green") written in hex, as a canvas reads it; any other as it is. */
  function hexOfName(view, text) {
    if (!/^[a-z]+$/i.test(text) || /^(?:currentcolor|transparent)$/i.test(text)) return text;
    let pen = null;
    try { pen = view && typeof view.OffscreenCanvas === 'function' ? new view.OffscreenCanvas(1, 1).getContext('2d') : null; } catch (_) { pen = null; }
    if (!pen) return text;
    pen.fillStyle = '#000000';
    pen.fillStyle = text;
    const read = pen.fillStyle;
    pen.fillStyle = '#ffffff';
    pen.fillStyle = text;
    return read === pen.fillStyle && HEX.test(read) ? read : text;
  }

  /*
   * Sets the theme's colours of code on the page (`doc`'s body, as --cc-code-<kind>): asks the extension (`post`) for
   * those of the theme the page is drawn in (the body's data-vscode-theme-id) when called and whenever that or the
   * theme's kind changes (`Observer`, a MutationObserver), and takes the answer it gives last (`listen`, a 'codeColors'
   * message). A kind the theme gives no colour is drawn in the colour of the text around it; one the answer does not
   * name keeps the page's own (Visual Studio Code's Dark+ or Light+). Each of those colours, and the text of code's,
   * is first weighed against the page's ground (groundOf) and taken to one that stands out enough from it (fitted),
   * the theme's and the page's alike. A theme whose modifiers are bold sets data-cc-bold-keywords.
   */
  function followThemeColors({ doc, post, listen, Observer }) {
    const body = doc && doc.body;
    if (!body || typeof post !== 'function' || typeof listen !== 'function') return null;
    const view = doc.defaultView || null;
    let ask = 0;
    let set = [];
    const put = (k, v) => {
      body.style.setProperty(`--cc-code-${k}`, v);
      if (!set.includes(k)) set.push(k);
    };
    const clear = () => {
      for (const k of set) body.style.removeProperty(`--cc-code-${k}`);
      set = [];
      body.removeAttribute('data-cc-bold-keywords');
    };
    const request = () => {
      ask++;
      post({ type: 'codeColors', themeId: (body.dataset && body.dataset.vscodeThemeId) || '', ask });
    };
    listen((m) => {
      if (!m || m.type !== 'codeColors' || m.ask !== ask) return;
      clear();
      const colors = m.colors && typeof m.colors === 'object' ? m.colors : {};
      const ground = groundOf(view, body);
      const given = THEME_KINDS.filter((k) => Object.prototype.hasOwnProperty.call(colors, k));
      for (const k of given) {
        const c = typeof colors[k] === 'string' && HEX.test(colors[k]) ? colors[k] : null;
        put(k, (c && ground ? fitted(ground, c) : c) || 'currentColor');
      }
      if (ground) {
        const style = view.getComputedStyle(body);
        const own = THEME_KINDS.filter((k) => !given.includes(k)).map((k) => [k, hexOfName(view, style.getPropertyValue(`--cc-code-${k}`).trim())]);
        for (const [k, c] of own) {
          const f = HEX.test(c) ? fitted(ground, c) || 'currentColor' : c;
          if (f !== c) put(k, f);
        }
        const text = style.getPropertyValue('--vscode-editor-foreground').trim();
        const f = HEX.test(text) ? fitted(ground, text) || text : text;
        if (f !== text) put('foreground', f);
      }
      if (m.boldKeywords === true) body.setAttribute('data-cc-bold-keywords', '');
    });
    request();
    let watch = null;
    if (typeof Observer === 'function') {
      watch = new Observer(() => { clear(); request(); });
      watch.observe(body, { attributes: true, attributeFilter: ['data-vscode-theme-id', 'data-vscode-theme-kind'] });
    }
    return { ask: () => ask, stop: () => { if (watch) watch.disconnect(); } };
  }

  return { piecesOf, diffPieces, alike, partners, letterTrim, changedIn, marksOf, KINDS, kindOf, scopeOf, treeOf, linesOf, languageOf, openingOf, codeOf, pieces, paintText, paintPath,
    painter, stretchesOf, colorsOf, changePainter, whenSeen, rowNotApplied, blockHtml, channelsOf, contrastOf, fitted, groundOf, followThemeColors, SIDE_LINES, SIDE_CHARS, LINE_CHARS,
    DIFF_CELLS, BLOCK_CHARS, BLOCK_LINES, READABLE, VISIBLE };
}));
