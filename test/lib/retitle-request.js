// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a stand-in conversation of the window steps renames itself through the work plan plugin's retitle.py
 * (shared/plugin/hooks/retitle.py, which asks the window through plan_common.request_retitle in
 * shared/plugin/hooks/plan_common.py): retitle() runs the script with Python where the machine has one (havePython()),
 * and where it has none does what the script does, in request(), so that a window still gets the request and reads the
 * call it came from. The stand-ins make the same call and print the same text either way; only the program that writes
 * the request differs.
 *
 * request() follows request_retitle, and say() follows what retitle.py prints; each step below names the lines of the
 * Python it follows. test/vscode/chat/retitle-request.test.js has retitle.py and request() write a request for the same
 * title and holds the two to the same fields, so a change to the request in plan_common.py fails there until it is
 * made here as well. Left out are the checks retitle.py makes before it writes (plan_common.check_title): the window
 * makes the same ones, in the same order, before it renames (chat/src/host/retitle.js, with title-record.js's rules),
 * so a title they rule out is refused by the window rather than before the request is written.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

/* The Python the stand-ins run retitle.py with. */
const PYTHON = process.platform === 'win32' ? 'python' : 'python3';

let found = null;
/* Whether this machine has that Python. */
function havePython() {
  if (found === null) {
    try {
      const r = spawnSync(PYTHON, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 20000 });
      found = r.status === 0 && /Python 3/.test(`${r.stdout || ''}${r.stderr || ''}`);
    } catch (_) { found = false; }
  }
  return found;
}

/* plan_common.py RETITLE_DIR, RETITLE_WAIT, RETITLE_CLAIMED_WAIT and RETITLE_POLL (lines 1245-1251), in ms. */
const RETITLE_DIR = 'retitle';
const WAIT = 15000;
const CLAIMED_WAIT = 10000;
const POLL = 200;
/* plan_common.py TITLE_SUFFIX and TITLE_BY (lines 975 and 978). */
const TITLE_SUFFIX = '.title.json';
const TITLE_BY = ['user', 'self', 'supervisor', 'extension'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* json.dumps(obj, ensure_ascii=False) of an object of strings, numbers and booleans: Python's separators ", " and
   ": "; JSON.stringify escapes a string as json.dumps does with ensure_ascii off. */
const pyJson = (obj) => `{${Object.entries(obj).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')}}`;

/* plan_common.write_atomic (lines 623-640): the text to a temporary name of the process id and a random number, then
   renamed into place. */
function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).readUInt32BE(0)}.tmp`;
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) { /* not there */ }
    throw e;
  }
}

/* plan_common._retitle_answer (lines 1254-1266): the window's answer, removed once read, or null while there is none
   or it does not parse. */
function readAnswer(file) {
  let got;
  try { got = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
  try { fs.unlinkSync(file); } catch (_) { /* gone */ }
  got = got && typeof got === 'object' && !Array.isArray(got) ? got : {};
  const str = (v) => (v ? String(v) : '');
  return { outcome: str(got.outcome) || 'failed', reason: str(got.reason), title: str(got.title) };
}

/*
 * plan_common.request_retitle (lines 1269-1328) for conversation `sessionId` of `agent` (plan_agent.AGENT: "Claude
 * Code" in shared/plugin/claude/plan_agent.py, "Codex" in shared/plugin/codex/plan_agent.py), the plugin's data folder
 * being `dataDir`: { outcome, reason, title }.
 */
async function request({ dataDir, agent, sessionId, title, wait = WAIT, claimedWait = CLAIMED_WAIT }) {
  /* Lines 1286-1288; retitle.py strips standard input first (line 109). */
  const text = String(title || '').trim();
  if (!text) return { outcome: 'refused', reason: 'the title is empty', title: '' };
  /* Lines 1293-1296: the folder, and a key of the time in ms in hex and six random bytes in hex. */
  const folder = path.join(dataDir, RETITLE_DIR);
  const key = `${Date.now().toString(16)}${crypto.randomBytes(6).toString('hex')}`;
  const file = path.join(folder, `${key}.json`);
  const answer = path.join(folder, `${key}.result.json`);
  /* Lines 1297-1300: the request's fields, in that order; `via` is "command", as retitle.py passes it (line 112), and
     no `asked`, which only retitle.py --asked adds and no stand-in runs. */
  const asking = { format: 1, key, agent, sessionId, title: text, at: Date.now(), via: 'command' };
  /* Lines 1301-1305. */
  try {
    fs.mkdirSync(folder, { recursive: true });
    writeAtomic(file, pyJson(asking));
  } catch (e) {
    return { outcome: 'failed', reason: `the request could not be written (${e.message})`, title: '' };
  }
  /* Lines 1306-1311: the answer every 200 ms for 15 s. */
  let end = Date.now() + wait;
  while (Date.now() < end) {
    const got = readAnswer(answer);
    if (got) return got;
    await sleep(POLL);
  }
  /* Lines 1312-1328: with none, the request withdrawn; a window holds it when that fails, given 10 s more. */
  const withdrawn = path.join(folder, `${key}.withdrawn`);
  try {
    fs.renameSync(file, withdrawn);
  } catch (_) {
    end = Date.now() + claimedWait;
    while (Date.now() < end) {
      const got = readAnswer(answer);
      if (got) return got;
      await sleep(POLL);
    }
    return { outcome: 'unclear', title: '', reason: `a VS Code window took the request but gave no answer within ${Math.trunc((wait + claimedWait) / 1000)} seconds` };
  }
  try { fs.unlinkSync(withdrawn); } catch (_) { /* gone */ }
  return { outcome: 'untaken', title: '', reason: `no VS Code window took the request within ${Math.trunc(wait / 1000)} seconds` };
}

/* Characters Python's repr() writes as an escape, those str.isprintable() is false for: the categories Cc, Cf, Cs, Co,
   Cn, Zl, Zp and Zs, but the space. */
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\p{Zs}]/u;
/* repr() of a str, as retitle.py's %r writes the title. */
function pyRepr(s) {
  const q = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = q;
  for (const c of s) {
    const n = c.codePointAt(0);
    if (c === q || c === '\\') out += `\\${c}`;
    else if (c === '\t') out += '\\t';
    else if (c === '\n') out += '\\n';
    else if (c === '\r') out += '\\r';
    else if (c !== ' ' && UNPRINTABLE.test(c)) {
      out += n < 0x100 ? `\\x${n.toString(16).padStart(2, '0')}` : n < 0x10000 ? `\\u${n.toString(16).padStart(4, '0')}` : `\\U${n.toString(16).padStart(8, '0')}`;
    } else out += c;
  }
  return out + q;
}

/* plan_common.read_title's `by` (lines 1064-1076) in the title record beside the conversation's plan, or null. */
function titleBy(dataDir, sessionId) {
  let got;
  try { got = JSON.parse(fs.readFileSync(path.join(dataDir, `${sessionId}${TITLE_SUFFIX}`), 'utf8')); } catch (_) { return null; }
  if (!got || typeof got !== 'object' || Array.isArray(got) || !Number.isInteger(got.format) || got.format < 1) return null;
  return TITLE_BY.includes(got.by) ? got.by : 'user';
}

/* retitle.py's SAID and SUGGEST (lines 42-50). */
const SAID = {
  done: (g) => `Renamed: the conversation is now titled ${pyRepr(g.title)}.`,
  refused: (g) => `Not renamed: ${g.reason}.`,
  failed: (g) => `Not renamed: ${g.reason}.`,
  untaken: (g, agent) => `Not renamed: ${g.reason}. The title changes only through a VS Code window that shows ${agent} conversations.`,
  unclear: (g) => `Unclear whether it was renamed: ${g.reason}.`,
};
const SUGGEST = ' Record the suggestion first with retitle.py --suggest, the title on the first line and the reason after it.';

/* What retitle.py prints for the answer `got` and exits with (lines 113-116): { out, code }. A refusal while the user's
   title stands (plan_common.title_rule, lines 1205-1219) gets the line about --suggest. */
function say(got, { dataDir, agent, sessionId }) {
  const said = (SAID[got.outcome] || SAID.failed)(got, agent);
  const user = got.outcome === 'refused' && titleBy(dataDir, sessionId) === 'user';
  return { out: said + (user ? SUGGEST : ''), code: got.outcome === 'done' ? 0 : 1 };
}

/* retitle.py run with Python, the title on standard input and the conversation's id in the variable `env`
   (plan_agent.SELF_ENV): { out, code } with what it printed. */
function runScript({ script, dataDir, env, sessionId, title }) {
  return new Promise((resolve) => {
    let out = '';
    let p;
    try {
      p = spawn(PYTHON, [script, dataDir], { env: { ...process.env, [env]: sessionId }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) { resolve({ out: `retitle.py did not start: ${e.message}`, code: 1 }); return; }
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => resolve({ out: `retitle.py did not start: ${e.message}`, code: 1 }));
    p.on('close', (code) => resolve({ out: out.trim() || 'retitle.py printed nothing', code: code == null ? 1 : code }));
    p.stdin.end(`${title}\n`);
  });
}

/*
 * The rename a stand-in's call asks for: retitle.py `script` run with Python, or, on a machine with none, the request
 * written here as the script writes it. { out, code, by } with what retitle.py printed or would have printed, its exit
 * status, and `by`, 'retitle.py' or 'stand-in', which wrote the request.
 */
async function retitle({ script, dataDir, env, agent, sessionId, title }) {
  if (havePython()) return { ...await runScript({ script, dataDir, env, sessionId, title }), by: 'retitle.py' };
  const got = await request({ dataDir, agent, sessionId, title });
  return { ...say(got, { dataDir, agent, sessionId }), by: 'stand-in' };
}

module.exports = { havePython, retitle, runScript, request, say, pyRepr, PYTHON };
