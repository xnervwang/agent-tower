'use strict';
/*
 * Turn a skill list or skill directories into index entries: the port of
 * skillfind/reader.py. A skill list is a JSON file holding
 * [{"name": ..., "path": ..., "invoke": ...}], or an object whose "skills" key
 * holds that list; directories are walked for SKILL.md files, following
 * symbolic links without looping.
 */
const fs = require('fs');
const py = require('./pycompat');
const core = require('./core');
const frontmatter = require('./frontmatter');
const { ContentCache } = require('./store');

const ospath = py.ospath;

const COMMENT = /<!--[\s\S]*?-->/g;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}#{1,6}(?:[ \t]+|$)([^\n]*?)[ \t#]*$/;
const SKIP_DIRS = new Set(['references', 'scripts', 'assets', 'node_modules', '__pycache__']);

/* One skill to search: where its SKILL.md is and how to show and call it. */
class Listing {
  constructor(path, name = '', invoke = '') {
    this.path = path;
    this.name = name || '';
    this.invoke = invoke || '';
  }
}

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof py.PyFloat);
}

function truthy(v) {
  if (v === null || v === undefined || v === false || v === 0 || v === 0n || v === '') return false;
  if (typeof v === 'number' && Number.isNaN(v)) return true;
  if (Array.isArray(v)) return v.length > 0;
  if (isObject(v)) return py.object_keys(v).length > 0;
  return true;
}

/* Listings from a JSON skill list. Malformed entries are skipped and reported. */
function load_catalog(path) {
  let data = py.json_loads(py.read_text(path));
  const base = ospath.dirname(ospath.abspath(path));
  const listings = [];
  const problems = [];
  if (isObject(data) && Array.isArray(data.skills)) data = data.skills;
  if (!Array.isArray(data)) return [[], [path + ": expected a JSON list, or an object with a 'skills' list"]];
  data.forEach((item, n) => {
    if (!isObject(item) || typeof item.path !== 'string' || !item.path) {
      problems.push(path + ': entry ' + n + " has no 'path'");
      return;
    }
    let p = ospath.expanduser(item.path);
    if (!ospath.isabs(p)) p = ospath.join(base, p);
    if (ospath.isdir(p)) p = ospath.join(p, 'SKILL.md');
    listings.push(
      new Listing(p, py.py_str(truthy(item.name) ? item.name : ''), py.py_str(truthy(item.invoke) ? item.invoke : ''))
    );
  });
  return [listings, problems];
}

function _read_dir_sorted(directory) {
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  entries.sort((a, b) => py.compare_strings(a.name, b.name));
  return entries;
}

function _entry_kind(directory, entry) {
  if (!entry.isSymbolicLink()) return { file: entry.isFile(), dir: entry.isDirectory() };
  try {
    const st = fs.statSync(ospath.join(directory, entry.name));
    return { file: st.isFile(), dir: st.isDirectory() };
  } catch (e) {
    return { file: false, dir: false };
  }
}

/* Every SKILL.md under `root`, following symbolic links; each real directory is visited once. */
function find_skill_files(root) {
  const out = [];
  const seen = new Set();
  const stack = [ospath.expanduser(root)];
  while (stack.length) {
    const directory = stack.pop();
    const real = ospath.realpath(directory);
    if (seen.has(real)) continue;
    seen.add(real);
    let entries;
    try {
      entries = _read_dir_sorted(directory);
    } catch (e) {
      continue;
    }
    const subdirs = [];
    for (const entry of entries) {
      const kind = _entry_kind(directory, entry);
      if (entry.name === 'SKILL.md' && kind.file) {
        out.push(ospath.join(directory, entry.name));
      } else if (!entry.name.startsWith('.') && !SKIP_DIRS.has(entry.name)) {
        if (kind.dir) subdirs.push(ospath.join(directory, entry.name));
      }
    }
    for (let i = subdirs.length - 1; i >= 0; i--) stack.push(subdirs[i]);
  }
  return out;
}

/* [headings, text]: ATX heading texts outside code fences, and the body without HTML comments. */
function split_markdown(body) {
  body = body.replace(COMMENT, ' ');
  const headings = [];
  let fence = null;
  for (const line of body.split('\n')) {
    const m = FENCE.exec(line);
    if (m) {
      const marker = m[1];
      if (fence === null) fence = marker[0].repeat(marker.length);
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      continue;
    }
    if (fence === null) {
      const h = HEADING.exec(line);
      if (h && py.strip(h[1])) headings.push(py.strip(h[1]));
    }
  }
  return [headings, body];
}

/* Parse one SKILL.md into the fields skillfind searches, plus any parse problems. */
function read_skill(path) {
  const text = py.read_text_replace(path);
  const [fields, rawBody, problems] = frontmatter.split(text);
  const [headings, body] = split_markdown(rawBody);
  const fieldText = (k) => (truthy(fields[k]) ? py.py_str(fields[k]) : '');
  const description = py.ws_split(fieldText('description')).join(' ');
  return py.ordered_object([
    ['fm_name', py.strip(fieldText('name'))],
    ['description', description],
    ['problems', problems],
    [
      'features',
      py.ordered_object([
        ['description', core.analyze_field(description)],
        ['headings', core.analyze_field(headings.join(' \n'))],
        ['body', core.analyze_field(body)],
      ]),
    ],
  ]);
}

/* Listings from skill lists and directories, deduplicated by the SKILL.md's real path. */
function collect(catalogs = [], roots = []) {
  if (!Array.isArray(catalogs) && catalogs && typeof catalogs === 'object') ({ catalogs = [], roots = [] } = catalogs);
  const listings = [];
  const problems = [];
  for (const c of catalogs) {
    let got;
    let bad;
    try {
      [got, bad] = load_catalog(c);
    } catch (e) {
      problems.push(c + ': ' + py.os_error_text(e, c));
      continue;
    }
    listings.push(...got);
    problems.push(...bad);
  }
  for (const r of roots) for (const p of find_skill_files(r)) listings.push(new Listing(p));
  const unique = [];
  const seen = new Set();
  for (const item of listings) {
    const real = ospath.realpath(item.path);
    if (!seen.has(real)) {
      seen.add(real);
      unique.push([real, item]);
    }
  }
  return [unique, problems];
}

function display_name(item, entry) {
  return item.name || (truthy(entry.fm_name) ? py.py_str(entry.fm_name) : '') || ospath.basename(ospath.dirname(item.path));
}

function excluded(name, invoke, exclude) {
  for (const n of [name, invoke]) {
    if (n && (exclude.has(n) || exclude.has(n.split(':').pop()))) return true;
  }
  return false;
}

/*
 * Index entries for `listings`, reading only files that changed since they were
 * cached. Returns [entries, problems]; unreadable files are reported and skipped.
 */
function build_entries(listings, cache_dir = null, exclude = []) {
  if (cache_dir !== null && typeof cache_dir === 'object') ({ cache_dir = null, exclude = [] } = cache_dir);
  const cache = new ContentCache(cache_dir);
  exclude = new Set(exclude);
  const entries = [];
  const problems = [];
  for (const [real, item] of listings) {
    let stamp;
    try {
      stamp = ContentCache.stamp(real);
    } catch (e) {
      problems.push(item.path + ': not found');
      continue;
    }
    let entry = cache.get(real, stamp);
    if (entry === null) {
      try {
        entry = cache.put(real, stamp, read_skill(real));
      } catch (e) {
        problems.push(item.path + ': ' + py.os_error_text(e, real));
        continue;
      }
    }
    const name = display_name(item, entry);
    if (excluded(name, item.invoke, exclude)) continue;
    const features = Object.assign(Object.create(null), entry.features);
    features.name = core.analyze_field(name.split(':').join(' '));
    const payload = {
      name: item.invoke || name,
      path: item.path,
      description: entry.description,
      warnings: Array.isArray(entry.problems) ? entry.problems.slice() : truthy(entry.problems) ? Array.from(entry.problems) : [],
    };
    entries.push([real, features, payload]);
  }
  cache.save();
  return [entries, problems];
}

module.exports = {
  Listing,
  load_catalog,
  find_skill_files,
  split_markdown,
  read_skill,
  collect,
  display_name,
  excluded,
  build_entries,
};
