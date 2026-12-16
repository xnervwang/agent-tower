// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reading the supervisor's first line (src/supervisor-line.js, shared/plugin/hooks/supervisor_line.py) folds only the
 * words before the title and after the key, and stops at the opening words of a line that does not begin with them.
 * So a long message that is not a supervisor's is neither folded nor run through a regular expression when the
 * conversation host tells whose turn it is (chat/src/host/turn-owner.js) or a chat page reads it
 * (chat/src/ui/view-model.js supervisorOf). On every example the reading is the one that folds the whole line, in
 * JavaScript and in Python alike.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const S = (n) => `${String(n).repeat(8)}-0000-4000-8000-${String(n).repeat(12)}`;
const LEAD = S(1), CX = 'codex:019a-Thread1', OC = 'opencode-plus:ses_SuperVisor01';
const MB = 1 << 20;
/* Longer than any part of a line that a reading needs to fold or match. */
const LONG = 1000;

const fold = (s) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
/* The reading of a first line that folds the whole line, by the rules the line's docs/protocol.md section states. */
function wholeLine(line, keyOf) {
  if (typeof line !== 'string') return null;
  let s = line.endsWith('\r') ? line.slice(0, -1) : line;
  s = s.replace(/[ \t]+$/, '');
  const low = fold(s);
  const word = ['supervisor', 'steward'].find((w) => low.startsWith(`sent by the ${w} `));
  const tail = ') for the user:';
  if (word === undefined || !low.endsWith(tail)) return null;
  const start = `sent by the ${word} `.length;
  if (s.length < start + tail.length) return null;
  const inner = s.slice(start, s.length - tail.length);
  const cut = inner.lastIndexOf('(');
  if (cut < 0) return null;
  const before = inner.slice(0, cut), key = keyOf(inner.slice(cut + 1));
  let title;
  if (before === '') title = '';
  else if (before.length >= 3 && before.startsWith('"') && before.endsWith('" ')) title = before.slice(1, -2);
  else return null;
  if (!key) return null;
  const i = key.indexOf(':');
  return { key, title, sourceId: i < 0 ? 'claude-code' : key.slice(0, i), sessionId: i < 0 ? key : key.slice(i + 1) };
}
/* [first line, the rest] of a message, after the white space before it. */
function firstOf(text) {
  if (typeof text !== 'string') return null;
  let i = 0;
  while (i < text.length && ' \t\n\r\u000b\u000c'.includes(text[i])) i++;
  const s = text.slice(i), end = s.indexOf('\n');
  return end < 0 ? [s, ''] : [s.slice(0, end), s.slice(end + 1)];
}

/* A generator of numbers in [0, 1) from `seed`, the same on every run. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Lines made of each opening, title, key, closing and end, then some of them with a few characters changed, and long ones. */
function examples() {
  const heads = ['Sent by the supervisor ', 'sent by the supervisor ', 'SENT BY THE SUPERVISOR ', 'Sent By The Steward ', 'sent by the steward ',
    'Sent by the supervisor', 'Sent by the  supervisor ', 'Sent by the boss ', 'Sent by the supervisoR\t', 'sent by the stewarD  ', '',
    ' Sent by the supervisor ', 'Sent by the supervisor "'];
  const titles = ['', '"Release" ', '"A (x)" ', '"" ', '" ', 'A ', '"A"', '"中文 \u{1F451}" ', '"Tab\there" '];
  const keys = [LEAD, LEAD.toUpperCase(), CX, OC, `claude-code:${LEAD.toUpperCase()}`, 'CODEX:Th', 'codex:', '', `codex:${'y'.repeat(201)}`];
  const tails = [') for the user:', ') FOR THE USER:', ') For The User:', ') for the user', ') for the user: more', ') for the user:)',
    ' for the user:', ')  for the user:', ') for the User:'];
  const ends = ['', ' ', '\t', ' \t ', '\r', ' \r', '\r\r', '\t\r', '\r ', 'x'];
  const lines = [];
  for (const h of heads) for (const t of titles) for (const k of keys) for (const c of tails) for (const e of ends) lines.push(`${h}${t}(${k}${c}${e}`);
  const rnd = random(58);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const alphabet = [...'sSeEnNtTuUpPrRvViIoOdDbByYwWaAfFhH ()":\t\r-_0123456789abcdef中', '\u{1F451}', ' ', ' '];
  const changed = [];
  for (let n = 0; n < 20000; n++) {
    let s = pick(lines);
    for (let k = 1 + Math.floor(rnd() * 3); k > 0; k--) {
      const at = Math.floor(rnd() * (s.length + 1)), op = Math.floor(rnd() * 4);
      if (op === 0) s = s.slice(0, at) + pick(alphabet) + s.slice(at);
      else if (op === 1) s = s.slice(0, at) + s.slice(at + 1);
      else if (op === 2) s = s.slice(0, at) + pick(alphabet) + s.slice(at + 1);
      else { const c = s[at] || ''; s = s.slice(0, at) + (c === fold(c) ? c.toUpperCase() : fold(c)) + s.slice(at + 1); }
    }
    changed.push(s);
  }
  const prose = 'The Quick Brown Fox Jumps Over The Lazy Dog. '.repeat(Math.ceil(MB / 45)).slice(0, MB);
  const long = {
    filler: `B31-fill-0-0 ${'x'.repeat(MB)}`,
    prose,
    capitals: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.repeat(Math.ceil(MB / 26)).slice(0, MB),
    spaces: ' '.repeat(MB),
    tabs: `${'\t'.repeat(MB)}\r`,
    'opening words then filler': `sent by the steward ${'z'.repeat(MB)}`,
    'opening words then brackets': `Sent by the supervisor ${'('.repeat(MB)}${LEAD}) for the user:`,
    'long title': `Sent by the supervisor "${'T'.repeat(MB)}" (${LEAD}) for the user:`,
    'trailing spaces': `Sent by the supervisor (${LEAD}) for the user:${' '.repeat(MB)}`,
  };
  /* Messages: some of the lines, with what may come before and after a first line. */
  const leads = ['', '\n \t ', '\r\n', '\u000b\u000c ', '　'], follows = ['', '\nRun the tests.', '\r\nbody\nmore', '\n'];
  const texts = [...lines.filter((_, i) => i % 13 === 0), ...changed.slice(0, 5000), ...Object.values(long)]
    .map((l, i) => `${leads[i % leads.length]}${l}${follows[(i >> 2) % follows.length]}`);
  return { lines, changed, long, texts };
}

/* Whether regular expression `re` can match only at the start of its subject: its source begins with ^ outside any
   alternative, and it is not multiline. */
function anchored(re) {
  if (re.flags.includes('m') || !re.source.startsWith('^')) return false;
  let depth = 0, inClass = false;
  for (let i = 0; i < re.source.length; i++) {
    const c = re.source[i];
    if (c === '\\') { i++; continue; }
    if (inClass) { if (c === ']') inClass = false; continue; }
    if (c === '[') inClass = true;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === '|' && depth === 0) return false;
  }
  return true;
}

/* What ran over more than LONG characters while fn() ran: each regular expression not anchored at the start, string
   search, split or change of case, once each as [what, the most characters it ran over]. String.prototype and
   RegExp.prototype are as they were afterwards. */
function longScans(fn) {
  const seen = new Map();
  const saved = [];
  const patch = (proto, name, subjectOf, patternOf) => {
    const orig = proto[name];
    saved.push([proto, name, orig]);
    proto[name] = function scanned(...args) {
      const subject = subjectOf(this, args), pattern = patternOf(this, args);
      if (typeof subject === 'string' && subject.length > LONG && !(pattern instanceof RegExp && anchored(pattern))) {
        const what = pattern instanceof RegExp ? `${name} ${pattern}` : name;
        seen.set(what, Math.max(seen.get(what) || 0, subject.length));
      }
      return orig.apply(this, args);
    };
  };
  for (const name of ['replace', 'replaceAll', 'match', 'matchAll', 'search', 'split']) patch(String.prototype, name, (t) => String(t), (t, a) => a[0]);
  for (const name of ['toLowerCase', 'toUpperCase', 'toLocaleLowerCase', 'toLocaleUpperCase']) patch(String.prototype, name, (t) => String(t), () => null);
  for (const name of ['exec', 'test']) patch(RegExp.prototype, name, (t, a) => String(a[0]), (t) => t);
  try { fn(); } finally { for (const [proto, name, orig] of saved) proto[name] = orig; }
  return [...seen].sort();
}

const hasLoneSurrogate = (s) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

module.exports = async ({ eq, note, tmp, root }) => {
  const line = require(path.join(root, 'src', 'supervisor-line.js'));
  const vm = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { messageOwner } = require(path.join(root, 'chat', 'src', 'host', 'turn-owner.js'));
  const { lines, changed, long, texts } = examples();
  const all = [...lines, ...changed, ...Object.values(long), null, 5, undefined];
  const ref = (l) => wholeLine(l, line.keyOf);
  const refSender = (t) => { const f = firstOf(t); return f ? ref(f[0]) : null; };
  const refBody = (t) => { if (typeof t !== 'string') return ''; const f = firstOf(t); return f && ref(f[0]) ? f[1] : t; };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /* ── The same reading as folding the whole line ── */
  {
    const read = all.filter((l) => ref(l)).length;
    eq(all.filter((l) => !same(line.parse(l), ref(l))).slice(0, 3), [],
      `parse() reads ${all.length} lines as folding the whole line does: ${read} supervisors' first lines and ${all.length - read} others`);
    eq([texts.filter((t) => !same(line.senderOf(t), refSender(t))).slice(0, 3), texts.filter((t) => line.bodyOf(t) !== refBody(t)).slice(0, 3)], [[], []],
      `senderOf() and bodyOf() read ${texts.length} messages the same way, with white space or a carriage return around the first line`);
    eq(texts.filter((t) => {
      const got = vm.supervisorOf(t), want = refSender(t);
      return want ? !got || got.key !== want.key || got.sourceId !== want.sourceId || got.sessionId !== want.sessionId || got.body !== refBody(t) : got !== null;
    }).slice(0, 3), [], 'and a chat page takes the same messages as a supervisor\'s, with the same key and the words after the line');
    eq([ref(long['long title']) !== null, ref(long['trailing spaces']) !== null, ref(long['opening words then brackets'])], [true, true, null],
      'the long examples include first lines with a long title or long trailing spaces, and a long line that begins with the opening words but is not one');
  }

  /* ── A long message is not folded or scanned through ── */
  {
    const others = Object.entries(long).filter(([, l]) => ref(l) === null && !/^\s*sent by the (supervisor|steward) /i.test(l.slice(0, 64)));
    eq(others.map(([name]) => name), ['filler', 'prose', 'capitals', 'spaces', 'tabs'], 'the long messages that do not begin with the opening words');
    eq(longScans(() => ref(long.prose)).length > 0, true, 'the record of long scans sees the whole line folded when it is');
    const scans = (fn) => Object.fromEntries(others.map(([name, l]) => [name, longScans(() => fn(l))]).filter(([, s]) => s.length));
    eq(scans((l) => [line.parse(l), line.senderOf(l), line.bodyOf(l), line.senderOf(`${l}\nbody`)]), {},
      `parse(), senderOf() and bodyOf() fold and match nothing longer than ${LONG} characters of a 1 MB line that does not begin with the opening words`);
    eq(scans((l) => [vm.supervisorOf(l), vm.supervisorOf(`\n${l}\nbody`)]), {}, 'nor does a chat page\'s supervisorOf()');
    eq(scans((l) => [messageOwner({ type: 'userMessage', text: l }), messageOwner({ type: 'userMessage', text: `${l}\nmore` })]), {},
      'nor does telling whose turn such a message is (turn-owner.js messageOwner)');
    eq([messageOwner({ type: 'userMessage', text: long.prose }), messageOwner({ type: 'userMessage', text: `Sent by the supervisor (${LEAD}) for the user:\n${long.prose}` }),
      messageOwner({ type: 'userMessage', text: `Supervisor notice from Agent Tower: ${long.prose}` })], ['user', 'user', 'other'],
    'and such a message is the user\'s, as is a supervisor\'s with a long body, while a long notice is not');
  }

  /* ── supervisor_line.py reads the same and folds as little ── */
  const python = ['python3', 'python'].find((p) => cp.spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 7)']).status === 0);
  if (!python) { note('no Python 3.7 or later here: the long first line checks of supervisor_line.py were not run'); return; }
  const dir = tmp('long-lines');
  const input = path.join(dir, 'in.json'), output = path.join(dir, 'out.json');
  const pyLines = [...lines, ...changed, ...Object.values(long)].filter((l) => !hasLoneSurrogate(l));
  const pyTexts = texts.filter((t) => !hasLoneSurrogate(t));
  const others = Object.entries(long).filter(([, l]) => ref(l) === null && !/^\s*sent by the (supervisor|steward) /i.test(l.slice(0, 64))).map(([, l]) => l);
  fs.writeFileSync(input, JSON.stringify({ lines: pyLines, texts: pyTexts, others }));
  const r = cp.spawnSync(python, ['-B', '-c', `import json, sys
sys.path.insert(0, ${JSON.stringify(path.join(root, 'shared', 'plugin', 'hooks'))})
import supervisor_line as L
d = json.load(open(sys.argv[1], encoding="utf-8"))
fold = L._fold
widest = [0]
def counted(s):
    widest[0] = max(widest[0], len(s))
    return fold(s)
L._fold = counted
for l in d["others"]:
    L.parse_line(l), L.sender_of(l), L.body_of(l), L.sender_of(l + "\\nbody")
folded = widest[0]
L._fold = fold
json.dump({"parse": [L.parse_line(l) for l in d["lines"]], "sender": [L.sender_of(t) for t in d["texts"]],
  "body": [L.body_of(t) for t in d["texts"]], "folded": folded}, open(sys.argv[2], "w", encoding="utf-8"))`, input, output],
  { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  let got = null;
  try { got = JSON.parse(fs.readFileSync(output, 'utf8')); } catch (_) { got = { err: (r.stderr || r.stdout || '').slice(-600) }; }
  eq([pyLines.filter((l, i) => !got.parse || !same(got.parse[i], line.parse(l))).length,
    pyTexts.filter((t, i) => !got.sender || !same(got.sender[i], line.senderOf(t))).length,
    pyTexts.filter((t, i) => !got.body || got.body[i] !== line.bodyOf(t)).length], [0, 0, 0],
  `supervisor_line.py reads the same ${pyLines.length} lines and ${pyTexts.length} messages as src/supervisor-line.js`);
  eq(got.folded <= 'sent by the supervisor '.length, true,
    `and folds no more than the opening words of a 1 MB line that does not begin with them (widest fold: ${got.folded} characters)`);
};
