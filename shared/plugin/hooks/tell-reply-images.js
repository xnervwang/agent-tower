// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/tell-reply-images.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Tell the model that the panel shows images in its replies, and how to link one.
 *
 * Without it a model never makes a chart for the user. It is told when a conversation starts, and again after a
 * compaction, since the summary drops it: where to save the file, naming the conversation's own folder in full because a
 * model cannot derive it, that the link takes an absolute path, and that an image from the web is to be downloaded into
 * that folder first. The panels show an image link to a web address only as a plain link and never fetch it, so that an
 * address a page slipped into a reply cannot carry anything out.
 *
 * It is said only while all of this holds, so that a model is never told to write links that nothing will draw:
 *   - the extension wrote `replyImages` on in config.json, which it does only while its option for images in replies is
 *     on and its panel really draws them (the panel patch is in place, or the agent's build is one the extension has
 *     checked);
 *   - the conversation is one the VS Code panel shows (plan_agent.in_panel), not `claude -p`, `codex exec` or a terminal.
 * Otherwise nothing is said, and the option off costs no tokens. The one exception is a conversation that was given the
 * note since its last compaction: its next message gets a single short sentence saying images are no longer shown. Under
 * the token mode's Interface features nothing at all is said, that sentence included, as the panel still draws images.
 *
 * What was said is kept per conversation beside its plan (IMAGES_TOLD_SUFFIX), swept with it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const { PyFloat, json_dumps, run_cli } = require('./pycompat');

const planPath = require('./plan_path');

const IMPORTED = ['IMAGES_TOLD_SUFFIX', 'PANEL_FIXED', 'fixture_compacted', 'fixture_reply', 'fixture_scratch_suffix',
  'fixture_session_meta', 'in_panel', 'latest_reply_matches', 'open_tail', 'plan_file', 'read_payload', 'scratch_dir',
  'settings', 'side_file', 'write_quietly'];
/* A name the module does not have fails the require, as a missing name fails a Python import. */
function importError(name) {
  const e = new Error(`cannot import name '${name}' from 'plan_path'`);
  e.name = 'ImportError';
  return e;
}
for (const name of IMPORTED) if (planPath[name] === undefined) throw importError(name);
const {
  IMAGES_TOLD_SUFFIX, PANEL_FIXED, fixture_compacted, fixture_reply, fixture_scratch_suffix, fixture_session_meta,
  latest_reply_matches, open_tail, plan_file, read_payload, scratch_dir, settings, side_file, write_quietly,
} = planPath;
/* A binding of this module's own, as the name Python imported is one of the module's globals: respond() looks it up when
   it is called, so the self-test can stand another function in for it. */
let in_panel = planPath.in_panel;

/* --- The few Python semantics the code below relies on ------------------------------------------------------------ */

/* An exception under Python's class name `name`. */
function pyError(name, message) {
  const e = new Error(message);
  e.name = name;
  return e;
}

/* Whether `v` is what json.load gives as a dict: a plain object. */
const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));

/* Python's name for the type of `v`, as its messages give it. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'string') return 'str';
  if (typeof v === 'boolean') return 'bool';
  if (v instanceof PyFloat) return 'float';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (Array.isArray(v)) return 'list';
  if (typeof v === 'function') return 'function';
  if (typeof v === 'object') return 'dict';
  return typeof v;
}

/* Whether Python takes `v` as true: None, False, 0, '' and an empty list or dict are false, NaN is true. */
function truthy(v) {
  if (v === null || v === undefined) return false;
  if (typeof v === 'number') return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (Array.isArray(v)) return v.length > 0;
  if (isDict(v)) return Object.keys(v).length > 0;
  return Boolean(v);
}

/* d.get(key, dflt): the value of an own key, else `dflt`; the AttributeError Python raised when `d` is not a dict. */
function dictGet(d, key, dflt = null) {
  if (!isDict(d)) throw pyError('AttributeError', `'${typeName(d)}' object has no attribute 'get'`);
  return Object.prototype.hasOwnProperty.call(d, key) ? d[key] : dflt;
}

const hex = (n, width) => n.toString(16).padStart(width, '0');

/* repr() of a str. */
const NOT_PRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
function reprStr(s) {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const c of s) {
    const n = c.codePointAt(0);
    if (c === quote || c === '\\') out += `\\${c}`;
    else if (c === '\t') out += '\\t';
    else if (c === '\n') out += '\\n';
    else if (c === '\r') out += '\\r';
    else if (n < 0x20 || n === 0x7f) out += `\\x${hex(n, 2)}`;
    else if (n < 0x7f || c === ' ' || !NOT_PRINTABLE.test(c)) out += c;
    else out += n <= 0xff ? `\\x${hex(n, 2)}` : n <= 0xffff ? `\\u${hex(n, 4)}` : `\\U${hex(n, 8)}`;
  }
  return out + quote;
}

/* str() of a float. */
function floatStr(n) {
  if (Number.isNaN(n)) return 'nan';
  if (n === Infinity) return 'inf';
  if (n === -Infinity) return '-inf';
  return json_dumps(new PyFloat(n));
}

/* repr() of a value json.load can give. */
function pyRepr(v) {
  if (typeof v === 'string') return reprStr(v);
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (v instanceof PyFloat) return floatStr(v.value);
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) return floatStr(v);
    return Math.abs(v) < 1e21 ? String(v) : BigInt(v).toString();
  }
  if (Array.isArray(v)) return `[${v.map(pyRepr).join(', ')}]`;
  if (isDict(v)) return `{${Object.keys(v).map((k) => `${reprStr(k)}: ${pyRepr(v[k])}`).join(', ')}}`;
  return String(v);
}

/* str() of a value json.load can give, which is what "%s" puts in. */
const pyStr = (v) => (typeof v === 'string' ? v : pyRepr(v));

/* `given`, the arguments of a call of `fn` whose parameters are `names` (the first `required` of them with no default),
   bound as Python binds them: in order, then by name from a last options object. A parameter not given is undefined,
   so that its default applies. */
function bind(fn, names, required, given) {
  const args = [...given];
  const last = args[args.length - 1];
  let named = {};
  if (last && typeof last === 'object' && Object.getPrototypeOf(last) === Object.prototype) {
    const keys = Object.keys(last);
    if (keys.length && keys.every((k) => names.includes(k))) {
      named = last;
      args.pop();
    }
  }
  if (args.length > names.length) {
    const takes = required === names.length ? `${names.length} positional argument${names.length === 1 ? '' : 's'}`
      : `from ${required} to ${names.length} positional arguments`;
    throw new TypeError(`${fn}() takes ${takes} but ${args.length} were given`);
  }
  const out = names.map((_, i) => args[i]);
  for (const [k, v] of Object.entries(named)) {
    const i = names.indexOf(k);
    if (i < args.length) throw new TypeError(`${fn}() got multiple values for argument '${k}'`);
    out[i] = v;
  }
  const missing = names.slice(0, required).filter((k, i) => i >= args.length && !(k in named));
  if (missing.length) {
    const list = missing.map((k) => `'${k}'`);
    const said = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
    throw new TypeError(`${fn}() missing ${missing.length} required positional argument${missing.length === 1 ? '' : 's'}: ${said}`);
  }
  return out;
}

/* `impl` taking its parameters `names` in order or by name, as bind() binds them. */
function kw(names, required, impl) {
  const fn = (...given) => impl(...bind(impl.name, names, required, given));
  Object.defineProperty(fn, 'name', { value: impl.name });
  return fn;
}

const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/* open(path, encoding="utf-8").read(): strict UTF-8, its BOM kept, \r\n and \r read as \n. */
const readText = (file) => UTF8.decode(fs.readFileSync(file)).replace(/\r\n?/g, '\n');

/* json.loads(text) for a value that is only tested, never written back: JSON as Python reads it, which takes NaN,
   Infinity and -Infinity for numbers outside strings. Throws SyntaxError for text Python cannot read. */
function loadJson(text) {
  const nan = `\u0000NaN ${Math.random()}`;
  let src = text;
  if (/NaN|Infinity/.test(text)) {
    /* Each of Python's words becomes JSON that reads back as the same number; the spaces keep it from running into what
       is next to it, which Python does not take either. NaN becomes a string no file holds, turned back by the reviver,
       which also refuses it as a key, as Python refuses a bare word there. */
    let out = '';
    let last = 0;
    let i = 0;
    while (i < text.length) {
      if (text[i] === '"') {
        i += 1;
        while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
        i += 1;
        continue;
      }
      const word = text.startsWith('NaN', i) ? 'NaN' : text.startsWith('Infinity', i) ? 'Infinity'
        : text.startsWith('-Infinity', i) ? '-Infinity' : '';
      if (!word) {
        i += 1;
        continue;
      }
      out += text.slice(last, i) + (word === 'NaN' ? ` ${JSON.stringify(nan)} ` : word === 'Infinity' ? ' 1e999 ' : ' -1e999 ');
      i += word.length;
      last = i;
    }
    src = out + text.slice(last);
  }
  return JSON.parse(src, (key, value) => {
    if (key === nan) throw new SyntaxError('Expecting property name enclosed in double quotes');
    return value === nan ? NaN : value;
  });
}

/* Where a script writes when it is given no io (pycompat run_cli gives one). It has no stdin: without an io,
   read_payload() reads this process's standard input itself, as strictly as Python decodes it. */
const DEFAULT_IO = {
  argv: process.argv.slice(2),
  env: process.env,
  out: (t) => { fs.writeSync(1, String(t)); },
  err: (t) => { fs.writeSync(2, String(t)); },
};

/* --- The note ------------------------------------------------------------------------------------------------------ */

/* Said once, and only to a conversation that was told the note and has not been compacted since: without it, that
   model goes on linking images nothing draws. Kept short because it is the one thing said while the option is off. */
const NO_LONGER = "Images in replies are no longer shown; give the file's path instead.";

/* The conversation's folder with forward slashes, which the panels read on Windows too; '' without one. */
const folder_for = kw(['payload'], 1, function folder_for(payload) {
  const found = scratch_dir(payload);
  return truthy(found) ? found.replace(/\\/g, '/') : '';
});

const note = kw(['folder'], 1, function note(folder) {
  return 'This panel shows images in your replies. To show a chart, diagram or screenshot, save it as a PNG or SVG '
    + `file with an ASCII name in ${pyStr(folder)} (create the folder if needed) and write ![what it shows](<the file's `
    + 'absolute path>); do not use relative paths or data: URLs. For an image from the web, download it there '
    + 'first: an image link to a web address shows only as a link.';
});

const told_file = kw(['payload', 'directory'], 1, function told_file(payload, directory = null) {
  const plan = plan_file(payload, directory);
  return truthy(plan) ? side_file(plan, IMAGES_TOLD_SUFFIX) : null;
});

const read_told = kw(['path'], 1, function read_told(file) {
  let value;
  try {
    value = loadJson(readText(file));
  } catch (_) {
    return null;
  }
  return isDict(value) ? value : null;
});

/* What to say for this event, recording it; empty when nothing is to be said. */
const respond = kw(['payload', 'directory'], 1, function respond(payload, directory = null) {
  const limits = settings(directory);
  const event = dictGet(payload, 'hook_event_name', 'UserPromptSubmit');
  const folder = folder_for(payload);
  const on = truthy(limits.replyImages) && truthy(folder);
  const file = told_file(payload, directory);
  const told = truthy(file) ? read_told(file) : null;
  const was_told = truthy(told) && truthy(dictGet(told, 'told'));
  // Interface features (the plugin's config.json says `unloaded`, which only Codex's plugin writes) adds nothing, and
  // there is nothing to take back: the panel still shows the images. A compaction meanwhile drops the note, so it is
  // told again once the mode adds text again.
  if (truthy(dictGet(limits, 'unloaded'))) {
    if (event === 'SessionStart' && was_told && truthy(file)) write_quietly(file, json_dumps({ told: false }));
    return '';
  }
  // A conversation told about this folder was in the panel then. Where in_panel() cannot change its answer, it is not
  // asked again, except on SessionStart, which tells the conversation again.
  if (on && truthy(PANEL_FIXED) && event !== 'SessionStart' && was_told && dictGet(told, 'folder') === folder) return '';
  const holds = on && in_panel(payload);
  if (!truthy(holds)) {
    if (!was_told) return '';
    if (truthy(file)) write_quietly(file, json_dumps({ told: false }));
    // After a compaction the earlier note is summarised away with the rest, so there is nothing to take back.
    return event === 'SessionStart' ? '' : NO_LONGER;
  }
  if (event === 'SessionStart') {
    // See tell-time-zone: a conversation relaying another model word for word is left alone after a compaction.
    if (truthy(latest_reply_matches(open_tail(dictGet(payload, 'transcript_path')), limits.quietWhenReplyMatches))) return '';
  } else if (was_told && dictGet(told, 'folder') === folder) {
    return '';
  }
  if (truthy(file)) write_quietly(file, json_dumps({ told: true, folder }));
  return note(folder);
});

function main(argv = DEFAULT_IO.argv, io = null) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (!isDict(payload)) return 0;
  const text = respond(payload, null);
  if (truthy(text)) {
    (io || DEFAULT_IO).out(`${json_dumps({ hookSpecificOutput: {
      hookEventName: dictGet(payload, 'hook_event_name', 'UserPromptSubmit'), additionalContext: text } })}\n`);
  }
  return 0;
}

function selftest(io = DEFAULT_IO) {
  const print = (t) => io.out(`${t}\n`);
  if (planPath.EXAMPLE_SESSION_ID === undefined) throw importError('EXAMPLE_SESSION_ID');
  const { EXAMPLE_SESSION_ID } = planPath;

  const failures = [];

  const check = (label, cond) => {
    print((truthy(cond) ? 'PASS ' : 'FAIL ') + label);
    if (!truthy(cond)) failures.push(label);
  };

  const finish = () => {
    if (failures.length) {
      print(`${failures.length} checks failed`);
      return 1;
    }
    print('all checks pass');
    return 0;
  };

  const example_id = (n) => EXAMPLE_SESSION_ID.slice(0, -1) + String(n);
  const startsWith = (s, prefix) => typeof s === 'string' && s.startsWith(prefix);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tmp'));
  const saved = {};
  for (const k of ['CLAUDE_CODE_ENTRYPOINT', 'CODEX_HOME', 'CLAUDE_CONFIG_DIR', 'AGENT_TOWER_CHAT_HOME']) saved[k] = process.env[k];
  try {
    process.env.CODEX_HOME = path.join(tmp, 'codex-home');
    process.env.CLAUDE_CONFIG_DIR = path.join(tmp, 'claude-home');
    process.env.AGENT_TOWER_CHAT_HOME = path.join(tmp, 'agent-tower-chat-home');
    const project = path.join(tmp, 'projects', '-work-repo');
    fs.mkdirSync(project, { recursive: true });
    const transcript = path.join(project, `${example_id(0)}.jsonl`);

    const panel = [true];

    /* Puts the conversation in the panel or out of it, as this agent tells the two apart. */
    const shown_in = (where) => {
      panel[0] = where === 'panel';
      process.env.CLAUDE_CODE_ENTRYPOINT = panel[0] ? 'claude-vscode' : 'cli';
      const meta = fixture_session_meta(panel[0] ? 'codex_vscode' : 'codex_exec');
      fs.writeFileSync(transcript, `${truthy(meta) ? `${meta}\n` : ''}${fixture_reply('Done.')}\n`, 'utf8');
    };

    /* respond() to the event with in_panel added, as OpenCode's plugin adds it. */
    const ask = (payload, changes = {}) => respond({ ...payload, in_panel: panel[0], ...changes }, tmp);

    const writeConfig = (value) => fs.writeFileSync(path.join(tmp, 'config.json'), json_dumps(value), 'utf8');
    const setting = (on) => writeConfig({ replyImages: on });

    const message = { hook_event_name: 'UserPromptSubmit', session_id: example_id(0), transcript_path: transcript,
      cwd: '/work/repo' };
    const compacted = { ...message, hook_event_name: 'SessionStart', source: 'compact' };
    shown_in('panel');
    check('with no settings written nothing is said', ask(message) === '');
    setting(true);
    const said = ask(message);
    const folder = folder_for(message);
    check('with the setting on, in the panel, the first message is told', startsWith(said, 'This panel shows images'));
    check("  naming the conversation's own folder", truthy(folder) && said.includes(folder)
      && folder.endsWith(fixture_scratch_suffix(example_id(0))) && folder.startsWith(`${tmp.replace(/\\/g, '/')}/`));
    check('  and asking for an absolute path, and for an image from the web to be downloaded first',
      said.includes('absolute path') && said.includes('download it there first'));
    check('the next message is not told again', ask(message) === '');
    const asked = [];
    const real = in_panel;
    in_panel = (payload) => { asked.push(1); return real(payload); };
    let again;
    try {
      again = ask(message);
    } finally {
      in_panel = real;
    }
    check('  and where the panel is settled when a conversation starts, the next message does not ask where it is shown',
      again === '' && (asked.length > 0) !== truthy(PANEL_FIXED));
    check('a compaction tells it again', startsWith(ask(compacted), 'This panel shows images'));
    check('and the message after it is not told a third time', ask(message) === '');
    setting(false);
    check('once the setting is off, the next message is told images are no longer shown', ask(message) === NO_LONGER);
    check('and only once', ask(message) === '');
    setting(true);
    check('turned back on, it is told again', startsWith(ask(message), 'This panel shows images'));
    writeConfig({ replyImages: false, unloaded: true });
    // Only Codex's plugin keeps running in a conversation open before Interface features, so only its settings carry
    // `unloaded`; the other agents' settings leave it out.
    if (truthy(dictGet(settings(tmp), 'unloaded'))) {
      check('in Interface features nothing is said, not even that images are no longer shown', ask(message) === '');
      check('  and a compaction then says nothing either', ask(compacted) === '');
      setting(true);
      check('  out of it again, the note comes back, as the compaction dropped it',
        startsWith(ask(message), 'This panel shows images'));
    } else {
      setting(true);
    }
    shown_in('elsewhere');
    if (!truthy(PANEL_FIXED)) {
      check('a conversation the panel does not show is told images are no longer shown', ask(message) === NO_LONGER);
    }
    const fresh = { ...message, session_id: example_id(1) };
    check('and a new one outside the panel is told nothing', ask(fresh) === '');
    shown_in('panel');
    check('a new one in the panel is told', ask(fresh) !== '');
    ask(message, { session_id: example_id(2) });
    setting(false);
    check('after a compaction with the setting off there is nothing to take back',
      ask(compacted, { session_id: example_id(2) }) === '');
    writeConfig({ replyImages: true, extensionMarkers: [path.join(tmp, 'gone')] });
    check('with the extension uninstalled from every editor nothing is said',
      ask(message, { session_id: example_id(3) }) === '');
    setting(true);
    check('a message with no session id names no folder and says nothing', ask(message, { session_id: '' }) === '');
    writeConfig({ replyImages: true, quietWhenReplyMatches: '^Done' });
    check('a compaction in a conversation that relays another model says nothing',
      ask(compacted, { session_id: example_id(4) }) === '');
    fs.appendFileSync(transcript, `${fixture_compacted()}\n`, 'utf8');
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* ignore_errors */ }
  }

  return finish();
}

module.exports = {
  IMAGES_TOLD_SUFFIX, PANEL_FIXED, fixture_compacted, fixture_reply, fixture_scratch_suffix, fixture_session_meta,
  in_panel, latest_reply_matches, open_tail, plan_file, read_payload, scratch_dir, settings, side_file, write_quietly,
  NO_LONGER, folder_for, note, told_file, read_told, respond, main, selftest,
};

/* Run as a program, --selftest as the first argument runs the self-test and anything else the hook, as the Python
   script's __main__ does; main() itself reads no arguments, as the hook runner calls it. The hook is handed run_cli's io
   without its stdin, so that read_payload() reads this process's standard input and refuses bytes that are not UTF-8,
   as Python's decode does; run_cli's own reading would turn them into U+FFFD and read the event anyway. */
if (require.main === module) {
  run_cli((argv, io) => (argv[0] === '--selftest' ? selftest(io) : main(argv, { ...io, stdin: null })));
}
