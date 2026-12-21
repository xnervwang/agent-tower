// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks the newest Codex against what the Codex engine knows of its app-server (src/engines/codex/protocol-known.js),
 * before people run it: every request its app-server can send the client, every notification, every type of thread
 * item, the statuses of a thread and of a turn, and the tools of the model that can ask the user something.
 *
 *   node test/codex-against-latest.js                    the codex program of npm's @openai/codex, tag latest
 *   CODEX_PROTOCOL_TAG=alpha node ...                    another tag of that package
 *   node test/codex-against-latest.js --codex <program>  a codex program on this machine
 *   node test/codex-against-latest.js --schema <dir>     a schema `codex app-server generate-json-schema` wrote
 *   ... --fixture <file>                                 also writes the build just checked as the fixture
 *                                                        test/parts/96o-codex-protocol.js reads (test/codex-protocol.json)
 *
 * The engine runs the codex on PATH, which npm, Homebrew and Codex's own releases install alike, so the program is taken
 * from npm: the package of this machine's platform, used only when its sha512 is the one npm records. Only the program is
 * taken from it, into a temporary folder, and nothing is installed. It is run with a CODEX_HOME of its own, as
 * `codex app-server generate-json-schema --experimental`, since the engine asks for the experimental API; its tool
 * handlers are read from the program itself. Each run of it goes through test/vscode/lib/codex-net-guard.js. The
 * program's CODEX_HOME names a model provider on this machine, and codex's connections go to the guard's proxy, which
 * refuses any to another machine; a refused connection makes the check fail with exit status 2.
 *
 * The first line names the build: "codex <version> from …", or "schema in <dir>". Exits 1 when a name is in no list or
 * the engine handles one the build no longer has, and 2 when the check could not run.
 *
 * The fixture holds only what the lists are read from, one entry to a line so that the next build's differs line by
 * line: the build's version, its server requests and notifications, its item types and statuses, and the tool handlers
 * of its program. A schema folder alone has no program to read the tools from, so --fixture needs a program.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { execFileSync } = require('child_process');
const known = require('../src/engines/codex/protocol-known');
const codexNetGuard = require('./vscode/lib/codex-net-guard');

const REGISTRY = 'https://registry.npmjs.org';
const PACKAGE = '@openai/codex';
const PLATFORMS = Object.freeze(['linux-x64', 'linux-arm64', 'darwin-x64', 'darwin-arm64', 'win32-x64', 'win32-arm64']);
/* The program in the package of one platform: package/vendor/<target triple>/bin/codex. */
const PROGRAM = /^package\/vendor\/[^/]+\/bin\/codex(\.exe)?$/;

/** The suffix of the npm version that holds the codex program for `platform` and `arch`, or ''. */
function npmPlatform(platform = process.platform, arch = process.arch) {
  const p = `${platform}-${arch}`;
  return PLATFORMS.includes(p) ? p : '';
}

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

async function manifest(spec) {
  const res = await fetchRetrying(`${REGISTRY}/${PACKAGE}/${encodeURIComponent(spec)}`);
  if (!res.ok) throw new Error(`npm has no ${PACKAGE}@${spec} (${res.status})`);
  return res.json();
}

/** Whether the sha512 of `file` is one of those in the subresource integrity string `sri`. */
function integrityOk(file, sri) {
  const want = String(sri || '').split(/\s+/).filter((s) => s.startsWith('sha512-')).map((s) => s.slice(7));
  if (!want.length) return false;
  const hash = crypto.createHash('sha512');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(8 * 1024 * 1024);
    for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null));) hash.update(buf.subarray(0, n));
  } finally { fs.closeSync(fd); }
  return want.includes(hash.digest('base64'));
}

/*
 * Writes the codex program of the gzipped tar `tgz` to `out` and resolves with its path in the archive, or '' when it
 * has none. Every other entry is read past: nothing is written under a name the archive gives. A pax header's path, as
 * npm writes for a long one, is the name of the entry after it.
 */
async function pickProgram(tgz, out) {
  const head = Buffer.alloc(512);
  let headLen = 0;
  let remaining = 0;
  let pad = 0;
  let mode = 'skip';
  let collected = [];
  let nextName = '';
  let fd = null;
  let picked = '';
  const field = (h, start, end) => {
    const b = h.subarray(start, end);
    const z = b.indexOf(0);
    return b.toString('utf8', 0, z < 0 ? b.length : z);
  };
  const onHeader = (h) => {
    remaining = 0;
    pad = 0;
    mode = 'skip';
    if (h.every((b) => b === 0)) return;
    remaining = parseInt(field(h, 124, 136).trim() || '0', 8) || 0;
    pad = (512 - (remaining % 512)) % 512;
    const type = h[156] === 0 ? '0' : String.fromCharCode(h[156]);
    if (type === 'x' || type === 'L') { mode = type; collected = []; return; }
    let name = field(h, 0, 100);
    if (h.toString('latin1', 257, 263) === 'ustar\0' && field(h, 345, 500)) name = `${field(h, 345, 500)}/${name}`;
    if (nextName) { name = nextName; nextName = ''; }
    if ((type === '0' || type === '7') && !picked && PROGRAM.test(name)) {
      mode = 'write';
      picked = name;
      fd = fs.openSync(out, 'w', 0o755);
    }
  };
  const onBodyEnd = () => {
    if (mode === 'x') {
      const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(Buffer.concat(collected).toString('utf8'));
      if (m) nextName = m[1];
    } else if (mode === 'L') nextName = field(Buffer.concat(collected), 0, undefined);
    else if (mode === 'write') { fs.closeSync(fd); fd = null; }
    mode = 'skip';
  };
  try {
    for await (const chunk of fs.createReadStream(tgz).pipe(zlib.createGunzip())) {
      let off = 0;
      while (off < chunk.length) {
        if (remaining > 0) {
          const n = Math.min(remaining, chunk.length - off);
          const part = chunk.subarray(off, off + n);
          if (mode === 'write') fs.writeSync(fd, part);
          else if (mode === 'x' || mode === 'L') collected.push(Buffer.from(part));
          remaining -= n;
          off += n;
          if (!remaining) onBodyEnd();
        } else if (pad > 0) {
          const n = Math.min(pad, chunk.length - off);
          pad -= n;
          off += n;
        } else {
          const n = Math.min(512 - headLen, chunk.length - off);
          chunk.copy(head, headLen, off, off + n);
          headLen += n;
          off += n;
          if (headLen === 512) {
            headLen = 0;
            onHeader(head);
            if (!remaining) onBodyEnd();
          }
        }
      }
    }
  } finally {
    /* An archive that ends inside the program leaves no part of it behind. */
    if (fd !== null) { fs.closeSync(fd); fs.rmSync(out, { force: true }); picked = ''; }
  }
  return picked;
}

/* The name an entry of a schema's oneOf or anyOf gives under `key` (method or type), from enum or const; '' for none. */
function nameOf(v, key) {
  const p = v && v.properties && v.properties[key];
  if (!p) return '';
  return String(Array.isArray(p.enum) && p.enum.length ? p.enum[0] : p.const || '');
}
const named = (list, key) => (Array.isArray(list) ? list : []).map((v) => nameOf(v, key)).filter(Boolean)
  .map((n) => ({ properties: { [key]: { enum: [n] } } }));
const entries = (s) => (s && (s.oneOf || s.anyOf)) || [];

/* The fixture of build `version`: the parts of the schema in folder `dir` that the lists are read from, and the names of
   the tool handlers its program has. */
function fixtureOf(dir, toolHandlers, version) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const req = read('ServerRequest.json');
  const note = read('ServerNotification.json');
  const d = note.definitions || {};
  return {
    codex: String(version),
    'ServerRequest.json': { oneOf: named(entries(req), 'method') },
    'ServerNotification.json': {
      oneOf: named(entries(note), 'method'),
      definitions: {
        ThreadItem: { oneOf: named(entries(d.ThreadItem), 'type') },
        ThreadStatus: { oneOf: named(entries(d.ThreadStatus), 'type') },
        ThreadActiveFlag: { enum: ((d.ThreadActiveFlag && d.ThreadActiveFlag.enum) || []).map(String) },
        TurnStatus: { enum: ((d.TurnStatus && d.TurnStatus.enum) || []).map(String) },
      },
    },
    toolHandlers: [...new Set(toolHandlers.map(String))].sort(),
  };
}

/* The fixture as the file is written: one method, type or name to a line. */
function fixtureText(fx) {
  const lines = (arr, pad) => `[\n${arr.map((x) => pad + JSON.stringify(x)).join(',\n')}\n${pad.slice(1)}]`;
  const n = fx['ServerNotification.json'];
  const d = n.definitions;
  return `${[
    '{',
    ` "codex": ${JSON.stringify(fx.codex)},`,
    ` "ServerRequest.json": { "oneOf": ${lines(fx['ServerRequest.json'].oneOf, '  ')} },`,
    ' "ServerNotification.json": {',
    `  "oneOf": ${lines(n.oneOf, '   ')},`,
    '  "definitions": {',
    `   "ThreadItem": { "oneOf": ${lines(d.ThreadItem.oneOf, '    ')} },`,
    `   "ThreadStatus": { "oneOf": ${lines(d.ThreadStatus.oneOf, '    ')} },`,
    `   "ThreadActiveFlag": ${JSON.stringify(d.ThreadActiveFlag)},`,
    `   "TurnStatus": ${JSON.stringify(d.TurnStatus)}`,
    '  }',
    ' },',
    ` "toolHandlers": ${lines(fx.toolHandlers, '  ')}`,
    '}',
  ].join('\n')}\n`;
}

/* The name npm gives the package of codex `version` for `platform` (PACKAGE@<version>-<platform>). */
const tarballName = (version, platform = npmPlatform()) => `codex-${version}-${platform}.tgz`;

/* The codex program of `tgz`, a package of PACKAGE for `platform`, unpacked into `work`: only the program, as codex or
   codex.exe. */
async function fromTarball(tgz, work, platform = npmPlatform()) {
  const program = path.join(work, platform.startsWith('win32') ? 'codex.exe' : 'codex');
  if (!(await pickProgram(tgz, program))) throw new Error(`${tgz} has no package/vendor/*/bin/codex`);
  return { program, from: tgz };
}

/* The codex program of npm's PACKAGE at tag `tag`, for this machine, unpacked into `work`. */
async function fromNpm(work, tag) {
  const platform = npmPlatform();
  if (!platform) throw new Error(`npm has no codex program for ${process.platform}-${process.arch}`);
  const { version } = await manifest(tag);
  const { dist } = await manifest(`${version}-${platform}`);
  if (!dist || !String(dist.tarball || '').startsWith(`${REGISTRY}/`)) throw new Error(`npm gives no package of ${version}-${platform} on ${REGISTRY}`);
  const tgz = path.join(work, 'codex.tgz');
  const res = await fetchRetrying(dist.tarball);
  if (!res.ok || !res.body) throw new Error(`the package download returned ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tgz));
  if (!integrityOk(tgz, dist.integrity)) throw new Error(`the package of ${version}-${platform} is not the one npm records (sha512)`);
  const { program } = await fromTarball(tgz, work, platform);
  fs.rmSync(tgz, { force: true });
  return { program, from: `npm (${PACKAGE}@${tag}, ${platform})` };
}

async function main(argv = process.argv.slice(2)) {
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--codex' || argv[i] === '--schema' || argv[i] === '--fixture') opt[argv[i].slice(2)] = argv[++i];
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  if (opt.fixture && opt.schema) throw new Error('--fixture needs a codex program to read its tools from, which --schema does not give');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-codex-protocol-'));
  try {
    let found;
    if (opt.schema) {
      found = { ...known.readSchema(opt.schema), tools: null };
      console.log(`schema in ${opt.schema}`);
    } else {
      const { program, from } = opt.codex ? { program: path.resolve(opt.codex), from: opt.codex } : await fromNpm(work, process.env.CODEX_PROTOCOL_TAG || 'latest');
      /* Codex warns about a CODEX_HOME under the temporary folder, so the program is given one of its own beside it. */
      const tmpDir = path.join(work, 'tmp');
      const env = { ...process.env, CODEX_HOME: path.join(work, 'codex-home'), TMPDIR: tmpDir, TMP: tmpDir, TEMP: tmpDir };
      fs.mkdirSync(env.CODEX_HOME);
      fs.mkdirSync(tmpDir);
      codexNetGuard.writeLocalConfig(env.CODEX_HOME);
      const guard = await codexNetGuard.start({ dir: path.join(work, 'codex-net-guard') });
      Object.assign(env, guard.env());
      const run = (args, timeout) => {
        const ok = codexNetGuard.checkConfig({ codexHome: env.CODEX_HOME, cwd: process.cwd(), args, env });
        if (!ok.ok) throw new Error(`codex ${args.join(' ')} not started: ${ok.problems.join('; ')}`);
        let out;
        try {
          out = execFileSync(program, args, { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout });
        } catch (e) {
          const said = String(e.stderr || '').trim().split('\n').pop();
          throw new Error(`codex ${args.join(' ')} failed: ${String(e.message).split('\n')[0]}${said ? ` (${said})` : ''}`);
        }
        const tried = guard.events().filter((e) => e.kind !== 'local' && e.kind !== 'window');
        if (tried.length) throw new Error(`codex ${args.join(' ')}: ${tried.map(codexNetGuard.describe).join('; ')}`);
        return out;
      };
      const version = (/(\d+\.\d+\.\d+\S*)/.exec(run(['--version'], 30000)) || [])[1] || 'unknown';
      console.log(`codex ${version} from ${from}`);
      const out = path.join(work, 'schema');
      run(['app-server', 'generate-json-schema', '--experimental', '--out', out], 120000);
      const handlers = known.toolHandlersOfFile(program);
      found = { ...known.readSchema(out), tools: known.questionTools(handlers) };
      guard.stop();
      if (opt.fixture) {
        fs.writeFileSync(path.resolve(opt.fixture), fixtureText(fixtureOf(out, handlers, version)));
        console.log(`fixture written to ${opt.fixture}`);
      }
    }
    const r = known.report(found);
    for (const l of r.lines) console.log(`${l.level.padEnd(6)}${l.text}`);
    return r.failed ? 1 : 0;
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

if (require.main === module) {
  main().then((code) => process.exit(code), (e) => {
    console.error(`could not check the latest Codex: ${String((e && e.message) || e).split('\n')[0]}`);
    process.exit(2);
  });
}

module.exports = { npmPlatform, integrityOk, pickProgram, tarballName, fromTarball, fromNpm, fixtureOf, fixtureText, main, REGISTRY, PACKAGE, PLATFORMS };
