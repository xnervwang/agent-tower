// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The engines behind Agent Plus's chat pages: OpenCode (src/engines/opencode/, OpenCode's server over ACP), Claude
 * Code (src/engines/claude/, the claude program over its stream-json input and output) and Codex
 * (src/engines/codex/, codex app-server). Each program runs its own harness, so its instructions files, hooks, skills
 * and plugins load as they do in its own panel. src/engines/index.js puts the engines behind one backend; the chat
 * pages see conversations and their events (the typedefs below) and do not know which engine runs one, except
 * through the fields named here.
 *
 * An engine's module exports createEngine(ctx) and returns an Engine.
 *
 * ctx (EngineContext):
 *   log(line)                  writes a line to the extension's log
 *   channels()                 the engine's channels from the current settings (src/engines/channels.js), the default
 *                              first; read it each time a process starts
 *   onDidChangeChannels(fn)    { dispose }; fn() after the user changes them
 *   storageDir                 the extension's storage folder for the engine's files
 *   env                        the environment the extension runs in; a program gets it with the channel's on top
 *
 * Engine:
 *   id, label                  'opencode' and 'OpenCode', 'claude' and 'Claude Code', 'codex' and 'Codex'
 *   loginArgs                  the arguments that sign in to the program's own account, such as ['auth', 'login']; the
 *                              extension runs them in a terminal after the channel's program and arguments, with its
 *                              environment, and never sees the account's tokens
 *   program()                  Promise of the program path used when a channel names none (found on PATH, or inside
 *                              the program's own VS Code extension), or '' when there is none
 *   owns(id)                   whether a conversation id is this engine's (a boolean or a Promise of one). Asked only
 *                              for an id the router has not seen listed or created, such as a tab VS Code restored,
 *                              which may be a conversation the engine started and that has had no message yet.
 *   listSessions(opts)         Promise of the engine's conversations, each SessionInfo: { id, title, cwd, createdAt,
 *                              lastActiveAt, status: 'working' | 'waiting' | 'idle', waitingFor?: { kind: 'permission' |
 *                              'question', tool }, lastUserAt, lastReplyAt }, times in epoch milliseconds, plus
 *                              `channel`, the channel the conversation last ran on, if the engine knows, and
 *                              `elsewhere` while other programs have it open: [{ kind, label, detail, running }] as a
 *                              session's `elsewhere` in docs/protocol.md, `kind` 'vscode' only for a program another
 *                              window of this extension drives, 'terminal', 'desktop', 'exec' (a background run) or
 *                              'other' (such as the agent's own panel), `label` a few words that read after "open in",
 *                              `detail` lines for the hover and `running` true while a turn runs there. opts, when
 *                              given, is { folders }: the folders whose conversations the caller wants, which an engine
 *                              that lists only its newest conversations lists in full
 *   onDidChangeSessions(fn)    { dispose }; fn({ sessionId }) when one changes, fn({}) when the list does
 *   createSession(cwd, opts)   Promise of a new Conversation. opts: { model?, channel?, effort? }, `model` without the
 *                              engine's prefix and `channel` a name from ctx.channels(). The program may start only
 *                              when the first message is sent.
 *   session(id, { cwd })       Promise of a Conversation for an existing conversation id
 *   runningElsewhere(id)       Promise of '' or a short phrase naming where the conversation runs now, such as "Claude
 *                              Code's panel"; the router then does not open it, so that one conversation is never
 *                              driven by two programs at once
 *   listModels()               Promise<ModelInfo[]>. For Claude Code and Codex, `providerId` is the engine's id and `id`
 *                              `<engine id>/<model>`; OpenCode's ids are its own `<provider>/<model>`.
 *   defaultModel()             optional: Promise of the model new conversations get, or null for the program's own
 *   renameSession(id, title), deleteSession(id), forkSession(id), userMessages(id)   optional, with canRename(),
 *                              canFork() saying whether they work
 *   accountInfo(sessionId)     optional: the engine's part of the session list's Account & usage section, returned at
 *                              once, in the shape of a source's accountInfo() in docs/protocol.md ({ rows, bars, links,
 *                              conversation }), or null; `sessionId` is the engine's conversation in front, or ''.
 *                              The chat pages pass it on as their source's accountInfo() for Claude Code and Codex
 *   onDidChangeAccountInfo(fn) optional, with accountInfo: fn() whenever accountInfo() would answer differently; returns
 *                              { dispose }
 *   dispose()                  Promise; stops every process the engine started
 *
 * Each Conversation has an `engine` field with its engine's id. Among its options() are { id: 'channel', name:
 * 'Channel', value, values } when the engine has more than one channel, and { id: 'effort', ... } when the model has
 * levels. Before the first message, setOption('channel', name) only changes where the program will run; after it, the
 * conversation goes on in the new channel's program, and setOption rejects when it cannot, for example while a turn
 * runs.
 *
 * In the AgentEvents below, a program's own tool names stay as they are (Bash, Edit, Read, shell, apply_patch, ...);
 * the chat page knows how to show the common ones.
 *
 * In the conversation host (src/agent-host/host.js). With agentPlus.chat.runInBackground on, the engines run in a
 * process of their own that outlives the windows, and a window sees them through src/agent-host/remote.js. An engine
 * there meets these conditions:
 *
 *   Its context is all it has (src/agent-host/context.js). Beside the fields above:
 *     spawn(command, args, { cwd, env })   starts the engine's program in a runner of its own and returns an object
 *                                shaped like child_process's ChildProcess (stdin, stdout, stderr, pid, exitCode,
 *                                signalCode, kill(), 'spawn', 'exit', 'close', 'error'). Every long-running program
 *                                starts through it, so that it outlives the host; a short command (a version check,
 *                                a listing) may still use child_process.
 *     env                        read when a program starts: the environment of the window that created or last
 *                                opened the conversation it starts for (of the window that configured the host last,
 *                                for anything else), without VS Code's own variables, SSH_AUTH_SOCK pointing at a link
 *                                the host keeps up to date
 *     dataDir                    a folder of the engine's own under ~/.agent-plus/engines/; storageDir is the first
 *                                window's storage folder
 *     log(line)                  the host's log; nothing a conversation says goes into it
 *   There is no vscode module, no window, and no other extension.
 *
 *   reportsPending: true says that each of its conversations sends a `pending` event listing what it still waits for
 *   once its turn is over (a timer or a loop it set, a monitor, a wake-up or a goal, a command or a subagent), again
 *   whenever that list changes, and empty once nothing is left. The host closes a conversation only when its engine
 *   says this, its latest list is empty, the program that runs only it (conversation processId(), when there is one)
 *   has no process of its own left, and no window has shown it for 30 minutes; otherwise it stays open until the user
 *   stops the host. Closing is dispose() with no turn running; session(id) later opens it again from the engine's own
 *   record, maybe hours later, and history() gives what that record holds.
 *
 *   Its events are enough to draw it. A window may attach at any time and is given the history() the host read when
 *   it opened the conversation, followed by every event since; nothing else of the engine reaches it except the
 *   conversation's fields (title, status, waitingTool, waitingKind, lastUserAt, lastReplyAt, cwd, getModel(),
 *   options(), commands(), attachments()), read after each event. A permission request or a question stays open with
 *   no window attached, without a time limit, until respondPermission() or respondQuestion() answers it; the first
 *   answer wins, and a later one gets false.
 *
 *   A host that restarts, crashes or hands over to a newer build takes over the programs of the one before it. An
 *   engine that can (OpenCode does) keeps a checkpoint with its program's runner (the spawned child's
 *   checkpoint(state)) and offers:
 *     adopt(children)            Promise of { conversations: [{ conv, replaysTurn }], start() }: of the runners an
 *                                earlier host left, `children` (each with `kept`, the engine's last checkpoint, and
 *                                follow(from) to read the program's output from byte `from`), it takes the one it
 *                                checkpointed and stops the others. Each conversation comes back as an object;
 *                                `replaysTurn` names the turn that was running, which start() tells again from its
 *                                first event before the output is read on, and the host drops what it had logged of it
 *     suspend()                  a last checkpoint, then the runners are let go of without stopping the programs
 *   An engine without them has its programs stopped when the host goes, and its conversations open again from its
 *   records.
 *
 *   Beyond the calls the window's proxies make for every engine, an engine may list remoteCalls (names of its own
 *   async methods a window may call: each goes to the host and its answer comes back) and remoteEvents (names of its
 *   on<Change>(fn) methods: the host listens and a window's listener hears each call), and a conversation
 *   remoteCalls (async methods, awaited in the host) and remoteFields (methods that answer at once, read in the host
 *   after every event and kept in the window's copy). Arguments and answers cross as JSON.
 *
 *   One process per conversation, still. The host holds a lease on each conversation it opens; runningElsewhere()
 *   still answers for the programs outside Agent Plus (the official panels, a terminal), and the router refuses those
 *   as before.
 */

/**
 * @typedef {{
 *   id: string,
 *   invokeId: string,
 *   name: string,
 *   vendor: string,
 *   providerId: string,
 *   contextWindow: number,
 *   maxOutputTokens: number,
 *   supports: {
 *     tools: boolean, parallelTools: boolean, images: boolean, documents: boolean,
 *     temperature: boolean, promptCache: boolean, reasoning: 'none' | 'effort' | 'always'
 *   },
 *   pricing?: { input: number, output: number, cacheRead?: number, cacheWrite?: number },
 *   known: boolean
 * }} ModelInfo
 * `invokeId` is the part of `id` after `providerId/`.
 * Prices are USD per million tokens. `known` is false when the numbers are defaults rather than from the catalog.
 */

/** @typedef {'endTurn' | 'toolUse' | 'maxTokens' | 'refused' | 'reasoningOnly'} StopReason */

/**
 * @typedef {(
 *   { kind: 'auth', message: string } |
 *   { kind: 'permission', message: string, action?: string } |
 *   { kind: 'modelNotEnabled', message: string } |
 *   { kind: 'throttled', message: string, retryAfterMs?: number } |
 *   { kind: 'contextTooLong', message: string } |
 *   { kind: 'badRequest', message: string, field?: string } |
 *   { kind: 'refused', message: string } |
 *   { kind: 'unavailable', message: string } |
 *   { kind: 'aborted', message: string } |
 *   { kind: 'stuck', message: string }
 * )} ProviderError
 */

/**
 * @typedef {{
 *   kind: 'edit' | 'write' | 'command' | 'read-outside' | 'other',
 *   tool: string,
 *   summary: string,
 *   detail?: string,
 *   path?: string,
 *   command?: string,
 *   diff?: { path: string, before: string, after: string },
 *   allowSession?: {
 *     label: string, rules: string[], directories: string[], mode?: string,
 *     destination: string, where: string, file: string
 *   }
 * }} PermissionRequest
 * `other` is any permission outside the four, such as fetching a web page or starting a subagent: `summary` names it and
 * `detail` carries its input.
 * `allowSession`, from Claude Code, says what the allowSession decision grants: `label` one line without a verb, such as
 * "Bash(npm test *) for this project (just you)", for a button that reads "Allow <label>"; `rules` each rule as the
 * settings file writes it, `directories` the folders it opens, `mode` a permission mode it switches to; `destination`
 * the program's name for where it is kept (localSettings, projectSettings, userSettings, session), `where` that place in
 * words and `file` the settings file ('' for the session). Without it the program offered nothing a page can name, and
 * a page may leave that choice out.
 */

/** @typedef {'allowOnce' | 'allowSession' | 'deny'} PermissionDecision */

/**
 * Events the agent core emits for one conversation; the UI draws from these and nothing else.
 *
 *   turnStart        `modelId` is `provider/model`. `unsolicited: true` marks a turn the agent began itself, with no
 *                    userMessage, after a subagent or a background command it waited for finished. `effort` is the
 *                    level the turn runs at; Claude Code gives the one its program applies when none was chosen, and
 *                    a turn that has to start the program comes once the program has said both, or after a short
 *                    wait without them.
 *   userMessage      `synthetic: true` says a plugin added the text for the model: a work-plan line, a turn-end
 *                    note. `attachments` names what was sent with the text. A replayed one carries `messageId`, the
 *                    agent's id of that message (rewinding goes by it).
 *   text, reasoning  a replayed one may carry the `at` of its message.
 *   at               in a replayed event, 0 says the engine does not know when it happened, and its row shows no time;
 *                    without `at`, a replayed event takes the time of the one before it.
 *   permission       `toolId` names the call that asked.
 *   usage            when the agent reports `contextWindow`, the share in use can be shown before the model list knows
 *                    the window.
 *   retry            the agent will call the model again in `waitMs`; `attempt` 0 says that call has started.
 *   options          all of the conversation's settings, sent again each time one of them changes.
 *   commands         the slash commands the agent offers; a message `/<name> args` runs one.
 *   compaction       the agent compacting the conversation: 'running', then 'completed' with the summary it wrote,
 *                    or 'failed' / 'cancelled'.
 *   subagent         a subagent of this conversation: its session `childId`, its title and status, `toolId` the call
 *                    of this conversation that started it, and `event` one text, reasoning, toolCall or toolResult
 *                    event of its own. `permission.subagent` and `toolCall.subagent` name the subagent
 *                    a request came from.
 *   question         a form the agent asks the user to fill in, answered with respondQuestion(); `questionSettled`
 *                    says how it was answered. Its `schema` is a JSON Schema object whose properties are strings,
 *                    enums, arrays of enums, numbers, integers or booleans. A question from a replay comes settled:
 *                    `settled` says how, and an accepted one carries the `answer` content.
 *   background       work the agent left running after its turn, such as a shell command it moved to the background:
 *                    'running' until the process exits, then 'done'. `kind` is 'shell' for a command; Claude Code's
 *                    are also 'monitor', 'agent' and 'session' (a `claude --bg` session, its `id` the job id).
 *   foreground       Claude Code: tool call `toolId`, a command or a subagent, has run in the foreground for a few
 *                    seconds; until its toolResult the conversation's runInBackground(toolId) can move it to the
 *                    background. `toolId` may name a subagent's call.
 *   pending          everything the conversation still waits for once its turn is over, each a PendingItem, sent whole
 *                    each time it changes and empty once nothing is left (see "In the conversation host" above).
 *   other            something of the agent's own that no type above carries, kept rather than dropped: `kind` is the
 *                    agent's own name for it (a Codex notification's method, for one), `title` one line for the user,
 *                    `text` and `detail` (any JSON) what opening the row shows. An event with the `id` of an earlier one
 *                    replaces it, so an item that changes (`status` running, then done or failed) stays one row. The
 *                    page draws every kind it has no drawing of its own for as a plain row; agents list the kinds worth
 *                    a drawing of their own with the page's owners.
 * @typedef {(
 *   { type: 'turnStart', turnId: string, at: number, modelId?: string, effort?: string, unsolicited?: true } |
 *   { type: 'userMessage', text: string, at: number, synthetic?: boolean, attachments?: Attachment[], messageId?: string } |
 *   { type: 'text', delta: string, at?: number } |
 *   { type: 'reasoning', delta: string, at?: number } |
 *   { type: 'toolCall', id: string, name: string, input: object, at: number, subagent?: { childId: string, title: string } } |
 *   { type: 'toolResult', id: string, content: string, isError: boolean, display?: object, at: number } |
 *   { type: 'permission', requestId: string, request: PermissionRequest, toolId?: string, subagent?: { childId: string, title: string } } |
 *   { type: 'permissionSettled', requestId: string, decision: PermissionDecision } |
 *   { type: 'question', requestId: string, message: string, schema: object, toolId?: string, subagent?: { childId: string, title: string },
 *     settled?: 'accept' | 'decline' | 'cancel', answer?: object } |
 *   { type: 'questionSettled', requestId: string, action: 'accept' | 'decline' | 'cancel' } |
 *   { type: 'usage', input: number, output: number, cacheRead?: number, cacheWrite?: number, contextUsed: number, contextWindow?: number, costUsd?: number } |
 *   { type: 'turnEnd', turnId: string, reason: StopReason | 'aborted' | 'error', at: number, error?: ProviderError } |
 *   { type: 'title', title: string } |
 *   { type: 'retry', attempt: number, waitMs?: number, error?: ProviderError, at: number } |
 *   { type: 'options', options: ConfigOption[] } |
 *   { type: 'commands', commands: Array<{ name: string, description: string }> } |
 *   { type: 'compaction', status: 'running' | 'completed' | 'failed' | 'cancelled', id?: string, summary?: string, error?: string } |
 *   { type: 'subagent', childId: string, title: string, status: 'running' | 'done' | 'stopped' | 'failed', toolId?: string, error?: string, event?: AgentEvent } |
 *   { type: 'background', id: string, kind: string, title: string, status: 'running' | 'done', pid?: number, at: number } |
 *   { type: 'foreground', toolId: string, at: number } |
 *   { type: 'pending', items: PendingItem[] } |
 *   { type: 'other', kind: string, title: string, text?: string, detail?: any, id?: string, status?: 'running' | 'done' | 'failed', at: number }
 * )} AgentEvent
 */

/**
 * Something a conversation waits for after its turn: a timer or a scheduled wake-up (`until`, epoch milliseconds, when
 * it is due), a loop, a monitor, a goal, a background command or a subagent. `label` is what the user would call it.
 * @typedef {{ kind: 'timer' | 'loop' | 'monitor' | 'wakeUp' | 'goal' | 'command' | 'subagent', until?: number, label: string }} PendingItem
 */

/**
 * Something sent along with a message's text, as the chat page names it: an image, a file the agent reads itself,
 * or a selection.
 * @typedef {{ kind: 'image' | 'file' | 'selection', name: string, path?: string }} Attachment
 */

/**
 * A file to send with a message: `path` is absolute on the machine the agent runs on. With `text`, it is a selection
 * of lines `startLine` to `endLine` (1-based) sent with that text; without, the agent reads the file itself.
 * @typedef {{ path: string, name?: string, mimeType?: string, text?: string, startLine?: number, endLine?: number }} FileRef
 */

/**
 * A per-conversation setting the agent offers, such as OpenCode's mode (build / plan) or effort.
 * @typedef {{ id: string, name: string, value: string, values: Array<{ value: string, name: string, description?: string }> }} ConfigOption
 */

/**
 * A conversation as an engine hands it to the chat page's host.
 *
 *   send             resolves with the turnEnd of the turn that took the message and never rejects. A message sent
 *                    while a turn runs waits for that turn to end, or, where the agent takes it sooner, goes into it
 *                    (Claude Code's goes in after a tool's result). `extra` may also be the images array alone.
 *   options          returns [] when the agent offers no settings.
 *   setOption        changes a setting from the next turn on.
 *   commands         its slash commands as the agent last offered them.
 *   respondPermission  answers a `permission` event; false when that request is no longer open. Claude Code takes a
 *                    third argument with 'deny', { message }: what the user tells the agent to do instead, which the
 *                    model reads in place of the call's result while the turn goes on (Claude Code's own "Tell Claude
 *                    what to do instead"); without it a denial stops the turn.
 *   respondQuestion  answers a `question` event; false when that request is no longer open.
 *   reload           used after a rewind.
 *   info             optional: Promise of [{ label, value }], rows for the conversation's information box beyond the
 *                    session, folder and program the chat page shows itself: the program's process, where it keeps the
 *                    conversation, its size on disk
 *   runsUnasked      optional: true when the conversation runs tools without asking first (Claude Code's
 *                    bypassPermissions mode, Codex's never-ask approval with full access, OpenCode with its permission
 *                    prompts off), false when it asks, null while that is not known. A message from another conversation
 *                    to one that answers true or null goes into its message box unsent, for the user to send.
 *   runInBackground  optional (Claude Code): moves the call a `foreground` event named to the background; resolves to
 *                    'moved', 'notFound' (it no longer runs in the foreground, or the program does not run), 'disabled'
 *                    (the session runs nothing in the background) or 'failed' (worth trying again).
 *   contextUsage     optional (Claude Code): Promise of what fills the context window, or null while the program does
 *                    not run: { model, totalTokens, maxTokens, percentage, autoCompactAt, categories: [{ id, name,
 *                    tokens, kind: 'used' | 'free' | 'buffer' | 'deferred' }], memoryFiles: [{ path, type, tokens }],
 *                    agents: [{ name, tokens }] }. `autoCompactAt` is the token count at which the agent compacts, 0
 *                    when it does not; 'deferred' categories are not loaded and not counted. With { estimate: true }
 *                    the program counts without asking the model, sooner and less exactly.
 *   stopBackground   optional: stops one item of what the conversation left running after its turn, named by the id its
 *                    events gave it: a `background` event's id, or a `subagent` event's childId. Promise of { ok, said },
 *                    `said` a sentence for the user when nothing was stopped. Claude Code's stops its commands,
 *                    monitors, subagents and `claude --bg` sessions; Codex's the commands it left running.
 * @typedef {{
 *   id: string, cwd: string, title: string, status: 'working' | 'waiting' | 'idle', waitingTool: string,
 *   waitingKind: '' | 'permission' | 'question',
 *   lastUserAt: number, lastReplyAt: number,
 *   on(listener: (ev: AgentEvent) => void): () => void,
 *   send(text: string, extra?: { images?: Array<{ mediaType: string, data: string, name?: string }>, files?: FileRef[] }): Promise<AgentEvent | null>,
 *   abort(): void,
 *   setModel(model: ModelInfo | string): Promise<void>,
 *   getModel(): string,
 *   options(): ConfigOption[],
 *   setOption(id: string, value: string): Promise<void>,
 *   commands(): Array<{ name: string, description: string }>,
 *   attachments(): { images: boolean, files: boolean, selection: boolean },
 *   respondPermission(requestId: string, decision: PermissionDecision, opts?: { message?: string }): boolean,
 *   respondQuestion(requestId: string, answer: { action: 'accept', content: object } | { action: 'decline' | 'cancel' }): boolean,
 *   history(): Promise<AgentEvent[]>,
 *   reload(): Promise<AgentEvent[]>,
 *   checkBackground(): void,
 *   info?(): Promise<Array<{ label: string, value: string }>>,
 *   runsUnasked?(): boolean | null,
 *   runInBackground?(toolId: string): Promise<'moved' | 'notFound' | 'disabled' | 'failed'>,
 *   contextUsage?(opts?: { estimate?: boolean }): Promise<object | null>,
 *   stopBackground?(id: string): Promise<{ ok: boolean, said: string }>,
 *   dispose(): void
 * }} Conversation
 */

const ENGINE_IDS = Object.freeze(['opencode', 'claude', 'codex']);
const STOP_REASONS = Object.freeze(['endTurn', 'toolUse', 'maxTokens', 'refused', 'reasoningOnly']);
const ERROR_KINDS = Object.freeze(['auth', 'permission', 'modelNotEnabled', 'throttled', 'contextTooLong', 'badRequest', 'refused', 'unavailable', 'aborted']);
const PERMISSION_DECISIONS = Object.freeze(['allowOnce', 'allowSession', 'deny']);

class EngineError extends Error {
  /* code: 'notFound' (no such program or engine), 'elsewhere' (another process runs the conversation), 'unsupported',
     or 'notKept' (the program never kept the conversation: one started here that sent no message before its program
     stopped; the error's `engine` names the engine, and `temporary` says whether it was started as a temporary one) */
  constructor(code, message) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
  }
}

module.exports = { ENGINE_IDS, STOP_REASONS, ERROR_KINDS, PERMISSION_DECISIONS, EngineError };
