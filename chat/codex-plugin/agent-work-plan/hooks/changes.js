// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/changes.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Whether a tool call changed something, as against looking at something.
 *
 * Both reminders ask it - the one at the end of a turn, about the whole turn, and the one when a turn starts working,
 * about each batch of calls - so it is written once. Two copies of a judgement this delicate would be tuned apart one
 * false alarm at a time, and the two reminders would then disagree about the same call with nothing saying which was
 * right.
 */
const fs = require('fs');
const { PyFloat, py_float, json_dumps, search, run_cli } = require('./pycompat');

// Tools that change something by definition, and the names a shell call goes by, as the agent names them (plan_agent).
// Everything else - reading, searching, fetching, measuring - is a turn looking at the world rather than altering it,
// and owes the plan nothing.
const { AGENT, CHANGING_TOOLS, SHELL_TOOLS } = require('./plan_agent');

// The patterns read a word character, a space and a digit as Unicode does, not as JavaScript's ASCII \w, \s and \d:
// a word character is a letter, a number or an underscore, so a command name glued to a letter of another script is not
// a command; a space is any Unicode space, U+001C-U+001F and U+0085 among them and U+FEFF not; a digit is any decimal
// digit. \b is written as the lookaround it is beside a word character: no word character before it, or none after.
const WORD = String.raw`\p{L}\p{N}_`;
const SPACE = String.raw`\t\n\v\f\r \x1c-\x1f\x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000`;
const DIGIT = String.raw`\p{Nd}`;
const S = `[${SPACE}]`;
const STARTS = `(?<![${WORD}])`;
const ENDS = `(?![${WORD}])`;

// The letters that match more than their two ASCII cases when case is ignored: dotted and dotless I, the Kelvin sign
// and the long s.
const CASE_EXTRA = { i: '\u0130\u0131', k: '\u212a', s: '\u017f' };
/* A pattern matching `word` in any case. */
function anyCase(word) {
  return [...word].map((c) => {
    if (!/[A-Za-z]/.test(c)) return c;
    const lower = c.toLowerCase();
    return `[${lower}${c.toUpperCase()}${CASE_EXTRA[lower] || ''}]`;
  }).join('');
}
// The cmdlets that write.
const CMDLETS = ['Remove-Item', 'Set-Content', 'Add-Content', 'Clear-Content', 'Out-File', 'New-Item', 'Copy-Item',
  'Move-Item', 'Rename-Item', 'Set-Item', 'Expand-Archive', 'Compress-Archive'];

// A shell command that changes something. Bash cannot be judged by its name, so it is judged by what it runs, and the
// uncertain cases are resolved towards silence: a command this misses makes a reminder miss a turn, while a command it
// wrongly catches puts the reminder back on the turns it was just taken off.
//
// Matched after shell_words, which turns each quoted string into one word and drops here-document bodies; on the raw
// text `awk '$3 > 5'`, `grep 'p->next'` and `grep 'rm '` would count as writes. A redirect must start a shell word and
// may have a descriptor (`2> err.log`); it does not count when it targets another descriptor (`2>&1`), /dev/, or a
// number, which is an arithmetic comparison. A PowerShell command changes something through the commands above, which
// PowerShell has aliases of, or through the cmdlets that write, whatever their case.
const CHANGING_SHELL = new RegExp(
  String.raw`${STARTS}git${S}+(commit|add|push|mv|rm|apply|checkout|reset|revert|tag|stash)${ENDS}`
  + String.raw`|${STARTS}(tee|mkdir|rmdir|touch|mv|cp|rm|chmod|chown|ln|truncate|install)${S}`
  + String.raw`|${STARTS}sed${S}+-i`
  + String.raw`|(?:^|(?<=[${SPACE}|;&]))${DIGIT}?>>?${S}*(?![${DIGIT}&=(\-]|/dev/)[^${SPACE}|;&]`
  + String.raw`|${STARTS}(?:${CMDLETS.map(anyCase).join('|')})${ENDS}`,
  'u',
);
// A file opened for writing by an inline or here-document script, so this runs on the whole command. Only the mode
// argument counts: open(path) and open(path, "rb") are reads, whatever the file name.
const WRITING_OPEN = new RegExp(
  String.raw`${STARTS}open\(${S}*(?:[^,()'"]|'[^']*'|"[^"]*"|\([^()]*\))+,${S}*(?:mode${S}*=${S}*)?['"][^'"]*[wax]`
  + String.raw`|${STARTS}open\([^)]*${STARTS}mode${S}*=${S}*['"][^'"]*[wax]`
  + String.raw`|\.open\(${S}*(?:mode${S}*=${S}*)?['"][^'"]*[wax]`,
  'u',
);
const HEREDOC = /(?<!<)<<(?!<)-?[ \t]*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1[^\n]*/u;
// An escaped character is any but a newline: a backslash before a carriage return or U+2028 escapes it too.
const QUOTED = /'[^']*'|"(?:[^"\\]|\\[^\n])*"/u;
const HEREDOC_FROM = new RegExp(HEREDOC.source, 'gu');
const QUOTED_ALL = new RegExp(QUOTED.source, 'gu');

/**
 * `command` with each here-document's body left out and each quoted string made a single word.
 *
 * The placeholder word keeps `> "out file"` a redirect with a target.
 */
function shell_words(command) {
  if (typeof command !== 'string') throw new TypeError('expected string or bytes-like object');
  const out = [];
  let pos = 0;
  for (;;) {
    HEREDOC_FROM.lastIndex = pos;
    const m = HEREDOC_FROM.exec(command);
    if (!m) {
      out.push(command.slice(pos));
      break;
    }
    const after = m.index + m[0].length;
    out.push(command.slice(pos, after));
    // The body ends at a line holding only the delimiter. A line ends at a newline alone, not at a carriage return, so
    // a delimiter followed by \r does not end it. The delimiter is letters, digits and underscores, which stand for
    // themselves in a pattern.
    const end = new RegExp(String.raw`(?<![^\n])[ \t]*${m[2]}[ \t]*(?![^\n])`, 'gu');
    end.lastIndex = after;
    const e = end.exec(command);
    if (!e) break;
    pos = e.index + e[0].length;
  }
  return out.join('').replace(QUOTED_ALL, 'Q');
}

/* True when a call of this tool with this input altered something. */
function changes(name, tool_input) {
  if (CHANGING_TOOLS.includes(name)) return true;
  if (SHELL_TOOLS.includes(name)) {
    const command = shell_command(tool_input);
    return Boolean(command) && Boolean(search(CHANGING_SHELL, shell_words(command)) || search(WRITING_OPEN, command));
  }
  return false;
}

/* What json.loads raises for text that is not JSON. */
class JSONDecodeError extends Error {}

/**
 * The value of JSON `text` as json.loads gives it: NaN, Infinity and -Infinity are numbers, a whole number is a
 * BigInt and one written with a fraction or an exponent a PyFloat (so that each is written back as it was read), an
 * object is a Map in the order of its keys. Throws JSONDecodeError for text that is not JSON.
 */
function loads(text) {
  const NUMBER = /-?(?:0|[1-9][0-9]*)(\.[0-9]+)?([eE][-+]?[0-9]+)?/y;
  const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
  const WORDS = [['null', null], ['true', true], ['false', false], ['NaN', NaN], ['Infinity', Infinity],
    ['-Infinity', -Infinity]];
  let i = 0;
  const fail = () => { throw new JSONDecodeError(`not JSON at ${i}`); };
  const skip = () => { while (i < text.length && ' \t\n\r'.includes(text[i])) i += 1; };
  const string = () => {
    i += 1;
    let out = '';
    for (;;) {
      if (i >= text.length) fail();
      const c = text[i];
      if (c === '"') { i += 1; return out; }
      if (c.charCodeAt(0) < 0x20) fail();
      if (c !== '\\') { out += c; i += 1; continue; }
      const e = text[i + 1];
      if (e === 'u') {
        const hex = text.slice(i + 2, i + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail();
        out += String.fromCharCode(parseInt(hex, 16));
        i += 6;
      } else if (e !== undefined && Object.prototype.hasOwnProperty.call(ESCAPES, e)) {
        out += ESCAPES[e];
        i += 2;
      } else fail();
    }
  };
  const value = () => {
    const c = text[i];
    if (c === '"') return string();
    if (c === '{') {
      const obj = new Map();
      i += 1;
      skip();
      if (text[i] === '}') { i += 1; return obj; }
      for (;;) {
        if (text[i] !== '"') fail();
        const key = string();
        skip();
        if (text[i] !== ':') fail();
        i += 1;
        skip();
        obj.set(key, value());
        skip();
        if (text[i] === '}') { i += 1; return obj; }
        if (text[i] !== ',') fail();
        i += 1;
        skip();
      }
    }
    if (c === '[') {
      const arr = [];
      i += 1;
      skip();
      if (text[i] === ']') { i += 1; return arr; }
      for (;;) {
        arr.push(value());
        skip();
        if (text[i] === ']') { i += 1; return arr; }
        if (text[i] !== ',') fail();
        i += 1;
        skip();
      }
    }
    for (const [word, v] of WORDS) {
      if (text.startsWith(word, i)) {
        i += word.length;
        return typeof v === 'number' ? py_float(v) : v;
      }
    }
    NUMBER.lastIndex = i;
    const m = NUMBER.exec(text);
    if (!m) fail();
    i = NUMBER.lastIndex;
    return m[1] || m[2] ? py_float(Number(m[0])) : BigInt(m[0]);
  };
  skip();
  const got = value();
  skip();
  if (i !== text.length) fail();
  return got;
}

/* Whether `v` is a dict: a Map, or an object of no class. pycompat's is_dict takes no Map; loads() here gives one. */
function isDict(v) {
  if (v instanceof Map) return true;
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
const hasKey = (d, k) => (d instanceof Map ? d.has(k) : Object.prototype.hasOwnProperty.call(d, k));
const valueOf = (d, k) => (hasKey(d, k) ? (d instanceof Map ? d.get(k) : d[k]) : null);

/* repr() of float `n`: the shortest form that reads back as `n`, in fixed notation from 1e-4 to 1e16. */
function floatRepr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  const abs = Math.abs(n);
  if (abs !== 0 && (abs >= 1e16 || abs < 1e-4)) {
    const [m, e] = n.toExponential().split('e');
    const exp = Number(e);
    return `${m}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  if (Object.is(n, -0)) return '-0.0';
  const s = String(n);
  return s.includes('.') ? s : `${s}.0`;
}

/* The characters repr() writes as an escape outside ASCII: controls, formats, surrogates, private use, unassigned, and
   the separators. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
const hex = (c, width) => c.toString(16).padStart(width, '0');

/* repr() of string `s`: in single quotes, or double ones when it holds a single quote and no double one. */
function strRepr(s) {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = q;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (ch === q || ch === '\\') out += `\\${ch}`;
    else if (ch === '\t') out += '\\t';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (c < 0x20 || c === 0x7f) out += `\\x${hex(c, 2)}`;
    else if (c < 0x7f || !UNPRINTABLE.test(ch)) out += ch;
    else if (c <= 0xff) out += `\\x${hex(c, 2)}`;
    else if (c <= 0xffff) out += `\\u${hex(c, 4)}`;
    else out += `\\U${hex(c, 8)}`;
  }
  return out + q;
}

/* repr() of a value read from JSON. A JavaScript number is an int when it is whole. */
function pyRepr(v) {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'bigint') return String(v);
  if (typeof v === 'number') return Number.isInteger(v) ? BigInt(v).toString() : floatRepr(v);
  if (v instanceof PyFloat) return floatRepr(v.value);
  if (typeof v === 'string') return strRepr(v);
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  const entries = v instanceof Map ? [...v.entries()] : Object.entries(v);
  return `{${entries.map(([k, x]) => `${pyRepr(k)}: ${pyRepr(x)}`).join(', ')}}`;
}

/* str() of a value read from JSON. */
const pyStr = (v) => (typeof v === 'string' ? v : pyRepr(v));

/**
 * The command line of a shell call, whichever shape it arrives in.
 *
 * A hook is handed {"command": "..."}; a rollout records exec_command's arguments as a JSON string with `cmd`, and the
 * older shell tool's as a list of words.
 */
function shell_command(tool_input) {
  let given = tool_input;
  if (typeof given === 'string') {
    try {
      given = loads(given);
    } catch (e) {
      if (e instanceof JSONDecodeError) return tool_input;
      throw e;
    }
  }
  if (!isDict(given)) return '';
  const command = hasKey(given, 'command') ? valueOf(given, 'command') : valueOf(given, 'cmd');
  if (Array.isArray(command)) return command.map(pyStr).join(' ');
  return typeof command === 'string' ? command : '';
}

const READS = [
  "awk '$3 > 5' f",
  "grep -n 'p->next' x.c",
  "jq '.items | length > 3' f",
  "python3 -c \"open('agents.json').read()\"",
  "git log | grep 'rm '",
  "python3 -c \"if n >= 4: print(1)\"",
  "python3 -c \"if a <= b and c => d: pass\"",
  "grep -c foo bar | sed 's/^/  /'",
  "node test/check.js 2>&1 | tail -1",
  "ls -d ~/x > /dev/null 2>&1; echo ok",
  "git log --format=\"%h\" -S \"foo\" | tail -3",
  "git status --short",
  "echo done >&2",
  "(( n > 5 )) && echo big",
  "python3 - <<'EOF'\nimport json\nrows = json.load(open('a.json'))\nprint(len([r for r in rows if r['n'] > 3]))\nEOF",
  "python3 -c \"print(open('w.txt', 'rb').read())\"",
];
const WRITES = [
  "echo hi > /tmp/a",
  "echo hi >> notes.txt",
  "git commit -m x",
  "git add .",
  "cp a b",
  "rm -rf build",
  "sed -i \"s/a/b/\" f",
  "mkdir -p out && touch out/x",
  "make 2> err.log",
  "make &> build.log",
  "echo x > \"out file.txt\"",
  "cat > notes.md <<'EOF'\nthe count >= 4 and a > b\nEOF",
  "git commit -m \"$(cat <<'EOF'\nFix the thing\nEOF\n)\"",
  "python3 -c \"open('out.txt', 'w').write('x')\"",
  "python3 -c \"open(os.path.join(d, f), mode='a').write('x')\"",
  "python3 - <<'EOF'\nfrom pathlib import Path\nPath('x').open('w').write('y')\nEOF",
  "python3 fix.py > plan.json",
];
// The same through every name a shell call goes by, in the words a PowerShell command changes or reads something
// with: Claude Code's PowerShell tool, and the commands Codex and Antigravity run in PowerShell on Windows.
const PS_READS = [
  "Get-ChildItem -Recurse src | Select-Object -First 5",
  "Get-Content a.txt",
  "Select-String -Pattern 'Remove-Item' -Path x.ps1",
];
const PS_WRITES = [
  "Remove-Item -Recurse build",
  "Set-Content notes.txt 'x'",
  "'x' | Out-File a.txt",
  "New-Item -ItemType Directory out",
  "copy-item a b",
  "git commit -m x",
];

const STDOUT = { out: (t) => { fs.writeSync(1, String(t)); } };

function selftest(io = STDOUT) {
  const print = (t) => io.out(`${t}\n`);
  const wrong = READS.filter((c) => changes('Bash', { command: c }));
  const missed = WRITES.filter((c) => !changes('Bash', { command: c }));
  // A shell call recorded under another name has its arguments as a JSON string with `cmd`.
  for (const shell of SHELL_TOOLS.slice(1)) {
    wrong.push(...READS.slice(0, 3).filter((c) => changes(shell, json_dumps({ cmd: c }))));
    missed.push(...WRITES.slice(0, 3).filter((c) => !changes(shell, json_dumps({ cmd: c }))));
  }
  missed.push(...CHANGING_TOOLS.filter((tool) => !changes(tool, '*** Begin Patch')));
  for (const shell of SHELL_TOOLS) {
    const shape = ['Bash', 'PowerShell'].includes(shell) ? (c) => ({ command: c }) : (c) => json_dumps({ cmd: c });
    wrong.push(...PS_READS.filter((c) => changes(shell, shape(c))));
    missed.push(...PS_WRITES.filter((c) => !changes(shell, shape(c))));
  }
  if (AGENT === 'Claude Code' && !SHELL_TOOLS.includes('PowerShell')) missed.push("Claude Code's PowerShell tool");
  // Codex's shell_command tool, whose rollout records its arguments as a JSON string with `command`.
  if (AGENT === 'Codex') {
    if (!SHELL_TOOLS.includes('shell_command')) missed.push("Codex's shell_command tool");
    else {
      const shaped = (c) => json_dumps({ command: c, workdir: '/w' });
      wrong.push(...READS.slice(0, 3).filter((c) => changes('shell_command', shaped(c))));
      missed.push(...WRITES.slice(0, 3).filter((c) => !changes('shell_command', shaped(c))));
    }
  }
  for (const c of wrong) print(`FAIL read-only, counted as a change: ${pyRepr(c)}`);
  for (const c of missed) print(`FAIL a change, counted as read-only: ${pyRepr(c)}`);
  print(`PASS ${READS.length + PS_READS.length * SHELL_TOOLS.length - wrong.length} read-only commands`);
  print(`PASS ${WRITES.length + PS_WRITES.length * SHELL_TOOLS.length - missed.length} changing commands`);
  print(!wrong.length && !missed.length ? 'all checks pass' : `${wrong.length + missed.length} checks FAILED`);
  return wrong.length || missed.length ? 1 : 0;
}

function main(argv, io) {
  return argv.includes('--selftest') ? selftest(io) : 0;
}

module.exports = {
  AGENT, CHANGING_TOOLS, SHELL_TOOLS, CHANGING_SHELL, WRITING_OPEN, HEREDOC, QUOTED, shell_words, changes,
  shell_command, READS, WRITES, PS_READS, PS_WRITES, selftest, main,
};

if (require.main === module) run_cli(main);
