'use strict';
/*
 * Command line: `node skillfind/__main__.js [--catalog FILE | --root DIR ...] KEYWORD ...`,
 * the port of skillfind/cli.py. Arguments are read as Python's argparse reads
 * them, and the text and JSON it prints are the Python version's, byte for byte.
 */
const py = require('./pycompat');
const reader = require('./reader');
const store = require('./store');
const { Index } = require('./core');
const { __version__ } = require('./__init__');

const DEFAULT_EXCLUDE = ['skillfind'];
const DESCRIPTION_CHARS = 200;

const PROG = 'skillfind';
// What argparse prints for this parser at its default width of 80 columns.
const USAGE =
  'usage: skillfind [-h] [--catalog FILE] [--root DIR] [-k N] [--exclude NAME]\n' +
  '                 [--json] [--no-cache] [--no-log] [--recent N] [--version]\n' +
  '                 [keywords ...]\n';
const HELP =
  USAGE +
  '\n' +
  'Rank skills (SKILL.md files) against keywords.\n' +
  '\n' +
  'positional arguments:\n' +
  '  keywords        keywords; CJK keywords match as substrings, others as words\n' +
  '\n' +
  'options:\n' +
  '  -h, --help      show this help message and exit\n' +
  '  --catalog FILE  JSON skill list: [{"name": ..., "path": ..., "invoke": ...}]\n' +
  '                  (repeatable)\n' +
  '  --root DIR      directory to search for SKILL.md files (repeatable)\n' +
  '  -k N            how many results to show (default 5)\n' +
  '  --exclude NAME  skill name to leave out (repeatable; adds to the configured\n' +
  '                  list)\n' +
  '  --json          print results as JSON\n' +
  '  --no-cache      read every SKILL.md and write no cache\n' +
  '  --no-log        leave this search out of the search log\n' +
  '  --recent N      print the last N searches and exit\n' +
  "  --version       show program's version number and exit\n";

/* The parser's options, in the order argparse registers their option strings. */
const ACTIONS = [
  { strings: ['-h', '--help'], dest: 'help', nargs: 0, kind: 'help' },
  { strings: ['--catalog'], dest: 'catalog', nargs: 1, kind: 'append' },
  { strings: ['--root'], dest: 'root', nargs: 1, kind: 'append' },
  { strings: ['-k'], dest: 'k', nargs: 1, kind: 'int' },
  { strings: ['--exclude'], dest: 'exclude', nargs: 1, kind: 'append' },
  { strings: ['--json'], dest: 'json', nargs: 0, kind: 'true' },
  { strings: ['--no-cache'], dest: 'no_cache', nargs: 0, kind: 'true' },
  { strings: ['--no-log'], dest: 'no_log', nargs: 0, kind: 'true' },
  { strings: ['--recent'], dest: 'recent', nargs: 1, kind: 'int' },
  { strings: ['--version'], dest: 'version', nargs: 0, kind: 'version' },
];
const OPTION_STRINGS = new Map();
for (const a of ACTIONS) for (const s of a.strings) OPTION_STRINGS.set(s, a);

class ArgumentError extends Error {}

function argumentError(action, message) {
  return new ArgumentError('argument ' + action.strings.join('/') + ': ' + message);
}

/* argparse's _get_option_tuples: every option string `arg` can stand for. */
function getOptionTuples(arg) {
  const result = [];
  const eq = arg.indexOf('=');
  const prefix = eq >= 0 ? arg.slice(0, eq) : arg;
  const sep = eq >= 0 ? '=' : null;
  const explicit = eq >= 0 ? arg.slice(eq + 1) : null;
  if (arg[1] === '-') {
    for (const [s, a] of OPTION_STRINGS) if (s.startsWith(prefix)) result.push([a, s, sep, explicit]);
  } else {
    const short = arg.slice(0, 2);
    for (const [s, a] of OPTION_STRINGS) {
      if (s === short) result.push([a, s, '', arg.slice(2)]);
      else if (s.startsWith(prefix)) result.push([a, s, sep, explicit]);
    }
  }
  return result;
}

/* argparse's _parse_optional: the [action, option string, sep, explicit argument] tuples for an option, null for a positional. */
function parseOptional(arg) {
  if (!arg || arg[0] !== '-') return null;
  if (OPTION_STRINGS.has(arg)) return [[OPTION_STRINGS.get(arg), arg, null, null]];
  if (arg.length === 1) return null;
  const eq = arg.indexOf('=');
  if (eq >= 0 && OPTION_STRINGS.has(arg.slice(0, eq))) return [[OPTION_STRINGS.get(arg.slice(0, eq)), arg.slice(0, eq), '=', arg.slice(eq + 1)]];
  const tuples = getOptionTuples(arg);
  if (tuples.length) return tuples;
  if (/^-\p{Nd}+$|^-\p{Nd}*\.\p{Nd}+$/u.test(arg)) return null;
  if (arg.indexOf(' ') >= 0) return null;
  return [[null, arg, null, null]];
}

/* Parse `argv` as this parser does (Python 3.12). Returns the namespace, or { exit, out } for --help and --version. */
function parseArgs(argv) {
  const ns = { keywords: [], catalog: [], root: [], k: 5, exclude: [], json: false, no_cache: false, no_log: false, recent: null };
  const pattern = [];
  const options = new Map();
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--') {
      pattern.push('-');
      for (i++; i < argv.length; i++) pattern.push('A');
      break;
    }
    const t = parseOptional(argv[i]);
    if (t === null) pattern.push('A');
    else {
      options.set(i, t);
      pattern.push('O');
    }
  }
  let positionalsDone = false;
  const extras = [];

  function consumePositionals(start) {
    if (positionalsDone) return start;
    let end = start;
    while (end < pattern.length && (pattern[end] === 'A' || pattern[end] === '-')) end++;
    const values = argv.slice(start, end);
    if (pattern.slice(start, end).includes('-')) values.splice(values.indexOf('--'), 1);
    ns.keywords = values;
    positionalsDone = true;
    return end;
  }

  function takeAction(action, args) {
    if (action.kind === 'help') return { exit: 0, out: HELP };
    if (action.kind === 'version') return { exit: 0, out: PROG + ' ' + __version__ + '\n' };
    if (action.kind === 'true') ns[action.dest] = true;
    else if (action.kind === 'append') ns[action.dest] = ns[action.dest].concat([args[0]]);
    else if (action.kind === 'int') {
      const n = py.parse_int(args[0]);
      if (n === null) throw argumentError(action, 'invalid int value: ' + py.str_repr(args[0]));
      ns[action.dest] = n;
    }
    return null;
  }

  /* Returns [the index after this option, { exit, out } or null]. */
  function consumeOptional(start) {
    const tuples = options.get(start);
    if (tuples.length > 1) {
      throw new ArgumentError('ambiguous option: ' + argv[start] + ' could match ' + tuples.map((t) => t[1]).join(', '));
    }
    let [action, optionString, sep, explicit] = tuples[0];
    const actionTuples = [];
    let stop;
    for (;;) {
      if (action === null) {
        extras.push(argv[start]);
        return [start + 1, null];
      }
      if (explicit !== null) {
        const argCount = action.nargs;
        if (argCount === 0 && optionString[1] !== '-' && explicit !== '') {
          if (sep || explicit[0] === '-') throw argumentError(action, 'ignored explicit argument ' + py.str_repr(explicit));
          actionTuples.push([action, []]);
          const ch = optionString[0];
          optionString = ch + explicit[0];
          if (OPTION_STRINGS.has(optionString)) {
            action = OPTION_STRINGS.get(optionString);
            explicit = explicit.slice(1);
            if (!explicit) sep = explicit = null;
            else if (explicit[0] === '=') {
              sep = '=';
              explicit = explicit.slice(1);
            } else sep = '';
          } else {
            extras.push(ch + explicit);
            stop = start + 1;
            break;
          }
        } else if (argCount === 1) {
          stop = start + 1;
          actionTuples.push([action, [explicit]]);
          break;
        } else {
          throw argumentError(action, 'ignored explicit argument ' + py.str_repr(explicit));
        }
      } else {
        const first = start + 1;
        if (action.nargs === 1 && pattern[first] !== 'A') throw argumentError(action, 'expected one argument');
        stop = first + action.nargs;
        actionTuples.push([action, argv.slice(first, stop)]);
        break;
      }
    }
    for (const [a, args] of actionTuples) {
      const done = takeAction(a, args);
      if (done) return [stop, done];
    }
    return [stop, null];
  }

  const optionIndexes = Array.from(options.keys());
  const maxOption = optionIndexes.length ? Math.max(...optionIndexes) : -1;
  let start = 0;
  while (start <= maxOption) {
    const next = Math.min(...optionIndexes.filter((i) => i >= start));
    if (start !== next) {
      const end = consumePositionals(start);
      if (end > start) {
        start = end;
        continue;
      }
      start = end;
    }
    if (!options.has(start)) {
      extras.push(...argv.slice(start, next));
      start = next;
    }
    const [after, done] = consumeOptional(start);
    if (done) return done;
    start = after;
  }
  const stop = consumePositionals(start);
  extras.push(...argv.slice(stop));
  if (extras.length) throw new ArgumentError('unrecognized arguments: ' + extras.join(' '));
  return ns;
}

class ParserExit extends Error {
  constructor(message) {
    super(message);
    this.exitMessage = message;
  }
}

/* parser.error(message): usage and the message on standard error, exit status 2. */
function parserError(message) {
  return new ParserExit(USAGE + PROG + ': error: ' + message + '\n');
}

/* Run one search. Returns [results, total, problems]; results are plain objects. */
function search(keywords, { catalogs = [], roots = [], k = 5, exclude = [], use_cache = true } = {}) {
  const cdir = use_cache ? store.cache_dir() : null;
  const [listings, problems] = reader.collect(catalogs, roots);
  const names = new Set(DEFAULT_EXCLUDE.concat(store.load_config().exclude, Array.from(exclude)));
  const [entries, bad] = reader.build_entries(listings, cdir, names);
  problems.push(...bad);
  const index = new Index(entries);
  const results = index.search(keywords, k).map((r) => Object.assign({}, r.payload, { score: r.score, matched: r.matched }));
  return [results, index.length, problems];
}

function codePoints(s) {
  return Array.from(s);
}

function print_text(results, total, keywords, out) {
  out(PROG + ': ' + keywords.join(' ') + ' (' + total + ' skills searched)\n');
  if (!results.length) {
    out('No skill matched.\n');
    return;
  }
  results.forEach((r, i) => {
    out(i + 1 + '. ' + r.name + '  (score ' + py.format_fixed(r.score, 1) + ')\n');
    out('   ' + r.path + '\n');
    let desc = r.description;
    const chars = codePoints(desc);
    if (chars.length > DESCRIPTION_CHARS) desc = chars.slice(0, DESCRIPTION_CHARS).join('') + '...';
    if (desc) out('   ' + desc + '\n');
    out('   matched: ' + r.matched.join(', ') + '\n');
    for (const w of r.warnings) out('   note: ' + w + '\n');
  });
}

function two(n) {
  return String(n).padStart(2, '0');
}

/* time.strftime("%Y-%m-%d %H:%M", time.localtime(t)) */
function localMinute(t) {
  const d = new Date(t === null || t === undefined ? Date.now() : Math.floor(Number(t)) * 1000);
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
}

function print_recent(n, out) {
  const entries = store.read_log(store.cache_dir());
  if (!entries.length) {
    out('No searches logged yet.\n');
    return;
  }
  const get = (e, key, dflt) => (e && typeof e === 'object' && !Array.isArray(e) && key in e ? e[key] : dflt);
  for (const e of entries.slice(-n)) {
    const when = localMinute(get(e, 'time', 0));
    const top =
      get(e, 'results', [])
        .slice(0, 5)
        .map(([name, score]) => py.py_str(name) + '(' + py.format_fixed(Number(score instanceof py.PyFloat ? score.value : score), 1) + ')')
        .join(', ') || 'no match';
    out(when + '  ' + get(e, 'keywords', []).join(' ') + '\n    -> ' + top + '\n');
  }
}

function defaultIo() {
  const fs = require('fs');
  return { out: (t) => fs.writeSync(1, String(t)), err: (t) => fs.writeSync(2, String(t)) };
}

/* skillfind's command line. Returns the exit status; io.out() and io.err() take what it prints. */
function main(argv, io) {
  argv = argv || process.argv.slice(2);
  io = io || defaultIo();
  const out = (t) => io.out(t);
  const err = (t) => io.err(t);
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    if (!(e instanceof ArgumentError)) throw e;
    err(USAGE + PROG + ': error: ' + e.message + '\n');
    return 2;
  }
  if (args.exit !== undefined) {
    out(args.out);
    return args.exit;
  }
  try {
    if (args.recent) {
      print_recent(args.recent, out);
      return 0;
    }
    const keywords = [];
    for (const k of args.keywords) keywords.push(...py.ws_split(k));
    if (!keywords.length) throw parserError('give at least one keyword');
    if (!args.catalog.length && !args.root.length) throw parserError('give --catalog FILE or --root DIR');
    const [results, total, problems] = search(keywords, {
      catalogs: args.catalog,
      roots: args.root,
      k: Math.max(1, args.k),
      exclude: args.exclude,
      use_cache: !args.no_cache,
    });
    for (const p of problems) err(PROG + ': ' + p + '\n');
    if (args.json) {
      const shown = results.map((r) => Object.assign({}, r, { score: new py.PyFloat(r.score) }));
      out(py.json_dumps(py.ordered_object([['keywords', keywords], ['total', total], ['results', shown]]), { ensure_ascii: false, indent: 2 }) + '\n');
    } else {
      print_text(results, total, keywords, out);
    }
    if (!args.no_log && !store.logging_disabled()) store.append_log(store.cache_dir(), keywords, results);
    return 0;
  } catch (e) {
    if (!(e instanceof ParserExit)) throw e;
    err(e.exitMessage);
    return 2;
  }
}

module.exports = { DEFAULT_EXCLUDE, DESCRIPTION_CHARS, USAGE, HELP, search, print_text, print_recent, main };
