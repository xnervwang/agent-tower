// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The copies of shared files that the extension ships, as shared/copies.json lists them and build/copies.js writes
 * them. Every file under chat/ or src/ that is byte for byte a file of shared/ is listed there, and each listed copy is
 * what build/copies.js makes from its source (or from its template and fill). chat/ holds no second copy of a module
 * of src/: one extension has one copy of each module, so a module's state is kept once. Each plugin's
 * plan_agent.js and skills come from shared/plugin/<agent>/, which is what 83-shared-plugin.js tests.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/* The folders under chat/ that the package leaves out (.vscodeignore). */
const UNSHIPPED = new Set(['chat/test']);

/* Every file under `rel` of `root`, as paths from the root with forward slashes; node_modules and __pycache__ left out. */
function filesUnder(root, rel, skip = new Set()) {
  const out = [];
  const walk = (r) => {
    if (skip.has(r)) return;
    let entries;
    try { entries = fs.readdirSync(path.join(root, r), { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
      if (e.name === 'node_modules' || e.name === '__pycache__') continue;
      const p = `${r}/${e.name}`;
      if (e.isDirectory()) walk(p); else if (e.isFile()) out.push(p);
    }
  };
  walk(rel);
  return out.sort();
}

const hashOf = (root, f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, f))).digest('hex');

/* The relative paths `file` (a .js file under root) requires, resolved to paths from the root without the extension. */
function requiredBy(root, file) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const out = [];
  for (const m of text.matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
    out.push(path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1])).replace(/\.js$/, ''));
  }
  return out;
}

module.exports = async ({ eq, root }) => {
  /* ── One copy of each src/ module ── */
  {
    const srcHashes = new Map(filesUnder(root, 'src').map((f) => [hashOf(root, f), f]));
    const chatFiles = filesUnder(root, 'chat');
    const twins = chatFiles.filter((f) => srcHashes.has(hashOf(root, f))).map((f) => `${f} = ${srcHashes.get(hashOf(root, f))}`);
    /* A module of chat/src/shared/ named as one of src/ is that module itself: what it exports is src/'s. */
    const shared = filesUnder(root, 'chat/src/shared').filter((f) => f.endsWith('.js') && fs.existsSync(path.join(root, 'src', path.posix.basename(f))));
    const apart = shared.filter((f) => {
      try { return require(path.join(root, f)) !== require(path.join(root, 'src', path.posix.basename(f))); } catch (_) { return true; }
    }).map((f) => `${f} is a module apart from src/${path.posix.basename(f)}`);
    /* Outside chat/src/shared/, chat/ loads such a module from src/ itself. */
    const loads = [];
    for (const f of chatFiles.filter((x) => x.endsWith('.js') && !x.startsWith('chat/src/shared/'))) {
      for (const r of requiredBy(root, f)) {
        const m = /^chat\/src\/shared\/([^/]+)$/.exec(r);
        if (m && fs.existsSync(path.join(root, 'src', `${m[1]}.js`))) loads.push(`${f} -> ${r}`);
      }
    }
    eq([twins, apart, loads], [[], [], []], 'no file under chat/ is byte for byte a module of src/, a module of chat/src/shared/ named as one '
      + 'of src/ exports that one, and the rest of chat/ loads it from src/');
  }

  /* ── Every shipped copy of a shared file is listed ── */
  let copies = null;
  try { copies = require(path.join(root, 'build', 'copies.js')); } catch (e) { copies = { error: String(e.message).split('\n')[0] }; }
  {
    const shared = new Map();
    for (const f of filesUnder(root, 'shared')) {
      if (!fs.statSync(path.join(root, f)).size) continue;
      const h = hashOf(root, f);
      if (!shared.has(h)) shared.set(h, f);
    }
    const shipped = [...filesUnder(root, 'chat', UNSHIPPED), ...filesUnder(root, 'src')];
    let listed = new Set();
    try { listed = new Set(copies.list(root).map((c) => c.path)); } catch (_) { /* no list: every copy is unlisted */ }
    const unlisted = shipped.filter((f) => shared.has(hashOf(root, f)) && !listed.has(f)).map((f) => `${f} (same as ${shared.get(hashOf(root, f))})`);
    eq([copies.error || '', unlisted], ['', []], 'each file under chat/ or src/ that is byte for byte a file of shared/ is listed in shared/copies.json');
  }

  /* ── What each plugin ships of shared/plugin/<agent>/ is what 83-shared-plugin.js tests ── */
  {
    const { render } = require(path.join(root, 'shared', 'build', 'sync-shared.js'));
    const read = (f) => { try { return fs.readFileSync(path.join(root, f)); } catch (_) { return null; } };
    let plugins = null;
    try { plugins = JSON.parse(read('shared/copies.json')).plugins; } catch (_) { plugins = null; }
    /* Before there is a list, the three plugins as they are laid out. */
    if (!plugins) {
      plugins = { claude: { to: 'chat/claude-plugin/agent-work-plan' }, codex: { to: 'chat/codex-plugin/agent-work-plan' },
        opencode: { to: 'chat/opencode-plugin/agent-work-plan', skillsTo: 'chat/opencode-plugin/skills' } };
    }
    const off = [];
    for (const [agent, p] of Object.entries(plugins)) {
      const own = read(`shared/plugin/${agent}/plan_agent.js`), shipped = read(`${p.to}/hooks/plan_agent.js`);
      if (!own || !shipped || !own.equals(shipped)) off.push(`${p.to}/hooks/plan_agent.js is not shared/plugin/${agent}/plan_agent.js`);
      const skills = p.skillsTo || `${p.to}/skills`;
      let names = [];
      try { names = fs.readdirSync(path.join(root, skills)); } catch (_) { names = []; }
      for (const n of names.sort()) {
        const template = read(`shared/plugin/skills/${n}/SKILL.md`), fill = read(`shared/plugin/${agent}/${n}-skill.txt`);
        let want = null;
        try { want = render(String(template), String(fill)); } catch (_) { want = null; }
        /* A plugin that cuts its skills to a size ships the part of each that is left in SKILL.md (96nc). */
        if (want !== null && p.skillsMax > 0 && typeof copies.splitSkill === 'function') {
          try { want = copies.splitSkill(want, { max: p.skillsMax, move: (p.skillsMove || {})[n] || [] }).main; } catch (_) { want = null; }
        }
        if (!template || !fill || String(read(`${skills}/${n}/SKILL.md`)) !== want) off.push(`${skills}/${n}/SKILL.md is not filled from shared/plugin/${agent}/${n}-skill.txt`);
      }
    }
    eq(off, [], 'each plugin\'s plan_agent.js is the one in shared/plugin/<agent>/ and each of its skills is filled from there');
  }

  /* ── node build/copies.js --check ── */
  {
    const r = cp.spawnSync(process.execPath, [path.join(root, 'build', 'copies.js'), '--check'], { cwd: root, encoding: 'utf8', timeout: 60000 });
    eq([r.status, String(r.stdout || '').trim().split('\n').filter(Boolean).slice(0, 10), String(r.stderr || '').split('\n')[0] || ''], [0, [], ''],
      'node build/copies.js --check finds every listed copy the same as what it would write');
  }
};
