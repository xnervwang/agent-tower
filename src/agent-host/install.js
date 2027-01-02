// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Copies the host's scripts and everything they load out of the extension's folder, which VS Code removes when the
 * extension is updated or uninstalled while a host still runs from it. The copy goes to <version>-<hash>/ under
 * dirs.js's host folder (run/<machine>/host), with the extension's own layout, where <hash> is taken from the files: a
 * build that keeps the version number but changes a file gets a folder of its own, and a host never runs a mix of two
 * builds. A copy is made in a temporary folder and renamed into place, so a host never starts from a half-written one.
 * A copy that lost files since (a removal that stopped part way) is not one: install() puts a whole one in its place,
 * or, where the broken one cannot be moved, beside it under <version>.<random>-<hash>/ (COPY_NAME).
 *
 * Its MANIFEST.json is { version, hash, files, takes }: `takes` what a host of this build takes on from the host that
 * hands over to it (handoff.js TAKES), which that host reads before it leaves anything to this build (handoff.js
 * takesOf()).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

/* What the host loads, relative to the extension's root: test/parts/ checks that a copy of these alone starts. */
const COPIED = Object.freeze([
  'package.json',
  'src/agent-host',
  'src/engines',
  /* Which engines a listing asks (main.js makeBackend). */
  'src/list-wanted.js',
  /* Which of two builds is newer (handoff.js, and the work plan plugin's copy). */
  'src/build-order.js',
  /* The build id the Antigravity copy of the work plan plugin names its build by (src/engines/antigravity/plugin.js). */
  'src/build-id.js',
  'src/files.js',
  'src/folders.js',
  /* The reads of other processes' command lines and environments, in a child process with a time limit, which the
     engines' scans of /proc go through. */
  'src/proc-scan.js',
  'src/proc-scan-child.js',
  'src/notice-time.js',
  'src/token-mode.js',
  /* Whether a conversation took a message handed to it (host.js hand). */
  'src/delivery-receipt.js',
  /* The scheduled tasks' core, files and times (schedules.js), which the windows require too. */
  'src/schedules',
  /* The extensions Agent Tower replaces, whose copies of the work plan plugin no extension keeps
     (src/engines/codex/plugin-strays.js kept), and the list of names it requires. */
  'src/old-extensions.js',
  'src/dependents.js',
  'chat/src/opencode',
  /* The Antigravity engine (src/engines/antigravity), which runs on OpenCode's transport and event mapper above. */
  'chat/src/antigravity',
  'chat/src/workplan',
  'chat/src/shared',
  'chat/src/paths.js',
  'chat/src/brand.js',
  'chat/src/notices.js',
  /* The first line of a message a wake-up or a scheduled task sends, which the host's readers of messages leave out of
     the user's. */
  'chat/src/timer-line.js',
  'chat/src/host/source-id.js',
  /* A record's history without the events that come while it is read (host.js makeRecord). */
  'chat/src/host/history-from.js',
  /* Whose turn a record's events show (host.js makeRecord), and the chat page's reading of a message it uses. */
  'chat/src/host/turn-owner.js',
  /* Whether an agent's program is on this machine, as the windows decide it (module-api.js programHere, before a
     supervisor's new conversation). */
  'chat/src/host/new-engine.js',
  /* Whether a record's turn answered with quiet replies only (host.js noteState). */
  'chat/src/host/quiet-turn.js',
  'chat/src/ui/view-model.js',
  /* The names the Claude Code panel gives tools, which view-model.js requires. */
  'chat/media/claude-tool-names.js',
  /* The host's modules (modules.js): the supervisors and the messages between conversations. */
  'src/supervisors',
  /* The reason a conversation cannot be a supervisor, which a move of conversations to it is refused with
     (src/supervisors/window.js, host-supervisors.js). */
  'chat/src/host/supervises-with.js',
  /* The supervisor's gold crown icon the Supervisor panel draws (src/supervisors/view.js). */
  'chat/src/host/logo.js',
  /* The Supervisor panel's question before it leads a conversation (src/supervisors/view.js), which keeps long text to
     what fits on the screen and opens the whole of it in a read-only tab, and the tab grouping that tab reads. */
  'src/long-dialog.js',
  /* Undo, Redo and Select All of the right-click menu of a page's boxes, which chat/src/host/codex-settings-panel.js
     requires. */
  'src/edit-menu.js',
  'chat/src/host/open-content.js',
  'chat/src/host/diff-group.js',
  /* The overlap mark's icon and tip the Supervisor panel draws with the graph's (src/supervisors/view.js), and the
     words of that tip in the user's language (src/supervisors/overlap-text.js). */
  'chat/media/graph-cards.js',
  'src/conversations-text.js',
  'src/l10n/conversations.zh-cn.js',
  'src/l10n/supervisor-overlap.zh-cn.js',
  'src/source-ids.js',
  'src/sources.js',
  'src/title-marks.js',
  /* The title colors a Codex conversation's earlier ones take (src/engines/codex/earlier-colors.js). */
  'src/session-store.js',
  /* What a conversation registered as its own, which the host removes with a scheduled task's temporary conversation
     (temp-delete.js). */
  'src/resources.js',
  /* What the supervisors' relay requires to refuse a message for a temporary conversation whose tab closed, and the
     words it names a conversation with no title by. */
  'src/temp-words.js',
  'src/untitled-name.js',
  /* Whether the work plan runs in Codex, and in Antigravity, for those sources' 'supervise' (checks.js). */
  'src/codex-plan-on.js',
  'src/antigravity-plan-on.js',
  'src/envelope.js',
  'src/process-lines.js',
  'src/wait-reason.js',
  'src/messages.js',
  'src/message-line.js',
  'src/supervisor-line.js',
  'src/confirm-request.js',
  'src/attention.js',
  'chat/src/host/messages.js',
  /* The newest records of a conversation's transcript, which messages.js reads to confirm a request from a
     conversation the host does not run. */
  'chat/src/host/record-tail.js',
  'chat/src/host/supervise.js',
  'chat/src/host/shell-calls.js',
  /* What opencode-ends.js runs for the notices of OpenCode's detached commands, beside detached.js below: the follower
     of their ends and the gates of the turns it starts. */
  'chat/src/host/detached-ends.js',
  'chat/src/host/idle-turns.js',
  'chat/src/host/approved-calls.js',
  'chat/src/host/claude-data.js',
  'chat/src/host/engine-source.js',
  /* What engine-source.js requires for what Stop... on a row stops. */
  'chat/src/host/conversation-stop.js',
  /* What engine-source.js requires for a row's count of the background work it runs. */
  'chat/src/host/background-count.js',
  /* What engine-source.js requires for Claude Code's crossSessionInbound. */
  'chat/src/host/peer-inbound.js',
  /* What engine-source.js and module-api.js require for a rename's record of who set the title. */
  'chat/src/host/rename-record.js',
  'chat/src/host/title-record.js',
  /* The model file a Codex conversation's change gets while no window shows it (host-model-change.js). */
  'chat/src/host/model-file.js',
  /* What module-api.js requires to refuse a Claude Code conversation's model change while its pick would not stay with it. */
  'chat/src/host/set-model.js',
  /* What host-supervisors.js requires to check the model and effort a supervisor's new conversation starts with. */
  'chat/src/host/open-choice.js',
  /* What engine-source.js and module-api.js require for the Codex conversations not open in a window, and what
     engine-source.js requires for their title records. */
  'chat/src/host/codex-listed.js',
  'chat/src/host/codex-titles.js',
  /* What engine-source.js requires for the title records of Claude Code's and Antigravity's conversations. */
  'chat/src/host/claude-titles.js',
  'chat/src/host/antigravity-titles.js',
  /* What engine-source.js requires to delete a deleted Codex conversation's long pastes. */
  'chat/src/host/codex-files.js',
  /* What engine-source.js requires for a Codex account's links. */
  'chat/src/host/codex-commands.js',
  'chat/src/host/codex-settings-panel.js',
  /* What codex-commands.js requires to word a request that found no background process. */
  'chat/src/host/background.js',
  /* The addresses its page loads its files from, which codex-settings-panel.js requires. */
  'src/page-mark.js',
  'chat/media/codex-settings.js',
  /* What the OpenCode engine requires to stop the commands a conversation left running (agent-stop.js stopSession). */
  'chat/src/host/agent-stop.js',
  /* What the OpenCode engine requires to give a long conversation's history a page at a time (history()). */
  'chat/src/host/turn-pages.js',
  'chat/src/host/agent-map.js',
  'chat/src/host/plan-asks.js',
  'chat/src/host/detached.js',
  /* The latest reply file beside each plan, which the host writes too (host-replies.js), and the Codex engine for a
     conversation no window has open (src/engines/codex/reply-unopened.js); it reads messages with
     chat/src/ui/view-model.js, listed above. */
  'chat/src/host/reply-file.js',
  /* Agent Tower's side of the work plan in Claude Code, whose injections.js (the work plan's share of a conversation's
     context) the host loads beside the Claude engine; its index.js names the Node launcher the plugin's hooks start. */
  'chat/src/claude-workplan',
  'src/node-launcher.js',
]);
const MANIFEST = 'MANIFEST.json';
/* The name of a copy's folder, with the build it is of: <version>-<hash>, or <version>.<8 hex>-<hash> for one made
   beside a broken copy that could not be moved (install()). A pre-release version has a hyphen of its own
   (2.0.0-beta.1); the build is the 12 hex digits after the last one. main.js reads its own build from it and removes
   the copies it does not run from by it. */
const COPY_NAME = /^[0-9A-Za-z._-]+-([0-9a-f]{12})$/;

/* The files under `root` that COPIED names, as paths relative to it with forward slashes, sorted. */
function filesOf(root) {
  const out = [];
  const walk = (rel) => {
    const abs = path.join(root, rel);
    let st;
    try { st = fs.statSync(abs); } catch (_) { return; }
    if (st.isDirectory()) {
      for (const n of fs.readdirSync(abs).sort()) if (n !== 'node_modules' && n !== 'test') walk(`${rel}/${n}`);
    } else if (st.isFile() && /\.(js|json)$/.test(rel)) out.push(rel);
  };
  for (const c of COPIED) walk(c);
  return out.sort();
}

/* A file's bytes for the build's hash. VS Code writes __metadata (when and how it installed the extension) into the
   package.json it installs; that is left out, so one package installed twice, or in two editors, is one build. */
function hashed(root, f) {
  const bytes = fs.readFileSync(path.join(root, f));
  if (f !== 'package.json') return bytes;
  try {
    const pkg = JSON.parse(bytes.toString('utf8'));
    if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) return bytes;
    const { __metadata, ...rest } = pkg;
    return Buffer.from(JSON.stringify(rest), 'utf8');
  } catch (_) { return bytes; }
}

function hashOf(root, files) {
  const h = crypto.createHash('sha256');
  for (const f of files) h.update(`${f}\0`).update(hashed(root, f)).update('\0');
  return h.digest('hex').slice(0, 12);
}

/* The build of the extension at `root`: the hash its copy is named after. */
function buildOf(root = path.join(__dirname, '..', '..')) {
  return hashOf(root, filesOf(root));
}

/* Whether `dir` is a whole copy of build `hash`, whose files are `files`: its manifest names that build, and every one of
   the files is there. A removal that stopped part way may leave the manifest and main.js and not the rest. */
function whole(dir, hash, files) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), 'utf8'));
    if (!m || m.hash !== hash) return false;
    for (const f of files) if (!fs.statSync(path.join(dir, ...f.split('/'))).isFile()) return false;
    return fs.statSync(path.join(dir, 'src', 'agent-host', 'main.js')).isFile();
  } catch (_) { return false; }
}

/* Whether `dir` is a whole copy of build `build` by its own manifest: the manifest names that build, and every file it
   lists is there, main.js among them, as whole() judges a copy of this extension's build. For a copy of another build,
   whose files only its manifest knows: the claimed build's (handoff.js claimedMain(), takesOf()). A manifest that lists
   a path out of the copy is not one install() wrote, and the copy is not taken; the launchers (launcher.js,
   launcher-win.js) judge a copy the same way before they start it. */
function wholeCopy(dir, build) {
  let m = null;
  try { m = JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), 'utf8')); } catch (_) { return false; }
  if (!m || typeof m.hash !== 'string' || !m.hash || (build && m.hash !== build) || !Array.isArray(m.files)) return false;
  const files = m.files.map(String);
  if (files.some((f) => !f || f.startsWith('/') || f.includes('..'))) return false;
  return whole(dir, m.hash, files);
}

/* On Windows a program that scans new files, as an antivirus does, can hold one of the temporary folder's files for a
   moment, and the folder's move into place is refused (EPERM, EACCES, EBUSY), as files.js renameOver() finds for a
   file. While nothing is at `to` yet the move is tried again, over about a fifth of a second; with a folder there, the
   refusal is that folder's, and install() goes on as for one in the way. */
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']);
const MOVE_WAITS_MS = [10, 20, 40, 60, 80];
function moveIn(from, to, { platform = process.platform, rename = (a, b) => fs.renameSync(a, b), wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms) } = {}) {
  for (let i = 0; ; i++) {
    try { rename(from, to); return; } catch (e) {
      if (platform !== 'win32' || !e || !BUSY.has(e.code) || i >= MOVE_WAITS_MS.length || fs.existsSync(to)) throw e;
      wait(MOVE_WAITS_MS[i]);
    }
  }
}

const removeAll = (p) => { try { fs.rmSync(p, { recursive: true, force: true }); } catch (_) { /* in use; main.js removes a folder left aside */ } };
const random = () => crypto.randomBytes(4).toString('hex');

/*
 * Makes the copy for the extension at `root` under `hostDir` (dirs.js host) unless a whole one is there already.
 * Returns { dir, main, build }, `main` being the copy's main.js and `build` its hash.
 *
 * The copy goes to <version>-<hash>. A folder there that is not a whole copy (whole()), as a removal that stopped part
 * way leaves one, is replaced: moved aside to <version>-<hash>.stale-<random> and removed once the new copy is in its
 * place. Windows refuses to move a folder while a file in it is open (EPERM, EBUSY); the new copy then goes beside it,
 * to <version>.<random>-<hash>, which the next calls return while the broken folder stays, and a host that runs from
 * either removes the other (main.js). Of two windows making the same copy at once, each looks again before it moves a
 * folder aside, and keeps the other's whole copy when it finds one in place. The temporary folder's move into place is
 * tried again for a moment on Windows while a scanner holds one of its files (moveIn()).
 */
function install({ root = path.join(__dirname, '..', '..'), hostDir, version } = {}) {
  let v = version;
  if (!v) { try { v = String(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version || '0'); } catch (_) { v = '0'; } }
  const files = filesOf(root);
  const hash = hashOf(root, files);
  const name = v.replace(/[^A-Za-z0-9._-]/g, '_');
  const dir = path.join(hostDir, `${name}-${hash}`);
  const isWhole = (at) => whole(at, hash, files);
  const copyAt = (at) => ({ dir: at, main: path.join(at, 'src', 'agent-host', 'main.js'), build: hash });
  /* A copy found whole is marked as just used: a host that tidies keeps a copy changed in the last few minutes (main.js
     prune()), so that it does not take this one away before the window that asked for it has claimed it. */
  const used = (at) => { try { const t = new Date(); fs.utimesSync(at, t, t); } catch (_) { /* judged by the age it had */ } return copyAt(at); };
  if (isWhole(dir)) return used(dir);
  /* A whole copy made beside a broken one that could not be moved. */
  let names = [];
  try { names = fs.readdirSync(hostDir).sort(); } catch (_) { names = []; }
  const beside = names.find((n) => n.startsWith(`${name}.`) && /^[0-9a-f]{8}$/.test(n.slice(name.length + 1, -(hash.length + 1)))
    && n.endsWith(`-${hash}`) && isWhole(path.join(hostDir, n)));
  if (beside) return used(path.join(hostDir, beside));

  fs.mkdirSync(hostDir, { recursive: true, mode: 0o700 });
  const part = `${dir}.${process.pid}.${random()}.tmp`;
  try {
    for (const f of files) {
      const to = path.join(part, ...f.split('/'));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(path.join(root, f), to);
    }
    fs.writeFileSync(path.join(part, MANIFEST), JSON.stringify({ version: v, hash, files, takes: require('./handoff').TAKES }, null, 1));
  } catch (e) { removeAll(part); throw e; }
  try { moveIn(part, dir); return copyAt(dir); } catch (_) { /* a folder is in the way */ }
  /* Another window made the same copy first. */
  if (isWhole(dir)) { removeAll(part); return used(dir); }
  /* A broken copy: moved aside, unless another window has just moved it (ENOENT), and replaced. */
  const aside = `${dir}.stale-${random()}`;
  let moved = false;
  let stuck = false;
  try { fs.renameSync(dir, aside); moved = true; } catch (e) { stuck = !e || e.code !== 'ENOENT'; }
  if (!stuck) {
    let placed = false;
    try { moveIn(part, dir); placed = true; } catch (_) { placed = false; }
    if (moved) removeAll(aside);
    if (placed) return copyAt(dir);
    /* Another window put its copy in place between the two moves. */
    if (isWhole(dir)) { removeAll(part); return copyAt(dir); }
  }
  /* The broken copy stays where it is (on Windows, a file in it is open): this one goes beside it. */
  const other = path.join(hostDir, `${name}.${random()}-${hash}`);
  try { moveIn(part, other); } catch (e) { removeAll(part); throw e; }
  return copyAt(other);
}

module.exports = { install, filesOf, buildOf, wholeCopy, moveIn, COPIED, MANIFEST, COPY_NAME };
