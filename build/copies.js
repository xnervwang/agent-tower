// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Writes the copies of shared files that the extension ships, as shared/copies.json lists them. shared/ is not packed,
 * and a plugin is copied into its agent's folder as one directory, so the shipped copy is the one that runs; a change
 * goes into the source and is written over the copy by this script. Every path is from the repository root.
 *
 * shared/copies.json:
 *   plugins.<agent>   one plugin made from shared/plugin/; <agent> names its folder shared/plugin/<agent>/
 *     to              the plugin's folder
 *     hooks           files of shared/plugin/hooks/ written to <to>/hooks/; "*" is every file there
 *     except          files of shared/plugin/hooks/ that "*" leaves out
 *     own, extra      files of shared/plugin/ written to <to>/hooks/, as "<folder>/<file>" or "<folder>/*"; a folder's
 *                     *-skill.txt files are fills and are never copied. `own` is the agent's own folder, `extra` what
 *                     the plugin takes from another agent's
 *     skills          each skill's shared/plugin/skills/<name>/SKILL.md filled from shared/plugin/<agent>/<name>-skill.txt
 *                     (shared/build/sync-shared.js render), written to <skillsTo>/<name>/SKILL.md
 *     skillsTo        where the skills go; <to>/skills if left out
 *     vendor          folders of shared/vendor/ copied whole to <to>/vendor/, a file named LICENSE as LICENSE.txt
 *   files             [source, copy] pairs outside the plugins
 * The files of a plugin that no entry makes (its manifests, hooks.json and the like) are the plugin's own and are kept
 * as they are.
 *
 *   node build/copies.js           write every copy that differs from what it should be
 *   node build/copies.js --check   write nothing; exit 1 if a copy differs or is missing
 */
const fs = require('fs');
const path = require('path');
const { render } = require('../shared/build/sync-shared');

const LIST = 'shared/copies.json';

/* The regular files of folder `rel`, sorted; with `deep`, those of its subfolders too, as paths below it. */
function filesOf(root, rel, deep = false) {
  const out = [];
  const walk = (sub) => {
    for (const e of fs.readdirSync(path.join(root, rel, sub), { withFileTypes: true })) {
      if (e.name === '__pycache__' || e.name.endsWith('.pyc')) continue;
      const p = sub ? `${sub}/${e.name}` : e.name;
      if (e.isDirectory()) { if (deep) walk(p); } else if (e.isFile()) out.push(p);
    }
  };
  walk('');
  return out.sort();
}

/* The files of shared/plugin/ an "own" or "extra" item names. */
function scriptsOf(root, item) {
  const [folder, file] = item.split('/');
  if (file !== '*') return [item];
  return filesOf(root, `shared/plugin/${folder}`).filter((f) => !f.endsWith('-skill.txt')).map((f) => `${folder}/${f}`);
}

/** Every copy the list makes, as { path, from, fill? } sorted by path; a copy two entries make is an error. */
function list(root, copies = JSON.parse(fs.readFileSync(path.join(root, LIST), 'utf8'))) {
  const out = [];
  for (const [agent, p] of Object.entries(copies.plugins || {})) {
    const hooks = (p.hooks || []).flatMap((h) => (h === '*' ? filesOf(root, 'shared/plugin/hooks') : [h]))
      .filter((h) => !(p.except || []).includes(h));
    for (const h of hooks) out.push({ path: `${p.to}/hooks/${h}`, from: `shared/plugin/hooks/${h}` });
    for (const s of [...(p.own || []), ...(p.extra || [])].flatMap((i) => scriptsOf(root, i))) {
      out.push({ path: `${p.to}/hooks/${path.posix.basename(s)}`, from: `shared/plugin/${s}` });
    }
    for (const n of p.skills || []) {
      out.push({ path: `${p.skillsTo || `${p.to}/skills`}/${n}/SKILL.md`, from: `shared/plugin/skills/${n}/SKILL.md`, fill: `shared/plugin/${agent}/${n}-skill.txt` });
    }
    for (const v of p.vendor || []) {
      for (const f of filesOf(root, `shared/vendor/${v}`, true)) {
        out.push({ path: `${p.to}/vendor/${v}/${f === 'LICENSE' ? 'LICENSE.txt' : f}`, from: `shared/vendor/${v}/${f}` });
      }
    }
  }
  for (const [from, to] of copies.files || []) out.push({ path: to, from });
  const seen = new Set();
  for (const c of out) {
    if (seen.has(c.path)) throw new Error(`${LIST} makes ${c.path} twice`);
    seen.add(c.path);
  }
  return Object.freeze(out.sort((a, b) => (a.path < b.path ? -1 : 1)).map((c) => Object.freeze(c)));
}

/** What the copy `c` should hold. */
function made(root, c) {
  if (!c.fill) return fs.readFileSync(path.join(root, c.from));
  return Buffer.from(render(fs.readFileSync(path.join(root, c.from), 'utf8'), fs.readFileSync(path.join(root, c.fill), 'utf8')));
}

/** The copies that differ from what they should hold, or are missing, each as "<path>: <why>". */
function check(root) {
  const off = [];
  for (const c of list(root)) {
    let want;
    try { want = made(root, c); } catch (e) { off.push(`${c.path}: ${c.from} cannot be made into it (${e.message})`); continue; }
    let have = null;
    try { have = fs.readFileSync(path.join(root, c.path)); } catch (_) { have = null; }
    if (!have) off.push(`${c.path}: missing`);
    else if (!have.equals(want)) off.push(`${c.path}: differs from ${c.fill ? `${c.from} filled from ${c.fill}` : c.from}`);
  }
  return off;
}

/** Writes each copy that differs or is missing, a new one with its source's mode; returns their paths. */
function write(root) {
  const changed = [];
  for (const c of list(root)) {
    const to = path.join(root, c.path);
    const data = made(root, c);
    let same = false;
    try { same = fs.readFileSync(to).equals(data); } catch (_) { /* not there yet */ }
    if (same) continue;
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, data);
    fs.chmodSync(to, fs.statSync(path.join(root, c.from)).mode & 0o777);
    changed.push(c.path);
  }
  return changed;
}

module.exports = { LIST, list, made, check, write };

if (require.main === module) {
  const root = path.join(__dirname, '..');
  if (process.argv.includes('--check')) {
    const off = check(root);
    for (const p of off) console.log(`${p} (run node build/copies.js)`);
    process.exit(off.length ? 1 : 0);
  }
  const changed = write(root);
  console.log(changed.length ? `wrote ${changed.join(', ')}` : 'every copy already matched');
}
