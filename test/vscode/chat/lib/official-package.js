// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where test/vscode/chat/run.js gets the official extensions that its steps install beside Agent Tower: Claude Code's
 * (anthropic.claude-code, lib/cc-compare.js official()) and Codex's (openai.chatgpt, lib/cx-compare.js official()).
 *
 * pick(spec, variable) gives, in this order:
 *   - what the environment variable `variable` names, when it is set (an id, id@version or a .vsix);
 *   - a package of the extension in the folder that holds the repository, as the macOS virtual machines have it
 *     (<folder>/repo with the packages beside repo), where VS Code cannot reach the marketplace. It is named as the
 *     marketplace names a download for this platform: claude-code-<version>-<platform>-<arch>.vsix for Claude Code,
 *     openai.chatgpt-<version>-<platform>-<arch>.vsix for Codex (darwin-arm64 on those machines). A spec with a version
 *     takes only the package of that version; a spec without one takes the extension's single package there, and two or
 *     more of them are an error that names them;
 *   - `spec` itself, which VS Code installs from the marketplace.
 * installFailure(ext, out) gives the one line that reports a failed install of `ext`: the first error line of the
 * command line tool's output `out`, and, for an official extension taken from the marketplace, the package a machine
 * without network would have used instead and the packages of other versions found there.
 * beside(name) gives the file `name` in that same folder, for the steps that download a released package
 * (lib/old-extensions.js fetchVsix(), lib/cx-ask-live.js codexProgram()) to take it from there instead.
 */
const fs = require('fs');
const path = require('path');

/* The start of a package's file name, for each extension. */
const NAMES = Object.freeze({ 'anthropic.claude-code': 'claude-code', 'openai.chatgpt': 'openai.chatgpt' });
/* The folder that holds the repository. */
const BESIDE = path.dirname(path.resolve(__dirname, '..', '..', '..', '..'));

/* { id, version } of an id or id@version; version is '' without one. */
function split(spec) {
  const at = String(spec).lastIndexOf('@');
  return at > 0 ? { id: spec.slice(0, at), version: spec.slice(at + 1) } : { id: String(spec), version: '' };
}

/* The marketplace's name for platform `platform` on processor `arch`, as in its downloads' file names. */
const target = ({ platform = process.platform, arch = process.arch } = {}) => `${platform}-${arch}`;

/* The packages of extension `id` in o.dir (BESIDE), as [{ file, version }] sorted by name. */
function packages(id, o = {}) {
  const name = NAMES[id];
  if (!name) return [];
  const dir = o.dir || BESIDE;
  const tail = `-${target(o)}.vsix`;
  let entries = [];
  try { entries = fs.readdirSync(dir); } catch (_) { return []; }
  return entries.filter((f) => f.startsWith(`${name}-`) && f.endsWith(tail)).sort()
    .map((f) => ({ file: path.join(dir, f), version: f.slice(name.length + 1, -tail.length) }))
    .filter((p) => /^\d[\w.+-]*$/.test(p.version));
}

/* The extension to install for `spec` (above); o: { env, dir, platform, arch }, each defaulting to this process's. */
function pick(spec, variable, o = {}) {
  const env = o.env || process.env;
  const named = String(env[variable] || '').trim();
  if (named) return named;
  const { id, version } = split(spec);
  if (!NAMES[id]) return spec;
  const found = packages(id, o);
  if (version) {
    const same = found.find((p) => p.version === version);
    return same ? same.file : spec;
  }
  if (found.length > 1) {
    throw new Error(`${found.length} packages of ${id} beside the repository (${found.map((p) => path.basename(p.file)).join(', ')}) and no version `
      + `to choose one by: keep one there, or name one in ${variable}`);
  }
  return found.length ? found[0].file : spec;
}

/* The file `name` in o.dir (BESIDE), or '' when there is none. */
function beside(name, o = {}) {
  const file = path.join(o.dir || BESIDE, name);
  try { return fs.statSync(file).isFile() ? file : ''; } catch (_) { return ''; }
}

/* What a failed install of the official extension `spec` from the marketplace would have taken without network, as a
   clause to add to its report; '' for anything else. */
function missing(spec, o = {}) {
  const { id, version } = split(spec);
  const name = NAMES[id];
  if (!name) return '';
  const want = path.join(o.dir || BESIDE, `${name}-${version || '<version>'}-${target(o)}.vsix`);
  const others = packages(id, o).filter((p) => p.version !== version).map((p) => path.basename(p.file));
  return `; without network it is taken from ${want}, which is not there`
    + (others.length ? ` (there: ${others.join(', ')}, another version, not taken)` : '');
}

/* The one line that reports a failed install of `ext`, from the tool's output `out`. */
function installFailure(ext, out, o = {}) {
  const lines = String(out || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const said = lines.find((l) => /\berror\b|\bfailed\b|not found/i.test(l) && !/DeprecationWarning/.test(l)) || lines[lines.length - 1] || 'no output';
  return `installing ${ext} failed${missing(ext, o)}: ${said}`;
}

module.exports = { pick, missing, installFailure, packages, beside, split, NAMES, BESIDE };
