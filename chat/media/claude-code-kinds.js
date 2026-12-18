// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The kinds of the names and marks of a line of code that highlight.js leaves without a kind of their own, as the
 * Claude Code panel's new look tells them in the languages it colours token by token, for media/claude-card-diff.js
 * (linesOf), so that a change's lines and a reply's code blocks colour them as the panel does. The tests require this
 * file; the page loads it as window.ClaudeCodeKinds before claude-card-diff.js.
 *
 * - A name (nameKind) is a function when a bracket opens right after it, unless it follows a word that makes a new
 *   thing or a class, or when it follows a word that declares a function; a property when a single dot is right before
 *   it; in a script, a tag or an attribute when it stands in markup; a type when it starts with a capital letter that a
 *   small one follows; a variable otherwise. The names of JavaScript's and TypeScript's own types of value, and of
 *   Rust's, are primitives; Python's `self` and `super`, but as a member, are its own, a parameter's too.
 * - A run of marks (marksKind) is an operator, but a script's arrow is a declaration, and an angle bracket alone, or a
 *   script's colon, is one only with a space on each side.
 * - In Python a minus right before a number is part of the number, a decorator is a function, and an expression set
 *   into a string is a variable from its opening brace to its closing one, but for a conversion or a format after an
 *   exclamation mark, a colon or an equals sign, which is a string. In the other languages a number's minus is an
 *   operator.
 * - The names of a language's own types of value (PRIMITIVES) are primitives, whatever highlight.js takes them for.
 *
 * refine(line, name) takes the pieces of a line ({ text, kind, scope, sub }: highlight.js's scope of the text, '' for
 * none, and its node of the expression set into a string the text is in, if any) in highlight.js's language `name` and
 * gives them as { text, kind }, the same text in order, pieces of one kind side by side joined. It tells the pieces
 * without a kind (plain text, a function's parameters) and those of an expression set into a string by their names and
 * marks, and, in JavaScript, TypeScript and Python, the names highlight.js knows as built in or as classes as any other
 * name, keeping those that are the language's own types and `this`, `self` and `super` (Python's but as a member,
 * which is a property). A language not in LANGUAGES
 * keeps its pieces.
 *
 * A shell line (highlight.js's Bash, which also covers sh and zsh) gets its kinds as the panel's new look gives them
 * (shellLine). The parts highlight.js gives no kind, and the words it marks as shell built-ins or literals, are cut
 * into runs the way the panel cuts a shell line, and each run gets the panel's kind: an option after a space (-x,
 * --month) is a constant; a shell keyword gets its keyword's kind (export, if, then and done are control words, `in` a
 * word operator, `function` a declaration, exit, set and unset keywords); the name of a common program (node, git,
 * npm, echo…) is a function; a number is a number; a run of |, &, < and > is an operator; a command substitution
 * $( ) is a variable. A word with a dash inside it, such as brazil-build, and anything else stays plain. A script's
 * first line (#!) is a comment; strings, variables and comments keep highlight.js's kinds.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeCodeKinds = api;
}(typeof self !== 'undefined' ? self : this, () => {
  /* The languages told so, by highlight.js's name of them. */
  const LANGUAGES = new Map([
    ['JavaScript', 'javascript'], ['TypeScript', 'typescript'], ['Python', 'python'], ['Java', 'java'], ['C', 'c'], ['C++', 'cpp'], ['C#', 'csharp'],
    ['Go', 'go'], ['Rust', 'rust'], ['Kotlin', 'kotlin'], ['Swift', 'swift'],
  ]);
  /* The languages whose built-in names are told as any other name. */
  const PLAIN_BUILT_INS = new Set(['javascript', 'typescript', 'python']);
  const SCRIPT_TYPES = /^(?:Number|String|Boolean|Date|Error|Symbol|Array|Object|RegExp|BigInt)$/;
  /* A language's names of its own types of value, which are primitives where they are not a member of something. */
  const PRIMITIVES = { javascript: SCRIPT_TYPES, typescript: SCRIPT_TYPES, rust: /^(?:[iuf](?:\d+|size)|str|bool|char|Some|None|Ok|Err)$/ };
  /* A name, but not the dollar that opens a script's expression in a template; a run of marks, in Python without the
     colon and the question mark, which are not among its operators; or any other character. */
  const NAME = '(?:[\\p{L}_]|\\$(?!\\{))[\\p{L}\\p{N}_$]*';
  const TOKENS = {
    python: new RegExp(`(${NAME})|([=<>!&|+\\-*/%^~]+)|([^])`, 'gu'),
    other: new RegExp(`(${NAME})|([=<>!~?:&|+\\-*/^%]+)|([^])`, 'gu'),
  };
  const ONE_NAME = new RegExp(`^${NAME}$`, 'u');
  const OPERATOR = /^(?::=|[=<>!&|+\-*/%^~?]+)$/;
  const SELF = /^(?:this|self|super)$/;
  /* Python's words for the object itself and its parent class, which are its own wherever they stand but as a member:
     a parameter's `self` as much as `self.size`, and `super` before its bracket. */
  const PYTHON_SELF = /^(?:self|super)$/;
  /* An expression set into a Python string: its opening brace and what follows up to a quote, a conversion, a format,
     an equals sign or its closing brace; what it has of those before that brace; the brace. */
  const PYTHON_EXPRESSION = /^(\{[^}':!=]+)([!:=][^}]*)?(\})$/;

  const isScript = (id) => id === 'javascript' || id === 'typescript';

  /* The kind a script's name gives itself where it stands in markup, by the text before it and after it: a tag after
     an opening angle bracket, an attribute before an equals sign and a value; '' for neither. */
  function markupKind(before, after) {
    if (/<\/$|(?:^|[\s(>{}])<$/.test(before) && /^(?:\s*(?:$|\/?>)|\s+[\w{])/.test(after)) return 'tag';
    return /\s$/.test(before) && (before.trim() === '' || /<\w/.test(before)) && /^=["'{]/.test(after) ? 'attribute' : '';
  }

  /* The kind of name `word`, from `start` to `end` of line `line`, in language `id` (LANGUAGES' value). */
  function nameKind(word, line, start, end, id) {
    const before = line.slice(0, start);
    const member = line[start - 1] === '.' && line[start - 2] !== '.';
    if (!member && id === 'python' && PYTHON_SELF.test(word)) return 'self';
    if (!member && PRIMITIVES[id] && PRIMITIVES[id].test(word)) return 'primitive';
    if (line[end] === '(' && !/\b(?:new|class|record) $/.test(before)) return 'function';
    if (member) return 'property';
    if (/\b(?:function\*?|fn|func|fun) $/.test(before)) return 'function';
    if (isScript(id) && /^[a-z]/.test(word)) {
      const m = markupKind(before, line.slice(end));
      if (m) return m;
    }
    return /^[A-Z](?:\w*[a-z]|$)/.test(word) ? 'type' : 'variable';
  }

  /* The kind of run of marks `run`, from `start` to `end` of line `line`, in language `id`; '' for none. */
  function marksKind(run, line, start, end, id) {
    const script = isScript(id);
    if (run === '=>' && script) return 'declaration';
    if (script && /<\/|\/>/.test(line.slice(Math.max(0, start - 1), end + 1))) return '';
    const spaced = line[start - 1] === ' ' && line[end] === ' ';
    if (id !== 'python' && (run === '<' || run === '>')) return spaced ? 'operator' : '';
    if (run === ':') return script && spaced ? 'operator' : '';
    return OPERATOR.test(run) ? 'operator' : '';
  }

  /* Text `text`, from `start` of line `line`, cut into its names, its runs of marks and the rest, each with its kind;
     the rest of kind `base`. In Python a minus that ends the text, a number right after it (`next`, the piece that
     follows), is of the number's kind. */
  function cut(text, start, line, id, base, next) {
    const out = [];
    const put = (t, kind) => {
      const last = out[out.length - 1];
      if (last && last.kind === kind && kind === base) last.text += t;
      else out.push({ text: t, kind });
    };
    const re = TOKENS[id === 'python' ? 'python' : 'other'];
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const s = start + m.index;
      const e = s + m[0].length;
      if (m[1] !== undefined) { put(m[1], nameKind(m[1], line, s, e, id)); continue; }
      if (m[2] === undefined) { put(m[0], base); continue; }
      let run = m[2];
      const numbered = id === 'python' && run.endsWith('-') && e === start + text.length && next && next.kind === 'number' && /^[\d.]/.test(next.text);
      if (numbered) run = run.slice(0, -1);
      if (run) put(run, marksKind(run, line, s, s + run.length, id) || base);
      if (numbered) out.push({ text: '-', kind: 'number' });
    }
    return out;
  }

  /* ---------- a shell's line ---------- */

  /* The kinds of the shell's keywords, matched in any letter case. */
  const SHELL_KEYWORDS = new Map([
    ...['if', 'then', 'do', 'else', 'elif', 'while', 'until', 'for', 'esac', 'fi', 'done', 'export'].map((w) => [w, 'control']),
    ['in', 'wordOperator'], ['function', 'declaration'], ...['exit', 'set', 'unset', 'fin', 'fil'].map((w) => [w, 'keyword']),
  ]);
  /* Programs whose names are coloured as functions wherever they stand, matched in any letter case. */
  const SHELL_PROGRAMS = new Set(['ab', 'awk', 'bash', 'beep', 'cat', 'cc', 'cd', 'chown', 'chmod', 'chroot', 'clear', 'cp', 'curl', 'cut', 'diff',
    'echo', 'find', 'gawk', 'gcc', 'get', 'git', 'grep', 'hg', 'kill', 'killall', 'ln', 'ls', 'make', 'mkdir', 'openssl', 'mv', 'nc', 'node', 'npm',
    'ping', 'ps', 'restart', 'rm', 'rmdir', 'sed', 'service', 'sh', 'shopt', 'shred', 'source', 'sort', 'sleep', 'ssh', 'start', 'stop', 'su', 'sudo',
    'svn', 'tee', 'telnet', 'top', 'touch', 'vi', 'vim', 'wall', 'wc', 'wget', 'who', 'write', 'yes', 'zsh']);
  /* The runs a shell's line is cut into, each tried where the last ended, in this order; the kind each gives its run,
     `space` saying whether a space is right before it. An option starts with a dash only after a space; elsewhere its
     dashes are a run of marks, and what follows them the next run. */
  const SHELL_RUNS = [
    [/\$\((?:[^()]|\([^()]*\))*\)/y, () => 'variable'],
    [/[a-zA-Z]\w+(?:-+\w+)+/y, () => ''],
    [/(?:-+\w+)+/y, (t, space) => (space ? 'constant' : null)],
    [/[a-zA-Z]\w*/y, (t) => SHELL_KEYWORDS.get(t.toLowerCase()) || (SHELL_PROGRAMS.has(t.toLowerCase()) ? 'function' : '')],
    [/\s+/y, () => ''],
    [/[{}[\]()]/y, () => ''],
    [/[=><!~?&|+\-*/^;.,]+/y, (t) => (/^[|&<>]+$/.test(t) ? 'operator' : '')],
    [/\d*\.\d+(?:[eE][-+]?\d+)?|0[xX][0-9a-fA-F_]*[0-9a-fA-F]|\d+/y, () => 'number'],
    [/[^]/y, () => ''],
  ];
  /* Cuts `text`, part of a shell line, into those runs with their kinds; `before` is the character just before it. */
  function shellRuns(text, before) {
    const out = [];
    for (let at = 0; at < text.length;) {
      const space = at ? /\s/.test(text[at - 1]) : /\s/.test(before || '');
      for (const [re, kindOf] of SHELL_RUNS) {
        re.lastIndex = at;
        const m = re.exec(text);
        const kind = m ? kindOf(m[0], space) : null;
        if (kind === null) continue;
        out.push({ text: m[0], kind });
        at += m[0].length;
        break;
      }
    }
    return out;
  }
  /* Gives the pieces `list` of a shell line ([{ text, kind, scope }]) the kinds the panel's new look gives them. */
  function shellLine(list) {
    const whole = list.map((p) => p.text).join('');
    const out = [];
    let at = 0;
    for (const p of list) {
      const start = at;
      at += p.text.length;
      const scope = p.scope || '';
      if (!p.kind || scope === 'built_in' || scope === 'literal') out.push(...shellRuns(p.text, whole[start - 1]));
      else if (scope === 'subst') out.push({ text: p.text, kind: 'variable' });
      else if (scope === 'meta') out.push({ text: p.text, kind: 'comment' });
      else out.push({ text: p.text, kind: p.kind });
    }
    return out;
  }

  /* Merges neighbouring pieces of the same kind into one, as the panel's tokens are merged. */
  const joined = (list) => list.reduce((acc, p) => {
    const last = acc[acc.length - 1];
    if (last && last.kind === p.kind) last.text += p.text;
    else acc.push({ text: p.text, kind: p.kind });
    return acc;
  }, []);

  /*
   * The pieces of line `line` ([{ text, kind, scope }]) in highlight.js's language `name`, their names and marks told
   * as the Claude Code panel's new look tells them: [{ text, kind }], '' for no kind.
   */
  function refine(line, name) {
    const list = (Array.isArray(line) ? line : []).filter((p) => p && typeof p.text === 'string');
    if (name === 'Bash') return joined(shellLine(list));
    const id = LANGUAGES.get(name);
    if (!id) return list.map((p) => ({ text: p.text, kind: p.kind || '' }));
    const whole = list.map((p) => p.text).join('');
    const out = [];
    let at = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const start = at;
      at += p.text.length;
      const kind = p.kind || '';
      const scope = p.scope || '';
      /* A Python expression set into a string (`sub`, highlight.js's node of it), with all its pieces on this line. */
      if (id === 'python' && p.sub) {
        let j = i;
        let text = '';
        while (j < list.length && list[j].sub === p.sub) text += list[j++].text;
        const e = PYTHON_EXPRESSION.exec(text);
        if (e) {
          out.push(...[[e[1], 'variable'], [e[2] || '', 'string'], [e[3], 'variable']].filter(([t]) => t).map(([t, k]) => ({ text: t, kind: k })));
          at = start + text.length;
          i = j - 1;
          continue;
        }
      }
      if (!kind) { out.push(...cut(p.text, start, whole, id, '', list[i + 1])); continue; }
      if (scope === 'subst') { out.push(...cut(p.text, start, whole, id, kind, list[i + 1])); continue; }
      if (id === 'python' && scope === 'meta') { out.push({ text: p.text, kind: 'function' }); continue; }
      const member = whole[start - 1] === '.' && whole[start - 2] !== '.';
      if (PRIMITIVES[id] && !member && kind !== 'string' && kind !== 'comment' && PRIMITIVES[id].test(p.text)) { out.push({ text: p.text, kind: 'primitive' }); continue; }
      if (kind === 'number' && id !== 'python' && /^-[\d.]/.test(p.text)) {
        out.push({ text: '-', kind: marksKind('-', whole, start, start + 1, id) }, { text: p.text.slice(1), kind });
        continue;
      }
      const builtIn = (scope === 'built_in' && kind !== 'primitive') || (scope === 'variable.language' && (!SELF.test(p.text) || id === 'python')) || /^title\.class\b/.test(scope);
      if (builtIn && PLAIN_BUILT_INS.has(id) && ONE_NAME.test(p.text)) { out.push({ text: p.text, kind: nameKind(p.text, whole, start, at, id) }); continue; }
      out.push({ text: p.text, kind });
    }
    return joined(out);
  }

  return { refine, nameKind, marksKind, markupKind, shellRuns, LANGUAGES };
}));
