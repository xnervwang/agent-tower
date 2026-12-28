// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window tests' corpus generator (test/corpus/generate.js) against Agent Tower's own reading of what it writes: a
 * small corpus with every shape of every agent a few times, read the way the session list reads it.
 *
 *   Claude Code   every transcript's title and row kind (sessions.js summarize, listKindOf); the folder's list
 *                 (index.js listSessions) has each conversation of the folder once, with that title and kind, idle,
 *                 and none of the empty ones, which are in the engine's unsent.json instead; each shape replays as it
 *                 should (history.js historyOf): compactions, the message typed mid-turn, the subagent, the
 *                 `claude --bg` launch, the Stop hook's extra reply
 *   Codex         every rollout read line by line as Codex's app-server reads it (session_meta first, the source kind
 *                 of each shape, archived ones in archived_sessions, names in session_index.jsonl); with
 *                 AGENT_TOWER_CORPUS_CODEX naming a codex program, Codex's own app-server lists them through the
 *                 engine (codex/index.js listSessions), titles and kinds compared
 *   OpenCode      each session's row in opencode.db (title, folder, parent, archive); with AGENT_TOWER_CORPUS_OPENCODE
 *                 naming an opencode 2 program, OpenCode lists the folder's conversations to Agent Tower's OpenCode
 *                 module (chat/src/opencode listSessions) with their titles, and one with a subagent opens
 *   List state    the session list's record of each folder (session-store.js) has the groups, pins, colours, archive
 *                 and unread marks manifest.json names; Claude Code Plus's files are read back by the Claude Code
 *                 engine's import (earlier-lists.js)
 *   Determinism   the same arguments and seed give the same files
 *   Window tests  manifest.json is what test/vscode/lib/corpus.js reads (format, home, folders, counts, the shapes the
 *                 window steps name, listed), and a copy that its install() makes in another home lists the same
 *                 Claude Code conversations, with the window's folders still trusted and the list state still found;
 *                 on Windows (a made-up file system) the record trusts each window folder under every key Claude
 *                 Code's program reads trust by, the drive letter in either case
 *
 * Each step that waits, on a child process or on a promise, has a time limit, and one that does not finish by then
 * fails the part with a FAIL line naming that step; nothing after it runs. The whole part takes about 2.5 s on GitHub's
 * runner, so a step still waiting after STEP_MS will not finish; Codex's and OpenCode's own programs, which start an
 * app-server, have PROGRAM_MS, and the generator its two minutes. AGENT_TOWER_CORPUS_STEP_SECONDS sets the first two
 * (99c-test-corpus-stuck.js does, to check them).
 */
const crypto = require('crypto');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const GIVEN_SECONDS = Number(process.env.AGENT_TOWER_CORPUS_STEP_SECONDS) > 0 ? Number(process.env.AGENT_TOWER_CORPUS_STEP_SECONDS) : 0;
const STEP_MS = (GIVEN_SECONDS || 60) * 1000;
const PROGRAM_MS = (GIVEN_SECONDS || 120) * 1000;
const GENERATOR_MS = 120000;

/* A step that did not finish within its limit. */
class Stuck extends Error {}

/* `promise`, or a Stuck naming `what` once `ms` have passed without it settling. */
function within(what, promise, ms = STEP_MS) {
  let timer = null;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Stuck(`${what} did not finish within ${ms / 1000} s`)), ms); });
  return Promise.race([Promise.resolve(promise).finally(() => clearTimeout(timer)), late]);
}

/* Node run with `args` as step `what`, waited for up to `ms`: spawnSync's result, or a Stuck once the limit ended it. */
function runNode(what, args, ms) {
  const r = cp.spawnSync(process.execPath, args, { encoding: 'utf8', timeout: ms });
  if (r.error && r.error.code === 'ETIMEDOUT') throw new Stuck(`${what} did not finish within ${ms / 1000} s`);
  return r;
}

/* `body(x)`, then x.dispose() as step `what`; the first of the two to fail is what is thrown. A dispose() that fails
   otherwise than by its limit is let be, as before: what it lets go of is gone. */
async function using(x, what, body) {
  let failed = null;
  try { return await body(x); } catch (e) { failed = e; throw e; } finally {
    try { await within(what, x.dispose()); } catch (e) { if (!failed && e instanceof Stuck) throw e; }
  }
}

/* Whether node:sqlite loads in this process; where it does not, it needs --experimental-sqlite (Node 22 before 22.13). */
function sqliteHere() {
  const warn = process.emitWarning;
  try { process.emitWarning = () => {}; require('node:sqlite'); return true; } catch (_) { return false; } finally { process.emitWarning = warn; }
}

module.exports = async (h) => {
  try {
    await corpus(h);
  } catch (e) {
    if (!(e instanceof Stuck)) throw e;
    h.bad(`stuck: ${e.message}; the checks after it did not run`);
  }
};

async function corpus({ eq, ok, note, tmp, root }) {
  const gen = path.join(root, 'test', 'corpus', 'generate.js');
  const { SHAPES } = require(path.join(root, 'test', 'corpus', 'plan.js'));
  const hasOpenCode = fs.existsSync(path.join(root, 'test', 'corpus', 'opencode.js'));
  /* Where node:sqlite needs its flag, the generator and the reader of opencode.db below are started with it, so that
     the generator does not start itself again with it: a time limit ends the process it started, not that one. */
  const sqliteFlags = sqliteHere() ? [] : ['--experimental-sqlite', '--no-warnings'];
  /* Every shape of each agent an equal share, so that a small corpus has each a few times. */
  const mix = Object.entries(SHAPES).filter(([a]) => a !== 'opencode' || hasOpenCode).flatMap(([a, s]) => Object.keys(s).map((k) => `${a}:${k}=1`)).join(',');
  const base = tmp('corpus');
  const ws = path.join(base, 'ws');
  const args = (out) => ['--out', out, '--seed', '7', '--now', '2026-12-10T12:00:00Z', '--claude', '40', '--codex', '27', '--opencode', hasOpenCode ? '18' : '0',
    '--folder', path.join(ws, 'alpha'), '--folder', path.join(ws, 'beta'), '--others', '4', '--mix', mix];
  const run = (what, out) => runNode(what, [...(hasOpenCode ? sqliteFlags : []), gen, ...args(out)], GENERATOR_MS);
  const out = path.join(base, 'one');
  const made = run('making the corpus with test/corpus/generate.js', out);
  eq([made.status, made.stderr.trim()], [0, ''], 'the generator makes a small corpus with every shape');
  if (made.status !== 0) return;
  /* ---------- determinism, before anything reads the corpus: Codex's app-server adds files of its own to CODEX_HOME ---------- */
  {
    const again = path.join(base, 'two');
    const second = run('making the corpus again with the same arguments', again);
    const digest = (dir) => {
      const h = crypto.createHash('sha256');
      const walk = (d) => {
        for (const n of fs.readdirSync(d).sort()) {
          const p = path.join(d, n);
          const st = fs.statSync(p);
          if (st.isDirectory()) walk(p);
          else if (n !== 'manifest.json' && n !== 'opencode.db') h.update(`${path.relative(dir, p)}\0${Math.round(st.mtimeMs)}\0`).update(fs.readFileSync(p, 'latin1').split(dir).join('<out>'));
        }
      };
      walk(dir);
      return h.digest('hex');
    };
    eq([second.status, digest(again) === digest(out)], [0, true], 'the same arguments and seed give the same files, with the same modification times (paths into the corpus aside)');
  }
  const m = JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'));
  const rows = fs.readFileSync(path.join(out, 'conversations.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const of = (agent) => rows.filter((r) => r.agent === agent);
  const inside = (f, folder) => f === folder || f.startsWith(folder + path.sep);
  const alpha = m.folders[0];
  for (const a of Object.keys(SHAPES)) {
    if (a === 'opencode' && !hasOpenCode) continue;
    const missing = Object.keys(SHAPES[a]).filter((s) => !(m.agents[a].shapes[s] && m.agents[a].shapes[s].count >= 2));
    eq(missing, [], `manifest.json has at least two conversations of each of ${a}'s shapes, each with its keys, ids and a sample`);
  }
  if (!hasOpenCode) note('test/corpus/opencode.js is not there: the corpus has no OpenCode conversations');

  /* ---------- Claude Code ---------- */
  {
    const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
    const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const mine = of('claude');
    const transcripts = mine.filter((r) => r.file && r.kind !== 'subagent');
    const wrong = [];
    for (const r of transcripts) {
      const s = S.summarize(path.join(out, r.file));
      const kind = S.listKindOf(path.join(out, r.file));
      if (!s || s.title !== r.title || (s.titleFrom || '') !== r.titleFrom || kind !== (r.kind === 'user' ? 'user' : 'background')) wrong.push(`${r.key} ${r.shape}: ${s ? `${s.titleFrom}:${s.title}` : 'no summary'} ${kind}`);
    }
    eq(wrong, [], `each of the ${transcripts.length} Claude Code transcripts has the title, title source and row kind the corpus says`);
    const subs = mine.filter((r) => r.kind === 'subagent');
    eq(subs.filter((r) => !/\/subagents\/agent-a[0-9a-f]{16}\.jsonl$/.test(r.file) || !fs.existsSync(path.join(out, r.file.replace(/\.jsonl$/, '.meta.json')))).map((r) => r.key), [],
      'each Claude Code subagent has its transcript and the .meta.json naming its call beside its conversation\'s');
    const empty = mine.filter((r) => r.shape === 'empty');
    const unsent = JSON.parse(fs.readFileSync(path.join(out, m.lists.written.claudeEngineUnsent.file), 'utf8'));
    eq([empty.every((r) => !r.file), empty.every((r) => unsent[r.id] && unsent[r.id].cwd === r.folder)], [true, true],
      'an empty Claude Code conversation has no transcript and is in the engine\'s unsent.json with its folder');
    const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(out, '.claude') };
    for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
    const engine = createEngine({ env, storageDir: tmp('corpus-claude-storage'), channels: () => [{ name: 'Default', program: process.execPath, args: [], env: {} }], log: () => {} });
    await using(engine, 'letting go of the Claude Code engine (dispose)', async () => {
      const list = await within(`listing ${path.basename(alpha)}'s Claude Code conversations through the engine (listSessions)`, engine.listSessions({ folders: [alpha] }));
      /* A folder's list has the conversations started in the folder itself and in the worktrees Claude Code makes in it,
         not those of the folders below it (src/engines/claude/sessions.js folderProjects). */
      const own = (f) => f === alpha || inside(f, path.join(alpha, '.claude', 'worktrees'));
      const want = transcripts.filter((r) => own(r.folder)).map((r) => [r.id, r.title, r.kind === 'user' ? 'user' : 'background', 'idle']).sort();
      const got = list.map((x) => [x.id, x.title, x.kind || 'user', x.status]).sort();
      eq(got, want, `the folder's Claude Code list has its ${want.length} conversations, each once, with its title and kind, idle, and no empty one`);
      const replayFile = (file, shape) => within(`replaying the ${shape} Claude Code conversation (historyOf)`, H.historyOf(path.join(out, file), {}));
      const replay = (shape) => replayFile(mine.find((r) => r.shape === shape).file, shape);
      const count = (ev, type) => ev.filter((e) => e.type === type).length;
      const long = await replay('compacted');
      /* Up to WHOLE_MAX bytes it opens whole, every compaction in it; longer, from its last compaction. */
      const longFile = path.join(out, mine.find((r) => r.shape === 'compacted').file);
      const whole = fs.statSync(longFile).size <= H.WHOLE_MAX;
      const boundaries = fs.readFileSync(longFile, 'utf8').split('\n').filter((l) => l.includes('"subtype":"compact_boundary"')).length;
      eq([count(long, 'earlierHistory'), whole ? count(long, 'compaction') : count(long, 'compaction') >= 1], [whole ? 0 : 1, whole ? boundaries : true],
        whole ? 'a compacted conversation of up to 5 MiB opens whole, with every compaction in it' : 'a compacted conversation over 5 MiB opens from its last compaction, with earlier history before it');
      const mid = mine.find((r) => r.shape === 'mid-turn');
      const midEv = await replayFile(mid.file, 'mid-turn');
      eq(count(midEv, 'userMessage') - count(midEv, 'turnStart'), 1, 'the message typed while a turn ran replays inside that turn, as one more user message than turns');
      const sub = await replay('subagent');
      eq(sub.filter((e) => e.type === 'subagent').slice(-1).map((e) => e.status), ['done'], 'a subagent replays from its own transcript and ends done');
      const bg = await replay('bg-job');
      ok(bg.some((e) => e.type === 'toolResult' && /backgrounded · [0-9a-f]{8}/.test(JSON.stringify(e))) ? 'the turn that started a `claude --bg` session has the launch line with its job id'
        : 'FAIL: no `backgrounded ·` launch line in the bg-job conversation');
      const jobs = mine.filter((r) => r.shape === 'bg-session').map((r) => S.jobNameOf(path.join(out, '.claude'), fs.readdirSync(path.join(out, '.claude', 'jobs')).find((j) => {
        try { return JSON.parse(fs.readFileSync(path.join(out, '.claude', 'jobs', j, 'state.json'), 'utf8')).sessionId === r.id; } catch (_) { return false; }
      })));
      eq(jobs.every((n) => typeof n === 'string' && n.length > 0), true, 'each `claude --bg` session has its job record, named');
      const hook = await replay('stop-hook-tail');
      const last = hook.slice(hook.map((e) => e.type).lastIndexOf('turnStart'));
      eq(count(last, 'text') >= 2 && count(last, 'userMessage') === 1, true, 'after a Stop hook the turn goes on with a short reply and no user message of its own');
      const cmd = await replay('commands-only');
      eq([count(cmd, 'turnStart') > 0, mine.filter((r) => r.shape === 'commands-only').every((r) => r.title === '')], [true, true],
        'a conversation of slash commands only replays its commands and has no title');
    });
  }

  /* ---------- Codex ---------- */
  {
    const mine = of('codex');
    const problems = [];
    for (const r of mine) {
      const lines = fs.readFileSync(path.join(out, r.file), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
      const meta = lines[0];
      if (meta.type !== 'session_meta' || meta.payload.id !== r.id || meta.payload.cwd !== r.folder) problems.push(`${r.key}: session_meta`);
      const src = meta.payload.source;
      const kind = src && typeof src === 'object' && src.subagent ? 'subagent' : src === 'exec' ? 'background' : 'user';
      if (kind !== r.kind) problems.push(`${r.key}: source ${JSON.stringify(src)}`);
      if (r.archived !== r.file.split(path.sep).includes('archived_sessions')) problems.push(`${r.key}: archive folder`);
      if ((r.shape === 'empty') !== (lines.length === 1)) problems.push(`${r.key}: lines ${lines.length}`);
      const st = fs.statSync(path.join(out, r.file));
      if (Math.abs(st.mtimeMs - r.updatedAt) > 1000) problems.push(`${r.key}: modification time`);
    }
    eq(problems, [], `each of the ${mine.length} Codex rollouts starts with its session_meta, has its shape's source kind, place and modification time`);
    const names = fs.readFileSync(path.join(out, '.codex', 'session_index.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    eq(mine.filter((r) => r.titleFrom === 'custom').every((r) => names.some((n) => n.id === r.id && n.thread_name === r.title)), true, 'each renamed Codex conversation has its name in session_index.jsonl');
    const codex = process.env.AGENT_TOWER_CORPUS_CODEX || '';
    if (!codex) note('Codex\'s own app-server was not run on the corpus: set AGENT_TOWER_CORPUS_CODEX to a codex program to have it list it');
    else {
      const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
      const home = tmp('corpus-codex-home');
      /* One listing, which waits for the fields of every row as long as this step may take (rowFieldsWaitMs), so that
         its rows are whole when it ends: none of them comes later with a change of the list. */
      const engine = createEngine({ env: { PATH: process.env.PATH, HOME: home, CODEX_HOME: path.join(out, '.codex') }, storageDir: tmp('corpus-codex-storage'),
        channels: () => [{ name: 'Default', program: codex, args: [], env: {} }], log: () => {}, rowFieldsWaitMs: PROGRAM_MS });
      await using(engine, 'letting go of the Codex engine (dispose)', async () => {
        const list = await within(`listing ${path.basename(alpha)}'s Codex conversations through Codex's app-server (listSessions)`, engine.listSessions({ folders: [alpha] }), PROGRAM_MS);
        /* The engine's rows are the folder's and the newest of the machine besides; the session list keeps the folder's. */
        const byId = new Map(mine.map((r) => [r.id, r]));
        const got = new Map(list.map((x) => [x.id, x]));
        const want = mine.filter((r) => inside(r.folder, alpha) && r.shape !== 'empty');
        eq([want.filter((r) => !got.has(r.id)).map((r) => r.key), list.filter((x) => !byId.has(x.id) || byId.get(x.id).title !== x.title || byId.get(x.id).kind !== (x.kind || 'user')
          || byId.get(x.id).shape === 'empty').map((x) => x.id)], [[], []],
        `Codex's app-server lists the folder's ${want.length} Codex conversations through the engine, each row with its title and kind, and no empty one`);
        const imported = await within('importing the Codex conversations of the folder (importSessions)', engine.importSessions({ folders: [alpha] }), PROGRAM_MS);
        eq(((imported && imported.archived) || []).map((a) => a.sessionId).sort(), mine.filter((r) => r.archived && inside(r.folder, alpha)).map((r) => r.id).sort(),
          'the conversations Codex archived come to the session list\'s import as archived');
      });
    }
  }

  /* ---------- OpenCode ---------- */
  if (hasOpenCode) {
    const mine = of('opencode');
    const db = path.join(out, '.local', 'share', 'opencode', 'opencode.db');
    /* node:sqlite, behind --experimental-sqlite on the Node versions that have it under that flag. */
    const read = `const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(process.argv[1], { readOnly: true });
      console.log(JSON.stringify(d.prepare('select id, title, directory, parent_id, time_archived from session_v2').all()));`;
    const q = runNode(`reading opencode.db in a child process with node:sqlite${sqliteFlags.length ? ' and --experimental-sqlite' : ''}`, [...sqliteFlags, '-e', read, db], STEP_MS);
    if (q.status !== 0) note(`opencode.db could not be read here: ${q.stderr.split('\n')[0]}`);
    else {
      const byId = new Map(JSON.parse(q.stdout).map((x) => [x.id, x]));
      const wrong = mine.filter((r) => {
        const x = byId.get(r.id);
        return !x || x.directory !== r.folder || (r.parent ? x.parent_id !== mine.find((p) => p.key === r.parent).id : !!x.parent_id) || !!x.time_archived !== r.archived
          || (x.title || '') !== r.title;
      }).map((r) => r.key);
      eq([byId.size, wrong], [mine.length, []], `opencode.db has a session for each of the ${mine.length} OpenCode conversations, with its title, folder, parent and archive`);
    }
    const opencode = process.env.AGENT_TOWER_CORPUS_OPENCODE || '';
    if (!opencode) note('OpenCode itself was not run on the corpus: set AGENT_TOWER_CORPUS_OPENCODE to an opencode 2 program to have Agent Tower list it through OpenCode');
    else {
      const iso = tmp('corpus-opencode');
      const env = { PATH: '/usr/bin:/bin', HOME: path.join(iso, 'home'), XDG_DATA_HOME: path.join(out, '.local', 'share'), XDG_CONFIG_HOME: path.join(iso, 'config'),
        XDG_STATE_HOME: path.join(iso, 'state'), XDG_CACHE_HOME: path.join(iso, 'cache'), OPENCODE_DISABLE_AUTOUPDATE: '1', OPENCODE_DISABLE_MODELS_FETCH: 'true' };
      const { createOpenCode } = require(path.join(root, 'chat', 'src', 'opencode'));
      const oc = createOpenCode({ binaryPath: opencode, env, baseEnv: () => env, root: path.join(iso, 'tower'), log: () => {}, exportWaitMs: 30000 });
      await using(oc, 'letting go of the OpenCode module (dispose)', async () => {
        const rows = await within(`listing ${path.basename(alpha)}'s OpenCode conversations through OpenCode (listSessions)`, oc.listSessions({ cwd: alpha, limit: 500 }), PROGRAM_MS);
        const roots = rows.filter((x) => !oc.isChild(x.id));
        /* OpenCode's session/list takes a folder exactly; the ones below it come to the list another way. */
        const want = mine.filter((r) => r.kind === 'user' && r.folder === alpha);
        const byId = new Map(mine.map((r) => [r.id, r]));
        eq([want.filter((r) => !roots.some((x) => x.id === r.id)).map((r) => r.key), roots.filter((x) => !byId.has(x.id) || (x.title || '') !== (byId.get(x.id).title || x.title)).map((x) => x.id)],
          [[], []], `OpenCode lists the folder's ${want.length} OpenCode conversations to Agent Tower, each with its title`);
        const sub = mine.find((r) => r.shape === 'subagent' && inside(r.folder, alpha));
        if (sub) {
          const h = await within('opening a conversation with a subagent through OpenCode (openSession)', oc.openSession(sub.id, { cwd: sub.folder }), PROGRAM_MS);
          eq(h.events.some((e) => e.type === 'userMessage') && h.events.some((e) => e.type === 'toolCall'), true, 'a conversation with a subagent opens in Agent Tower through OpenCode, with its messages and calls');
          h.dispose();
        }
      });
    }
  }

  /* ---------- the window tests' interface ---------- */
  {
    const C = require(path.join(root, 'test', 'vscode', 'lib', 'corpus.js'));
    const man = C.readManifest(out);
    const missing = C.SHAPES.filter((s) => !['claude', 'codex', 'opencode'].some((a) => C.idsOf(man, s, a).length));
    eq([man.home, man.folders, man.counts, missing], [out, [path.join(ws, 'alpha'), path.join(ws, 'beta')], { claude: m.agents.claude.conversations, codex: m.agents.codex.conversations,
      opencode: m.agents.opencode.conversations }, []], 'manifest.json gives the window tests its home, folders and counts, and ids for every shape their steps read');
    const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    /* The second corpus of the determinism check, which nothing has read: the app-servers above add files of their own
       to the first. */
    const pristine = path.join(base, 'two');
    const copy = path.join(tmp('corpus-copy'), 'home');
    const c = C.install(pristine, copy);
    const listOf = async (home, which) => {
      const env = { ...process.env, HOME: home, CLAUDE_CONFIG_DIR: path.join(home, '.claude') };
      const engine = createEngine({ env, storageDir: tmp('corpus-copy-storage'), channels: () => [{ name: 'Default', program: process.execPath, args: [], env: {} }], log: () => {} });
      return using(engine, `letting go of the Claude Code engine of the ${which} (dispose)`, async () => (await within(`listing ${path.basename(alpha)}'s Claude Code conversations in the ${which} (listSessions)`,
        engine.listSessions({ folders: [alpha] }))).map((x) => [x.id, x.title, x.kind || 'user']).sort());
    };
    const here = await listOf(pristine, 'second corpus'), there = await listOf(copy, 'copy install() made');
    const listed = man.listed[alpha];
    eq([c.binary, c.folders, there, here.filter((x) => x[2] === 'user').length >= listed.claude], [0, man.folders, here, true],
      'a copy install() makes in another home lists the same Claude Code conversations of the folder, as many as listed says at least, and has no binary file holding the old home');
    /* listed counts what each agent's list of the folder shows: a person's conversations with a message, not archived,
       active in the last 13 days; Claude Code's in the folder itself and its worktrees, not in the folders below it. */
    const storeArchived = new Set(m.lists.written.towerStores.flatMap((st) => st.archived));
    const shown = (r) => r.kind === 'user' && r.shape !== 'empty' && !r.archived && !storeArchived.has(r.key) && m.now - r.updatedAt < 13 * 86400e3;
    const ownOf = (f) => f === alpha || inside(f, path.join(alpha, '.claude', 'worktrees'));
    eq([listed.claude, listed.codex, listed.opencode], [of('claude').filter((r) => shown(r) && ownOf(r.folder)).length, of('codex').filter((r) => shown(r) && inside(r.folder, alpha)).length,
      of('opencode').filter((r) => shown(r) && r.folder === alpha).length],
    'listed counts, for each agent, the conversations its list of the folder shows: Claude Code\'s in the folder and its worktrees, Codex\'s in it and below it, OpenCode\'s in it');
    eq(of('claude').some((r) => shown(r) && inside(r.folder, alpha) && !ownOf(r.folder)), true, 'the corpus has Claude Code conversations in folders below the window\'s, which listed leaves out');
    const trust = require(path.join(root, 'src', 'engines', 'claude', 'trust.js'));
    const t = trust.folderTrust(alpha, { env: { HOME: copy } });
    eq(t && [t.trusted, t.file], [true, path.join(copy, '.claude.json')], 'Claude Code\'s record in the copy trusts the window\'s folder');
    eq(fs.existsSync(path.join(copy, m.lists.written.towerStores[0].file)) && JSON.parse(fs.readFileSync(path.join(copy, '.claude', 'settings.json'), 'utf8')).cleanupPeriodDays >= 3650, true,
      'the copy has the list state of the window\'s folder under the same name, and Claude Code\'s settings keep its transcripts');
  }

  /* ---------- Claude Code's trust of the window's folders on Windows ---------- */
  {
    /* A Windows folder in a file system made up here: its real path has an upper-case drive letter, VS Code gives it
       with a lower-case one, and Claude Code's program reads trust under the path it was started in, the drive letter's
       case included. The record the generator writes names the folder under both, as the folder's trust keys do. */
    const { trustRecord } = require(gen);
    const real = 'C:\\w\\work-corpus\\alpha';
    const known = new Set(['C:\\', 'C:\\w', 'C:\\w\\work-corpus', real].map((p) => p.toLowerCase()));
    const missing = (p) => Object.assign(new Error(`ENOENT: no such file or directory, '${p}'`), { code: 'ENOENT' });
    const started = (p) => { const s = path.win32.resolve(p); if (!known.has(s.toLowerCase())) throw missing(p); return s; };
    const fsx = {
      started,
      native: (p) => { const s = started(p); return [...known].includes(s.toLowerCase()) ? `C${s.slice(1)}` : s; },
      stat: (p) => { if (!known.has(path.win32.resolve(p).toLowerCase())) throw missing(p); return { isFile: () => false }; },
      read: (p) => { throw missing(p); },
    };
    const o = { env: { HOME: 'C:\\Users\\u' }, platform: 'win32', fsx };
    const trust = require(path.join(root, 'src', 'engines', 'claude', 'trust.js'));
    const asGiven = 'c:\\w\\work-corpus\\alpha';
    eq(Object.keys(trustRecord([asGiven], o)).sort(), ['C:/w/work-corpus/alpha', 'c:/w/work-corpus/alpha'],
      'on Windows the generator records the window\'s folder under its real path and under the path VS Code gives, the drive letter in either case, which is where Claude Code\'s panel starts its program');
    eq(Object.keys(trustRecord([asGiven], o)).sort(), [...trust.folderTrust(asGiven, o).keys].sort(), 'those are the keys Agent Tower reads and writes the folder\'s trust under');
  }

  /* ---------- list state ---------- */
  {
    const { createStore, storeKey } = require(path.join(root, 'src', 'session-store.js'));
    const SOURCE = { claude: 'claude-code', codex: 'codex', opencode: 'opencode-plus' };
    const byKey = new Map(rows.map((r) => [r.key, r]));
    for (const s of m.lists.written.towerStores) {
      const store = createStore({ dir: path.dirname(path.join(out, s.file)), key: path.basename(s.file, '.json') });
      const rec = (k) => store.record(SOURCE[byKey.get(k).agent], byKey.get(k).id);
      const groups = store.groups().map((g) => g.name);
      const grouped = s.groups.every((g) => g.keys.every((k) => store.groups().find((x) => x.id === rec(k).group).name === g.name));
      eq([groups, grouped, s.pinned.every((k) => rec(k).pinned), Object.entries(s.colors).every(([k, c]) => rec(k).color === c),
        s.archived.every((k) => rec(k).archived), s.unread.every((k) => rec(k).unreadMark), !!storeKey],
      [s.groups.map((g) => g.name), true, true, true, true, true, true],
      `the session list's record of ${path.basename(s.folder)} has the corpus's ${s.groups.length} groups, ${s.pinned.length} pins, ${Object.keys(s.colors).length} colours, `
        + `${s.archived.length} archived and ${s.unread.length} unread`);
      store.dispose();
    }
    const earlier = require(path.join(root, 'src', 'engines', 'claude', 'earlier-lists.js'));
    const got = await within('reading Claude Code Plus\'s lists back (earlier-lists.js read)',
      earlier.read({ storageDir: path.join(out, m.userDataDir, 'User', 'globalStorage', 'xnervwang.agent-tower', 'claude'), folders: [alpha], ids: null }));
    const plus = m.lists.written.claudeCodePlus;
    eq(got && [got.lists.pinned.slice().sort(), got.lists.colors], [plus.pinned.slice().sort(), plus.colors], 'the Claude Code engine\'s import reads back Claude Code Plus\'s pins and colours');
  }
}
