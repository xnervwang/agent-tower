// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Makes a home folder full of made-up conversations of Claude Code, Codex and OpenCode, for the window tests to use as
 * the window's home: thousands of transcripts, of the shapes that real ones have, with the list state the session lists
 * keep. Everything is drawn from a seeded generator (words.js); the same arguments and seed give the same folder, so a
 * failure seen with it can be seen again on another machine.
 *
 *   node test/corpus/generate.js --out <dir> [options]
 *
 *   --out <dir>          the folder to make; it is the home (HOME) of the window. It must not exist, or be empty, or
 *                        hold a corpus made before (with --force it is then made again)
 *   --seed <n>           the seed (default 1)
 *   --claude <n>         Claude Code conversations (default DEFAULTS.claude); their subagents and background
 *                        sessions come on top
 *   --codex <n>          Codex conversations (default DEFAULTS.codex)
 *   --opencode <n>       OpenCode conversations (default DEFAULTS.opencode); writing them needs node:sqlite, and on a
 *                        Node that has it behind a flag the script runs itself again with --experimental-sqlite
 *   --mix <agent>:<shape>=<share>,...   the share of a shape among an agent's conversations, in place of its default
 *                        (plan.js SHAPES); shapes not named keep theirs, and the shares are taken relative to their sum
 *   --folder <abs dir>   a folder of the window (repeatable; default work-<name>/alpha and work-<name>/beta beside the
 *                        home <name>, rather than in it, so that a copy of the home moved elsewhere keeps the folders'
 *                        paths, which the list state's file names and opencode.db hold; a folder whose path begins
 *                        with the home's without being in it is refused, as a move would rewrite it). It is made when missing. Most
 *                        conversations start in one of these (--in-folders), some in a folder below one or in a Claude
 *                        Code worktree of one
 *   --others <n>         other folders conversations start in, not opened by the window (default 30, other-NN beside
 *                        the first folder)
 *   --in-folders <p>     the share of conversations in the window's folders (default 0.75)
 *   --days <n>           how far back the conversations go (default 30)
 *   --size <factor>      a factor on the length of every tool call's output, and so on the size of each transcript
 *                        (default 1: Claude Code transcripts of about 70 KB for a plain one to a few MB for a long one)
 *   --now <time>         the time the corpus is made as of, as an ISO time or epoch ms (default: now, to the minute);
 *                        manifest.json keeps it, and passing it again gives the same corpus
 *   --no-lists           write no list state (lists.js)
 *
 * The folder then holds .claude/ (Claude Code, with settings.json keeping its transcripts for ten years rather than
 * the 30 days after which Claude Code deletes them, and .claude.json beside it trusting the window's folders, as for a
 * user who has worked there), .codex/ (CODEX_HOME), .local/share/opencode/opencode.db (OpenCode's
 * XDG_DATA_HOME is <out>/.local/share), .agent-work-plan/ (Agent Tower's and Agent Plus's shared folder), .agent-tower/
 * and .agent-tower-chat/ (Agent Tower's own, empty), .config/Code (a VS Code user data folder with what the extensions
 * keep there as files), and:
 *
 *   manifest.json         what test/vscode/lib/corpus.js reads: { format: 1, home, folders, seed, counts: { claude,
 *                         codex, opencode }, shapes: { <shape>: { claude: [id], codex: [id], opencode: [id] } }, listed:
 *                         { <folder>: { claude, codex, opencode } }, seconds }, `shapes` holding besides the shapes below
 *                         pinned, grouped, colored and archived (from the list state), and `listed` the rows of each
 *                         agent the session list shows for the folder at least once it has listed it all (conversations
 *                         a person started and sent a message, not archived by the agent or the list, active in the last
 *                         ARCHIVE_DAYS days, which the list does not archive on its own; Claude Code's in the folder
 *                         itself or a worktree Claude Code made in it, Codex's in the folder or below it, OpenCode's in
 *                         the folder itself).
 *                         Then this generator's own: { now, nowIso, args, others, env, userDataDir, agents: { claude,
 *                         codex, opencode: { conversations, children, files, bytes, seconds, shapes: { <shape>: { count,
 *                         keys, ids, sample } } } }, lists }; `env` the variables to give a window, relative to the
 *                         folder; `sample` one conversation of the shape in full, as in conversations.jsonl
 *   conversations.jsonl   one line per conversation: { key, agent, shape, kind, id, parent, folder, title, titleFrom,
 *                         createdAt, updatedAt, archived, file }; `title` what the session list should show, '' where
 *                         there is none to show, `file` its transcript relative to the folder
 *
 * Shapes (plan.js; the writers say how each is written):
 *   plain             a few turns of text and tool calls
 *   prose-tool-tail   one turn: a long reply, one tool call, then a few words
 *   compacted    a long conversation compacted several times
 *   stop-hook-tail    after the reply a Stop hook sent the model on, and it added a few words (Claude Code, Codex)
 *   mid-turn          the user typed a message while a turn ran (Claude Code: the queued message; Codex)
 *   subagent          a turn started a subagent, whose transcript is its own (child: subagent-child)
 *   bg-job            Claude Code: a turn started a `claude --bg` session (child: bg-session, with its job record)
 *   print-run         Claude Code: a `claude -p` run (a background row)
 *   exec              Codex: a `codex exec` run (a background row)
 *   commands-only     Claude Code: slash commands only, no prompt, so no title
 *   long              Claude Code: 150 to 260 turns never compacted, thousands of lines on a page; none by default
 *                     (--mix claude:long=<share>)
 *   archived          Codex, OpenCode: archived by the agent
 *   empty             never sent a message (Claude Code: no transcript, only the engine's unsent.json; Codex: a named
 *                     rollout with no turn; OpenCode: a session with no message)
 *   user-side-<case>  Codex: one of the comparison cases of test/vscode/chat/compare/user-side.js, in the first folder
 *                     (codex-user-shapes.js)
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { planAgent, SHAPES } = require('./plan');
const { writeClaude } = require('./claude');
const { writeCodex } = require('./codex');
const lists = require('./lists');

/* The default sizes. The Claude Code count is the largest measured (test/corpus/list-probe.js) that a test machine
   still makes in under twenty seconds: no count made the session list run out of time by itself, as the list reads at
   most a few hundred transcripts of a folder however many there are; what slows it is reading many large transcripts
   from the disk (evict.js, --size, --mix claude:compacted=<share>). */
const DEFAULTS = Object.freeze({ claude: 12000, codex: 400, opencode: 150 });
const FORMAT = 1;
/* Days without a message after which the session list archives a conversation on its own (src/session-list-host.js
   archiveAfterDays, 14), less one, so that a test run some hours after the corpus was made still sees them listed. */
const ARCHIVE_DAYS = 13;
const AGENTS = ['claude', 'codex', 'opencode'];

function parseArgs(argv) {
  const o = { seed: 1, claude: DEFAULTS.claude, codex: DEFAULTS.codex, opencode: DEFAULTS.opencode, mix: {}, folders: [], others: 30, inFolders: 0.75, days: 30,
    now: null, lists: true, force: false, out: '', size: 1 };
  const need = (i) => { if (i >= argv.length) throw new Error(`${argv[i - 1]} needs a value`); return argv[i]; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const num = (v, name) => { const n = Number(v); if (!Number.isFinite(n) || n < 0) throw new Error(`${name} takes a number, not ${v}`); return n; };
    switch (a) {
      case '--out': o.out = path.resolve(need(++i)); break;
      case '--seed': o.seed = need(++i); break;
      case '--claude': case '--codex': case '--opencode': o[a.slice(2)] = Math.floor(num(need(++i), a)); break;
      case '--mix':
        for (const part of need(++i).split(',').filter(Boolean)) {
          const m = /^(claude|codex|opencode):([a-z-]+)=([0-9.]+)$/.exec(part.trim());
          if (!m || !(m[2] in SHAPES[m[1]])) throw new Error(`--mix: ${part} is not <agent>:<shape>=<share> of a known shape`);
          (o.mix[m[1]] || (o.mix[m[1]] = {}))[m[2]] = Number(m[3]);
        }
        break;
      case '--folder': { const f = need(++i); if (!path.isAbsolute(f)) throw new Error(`--folder takes an absolute path, not ${f}`); o.folders.push(path.normalize(f).replace(/\/+$/, '') || '/'); break; }
      case '--others': o.others = Math.floor(num(need(++i), a)); break;
      case '--in-folders': o.inFolders = Math.min(1, num(need(++i), a)); break;
      case '--days': o.days = Math.max(1, num(need(++i), a)); break;
      case '--size': o.size = num(need(++i), a); if (!(o.size > 0)) throw new Error('--size takes a factor above 0'); break;
      case '--now': { const v = need(++i); const t = /^\d+$/.test(v) ? Number(v) : Date.parse(v); if (!Number.isFinite(t)) throw new Error(`--now: ${v} is not a time`); o.now = t; break; }
      case '--no-lists': o.lists = false; break;
      case '--force': o.force = true; break;
      case '-h': case '--help': o.help = true; break;
      default: throw new Error(`unknown argument ${a}`);
    }
  }
  return o;
}

/* Whether node:sqlite loads here. */
function haveSqlite() {
  const warn = process.emitWarning;
  try { process.emitWarning = () => {}; require('node:sqlite'); return true; } catch (_) { return false; } finally { process.emitWarning = warn; }
}

/* The folder to write into, emptied of a corpus made before when --force says so. */
function prepare(out, force) {
  if (!fs.existsSync(out)) { fs.mkdirSync(out, { recursive: true }); return; }
  const names = fs.readdirSync(out);
  if (!names.length) return;
  if (!names.includes('manifest.json')) throw new Error(`${out} is not empty and holds no corpus (manifest.json); give another --out`);
  if (!force) throw new Error(`${out} holds a corpus already; give --force to make it again`);
  for (const n of names) fs.rmSync(path.join(out, n), { recursive: true, force: true });
}

/*
 * Claude Code's record of `folders` as trusted, the `projects` of its .claude.json: each folder under every key Claude
 * Code's program reads its trust by when it is started there (src/engines/claude/trust.js folderTrust() `keys`), as
 * Agent Tower's trustFolder() records it. Elsewhere that is the real path of the folder's repository root, else of the
 * folder; on Windows it is also the path as given, and each with either case of the drive letter, since VS Code starts
 * the program of Claude Code's panel in the folder with a lower-case one and the real path has an upper-case one. A
 * panel that finds no record asks about the folder, and keeps the answer of a box closed unanswered for the rest of the
 * window. `o` is folderTrust()'s: { env, platform, fsx }.
 */
function trustRecord(folders, o) {
  const { folderTrust } = require('../../src/engines/claude/trust');
  const keys = [...new Set(folders.flatMap((f) => folderTrust(f, o).keys))];
  return Object.fromEntries(keys.map((k) => [k, { hasTrustDialogAccepted: true }]));
}

function main(argv) {
  const o = parseArgs(argv);
  if (o.help || !o.out) {
    const text = fs.readFileSync(__filename, 'utf8');
    const head = text.slice(text.indexOf('/*') + 2, text.indexOf('*/'));
    console.log(head.replace(/^ \* ?/gm, '').replace(/DEFAULTS\.(\w+)/g, (_, k) => String(DEFAULTS[k])).trim());
    if (!o.out && !o.help) process.exitCode = 2;
    return;
  }
  if (o.opencode > 0 && !haveSqlite() && !process.execArgv.includes('--experimental-sqlite')) {
    const r = cp.spawnSync(process.execPath, ['--experimental-sqlite', '--no-warnings', ...process.execArgv, __filename, ...argv], { stdio: 'inherit' });
    process.exitCode = r.status === null ? 1 : r.status;
    return;
  }
  const started = process.hrtime.bigint();
  const seconds = (from) => Math.round(Number(process.hrtime.bigint() - from) / 1e6) / 1000;
  const now = o.now !== null ? o.now : Math.floor(Date.now() / 60000) * 60000;
  prepare(o.out, o.force);
  /* Beside the home, under a name that does not begin with the home's path: a copy of the home moved elsewhere has the
     home's path replaced as text (test/vscode/lib/corpus.js relocate()), which would take such a folder along. */
  const work = path.join(path.dirname(o.out), `work-${path.basename(o.out)}`);
  const folders = o.folders.length ? o.folders : [path.join(work, 'alpha'), path.join(work, 'beta')];
  for (const f of folders) {
    if (f !== o.out && !f.startsWith(o.out + path.sep) && f.startsWith(o.out)) {
      throw new Error(`--folder ${f} begins with the home's path ${o.out} without being in it; a copy of the home moved elsewhere would move its paths too. Give a folder in the home, or one whose path does not begin with the home's`);
    }
  }
  const others = [];
  for (let i = 0; i < o.others; i++) others.push(path.join(path.dirname(folders[0]), `other-${String(i + 1).padStart(2, '0')}`));
  for (const f of folders) {
    fs.mkdirSync(path.join(f, 'src'), { recursive: true });
    if (!fs.existsSync(path.join(f, 'README.md'))) lists.put(path.join(f, 'README.md'), `# ${path.basename(f)}\n\nA folder of the test corpus.\n`, now);
  }
  /* Agent Tower's own folders, which it fills as it runs: the chat pages' (AGENT_TOWER_CHAT_HOME) and the conversation
     host's. */
  for (const d of ['.agent-tower-chat', '.agent-tower']) fs.mkdirSync(path.join(o.out, d), { recursive: true });
  const plan = {};
  for (const a of AGENTS) {
    const mix = o.mix[a] ? { ...SHAPES[a], ...o.mix[a] } : SHAPES[a];
    plan[a] = planAgent(a, o[a], { seed: o.seed, now, mix, folders, others, inFolders: o.inFolders, days: o.days, size: o.size });
  }
  /* Every folder a conversation starts in is there, as it is on the machine that ran it: OpenCode does not open a
     conversation whose folder is gone, and Claude Code finds a transcript's folder from its project folder's name. */
  for (const f of new Set(AGENTS.flatMap((a) => plan[a].map((c) => c.folder)))) fs.mkdirSync(f, { recursive: true });
  /* Claude Code's own settings and record: transcripts kept, the window's folders trusted. */
  const config = path.join(o.out, '.claude');
  fs.mkdirSync(config, { recursive: true });
  lists.put(path.join(config, 'settings.json'), JSON.stringify({ cleanupPeriodDays: 3650 }, null, 2) + '\n', now);
  lists.put(path.join(o.out, '.claude.json'), JSON.stringify({ projects: trustRecord(folders, { env: { HOME: o.out } }) }, null, 2) + '\n', now);
  const rel = (f) => (f ? path.relative(o.out, f) : '');
  const rows = [];
  const agents = {};
  const add = (agent, conv, id, file, parentId) => rows.push({ key: conv.key, agent, shape: conv.shape, kind: conv.kind, id, parent: conv.parent, parentId: parentId || '',
    folder: conv.folder, title: conv.title, titleFrom: conv.titleFrom, createdAt: Math.round(conv.createdAt), updatedAt: Math.round(conv.updatedAt),
    archived: !!conv.archivedAt, archivedAt: Math.round(conv.archivedAt || 0), file: rel(file) });

  /* Claude Code */
  let t = process.hrtime.bigint();
  const claude = writeClaude({ config: path.join(o.out, '.claude'), convs: plan.claude, seed: o.seed });
  const emptyIds = new Map(claude.unsent.map((e) => [e.key, e.id]));
  for (const c of plan.claude) {
    const w = claude.transcripts.get(c.key);
    add('claude', c, w ? (c.kind === 'subagent' ? w.id : w.id) : emptyIds.get(c.key) || '', w && w.file, w && w.parentId);
  }
  agents.claude = { seconds: seconds(t), files: claude.files, bytes: claude.bytes };
  const unsentFile = o.lists ? lists.writeUnsent(o.out, claude.unsent, now) : '';

  /* Codex */
  t = process.hrtime.bigint();
  const codex = writeCodex({ home: path.join(o.out, '.codex'), convs: plan.codex, seed: o.seed });
  for (const c of plan.codex) { const w = codex.threads.get(c.key); add('codex', c, w.id, w.file, c.parent ? codex.threads.get(c.parent).id : ''); }
  /* One conversation of each kind of entry Codex itself writes (codex-work-shapes.js). */
  for (const w of require('./codex-work-shapes').write({ home: path.join(o.out, '.codex'), folder: folders[0], now })) add('codex', w, w.id, w.file, w.parent ? rows.find((x) => x.key === w.parent).id : '');
  /* The conversations of the comparison cases, one shape each (codex-user-shapes.js). */
  rows.push(...require('./codex-user-shapes').writeUserShapes({ home: path.join(o.out, '.codex'), folder: folders[0], now }).map((r) => ({ ...r, file: rel(r.file) })));
  agents.codex = { seconds: seconds(t), files: codex.files, bytes: codex.bytes };

  /* OpenCode */
  if (plan.opencode.length) {
    t = process.hrtime.bigint();
    const { writeOpenCode } = require('./opencode');
    const dataDir = path.join(o.out, '.local', 'share');
    const oc = writeOpenCode(dataDir, plan.opencode, { now, seed: o.seed });
    /* Its modification time too is the corpus's, not the clock's. */
    for (const f of [oc.db, `${oc.db}-wal`, `${oc.db}-shm`]) if (fs.existsSync(f)) fs.utimesSync(f, new Date(now), new Date(now));
    for (const c of plan.opencode) add('opencode', c, oc.ids.get(c.key) || '', oc.db, c.parent ? oc.ids.get(c.parent) : '');
    agents.opencode = { seconds: seconds(t), files: 1, bytes: fs.statSync(oc.db).size, sessions: oc.sessions, messages: oc.messages, parts: oc.parts };
  } else agents.opencode = { seconds: 0, files: 0, bytes: 0 };

  /* What each agent's shapes are, for the window tests to pick from. */
  for (const a of AGENTS) {
    const mine = rows.filter((r) => r.agent === a);
    const shapes = {};
    for (const r of mine) {
      const s = shapes[r.shape] || (shapes[r.shape] = { count: 0, keys: [], ids: [], sample: null });
      s.count++;
      s.keys.push(r.key);
      s.ids.push(r.id);
      if (!s.sample) s.sample = r;
    }
    agents[a] = { conversations: mine.filter((r) => !r.parent).length, children: mine.filter((r) => r.parent).length, ...agents[a], shapes };
  }

  /* List state */
  let listInfo = null;
  if (o.lists) {
    t = process.hrtime.bigint();
    const stores = lists.writeStores({ home: o.out, folders, rows, seed: o.seed, now });
    const plus = lists.writeClaudePlus(o.out, rows, o.seed, now);
    listInfo = {
      seconds: seconds(t),
      written: {
        towerStores: stores.map((s) => ({ ...s, file: rel(s.file) })),
        claudeEngineUnsent: unsentFile ? { file: rel(unsentFile), keys: claude.unsent.map((e) => e.key) } : null,
        claudeCodePlus: plus ? { dir: rel(plus.dir), pinned: plus.pinned, colors: plus.colors } : null,
      },
      notWritten: ['Claude Code\'s archive, groups and unread marks (its VS Code global state)', 'Codex Plus\'s title colours (its VS Code global state)',
        'OpenCode Agent Plus\'s and Agent Plus\'s own VS Code state', 'Recently closed (Agent Tower\'s and the old extensions\' VS Code state)',
        'the tabs Claude Code\'s and Codex\'s panels restore after a reload'],
    };
  }

  /* The interface of test/vscode/lib/corpus.js: the ids of each shape by agent, and the rows the list shows of each
     folder at least. */
  const byShape = {};
  const put = (shape, agent, id) => { if (!id) return; const s = byShape[shape] || (byShape[shape] = {}); (s[agent] || (s[agent] = [])).push(id); };
  for (const r of rows) put(r.shape, r.agent, r.id);
  /* A Codex sub-agent whose conversation is gone (codex-list-shapes.js), which the conversation list lists all the same. */
  put('subagent-orphan', 'codex', require('./codex-list-shapes').orphan({ codexHome: path.join(o.out, '.codex'), folder: folders[0], at: now - 2 * 86400e3 }));
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const marked = new Set();
  for (const st of (listInfo && listInfo.written.towerStores) || []) {
    for (const k of st.pinned) put('pinned', byKey.get(k).agent, byKey.get(k).id);
    for (const g of st.groups) for (const k of g.keys) put('grouped', byKey.get(k).agent, byKey.get(k).id);
    for (const k of Object.keys(st.colors)) put('colored', byKey.get(k).agent, byKey.get(k).id);
    for (const k of st.archived) { put('archived', byKey.get(k).agent, byKey.get(k).id); marked.add(k); }
  }
  for (const shape of Object.keys(byShape)) for (const a of Object.keys(byShape[shape])) byShape[shape][a] = [...new Set(byShape[shape][a])];
  const inside = (f, folder) => f === folder || f.startsWith(folder + path.sep);
  /* Which conversations each agent's list of a folder has: Claude Code's those of the folder itself and of the worktrees
     Claude Code makes in it (src/engines/claude/sessions.js folderProjects), Codex's those of the folder and the folders
     below it, OpenCode's those of the folder itself (OpenCode's session/list takes a folder exactly). */
  const listsIn = {
    claude: (f, folder) => f === folder || inside(f, path.join(folder, '.claude', 'worktrees')),
    codex: inside,
    opencode: (f, folder) => f === folder,
  };
  const listed = {};
  for (const folder of folders) {
    listed[folder] = {};
    for (const a of AGENTS) {
      listed[folder][a] = rows.filter((r) => r.agent === a && r.kind === 'user' && r.shape !== 'empty' && !r.archived && !marked.has(r.key)
        && now - r.updatedAt < ARCHIVE_DAYS * 86400e3 && listsIn[a](r.folder, folder)).length;
    }
  }
  const manifest = {
    format: FORMAT, home: o.out, folders, seed: o.seed, counts: Object.fromEntries(AGENTS.map((a) => [a, agents[a].conversations])), shapes: byShape, listed,
    seconds: 0, generator: 'test/corpus/generate.js', now, nowIso: new Date(now).toISOString(),
    args: { claude: o.claude, codex: o.codex, opencode: o.opencode, mix: o.mix, folders: o.folders, others: o.others, inFolders: o.inFolders, days: o.days, size: o.size, lists: o.lists },
    others,
    env: { HOME: '.', CODEX_HOME: '.codex', XDG_DATA_HOME: '.local/share', AGENT_WORK_PLAN_HOME: '.agent-work-plan', AGENT_TOWER_CHAT_HOME: '.agent-tower-chat' },
    userDataDir: '.config/Code',
    agents, lists: listInfo,
  };
  lists.put(path.join(o.out, 'conversations.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + '\n', now);
  manifest.seconds = seconds(started);
  lists.put(path.join(o.out, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n', now);
  const mb = (b) => `${Math.round(b / 1048576)} MB`;
  console.log(`corpus in ${o.out}: Claude Code ${agents.claude.conversations} (+${agents.claude.children}) in ${mb(agents.claude.bytes)}, Codex ${agents.codex.conversations} `
    + `(+${agents.codex.children}) in ${mb(agents.codex.bytes)}, OpenCode ${agents.opencode.conversations} (+${agents.opencode.children}) in ${mb(agents.opencode.bytes)}; `
    + `${manifest.seconds} s`);
  return manifest;
}

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(`generate.js: ${e.message}`); process.exitCode = 1; }
}

module.exports = { main, parseArgs, trustRecord, DEFAULTS, ARCHIVE_DAYS };
