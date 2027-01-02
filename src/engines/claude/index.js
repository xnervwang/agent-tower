// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine (src/engines/contract.js): conversations driven through the claude program over its
 * stream-json input and output (conversation.js), listed and replayed from Claude Code's own transcripts
 * (sessions.js).
 *
 * listSessions({ folders }) lists, for each folder, every transcript written there or in the worktrees Claude Code
 * makes in it, not in the folders below it (sessions.js folderProjects): the project folders named after the folder and
 * after its real path are read, and a transcript whose cwd is in neither does not count. A row found under the real
 * path is given the cwd in the form of the folder asked for, so that the folder's list keeps it. Without folders the
 * list holds the LIST_MAX transcripts written most recently in any project folder. A transcript is read again only when
 * its size or modification time changed, and what was read of each is kept in the engine's folder for the machine
 * (sessions.js setListFolder, list-store.js), so that the engine started again, as the conversation host is at each of
 * its starts, reads only the transcripts that changed meanwhile. What each projects folder holds is kept by watching
 * it (transcript-index.js, transcript-watch.js; the watch a window gives, ctx.watchFolder, else Node's), so that the
 * list without folders and the copies a conversation has in other project folders are not read from every project
 * folder at each listing; where the folder cannot be watched they are, as before. A folder's list reads that folder's
 * own project folders each time, which are few. A conversation the engine runs reports its own status and times. In
 * a folder's list, `claude -p` runs and `claude --bg` sessions are rows of `kind` 'background' (sessions.js
 * listKindOf), counted apart from the user's, so that the session list shows them only when it is set to; the list
 * without folders, which
 * the conversation host's modules read, leaves them out, and no list has Claude Code's daemon sessions. A `claude --bg`
 * session one of this engine's conversations started has that conversation as its `parentId` (startersBySession). The
 * program writes the conversations of a chat page the way it writes a `claude -p` run, so a conversation a message was
 * sent in from here, or a copy made here, is kept in a file of the engine's folder for the machine (sent-ids.js) and
 * listed as the user's all the same. A file under a project folder that cannot be read as a transcript is left out of
 * the list and named in the log, once.
 *
 * Each channel's program keeps its conversations in its own Claude Code folder: CLAUDE_CONFIG_DIR from the extension's
 * environment with the channel's on top, else ~/.claude. The list, the transcripts and the processes are looked for in
 * every such folder. A conversation keeps the channel it runs on, which the engine keeps with its choices (choices.js),
 * so that channels added, removed or reordered later do not move it (channel-pin.js); it is opened on that channel
 * while the channel's folder has its transcript, else on the first channel whose folder has it.
 *
 * Claude Code writes a conversation's transcript with its first message. A conversation started here that has none yet
 * is kept in the engine's folder for the machine (src/engines/unsent-ids.js), so that its tab, restored after a reload,
 * is still this engine's and starts as a new conversation under the same id, folder and channel.
 *
 * `claude --resume` starts with the program's own model, effort and permission mode, not the ones the conversation last
 * ran with. Those chosen here (when it was created, in its chat page, or by a supervisor with keepSupervisorChoice), and
 * those its program first applied when nothing was chosen, are kept in the engine's folder for the machine (choices.js)
 * and passed each time the conversation starts again, whatever other conversations pick since. A model or effort never
 * kept here is the one Claude Code Plus kept for the conversation, if it did (choices.js plusChoice), else, for the
 * model, its transcript's last reply's; one it has none of is that of new conversations, which its page says
 * (chosenFor).
 *
 * A conversation is started again in the folder it is asked for, else the one its last message was written in, else
 * the one it began in, whichever of them exists: `claude --resume` finds a transcript by its id in any project folder.
 *
 * The replay (history.js) gives each turn's context share. The context window of a model is kept in the engine's folder
 * for the machine by model, as the program reports it: with each turn run here, and in its get_usage answer, which has
 * the window of each model the session used and which Claude Code's extension asks for as the program starts and after
 * each turn (account.js asks for it the same way), so that a conversation run elsewhere has its models' windows once
 * its program has started here. A replayed turn of that model gets it, and one of a model named with the [1m] mark, the
 * pick's included (conversation.js), a million; a conversation whose newest reply had none gets it once it is known
 * (conversation.js windowsChanged).
 *
 * A folder's list also has the conversations of the other working trees of its Git repository, the main one
 * and the linked ones wherever they are (worktrees.js), as the lists of the other agents have them. A row has the Git
 * branch its conversation's last message was written on (`branch`), and, listed for a folder, the name of the Claude
 * Code worktree of that folder it runs in (`worktree`, sessions.js worktreeOf), or of the other working tree it is in.
 * The row of a conversation whose program this engine runs now has `live` true, whether a window shows it or not; in
 * the conversation host one that no window shows stops its program once it has had nothing to do for a while
 * (conversation.js setShown), and its row then has no `live`.
 *
 * A conversation another process has open is not renamed, deleted or copied here; renaming one the engine runs goes
 * through its program. Its list row says where in `elsewhere` (sessions.js openProcesses and placeOf): a terminal,
 * Claude Code's panel, Claude Desktop, a `claude --bg` session, a claude process another window of this extension
 * drives, as the engine's processes file names it, or one the Agent Tower background process runs, which its own state
 * files name (tower-host.js), while no window that uses it shows the conversation. While a turn runs in such a process
 * its row's status is 'working', and while the process waits for the user (a permission prompt, a question, a dialog) 'waiting', with `waitingFor`
 * when its record says what for (sessions.js turnOf). A row of a conversation no program of this engine runs has
 * `leftRunning`, { detached, workers, sessions }, and `hover` lines while the commands it left detached, the
 * `claude -p` workers or the `claude --bg` sessions it started still run (leftOf). A conversation opened here keeps
 * the last activity of its transcript (`lastActiveAt`) until a message is sent or answered. A copy (forkSession) is a
 * new conversation with its own id and a transcript of its own, written as Claude Code's panel writes one when it forks (fork.js): it holds the
 * conversation as it was when it was made, up to its last message or to where a rewind no message has followed yet went
 * back to, with the file checkpoints of those messages, and its program resumes it as any other's; the original is not
 * touched. forkBefore makes one from before a typed message. A rewind (rewindStage, rewindCommit) takes back what Claude
 * Code's panel offers: the files, through the program's checkpoints of them (rewind.js), and the conversation, as a copy
 * from before the message that takes the original's place; a rewind that names no mode takes the conversation itself
 * back, its files staying. A copy rewinds its own files, from its own checkpoints, which hold only what its messages
 * changed.
 *
 * A model picked in a chat page becomes Claude Code's own default, the same as a pick in the model menu of Claude
 * Code's panel. setModel writes it to the user's settings.json in the Claude Code folder of the conversation's channel,
 * where that panel writes it too, so conversations started afterwards use it. A supervisor's change is not written
 * there. A conversation with nothing chosen for it keeps the model and effort that its program first reports applying
 * (choices.js keepShown), the program's own effort ('') when it reports none; a pick is kept for its conversation too. An effort picked in a chat page is kept for its
 * conversation, and becomes Claude Code's own default for the conversations started afterwards as a level picked in
 * the panel does: the conversation's program saves it for the model it runs on (conversation.js saveEffortDefault),
 * except Max, which Claude Code does not save, and a supervisor's change (`o.forNew` false), which is the
 * conversation's alone. A `/model` message the user sends sets the conversation's model from then on, and the default
 * for conversations started afterwards, as Claude Code's own /model does. While the window's settings fix the model
 * or the effort of new conversations (claudeSettings() newModel, newEffort; src/engines/start-choice.js), a pick, a
 * `/model` message and a level picked in a chat page are the conversation's alone, and that user setting is left as it
 * is.
 *
 * A row's lastReplyAt is the end of the conversation's last turn: while a turn runs here, the transcript's last reply
 * and the replies of the turn so far do not count (sessions.js summarize), so a row is not unread before its turn
 * ends; nor does a turn that ended with a quiet reply, a dash or [[quiet]], which the page hides (quiet-reply.js), in
 * the transcript or in a conversation open here (conversation.js lastReplyAt). `processes` counts the processes that
 * have the conversation open, this engine's own among them, when that is more than one, and `procs` lists each of them, oldest first, with its pid, when it started, where it runs and
 * whether it is idle (sessions.js processRow; idleProcess, ownIdle), for the supervisors, which stop one of them with
 * stopProcess() (process-stop.js). Where the conversation host runs the engine, its own process is in the window the
 * host says shows the conversation (setShownIn). The Claude Code folders' sessions folders are watched (sessions.js
 * watchOpen): when the processes in them change, the list is read again, and each conversation open here that runs
 * no turn gets the turns another process added to its transcript (conversation.js catchUp).
 *
 * The figures under each reply of a turn run here are kept in the engine's folder for the machine, a file per
 * conversation (reply-figures.js), and a conversation's history shows them again (conversation.js).
 *
 * Deleting a conversation deletes its transcript in every project folder of every Claude Code folder, a conversation
 * continued from another folder having a copy in each, and what Claude Code keeps for it besides (its file checkpoints,
 * session environment, debug log and todo lists), the work plan's files for it (sessions.js planFilesOf), its
 * scratch session folders (deletion.js) and its reply figures; describeDeletion() says what that is, for the
 * confirmation, and names the `claude --bg` sessions it started, which are conversations of their own and stay. A
 * temporary conversation is deleted the same way once Agent Tower asks (deleteTemporary, temporary.js). Whether Claude
 * Code trusts a conversation's folder, and marking it trusted when a page asks, are folderTrust() and trustFolder()
 * (trust.js), of the engine and of each conversation; in a folder it does not trust, a conversation's program reads the
 * user's settings alone (trust.js startOf()).
 *
 * In the conversation host, the runner of each program that has answered initialize keeps a checkpoint of it while it
 * runs, { engine: 'claude', sessionId, live: LIVE_RUNNING, cut, open, mark, state } (conversation.js saveLive()), so
 * that a host that stops without handing over, killed or failed, leaves the program for the next one: `cut` the byte
 * its output was read to, `mark` where the host's journal of the conversation stood then (ctx.journalMark). A
 * conversation host that hands over calls suspend(): each program that has answered initialize and has something
 * going (a turn, messages, a prompt open, work in the background, a prompt it scheduled) is left as it runs for the next
 * host (conversation.js leaveRunning()), its input open and its runner kept with the checkpoint
 * { engine: 'claude', sessionId, live: LIVE_FORMAT, cut, open, mark, state }; one still starting or whose input is
 * closed already and that runs a turn, or has messages it was sent and has not started on, is left to finish them, its
 * input closed, with the checkpoint { engine: 'claude', sessionId, finishing: true }; the send() of each message a
 * program kept has resolves with nothing; the other programs stop, and the engine lets go of the rest of what it runs,
 * as dispose() does, without disposing the conversations, whose unsent() then lists what each never wrote, its send()
 * unresolved. The next host offers those runners to adopt(), which opens the conversation of each one left as it runs,
 * by a checkpoint of either format, and has it take the program on (conversation.js takeOver()), giving those
 * conversations back to the host, each with its checkpoint's mark as `resumesAt` when it has one: the host cuts its
 * journal of the conversation there, and once its start() has the conversations go on (goOn()) each tells again what
 * its program said after `cut`, which after a hand-over is nothing the host had heard, and after a host that stopped
 * without handing over is what that host heard after its last checkpoint. The log says which of the two it was, as the
 * runner says it (handedOver). adopt() lets each one kept finishing run to its end, reading none of its output: that
 * conversation opens there from its transcript, the turn that program runs shown running and what it writes to the
 * transcript given as it comes until it exits (conversation.js history(), left-turn.js), and a message sent to it waits
 * for that program to exit; so does one whose checkpoint is of a format this build does not know, a later build's, its
 * input closed. adopt() stops a runner kept otherwise.
 *
 * The models a program offers come with its answer to initialize, so they are known once a conversation of that channel
 * has started; they are kept in the engine's folder for the machine for the next time. Before that the list has the
 * program's aliases (default, opus, sonnet, haiku), marked as not known.
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');
const { pick } = require('../channels');
const pin = require('./channel-pin');
const { EngineError } = require('../contract');
const { createConversation, modelName, settingsMode, settingsModel, LIVE_FORMAT, LIVE_RUNNING } = require('./conversation');
const { modelRowOf, runsAuto } = require('./program-dialogs');
const { findProgram, programAndPlace, givenExtension, atStart, sessionNamed, pythonActivated, SESSION_ID, EFFORTS, MODES, startingMode, notInstalledError,
  processWrapperOf, processWrapperSettingOf, withProcessWrapper, missingStartPath } = require('./launch');
const { createPythonEnvironments } = require('./python-env');
const { withVersion, versionOf, statusLines } = require('./program');
const { createEditorTools } = require('./ide-tools');
const effortEnv = require('./effort-env');
const { PROVIDER } = require('./mapper');
const sessions = require('./sessions');
const deletion = require('./deletion');
const { baseModel, withMillionMark } = require('./history');
const { createUnsentIds } = require('../unsent-ids');
const { createProcesses, createLaunches, runningJob, jobSessionOf, descendsFrom } = require('./processes');
const { createTowerHost } = require('./tower-host');
const leftRunning = require('./left-running');
const { createSentIds } = require('./sent-ids');
const { createAccount } = require('./account');
const { createChoices, userSetting, userSettingOf, plusFolderOf } = require('./choices');
const { lastReplyModel } = require('./last-model');
const startChoice = require('../start-choice');
const { mergeOnce, profileStorageDirs } = require('../data-dir');
const { mergeEntries } = require('./data-merge');
const retention = require('./retention');
const { follow, unfollow } = require('./follow');
const { recordStopped } = require('./notices');
const temporary = require('./temporary');
const fork = require('./fork');
const trust = require('./trust');
const { createExtras } = require('./extras');
const replyFigures = require('./reply-figures');
const earlierLists = require('./earlier-lists');
const { createTrees } = require('./worktrees');
const transcriptIndex = require('./transcript-index');
const { nodeWatch } = require('./transcript-watch');

/* The most rows the list without folders has (listSessions). */
const LIST_MAX = 200;
/* LIST_READ_MS: how long one listing of folders reads transcripts it has not read before (inFolder). SLICE_MS: how
   long it reads at a stretch before the event loop turns. */
const LIST_READ_MS = 3000;
const SLICE_MS = 15;
/* How many times in one run the import answers null for a state database it cannot read, so that the session list asks
   again, before it answers without that database's archive and groups. */
const IMPORT_TRIES = 3;
/* How old a reading of what the conversations left running may be before a list asks for another (leftOf). */
const LEFT_ROW_MS = 60000;
/* How long before the record of a `claude --bg` job that names no session yet is read again. */
const JOB_RECHECK_MS = 10 * 60000;
const HOVER_MAX = 6;
const HOVER_LINE_MAX = 200;
/* How long a process that has a conversation open has to be idle before its row says so (idleProcess, ownIdle). The
   chat window test shortens it with AGENT_TOWER_CHAT_TEST_PROC_IDLE_MS, which is read only beside
   AGENT_TOWER_CHAT_TEST_CONTROL. */
const PROC_IDLE_MS = (() => {
  const n = process.env.AGENT_TOWER_CHAT_TEST_CONTROL ? Number(process.env.AGENT_TOWER_CHAT_TEST_PROC_IDLE_MS) : 0;
  return Number.isInteger(n) && n >= 1000 ? n : 2 * 60000;
})();
/* How old the reading of the machine's processes may be that tells whether an idle process has a Bash shell under it
   (shellsOf, idleProcess): half of PROC_IDLE_MS. Where thousands of processes run, one reading takes a tenth of a
   second, and each window's listing would take one. A process is asked about only once its transcript has not changed
   for PROC_IDLE_MS, and a Bash command starts with a tool call written there, so every shell that counts started
   before any reading taken since; one that has ended since keeps the process from being idle that much longer. */
const SHELLS_FRESH_MS = PROC_IDLE_MS / 2;
const MODELS_FILE = 'claude-models.json';
const OLDER_FILE = 'claude-titles-back.json';
/* The folder of the list's record of what it read of each transcript (sessions.js setListFolder). */
const LIST_DIR = 'claude-list';
const WINDOWS_FILE = 'claude-windows.json';
/* The window of a model named with the [1m] mark. */
const WINDOW_LONG = 1000000;
const LONG_MARK = /\[1m\]$/i;
/* The name a model's window is kept under: its baseModel(), with the [1m] mark when the name ends in one, the mark
   windowFor() goes by. A model and its [1m] version can have windows of their own (200,000 and a million), so one is
   not taken for the other's. */
const windowKey = (model) => { const base = baseModel(model); return base && LONG_MARK.test(String(model || '')) ? `${base}[1m]` : base; };
/* How many programs an earlier host left running adopt() takes on at once. Each sends this host its output again from
   its start, up to the 64 MB its runner keeps, a chunk at a time; while one waits for its runner the host reads
   another's. The host reads them all on its one thread, so past a few at once none is taken on sooner, and each one
   more keeps its runner and its pieces of output going meanwhile. */
const ADOPT_AT_ONCE = 4;
const ALIASES = Object.freeze([
  { value: 'default', displayName: 'Default', description: 'The model the program picks', supportsEffort: true },
  { value: 'opus', displayName: 'Opus', supportsEffort: true },
  { value: 'sonnet', displayName: 'Sonnet', supportsEffort: true },
  { value: 'haiku', displayName: 'Haiku', supportsEffort: false },
]);

/* `efforts`: the levels the model takes, as the conversation's Effort option offers them (conversation.js options()).
   `resolvedModel`: the model the program runs for the entry, as its initialize answer names it (its Default's).
   `promoListPrice`: the list price the program gives an entry offered for less, which the model menu strikes out.
   `overflow` and `disabled`, when the program sets them on an entry: the model menu puts an `overflow` entry inside its
   More models row, and does not count a `disabled` one among the rows it shows on each side of that row.
   `contextWindow`: the program's list names no window, so it is the one `windowOf(model)` gives for the entry, or for
   the model the entry resolves to (the engine's windowFor(): a window a program reported for it, a million for the [1m]
   mark), else 0, unknown: no window is guessed. */
function modelInfo(m, known, windowOf = null) {
  const value = String(m.value);
  const levels = Array.isArray(m.supportedEffortLevels) ? m.supportedEffortLevels.filter((e) => EFFORTS.includes(e)) : [];
  const windowFor = (name) => { try { return typeof windowOf === 'function' && name ? Number(windowOf(name)) || 0 : 0; } catch (_) { return 0; } };
  const window = Number(m.contextWindow) || windowFor(value) || windowFor(typeof m.resolvedModel === 'string' ? m.resolvedModel : '');
  return {
    id: `${PROVIDER}/${value}`, invokeId: value, name: String(m.displayName || value), vendor: 'Anthropic', providerId: PROVIDER,
    ...(m.description ? { description: String(m.description) } : {}),
    ...(typeof m.resolvedModel === 'string' && m.resolvedModel ? { resolvedModel: m.resolvedModel } : {}),
    ...((typeof m.promoListPrice === 'string' && m.promoListPrice.trim()) || Number.isFinite(m.promoListPrice) ? { promoListPrice: String(m.promoListPrice).trim() } : {}),
    ...(m.overflow === true ? { overflow: true } : {}),
    ...(m.disabled === true ? { disabled: true } : {}),
    ...(m.supportsEffort === false ? {} : { efforts: levels.length ? levels : EFFORTS.slice() }),
    contextWindow: window, maxOutputTokens: Number(m.maxOutputTokens) || 32000,
    supports: { tools: true, parallelTools: true, images: true, documents: true, temperature: false, promptCache: true,
      reasoning: m.supportsEffort ? 'effort' : m.supportsAdaptiveThinking ? 'always' : 'none' },
    known,
  };
}

function createEngine(ctx = {}) {
  const env = ctx.env || process.env;
  /* The window and the conversation host both name the engine at the start of each line it logs. */
  const log = (line) => { try { if (ctx.log) ctx.log(line); } catch (_) { /* not logged */ } };
  const ownChannels = () => (typeof ctx.channels === 'function' ? ctx.channels() : [{ name: 'Claude Code', program: '', args: [], env: {} }]);
  /* The process wrapper's first argument: the program the engine starts itself, that inside Claude Code's extension
     first (findProgram), looked for again when the window reports another folder of the extension or the one found is
     gone. */
  let bundled = null;
  const bundledNow = () => {
    const given = givenExtension(ctx);
    const key = given[0] || '';
    if (!bundled || bundled.key !== key || !bundled.file || !fs.existsSync(bundled.file)) bundled = { key, file: findProgram({ env, given }) };
    return bundled.file;
  };
  /* The channels, those that name no program started through Claude Code's process wrapper when one is set, as its
     panel starts them (launch.js withProcessWrapper). */
  const channels = () => {
    const wrapper = processWrapperOf(ctx);
    return wrapper ? withProcessWrapper(ownChannels(), wrapper, bundledNow(), processWrapperSettingOf(ctx)) : ownChannels();
  };
  const open = new Map();
  const listeners = new Set();
  /* The conversations runningElsewhere() last named a place for (holdsThere()). */
  const heldThere = new Set();
  const summaries = new Map();
  /* When the user last typed a message in each conversation open here, by conversation. */
  const typedAt = new WeakMap();
  /* When a message was first sent here in each conversation open here, by conversation. */
  const firstSentAt = new WeakMap();
  /* Where the conversation host runs the engine: the extension hosts of the windows that show each conversation open
     here, in the order they took it up, by conversation (setShownIn). */
  const shownIn = new WeakMap();
  /* And the last of them to show each one while its program ran: { pid, host, leftAt }, the program's pid, that window's
     extension host, which stays its process's window once no window shows it (ownProcess), and when it left, 0 while
     a window shows it. */
  const lastShown = new WeakMap();
  /* The clock of the processes' idle times (idleProcess, ownIdle); ctx.now for the checks. */
  const clock = typeof ctx.now === 'function' ? ctx.now : Date.now;
  /* The engine's own files are kept in its folder for the whole machine (ctx.dataDir, src/engines/data-dir.js), one
     record for every window, VS Code product and profile, in a window and in the conversation host alike. The
     storage folders of the profiles are merged into it once, the first time the engine starts with it: the files with
     an entry per conversation are merged one entry at a time (data-merge.js), and mergeOnce copies the rest before it
     returns. Without ctx.dataDir, as in the checks, the storage folder serves.
     ctx.storageDir is still used to read VS Code's own storage beside it: Claude Code Plus's choices (choices.js
     plusFolderOf) and the lists the replaced extensions kept (earlier-lists.js). */
  const dataDir = ctx.dataDir || ctx.storageDir || '';
  if (ctx.dataDir && ctx.storageDir) {
    const profiles = profileStorageDirs(ctx.storageDir);
    mergeEntries({ to: ctx.dataDir, from: profiles, log });
    mergeOnce({ to: ctx.dataDir, from: profiles, log });
  }
  sessions.setOlderFile(dataDir ? path.join(dataDir, OLDER_FILE) : '');
  sessions.setListFolder(dataDir ? path.join(dataDir, LIST_DIR) : '');
  const unsent = createUnsentIds({ dir: dataDir, log });
  const sent = createSentIds({ dir: dataDir, log });
  const choices = createChoices({ dir: dataDir, plus: plusFolderOf(ctx.storageDir || ''), log });
  const figures = replyFigures.create({ dir: dataDir ? path.join(dataDir, replyFigures.DIR) : '', log });
  /* The watchers of the sessions folders, by Claude Code folder. */
  const watchers = new Map();
  /* The Agent Tower background process of this machine, as its state files say (ctx.towerHost for the checks). */
  const towerHost = ctx.towerHost || createTowerHost();
  /* The claude processes this engine starts; a process an earlier window left finishing a turn is not "elsewhere": the
     conversation waits for it before it starts (processes.js). The background process's are told by its pids. */
  const processes = ctx.processes || createProcesses({ dir: dataDir, log, background: () => towerHost.pids() });
  /* The `claude --bg` sessions the conversations handed out here started, by job id (processes.js createLaunches). */
  const launches = createLaunches({ dir: dataDir, log });
  const trees = createTrees();
  /* What the projects folder of each Claude Code folder holds, by Claude Code folder (transcript-index.js), made at the
     first listing. ctx.transcriptIndex holds its timers and the type of its file system for the checks. */
  const indexOpts = ctx.transcriptIndex && typeof ctx.transcriptIndex === 'object' ? ctx.transcriptIndex : {};
  const watchFolder = typeof ctx.watchFolder === 'function' ? ctx.watchFolder : nodeWatch;
  const indexes = new Map();
  /* Once the engine is disposed or suspended, a listing still asked for reads the folders as before and watches nothing. */
  const NO_INDEX = Object.freeze({ ready: () => Promise.resolve(), live: () => false, all: () => [], copies: () => new Map(), touched() {}, dispose() {} });
  const indexOf = (h) => {
    if (listingOver) return NO_INDEX;
    let x = indexes.get(h.dir);
    if (!x) {
      /* A transcript changed: the list is read again, and a tab showing the history of a conversation held elsewhere
         reads it again too (heldThere). */
      x = transcriptIndex.createIndex({ root: sessions.projectsDir(h.env), watch: watchFolder, onChange: () => { changed({}); for (const id of heldThere) changed({ sessionId: id }); },
        log, skipped, ...indexOpts });
      indexes.set(h.dir, x);
    }
    return x;
  };
  /* A transcript the engine wrote or removed itself, for what the indexes keep. */
  const touchedFile = (file) => { for (const x of indexes.values()) x.touched(file); };
  let found = null;
  /* What each conversation left running outside its program: its end notices and its Detached sessions row (follow.js). */
  const followers = new Map();
  /* The engine's part of Account & usage (account.js). */
  const account =createAccount({ channels, env, extraRows: (id) => (followers.has(id) ? followers.get(id).rows() : []),
    onReport: (conv, session) => learnWindows(session.model_usage, conv) });
  /* The editor's tools the programs get, answered by a window (ide-tools.js). */
  const editor = createEditorTools({ log });
  /* The Python environments the windows found for their folders (python-env.js). */
  const python = createPythonEnvironments();
  /* Whether Claude Code trusts a conversation's folder, and marking it trusted when a page asks (trust.js). */
  const folders = trust.create({ env, channels, log, ...(ctx.trustSettleMs > 0 ? { settleMs: ctx.trustSettleMs } : {}) });
  /* The effort level CLAUDE_CODE_EFFORT_LEVEL fixes for a conversation's program, or '' (effort-env.js). */
  const fixedEffort = (channel, cwd) => effortEnv.fixedLevel(account.variable(effortEnv.VAR, { channel, cwd }));
  /* Session changes, the prompt cache, the program's dialogs and their writes, and auto mode's cards (extras.js); a
     plugin change is told to the programs of the conversations open here. */
  const extras = createExtras({ log, storageDir: dataDir, env, channels, program: () => ownProgram(), homeOf: (c) => sessions.homeOf({ ...env, ...(pick(channels(), c.channel()).env || {}) }), conversations: () => [...open.values()],
    trusted: (cwd, channel) => folders.trustedNow(cwd, channel) });
  /* Runs fn() with the channels and settings of the window conversation `c` is in, as the conversation host has them
     (ctx.inConversation): a change comes in the scope of the window that configured, and each conversation was started
     with its own window's. A window's own engine context, and an older host's, have no such function: fn() runs as it
     is there. */
  const inOwnWindow = (c, fn) => (typeof ctx.inConversation === 'function' ? ctx.inConversation(c.id, fn) : fn());
  /* How each window starts the program, as last logged, by the window's name (ctx.claudeSettings().windowName). */
  const windowStarts = new Map();
  /* Logs how the window whose scope this runs in starts the program, when that differs from what was last logged for
     that window's name: each channel's program (the one the engine finds when it names none), its arguments, the names
     of its variables (their values can hold keys), whether through Claude Code's process wrapper, and which of its
     paths is not there. A channel change comes in the scope of the window that configured, so the log tells which
     window brought which way of starting it. */
  const noteWindowStart = () => {
    let s = null;
    try { s = typeof ctx.claudeSettings === 'function' ? ctx.claudeSettings() : null; } catch (_) { s = null; }
    const name = s && typeof s.windowName === 'string' ? s.windowName.trim() : '';
    let said = '';
    try {
      said = channels().map((ch) => {
        const program = String((ch && ch.program) || '').trim();
        const vars = Object.keys((ch && ch.env) || {}).sort();
        const gone = missingStartPath(ch);
        return `channel "${ch.name}" runs ${program || `the program Agent Tower finds, now ${bundledNow() || 'none'}`} with ${JSON.stringify(Array.isArray(ch.args) ? ch.args : [])}`
          + (vars.length ? `, variables ${vars.join(', ')}` : '')
          + (ch.wrapper ? `, through the process wrapper of ${ch.wrapperSetting || processWrapperSettingOf(ctx)}` : '')
          + (gone ? `; ${gone} is not there` : '');
      }).join('; ');
    } catch (e) { said = `not known: ${e.message}`; }
    if (windowStarts.get(name) === said) return;
    windowStarts.set(name, said);
    log(`how ${name ? `window ${name}` : 'a window with no name'} starts the program: ${said || 'no channel'}`);
  };
  /* The channels or the process wrapper changed: an open conversation whose process its channel would now start
     otherwise lets it go (conversation.js launchChanged), its pages are given its options again, with the channels as
     they now are and the one it runs on (channelsChanged), and Account & usage reads how it signs in again, for those
     with no process running too (account.js launchesChanged). Each conversation is judged by its own window's settings
     (inOwnWindow()), not by those of the window that configured. */
  const relaunchOpen = () => {
    noteWindowStart();
    for (const c of open.values()) {
      try { if (typeof c.launchChanged === 'function' && inOwnWindow(c, () => c.launchChanged())) account.programChanged(c.id); } catch (_) { /* the next start uses the settings */ }
      try { if (typeof c.channelsChanged === 'function') inOwnWindow(c, () => c.channelsChanged()); } catch (_) { /* the pages keep the options they have */ }
    }
    account.launchesChanged();
  };
  if (typeof ctx.onDidChangeChannels === 'function') {
    try { ctx.onDidChangeChannels(() => relaunchOpen()); } catch (_) { /* no change events */ }
  }

  /* The Claude Code folders the channels use, each listed once with the names of its channels. */
  const homes = () => {
    const out = [];
    for (const ch of channels()) {
      const e = { ...env, ...(ch.env || {}) };
      const dir = sessions.homeOf(e);
      const h = out.find((x) => x.dir === dir);
      if (h) h.channels.push(ch.name);
      else out.push({ dir, env: e, channels: [ch.name] });
    }
    return out;
  };
  /* The transcript of an id and the folder it is in, or null. */
  const located = (id, cwd) => {
    for (const h of homes()) {
      const file = sessions.transcriptOf(id, { cwd, env: h.env });
      if (file) return { file, home: h };
    }
    return null;
  };
  const fileOf = (id, cwd) => { const l = located(id, cwd); return l ? l.file : ''; };
  /* The channel conversation `id`, found at `l` (located()), opens on (channel-pin.js openOn): the one it last ran on,
     kept for it, while the list has it and that channel's folder has the transcript; else the first channel of the
     folder it was found in. */
  const keptChannel = (id, l, cwd) => pin.openOn(channels(), choices.get(id).channel, l.home.channels,
    (ch) => !!sessions.transcriptOf(id, { cwd, env: { ...env, ...(ch.env || {}) } }));

  const changed = (info) => { for (const fn of [...listeners]) { try { fn(info); } catch (_) { /* its own */ } } };
  const ownPids = () => [...open.values()].map((c) => c.pid()).filter(Boolean);

  const modelsFile = dataDir ? path.join(dataDir, MODELS_FILE) : '';
  const readModels = () => { try { return JSON.parse(fs.readFileSync(modelsFile, 'utf8')); } catch (_) { return {}; } };
  /* The models each channel's program listed last as locked, which the account cannot use, kept marked `unavailable`
     after the others (keepModels), read from the file once and then kept here, since a conversation's window reads them
     with its other fields after each event (unavailableModels). */
  let lockedKept = null;
  const lockedOf = (channelName) => {
    if (!lockedKept) {
      lockedKept = new Map();
      for (const [name, list] of Object.entries(readModels())) if (Array.isArray(list)) lockedKept.set(name, list.filter((m) => m && m.unavailable === true));
    }
    return lockedKept.get(channelName) || [];
  };
  const offeredOf = (list) => (Array.isArray(list) ? list.filter((m) => m && m.unavailable !== true) : []);
  /* Maps each channel name to the account its program last listed models for (the `account` of its initialize answer,
     as JSON, or '' for none). listModels() returns it with each model (listedFor). A page's model list then keeps the
     row for a conversation's choice only while the list belongs to the account the choice was made under, as Claude
     Code's panel does (chat/src/host/claude-own-model-row.js). Only lists received since this engine started have an
     account here. */
  const listAccounts = new Map();
  /* Keeps the models a channel's program listed, followed by the locked ones (`locked`, its unavailable_models) marked
     `unavailable`, and the account it listed them for. Returns true when this changes what listModels() returns or
     which models the model menu draws as locked. */
  const keepModels = (channelName, models, locked = [], account) => {
    listAccounts.set(channelName, account === undefined ? '' : JSON.stringify(account));
    if (!modelsFile) return false;
    try {
      const all = readModels();
      const named = (m) => m && typeof m.value === 'string';
      const list = [...models.filter(named), ...(Array.isArray(locked) ? locked : []).filter(named).map((m) => ({ ...m, unavailable: true }))];
      const before = JSON.stringify(all[channelName] || null);
      all[channelName] = list;
      if (lockedKept) lockedKept.set(channelName, list.filter((m) => m.unavailable === true));
      if (before === JSON.stringify(list)) return false;
      fs.mkdirSync(path.dirname(modelsFile), { recursive: true });
      writeAtomic(modelsFile, JSON.stringify(all, null, 1));
      return channelName === pick(channels(), '').name;
    } catch (e) { log(`the models could not be kept: ${e.message}`); return false; }
  };

  /* The context window turns of each model reported, by windowKey(): a model and its [1m] version apart. */
  const windowsFile = dataDir ? path.join(dataDir, WINDOWS_FILE) : '';
  let windows = null;
  const readWindows = () => {
    if (windows) return windows;
    try { const d = JSON.parse(fs.readFileSync(windowsFile, 'utf8')); windows = d && typeof d === 'object' && !Array.isArray(d) ? d : {}; } catch (_) { windows = {}; }
    return windows;
  };
  /* The model conversation `c` runs on, as the window it reports is kept for: the model the program resolves the pick
     to (its initialize answer's resolvedModel), else the model, with the [1m] mark of the pick (pickedModel(), the one
     its settings start it with included), which the program's names leave out: when the model is the pick's, or the
     one the program resolves the pick to. */
  const ranOn = (c) => {
    let chosen = '', picked = '';
    try {
      chosen = modelName(c.getModel());
      picked = typeof c.pickedModel === 'function' ? String(c.pickedModel() || '') : chosen;
    } catch (_) { return ''; }
    const info = typeof c.programInfo === 'function' ? c.programInfo() : null;
    const list = info && Array.isArray(info.models) ? info.models : [];
    const m = list.find((x) => x && x.value === chosen) || list.find((x) => x && picked && x.value === picked);
    const name = (m && typeof m.resolvedModel === 'string' && m.resolvedModel) || chosen || picked;
    if (!(LONG_MARK.test(picked) || LONG_MARK.test(chosen)) || LONG_MARK.test(name)) return name;
    return m || baseModel(name) === baseModel(picked || chosen) ? `${name}[1m]` : name;
  };
  /* True when that changes what is kept. */
  const keepWindow = (model, size) => {
    const base = windowKey(model);
    if (!windowsFile || !base || !(size > 0) || readWindows()[base] === size) return false;
    windows = { ...readWindows(), [base]: size };
    try {
      fs.mkdirSync(path.dirname(windowsFile), { recursive: true });
      writeAtomic(windowsFile, JSON.stringify(windows));
    } catch (e) { log(`the context windows could not be kept: ${e.message}`); }
    return true;
  };
  /* Each conversation open here that showed its newest reply's context with no window gets it once it is known. The
     model list names each model by the window kept for it (modelInfo), so `from`, the conversation whose program
     reported the window, says its models changed: its pages list them again, the other tabs of the agent with them,
     and the window of the model a page is on reaches its ring (chat-panel.js loadModels). */
  const windowsLearned = (from = null) => {
    for (const c of open.values()) { try { if (typeof c.windowsChanged === 'function') c.windowsChanged(); } catch (_) { /* its next replay has it */ } }
    if (from && typeof from.emitOwn === 'function') { try { from.emitOwn({ type: 'modelsChanged' }); } catch (_) { /* its next list has it */ } }
  };
  /* A reply's figures handed over from a replay of conversation `c` with no window, with the one kept for its model,
     marked as the pick of `c` marks it (ranOn()), as windowFor() gives it to the usage event the page shows; a window
     taken from the [1m] mark of the pick is not kept, since no share is kept of a window that was not
     reported. */
  const withWindow = (f, c) => {
    if (!f || f.contextWindow > 0 || !f.model) return f;
    const w = Number(readWindows()[windowKey(c ? withMillionMark(f.model, ranOn(c)) : f.model)]);
    return w > 0 ? { ...f, contextWindow: w } : f;
  };
  /* The context window of a replayed turn's model: a million for one named with the [1m] mark, else the one kept for
     it (never its [1m] version's), else 0. */
  const windowFor = (model) => {
    if (LONG_MARK.test(String(model || ''))) return WINDOW_LONG;
    const w = Number(readWindows()[windowKey(model)]);
    return w > 0 ? w : 0;
  };
  /* Keeps the windows of the models a program's get_usage answer names (its session's model_usage). The program names
     them without the [1m] mark; the one conversation `c` runs on (ranOn()) gets the mark of its pick, as a replay
     marks its replies (history.js withMillionMark). */
  const learnWindows = (usage, c) => {
    if (!usage || typeof usage !== 'object') return;
    const on = c ? ranOn(c) : '';
    let changed = false;
    for (const [name, u] of Object.entries(usage)) if (u && typeof u === 'object' && keepWindow(withMillionMark(name, on), Number(u.contextWindow) || 0)) changed = true;
    if (changed) windowsLearned(c);
  };

  /* The extension folder the window reported when program() last looked for the program. */
  let foundWith = '';
  const program = async () => {
    /* Looked for again while none was found, so that one installed since is found, as the window looks before a new
       conversation (chat/src/host/agent-install.js); once it is gone, as VS Code removes an extension's older version,
       program and all; and when the window reports another folder of the extension. */
    const given = givenExtension(ctx);
    if (!found || (given[0] || '') !== foundWith || !fs.existsSync(found)) {
      foundWith = given[0] || '';
      found = findProgram({ env, given });
    }
    return found;
  };
  /* The program a conversation starts when its channel names none; when there is none, an error that says Claude Code
     is not installed (launch.js notInstalledError), in words that say where to set one. */
  const ownProgram = async () => {
    const p = await program();
    if (!p) { found = null; throw notInstalledError(); }
    return p;
  };
  /* A model as it is kept for a conversation: the program's own one as none, so that the next start leaves it to the
     program. */
  const keptModel = (m) => { const name = modelName(m); return name === 'default' ? '' : name; };
  const usable = (dir) => { try { return !!dir && fs.statSync(dir).isDirectory(); } catch (_) { return false; } };
  /* The folder a conversation with summary `s` starts in: the first of these that exists. */
  const folderFor = (asked, s) => [asked, s && s.cwd, s && s.startCwd].find(usable) || asked || (s && s.cwd) || process.cwd();
  /* The folder a conversation's program starts in to go on in its transcript `l.file`: the one that transcript's project
     folder is named after (sessions.js folderOfCopy), the folder asked for and those of its summary `s` tried first,
     since Claude Code resumes it from no other folder; else as folderFor() has it. */
  const startFolder = (l, asked, s) => (l && sessions.startFolderOf(l.file, { hints: [asked, s && s.cwd, s && s.startCwd] })) || folderFor(asked, s);

  /* Thinking as last switched in a conversation, which the ones made after it start with; else the window's
     (ctx.claudeSettings().thinkingLevel, 'off' or Claude Code's 'default_on'). */
  let thinkingLevel = '';
  const thinkingNow = () => {
    if (thinkingLevel) return thinkingLevel;
    try { const s = typeof ctx.claudeSettings === 'function' ? ctx.claudeSettings() : null; return s && s.thinkingLevel === 'off' ? 'off' : ''; } catch (_) { return ''; }
  };
  const make = (cwd, o) => {
    const c = createConversation({
      /* Each start names the program's session after the conversation and activates its folder's Python environment;
         the file checkpoints are on whatever the environment and the channel say (extras.js). */
      ctx: { ...ctx, env: atStart(ctx.env || env, (e) => extras.envOf(pythonActivated(sessionNamed(e, c.title), python.forFolder(cwd)))),
        channels: () => channels().map(extras.channelOf),
        /* The conversation judges its process by its own window's settings when it looks again on its own
           (conversation.js relaunchGo), and keeps it where the host knows no window for it (windowOfConversation
           gives ''); null stands for a host without the function. */
        inConversation: (id, fn) => (typeof ctx.inConversation === 'function' ? ctx.inConversation(id, fn) : fn()),
        windowOfConversation: (id) => (typeof ctx.windowOfConversation === 'function' ? ctx.windowOfConversation(id) : null),
        /* Where the conversation host's journal of the conversation stands, which each checkpoint of a program keeps
           (conversation.js saveLive()); null where no host keeps one. */
        journalMark: (id) => (typeof ctx.journalMark === 'function' ? ctx.journalMark(id) : null) }, cwd, sessionId: o.sessionId, unsent: o.unsent,
      ...extras.wire(() => c),
      model: o.model, effort: fixedEffort(o.channel, cwd) ? undefined : o.effort, channel: o.channel, permissionMode: o.permissionMode,
      /* The channel it runs on is kept with it, for the next time it opens (keptChannel). */
      onChannel: (name) => choices.set(c.id, { channel: name }),
      mcpServers: () => editor.serversFor(c),
      rewound: () => { const k = o.sessionId ? choices.get(o.sessionId) : null; return k && k.rewindAt && k.rewindBefore ? { at: k.rewindAt, before: k.rewindBefore } : null; },
      keepRewound: (r) => choices.set(c.id, { rewindAt: r ? r.at : '', rewindBefore: r ? r.before : '' }),
      program: ownProgram, ownPids, processes, onChange: () => changed({ sessionId: c.id }), onModels: (models, locked, listedFor) => keepModels(c.channel(), models, locked, listedFor),
      /* Its row's `live` follows whether its program runs; ctx.idleStopMs and ctx.relaunchSettleMs, for checks, shorten
         the idle stop and the wait after background work before a relaunch. A conversation let go of while its program
         ran is no longer kept once that program has exited (release()). */
      onProcess: () => { changed({ sessionId: c.id }); release(c); }, idleStopMs: ctx.idleStopMs, relaunchSettleMs: ctx.relaunchSettleMs,
      trust: () => folders.startOf(c),
      projectTrusted: () => folders.trustedNow(c.cwd, c.channel()),
      onApplied: (a) => {
        const effort = EFFORTS.includes(a.effort) ? a.effort : '';
        choices.keepShown(c.id, { model: keptModel(a.model), effort });
        /* A program that names no effort runs the conversation at its own, which is the conversation's own from then on
           ('' kept), so that it opens again at it with no line saying it has none (chosenFor). One that
           CLAUDE_CODE_EFFORT_LEVEL fixes is the program's and is not kept. */
        if (!effort && !fixedEffort(c.channel(), c.cwd) && !choices.get(c.id).has.effort) choices.set(c.id, { effort: '' });
      },
      /* A pick its program undid afterwards is taken back from the user settings (setModel). */
      onPickUndone: () => { const s = savedPicks.get(c); savedPicks.delete(c); if (s) s.undo(); },
      onModelCommand: (name, typed) => {
        choices.set(c.id, { model: keptModel(name) });
        if (!fixedNew().model) userDefault('model', (typed && typed !== 'default' ? typed : keptModel(name)) || undefined);
      },
      /* The level a `/effort` message left the conversation on is kept for it as one picked in the option is ('' for the
         program's own, after `/effort auto`); one CLAUDE_CODE_EFFORT_LEVEL fixes is the program's and is not kept. */
      onEffortCommand: (effort) => { if (!fixedEffort(c.channel(), c.cwd)) choices.set(c.id, { effort: EFFORTS.includes(effort) ? effort : '' }); },
      onMode: (m) => { if (choices.get(c.id).mode) choices.set(c.id, { mode: m }); },
      /* The conversation was let go for another window that took it over (handOver()): the background work that ended
         with its process is kept in the engine's folder for the machine, which the other window's follower reads (follow.js), unless the
         end notices are off. */
      onWorkStopped: (sid, work, pid) => {
        let s = null;
        try { s = typeof ctx.claudeSettings === 'function' ? ctx.claudeSettings() : null; } catch (_) { s = null; }
        if (s && s.detachedEndNotices === false) return;
        recordStopped({ dir: dataDir, session: sid, pid, work, window: s && typeof s.windowName === 'string' ? s.windowName : '' });
      },
      thinking: thinkingNow() || undefined, onThinking: (v) => { thinkingLevel = v; },
      figures: { of: () => figures.of([c.id]), keep: (f) => figures.keep(c.id, withWindow(f, c)) },
      windowOf: windowFor,
      /* The process of each `claude --bg` session it follows is kept with the launch, for the messages that session
         sends once its process has ended (processes.js createLaunches). */
      onJobProcess: (p) => launches.add(p.jobId, c.id, p),
      peerOf: (pid, start) => launches.peerOf(pid, start),
    });
    open.set(c.id, c);
    /* The mode the conversation is first shown in once nothing holds it back (its option no longer `pending`: picked,
       named by the window's settings, or said by its program after any decision on auto mode, startInAuto) is kept for
       it with the model and effort it was first shown with (choices.js keepShown), as Claude Code's panel keeps each
       conversation's mode: it opens in that mode again, its page naming it from the start, and its program starts in
       it. */
    let modeShown = false;
    c.on((ev) => {
      if (modeShown || !ev || ev.type !== 'options') return;
      const m = (Array.isArray(ev.options) ? ev.options : []).find((x) => x && x.id === 'mode');
      if (!m || m.pending === true || !MODES.includes(m.value)) return;
      modeShown = true;
      choices.keepShown(c.id, { mode: m.value });
    });
    /* The conversation host says which windows show the conversation, each by its extension host's pid, in the order
       they took it up (src/agent-host/host.js noteState); its row's own process is then in the last of them, and once
       none shows it, in the last that showed it while the same program ran. */
    c.setShownIn = (pids) => {
      const list = (Array.isArray(pids) ? pids : []).map(Number).filter((n) => Number.isInteger(n) && n > 1);
      const had = (shownIn.get(c) || []).length > 0;
      shownIn.set(c, list);
      const pid = list.length && c.running() ? Number(c.pid()) || 0 : 0;
      const was = lastShown.get(c);
      if (pid) lastShown.set(c, { pid, host: list[list.length - 1], leftAt: 0 });
      else if (!list.length && had && was) was.leftAt = clock();
    };
    extras.attach(c, { transcript: () => fileOf(c.id, c.cwd) });
    /* When the conversation last had a message: its transcript's last one (`o.since`), or a later one sent or answered
       here, a quiet reply too (conversation.js lastSaidAt). A host that opens the conversation without sending takes
       this for its last activity, not the moment it opened it; 0 for one with no message yet. */
    const since = Number(o.since) || 0;
    /* lastUserAt is when the user last typed a message (sessions.js notByUser): a message from another conversation, a
       notice or a hand-off counts only towards lastActiveAt. */
    let sentAt = Number(c.lastUserAt) || 0;
    typedAt.set(c, sentAt);
    Object.defineProperty(c, 'lastUserAt', { get: () => typedAt.get(c) || 0, set: (v) => { sentAt = Math.max(sentAt, Number(v) || 0); }, enumerable: true, configurable: true });
    Object.defineProperty(c, 'lastActiveAt', { get: () => Math.max(since, sentAt, Number(c.lastReplyAt) || 0, Number(c.lastSaidAt) || 0), enumerable: true, configurable: true });
    /* What is chosen for the conversation is kept for its next start. */
    const setModel = c.setModel, setOption = c.setOption, info = c.info, options = c.options, send = c.send;
    /* A new conversation is named after its first message, as conversation.js names it, before its program starts: its
       words, without the line that names a supervisor or a conversation that sent it (sessions.js wordsOf). */
    c.send = (text, extra) => {
      const t = typeof text === 'string' ? sessions.wordsOf(text).trim() : '';
      if (!c.title && t) c.title = t.split('\n')[0].slice(0, 80);
      if (!firstSentAt.has(c)) firstSentAt.set(c, Date.now());
      return send(text, extra);
    };
    /* The information box says whether the engine was checked with the program's version (program.js). */
    c.info = async () => withVersion(await info(), typeof c.programInfo === 'function' ? c.programInfo() : null);
    c.options = () => effortEnv.shown(options(), fixedEffort(c.channel(), c.cwd));
    /* A model picked in a chat page is written to the user settings (pickSaved()) before the program is asked to
       switch. It is taken back if the switch fails or if the program later undoes it (onPickUndone), as the panel takes
       back a pick its program refuses or undoes. Picking the same model again keeps the undo of the first pick. The
       model is also kept for this conversation (chosenFor). A supervisor's change
       (`how.forNew` false), and any pick while the window's settings fix the model of new conversations
       (fixedNew()), applies to this conversation only and leaves the settings alone; the panel has no such change. */
    c.setModel = async (m, how) => {
      const value = keptModel(m);
      const saves = !!modelName(m) && !(how && how.forNew === false) && !fixedNew().model;
      const undo = saves ? pickSaved(c, value) : null;
      try { await setModel(m); } catch (e) { if (undo) undo(); throw e; }
      if (!modelName(m)) return;
      const held = savedPicks.get(c);
      if (!saves) savedPicks.delete(c);
      else if (!held || held.value !== value) savedPicks.set(c, { value, undo });
      choices.set(c.id, { model: value });
    };
    /* `o` goes on as it is: { confirmed } with Bypass permissions (conversation.js). `o.forNew` false, a supervisor's
       change of the effort, is for this conversation alone and is not saved as the default; nor is any pick while the
       window's settings fix the effort of new conversations (fixedNew()). */
    c.setOption = async (id, value, o) => {
      /* A level CLAUDE_CODE_EFFORT_LEVEL fixes is the program's: a pick is neither passed nor kept. */
      if (id === 'effort' && fixedEffort(c.channel(), c.cwd)) { await setOption(id, ''); return; }
      await setOption(id, value, o);
      if (id === 'effort') {
        choices.set(c.id, { effort: value });
        if (!(o && o.forNew === false) && !fixedNew().effort && typeof c.saveEffortDefault === 'function') {
          await Promise.resolve().then(() => c.saveEffortDefault(value)).catch((e) => log(`the effort ${value} was not saved as the default: ${(e && e.message) || e}`));
        }
      } else if (id === 'mode') choices.set(c.id, { mode: value });
    };
    c.folderTrust = () => folders.engine.folderTrust(c.cwd, c.channel());
    c.trustFolder = () => folders.engine.trustFolder(c.cwd, c.channel());
    /* switchNow: the page's Switch now over messages that wait for a stale program; openHereAnyway: its Open here anyway
       over messages that wait while another process has the conversation open; stopInfo and stopAll: the session
       list's Stop... (conversation.js). */
    c.remoteCalls = [...new Set([...(Array.isArray(c.remoteCalls) ? c.remoteCalls : []), ...folders.callNames, 'switchNow', 'openHereAnyway', 'stopInfo', 'stopAll'])];
    /* The locked models its program lists (unavailable_models in its initialize answer). A Claude Code page's model
       menu draws them after the others. Until the program answers, these are the ones its channel's program listed
       last. */
    c.unavailableModels = () => {
      const info = typeof c.programInfo === 'function' ? c.programInfo() : null;
      const rows = info ? (Array.isArray(info.unavailable_models) ? info.unavailable_models : []) : lockedOf(c.channel());
      return rows.filter((m) => m && typeof m.value === 'string').map((m) => modelInfo(m, true));
    };
    /* modelSelection is the entry the page's model list marks as chosen (conversation.js), and savedModel is the one
       the settings name. unavailableModels are the models the account cannot use. pickHeldBy names the program run
       that holds the conversation's choice, and authStatus is the state of the program's sign-in command. */
    /* runsNow says whether the conversation's own program runs now (src/engines/contract.js), which its tab's icon and its
       row's show: the claude process, which leaves when the conversation has been idle a while and starts again with
       the next message. */
    c.runsNow = () => c.running();
    c.remoteFields = [...new Set([...(Array.isArray(c.remoteFields) ? c.remoteFields : []), 'modelSelection', 'savedModel', 'unavailableModels', 'pickHeldBy', 'authStatus', 'runsNow'])];
    /* A chat tab or the conversation host lets the conversation go with dispose(), which also drops the engine's own
       listeners. With no program of it left running it is no longer kept (release()); while its program finishes what
       it runs, a tab that opens it again gets the same object back from conversationOf(), with them attached again.
       An older object of an id opened again since leaves what the engine has of the newer one as it is. */
    const dispose = c.dispose;
    c.dispose = (o) => { c.letGo = true; if (keptOrNone(c)) account.closed(c.id); dispose(o); release(c); };
    attach(c, !o.sessionId || o.unsent === true);
    return c;
  };
  /* Whether `c` is the conversation kept for its id, or none is. */
  const keptOrNone = (c) => !open.has(c.id) || open.get(c.id) === c;
  /*
   * Conversation `c`, let go of (dispose()) and with no program of it running, is no longer kept: it leaves the
   * conversations open here, with its follower (follow.js unfollow()), its object in Account & usage
   * (account.js release()) and the programs to start again once their folder is trusted (trust.js forget()). The next
   * that opens its id gets a new one, made from its transcript and what is kept for it.
   * One whose program still runs (a turn it finishes, work being stopped) stays until that program exits (onProcess),
   * so that the engine's dispose() waits for it, the process is known as this engine's own, and a tab that opens it
   * meanwhile takes that program up again. Nothing is taken out for an object that is not the one kept for its id.
   */
  const release = (c) => {
    if (!c.letGo || c.running() || !keptOrNone(c)) return;
    open.delete(c.id);
    unfollow(c, { followers });
    account.release(c);
    folders.forget(c);
    extras.forget(c);
  };
  /* The engine's listeners on a conversation, and Account & usage's: `first` while no turn has started in it yet. */
  const attach = (c, first) => {
    /* The context window a turn reports is its model's, which the program names in its answer to initialize; a usage
       event outside any turn is a replayed one's (conversation.js windowsChanged). */
    let inTurn = c.status === 'working';
    c.on((ev) => {
      if (ev.type === 'turnStart') inTurn = true;
      else if (ev.type === 'turnEnd') inTurn = false;
      if (ev.type !== 'usage' || !inTurn || !(ev.contextWindow > 0)) return;
      if (keepWindow(ranOn(c), ev.contextWindow)) windowsLearned();
    });
    let noted = false;
    c.on((ev) => { if (ev.type === 'title') { const kept = [...summaries.keys()].find((f) => f.endsWith(`${c.id}.jsonl`)); if (kept) summaries.delete(kept); } });
    /* The program has a message sent from here: the conversation is one of a chat page. */
    c.on((ev) => { if (!noted && ev.type === 'userMessage' && ev.synthetic !== true) { noted = true; sent.add(c.id); } });
    c.on((ev) => { if (ev.type === 'userMessage' && ev.synthetic !== true && !sessions.notByUser(ev.text)) typedAt.set(c, Math.max(typedAt.get(c) || 0, Number(ev.at) || Date.now())); });
    c.on((ev) => {
      if (ev.type === 'turnStart' && first) { first = false; changed({}); }
      if (ev.type === 'turnEnd' || ev.type === 'title') changed({ sessionId: c.id });
    });
    account.track(c);
    follow(c, { followers, ctx, log, onRows: () => account.changed(), home: () => { const l = located(c.id, c.cwd); return l ? l.home.dir : ''; },
      onJobProcess: (p) => launches.add(p.jobId, c.id, p) });
    /* The `claude --bg` sessions it starts, and those found again in its transcript as it is opened (follow.js recall,
       which gives them to the listeners that come after it), are noted as its own, for its list row once no program of
       it runs here (leftOf). */
    c.on((ev) => { if (ev && ev.type === 'background' && ev.kind === 'session' && typeof ev.id === 'string') launches.add(ev.id, c.id); });
  };

  /* For each open conversation, the model its latest pick saved to the user settings, as { value, undo } (setModel). */
  const savedPicks = new WeakMap();
  /* The parts of a new conversation the window's settings fix (claudeSettings() newModel, newEffort): { model, effort }. */
  function fixedNew() {
    let set = null;
    try { set = typeof ctx.claudeSettings === 'function' ? ctx.claudeSettings() : null; } catch (_) { set = null; }
    const v = (k) => !!(set && typeof set[k] === 'string' && set[k].trim());
    return { model: v('newModel'), effort: v('newEffort') };
  }
  /*
   * Saves `model` as the `model` user setting in the Claude Code folder that conversation `c`'s program reads, which is
   * its channel's folder. '' stands for Default and removes the key. Claude Code's panel saves a model picked in its
   * menu the same way, in its own folder. If the settings file is not a JSON object, the pick fails, as it does in the
   * panel. Returns a function that restores the earlier value, provided the file still holds the pick.
   */
  const pickSaved = (c, model) => {
    const dir = sessions.homeOf({ ...env, ...(pick(channels(), c.channel()).env || {}) });
    const value = model || undefined;
    const was = userSettingOf(dir, 'model');
    if (!was) throw new Error(`The model was not saved: ${path.join(dir, 'settings.json')} is not a JSON object.`);
    userSetting(dir, 'model', value);
    return () => {
      const now = userSettingOf(dir, 'model');
      if (!now || now.value !== value || was.value === value) return;
      try { userSetting(dir, 'model', was.value); } catch (e) { log(`the model picked could not be taken back from ${dir}: ${e.message}`); }
    };
  };
  /* Writes `key` of the user settings in every Claude Code folder the channels use. */
  const userDefault = (key, value) => {
    for (const h of homes()) { try { userSetting(h.dir, key, value); } catch (e) { log(`${key} could not be written to ${h.dir}: ${e.message}`); } }
  };
  /* The conversations runningElsewhere() last named a place for, which the router then did not open here: each is looked
     at again whenever the processes that have conversations open change, and its listeners hear { sessionId, released:
     true } once nothing holds it, for a tab that shows its history to open it then (chat/src/host/chat-editor.js held).
     The oldest go once HELD_MAX are kept. */
  const HELD_MAX = 50;
  const holdsThere = (id, where) => {
    heldThere.delete(id);
    if (!where) return;
    heldThere.add(id);
    if (heldThere.size > HELD_MAX) heldThere.delete(heldThere.values().next().value);
  };
  const lookAgain = () => {
    for (const id of [...heldThere]) {
      elsewhereNow(id).then((where) => {
        if (where || !heldThere.has(id)) return;
        heldThere.delete(id);
        changed({ sessionId: id, released: true });
      }, () => { /* looked at again on the next change */ });
    }
  };
  /* Watches the sessions folder of each Claude Code folder the channels use, once. */
  const watchHomes = () => {
    for (const h of homes()) {
      if (watchers.has(h.dir)) continue;
      watchers.set(h.dir, sessions.watchOpen({ env: h.env, onChange: () => { catchUp(); changed({}); lookAgain(); } }));
    }
  };
  /* When the window's settings for Claude Code change, each open conversation says its options again, as its own
     window's settings have them. */
  let settingsSub = null;
  if (typeof ctx.onDidChangeSettings === 'function') {
    try {
      settingsSub = ctx.onDidChangeSettings(() => {
        for (const c of open.values()) { try { if (typeof c.settingsChanged === 'function') inOwnWindow(c, () => c.settingsChanged()); } catch (_) { /* the next options change says it */ } }
        /* The process wrapper decides how a channel starts and signs in. */
        relaunchOpen();
      });
    } catch (_) { settingsSub = null; }
  }
  /* On Windows a row says only "a terminal" until the names of its terminal process's ancestors are known; when a table
     of them comes, the list is read again (sessions.js windowsAncestry). */
  const tableSub = process.platform === 'win32' ? sessions.windowsAncestry().onTable(() => changed({})) : null;
  /* The conversations open here that run no turn get the turns another process added (conversation.js catchUp), one
     look at a time each; one let go of, which no tab shows, is not looked at. */
  const catching = new Set();
  const catchUp = () => {
    for (const c of open.values()) {
      if (c.letGo || typeof c.catchUp !== 'function' || c.status !== 'idle' || catching.has(c.id)) continue;
      catching.add(c.id);
      c.catchUp().then((n) => { if (n) { log(`${n} turn(s) another process added to ${c.id} are shown`); changed({ sessionId: c.id }); } }, () => {})
        .finally(() => catching.delete(c.id));
    }
  };

  /*
   * The pids of the claude processes another window's extension host drives: processes.js keeps the ones the engine
   * starts in the engine's folder for the machine, each with the extension host that started it and its start time. A
   * process whose host is gone is one an earlier window left finishing a turn, which processes.left() gives as this
   * window's.
   */
  /* What a list asks of the processes, from one reading of the processes file and one look at each process
     (processes.js snapshot()); a stand-in without snapshots answers as it is. */
  const snapshotNow = () => (typeof processes.snapshot === 'function' ? processes.snapshot() : processes);
  /* The processes another window of this machine drives (processes.js drivenElsewhere()), as `snap` tells. */
  const drivenElsewhere = (snap = processes) => (typeof snap.drivenElsewhere === 'function' ? snap.drivenElsewhere() : new Set());
  /* What drives process `pid` of conversation `id` from elsewhere, as `snap` tells (processes.js driverOf(): the process
     or a launcher it runs under for that conversation), { host, background } or null; a stand-in without driverOf()
     answers from drivenElsewhere(). */
  const driverOf = (pid, snap = processes, id = '') => {
    if (typeof snap.driverOf === 'function') { try { return snap.driverOf(pid, id) || null; } catch (_) { return null; } }
    return drivenElsewhere(snap).has(pid) ? { host: 0, background: false } : null;
  };
  /* The extension hosts of the window a listing is for: this process, which is that window's extension host when the
     engine runs in the window, and the one the listing names (`opts.hostPid`), as a window does when the engine runs in
     the conversation host for it. */
  const hostPidsOf = (opts) => {
    const n = Number(opts && opts.hostPid);
    return Number.isInteger(n) && n > 1 && n !== process.pid ? [process.pid, n] : [process.pid];
  };
  /* Where other processes have each of `ids` open: a Map of id to the `elsewhere` entries of its list row
     (sessions.js placeOf), read once from every Claude Code folder the channels use. `tty` names a terminal's.
     `turns`, when given, gets for each id what those processes say of its turn (sessions.js turnOf), a wait over a
     turn that runs. `hostPids` are the extension hosts of the window the places are for (hostPidsOf), under which
     Claude Code's panel is that window's own. `snap` (snapshotNow()) answers what is asked of the processes.
     `ownCopies`, when given, gets for each id whose processes run copies of its transcript in different folders which
     copy this engine's own process runs, 'stale' or 'current' (sessions.js copyNotes). */
  const placesOf = (ids, { tty, procs = null, turns = null, ownCopies = null, hostPids = hostPidsOf(), snap = snapshotNow() } = {}) => {
    const out = new Map();
    if (!ids.size) return out;
    const own = ownPids();
    const drivers = new Map();
    const driverAt = (pid, id) => { const k = `${pid}\0${id}`; if (!drivers.has(k)) drivers.set(k, driverOf(pid, snap, id)); return drivers.get(k); };
    for (const h of homes()) {
      for (const [id, list] of sessions.openProcesses({ env: h.env, ownPids: own, ids, start: snap.startOf, own: snap.descendsFrom })) {
        /* A process an earlier window left finishing a turn is not elsewhere, nor the program a launcher of it runs (a
           wrapper script's claude), whose session record names the conversation. */
        const left = snap.left(id);
        const under = typeof snap.descendsFrom === 'function' ? snap.descendsFrom : descendsFrom;
        const shown = list.filter((p) => p.machine || !(left.includes(p.pid) || (left.length > 0 && under(p.pid, left))));
        if (turns) {
          const t = sessions.turnOf(shown), was = turns.get(id);
          if (t && (!was || (t.status === 'waiting' && was.status !== 'waiting'))) turns.set(id, t);
        }
        /* Which of the processes runs an old copy of the transcript, when they run in different folders. */
        const c = open.get(id);
        const notes = sessions.copyNotes(id, shown, c && c.running() ? { pids: own, cwd: c.cwd } : null, { env: h.env, own: snap.descendsFrom });
        if (ownCopies && notes.copy && notes.copy.has('here')) ownCopies.set(id, notes.copy.get('here'));
        /* A process of the background process while no window that uses it shows the conversation: one this window can
           take up once that process lets go of it (chat/src/host/host-let-go.js), not another window's. */
        const background = (pid) => { const d = driverAt(pid, id); return !!d && d.background === true && !towerHost.shows(id); };
        const drivenBy = (pid) => !!driverAt(pid, id);
        const places = shown.map((p) => {
          const e = sessions.placeOf(p, { drivenElsewhere: drivenBy, background, root: h.dir, hostPids, descends: snap.descendsFrom, ...(tty ? { tty } : {}) });
          if (notes.has(p.pid)) e.detail.push(...notes.get(p.pid));
          /* `procs`, when given, gets each process as a row's `procs` entry (sessions.js processRow). */
          if (procs) procs.set(id, (procs.get(id) || []).concat(sessions.processRow(p, e, { hostOf: (pid) => hostOf(pid, snap, id), idle: idleProcess(id, p, h.env, shellsOf), copy: (notes.copy && notes.copy.get(p.pid)) || '' })));
          return e;
        });
        if (places.length) out.set(id, (out.get(id) || []).concat(places));
      }
    }
    return out;
  };
  /* The extension host that started process `pid`, as the engine's processes file names it (as `snap` tells), or that
     of the launcher it runs under for conversation `id` (driverOf()), or 0. */
  const hostOf = (pid, snap = processes, id = '') => {
    try { const e = typeof snap.entryOf === 'function' ? snap.entryOf(pid) : null; if (e) return e.host; } catch (_) { /* not named */ }
    const d = driverOf(pid, snap, id);
    return d ? d.host : 0;
  };
  /*
   * Whether process `p` (an openProcesses() entry of conversation `id`, in the Claude Code folder of `env`) is idle:
   * its record has said `idle` for PROC_IDLE_MS, and the transcript
   * it writes, the copy in its own folder, has not changed for as long. One of another machine is not. For the
   * supervisors' stop of an idle process whose window is gone (src/supervisors/process-stop.js autoStop, which a window
   * and the conversation host both run).
   */
  /* The Bash shells under process `pid` (process-stop.js shellsUnder), from a reading of them taken at most
     SHELLS_FRESH_MS ago; none where processes cannot be read. The reading is made in a child process with a time limit
     (process-stop.js shellsAway, src/proc-scan.js says why): while it is under way this answers what the last one found,
     or null, not known, when there is none; the listing waits for the readings under way (shellsWaiting()) and lists
     again. One that did not finish in time is not known either, until the next is asked for. */
  const shellReadings = new Map();
  const shellsOf = (pid) => {
    if (process.platform !== 'linux') return [];
    const key = Number(pid);
    const was = shellReadings.get(key);
    if (was && (was.reading || clock() - was.at <= SHELLS_FRESH_MS)) return was.shells;
    const e = { at: clock(), shells: was ? was.shells : null, reading: true, done: null };
    shellReadings.set(key, e);
    e.done = require('./process-stop').shellsAway(key).then((found) => { e.shells = found; }, () => { e.shells = null; }).then(() => {
      e.reading = false;
      e.at = clock();
      if (shellReadings.size > 200) for (const [k, v] of [...shellReadings]) if (!v.reading && clock() - v.at > SHELLS_FRESH_MS) shellReadings.delete(k);
    });
    return e.shells;
  };
  /* The readings of shellsOf() under way, each a Promise that settles when it is in. */
  const shellsWaiting = () => [...shellReadings.values()].filter((v) => v.reading).map((v) => v.done);
  const idleProcess = (id, p, env, shellsOf) => {
    if (!p || p.machine || p.status !== 'idle' || !(clock() - (Number(p.statusUpdatedAt) || 0) > PROC_IDLE_MS)) return false;
    let written = 0;
    try { const file = sessions.transcriptOf(id, { cwd: p.cwd || undefined, env }); written = file ? fs.statSync(file).mtimeMs : 0; } catch (_) { written = 0; }
    if (!(clock() - written > PROC_IDLE_MS)) return false;
    /* A Bash shell under the process while it says it is idle is a command it runs in the background, which would stop
       with it: the process is not idle until that has ended (where the processes can be read, Linux), nor while it is
       not known yet whether one runs (null). */
    try {
      if (typeof shellsOf === 'function') { const shells = shellsOf(p.pid); if (shells === null || (Array.isArray(shells) && shells.length)) return false; }
    } catch (_) { /* taken as none */ }
    return true;
  };
  /* Whether conversation `c`, whose program here started at `startedAt` (0 when not known), is idle: it runs no turn
     and waits for nothing, and for PROC_IDLE_MS no turn has ended in it, no message has been sent to it, and its program
     has not started. */
  const ownIdle = (c, startedAt) => c.status === 'idle' && !(typeof c.hasWork === 'function' && c.hasWork())
    && clock() - Math.max(Number(c.lastActiveAt) || 0, Number(c.lastReplyAt) || 0, Number(startedAt) || 0) > PROC_IDLE_MS;
  /* The `procs` entry of the process conversation `c` runs in here, or null when none runs. Its `host` is the extension
     host of the window it is shown in where the conversation host runs the engine (setShownIn), the last to take it up.
     While no window shows it, it is the window that showed this program last, so that the supervisors find the process
     of a window that has gone (src/supervisors/process-stop.js windowless); a program no window showed has none, the
     conversation host's own pid naming no window. The window that has just left may be one that reloads, whose next
     extension host takes the conversation up again in a few seconds, so the process is idle only once PROC_IDLE_MS have
     passed since. In a window it is the extension host that started the process, this one when the processes file does
     not say. */
  const ownProcess = (c, snap = processes) => {
    const pid = c && c.running() ? c.pid() : 0;
    if (!pid) return null;
    let e = null;
    try { e = typeof snap.entryOf === 'function' ? snap.entryOf(pid) : null; } catch (_) { e = null; }
    const shown = shownIn.get(c), was = lastShown.get(c);
    const left = !!shown && !shown.length && !!was && was.pid === Number(pid);
    const host = shown ? shown[shown.length - 1] || (left ? was.host : 0) : (e && e.host) || process.pid;
    const startedAt = e ? e.at : 0;
    const idle = ownIdle(c, startedAt) && !(left && clock() - was.leftAt <= PROC_IDLE_MS);
    return sessions.processRow({ pid, startedAt }, sessions.HERE, { hostOf: () => host, idle });
  };
  const elsewhereOf = (id) => {
    const p = (placesOf(new Set([id]), { tty: () => '' }).get(id) || [])[0];
    return p ? p.label : '';
  };
  /* elsewhereOf() once what runs now is known: on Windows a process an earlier window left is told from one that holds
     the conversation only after PowerShell has said what it runs (processes.js look()). */
  const elsewhereNow = async (id) => {
    if (typeof processes.look === 'function') { try { await processes.look(id); } catch (_) { /* as far as known */ } }
    return elsewhereOf(id);
  };
  /*
   * The permission mode a new conversation starts in (launch.js startingMode() of ctx.claudeSettings()). It is '' when
   * no mode is set, which leaves the choice to Claude Code's settings (defaultMode), or else to auto mode
   * (autoByDefault()).
   */
  const initialMode = () => {
    let s = null;
    try { s = typeof ctx.claudeSettings === 'function' ? ctx.claudeSettings() : null; } catch (_) { s = null; }
    return startingMode(s);
  };
  /* Where Claude Code's settings for a new conversation in folder `cwd` on channel `channelName` are read: the channel,
     its home, and the folder, '' while Claude Code does not trust the folder (its program does not read an untrusted
     folder's own settings). */
  const settingsPlace = (cwd, channelName) => {
    const ch = pick(channels(), channelName || '');
    const home = sessions.homeOf({ ...env, ...((ch && ch.env) || {}) });
    let trusted = false;
    try { trusted = folders.trustedNow(cwd, ch ? ch.name : '') === true; } catch (_) { trusted = false; }
    return { ch, home, folder: trusted ? cwd : '' };
  };
  /*
   * Auto mode is the mode a new conversation starts in while nothing names another, as in Claude Code's panel: the
   * window's settings give an initial mode of '' (neither the setting nor a mode picked in an earlier conversation),
   * and no permissions.defaultMode of Claude Code's settings applies to the folder. The panel's program falls back to
   * auto mode by itself then; one started by an engine does not, so the engine asks for it, and the program stays in
   * manual mode where auto mode cannot run (the settings turn it off, or the model or the account cannot run it). A
   * program that never listed a model that runs auto mode (supportsAutoMode) is not asked: one that does not know the
   * mode would not start with it. Nor is a program whose row for the conversation's model does not run auto mode
   * (autoOnStart(), and extras.js autoMode() once the program has answered initialize).
   */
  const autoByDefault = (cwd, channelName) => {
    let s = null;
    try { s = typeof ctx.claudeSettings === 'function' ? ctx.claudeSettings() : null; } catch (_) { s = null; }
    if (!s || s.initialPermissionMode !== '') return false;
    const { home, folder } = settingsPlace(cwd, channelName);
    return !settingsMode(folder, home);
  };
  /* Whether the models channel `channelName`'s program listed last run auto mode: true when one does, false when none
     does, null before it listed any. */
  const autoListed = (channelName) => {
    const list = offeredOf(readModels()[channelName]);
    if (!list.length) return null;
    return list.some((m) => m && m.supportsAutoMode === true);
  };
  /* Whether a new conversation in folder `cwd` runs auto mode on the model it starts on, by the models channel
     `channelName`'s program listed last: `model`, else the one Claude Code's settings name, else Default, read as
     Claude Code's panel reads that model's row (program-dialogs.js runsAuto()). False also when no model runs auto
     mode; null before the program listed any, or, where some model runs it, when the model it starts on has no row. */
  const autoOnStart = (channelName, cwd, model) => {
    const listed = autoListed(channelName);
    if (listed !== true) return listed;
    const { ch, home, folder } = settingsPlace(cwd, channelName);
    const named = modelName(model || '') || settingsModel(folder, home, { ...env, ...((ch && ch.env) || {}) });
    const row = modelRowOf(readModels()[channelName], named);
    return row ? runsAuto(row) : null;
  };
  /*
   * Conversation `c` is in auto mode as the default (autoByDefault()): its autoMode() says so (fromDefaultFallback), as
   * the program does in Claude Code's panel, while it is in auto mode. With `launched` false its program is started in
   * its own mode, as it had listed no models yet: once its first start has answered initialize, while it is in manual
   * mode, it lists a model that runs auto mode, no mode was picked in the conversation meanwhile and auto mode is not
   * ruled out (autoMode().available), it is asked for auto mode, once; a refusal leaves it as it is. Its start settles
   * only after that, so that a message sent before the program listed its models, which is written once the start has
   * settled, goes out in the mode the conversation starts in, as it does in the panel.
   */
  const startInAuto = (c, launched) => {
    const own = c.autoMode;
    if (typeof own === 'function') {
      c.autoMode = () => {
        const a = own();
        return a && typeof a === 'object' && c.permissionMode() === 'auto' ? { ...a, fromDefaultFallback: true } : a;
      };
    }
    if (launched) return;
    /* Until then the conversation shows no mode: the manual mode its program starts in may not be the one it runs in. */
    const hold = (on) => { if (typeof c.holdMode === 'function') c.holdMode(on); };
    hold(true);
    const decide = async () => {
      if (c.permissionMode() !== 'default' || choices.get(c.id).mode || autoListed(c.channel()) !== true) return;
      const a = typeof own === 'function' ? own() : null;
      if (a && (a.available === 'settings' || a.available === 'model')) return;
      try { await c.setOption('mode', 'auto'); } catch (e) { log(`auto mode as the default was refused for ${c.id}: ${e.message}`); }
    };
    const start = c.start;
    let decided = null;
    c.start = async () => {
      await start();
      if (!decided) decided = decide().finally(() => { c.start = start; hold(false); });
      await decided;
    };
  };
  /* The models the first channel's program listed last, as listModels() gives them; the engine's own aliases, none of
     them `known`, before any program has listed its models. */
  const listedNow = () => {
    const kept = readModels();
    const ch = pick(channels(), '');
    /* The locked models are left out, because only a Claude Code page's model menu lists them (unavailableModels). */
    const offered = offeredOf(kept[ch.name]);
    const list = offered.length ? offered : null;
    /* Each with the account its program listed it for, where this engine has had the list (listAccounts). */
    const listedFor = list && listAccounts.has(ch.name) ? { listedFor: listAccounts.get(ch.name) } : {};
    return (list || ALIASES).map((m) => ({ ...modelInfo(m, !!list, windowFor), ...listedFor }));
  };
  /*
   * The model, effort and permission mode a conversation starts with, with `notes`, the lines its page says about a
   * model or an effort it has none of its own of. Each is the conversation's own:
   *   model    the one kept for it (choices.js), Default ('' kept) as the program's `default` alias, so that a pick of
   *            Default is not the model another conversation saved in the user settings since; else `fallback`'s (what
   *            an unsent conversation was made with); else its transcript's last reply's (last-model.js)
   *   effort   the one kept for it, else `fallback`'s
   * One it has none of is the one its new conversations start with (src/engines/start-choice.js pick(), with the
   * window's settings for new conversations and the models listed now), which a note says, and which the program
   * reports applying is then kept as its own (keepShown).
   */
  const chosenFor = (id, fallback = {}) => {
    const k = choices.get(id);
    const has = k.has || {};
    const l = has.model ? null : located(id);
    let model = has.model ? k.model || 'default' : fallback.model || (l ? lastReplyModel(l.file) : '');
    /* The user settings' model when it is that reply's, under the name the program applies it by: the transcript leaves
       out a provider's prefix and the [1m] mark of the million-token window. */
    if (!has.model && !fallback.model && model && l) {
      const named = userSettingOf(l.home.dir, 'model');
      const v = named && typeof named.value === 'string' ? named.value.trim() : '';
      if (v && baseModel(v) === baseModel(model)) model = v;
    }
    let effort = has.effort && EFFORTS.includes(k.effort) ? k.effort : fallback.effort || '';
    const notes = [];
    const lacks = { model: !model, effort: !effort && !(has.effort && k.effort === '') };
    if (lacks.model || lacks.effort) {
      let set = null;
      try { set = typeof ctx.claudeSettings === 'function' ? ctx.claudeSettings() : null; } catch (_) { set = null; }
      const fixed = { model: set && typeof set.newModel === 'string' ? set.newModel : '', effort: set && typeof set.newEffort === 'string' ? set.newEffort : '' };
      const picked = startChoice.pick({ engine: PROVIDER, asked: { model: model ? `${PROVIDER}/${model}` : '' }, fixed, kept: {}, models: listedNow() });
      notes.push(...picked.notes.map((n) => startChoice.noteText(PROVIDER, n)));
      if (lacks.model) {
        model = modelName(picked.model);
        notes.push(startChoice.openNoteText(PROVIDER, { part: 'model', value: model }));
      }
      if (lacks.effort) {
        effort = EFFORTS.includes(picked.effort) ? picked.effort : '';
        notes.push(startChoice.openNoteText(PROVIDER, { part: 'effort', value: effort }));
      }
    }
    return {
      model: model || undefined,
      effort: effort || undefined,
      permissionMode: MODES.includes(k.mode) ? k.mode : undefined,
      notes,
    };
  };

  /* What rewinding the code and the conversation takes (rewind.js). */
  const rewind = require('./rewind');
  /* The rewinds staged and not yet committed or cleared, by conversation: { at, before, mode, modes, check }. */
  const staged = new Map();
  /* Where conversation `id` goes back to for its typed message `messageId`: { at, before }, `at` the record before it
     ('' when it is the first), `before` the message's own uuid. */
  const placeBefore = async (id, messageId) => {
    if (!SESSION_ID.test(String(messageId || ''))) throw new EngineError('badRequest', 'That message has no Claude Code id.');
    const l = located(id);
    if (!l) throw new EngineError('notFound', 'This conversation has no transcript yet.');
    const r = await sessions.recordOf(l.file, messageId);
    if (!r || r.type !== 'user') throw new EngineError('notFound', 'That message is not in the conversation\'s transcript.');
    return { at: typeof r.parentUuid === 'string' && SESSION_ID.test(r.parentUuid) ? r.parentUuid : '', before: messageId };
  };
  /*
   * A copy of `id` (forkSession), or with `place` one made from before a message (forkBefore): its transcript is
   * written at once (fork.js), so the copy is a conversation of its own from the start, and its program resumes it. The
   * whole conversation is copied as it is now: as far as a rewind no message has followed yet went back, else to its
   * last message. A copy from before the first message is a new conversation. The copy's title is the original's with
   * " (fork)" after it, or with `takesPlace`, for a copy that takes the original's place (a rewind), the original's
   * own; it keeps the model, effort and mode chosen for the original, the time its last record had in the original,
   * which its transcript gives as the time of the copy, and, when it takes the original's place, the figures under the
   * replies it copies (reply-figures.js): a fork shows them with none.
   * The copy's `copiedFrom` is { sessionId, records }: the original's id, and the uuid in the copy of each record it
   * copied, by the original's uuid, for what a page keeps by record (a bookmark under a turn named after its message);
   * its `copyNotice`, when there is one, is what Claude Code's panel says as a warning when the copy's plan could not be
   * copied.
   */
  const copyOf = async (id, place = null, { takesPlace = false } = {}) => {
    const where = await elsewhereNow(id);
    if (where) throw new EngineError('elsewhere', `This conversation is open in ${where}; copy it there.`);
    const l = located(id);
    if (!l) throw new EngineError('notFound', 'This conversation has no transcript to copy yet.');
    const k = choices.get(id);
    if (!place && k.rewindAt && k.rewindBefore) place = { at: k.rewindAt, before: k.rewindBefore };
    const s = sessions.summarize(l.file);
    const from = open.get(id);
    const kept = chosenFor(id);
    const base = { model: from ? from.getModel() : kept.model || '', effort: kept.effort, permissionMode: kept.permissionMode, channel: from ? from.channel() : keptChannel(id, l) };
    const cwd = startFolder(l, (s && s.cwd) || (from && from.cwd), s);
    let written = null;
    if (!place || place.at) {
      try {
        written = await fork.writeCopy({ file: l.file, configDir: l.home.dir, sourceId: id, before: place ? place.before || '' : '', at: place ? place.at : '',
          title: s ? s.title : '', custom: !!s && s.titleFrom === 'custom', takesPlace, log });
      } catch (e) { throw new EngineError('notFound', `This conversation could not be copied: ${e.message}`); }
    }
    let c;
    if (written) {
      sent.add(written.id);
      touchedFile(written.file);
      figures.copy(id, written.id, written.rows, written.times, { figures: takesPlace });
      const cs = sessions.summarize(written.file);
      c = make(cwd, { sessionId: written.id, since: cs ? cs.lastActiveAt : 0, ...base });
      c.copiedFrom = { sessionId: id, records: Object.fromEntries(written.rows) };
      if (written.notice) { c.copyNotice = written.notice; log(`the copy ${written.id} of ${id}: ${written.notice}`); }
      log(`copied ${id} as ${written.id}, ${written.rows.size} record(s)`);
    } else c = make(cwd, base);
    if (k.model || k.effort || k.mode) choices.set(c.id, { model: k.model, effort: k.effort, mode: k.mode });
    changed({});
    return c;
  };
  /*
   * Puts the files of conversation `id` back as they were before its message `before` (rewind.js), through its own
   * program, and adds the line Claude Code's panel shows after that to the conversation: Promise of { skippedLinks }.
   * Rejects with what the panel says when the program had no checkpoint or could not put them back.
   */
  const rewindCode = async (id, before) => {
    const c = open.get(id) || (await conversationOf(id));
    let answer;
    try { answer = await c.rewindFiles(before); } catch (e) {
      throw new EngineError(e.code === 'busy' ? 'busy' : e.code === 'elsewhere' ? 'elsewhere' : 'rewindFailed', rewind.failedText(e.message));
    }
    const done = rewind.doneOf(answer);
    if (!done.ok) throw new EngineError('rewindFailed', rewind.failedText(done.error));
    log(`the files of ${id} were put back as they were before ${before}; ${done.skippedLinks} skipped, ${done.skippedForFailedBackup} not restored because their backup failed`);
    try { c.emitOwn(rewind.noticeOf(done.skippedLinks, Date.now())); } catch (_) { /* the page reads the files again */ }
    return { skippedLinks: done.skippedLinks };
  };
  /* Conversation `id`, open here or made for its transcript: the live one of its copies whichever folder `cwd` the page
     asks for, with its program started where it resumes that copy (startFolder). */
  const conversationOf = async (id, cwd) => {
    if (open.has(id)) {
      const c = open.get(id);
      if (c.letGo) { c.letGo = false; c.reuse(); attach(c, false); }
      return c;
    }
    const l = located(id);
    const kept = l ? null : unsent.get(id);
    if (l) unsent.drop(id);
    /* One that waits for its first message is still a new conversation: what it lacks is what new ones start with,
       and its page says nothing of it. */
    if (kept) {
      const { notes, ...chosen } = chosenFor(id, kept);
      return make(folderFor(cwd || kept.cwd, null), { sessionId: id, unsent: true, channel: choices.get(id).channel || kept.channel || undefined, ...chosen });
    }
    const s = l ? sessions.summarize(l.file) : null;
    const { notes, ...chosen } = chosenFor(id);
    const c = make(startFolder(l, cwd, s), { sessionId: id, channel: l ? keptChannel(id, l, cwd) : undefined, since: s ? s.lastActiveAt : 0, ...chosen });
    /* What its page says as it opens about a model or effort it had none of its own of (chosenFor). */
    if (notes.length) { try { Object.defineProperty(c, 'openNotes', { value: notes.slice(), configurable: true }); } catch (_) { /* not shown */ } }
    return c;
  };

  /* The folder of the list row of transcript `t` with summary `s`: the one its program starts in (sessions.js
     startFolderOf), where Claude Code files the conversation, whatever folder its shell moved to; else, where that is
     not found, the folder its last record was written in. */
  const rowFolder = (t, s) => sessions.startFolderOf(t.file, { hints: [s.cwd, s.startCwd] }) || s.cwd;
  const sameFolder = (a, b) => sessions.inside(a, b) && sessions.inside(b, a);
  /* Whether summary() has transcript `t` as it is now without reading it: read since it last changed, or kept so in the
     list's record (sessions.js summaryKept). */
  const readNow = (t) => { const k = summaries.get(t.file); return (!!k && k.key === `${t.size}:${t.mtimeMs}`) || sessions.summaryKept(t); };
  const pace = () => ({ start: Date.now(), slice: Date.now(), later: [] });
  /* LIST_READ_MS, or ctx.listReadMs for the checks. */
  const listReadMs = Number.isFinite(ctx.listReadMs) && ctx.listReadMs >= 0 ? ctx.listReadMs : LIST_READ_MS;
  /*
   * The transcripts of `folder` in home `h`, most recently written first: every one whose row folder (rowFolder) is in
   * the folder, the user's and the background sessions (sessions.js listKindOf; `keep(id)`'s are the user's). [{ t,
   * cwd, kind, worktree }], `cwd` the row's, `worktree` the name of the Claude Code worktree of the folder it runs in,
   * '' for none (sessions.js worktreeOf). A conversation with copies in other project folders is listed from its live
   * one (sessions.js liveCopy), wherever that is, as the list of all conversations has it. The reading
   * `p` (pace()) lets the event loop turn every SLICE_MS of it, and once
   * LIST_READ_MS have gone in the listing, leaves the rest for after the answer (`p.later`), newest first, so that the
   * list of a folder with thousands of transcripts not read yet comes back in time.
   */
  const inFolder = async (folder, h, keep, p) => {
    const projects = sessions.folderProjects(folder, { env: h.env });
    const forms = [...new Set(projects.map((x) => x.folder))];
    const cut = new Set(projects.filter((x) => x.cut).map((x) => x.dir));
    const out = [];
    const idx = indexOf(h);
    const copies = idx.live() ? idx.copies() : sessions.duplicatesOf({ env: h.env });
    for (const found of sessions.transcriptsIn(projects.map((x) => x.dir), { skipped })) {
      const t = copies.has(found.id) ? sessions.entryOf(sessions.liveCopy(copies.get(found.id)), skipped) || found : found;
      if (!readNow(t) && Date.now() - p.start >= listReadMs) { p.later.push(t); continue; }
      if (Date.now() - p.slice >= SLICE_MS) { await new Promise((resolve) => setImmediate(resolve)); p.slice = Date.now(); }
      const s = summary(t);
      if (!s) continue;
      const kind = keep(t.id) ? 'user' : sessions.listKindOf(t.file, t);
      if (!kind) continue;
      const at = rowFolder(t, s);
      const real = sessions.inside(at, folder) ? folder : forms.find((f) => f !== folder && sessions.inside(at, f));
      if (!real) continue;
      /* A project folder found by a cut name holds the folders below one too: only the folder itself and its worktrees
         count. */
      if (cut.has(path.dirname(found.file)) && !sameFolder(at, real) && !sessions.worktreeOf(at, real)) continue;
      const cwd = real === folder ? at : path.join(folder, path.relative(real, at));
      out.push({ t, kind, cwd, worktree: sessions.worktreeOf(cwd, folder) });
    }
    return out;
  };
  /* Reads the transcripts a listing left for after its answer (inFolder), SLICE_MS at a time, then has the list read
     again. One pass runs at a time. Nothing is read once the engine is disposed. */
  let readingLater = null;
  let listingOver = false;
  const readLater = (list) => {
    if (!list.length || readingLater || listingOver) return;
    readingLater = (async () => {
      let slice = Date.now();
      for (const t of list) {
        if (listingOver) return;
        if (Date.now() - slice >= SLICE_MS) { await new Promise((resolve) => setImmediate(resolve)); slice = Date.now(); }
        if (!readNow(t)) summary(t);
      }
    })().catch((e) => log(`the transcripts left for later could not be read: ${(e && e.message) || e}`)).then(() => {
      readingLater = null;
      if (!listingOver) changed({});
    });
  };
  /* A transcript a list leaves out because it cannot be read; the rest are listed as before. */
  const skipped = (file, why) => log(`${file} is left out of the conversation list: ${why}`);
  /* How many imports answered null for a state database they could not read (importSessions). */
  let importFails = 0;

  const summary = (t) => {
    const key = `${t.size}:${t.mtimeMs}`;
    const kept = summaries.get(t.file);
    if (kept && kept.key === key) return kept.s;
    const s = sessions.summarize(t.file, t);
    summaries.set(t.file, { key, s });
    return s;
  };

  /*
   * What a conversation no program of this engine runs left running, for its list row's leftRunning and hover as
   * Codex's rows have them (leftOf): the commands it left detached and the `claude -p` workers it started, as
   * left-running.js finds them in /proc on Linux, and the `claude --bg` sessions it started while a page or the
   * conversation host had it (launches) whose work goes on. A reading of /proc reads every process of the machine, so a
   * list takes the last reading of each Claude Code folder and starts the next one, without waiting for it, once that
   * is LEFT_ROW_MS old; a reading that finds something else for a conversation changes the list. A tracker per
   * conversation the reading finds something for turns it into that conversation's items as its own would
   * (left-running.js createTracker), which leaves out what it does not count as the conversation's. `ctx.leftRunning`,
   * { scan(home), platform, rowMs }, stands in for /proc in the checks.
   */
  const leftOpts = ctx.leftRunning && typeof ctx.leftRunning === 'object' ? ctx.leftRunning : {};
  const scanLeft = typeof leftOpts.scan === 'function' ? leftOpts.scan : (home) => leftRunning.scanner().scan(home);
  const leftPlatform = leftOpts.platform || process.platform;
  const leftRowMs = Number.isFinite(leftOpts.rowMs) ? leftOpts.rowMs : LEFT_ROW_MS;
  /* By Claude Code folder: { at, running, snap, items (a Map of conversation id to its tracker's items), trackers }. */
  const lefts = new Map();
  const leftSig = (items) => JSON.stringify([...items].map(([id, l]) => [id, l.map((e) => e.id).sort()]).sort());
  const readLeft = (h) => {
    let r = lefts.get(h.dir);
    if (!r) { r = { at: 0, running: false, snap: null, items: new Map(), trackers: new Map() }; lefts.set(h.dir, r); }
    if (leftPlatform !== 'linux' || r.running || (r.at && Date.now() - r.at < leftRowMs)) return;
    r.running = true;
    (async () => {
      r.snap = (await scanLeft(h.dir)) || { jobs: [], workers: [] };
      const ids = new Set();
      const starterOf = new Map();
      for (const w of r.snap.workers || []) if (w && w.launcher) { ids.add(w.launcher); starterOf.set(w.id, w.launcher); }
      for (const j of r.snap.jobs || []) if (j && j.session) { ids.add(j.session); if (starterOf.has(j.session)) ids.add(starterOf.get(j.session)); }
      const items = new Map();
      for (const id of ids) {
        if (!SESSION_ID.test(id)) continue;
        let t = r.trackers.get(id);
        if (!t) {
          t = leftRunning.createTracker({ sessionId: id, home: h.dir, transcript: (sid) => fileOf(sid), scan: () => Promise.resolve(r.snap), platform: leftPlatform });
          r.trackers.set(id, t);
        }
        t.kick(0);
        t.check();
        await t.settled();
        t.check();
        const l = t.listed();
        if (l.length) items.set(id, l);
      }
      for (const id of [...r.trackers.keys()]) if (!ids.has(id)) r.trackers.delete(id);
      return items;
    })().then((items) => {
      const before = leftSig(r.items);
      r.items = items;
      r.at = Date.now();
      r.running = false;
      if (leftSig(items) !== before) changed({});
    }, (e) => {
      r.at = Date.now();
      r.running = false;
      log(`what the conversations left running could not be read: ${(e && e.message) || e}`);
    });
  };
  /* The `claude --bg` sessions whose work goes on, by the conversation that started them (launches): a Map of
     conversation id to [{ jobId, name }], from the live sessions of the sessions folder of each Claude Code folder and
     their job records. Another machine's session is left out, as its process cannot be looked at here. A process's
     start time is read as `snap` (snapshotNow()) reads it. */
  const sessionsByStarter = (snap = processes) => {
    const out = new Map();
    if (!launches.any()) return out;
    for (const h of homes()) {
      for (const list of sessions.openProcesses({ env: h.env, start: snap.startOf }).values()) {
        for (const p of list) {
          if (p.kind !== 'bg' || !p.jobId || p.machine) continue;
          const starter = launches.starterOf(p.jobId);
          const job = starter ? runningJob(h.dir, p.jobId) : null;
          if (!job) continue;
          if (!out.has(starter)) out.set(starter, []);
          if (!out.get(starter).some((x) => x.jobId === p.jobId)) out.get(starter).push({ jobId: p.jobId, name: job.name });
        }
      }
    }
    return out;
  };
  const jobSessions = new Map();
  const startersBySession = () => {
    const out = new Map();
    for (const j of launches.jobs()) {
      let sid = j.sessionId;
      if (!sid) {
        const had = jobSessions.get(j.jobId);
        if (had && (had.sessionId || Date.now() - had.at < JOB_RECHECK_MS)) sid = had.sessionId;
        else {
          for (const h of homes()) { sid = jobSessionOf(h.dir, j.jobId); if (sid) break; }
          if (!had && jobSessions.size >= 4096) jobSessions.delete(jobSessions.keys().next().value);
          jobSessions.set(j.jobId, { sessionId: sid, at: Date.now() });
        }
      }
      if (sid) out.set(sid.toLowerCase(), j.session);
    }
    return out;
  };
  /* A row's { leftRunning: { detached, workers, sessions }, hover } from the last readings and `bg`
     (sessionsByStarter()), or null when nothing it started still runs. */
  const leftOf = (id, bg) => {
    const key = String(id).toLowerCase();
    const items = [];
    for (const r of lefts.values()) items.push(...(r.items.get(key) || []));
    const detached = items.filter((e) => e.kind === 'detached'), workers = items.filter((e) => e.kind === 'worker');
    const jobs = bg.get(key) || [];
    if (!detached.length && !workers.length && !jobs.length) return null;
    const line = (words, what) => `${words}: ${String(what || '').split('\n')[0]}`.slice(0, HOVER_LINE_MAX);
    return {
      leftRunning: { detached: detached.length, workers: workers.length, sessions: jobs.length },
      hover: [...detached.map((e) => line('A command it detached is still running', e.command || e.title)),
        ...workers.map((e) => line('A claude -p worker it started is still running', e.title)),
        ...jobs.map((j) => line('A claude --bg session it started is still running', j.name || `claude --bg ${j.jobId}`))].slice(0, HOVER_MAX),
    };
  };

  const engine = {
    id: PROVIDER,
    label: 'Claude Code',
    /* Its conversations send `pending` (conversation.js), so the conversation host may close one left idle. */
    reportsPending: true,
    /* A window keeps its session list's conversations from the transcript cleanup while this engine runs in the host,
       and asks it to delete a temporary conversation (temporary.js). */
    remoteCalls: ['keepFromCleanup', 'describeDeletion', 'answerEditor', 'statusRows', 'setPythonEnvironments', 'deleteTemporary', 'accountChanged', 'refreshUsage', 'importSessions', ...extras.callNames],
    /* The plugins a channel's program has, and the dialog kinds the pages draw (extras.js). */
    ...extras.engineCalls,
    /* A window's Python environments for its folders, [{ folder, sysPrefix }] (python-env.js). */
    setPythonEnvironments: async (list) => python.set(list),
    /* The programs' calls of the editor's tools, which a window answers with answerEditor() (ide-tools.js). */
    remoteEvents: ['onEditorRequest'],
    onEditorRequest: (fn) => editor.onEditorRequest(fn),
    answerEditor: async (id, answer) => editor.answerEditor(id, answer),
    /* Show Status's lines: the program a channel that names none starts, where it was found, and its version; then, for
       each Claude Code folder of the channels, the work plan plugin and what it adds (chat/src/claude-workplan/status.js). */
    statusRows: async () => {
      const f = programAndPlace({ env, given: givenExtension(ctx) });
      const wrapper = processWrapperOf(ctx);
      const own = [...statusLines(f, f.file ? await versionOf(f.file) : ''),
        ...(wrapper ? [`Claude Code: a channel that names no program starts ${wrapper}, the process wrapper of ${processWrapperSettingOf(ctx)}, with the program inside Claude Code's extension as its first argument`] : [])];
      let settings = {};
      try { settings = (typeof ctx.claudeSettings === 'function' && ctx.claudeSettings()) || {}; } catch (_) { settings = {}; }
      const notices = typeof settings.detachedEndNotices === 'boolean' ? { detachedEndNotices: settings.detachedEndNotices } : {};
      try { return [...own, ...require('../../../chat/src/claude-workplan/status').lines(homes().map((h) => h.dir), notices)]; } catch (e) { return [...own, `Claude Code work plan plugin: not read here: ${String((e && e.message) || e).split('\n')[0]}`]; }
    },
    /* The session list's one-time import of a project (docs/protocol.md importSessions): Claude Code's archive, groups
       with their folds and unread marks, and the pins and title colours of Claude Code Plus's list (earlier-lists.js),
       for the conversations whose transcripts are in the project folders of `folders` or of their subfolders, in each
       channel's Claude Code folder; for every conversation without folders. null while it cannot all be read: past
       earlier-lists.js's wait, or for a state database that does not answer, the first IMPORT_TRIES times. */
    importSessions: async (opts = {}) => {
      const folders = Array.isArray(opts && opts.folders) ? [...new Set(opts.folders.filter((f) => typeof f === 'string' && f))] : [];
      let ids = null;
      if (folders.length) {
        ids = new Set();
        for (const h of homes()) for (const f of folders) for (const t of sessions.transcriptsIn(sessions.folderProjects(f, { env: h.env, below: true }).map((p) => p.dir), { skipped })) ids.add(t.id);
      }
      const got = await earlierLists.read({ storageDir: ctx.storageDir, folders, ids });
      if (!got) { log(`import: not read within ${earlierLists.WAIT_MS} ms`); return null; }
      if (got.unreadable.length && ++importFails <= IMPORT_TRIES) { log(`import: could not read ${got.unreadable.join(', ')}`); return null; }
      const l = got.lists;
      log(`import: ${l.archived.length} archived, ${l.groups.length} group(s) (${l.groups.filter((g) => g.collapsed).length} folded), ${l.pinned.length} pinned, `
        + `${Object.keys(l.colors).length} title colour(s), ${l.unread.length} unread`);
      return l;
    },
    loginArgs: ['auth', 'login'],
    program,
    owns: (id) => SESSION_ID.test(String(id || '')) && (open.has(id) || !!fileOf(id) || !!unsent.get(id)),
    /* Known to have no conversation `id`: none open or waiting for its first message here, and no transcript in the
       projects folder of any home, each of which could be read. */
    absent: async (id) => {
      if (!SESSION_ID.test(String(id || '')) || open.has(id) || unsent.get(id)) return false;
      const hs = homes();
      return hs.length > 0 && hs.every((h) => sessions.rootFolders(sessions.projectsDir(h.env)) !== null) && !located(id);
    },
    /* opts: { folders, hostPid }, the folders whose conversations to list (without, the most recent anywhere), and the
       extension host of the window the list is for (hostPidsOf). */
    listSessions: async (opts = {}) => {
      watchHomes();
      catchUp();
      /* The first listing reads each projects folder in full; after that what their watches told of reaches the
         indexes before they are read, with a turn of the event loop. */
      const idxs = homes().map((h) => indexOf(h));
      await Promise.all(idxs.map((x) => x.ready()));
      if (idxs.some((x) => x.live())) await new Promise((resolve) => setImmediate(resolve));
      const out = [];
      const seen = new Set();
      let found = [];
      const mine = sent.all();
      const keep = (id) => open.has(id) || mine.has(id);
      const folders = Array.isArray(opts && opts.folders) ? [...new Set(opts.folders.filter((f) => typeof f === 'string' && f))] : [];
      const p = pace();
      if (folders.length) {
        for (const h of homes()) for (const f of folders) for (const x of await inFolder(f, h, keep, p)) found.push({ t: x.t, h, cwd: x.cwd, kind: x.kind, worktree: x.worktree });
        /* And those of the other working trees of the folders' repositories, named by the tree (worktrees.js). */
        const others = trees.otherTrees(folders);
        for (const h of homes()) for (const tree of others) for (const x of await inFolder(tree.dir, h, keep, p)) found.push({ t: x.t, h, cwd: x.cwd, kind: x.kind, worktree: x.worktree || tree.name });
        found.sort((a, b) => b.t.mtimeMs - a.t.mtimeMs);
        readLater(p.later);
      } else {
        for (const h of homes()) {
          const idx = indexOf(h);
          const recent = idx.live() ? await sessions.recentOfPaced(idx.all(), { limit: LIST_MAX, keep, sliceMs: SLICE_MS }) : sessions.recentTranscripts({ env: h.env, limit: LIST_MAX, keep, skipped });
          for (const t of recent) found.push({ t, h });
        }
        found.sort((a, b) => b.t.mtimeMs - a.t.mtimeMs);
        found = found.slice(0, LIST_MAX);
      }
      const starters = found.some((x) => x.kind === 'background') ? startersBySession() : new Map();
      for (const { t, h, cwd, kind, worktree } of found) {
        /* A transcript not read before is read here: the event loop turns every SLICE_MS, as in inFolder. */
        if (Date.now() - p.slice >= SLICE_MS) { await new Promise((resolve) => setImmediate(resolve)); p.slice = Date.now(); }
        const s = summary(t);
        if (!s || seen.has(s.id)) continue;
        seen.add(s.id);
        const row = { id: s.id, title: s.title, cwd: cwd || rowFolder(t, s), createdAt: s.createdAt, lastActiveAt: s.lastActiveAt, status: 'idle', lastUserAt: s.lastUserAt, lastReplyAt: s.lastReplyAt };
        /* Where the title came from (sessions.js titleFrom: 'custom', 'ai' or 'prompt'), for who named it (chat/src/host/claude-titles.js). */
        if (s.titleFrom) row.titleFrom = s.titleFrom;
        /* The first prompt, so that the history list's search also finds the conversation by it. */
        if (s.prompt) row.prompt = s.prompt;
        /* The Git branch its last message was written on, and the Claude Code worktree of a listed folder it runs in. */
        if (s.branch) row.branch = s.branch;
        if (worktree) row.worktree = worktree;
        if (kind === 'background') {
          row.kind = 'background';
          const starter = starters.get(String(s.id).toLowerCase());
          if (starter && starter !== String(s.id).toLowerCase()) row.parentId = starter;
        }
        /* When only one channel uses the folder, that channel ran the conversation. */
        if (h.channels.length === 1) row.channel = h.channels[0];
        out.push(row);
      }
      for (const c of open.values()) {
        let row = out.find((r) => r.id === c.id);
        /* One whose program runs before its transcript has a message began when its first message was sent here: the
           program says it has the message only a moment later. One that has had no message here has no time and is not
           listed, as Claude Code's panel lists only the conversations it has a transcript of. */
        if (!row && c.running()) {
          const began = c.lastUserAt || firstSentAt.get(c) || 0;
          const last = Math.max(began, Number(c.lastReplyAt) || 0, Number(c.lastSaidAt) || 0);
          if (last > 0) {
            row = { id: c.id, title: c.title, cwd: c.cwd, createdAt: began || last, lastActiveAt: last };
            out.unshift(row);
          }
        }
        if (!row) continue;
        row.status = c.status;
        /* Its program runs: the conversation is open here, shown in a window or not. */
        if (c.running()) row.live = true;
        if (c.status === 'waiting' && c.waitingKind) row.waitingFor = { kind: c.waitingKind, tool: c.waitingTool, ...(c.waitingInput ? { input: c.waitingInput } : {}) };
        row.lastUserAt = Math.max(row.lastUserAt || 0, c.lastUserAt);
        /* A turn that runs has not answered yet. */
        if (c.status === 'idle') row.lastReplyAt = Math.max(row.lastReplyAt || 0, c.lastReplyAt);
        row.channel = c.channel();
      }
      /* A process an earlier window left finishing a turn runs that turn: its row is working, as it is in that window.
         The list asks about the processes from one snapshot. */
      const snap = snapshotNow();
      const leftBy = typeof snap.leftAll === 'function' ? snap.leftAll() : new Map();
      /* One whose runner still holds its input goes on after its turn (processes.js inputHeld()): its session record
         says whether it works, as the conversation that follows it says (conversation.js followLeft()). */
      const idleLeft = (id, pids) => typeof processes.inputHeld === 'function' && pids.length > 0 && pids.every((p) => processes.inputHeld(p) === true)
        && homes().some((h) => sessions.statusOfPids(id, pids, { env: h.env }) === 'idle');
      for (const r of out) if (leftBy.has(r.id) && (!r.status || r.status === 'idle') && !idleLeft(r.id, leftBy.get(r.id))) r.status = 'working';
      let procs = new Map();
      let turns = new Map();
      let ownCopies = new Map();
      let places = placesOf(new Set(out.map((r) => r.id)), { procs, turns, ownCopies, hostPids: hostPidsOf(opts), snap });
      /* Whether an idle process has a Bash shell under it was being read (shellsOf): the rows are made again once that
         is in, so that they say whether it is idle. */
      const waiting = shellsWaiting();
      if (waiting.length) {
        await Promise.all(waiting);
        procs = new Map();
        turns = new Map();
        ownCopies = new Map();
        places = placesOf(new Set(out.map((r) => r.id)), { procs, turns, ownCopies, hostPids: hostPidsOf(opts), snap });
      }
      /* What it left running once no program of it runs here: the last reading's, the next one asked for (readLeft). */
      for (const h of homes()) readLeft(h);
      const bg = sessionsByStarter(snap);
      for (const r of out) {
        if (places.has(r.id)) r.elsewhere = places.get(r.id);
        /* A turn another process runs, in a terminal, Claude Code's panel or a `claude --bg` session, or its wait for
           the user there, is the row's, as one this engine runs is. */
        const turn = turns.get(r.id);
        if (turn && (!r.status || r.status === 'idle')) {
          r.status = turn.status;
          if (turn.waitingFor) r.waitingFor = turn.waitingFor;
        }
        const c = open.get(r.id);
        if (!(c && c.running())) {
          const left = leftOf(r.id, bg);
          if (left) { r.leftRunning = left.leftRunning; r.hover = left.hover; }
        }
        const n = (places.get(r.id) || []).length + (c && c.running() ? 1 : 0);
        if (n > 1) r.processes = n;
        /* Each process that has the conversation open, this engine's own among them: its pid, start and place. */
        const mine = ownProcess(c, snap);
        if (mine && ownCopies.has(r.id)) mine.copy = ownCopies.get(r.id);
        const all = (mine ? [mine] : []).concat(procs.get(r.id) || []);
        if (all.length) r.procs = sessions.byStart(all);
      }
      return out;
    },
    onDidChangeSessions(fn) { listeners.add(fn); return { dispose() { listeners.delete(fn); } }; },
    createSession: async (cwd, o = {}) => {
      const asked = MODES.includes(o.permissionMode) ? o.permissionMode : initialMode();
      const auto = !asked && autoByDefault(cwd, o.channel);
      const ch = auto ? pick(channels(), o.channel || '') : null;
      const listed = ch ? autoOnStart(ch.name, cwd, o.model) : null;
      const first = asked || (listed === true ? 'auto' : '');
      const c = make(cwd, { model: o.model, effort: o.effort, channel: o.channel, permissionMode: first || undefined });
      if (first) choices.set(c.id, { mode: first });
      if (auto && listed !== false) startInAuto(c, listed === true);
      /* A conversation started on no channel of its own follows the first one until its program starts the session
         (conversation.js), after a reload too. */
      unsent.add(c.id, { cwd, channel: pin.given(channels(), o.channel), model: o.model, effort: o.effort });
      if (o.model || o.effort) choices.set(c.id, { model: o.model ? keptModel(o.model) : undefined, effort: EFFORTS.includes(o.effort) ? o.effort : undefined });
      return c;
    },
    session: async (id, o = {}) => conversationOf(id, o.cwd),
    runningElsewhere: async (id) => {
      const where = await elsewhereNow(id);
      holdsThere(id, where);
      if (where) watchHomes();
      return where;
    },
    /* The replay of a conversation's transcript, read without opening it, for the page of a tab whose conversation
       another program has open (chat/src/host/held-page.js). */
    readHistory: async (id) => {
      const l = located(id);
      return l ? sessions.historyOf(l.file) : [];
    },
    canRename: () => true,
    canFork: () => true,
    renameSession: async (id, title) => {
      const where = await elsewhereNow(id);
      if (where) throw new EngineError('elsewhere', `This conversation is open in ${where}; rename it there.`);
      const c = open.get(id) || (await conversationOf(id));
      await c.rename(title);
      const renamed = fileOf(id, c.cwd);
      if (renamed) touchedFile(renamed);
      changed({ sessionId: id });
    },
    /* With `keepScratch`, its scratch folders stay: Agent Tower lists them and removes the ones the user leaves ticked
       (docs/protocol.md, Actions). */
    deleteSession: async (id, { keepScratch = false } = {}) => {
      const where = await elsewhereNow(id);
      if (where) throw new EngineError('elsewhere', `This conversation is open in ${where}; close it there first.`);
      const c = open.get(id);
      if (c) {
        if (c.running()) { await new Promise((resolve) => { const t = setTimeout(resolve, 5000); c.stopped().then(() => { clearTimeout(t); resolve(); }); c.stop('the conversation is being deleted'); }); }
        c.dispose();
        open.delete(id);
        unfollow(c, { followers });
        extras.forget(c);
      }
      /* Every copy of its transcript, in every project folder of every Claude Code folder: one continued from another
         folder has a copy in each, and one left behind would bring the conversation back to the list. */
      const also = [];
      const files = [];
      for (const h of homes()) {
        files.push(...sessions.transcriptCopies(id, { env: h.env }));
        also.push(...sessions.sessionFilesOf(h.dir, id), ...(keepScratch ? [] : deletion.scratchOf(h.dir, id)));
      }
      let failed = null;
      for (const file of files) {
        try { sessions.removeTranscript(file); } catch (e) { log(`${file} could not be deleted: ${e.message}`); failed = failed || e; }
        summaries.delete(file);
        touchedFile(file);
      }
      for (const f of also) { try { fs.rmSync(f.path, { recursive: true, force: true }); } catch (e) { log(`${f.path} could not be deleted: ${e.message}`); } }
      for (const h of homes()) { try { sessions.removePlanFiles(sessions.planDirOf(h.dir), id); } catch (e) { log(`the work plan files of ${id} could not be deleted: ${e.message}`); } }
      sent.drop(id);
      account.forget(id);
      unsent.drop(id);
      choices.drop(id);
      figures.forget(id);
      changed({});
      if (failed) throw failed;
    },
    /* What deleting each of `ids` removes, for the confirmation: [{ sessionId, what, scratch }]. The scratch folders
       are named apart, in `scratch`, and not in `what`: Agent Tower lists them for the user to tick and sends
       keepScratch, so that the delete leaves them to it. */
    describeDeletion: async (ids) => {
      const out = [];
      for (const id of [...new Set(Array.isArray(ids) ? ids : [])]) {
        if (!SESSION_ID.test(String(id || ''))) continue;
        /* Every copy of its transcript, as deleteSession() removes them, with the folder beside each. */
        const found = [];
        const plan = [];
        const started = [];
        const scratch = [];
        for (const h of homes()) {
          const files = sessions.transcriptCopies(id, { env: h.env });
          for (const f of files) { const m = sessions.measure(f); if (m) found.push({ path: f, kind: 'transcript', ...m }); }
          found.push(...sessions.sessionFilesOf(h.dir, id, files));
          for (const s of deletion.scratchOf(h.dir, id)) if (!scratch.includes(s.path)) scratch.push(s.path);
          plan.push(...sessions.planFilesOf(sessions.planDirOf(h.dir), id));
          /* The `claude --bg` sessions it started stay, and the confirmation says so (deletion.js). */
          if (files.length) for (const b of deletion.startedBy(h.dir, id)) if (!started.some((x) => x.id === b.id)) started.push(b);
        }
        const count = (kind) => found.filter((f) => f.kind === kind).reduce((n, f) => n + f.files, 0);
        const n = (k, one, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
        const subs = found.filter((f) => f.kind === 'subagent').reduce((k, f) => { try { return k + fs.readdirSync(f.path).filter((x) => x.endsWith('.jsonl')).length; } catch (_) { return k; } }, 0);
        const transcripts = found.filter((f) => f.kind === 'transcript').length;
        const parts = [
          ...(transcripts ? [n(transcripts, 'transcript')] : []), ...(subs ? [n(subs, 'sub-agent conversation')] : []),
          ...(count('tool output') ? [n(count('tool output'), 'saved tool output')] : []), ...(count('file checkpoint') ? [n(count('file checkpoint'), 'file checkpoint')] : []),
          ...(plan.some((f) => f.plan) ? ['the work plan'] : []), ...(found.some((f) => f.kind === 'debug log') ? ['the debug log'] : []),
        ];
        const kept = figures.measure(id);
        const bytes = found.reduce((k, f) => k + f.bytes, 0) + plan.reduce((k, f) => k + f.bytes, 0) + (kept ? kept.bytes : 0);
        const line = `${parts.length ? parts.join(', ') : 'session data'} (${deletion.size(bytes)})`;
        out.push({ sessionId: id, what: started.length ? `${line}. ${deletion.notDeleted(started)}` : line, scratch });
      }
      return out;
    },
    /* A copy of the whole conversation (copyOf), refused while a turn runs or waits in it, as Claude Code's panel refuses
       /fork then. */
    forkSession: async (id) => {
      const c = open.get(id);
      if (c && (c.status === 'working' || c.status === 'waiting')) throw new EngineError('busy', 'Claude is still working. Fork the session once it has finished.');
      return copyOf(id);
    },
    canForkBefore: () => true,
    /*
     * A copy of `id` made from before its typed message `messageId` (Claude Code's Fork session from here): the copy has
     * the history before that message, with its checkpoints, and goes on from there in a conversation of its own
     * (copyOf); the original is not touched. From before the first message it is a new conversation. It is made while
     * a turn runs too, as the panel makes it then: the copy ends before the message, and the turn goes on in the
     * original.
     * With `code` (Fork session and rewind code) the files are first put back as they were before the message, as the
     * panel does it, and the copy is made only once that worked; the copy's `codeRewind` then holds { skippedLinks,
     * text }, the panel's line on it, which it shows as a warning when files were skipped.
     */
    forkBefore: async (id, messageId, o = {}) => {
      const { at, before } = await placeBefore(id, messageId);
      if (!(o && o.code === true)) return copyOf(id, { at, before });
      const where = await elsewhereNow(id);
      if (where) throw new EngineError('elsewhere', `This conversation is open in ${where}; rewind it there.`);
      const { skippedLinks } = await rewindCode(id, before);
      const c = await copyOf(id, { at, before });
      c.codeRewind = { skippedLinks, text: rewind.doneText(skippedLinks) };
      return c;
    },
    canRewind: () => true,
    /* What a rewind can take back, as Claude Code's panel offers it: the code and the conversation, the code only, or
       the conversation only (rewindStage's `mode`). */
    rewindModes: () => rewind.MODES.slice(),
    /*
     * Rewinding to before a typed message, as Claude Code's panel does it. `mode`:
     *   'code'           the files go back to how they were before the message (rewind.js); the conversation stays
     *   'conversation'   a copy of the conversation that goes on from before the message takes its place: commit
     *                    resolves { id, cwd } of the copy, with its copiedFrom and copyNotice when it has them
     *                    (copyOf), the original is kept as it is, and the files stay
     *   'both'           the files, then the copy
     *   none             the conversation itself goes back, its files staying, as before there were modes: the next start
     *                    goes on from the record before the message (conversation.js rewindTo), for a page that names no
     *                    mode
     * Staging changes nothing on disk. For 'code' and 'both' it asks the program for a dry run and resolves
     * { messageId, tracked, files, insertions, deletions, modes, forks?, error?, skippedForFailedBackup? }: `tracked`
     * whether the program has a checkpoint for the message, `files` what the rewind changes (rewind.js filesOf),
     * `insertions` and `deletions` the lines it adds and removes in all, `modes` the modes commit can then take (the code
     * only where files differ from the checkpoint), `error` the program's reason when it has none,
     * `skippedForFailedBackup` (only when above 0) the number of files the rewind will not restore or delete because
     * their backup failed, which Claude Code's panel says in its box. A stage, and a commit that puts the files back,
     * go on while a turn runs, as the panel rewinds the code then too; a commit without a mode is refused then
     * (conversation.js rewindTo). For 'conversation' and none it resolves
     * { messageId, tracked: false, files: [], conversationOnly: true }. `forks` is true for 'both' and 'conversation',
     * whose commit makes the copy, as Claude Code's panel says. A copy is a new conversation when the message is
     * the first; without a mode the first message is refused. rewindCommit(id, { mode }) carries out the staged rewind,
     * in one of its `modes` given there instead; rewindClear() forgets it.
     */
    rewindStage: async (id, messageId, o = {}) => {
      const asked = o && o.mode !== undefined ? o.mode : '';
      if (asked && !rewind.MODES.includes(asked)) throw new EngineError('badRequest', `Unknown rewind mode: ${asked}`);
      const where = await elsewhereNow(id);
      if (where) throw new EngineError('elsewhere', `This conversation is open in ${where}; rewind it there.`);
      const place = await placeBefore(id, messageId);
      if (!asked && !place.at) throw new EngineError('unsupported', 'The conversation cannot be rewound to before its first message; start a new one instead.');
      if (!asked || asked === 'conversation') {
        staged.set(id, { ...place, mode: asked, modes: asked ? ['conversation'] : [''] });
        return { messageId: place.before, tracked: false, files: [], conversationOnly: true, ...(asked ? { forks: true } : {}) };
      }
      const c = open.get(id) || (await conversationOf(id));
      let answer;
      try { answer = await c.rewindFiles(place.before, { dryRun: true }); } catch (e) {
        throw new EngineError(e.code === 'elsewhere' ? 'elsewhere' : 'rewindFailed', rewind.failedText(e.message));
      }
      const check = rewind.checkOf(answer);
      const l = located(id, c.cwd);
      const shown = await rewind.stageOf(check, { configDir: l ? l.home.dir : '', sessionId: id, transcript: l ? l.file : '', messageUuid: place.before, cwd: c.cwd },
        'checkpointDiff' in ctx ? { diff: ctx.checkpointDiff } : {});
      const modes = rewind.modesOf(check);
      staged.set(id, { ...place, mode: asked, modes, check });
      return { messageId: place.before, tracked: check.canRewind, files: shown.files, insertions: shown.insertions, deletions: shown.deletions, modes,
        ...(asked === 'both' ? { forks: true } : {}), ...(check.error ? { error: check.error } : {}),
        ...(check.skippedForFailedBackup ? { skippedForFailedBackup: check.skippedForFailedBackup } : {}) };
    },
    rewindCommit: async (id, o = {}) => {
      const s = staged.get(id);
      if (!s) throw new EngineError('badRequest', 'No rewind of this conversation is staged.');
      const mode = o && o.mode !== undefined ? o.mode : s.mode;
      if (!s.modes.includes(mode)) {
        if (mode && rewind.MODES.includes(mode) && s.check) throw new EngineError('unsupported', s.check.error ? rewind.failedText(s.check.error) : 'No edits can be undone from here.');
        throw new EngineError('badRequest', `This rewind was not staged for ${mode ? `the mode ${mode}` : 'no mode'}.`);
      }
      const place = { at: s.at, before: s.before };
      if (!mode) {
        const c = open.get(id) || (await conversationOf(id));
        try { c.rewindTo(place); } catch (e) { throw new EngineError(e.code === 'busy' ? 'busy' : 'badRequest', e.message); }
        staged.delete(id);
        changed({ sessionId: id });
        return undefined;
      }
      const where = await elsewhereNow(id);
      if (where) throw new EngineError('elsewhere', `This conversation is open in ${where}; rewind it there.`);
      let skipped = 0;
      if (mode !== 'conversation') ({ skippedLinks: skipped } = await rewindCode(id, s.before));
      staged.delete(id);
      if (mode === 'code') { changed({ sessionId: id }); return undefined; }
      const copy = await copyOf(id, place, { takesPlace: true });
      changed({});
      return { id: copy.id, cwd: copy.cwd, ...(copy.copiedFrom ? { copiedFrom: copy.copiedFrom } : {}), ...(copy.copyNotice ? { copyNotice: copy.copyNotice } : {}),
        ...(skipped ? { warning: rewind.doneText(skipped) } : {}) };
    },
    rewindClear: async (id) => { staged.delete(id); },
    /* Keeps the model and effort a supervisor chose for a conversation, set when it next starts; false for an id that is
       not a session id. */
    keepSupervisorChoice: async (id, { model = '', effort = '' } = {}) => {
      if (!SESSION_ID.test(String(id || ''))) return false;
      choices.set(id, { ...(model ? { model: keptModel(model) } : {}), ...(EFFORTS.includes(effort) ? { effort } : {}) });
      return true;
    },
    userMessages: async (id) => {
      const file = fileOf(id);
      return file ? sessions.userMessagesOf(file, { figures: figures.of([id]) }) : [];
    },
    listModels: async () => listedNow(),
    defaultModel: async () => null,
    /* The model a new conversation in folder `cwd` starts on where it is given none (src/engines/index.js startModels):
       the one Claude Code's settings name (ANTHROPIC_MODEL, the folder's settings once it is trusted, the user's
       settings.json), as its row in the models the first channel's program listed last, else as they name it; Default
       where they name none, as the program then runs. */
    startModel: async ({ cwd = '' } = {}) => {
      const { ch, home, folder } = settingsPlace(cwd, '');
      const named = settingsModel(folder, home, { ...env, ...((ch && ch.env) || {}) });
      const row = modelRowOf(offeredOf(readModels()[ch ? ch.name : '']), named);
      return `${PROVIDER}/${row ? row.value : named || 'default'}`;
    },
    accountInfo: (sessionId) => account.accountInfo(sessionId),
    /* Asks the program of conversation `sessionId` for its figures again (account.js refresh()), for the Account and
       usage dialog as it opens; resolves with accountInfo(sessionId) once that has the answer. One of the remoteCalls,
       so that a window reads the answer from the host that runs the conversation rather than its own earlier copy. */
    refreshUsage: async (sessionId) => { await account.refresh(String(sessionId || '')); return account.accountInfo(String(sessionId || '')); },
    /*
     * Gives the transcripts of `ids` a later modification time before Claude Code's cleanup reaches them
     * (retention.js), in every Claude Code folder the channels use. `folders` are the folders a claude process may be
     * started in, whose project and local settings may shorten the retention. Resolves to the pass's counts.
     */
    keepFromCleanup: async (ids, { folders = [], marginDays } = {}) => {
      const mine = sent.all();
      const entries = [];
      /* The folders are read once for the pass: homes() reads the channels, and with them the user's Claude Code
         settings, each time, and a pass may keep thousands of conversations. */
      let dirs = null;
      for (const id of new Set(ids)) {
        if (!SESSION_ID.test(String(id || ''))) continue;
        if (!dirs) dirs = homes().map((h) => h.dir);
        for (const configDir of dirs) entries.push({ id, configDir });
      }
      const r = await retention.keep({ entries, folders, margin: marginDays, ours: (id) => open.has(id) || mine.has(id) });
      if (r.moved || r.errors) log(`${r.moved} file(s) given a later modification time to stay ahead of the transcript cleanup, ${r.errors} error(s)`);
      return r;
    },
    onDidChangeAccountInfo: (fn) => account.onDidChangeAccountInfo(fn),
    /* For the checks: the ids of the conversations the engine keeps an object of (`open`), of those it keeps a follower
       for (follow.js), and of those whose Account & usage entry holds the object (account.js holding()). */
    kept: () => ({ open: [...open.keys()], followers: [...followers.keys()], account: account.holding() }),
    /* A window signed the program in or out (claude auth login, logout): those that show the account read it again
       (onDidChangeAccountInfo), which accountInfo() reads from the files anew, a running conversation's too until its
       process answers initialize again. */
    accountChanged: async () => { account.accountChanged(); return true; },
    dispose: async () => {
      listingOver = true;
      sessions.flushOlder();
      sessions.flushList();
      if (settingsSub) { try { settingsSub.dispose(); } catch (_) { /* gone */ } settingsSub = null; }
      if (tableSub) tableSub.dispose();
      for (const c of open.values()) { try { c.dispose(); } catch (_) { /* gone */ } }
      /* A program let go of while a permission prompt or an MCP server's form was waiting, in its own turn or in a
         background subagent's, is killed shortly after it refuses the call or returns a result for it (conversation.js
         stopAsked()). One with work still running and no turn to finish, such as a background subagent, is killed once
         its wait to exit has passed. The engine waits for both. Otherwise the window it belongs to could close first
         and leave the program running with no one to answer it or see what it does. */
      const ending = [...open.values()].map((c) => { try { return typeof c.stopping === 'function' ? c.stopping() : null; } catch (_) { return null; } });
      open.clear();
      listeners.clear();
      heldThere.clear();
      for (const w of watchers.values()) { try { w.dispose(); } catch (_) { /* gone */ } }
      watchers.clear();
      for (const x of indexes.values()) x.dispose();
      indexes.clear();
      account.dispose();
      editor.dispose();
      await Promise.all(ending.filter(Boolean).map((p) => p.catch(() => {})));
    },
    /* The conversation host hands over: the programs that have something to finish go on for the next host to take
       on, and the engine lets go of the rest as dispose() does, the conversations left as they are. */
    suspend: async () => {
      listingOver = true;
      sessions.flushOlder();
      sessions.flushList();
      let kept = 0;
      for (const c of open.values()) {
        try { if (typeof c.leaveRunning === 'function' && await c.leaveRunning()) kept += 1; } catch (e) { log(`leaving ${c.id} to the next host: ${(e && e.message) || e}`); }
      }
      log(`left ${kept} program(s) running for the next conversation host`);
      /* What the send() of their messages resolved with reaches whoever waits on it, a window through the host, before
         this resolves and the host goes on to close what it has open: one pass of the event loop. */
      await new Promise((resolve) => setImmediate(resolve));
      if (settingsSub) { try { settingsSub.dispose(); } catch (_) { /* gone */ } settingsSub = null; }
      if (tableSub) tableSub.dispose();
      listeners.clear();
      heldThere.clear();
      for (const w of watchers.values()) { try { w.dispose(); } catch (_) { /* gone */ } }
      watchers.clear();
      for (const x of indexes.values()) x.dispose();
      indexes.clear();
      account.dispose();
      editor.dispose();
    },
    /* One conversation of a host that hands them over one at a time goes to the next host with its program as it runs
       (host.js leaveOut()), as suspend() leaves each: whether it can now (conversation.js leavesRunning()), and that
       leave, after which the engine lets go of the conversation as dispose() does. leaveOne() resolves whether the
       program was left so; one that was not finishes what it runs, its input closed (leaveRunning()). */
    leavesRunning: (id) => { const c = open.get(String(id)); return !!c && typeof c.leavesRunning === 'function' && c.leavesRunning() === true; },
    leaveOne: async (id) => {
      const c = open.get(String(id));
      if (!c || typeof c.leaveRunning !== 'function') return false;
      let left = false;
      try { left = (await c.leaveRunning()) === true; } catch (e) { log(`leaving ${c.id} to the next host: ${(e && e.message) || e}`); }
      /* What the send() of its messages resolved with reaches whoever waits on it before the conversation is let go. */
      await new Promise((resolve) => setImmediate(resolve));
      try { c.dispose({ why: 'it went to the next conversation host with its program' }); } catch (e) { log(`letting go of ${c.id}: ${(e && e.message) || e}`); }
      return left;
    },
    /* The runners an earlier host left (suspend()): one it left as it runs comes back with its conversation, opened here
       and taking the program on (conversation.js takeOver()), which start() lets go on (goOn()); one it kept finishing
       runs to its end, read from the end of its output so that its exit comes; any other is stopped. The conversations
       are opened one by one in the order given, and their programs taken on ADOPT_AT_ONCE at a time (ctx.adoptAtOnce
       for checks), since each reads its program's output again from its start, which the host waits for; the
       conversations come back in the order given, and one that fails to take its program on, or throws, stops that
       program alone. */
    adopt: async (children) => {
      /* A program an earlier host left running that is not taken on here (its checkpoint is of another format, its
         conversation is open here already, or the take-over failed) is not killed: it was left because it had something
         going. The processes file marks it as let go so that a conversation opened meanwhile waits for it as for a
         program an earlier window left (processes.js). */
      const letFinish = (child, k) => {
        try { if (!child.following) child.follow(Number.MAX_SAFE_INTEGER); } catch (_) { /* not read */ }
        try { if (child.stdin && !child.stdin.writableEnded) child.stdin.end(); } catch (_) { /* closed */ }
        try { processes.letGo(child.pid, true); } catch (_) { /* the entry stays as it was */ }
        if (typeof child.on === 'function') child.on('exit', () => { try { processes.ended(child.pid); } catch (_) { /* pruned later */ } });
        const later = k && typeof k.live === 'number' && k.live > LIVE_RUNNING ? `, its checkpoint being of format ${k.live}, which this build does not know` : '';
        log(`claude (pid ${child.pid}), which an earlier host left running ${(k && k.sessionId) || 'a conversation'}, is not taken on here${later}: its input is closed and it is left to finish its work`);
      };
      /* How the host before let go of a program, as its runner says (handedOver), for the log. */
      const how = (child) => (child.handedOver === true ? ' as it handed over' : child.handedOver === false ? ' as it stopped without handing over' : '');
      let n = 0;
      const taking = [];
      for (const child of Array.isArray(children) ? children : []) {
        const k = child && child.kept;
        const live = !!k && k.engine === PROVIDER && (k.live === LIVE_FORMAT || k.live === LIVE_RUNNING) && SESSION_ID.test(String(k.sessionId || '')) && typeof child.follow === 'function';
        if (live && !open.has(k.sessionId)) {
          let c = null;
          try { c = await conversationOf(k.sessionId, typeof k.cwd === 'string' && k.cwd ? k.cwd : undefined); } catch (e) { log(`opening ${k.sessionId} to take its program on: ${(e && e.message) || e}`); }
          taking.push({ child, k, c, ok: false });
        } else if (k && k.engine === PROVIDER && k.finishing === true && typeof child.follow === 'function') {
          n += 1;
          log(`claude (pid ${child.pid}), which an earlier host left finishing ${k.sessionId || 'a conversation'}, goes on until it exits`);
          if (typeof child.on === 'function') child.on('exit', () => { try { processes.ended(child.pid); } catch (_) { /* pruned later */ } });
          child.follow(Number.MAX_SAFE_INTEGER);
        } else if (k && k.engine === PROVIDER && typeof child.follow === 'function') letFinish(child, k);
        else if (child && typeof child.stop === 'function') child.stop(3000);
      }
      const takeOn = async (t) => {
        const { child, k, c } = t;
        if (c && typeof c.takeOver === 'function') {
          try { t.ok = (await c.takeOver(child, k)) === true; } catch (e) { log(`taking on claude (pid ${child.pid}) for ${k.sessionId}: ${(e && e.message) || e}`); }
        }
        if (t.ok) log(`claude (pid ${child.pid}), which an earlier host left running ${k.sessionId}${how(child)}, goes on here with its conversation from byte ${Math.max(0, Number(k.cut) || 0)} of its output (checkpoint format ${k.live})`);
        else if (child.exitCode === null && !child.signalCode) letFinish(child, k);
      };
      const atOnce = Number.isInteger(ctx.adoptAtOnce) && ctx.adoptAtOnce > 0 ? ctx.adoptAtOnce : ADOPT_AT_ONCE;
      let next = 0;
      const lane = async () => { while (next < taking.length) await takeOn(taking[next++]); };
      await Promise.all(Array.from({ length: Math.min(atOnce, taking.length) }, lane));
      /* Each conversation with the mark its checkpoint kept of the host's journal (resumesAt), which the host cuts its
         journal at, the conversation telling again what the program said after the checkpoint; without one, as
         before. */
      const out = taking.filter((t) => t.ok).map((t) => (t.k.mark !== undefined && t.k.mark !== null ? { conv: t.c, resumesAt: t.k.mark } : { conv: t.c, replaysTurn: '' }));
      if (n) log(`took on ${n} program(s) an earlier host left finishing a turn`);
      if (out.length) log(`took on ${out.length} program(s) an earlier host left running, with their conversations`);
      return { conversations: out, start: () => { for (const x of out) { try { x.conv.goOn(); } catch (e) { log(`going on with ${x.conv.id}: ${(e && e.message) || e}`); } } } };
    },
  };
  /* A window reaches the rewinds and the copy from before a message with all their arguments through the conversation
     host's engineCall, and rewindModes(), which the host's own calls do not have, through it alone. */
  engine.remoteCalls.push('rewindModes', 'rewindStage', 'rewindCommit', 'rewindClear', 'forkBefore', 'readHistory');
  /* canTemporary() and deleteTemporary(id) (temporary.js). */
  Object.assign(engine, temporary.create({ open, elsewhereNow, located, deleteSession: (id, o) => engine.deleteSession(id, o), log }).engine);
  /* folderTrust(cwd, channel) and trustFolder(cwd, channel) (trust.js), which a window calls through the conversation
     host. */
  Object.assign(engine, folders.engine);
  engine.remoteCalls = [...engine.remoteCalls, ...folders.callNames];
  /* Stops one of the processes that have conversation `id` open, the one a session list row's `procs` entry `proc`
     names, for the supervisors' Stop the old process; a window calls it through the conversation host. Promise of
     { stopped, work } (process-stop.js). */
  engine.stopProcess = (id, proc) => require('./process-stop').stopProcess(id, proc, { homes: homes(), conversations: open.values(),
    transcript: (sid) => fileOf(sid, open.has(sid) ? open.get(sid).cwd : undefined), log });
  engine.remoteCalls.push('stopProcess');
  return engine;
}

module.exports = { createEngine, modelInfo, ALIASES, LIST_MAX };
