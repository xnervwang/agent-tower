// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * For skill search (agentTower.skillSearch), each Codex conversation open in this window gets a file <thread id>.skills
 * beside its work plan, which the work plan plugin's hooks read (chat/codex-plugin/agent-work-plan/hooks/plan_common.py
 * read_skills): the skills the model can load in it, and whether Codex's own list gives the model each of them with its
 * whole description. Without the file the hooks take the list as fitting, and the plugin's search has nothing to
 * search.
 *
 * The skills come from the conversation's app-server (skills/list for its folder): the host skills the session loads,
 * without those its config turns off, and with a SKILL.md file on disk. Skills Codex serves from a remote environment
 * or the cloud are not in that answer and are not listed.
 *
 * Whether they fit is judged from the list Codex last gave the model, the developer message between
 * <skills_instructions> and </skills_instructions> in the conversation's rollout, one line per skill:
 * "- name: description (file: path)", or "- name: (file: path)" without one. A rollout without such a message is
 * judged by Codex's own renderer (codex-rs ext/skills/src/render.rs, 0.177) instead:
 *   - with the omit_skill_descriptions feature on, which is Codex's default, the model gets names and paths only;
 *   - otherwise the budget is skills.max_context_tokens (at most 10000), or 2% of the model's context window, in tokens
 *     of four bytes; each skill takes one line "- name: description (file: path)", a description is cut at 1024
 *     characters, and when the lines are over the budget Codex shortens the descriptions or drops skills.
 * Without a context window and without skills.max_context_tokens the budget is not known, and no file is written.
 * Before the conversation's first turn Codex keeps no rollout, and the list is judged the second way, so that the first
 * message gets its note of the search too. The rollout is read whole the first time and then from where the last read
 * ended (less OVERLAP, for a line cut off there), so the last list Codex gave is found however long ago it was.
 *
 * A conversation's list is written when it opens, when a turn of it ends (at once while the last list was not judged
 * from Codex's own, else RECHECK_MS or more after the last look), at once when Codex says its skills changed
 * (skills/changed), and by a look every TICK_MS at each open conversation not looked at for RECHECK_MS, so that one
 * standing idle follows a skill installed or turned off meanwhile. Nothing is written while the work plan's hooks do not
 * run: the plugin's config.json (written from the token mode, plugin.js settingsValues) turns the plan off, or says the
 * mode unloaded the plugin, or the window's workspace is not trusted (ctx.codexSettings().trusted false), as nothing of
 * the work plan is written in Restricted Mode. The hooks then find no list and start no search.
 *
 * ctx.skillListTiming, for tests: { tickMs, recheckMs }; a tickMs of 0 starts no timer. ctx.now, for tests, is the
 * clock.
 */
const fs = require('fs');
const path = require('path');
const names = require('./plugin-names');
const replaceFile = require('./replace-file');

const SUFFIX = '.skills';
const MAX_CONFIGURED_TOKENS = 10000;
const WINDOW_PERCENT = 2;
const MAX_DESCRIPTION_CHARS = 1024;
const BYTES_PER_TOKEN = 4;
const RECHECK_MS = 60000;
const TICK_MS = 15000;
/* A grown rollout is read from this far before the end of the last read. */
const OVERLAP = 64 * 1024;

/* Codex's budget for the list's lines, in tokens, or null. */
function budgetOf({ maxContextTokens, contextWindow }) {
  const set = +maxContextTokens;
  if (Number.isFinite(set) && set > 0) return Math.min(Math.floor(set), MAX_CONFIGURED_TOKENS);
  const w = +contextWindow;
  if (Number.isFinite(w) && w > 0) return Math.max(1, Math.floor((w * WINDOW_PERCENT) / 100));
  return null;
}

/* A description as Codex puts it in the list: cut at 1024 characters, the last three being "...". */
function capped(description) {
  const chars = [...String(description || '')];
  return chars.length > MAX_DESCRIPTION_CHARS ? `${chars.slice(0, MAX_DESCRIPTION_CHARS - 3).join('')}...` : chars.join('');
}

/* The tokens Codex counts for one skill's line with its description. */
const lineCost = (name, description, file) => Math.ceil(Buffer.byteLength(`- ${name}: ${description} (file: ${file})\n`, 'utf8') / BYTES_PER_TOKEN);

/* The skills of a skills/list entry the model can load: enabled, with a SKILL.md file. */
function usable(entry, exists = (f) => fs.existsSync(f)) {
  const skills = entry && Array.isArray(entry.skills) ? entry.skills : [];
  return skills.filter((s) => s && s.enabled !== false && typeof s.name === 'string' && s.name
    && typeof s.path === 'string' && path.isAbsolute(s.path) && /(^|[\\/])SKILL\.md$/i.test(s.path) && exists(s.path));
}

const omitsDescriptions = (config) => {
  const v = config && config.features && config.features.omit_skill_descriptions;
  return v === undefined || v === null ? true : v !== false;
};

/* { fits, why } for the usable `skills` under config/read's `config`, or null when it cannot be judged. */
function judge(skills, config, contextWindow) {
  const n = skills.length;
  if (omitsDescriptions(config)) return { fits: false, why: `Codex lists the ${n} skill(s) by name and path only, since omit_skill_descriptions is on` };
  const long = skills.filter((s) => [...String(s.description || '')].length > MAX_DESCRIPTION_CHARS).length;
  if (long) return { fits: false, why: `Codex cuts ${long} of the ${n} skill description(s) at ${MAX_DESCRIPTION_CHARS} characters` };
  const budget = budgetOf({ maxContextTokens: config && config.skills ? config.skills.max_context_tokens : undefined, contextWindow });
  if (budget === null) return null;
  const cost = skills.reduce((t, s) => t + lineCost(s.name, capped(s.description), s.path), 0);
  if (cost > budget) return { fits: false, why: `the ${n} skill(s) need about ${cost} tokens, over Codex's budget of ${budget}, so Codex shortens descriptions or drops skills` };
  return { fits: true, why: `the ${n} skill(s) with whole descriptions take about ${cost} of Codex's ${budget} tokens` };
}

const OPEN = '<skills_instructions>';
const CLOSE = '</skills_instructions>';
/* A line of the list: the name, the description ('' when left out) and the kind of place in brackets. */
const LINE = /^- (.+?): (.*?)\s*\((?:file|executor package|cloud package|custom resource): (.+)\)$/;

/* Name -> description of each skill in the last list Codex gave the model in rollout lines `text`, or null. */
function lastCatalog(text) {
  let found = null;
  for (const line of String(text || '').split('\n')) {
    if (!line.includes(OPEN)) continue;
    let row;
    try { row = JSON.parse(line); } catch (_) { continue; }
    const p = row && row.payload;
    if (!p || p.type !== 'message' || p.role !== 'developer' || !Array.isArray(p.content)) continue;
    for (const c of p.content) {
      const t = c && typeof c.text === 'string' ? c.text : '';
      const a = t.lastIndexOf(OPEN);
      if (a < 0) continue;
      const end = t.indexOf(CLOSE, a);
      const map = new Map();
      for (const raw of t.slice(a + OPEN.length, end >= 0 ? end : undefined).split('\n')) {
        const m = LINE.exec(raw.trim());
        if (m) map.set(m[1], m[2].trim());
      }
      if (map.size) found = map;
    }
  }
  return found;
}

/* { fits, why } for the usable `skills` against the list Codex gave the model. */
function judgeFromCatalog(skills, catalog) {
  const n = skills.length;
  const missing = skills.filter((s) => !catalog.has(s.name)).length;
  const bare = skills.filter((s) => catalog.has(s.name) && !catalog.get(s.name)).length;
  const cut = skills.filter((s) => catalog.has(s.name) && catalog.get(s.name) && catalog.get(s.name) !== String(s.description || '').trim()).length;
  if (missing) return { fits: false, why: `the list Codex last gave the model leaves out ${missing} of the ${n} skill(s)` };
  if (n && bare === n) return { fits: false, why: `the list Codex last gave the model names the ${n} skill(s) by name and path only` };
  if (bare || cut) return { fits: false, why: `the list Codex last gave the model shortens or leaves out ${bare + cut} of the ${n} description(s)` };
  return { fits: true, why: `the list Codex last gave the model has all ${n} skill(s) with whole descriptions` };
}

/* The file's content; `invoke` only where the model calls a skill by another name than its own. */
const content = (skills, verdict, at) => ({ format: 1, agent: 'codex', writtenAt: new Date(at).toISOString(), fits: verdict.fits, why: verdict.why,
  skills: skills.map((s) => (s.invoke && s.invoke !== s.name ? { name: s.name, path: s.path, invoke: s.invoke } : { name: s.name, path: s.path })) });

/* Everything but writtenAt, so that a list unchanged since the last write is not written again. */
const sameAs = (file, next) => {
  try {
    const strip = (o) => JSON.stringify({ ...o, writtenAt: undefined });
    return strip(JSON.parse(fs.readFileSync(file, 'utf8'))) === strip(next);
  } catch (_) { return false; }
};

/* `file` from byte `from` to its `size`. */
function readFrom(file, from, size) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(Math.max(0, size - from));
    fs.readSync(fd, buf, 0, buf.length, from);
    return buf.toString('utf8');
  } finally { fs.closeSync(fd); }
}

/*
 * The last list Codex gave the model in rollout `file`, with `was` ({ file, size, catalog } from the last read, or null)
 * telling how far it was read: { file, size, catalog }, the catalog null when there is none. An unchanged file is not
 * read again, a grown one only from OVERLAP before where the last read ended, and any other one whole.
 */
function catalogIn(file, was) {
  const size = fs.statSync(file).size;
  if (was && was.file === file && was.size === size) return was;
  const grown = !!was && was.file === file && was.size < size;
  const found = lastCatalog(readFrom(file, grown ? Math.max(0, was.size - OVERLAP) : 0, size));
  return { file, size, catalog: found || (grown ? was.catalog : null) };
}

/* Whether the work plan's hooks run for CODEX_HOME `home`: the plugin's config.json (plugin.js settingsValues) neither
   turns the plan off nor says the token mode unloaded the plugin. A missing or unreadable one is the plugin's default,
   on. */
function planRuns(home) {
  let c = null;
  try { c = JSON.parse(fs.readFileSync(path.join(names.planDir(home), 'config.json'), 'utf8')); } catch (_) { return true; }
  return !(c && (c.enabled === false || c.unloaded === true));
}

function create(api) {
  const { ctx, log } = api;
  const now = () => (typeof ctx.now === 'function' ? ctx.now() : Date.now());
  const timing = ctx.skillListTiming && typeof ctx.skillListTiming === 'object' ? ctx.skillListTiming : {};
  const recheckMs = Number.isFinite(timing.recheckMs) ? timing.recheckMs : Number.isFinite(ctx.skillListRecheckMs) ? ctx.skillListRecheckMs : RECHECK_MS;
  const tickMs = Number.isFinite(timing.tickMs) ? timing.tickMs : TICK_MS;
  const trusted = () => { try { const v = typeof ctx.codexSettings === 'function' ? ctx.codexSettings() : null; return !(v && v.trusted === false); } catch (_) { return true; } };
  /* id -> { at, window, path, busy, fromCatalog, read }: when its list was last looked at, the context window its usage
     gave, its rollout, whether that look found the list Codex gave the model, and how far its rollout was read. */
  const known = new Map();
  let disposed = false;

  /* Writes the list of open conversation `conv`; resolves with { file, written } or null when nothing was written. */
  async function update(conv) {
    if (disposed) return null;
    const k = known.get(conv.id) || {};
    known.set(conv.id, { ...k, at: now() });
    const s = conv._server;
    const cwd = conv.cwd;
    /* An app-server that has exited is read again once the conversation is opened on a new one. */
    if (!s || !cwd || s.exited) return null;
    const home = api.codexHomeOf(s);
    if (!home || !trusted() || !planRuns(home)) return null;
    const [list, cfg] = await Promise.all([s.request('skills/list', { cwds: [cwd] }), s.request('config/read', { cwd })]);
    const data = (list && list.data) || [];
    const skills = usable(data.find((e) => e && e.cwd === cwd) || data[0]);
    let rollout = k.path;
    if (!rollout) {
      try { const r = await s.request('thread/read', { threadId: conv.id, includeTurns: false }); rollout = String((r && r.thread && r.thread.path) || ''); } catch (_) { rollout = ''; }
      if (rollout) known.set(conv.id, { ...known.get(conv.id), path: rollout });
    }
    let catalog = null;
    if (rollout) {
      try { const read = catalogIn(rollout, (known.get(conv.id) || {}).read || null); catalog = read.catalog; known.set(conv.id, { ...known.get(conv.id), read }); } catch (_) { catalog = null; }
    }
    known.set(conv.id, { ...known.get(conv.id), fromCatalog: !!catalog });
    const verdict = catalog ? judgeFromCatalog(skills, catalog) : judge(skills, cfg && cfg.config, (known.get(conv.id) || {}).window);
    if (!verdict || disposed) return null;
    const next = content(skills, verdict, now());
    const file = path.join(names.planDir(home), `${conv.id}${SUFFIX}`);
    if (sameAs(file, next)) return { file, written: false };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`);
    replaceFile.renameSync(tmp, file);
    log(`wrote the skill list of conversation ${conv.id}: ${skills.length} skill(s), fits ${verdict.fits} (${verdict.why})`);
    return { file, written: true };
  }
  const run = (conv) => {
    const k = known.get(conv.id) || {};
    if (k.busy) return k.busy;
    const busy = update(conv).catch((e) => { log(`the skill list of conversation ${conv.id} was not written: ${e.message}`); return null; })
      .finally(() => { const x = known.get(conv.id); if (x && x.busy === busy) known.set(conv.id, { ...x, busy: null }); });
    known.set(conv.id, { ...known.get(conv.id), busy });
    return busy;
  };

  /* One look at every open conversation not looked at for RECHECK_MS. */
  const pass = () => Promise.all([...api.open.values()].filter((c) => now() - ((known.get(c.id) || {}).at || 0) >= recheckMs).map((c) => run(c)));
  let timer = null;
  if (tickMs > 0) {
    timer = setInterval(() => { pass().catch(() => {}); }, tickMs);
    if (timer.unref) timer.unref();
  }

  return {
    engine: {
      /* Writes the skill list of open conversation `id` now: for the checks. */
      _writeSkillList: (id) => (api.open.get(id) ? run(api.open.get(id)) : Promise.resolve(null)),
      /* The look the timer takes, taken now: for the checks. */
      _skillListPass: () => pass(),
    },
    conversation(conv) {
      conv.on((ev) => {
        if (ev.type === 'usage' && ev.contextWindow) known.set(conv.id, { ...known.get(conv.id), window: ev.contextWindow });
        const k = known.get(conv.id) || {};
        if (ev.type === 'turnEnd' && (!k.fromCatalog || now() - (k.at || 0) >= recheckMs)) run(conv);
      });
      Promise.resolve().then(() => run(conv));
      return {};
    },
    onNotification(method) {
      if (method !== 'skills/changed') return;
      for (const conv of api.open.values()) run(conv);
    },
    dispose() { disposed = true; if (timer) clearInterval(timer); timer = null; known.clear(); },
  };
}

module.exports = { create, SUFFIX, budgetOf, capped, lineCost, usable, judge, lastCatalog, judgeFromCatalog, content, catalogIn, planRuns,
  RECHECK_MS, TICK_MS, OVERLAP };
