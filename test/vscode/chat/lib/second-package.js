// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A second package of the package under test, as a candidate packed again from a later commit is: the same version, a
 * build id of its own (src/build-id.js), and other files in each agent's copy of the work plan plugin and in the host's
 * scripts, so that the work plan plugin's copies and the conversation host's build tell the two apart. Installed by
 * VS Code after the first, it is the newer build (src/build-order.js).
 *
 * A .vsix is a zip. Every entry of the package is copied into the new one as it is, but for:
 *   extension/build-id.json                                  a record of the same commit, made now
 *   extension/chat/<agent>-plugin/agent-work-plan/hooks/plan_common.py   (claude, codex, opencode, antigravity)
 *   extension/src/agent-host/main.js                         each with a comment line added at its end
 * and, where the package has it, each agent's plan_common.js beside plan_common.py (NODE_FILE), with one too: a copy
 * of the plugin that runs the scripts on Node holds only that one (OpenCode's, chat/src/workplan installScripts()).
 *
 *   make(vsix, out, { mark, at })   writes the package to `out`; resolves to { id, was, changed }: the new build id, the
 *                                   package's own and the entries changed. Throws when the package lacks one of them.
 *   read(file)                      the entries of a zip: [{ name, data, time, date, attr }]
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const AGENTS = ['claude', 'codex', 'opencode', 'antigravity'];
const PLUGIN_FILE = (agent) => `extension/chat/${agent}-plugin/agent-work-plan/hooks/plan_common.py`;
const NODE_FILE = (agent) => `extension/chat/${agent}-plugin/agent-work-plan/hooks/plan_common.js`;
const HOST_FILE = 'extension/src/agent-host/main.js';
const BUILD_ID = 'extension/build-id.json';

/* CRC-32 of `buf`, as zip has it; zlib.crc32 where this Node has it. */
let table = null;
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (const b of buf) c = table[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function read(file) {
  const buf = fs.readFileSync(file);
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error(`${file} is not a zip: no end of its central directory`);
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const out = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error(`${file}: entry ${n} of its central directory is not one`);
    const method = buf.readUInt16LE(at + 10), time = buf.readUInt16LE(at + 12), date = buf.readUInt16LE(at + 14);
    const compressed = buf.readUInt32LE(at + 20), size = buf.readUInt32LE(at + 24);
    const nameLen = buf.readUInt16LE(at + 28), extraLen = buf.readUInt16LE(at + 30), commentLen = buf.readUInt16LE(at + 32);
    const attr = buf.readUInt32LE(at + 38), local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + compressed);
    const data = method === 0 ? Buffer.from(raw) : method === 8 ? zlib.inflateRawSync(raw) : null;
    if (!data) throw new Error(`${file}: ${name} is stored with method ${method}, which this does not read`);
    if (data.length !== size) throw new Error(`${file}: ${name} gave ${data.length} bytes, not ${size}`);
    out.push({ name, data, time, date, attr });
    at += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function write(file, entries) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const packed = e.data.length ? zlib.deflateRawSync(e.data) : Buffer.alloc(0);
    const method = e.data.length ? 8 : 0;
    const crc = crc32(e.data);
    const flags = /[^\x20-\x7e]/.test(e.name) ? 0x800 : 0;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(flags, 6); head.writeUInt16LE(method, 8);
    head.writeUInt16LE(e.time, 10); head.writeUInt16LE(e.date, 12); head.writeUInt32LE(crc, 14); head.writeUInt32LE(packed.length, 18);
    head.writeUInt32LE(e.data.length, 22); head.writeUInt16LE(name.length, 26); head.writeUInt16LE(0, 28);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(0x031e, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(flags, 8); c.writeUInt16LE(method, 10);
    c.writeUInt16LE(e.time, 12); c.writeUInt16LE(e.date, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(packed.length, 20);
    c.writeUInt32LE(e.data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(e.attr >>> 0, 38); c.writeUInt32LE(offset, 42);
    locals.push(head, name, packed);
    centrals.push(c, name);
    offset += head.length + name.length + packed.length;
  }
  const dir = Buffer.concat(centrals);
  const tail = Buffer.alloc(22);
  tail.writeUInt32LE(0x06054b50, 0); tail.writeUInt16LE(entries.length, 8); tail.writeUInt16LE(entries.length, 10);
  tail.writeUInt32LE(dir.length, 12); tail.writeUInt32LE(offset, 16);
  fs.writeFileSync(file, Buffer.concat([...locals, dir, tail]));
}

function make(vsix, out, { mark = 'a second package of this version', at = Date.now() } = {}) {
  const entries = read(vsix);
  const byName = new Map(entries.map((e) => [e.name, e]));
  const wanted = [BUILD_ID, HOST_FILE, ...AGENTS.map(PLUGIN_FILE)];
  const missing = wanted.filter((n) => !byName.has(n));
  if (missing.length) throw new Error(`${vsix} has no ${missing.join(', ')}`);
  let was = {};
  try { was = JSON.parse(byName.get(BUILD_ID).data.toString('utf8')) || {}; } catch (_) { was = {}; }
  const buildId = require(path.join(ROOT, 'src', 'build-id.js'));
  let ms = Math.floor(Number(at)) || Date.now();
  const wasAt = Date.parse(String(was.packed || ''));
  if (Number.isFinite(wasAt) && ms <= wasAt) ms = wasAt + 1;
  const record = buildId.make({ commit: String(was.commit || ''), dirty: was.dirty === true, at: ms });
  byName.get(BUILD_ID).data = Buffer.from(`${JSON.stringify(record, null, 2)}\n`);
  const line = String(mark).replace(/[\r\n]+/g, ' ');
  for (const n of AGENTS.map(PLUGIN_FILE)) byName.get(n).data = Buffer.concat([byName.get(n).data, Buffer.from(`\n# ${line}\n`)]);
  const nodes = AGENTS.map(NODE_FILE).filter((n) => byName.has(n));
  for (const n of nodes) byName.get(n).data = Buffer.concat([byName.get(n).data, Buffer.from(`\n// ${line}\n`)]);
  byName.get(HOST_FILE).data = Buffer.concat([byName.get(HOST_FILE).data, Buffer.from(`\n/* ${line.replace(/\*\//g, '* /')} */\n`)]);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  write(out, entries);
  return { id: record.id, was: String(was.id || ''), changed: [...wanted, ...nodes] };
}

module.exports = { make, read, write, AGENTS, PLUGIN_FILE, NODE_FILE, HOST_FILE, BUILD_ID };
