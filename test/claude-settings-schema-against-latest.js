// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Checks the schema VS Code validates Claude Code's settings files against (package.json's jsonValidation:
 * .claude/settings.json, .claude/settings.local.json and the managed settings files). The package carries it as
 * schemas/claude-code-settings.json, an unchanged copy of JSON Schema Store's schema; the commit it was taken at and its
 * SHA-256 are in schemas/claude-code-settings.source.json.
 *
 *   node test/claude-settings-schema-against-latest.js     the copy against SchemaStore's newest commit of the schema
 *   ... --update                                           and when that commit is newer, writes its schema over the
 *                                                          copy and records it in claude-code-settings.source.json
 *   ... --schemastore <file>                               the copy against a SchemaStore schema on this machine,
 *                                                          without the network
 *   ... --claude-code [<folder or file>]                   also against the schema a Claude Code VS Code extension
 *                                                          carries: the extension folder, its
 *                                                          claude-code-settings.schema.json, or with neither the
 *                                                          newest extension installed for this user
 *
 * SchemaStore is the source the copy follows, so a newer commit there makes the copy out of date. The extension's
 * schema is the one Claude Code generates for its own version; it is read where it is installed and never copied, as it
 * is not under a license that lets the package carry it. Run after a Claude Code release, its comparison says what the
 * copy lacks for that version: settings the copy does not suggest, and what it rejects that the program accepts (a
 * value it has no enum entry for, a type, a key in an object it closes), which VS Code marks as a problem in the file.
 * Only SchemaStore can fix those in the copy, so they print as warnings and notes; the newer SchemaStore commit that
 * fixes them is what turns the check red.
 *
 * The comparison follows properties, array items, map values and local $refs. It does not look inside anyOf, oneOf or
 * allOf.
 *
 * Each line starts with its level: "ok", "FAIL", "warn" or "note". Exits 1 when the copy is not the file
 * claude-code-settings.source.json records or SchemaStore's schema differs from it, 0 otherwise (also after --update
 * wrote the newer one), and 2 when the check could not run.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const COPY = path.join('schemas', 'claude-code-settings.json');
const SOURCE = path.join('schemas', 'claude-code-settings.source.json');
const REPOSITORY = 'SchemaStore/schemastore';
const OFFICIAL_FILE = 'claude-code-settings.schema.json';
/* How deep the comparison follows nested objects; the settings schema nests at most a few levels. */
const MAX_DEPTH = 16;

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const short = (sha) => String(sha || '').slice(0, 7);
const joinPath = (where, key) => (where ? `${where}.${key}` : key);
const label = (where) => where || '(top level)';
const quote = (vals) => vals.map((v) => JSON.stringify(v)).join(', ');
/* At most NAMES_SHOWN keys of a list, then how many more there are. */
const NAMES_SHOWN = 30;
const names = (keys) => keys.slice(0, NAMES_SHOWN).join(', ') + (keys.length > NAMES_SHOWN ? ` and ${keys.length - NAMES_SHOWN} more` : '');

/* `node` with its local $ref ("#/..."), and the target's own, followed in `schema`; `node` when one does not resolve. */
function resolve(schema, node) {
  let n = node;
  for (let i = 0; i < 20 && isObj(n) && typeof n.$ref === 'string' && n.$ref.startsWith('#/'); i++) {
    let t = schema;
    for (const part of n.$ref.slice(2).split('/').map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'))) t = isObj(t) ? t[part] : undefined;
    if (!isObj(t)) break;
    n = t;
  }
  return n;
}

/* The JSON types `node` allows, or null when it does not say. An integer is also a number. */
function typesOf(node) {
  const t = node.type;
  const list = typeof t === 'string' ? [t] : Array.isArray(t) ? t.filter((x) => typeof x === 'string') : null;
  return list && list.length ? list : null;
}

/* Whether object schema `node` rejects key `key`: it closes the object and no pattern of its takes the key. */
function rejectsKey(node, key) {
  if (node.additionalProperties !== false && node.unevaluatedProperties !== false) return false;
  return !Object.keys(isObj(node.patternProperties) ? node.patternProperties : {}).some((p) => {
    try { return new RegExp(p, 'u').test(key); } catch (_) { return false; }
  });
}

/*
 * What schema `copy` lacks against schema `other`, as lines { level: 'warn' | 'note', where, text }: 'warn' for what the
 * copy rejects that `other` accepts, 'note' for what one of them has and the other does not. `name` names `other` in
 * the lines.
 */
function compare(copy, other, name = 'the other schema') {
  const lines = [];
  const add = (level, where, text) => lines.push({ level, where, text: `${label(where)}: ${text}` });
  const walk = (a0, b0, where, depth) => {
    const a = resolve(copy, a0), b = resolve(other, b0);
    if (!isObj(a) || !isObj(b) || depth > MAX_DEPTH) return;
    const ta = typesOf(a), tb = typesOf(b);
    if (ta && tb) {
      const lost = tb.filter((t) => !ta.includes(t) && !(t === 'integer' && ta.includes('number')));
      /* An integer where the other takes any number rejects only fractions, so it is a note rather than a warning. */
      const fractions = lost.length === 1 && lost[0] === 'number' && ta.includes('integer');
      if (fractions) add('note', where, `the copy takes only integers, ${name} any number`);
      else if (lost.length) add('warn', where, `the copy takes ${ta.join(' or ')}, and rejects ${lost.join(' or ')}, which ${name} takes`);
    }
    if (Array.isArray(a.enum) && Array.isArray(b.enum)) {
      const has = (list, v) => list.some((x) => JSON.stringify(x) === JSON.stringify(v));
      const rejected = b.enum.filter((v) => !has(a.enum, v));
      const extra = a.enum.filter((v) => !has(b.enum, v));
      if (rejected.length) add('warn', where, `the copy rejects ${quote(rejected)}, which ${name} takes`);
      if (extra.length) add('note', where, `the copy also takes ${quote(extra)}, which ${name} does not list`);
    } else if (Array.isArray(a.enum) && !Array.isArray(b.enum) && !('const' in b)) {
      add('warn', where, `the copy takes only ${quote(a.enum)}; ${name} lists no values`);
    }
    const pa = isObj(a.properties) ? a.properties : {}, pb = isObj(b.properties) ? b.properties : {};
    const missing = Object.keys(pb).filter((k) => !(k in pa)).sort();
    const rejected = missing.filter((k) => rejectsKey(a, k));
    const unsuggested = missing.filter((k) => !rejectsKey(a, k));
    const extra = Object.keys(pa).filter((k) => !(k in pb)).sort();
    if (rejected.length) add('warn', where, `the copy rejects ${rejected.length} key(s) ${name} has, as it closes the object: ${names(rejected)}`);
    if (unsuggested.length) add('note', where, `the copy does not suggest ${unsuggested.length} key(s) ${name} has: ${names(unsuggested)}`);
    if (extra.length) add('note', where, `the copy has ${extra.length} key(s) ${name} does not list: ${names(extra)}`);
    for (const k of Object.keys(pa).filter((x) => x in pb).sort()) walk(pa[k], pb[k], joinPath(where, k), depth + 1);
    if (isObj(a.items) && isObj(b.items)) walk(a.items, b.items, `${where}[]`, depth + 1);
    if (isObj(a.additionalProperties) && isObj(b.additionalProperties)) walk(a.additionalProperties, b.additionalProperties, joinPath(where, '*'), depth + 1);
  };
  walk(copy, other, '', 0);
  return lines;
}

/* The copy as the package carries it: { buf, schema, source } under repository `root`. */
function readCopy(root = ROOT) {
  const buf = fs.readFileSync(path.join(root, COPY));
  return { buf, schema: JSON.parse(buf.toString('utf8')), source: JSON.parse(fs.readFileSync(path.join(root, SOURCE), 'utf8')) };
}

/*
 * The schema of a Claude Code VS Code extension: `given` is the extension folder or its schema file; '' takes the
 * newest extension installed under home folder `home`, where the Claude engine looks for its program. { file, version },
 * with version '' when the folder's package.json does not say; throws when there is none.
 */
function officialSchema(given = '', { home } = {}) {
  let dir = '', file = '';
  if (given) {
    const p = path.resolve(given);
    if (fs.statSync(p).isDirectory()) { dir = p; file = path.join(p, OFFICIAL_FILE); } else { file = p; dir = path.dirname(p); }
  } else {
    const launch = require(path.join(ROOT, 'src', 'engines', 'claude', 'launch.js'));
    /* A program is <extension folder>/resources/native-binary/claude. */
    dir = launch.extensionPrograms(home ? { home } : {}).map((prog) => path.dirname(path.dirname(path.dirname(prog))))
      .find((d) => fs.existsSync(path.join(d, OFFICIAL_FILE))) || '';
    if (!dir) throw new Error(`no Claude Code VS Code extension with ${OFFICIAL_FILE} is installed for this user`);
    file = path.join(dir, OFFICIAL_FILE);
  }
  if (!fs.existsSync(file)) throw new Error(`no ${OFFICIAL_FILE} in ${dir}`);
  let version = '';
  try { version = String(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).version || ''); } catch (_) { version = ''; }
  return { file, version };
}

async function fetchOk(url, headers = {}) {
  let err;
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((done) => setTimeout(done, 5000 * i));
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'agent-tower-schema-check', ...headers } });
      if (res.ok) return res;
      err = new Error(`${url} returned ${res.status}`);
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) { err = e; }
  }
  throw err;
}

/* SchemaStore's newest commit of the schema's file: { sha, date }. GITHUB_TOKEN, when set, lifts GitHub's limit on
   unauthenticated requests. */
async function latestCommit(file) {
  const headers = { Accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) };
  const res = await fetchOk(`https://api.github.com/repos/${REPOSITORY}/commits?path=${encodeURIComponent(file)}&per_page=1`, headers);
  const list = await res.json();
  const c = Array.isArray(list) ? list[0] : null;
  if (!c || !/^[0-9a-f]{40}$/.test(String(c.sha))) throw new Error(`GitHub listed no commit of ${file}`);
  return { sha: c.sha, date: String((c.commit && c.commit.committer && c.commit.committer.date) || '') };
}

async function schemaAt(sha, file) {
  const res = await fetchOk(`https://raw.githubusercontent.com/${REPOSITORY}/${sha}/${file}`);
  return Buffer.from(await res.arrayBuffer());
}

/* The source record after taking SchemaStore's schema `buf` at commit `commit` ({ sha, date }). */
const recorded = (source, commit, buf) => ({ ...source, commit: commit.sha, committed: commit.date, sha256: sha256(buf) });

async function main(argv = process.argv.slice(2), { root = ROOT, print = (s) => console.log(s) } = {}) {
  const opt = { update: false, schemastore: '', claudeCode: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--update') opt.update = true;
    else if (argv[i] === '--schemastore') opt.schemastore = argv[++i] || '';
    else if (argv[i] === '--claude-code') opt.claudeCode = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : '';
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  if (opt.update && opt.schemastore) throw new Error('--update takes the schema of a SchemaStore commit, which --schemastore does not give');
  const line = (level, text) => print(`${level.padEnd(6)}${text}`);
  const copy = readCopy(root);
  let failed = false;
  if (sha256(copy.buf) === copy.source.sha256) line('ok', `the copy is SchemaStore's schema at ${short(copy.source.commit)} (${copy.source.committed}), as ${SOURCE.split(path.sep).join('/')} records`);
  else { failed = true; line('FAIL', `the copy is not the file ${SOURCE.split(path.sep).join('/')} records (SHA-256 ${copy.source.sha256})`); }

  let latest, buf;
  if (opt.schemastore) {
    buf = fs.readFileSync(path.resolve(opt.schemastore));
    latest = { name: opt.schemastore };
  } else {
    const commit = await latestCommit(copy.source.path);
    latest = { name: `SchemaStore at ${short(commit.sha)} (${commit.date})`, commit };
    if (commit.sha !== copy.source.commit) buf = await schemaAt(commit.sha, copy.source.path);
  }
  if (!buf || sha256(buf) === sha256(copy.buf)) {
    line('ok', `the copy is the newest schema: ${latest.name}`);
  } else {
    const newer = JSON.parse(buf.toString('utf8'));
    for (const l of compare(copy.schema, newer, latest.name)) line('note', l.text);
    if (opt.update && latest.commit) {
      fs.writeFileSync(path.join(root, COPY), buf);
      fs.writeFileSync(path.join(root, SOURCE), `${JSON.stringify(recorded(copy.source, latest.commit, buf), null, 2)}\n`);
      line('ok', `the copy is now ${latest.name}; commit ${COPY.split(path.sep).join('/')} and ${SOURCE.split(path.sep).join('/')}`);
      copy.schema = newer;
    } else {
      failed = true;
      line('FAIL', `the copy differs from ${latest.name}${latest.commit ? '; run with --update to take it' : ''}`);
    }
  }

  if (opt.claudeCode !== null) {
    const official = officialSchema(opt.claudeCode);
    const name = official.version ? `Claude Code ${official.version}` : 'the extension\'s schema';
    line('ok', `compared with ${name} (${official.file})`);
    const lines = compare(copy.schema, JSON.parse(fs.readFileSync(official.file, 'utf8')), name);
    for (const l of lines) line(l.level, l.text);
    if (!lines.length) line('ok', `the copy takes everything ${name} takes`);
  }
  return failed ? 1 : 0;
}

if (require.main === module) {
  main().then((code) => process.exit(code), (e) => {
    console.error(`could not check Claude Code's settings schema: ${String((e && e.message) || e).split('\n')[0]}`);
    process.exit(2);
  });
}

module.exports = { compare, resolve, rejectsKey, readCopy, officialSchema, recorded, sha256, main, COPY, SOURCE };
