// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Compares the stream-json protocol of the newest Claude Code with the names the Claude engine knows
 * (src/engines/claude/protocol-known.js): the message types the program writes, the subtypes of its system messages,
 * and the subtypes of the control requests either side sends.
 *
 *   node test/claude-against-latest.js                  the sdk.d.ts of npm's @anthropic-ai/claude-agent-sdk, in the
 *                                                       version for the newest Claude Code release
 *   CLAUDE_PROTOCOL_VERSION=2.1.353 node ...            the version for that Claude Code release instead
 *   node test/claude-against-latest.js --sdk <path>     an sdk.d.ts on this machine, or the folder of an installed
 *                                                       @anthropic-ai/claude-agent-sdk, whose package.json names its
 *                                                       Claude Code release
 *   ... --sample <file>                                 also writes to <file>, from the release just checked, the
 *                                                       sample that test/parts/96oe-claude-protocol.js reads
 *                                                       (test/claude-sdk-sample.d.ts)
 *   ... --no-settings                                   without the settings schema check below
 *
 * The names come from the Agent SDK because the program does not list them: sdk.d.ts declares what the program writes
 * (StdoutMessage) and the requests of its control protocol (SDKControlRequestInner), and each version of the package
 * names the Claude Code release it describes in its claudeCodeVersion. Only sdk.d.ts is taken from the package's
 * archive, and only when the archive's sha512 is the one npm records; nothing is installed or written.
 *
 * The first line names the release: "Claude Code <version> from …", or "sdk.d.ts in <file>" for a file that names
 * none. It exits 1 in three cases: a name that is in none of the lists, a name the engine handles that the
 * release no longer has, or an sdk.d.ts that could not be read whole. It exits 2 when the check could not run.
 *
 * It then runs test/claude-settings-schema-against-latest.js, the copy of the settings schema against SchemaStore's
 * newest, and prints what that said under "hint": it does not change the exit status.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const known = require('../src/engines/claude/protocol-known');

const REGISTRY = 'https://registry.npmjs.org';
const PACKAGE = '@anthropic-ai/claude-agent-sdk';
const ENTRY = 'package/sdk.d.ts';
const SETTINGS_CHECK = path.join(__dirname, 'claude-settings-schema-against-latest.js');
const SETTINGS_MS = 120000;

const parse = (v) => (/^(\d+)\.(\d+)\.(\d+)$/.exec(String(v || '')) || []).slice(1).map(Number);
const newer = (a, b) => { const x = parse(a), y = parse(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };

async function fetchRetrying(url) {
  let err;
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((done) => setTimeout(done, 5000 * i));
    try {
      const res = await fetch(url);
      if (res.status < 500) return res;
      err = new Error(`${url} returned ${res.status}`);
    } catch (e) { err = e; }
  }
  throw err;
}

/*
 * Picks the version to check from npm's package document (packument) `doc`: the one for Claude Code `want`, else the
 * one for the newest Claude Code release. When several match, the one published last wins. Versions npm marks
 * deprecated, and those whose claudeCodeVersion is not an x.y.z version, are left out. { version, claudeCode, dist }.
 */
function pickVersion(doc, want = '') {
  const time = (doc && doc.time) || {};
  const all = Object.entries((doc && doc.versions) || {}).filter(([, m]) => m && !m.deprecated && parse(m.claudeCodeVersion).length === 3);
  const named = want ? all.filter(([, m]) => m.claudeCodeVersion === want) : all;
  if (!named.length) throw new Error(want ? `npm has no ${PACKAGE} for Claude Code ${want}` : `npm lists no ${PACKAGE} that names its Claude Code release`);
  named.sort(([va, a], [vb, b]) => newer(a.claudeCodeVersion, b.claudeCodeVersion) || String(time[va] || '').localeCompare(String(time[vb] || '')));
  const [version, m] = named[named.length - 1];
  return { version, claudeCode: m.claudeCodeVersion, dist: m.dist || {} };
}

/** Whether the sha512 of `buf` is one of those in the subresource integrity string `sri`. */
function integrityOk(buf, sri) {
  const want = String(sri || '').split(/\s+/).filter((s) => s.startsWith('sha512-')).map((s) => s.slice(7));
  return want.length > 0 && want.includes(crypto.createHash('sha512').update(buf).digest('base64'));
}

/*
 * The bytes of entry `name` in tar archive `tar` (a Buffer). Null when the archive has no such entry or is cut off
 * inside it. A long path comes before its entry, in a pax header (npm writes these) or a GNU long-name entry, and is
 * taken as the name of the entry that follows.
 */
function pickEntry(tar, name) {
  const field = (b, start, end) => {
    const s = b.subarray(start, end);
    const z = s.indexOf(0);
    return s.toString('utf8', 0, z < 0 ? s.length : z);
  };
  let nextName = '';
  for (let off = 0; off + 512 <= tar.length;) {
    const h = tar.subarray(off, off + 512);
    if (h.every((b) => b === 0)) return null;
    const size = parseInt(field(h, 124, 136).trim() || '0', 8) || 0;
    const type = h[156] === 0 ? '0' : String.fromCharCode(h[156]);
    const body = tar.subarray(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
    if (type === 'x') {
      const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString('utf8'));
      if (m) nextName = m[1];
      continue;
    }
    if (type === 'L') { nextName = field(body, 0, body.length); continue; }
    let entry = field(h, 0, 100);
    if (h.toString('latin1', 257, 263) === 'ustar\0' && field(h, 345, 500)) entry = `${field(h, 345, 500)}/${entry}`;
    if (nextName) { entry = nextName; nextName = ''; }
    if ((type === '0' || type === '7') && entry === name) return body.length === size ? Buffer.from(body) : null;
  }
  return null;
}

/* The sdk.d.ts of npm's PACKAGE for Claude Code `want`, or the newest: { text, claudeCode, sdk, from }. */
async function fromNpm(want) {
  const res = await fetchRetrying(`${REGISTRY}/${PACKAGE.replace('/', '%2f')}`);
  if (!res.ok) throw new Error(`npm has no ${PACKAGE} (${res.status})`);
  const { version, claudeCode, dist } = pickVersion(await res.json(), want);
  if (!String(dist.tarball || '').startsWith(`${REGISTRY}/`)) throw new Error(`npm gives no archive of ${PACKAGE}@${version} on ${REGISTRY}`);
  const got = await fetchRetrying(dist.tarball);
  if (!got.ok) throw new Error(`the download of ${PACKAGE}@${version} returned ${got.status}`);
  const tgz = Buffer.from(await got.arrayBuffer());
  if (!integrityOk(tgz, dist.integrity)) throw new Error(`the archive of ${PACKAGE}@${version} is not the one npm records (sha512)`);
  const entry = pickEntry(zlib.gunzipSync(tgz), ENTRY);
  if (!entry) throw new Error(`the archive of ${PACKAGE}@${version} has no ${ENTRY}`);
  return { text: entry.toString('utf8'), claudeCode, sdk: version, from: `npm (${PACKAGE} ${version})` };
}

/* Reads the sdk.d.ts at `given`, a file or a package folder. */
function fromDisk(given) {
  const p = path.resolve(given);
  const dir = fs.statSync(p).isDirectory() ? p : '';
  const file = dir ? path.join(dir, 'sdk.d.ts') : p;
  let pkg = {};
  if (dir) { try { pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')); } catch (_) { pkg = {}; } }
  const claudeCode = parse(pkg.claudeCodeVersion).length === 3 ? pkg.claudeCodeVersion : '';
  return { text: fs.readFileSync(file, 'utf8'), claudeCode, sdk: claudeCode ? String(pkg.version || '') : '', from: given, file: given };
}

/* What test/claude-settings-schema-against-latest.js said, as lines of the report. */
function settingsHint() {
  const r = spawnSync(process.execPath, [SETTINGS_CHECK], { encoding: 'utf8', timeout: SETTINGS_MS });
  const said = `${r.stdout || ''}${r.stderr || ''}`.split('\n').map((l) => l.trimEnd()).filter(Boolean);
  const how = r.error ? `did not finish (${r.error.code || r.error.message})` : `exited ${r.status}`;
  return [{ level: 'hint', text: `settings schema, not counted: test/claude-settings-schema-against-latest.js ${how}` },
    ...said.map((l) => ({ level: 'hint', text: `  ${l}` }))];
}

async function main(argv = process.argv.slice(2)) {
  const opt = { settings: true };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--sdk' || argv[i] === '--sample') {
      if (i + 1 >= argv.length) throw new Error(`${argv[i]} needs a path`);
      opt[argv[i].slice(2)] = argv[++i];
    } else if (argv[i] === '--no-settings') opt.settings = false;
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  const got = opt.sdk ? fromDisk(opt.sdk) : await fromNpm(process.env.CLAUDE_PROTOCOL_VERSION || '');
  if (opt.sample && !(got.claudeCode && got.sdk)) throw new Error('--sample needs a release of the Agent SDK that names its version and its Claude Code release');
  console.log(got.claudeCode ? `Claude Code ${got.claudeCode} from ${got.from}` : `sdk.d.ts in ${got.file}`);
  const r = known.report(known.readSdk(got.text));
  for (const l of r.lines) console.log(`${l.level.padEnd(6)}${l.text}`);
  if (opt.sample) {
    const title = `${PACKAGE} ${got.sdk} for Claude Code ${got.claudeCode}: the declarations of its sdk.d.ts that `
      + 'test/claude-against-latest.js reads, each object type cut down to its type and subtype (written with --sample).';
    fs.writeFileSync(path.resolve(opt.sample), known.sampleOf(got.text, title));
    console.log(`sample written to ${opt.sample}`);
  }
  if (opt.settings) for (const l of settingsHint()) console.log(`${l.level.padEnd(6)}${l.text}`);
  return r.failed ? 1 : 0;
}

if (require.main === module) {
  main().then((code) => process.exit(code), (e) => {
    console.error(`could not check the latest Claude Code: ${String((e && e.message) || e).split('\n')[0]}`);
    process.exit(2);
  });
}

module.exports = { pickVersion, integrityOk, pickEntry, fromNpm, fromDisk, main };
