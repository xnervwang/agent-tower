// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The engines behind Agent Tower's chat pages: OpenCode (src/engines/opencode/, OpenCode's server over ACP), Claude
 * Code (src/engines/claude/, the claude program over its stream-json input and output), Codex (src/engines/codex/,
 * codex app-server) and Antigravity (src/engines/antigravity/, Google Antigravity's agy acp over ACP). Each program
 * runs its own harness, so its instructions files, hooks, skills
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
 *   onDidChangeChannels(fn)    { dispose }; fn() after the user changes them. In the conversation host, after the
 *                              channels of the window that configured changed, or the machine's; fn runs in that
 *                              window's work, so what is worked out again for each conversation goes through
 *                              inConversation()
 *   inConversation(id, fn)     optional (the conversation host's): runs fn() with conversation `id` (the engine's own
 *                              id) in the work of the window it is in, so that env, channels() and the engine's own
 *                              settings in fn, after its awaits too, are that window's; the machine's channels and
 *                              settings, those of the newest build's windows (src/agent-host/context.js), when the host
 *                              knows no window for it. Returns what fn returns. Without it, fn() runs as it is
 *   windowOfConversation(id)   optional (the conversation host's): the name of the window the host knows conversation
 *                              `id` by, or '' when it knows none for it, as for a process taken over from an earlier
 *                              host that no window has opened yet. Without it, the engine cannot tell
 *   storageDir                 the extension's storage folder for the engine, in the VS Code profile of the window
 *   dataDir                    the engine's own folder for the whole machine, ~/.agent-tower/engines/<engine>
 *                              (src/engines/data-dir.js), the same in a window and in the conversation host: what the
 *                              engine keeps for every window goes there, after mergeOnce() brought in what the profiles'
 *                              storage folders held (profileStorageDirs(storageDir))
 *   env                        the environment the extension runs in; a program gets it with the channel's on top
 *   onDidChangeSettings(fn)    optional (Codex's and Claude Code's): { dispose }; fn() after the user changes one of the
 *                              engine's own settings (codexSettings(), claudeSettings()), so that an engine in the
 *                              conversation host is configured again
 *   codexSettings()            optional (Codex's): chat/src/host/codex-settings.js lists its fields. Among them, beside
 *                              wakeUps: wakeUpsOff, while wakeUps is false, why: 'restricted' | 'switch' |
 *                              'mode:<the token mode's label>' (Show Status words its NOT SENT from it); and trusted,
 *                              false while the window's workspace is not trusted, when no skill list is written for
 *                              skill search (src/engines/codex/skill-list.js)
 *   claudeSettings()           optional (Claude Code's): the window's settings for its conversations, read anew on each
 *                              call (chat/src/host/claude-settings.js): { detachedEndNotices, initialPermissionMode,
 *                              thinkingLevel, promptSuggestions }. `initialPermissionMode` is the mode a new
 *                              conversation starts in as Claude Code's own claudeCode.initialPermissionMode names it
 *                              ('manual', 'acceptEdits', 'plan', 'bypassPermissions', 'default', or '' for the program's
 *                              own); `thinkingLevel` is 'off' or 'default_on', what Thinking a new conversation starts with;
 *                              `promptSuggestions` false has its program make no prompt suggestions
 *
 * Engine:
 *   id, label                  'opencode' and 'OpenCode', 'claude' and 'Claude Code', 'codex' and 'Codex', 'antigravity'
 *                              and 'Antigravity'
 *   loginArgs                  the arguments that sign in to the program's own account, such as ['auth', 'login']; the
 *                              extension runs them in a terminal after the channel's program and arguments, with its
 *                              environment, and never sees the account's tokens
 *   signedIn(channelName)      optional (Antigravity, among its remoteCalls; chat/src/antigravity/index.js): Promise of
 *                              { signedIn, command, failed, account }, whether the program is signed in on the channel
 *                              of that name, and as which account, which Sign In to an Agent asks before it runs
 *                              loginArgs (chat/src/host/sign-in.js): signed in, no terminal opens unless the user picks
 *                              Sign In Again
 *   pluginReview(name)         optional (Antigravity, among its remoteCalls; chat/src/antigravity/index.js): Promise of
 *                              { applies, version, listed, enabled, path, command, failed }, whether agy 1.6.2 or later
 *                              loads that plugin on the first channel, as `agy plugin list --json` says; the window's
 *                              work plan asks it to tell when agy keeps the work plan plugin off until the user
 *                              reviews its hooks (chat/src/host/antigravity-work-plan.js)
 *   program()                  Promise of the program path used when a channel names none (found on PATH, or inside
 *                              the program's own VS Code extension), or '' when there is none. Codex's is the one its
 *                              VS Code extension ships, which its panel runs, and the first codex on PATH only when no
 *                              such extension has one; a channel that names a program runs that one. The window's work
 *                              plan pass installs the plugin with the same pick (src/engines/codex/index.js
 *                              defaultProgram). A view of the conversation host's engine (src/agent-host/remote.js)
 *                              rejects while no host answers: nothing is known of the program then
 *   owns(id)                   whether a conversation id is this engine's (a boolean or a Promise of one). Asked only
 *                              for an id the router has not seen listed or created, such as a tab VS Code restored,
 *                              which may be a conversation the engine started and that has had no message yet. An id
 *                              no engine owns goes to the one engine whose ids have its shape (src/engines/index.js
 *                              SHAPES: Codex's thread ids are UUIDs of version 7, where Claude Code's are of version
 *                              4 and OpenCode's start with ses_), so that it is that engine that says it has no record
 *                              of it; to OpenCode when none has.
 *   absent(id)                 optional: a Promise of whether the engine knows it has no conversation of that id, from
 *                              where owns() looks for one (Claude Code's transcripts, Antigravity's data folder); false
 *                              when it has one or cannot tell, as when that place cannot be read. The conversation host
 *                              asks it of the engine a conversation is opened with when owns() said no
 *                              (src/agent-host/host.js open, with its engine alone)
 *   listSessions(opts)         Promise of the engine's conversations, each SessionInfo: { id, title, cwd, createdAt,
 *                              lastActiveAt, status: 'working' | 'waiting' | 'idle', waitingFor?: { kind: 'permission' |
 *                              'question', tool, input? }, lastUserAt, lastReplyAt }, times in epoch milliseconds (`input`,
 *                              from Claude Code, what the call waited on is about: its command, file, address or pattern), plus
 *                              `channel`, the channel the conversation last ran on, if the engine knows, `live: true`
 *                              while the engine runs a program of the conversation's own now, whether a window shows the
 *                              conversation or not (absent once that program has stopped: Claude Code's gives it, from
 *                              its conversation's running(); an engine whose program keeps the conversation loaded, as
 *                              Codex's app-server keeps a thread and OpenCode's server a session, can give it the same
 *                              way), and
 *                              `elsewhere` while other programs have it open: [{ kind, label, detail, running }] as a
 *                              session's `elsewhere` in docs/protocol.md, `kind` 'vscode' for a program in another VS
 *                              Code window (one another window of this extension drives, and the agent's own panel
 *                              there), 'terminal', 'desktop', 'exec' (a background run) or 'other' (such as the agent's
 *                              own panel in this window), `label` a few words that read after "open in",
 *                              `detail` lines for the hover and `running` true while a turn runs there. An entry for
 *                              the agent's own official panel may also carry `official`, the agent whose panel it is
 *                              ('claude' for Claude Code's), and, when that panel is in the window the list is for (its
 *                              process descends from that window's extension host, opts.hostPid), `thisWindow: true`
 *                              with `pid`, the panel's process; an official panel of another window has no
 *                              `thisWindow`. Claude Code and
 *                              Codex give `elsewhere`. Codex's `running` is always true for a `codex exec`, and for any
 *                              other holder true while the latest turn of the conversation has not ended; the row's
 *                              `status` is then 'working', or 'waiting' while it waits for an approval. `status`
 *                              'waiting' with `waitingFor` comes from Claude Code for a conversation it runs or another
 *                              process runs (then `waitingFor` is only { kind }, read from the session records Claude
 *                              Code writes), and from
 *                              Codex as Codex lists the conversation (`tool` ''), with `tool` the name Codex's hooks give
 *                              the tool (Bash, write_stdin, request_permissions or mcp__<server>__<tool>): for one open
 *                              in this engine, its waitingTool (src/engines/codex/waiting-tool.js), as when its tab is
 *                              closed while it goes on in the conversation host; for one not open, as the work plan
 *                              plugin's mark says it waits for a permission.
 *                              A row may have `prompt`, the conversation's first message from the user, when its title
 *                              is another (a name the user gave it, or a title its agent made): the chat pages' history
 *                              list matches a search against it too. Claude Code's rows give it (sessions.js summarize),
 *                              and so do Codex rows titled by a name (mapper.js sessionInfoOf).
 *                              A Codex row's `title` is the name Codex gave it, else its first message as Codex's page
 *                              titles one it has no name for: the words after that message's last "## My request:" when
 *                              it went with files or the IDE's context (mapper.js requestOf). The conversation's title
 *                              is the same. Codex's rows also have (src/engines/codex/session-list.js and goals.js):
 *                                kind       'user', 'subagent' (its title the nickname Codex gave it) or 'background'
 *                                           (`codex exec`, and the threads Codex starts on its own to review an
 *                                           approval request, compact or review)
 *                                parentId   the conversation that started a subagent or a background run, when Codex
 *                                           names it
 *                                branch     the branch Codex recorded when the conversation started
 *                                worktree   the folder name of the other working tree of a window folder's repository
 *                                           that holds the conversation's folder
 *                                unseen     true while Codex holds the conversation as marked unread
 *                                detail     false while the engine has not read when the conversation's last turn
 *                                           ended and its last reply landed (it reads most after the listing): its
 *                                           lastActiveAt is then Codex's last write of it, and it has no lastUserAt
 *                                processes, procs   as docs/protocol.md has them, for the processes that hold it
 *                                           elsewhere (src/engines/codex/elsewhere.js), one place in `elsewhere` each
 *                                goal       its Goal, the objective cut to 240 characters, when it has one and it is
 *                                           known: read only for the rows on the screen (goalsOnScreen)
 *                                hover      lines for the row's hover, at most 6 of at most 200 characters, one for
 *                                           each kind of thing that still runs for it: "A
 *                                           sub-agent is still running", "A background command is still running", "A
 *                                           command it detached is still running", "A codex exec it started is still
 *                                           running", "A claude -p worker it started is still running", "A claude --bg
 *                                           session it started is still busy"
 *                                leftRunning  { detached, codexExec, workers, sessions, commands }, for one not open
 *                                           in this window: how many commands it detached, `codex exec` runs, `claude
 *                                           -p` workers and `claude --bg` sessions it started still run, and commands
 *                                           another Codex process still runs for it
 *                                named      true once Codex has named it, from its first message or by a rename;
 *                                           without it the title is the start of its first message
 *                                namedAt    when Codex last named it, epoch milliseconds: the time of its line in
 *                                           Codex's session index (src/engines/codex/items.js); absent when not known
 *                              Antigravity's rows have `namedHere`, true when the title came in a session update from
 *                              the agy that runs the conversation here, which is agy naming it (chat/src/antigravity).
 *                              Claude Code's rows have `branch`, `worktree` (the name under .claude/worktrees/), `hover`
 *                              and `leftRunning` too, the last as { detached, workers, sessions }: commands it detached,
 *                              `claude -p` workers and `claude --bg` sessions it started that still run.
 *                              opts, when given, is { folders, hostPid, background }: the folders whose conversations
 *                              the caller wants, which an engine that lists only its newest conversations lists in
 *                              full; the pid of the extension host of the window the list is for, which a window gives
 *                              when the engine runs in the conversation host (an engine in the window's own extension
 *                              host counts its process as that host); and `background`, true for a listing the
 *                              conversation host makes for its own parts, for which an engine starts no program and
 *                              keeps none running (Codex its app-server, OpenCode its server); Codex gives the rows
 *                              of its last listing when it has none running
 *   onDidChangeSessions(fn)    { dispose }; fn({ sessionId }) when one changes, fn({}) when the list does. Codex and
 *                              Claude Code call fn({ sessionId, released: true }) once nothing else holds a conversation
 *                              that session() refused as open elsewhere (src/engines/codex/elsewhere.js; Claude Code's
 *                              once the processes that have conversations open change), for a tab showing it to open
 *                              it then. Codex's fn({ sessionId }) comes at once (changes within 150 ms go as one) when
 *                              Codex makes or removes the conversation's lock file, and when what one not open here left
 *                              running changes; its fn({}) when Codex's records, its goals or session_index.jsonl
 *                              change, which it looks at every few seconds.
 *   createSession(cwd, opts)   Promise of a new Conversation. opts: { model?, channel?, effort?, temporary?, folders?, goal? },
 *                              `model` without the engine's prefix and `channel` a name from ctx.channels(). The program
 *                              may start only when the first message is sent. `folders`, the window's, are where
 *                              Antigravity's conversation works besides `cwd` (agy's additionalDirectories); the others
 *                              ignore them. `goal` true, for a conversation started for a goal, keeps Codex's goal
 *                              tools on in its thread, which a new one has off while Persistent mode stands for Goal
 *                              (src/engines/codex/model-offers.js); the other engines ignore it. `temporary` true starts
 *                              a temporary conversation (docs/protocol.md, Temporary conversations): Codex notes it with the
 *                              conversations sent no message, so that their `notKept` error says so; the other engines
 *                              ignore it. Codex's given no folder ('' or '/', as the window has none open) is a
 *                              conversation for which no thread is started and whose every message is refused, as
 *                              Codex's own page refuses it (src/engines/codex/no-folder.js): its id has the shape of
 *                              Codex's, its cwd is '', its sendBlocked() says why, and session() opens it again as it
 *                              was, still refusing, after the engine restarts (as adding the window's first folder
 *                              restarts the extension host). Codex's also takes `memories` ({ useMemories,
 *                              generateMemories }, the /memories dialog's switches), which its thread/start carries,
 *                              and `standby` true for a page that waits for its first message, as the chat sidebar's
 *                              empty view: no thread is started, nothing of it is kept and onDidChangeSessions is not
 *                              told of it, and its conversation's standsBy() says so (the others ignore it); with
 *                              `reopens` true as well, for a page VS Code brings back as it does a tab, it is kept, and
 *                              session() makes it again as it was, still with no thread. `replaces`, the id of such a
 *                              one a conversation is started in place of, takes that one's record away.
 *   session(id, { cwd, folders })   Promise of a Conversation for an existing conversation id. `folders`, the
 *                              opening window's, are where Codex's goes on when the folder it was recorded in is gone
 *                              (src/engines/codex/missing-cwd.js), also for one already open; the others ignore them.
 *                              Codex's opens without waiting for model/list, and its conversation sends 'options' again,
 *                              with the model's efforts, once the models are listed; the chat pages' host opens it in a
 *                              tab or the sidebar without waiting for the window's list of models either, as Codex's page
 *                              does (chat/index.js makeConversation).
 *   runningElsewhere(id)       Promise of '' or a short phrase naming where the conversation runs now, such as "Claude
 *                              Code's panel"; the router then does not open it, so that one conversation is never
 *                              driven by two programs at once
 *   listModels()               Promise<ModelInfo[]>. For Claude Code and Codex, `providerId` is the engine's id and `id`
 *                              `<engine id>/<model>`; OpenCode's ids are its own `<provider>/<model>`. Codex's, and
 *                              everything else of Codex's that reads its models (defaultModel, defaultChoice,
 *                              newConversationModel, serviceTiers, persistentModels, modelUpgrade, catalogModel), share one model/list
 *                              of the app-server while it is under way, with its answer or its failure; the next ask
 *                              after it settled sends another (src/engines/codex/model-catalog.js). Codex's is the first
 *                              channel's; a Codex conversation lists its own channel's (its listModels()).
 *   defaultModel()             optional: Promise of the model new conversations get, or null for the program's own
 *   defaultChoice({ sessionId?, channel? }), newConversationModel({ cwd?, model? })   optional (Codex,
 *                              src/engines/codex/page-info.js, among its remoteCalls): the model model/list marks as its
 *                              default with its default effort, as { model, effort } or null, of the channel of the open
 *                              conversation `sessionId`, else of `channel`, else of the first; and what a new
 *                              conversation in `cwd` runs, { model, effort, models: [{ id, name, efforts, defaultEffort }],
 *                              def }, for a page that starts one
 *   newConversationPolicy({ cwd })   optional (Codex, the conversation host's alone): Promise of the approval settings
 *                              a new conversation in folder `cwd` starts with when no mode is asked for, as a
 *                              conversation's policy() gives them, or null where Codex reports them only once it has
 *                              started the thread; read for a scheduled task that starts such conversations
 *   renameSession(id, title), deleteSession(id), forkSession(id), userMessages(id)   optional, with canRename(),
 *                              canFork() saying whether they work. Codex's renameSession rejects with an EngineError
 *                              'unsupported' for a conversation Codex keeps no record of to hold the name (one started
 *                              as ephemeral). Codex's deleteSession resolves with { children }, the ids of the
 *                              subagents deleted with it, and refuses one whose subagent is open or running.
 *                              deleteSession(id, { keepScratch: true }) leaves the conversation's scratch folders, which
 *                              Agent Tower then removes as the user chose (src/resources.js); Claude Code's and
 *                              Codex's engines take it, and for OpenCode the chat pages' source does instead
 *                              (chat/src/host/session-source.js).
 *   keepSupervisorChoice(id, { model, effort })   optional: keeps the model and effort a supervisor chose for a
 *                              conversation no window shows, for whichever window opens it next to set (Codex's also
 *                              sets it at once on one open in this window); true, or a Promise of it (Claude Code's and
 *                              Codex's), once kept, false for an id that is not one of the engine's conversations (or,
 *                              for Codex, with no storage folder or nothing chosen). All three engines have it.
 *   goalOf(id), setGoal(id, { objective?, status?, tokenBudget?, edit? }), pauseGoal(id), resumeGoal(id), clearGoal(id)
 *                              optional (Codex, src/engines/codex/goals.js): the conversation's Goal. goalOf Promise of
 *                              it read anew, or null when it has none; setGoal, pauseGoal (to 'paused') and resumeGoal
 *                              (to 'active') Promise of the Goal after the change; clearGoal Promise of whether there
 *                              was one to clear. A change to a conversation another process has open rejects with an
 *                              `elsewhere` error; a Codex without goals, or a status or token budget Codex does not
 *                              take, with 'unsupported', as does resumeGoal (or setGoal to 'active') on a goal that
 *                              spent its token budget, which Codex keeps stopped. setGoal with an objective that leaves
 *                              the goal active gives the conversation, when it is open here, a userMessage with `goal`,
 *                              unless `edit` says the user edited the goal. A "/goal <objective>" message is given and
 *                              read back as a userMessage of the objective with `goal`.
 *   goalsOnScreen(ids, from)   optional (Codex, src/engines/codex/goals.js, among its remoteCalls): the session list of
 *                              window `from` (any string naming it) shows the rows of conversations `ids` now, and no
 *                              others. listSessions() reads no goal: a row carries the goal last known for it, and only
 *                              the rows on the screen are read, once as each comes into view and again while it is in
 *                              view and due. Promise of how many reads that asked for
 *   markSeen(ids, seen)        optional (Codex): writes the session list's read mark into Codex's own read receipt,
 *                              read unless `seen` is false and unread then, so that Codex's app agrees with the list;
 *                              Promise of [{ sessionId, outcome: 'done' | 'skipped' | 'failed', reason }], 'skipped' for
 *                              a conversation Codex keeps no receipt for
 *   importSessions({ folders })   optional (Codex; Claude Code, among its remoteCalls): Promise of { archived, groups,
 *                              pinned, colors, unread } for the session list's one-time import (docs/protocol.md
 *                              importSessions), for the conversations of `folders`: from Codex's archive, sections and
 *                              Pinned section, or null when Codex cannot list them yet; from Claude Code's archive,
 *                              groups (with whether each is folded), unread marks, and Claude Code Plus's pins and
 *                              title colours (src/engines/claude/earlier-lists.js), or null when they cannot be read yet
 *   unarchive(id)              optional (Codex): Promise; takes the conversation out of Codex's archive. session() and
 *                              renameSession() do so themselves for one in it.
 *   describeDeletion(ids, { planDir })   optional (Codex): Promise of [{ sessionId, what, scratch }], what deleting each removes,
 *                              for the confirmation: Codex's record of it and of its subagents with their size on disk,
 *                              its work plan and wake-up in `planDir` when the caller gives it, the long pastes it was
 *                              sent ("the pasted text", "N pasted texts": the folders the chat page keeps them in,
 *                              src/engines/codex/pasted.js), and a word when it or a subagent is open elsewhere and so
 *                              is not deleted now; `scratch` lists the work plan plugin's scratch folders of it and of
 *                              its subagents, which deleteSession(id, { keepScratch: true }) leaves in place
 *   canTemporary(), deleteTemporary(id)   optional (Codex, src/engines/codex/temporary.js): canTemporary() true says
 *                              deleteTemporary(id) deletes a temporary conversation once Agent Tower asks. It never
 *                              rejects: Promise of { sessionId, outcome: 'done' | 'refused' | 'failed', reason, gone,
 *                              children, removed }, refused while it or one of its subagents is open in this window or
 *                              another process; `gone` says Codex had no record of it, `children` lists its subagents'
 *                              ids (deleted with it) and `removed` the work plan plugin's scratch folders that went
 *                              with it, relative to CODEX_HOME
 *   statusRows(opts)           optional (Codex, src/engines/codex/status.js): Promise of the lines for Show Status, each
 *                              starting with what it is about: the program, each channel's app-server, the work plan
 *                              plugin, then the lines of the engine's other parts. It starts nothing unless opts.start
 *                              is true, which starts the default channel's app-server first; opts.python (findPython's
 *                              answer, null for none) is the Python the plugin's copy is checked against, found anew when
 *                              not given. Called as a method of the engine.
 *   protocolCheck()            optional (Codex): { checked, channels: [{ channel, version, checked }] }, `checked` the
 *                              Codex version its protocol was checked against, and for each app-server started the
 *                              version it reported ('' when it said none) and whether that is the checked one
 *   contextWindowsKept(contextWindow?)   optional (Codex): Promise of [{ sessionId, title, model, window, next, reported }],
 *                              the open conversations whose context window Codex loaded them with differs from the one
 *                              the settings give now: `window` the model_context_window they were loaded with, `next` the
 *                              one they would get (0 for either: none given, Codex's own for the model), `reported` the
 *                              window Codex last reported (0 before any). `contextWindow` is the setting's value as the
 *                              window has it; without it the engine reads its own settings
 *   reloadUserConfig()         optional (Codex, a remote call): Promise of { reloaded: [channel], failed: [{ channel,
 *                              error }] }: each app-server the engine has started reads config.toml again, so that the
 *                              conversations it has loaded run the hooks trusted since from their next turn
 *                              (src/engines/codex/config-reload.js)
 *   stopProcess(sessionId, proc)   optional (Claude Code, among its remoteCalls; src/engines/claude/process-stop.js): stops
 *                              one of the processes that have the conversation open, the one `proc` names (an entry of a
 *                              session row's `procs`: { pid, startedAt, kind, ... }), for the Supervisor panel's Stop the
 *                              old process and the supervisors' stop of an idle one whose window is gone
 *                              (src/supervisors/process-stop.js). Only once it is that process: the engine's own program
 *                              of the conversation, stopped as the conversation stops it, or one whose session record still
 *                              names the conversation with the row's start and the start its pid has now. Never rejects:
 *                              Promise of { stopped: true, work } or { stopped: false, reason, work: [] }, `work` the
 *                              background work that ran in it and stopped with it, [{ id, type, description, command }]
 *   forkBefore(id, messageId, opts)   optional, with canForkBefore(): a new conversation with the history before the
 *                              typed message `messageId` (a userMessage event's messageId); resolves to it, with id and
 *                              cwd. opts.code true (for an engine whose rewindModes() has 'code') also puts the files
 *                              back as they were before that message, and makes the new conversation only once that
 *                              worked (it rejects otherwise); the new one then carries `codeRewind: { skippedLinks,
 *                              text }`, the files the engine left alone and its line on that, which the page shows as a
 *                              warning when skippedLinks is above 0. Without it the files stay as they are
 *   rewindModes(id)            optional: what a rewind of the conversation can take back, an array of 'both' (the code
 *                              and the conversation), 'code' (the files only; the conversation stays) and
 *                              'conversation' (the messages only; the files stay), or a Promise of one. An engine
 *                              without it that canRewind() rewinds the conversation only, as ['conversation']. OpenCode's
 *                              is ['both', 'conversation'].
 *   rewindStage(id, messageId, { mode }), rewindCommit(id, { mode }?), rewindClear(id)   optional, with canRewind():
 *                              rewinds the conversation to before a typed message, taking back what `mode` (one of
 *                              rewindModes(), 'conversation' when not given) names. Staging resolves { messageId,
 *                              tracked, files: [{ file, status, additions, deletions, patch }], insertions?, deletions?,
 *                              modes?, error?, restored?, counted?, forks?, conversationOnly?,
 *                              skippedForFailedBackup? }: `files` the files the rewind lists, a status of 'added',
 *                              'deleted' or 'modified' saying what it does to the file, and
 *                              'skipped' (one it will not write: a link, a second hard link, a file whose folder moved)
 *                              or 'unknown' (one whose copy it cannot read) one it leaves as it is; `insertions` and
 *                              `deletions` the lines it adds and removes across the files it changes; `modes` the modes
 *                              commit can then take (Claude Code's: the code ones only where files differ from the
 *                              engine's copy); `error` the engine's reason for having no copy of the files; `tracked`
 *                              false where the engine keeps no copies of the folder's files (then only the conversation
 *                              goes back); `restored` true when staging has already put them back (neither
 *                              OpenCode's nor Claude Code's does: OpenCode's lists the files from what OpenCode
 *                              recorded and stages only on commit, and Claude Code's only works out what commit will
 *                              do, which can take a few seconds when the conversation's program has to start first);
 *                              `counted` false where the files are listed without their lines or a status
 *                              (OpenCode's); `forks` true when commit will go on in a new conversation (below);
 *                              `skippedForFailedBackup` (Claude Code's, only when above 0) the number of files the
 *                              rewind will not restore or delete because their backup failed, which the page says before
 *                              the files ("N file(s) won’t be restored or deleted, because a backup failed."); and for
 *                              'conversation' `files` empty with `conversationOnly: true`.
 *                              Commit carries it out, in its `mode` when given (one of the staging's `modes`): 'both'
 *                              and 'conversation' remove the messages, 'code' leaves them and puts the files back. It
 *                              resolves undefined when the conversation goes on in place, or { id, cwd?, warning? } when
 *                              the engine goes on in a new conversation instead (Claude Code's panel forks the
 *                              conversation and keeps the old one as it was), which the page then opens, showing
 *                              `warning` (files left alone) as a warning. Clear undoes the staging, putting back what
 *                              staging restored. Each rejects when it cannot, with words the page shows as they are; an
 *                              EngineError 'unsupported' for a mode the conversation does not take, 'busy' for putting
 *                              files back while a turn runs where the engine waits for the turn (Claude Code's puts them
 *                              back then, as its panel does, and refuses only a rewind of the conversation in place),
 *                              'rewindFailed' when the engine could not put them back.
 *                              Once the files are back the engine sends the conversation an other event of kind
 *                              'codeRewind' whose title is its line on it, which the page draws as a line.
 *                              Codex's options also take
 *                              `scope: 'turn'`, the Undo on a turn's change card: that turn's files only, not those of
 *                              the turns after it, `messageId` then either the user message the turn answered or the
 *                              turn's id (the change card's `turnId`); and `reapply: true` with 'code', its Reapply,
 *                              which puts the turn's changes on again. Codex's 'code' puts nothing in its records: commit
 *                              only keeps what staging put back. When the files cannot go back, Codex's staging rejects
 *                              with EngineError 'rewindFailed', the files as they were: `message` the title Codex's panel
 *                              shows ('Undo requires a Git repository', 'No changes reverted', ...), `detail` the line
 *                              under it, `why` (as rewindCheck's) when no patch could be made, and where git refused
 *                              `root`, the working tree, and `result` { status, appliedPaths, skippedPaths,
 *                              conflictedPaths, output }, the paths relative to `root`
 *   rewindCheck(id, messageId, opts)   optional (Codex's): whether rewindStage with the same options would put the
 *                              files back, changing nothing: resolves { ok, why, files }, `why` '' when ok, else one of
 *                              'running' (not for a card's Undo, mode 'code' with scope 'turn', which goes on while a
 *                              turn runs), 'notGitRepo', 'outsideRepo', 'tooLarge', 'unknownChange', 'noTurn'. Codex's
 *                              forkBefore rejects opts.code with 'unsupported': the new conversation works in the same
 *                              folder as this one
 *   accountInfo(sessionId)     optional: the engine's part of the session list's Account & usage section, returned at
 *                              once, in the shape of a source's accountInfo() in docs/protocol.md ({ rows, bars, links,
 *                              conversation }), or null; `sessionId` is the engine's conversation in front, or ''.
 *                              The chat pages pass it on as their source's accountInfo() for Claude Code, Codex and
 *                              Antigravity (the quota of `agy usage --json`, chat/src/antigravity/usage.js)
 *   onDidChangeAccountInfo(fn) optional, with accountInfo: fn() whenever accountInfo() would answer differently; returns
 *                              { dispose }
 *   dispose()                  Promise; stops every process the engine started
 *                              (Codex's: and starts none after it, rejecting what would need its app-server)
 *   bedrockStatus(), detect(), restart(settings), info(), mcpList(), savedData(op, args), dataPaths(), credentials(),
 *   sessionStore()             optional (OpenCode's): what the engine's program answers with no conversation named, its
 *                              Amazon Bedrock status, finding and restarting its program, the program running, its MCP
 *                              servers, what it keeps on disk for a folder, its folders, credentials and session store
 *                              (chat/src/host/backend.js). The router gives these calls to the default engine
 *                              (src/engines/registry.js isDefault) when it has them, and to no other
 *   Codex's engine and conversations have more calls of their own (wake-ups, the work plan plugin, commands left
 *   running, readHistory), each described in its part of the engine; src/engines/codex/features.js lists the parts.
 *   Claude Code's engine has readHistory(id) too: the replay of the conversation's transcript, read without opening it.
 *   Among the work plan plugin's (src/engines/codex/plugin.js):
 *     pluginStatus({ python, channel? })  `installed.record`, on Linux and macOS with `python`: this machine's Python
 *                              file in the plugin's data directory, which machines sharing a home folder each keep
 *                              there: 'same', 'written' (the copy is current and the file was just written), or, while
 *                              the copy is not current, 'missing' or 'other'; installPlugin writes it.
 *     dropStrayPlugins({ channel?, installed? })   Promise of { dropped: [id], left: [{ id, said }] }: takes out of
 *                              config.toml, with Codex's config/batchWrite, the registration of each other copy of the
 *                              plugin Codex loads that no installed extension keeps (an uninstalled extension can leave
 *                              one registered), so that this extension's copy is loaded; its hooks' trust, cache and
 *                              plans are left. `installed(id)` says whether extension `id` is installed (a window gives
 *                              its editor's and the other editors' on the machine); without it, the editors'
 *                              extension folders on the machine are read. `left` names those still registered, `said`
 *                              why (src/engines/codex/plugin-strays.js).
 *
 *   Codex's own settings and the composer's lists (src/engines/codex/settings.js and account.js), all of them Promises
 *   and all of them remote calls. `o` is { sessionId?, channel?, cwd? }: a conversation open in this window, whose
 *   app-server, folder and thread are used, or else the channel (the default one when not named) and the folder:
 *     skillList(o)             { skills: [{ name, displayName, description, longDescription, path, scope, pluginId,
 *                              source: { kind: 'builtIn' | 'plugin' | 'project' | 'admin' | 'local', label }, mention }],
 *                              errors: [{ path, message }] }: the skills Codex has on, for `$` in the message box;
 *                              `mention` is { kind: 'skill', name, path }. o.forceReload makes Codex look again; o.all
 *                              gives the skills Codex has off too, each skill having `enabled`.
 *     setSkillEnabled({ path, enabled, ...o })   { effectiveEnabled }: skills/config/write, a 'skills' change
 *     mcpServers(o)            { servers: [{ name, enabled, configured, listed, pluginId, transport, command, args, url,
 *                              authStatus, status, startup, tools: [{ name, title, description }], toolsError,
 *                              serverInfo }] }: config.toml's servers with those plugins bring, `status` the state the
 *                              named conversation runs them in, `listed` whether Codex's status list has it (Codex's
 *                              MCP list shows only those). No server's env or headers. A conversation whose thread
 *                              the app-server has not loaded (one started with no folder has none) has the window's
 *                              servers, with no state of its own. A server that fails to start for a conversation gives
 *                              that conversation no event, as on Codex's page: these lists (`startup`) are where it
 *                              shows. Each server also has `config`, config.toml's entry as it is (env and headers
 *                              included, null for one not configured), for the edit form of Codex's settings page.
 *     setMcpServerEnabled({ name, enabled, ...o })   { filePath, status }
 *     writeMcpServer({ name, value, previous?, changedFields?, ...o })   { filePath, status }: writes server `name`'s entry
 *                              as Codex's MCP form does, whole when it is new (no `previous`) or removed (`value` null),
 *                              else field by field
 *     loginMcpServer({ name, clientRegistration?, ...o })   { authorizationUrl, loginId }: Codex's page's Authenticate,
 *                              the address for the caller to open; the end comes as a 'mcpServers' change with `login`
 *     reloadMcpServers(o)      {}: config/mcpServer/reload, the settings page's Restart extension; a 'mcpServers' change
 *     hookList(o)              { hooks: [{ key, eventName, handlerType, command, server, tool, matcher, source,
 *                              sourcePath, pluginId, enabled, trustStatus: 'managed' | 'untrusted' | 'trusted' |
 *                              'modified', currentHash, isManaged, timeoutSec, statusMessage }], errors, warnings }
 *     setHookState({ hooks: [{ key, enabled?, trustedHash? }], ...o })   { filePath, status }; `trustedHash` is the
 *                              hook's currentHash and trusts it, so that it runs outside the sandbox: only once the user
 *                              said yes to that
 *     pluginList(o)            { plugins: [{ id, name, displayName, description, marketplace, marketplacePath,
 *                              installed, enabled, version, source, ours, mention, icon }], errors }: `mention`, { kind:
 *                              'plugin', name, path: 'plugin://<id>' }, for an installed plugin that loads, else null;
 *                              `icon` { path, url } of the plugin's own icon, or null. Also `featureEnabled` (Codex's
 *                              plugins feature, on when not listed) and `marketplaces` [{ name, displayName, path,
 *                              pluginCount, configured, git, builtIn }] as Codex's Marketplace tab lists them
 *     setPluginEnabled({ id, enabled, ...o })   { filePath, status }
 *     installCodexPlugin({ pluginName, marketplacePath?, remoteMarketplaceName?, ...o })   { appsNeedingAuth, authPolicy },
 *     uninstallCodexPlugin({ id, ...o })   {}, addMarketplace({ source, refName?, sparsePaths?, ...o }),
 *     removeMarketplace({ name, ...o }), upgradeMarketplace({ name?, ...o })   { selectedMarketplaces, upgradedRoots,
 *                              errors }: Codex's plugin/install, plugin/uninstall and marketplace/ requests, each a
 *                              'plugins' change
 *     appList(o)               { apps: [{ id, name, description, developer, mention }] }: the apps (connectors) the
 *                              conversation can use, for `$` after the skills (app/list, those accessible and enabled);
 *                              `mention` is { kind: 'app', name, path: 'app://<id>' }, which send() takes as the others
 *     personalization(o)       { instructions: { path, exists, contents, hasOverride, overridePath }, memories:
 *                              { available: false } | { available: true, enabled, featureEnabled, generate, use,
 *                              fromToolAssisted, consolidatedThreads, ready } }: <CODEX_HOME>/AGENTS.md and Codex's
 *                              memories, `available` false when this Codex has no memories feature. The feature is
 *                              read with no thread, as Codex's page lists features, for a conversation as for the window
 *     saveInstructions({ contents, ...o })   { path }: writes <CODEX_HOME>/AGENTS.md
 *     setMemories({ enabled?, fromToolAssisted?, ...o })   the memories part after the change
 *     resetMemories(o)         {}: deletes every memory Codex keeps for the CODEX_HOME; only once the user said yes
 *     configFile({ create?, ...o })   { path, exists, created, warnings: [{ summary, details, path, range }] }:
 *                              <CODEX_HOME>/config.toml, made empty with create, and the configWarning notifications the
 *                              channel's app-server sent, one for each summary and file, the last 20
 *     signOut(o)               {}: signs the channel's Codex out of its account; only once the user said yes. Account &
 *                              usage changes with the account/updated that follows.
 *     feedbackKinds()          [{ id, label }], the six kinds of Codex's Share feedback dialog
 *     sendFeedback({ sessionId, classification, reason, includeLogs })   { feedbackId }: sends the report, the
 *                              conversation, the extension's version (tags.app_version) and, with includeLogs, Codex's
 *                              logs to OpenAI; only once the user said yes
 *     saveFeedback({ sessionId, classification, reason, includeLogs, savePath })   { savedPath, feedbackId }: the same
 *                              report kept in a ZIP file at `savePath` (absolute, not there yet), sent nowhere
 *     statusInfo(sessionId, { model? })   { sessionId, threadIds, channel, context: { used, window, percentLeft } | null,
 *                              limits: [{ limitId, limitName, section, windowMins, label, usedPercent, remainingPercent,
 *                              resetsAt }], alert: { severity: 'warning' | 'blocked', usedPercent, remainingPercent,
 *                              windowMins, window, resetsAt } | null, reached, spendCapReached, rateLimitUpsell, why, spend }:
 *                              what Codex's /status shows: the main limit's windows with a length and those of the limit
 *                              named for the conversation's model (or `model`); `section` heads that limit's windows,
 *                              `resetsAt` is epoch milliseconds (0 when Codex gave none), `alert` the window nearly used
 *                              up, `why` says why there are no limits; `spend` the model provider's spend this month as
 *                              providerSpend() gives it, or null, which takes the place of the limits and the alert
 *     providerSpend(o)         { channel, spend }: for the conversation `o` names (its id, or { sessionId?, fresh?,
 *                              channelFresh? }),
 *                              the spend of a model provider that reports its own usage, where Codex's page reads the
 *                              provider's usage for it: { provider, name, used, limit, unlimited, remainingPercent,
 *                              usedPercent, resetsAt, reached }, the amounts in US dollars as Codex writes them (limit ''
 *                              with none), or null; the conversation's own spend read anew with `fresh`, and its
 *                              channel's reading too with `channelFresh`
 *     authState(o)             { channel, authMethod: 'chatgpt' | 'apikey' | 'personalAccessToken' | 'amazonBedrock' |
 *                              'gcp' | null, openAIAuth, requiresAuth, email, planType, planName, workspace, userId }: how
 *                              the channel is signed in, as Codex's page tells its menus; changes come as
 *                              onDidChangeAccountInfo
 *     rateLimitUpsell(o)       { channel, upsell }: the usage banner the ChatGPT backend gave with the last reading of the
 *                              limits, its keys as Codex gives them, or null
 *     usageAndBilling(o | sessionId)   what Codex's Usage & billing settings show of the account: { channel, signIn:
 *                              { kind: '' | 'chatgpt' | 'apiKey' | 'amazonBedrock' | 'gcp', email, plan, planName,
 *                              workspace, required }, limits (as statusInfo's), reached, spendCapReached, usageAllowed,
 *                              spendCap: { used, limit, unit: 'usd' | 'credits', remainingPercent, resetsAt, unlimited } |
 *                              null, credits: { hasCredits, unlimited, balance } | null, resets: { available, credits:
 *                              [{ id, title, description, resetType, status, grantedAt, expiresAt }] | null } | null,
 *                              tokens: { today, lifetime, peakDaily, currentStreakDays, longestStreakDays, daily: [{ date,
 *                              tokens }] } | null, links: [{ id: 'plans', label, url }] for a personal plan, why }; `why`
 *                              says why there is no usage of a ChatGPT plan ('' when there is), and times are epoch
 *                              milliseconds; also `rateLimitUpsell` as rateLimitUpsell()'s, and `limits` every window of every
 *                              limit
 *     useLimitReset({ sessionId?, channel?, creditId?, idempotencyKey? })   { outcome: 'reset' | 'nothingToReset' |
 *                              'noCredit' | 'alreadyRedeemed' }: spends one of the account's usage resets (the one named,
 *                              else the next); only once the user confirmed, and with the same idempotencyKey to retry
 *                              that one attempt
 *     serviceTiers(o)          { available, model, tiers: [{ id, name, description, kind }], selected, saved, defaultTier,
 *                              profile }: the speeds Codex offers the model (the conversation's, or `o.model`, a
 *                              '[codex/]<id>' of model/list, such as the one a new conversation would run), named as
 *                              Codex's page names them (`kind` 'fast', 'ultrafast' or null), without those the account's
 *                              requirements turn off, `selected` the one in use (null for standard speed); `available` is
 *                              false but for a ChatGPT, personal access token or Amazon Bedrock sign-in
 *     setServiceTier({ sessionId?, channel?, tier })   { filePath, status, tier, threads }: writes config.toml's
 *                              service_tier (`tier` an id, or null for standard speed) and gives it to the channel's open
 *                              conversations, listed in `threads`, for their next turns
 *     persistentModels(o)      { models: [{ id, model, displayName, current }] }: the models that take the "persistent"
 *                              effort (Codex's Persistent mode), `current` for the conversation's own; none for a model
 *                              provider that takes no OpenAI sign-in or for a ChatGPT sign-in, as Codex's page offers it
 *     modelUpgrade({ sessionId?, channel?, model? })   null, or what a retiring model's banner says: { model, modelName,
 *                              replacement: { id, model, displayName, defaultReasoningEffort, efforts }, retirementAt
 *                              (epoch milliseconds) | null, hasRetired, upgradeCopy, modelLink, migrationMarkdown }; only
 *                              for a ChatGPT sign-in, and when the replacement is a model the account can use
 *     catalogModel({ sessionId?, channel?, model? })   null, or the model as model/list has it with the hidden models:
 *                              { id, model, name, efforts, defaultEffort, hidden }, for the pill of a conversation on a
 *                              hidden model, which listModels() leaves out
 *     onDidChangeCodexSettings(fn)   { dispose }; fn({ what, channel, ... }), `what` 'skills' (Codex says its skills
 *                              changed), 'mcpServers' (a server started or failed, with name, status, error, threadId,
 *                              or one was switched or written, or its sign-in ended, with `login` { success, error,
 *                              loginId }), 'serviceTier' (with `tier`, after setServiceTier, or with `threadId`
 *                              and `tier` when another client changed a conversation's speed), or 'hooks', 'plugins',
 *                              'memories', 'instructions', 'account' after one of the writes above
 *   A write that another layer of Codex's configuration overrides rejects, saying so.
 *
 *   An MCP server that wants a new sign-in (src/engines/codex/mcp-reauth.js), while config.toml's desktop setting
 *   mcp_startup_authentication is on, as Codex's page prompts for it; remote calls and a remote event, `o` as above:
 *     mcpReauthPrompts({ ...o, list? })   [{ channel, server, threadId }]: the channel's servers waiting; `list` reads
 *                              Codex's list of MCP servers too, as Codex's page does when it opens
 *     mcpReconnect({ ...o, server })   { url }: the server's sign-in begun, `url` its page for the caller to open;
 *                              refused in Codex's page's words when Codex cannot begin it
 *     onDidChangeMcpReauth(fn) { dispose }; fn({ channel, done?, failed? }) each time a channel's servers waiting change,
 *                              `done` and `failed` naming a server whose sign-in finished or did not
 *   Signing Codex in from its page (src/engines/codex/sign-in.js), the same way:
 *     signInState(o)           { needed, channel }: Codex has no credentials and its provider takes an OpenAI sign-in
 *     signInStart({ ...o, how: 'chatgpt' | 'deviceCode' })   { loginId, url, userCode? }: Codex's own sign-in begun,
 *                              `url` its page for the caller to open
 *     signInCancel({ ...o, loginId })   whether Codex cancelled it
 *     signInApiKey({ ...o, apiKey })    {} once Codex keeps the key (in its CODEX_HOME's auth.json)
 *     onDidChangeSignIn(fn)    { dispose }; fn({ channel, loginId, success, error }) each time Codex says a sign-in ended
 *   Codex's Windows sandbox setup (src/engines/codex/windows-sandbox.js), on Windows only, the same way:
 *     windowsSandbox({ ...o, fresh? })   what the page shows over its message box and what it keeps back: { channel, show,
 *                              requirement, readinessError, requirementsError, updateUnavailable, pending, phase, errorCode,
 *                              retry, backup, success, block }, `block` the sentence a message is kept back with, ''
 *     windowsSandboxSetup(o)   the setup Codex's page's Continue runs; the view once it ended
 *     windowsSandboxRetry(o)   Try again of a check that failed; windowsSandboxDismiss(o) the banner's ×
 *     onDidChangeWindowsSandbox(fn)   { dispose }; fn({ channel }) each time what a page of that channel shows may change
 *
 * Each Conversation has an `engine` field with its engine's id. A read-only `takenSignal` true (Claude Code's and
 * OpenCode's) says that a message that begins a turn has a userMessageTaken once its program takes it, and none when no
 * program takes it (AgentEvents); the conversation host's view of one in a window says the same. A read-only
 * `steerSignal` true (Codex's) says that a message steered into the turn that runs has a userMessageTaken of the
 * message's `clientId` once the program took it into that turn (Codex answered its turn/steer), and none while it has
 * not or when it did not: one Codex will not take into the turn waits in its queue or starts a turn of its own. The
 * conversation host's view of one in a window says the same. Among its options() are { id:
 * 'channel', name: 'Channel', value, values } when the engine has more than one channel, and { id: 'effort', ... } when
 * the model has levels. Before the first message, setOption('channel', name) only changes where the program will run; after it, the
 * conversation goes on in the new channel's program, and setOption rejects when it cannot, for example while a turn
 * runs.
 *
 * In the AgentEvents below, a program's own tool names stay as they are (Bash, Edit, Read, shell, apply_patch, ...);
 * the chat page knows how to show the common ones.
 *
 * In the conversation host (src/agent-host/host.js). With agentTower.chat.runInBackground on, the engines run in a
 * process of their own that outlives the windows, and a window sees them through src/agent-host/remote.js. An engine
 * there meets these conditions:
 *
 *   Its context is all it has (src/agent-host/context.js). Beside the fields above:
 *     spawn(command, args, { cwd, env })   starts the engine's program in a runner, a process that holds up to 8
 *                                programs, each with its own folder and connection (src/agent-host/runner.js
 *                                CARRY_MAX), and returns an object
 *                                shaped like child_process's ChildProcess (stdin, stdout, stderr, pid, exitCode,
 *                                signalCode, kill(), 'spawn', 'exit', 'close', 'error'). Every long-running program
 *                                starts through it, so that it outlives the host; a short command (a version check,
 *                                a listing) may still use child_process.
 *     env                        read when a program starts: the environment of the window that created or last
 *                                opened the conversation it starts for (of the window that configured the host last,
 *                                for anything else), without VS Code's own variables, SSH_AUTH_SOCK pointing at a link
 *                                the host keeps up to date
 *     dataDir                    as in a window, ~/.agent-tower/engines/<engine>; storageDir is the storage folder
 *                                of the window that configured the host first
 *     log(line)                  the host's log; nothing a conversation says goes into it
 *     journalMark(id)            where the host's journal of conversation `id` stands now: { epoch, seq }, seq the
 *                                number of the last event the host has from it; null when the host has no journal of
 *                                it. Read as a checkpoint is written (below) and kept in it as it is
 *   There is no vscode module, no window, and no other extension.
 *
 *   reportsPending: true says that each of its conversations sends a `pending` event listing what it still waits for
 *   once its turn is over (a timer or a loop it set, a monitor, a wake-up or a goal, a command or a subagent), again
 *   whenever that list changes, and empty once nothing is left. The host closes a conversation only when reportsPending
 *   is true, its latest list is empty (or it has sent none, and no background command or subagent its events reported
 *   runs), and it has had no window attached for 30 minutes (the host's idleConversationMs); otherwise it stays open
 *   until the user stops the host. Closing stops the conversation's
 *   program, and the host looks at nothing but that list, so the list has to name everything the conversation left
 *   running that ends with the program. Closing is dispose() with no turn running; session(id) later opens it again
 *   from the engine's own record, maybe hours later, and history() gives what that record holds. dispose() may be
 *   given { why }, the host's reason for letting the conversation go, which an engine logs as what stopped its program
 *   (Claude Code's does); one given nothing says the conversation was closed. A conversation that keeps an idle
 *   program for no window can stop it before the host closes it, staying open (setShown below).
 *
 *   The host gives `why` whenever it closes a conversation: "nothing pending and not shown for 30 min" (the idle close
 *   above), "the conversation was deleted", "the conversation host stopped" (with a turn maybe running, which the host
 *   stops first), or "the conversation host let go of it". A window's dispose() of its own copy passes nothing.
 *
 *   Its events are enough to draw it. A window may attach at any time and is given the history() the host read when
 *   it opened the conversation, followed by every event since; nothing else of the engine reaches it except the
 *   conversation's fields (title, status, waitingTool, waitingKind, waitingInput, turnRunning where it has one,
 *   lastUserAt, lastReplyAt, cwd, getModel(), options(), commands(), attachments(), and queueActions() where it has
 *   takeBack()), read after each event. A permission request or a question stays open with
 *   no window attached, without a time limit, until respondPermission() or respondQuestion() answers it; the first
 *   answer wins, and a later one gets false.
 *
 *   A host that restarts, crashes or hands over to a newer build takes over the programs of the one before it. An
 *   engine that can (OpenCode and Codex do) keeps a checkpoint with its program's runner (the spawned child's
 *   checkpoint(state), true once written; `state` names the engine as `engine`) and offers:
 *     adopt(children)            Promise of { conversations: [{ conv, replaysTurn } or { conv, resumesAt }], start() }:
 *                                of the runners an earlier host left, `children` (each with `kept`, the engine's last
 *                                checkpoint, `handedOver`, whether that host let go of it rather than ending without
 *                                doing so, and follow(from) to read the program's output from byte `from`), it takes
 *                                the one it checkpointed and stops the others. Each conversation comes back as an
 *                                object, its turnRunning as at that checkpoint. `replaysTurn` names the turn that was
 *                                running, which start() tells again from its first event before the output is read on,
 *                                and the host drops what it had logged of it. `resumesAt` is the journalMark() kept with
 *                                that checkpoint: the host drops what it logged after it, and start() tells again
 *                                everything after the checkpoint; a journal that ends there goes on as it is. One of the
 *                                two at most
 *     suspend()                  a last checkpoint, then the runners are let go of without stopping the programs
 *   A host may end without suspend(), so an engine whose programs are to go on after a crash keeps the checkpoint up to
 *   date while they run: written at once before a message goes to the program or a turn starts, as a turn ends, as the
 *   program asks something and once its answer is written, as work in the background starts or ends, and after any event
 *   the engine gives that the program's output will not give again (a userMessage, a turnEnd of its own, a
 *   historyReplaced); otherwise within half a second of a change. A checkpoint read for resumesAt holds the byte of the
 *   output read so far and the journalMark() taken in the same moment, when every event of the output before that byte
 *   has been given and none after. A host that asks a program to stop (child.stop(), kill() with SIGTERM or SIGKILL)
 *   removes its checkpoint, and checkpoint() is false from then on; a checkpoint whose format an engine does not know is
 *   one it leaves the program to finish rather than stops, where it can.
 *   An engine without them has its programs stopped when the host goes, and its conversations open again from its
 *   records. Claude Code's engine has both. A program that has answered initialize and has something going is left as it
 *   runs, its input open: a turn, a permission prompt or a question waiting, messages queued, work in the background, a
 *   prompt it scheduled; an idle one stops, and the next message starts it again on the next host's build. Its adopt()
 *   gives back its conversation with no `replaysTurn`: the conversation reads the program's output again from its start
 *   up to where the host before had read it, which tells it nothing new, and after start() goes on from there, so that
 *   the journal goes on as it was, a prompt the host before had not answered is answered here, and the next message
 *   goes to the same program. A program still starting, or whose input was closed already, that runs a turn or has
 *   messages it has not started on gets its input closed and finishes them, while the others stop; adopt() lets it run
 *   to its end, reading none of its output, and gives back no conversation for it: that one opens again from its
 *   transcript, a message sent to it waits until the program has exited, and the turns the program added show once it
 *   has. Either way the send() of each message a program kept has resolves with null as it is let go of. Codex's engine
 *   leaves each app-server one of whose conversations has something going (a turn, a request waiting, messages in
 *   Codex's queue, work in the background, an active goal) as it runs, its input open, and stops the others; its adopt()
 *   gives back each conversation of an app-server it takes on, the one whose turn was running with `replaysTurn`, as
 *   OpenCode's does. A message it never wrote to an app-server is left to whoever sends it again (unsent()), its send()
 *   unanswered.
 *
 *   Beyond the calls the window's proxies make for every engine, an engine may list remoteCalls (names of its own
 *   async methods a window may call: each goes to the host and its answer comes back) and remoteEvents (names of its
 *   on<Change>(fn) methods: the host listens and a window's listener hears each call), and a conversation
 *   remoteCalls (async methods, awaited in the host) and remoteFields (methods that answer at once, read in the host
 *   after every event and kept in the window's copy). Arguments and answers cross as JSON.
 *
 *   One process per conversation, still. The host holds a lease on each conversation it opens; runningElsewhere()
 *   still answers for the programs outside Agent Tower (the official panels, a terminal), and the router refuses those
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
 *   { kind: 'usageLimit', message: string } |
 *   { kind: 'contextTooLong', message: string } |
 *   { kind: 'badRequest', message: string, field?: string } |
 *   { kind: 'refused', message: string } |
 *   { kind: 'unavailable', message: string } |
 *   { kind: 'aborted', message: string } |
 *   { kind: 'stuck', message: string } |
 *   { kind: 'notStarted', message: string } |
 *   { kind: 'notInstalled', message: string, notInstalled: true, engine: string } |
 *   { kind: 'exited', message: string, exitCode?: number, signal?: string, stderr?: string }
 * )} ProviderError
 * 'notInstalled' ends a turn whose program could not start because the agent's own program is not installed: none was
 * found, or the one found cannot be run (Claude Code's, launch.js notInstalledError). Its message is the start's, as
 * a 'notStarted' one's is; `engine` names the agent, which a page offers to install by. An engine whose error of another
 * kind says so carries `notInstalled: true` and `engine` with it as well: the page goes by those two.
 * Claude Code's 'exited' error of a program that wrote to its error output has that output as its message and in
 * `stderr`, with its `exitCode` or `signal`, which the message then no longer names.
 * Codex's error of a turn that failed in a way its panel offers to resume carries `resumable: true`, live and replayed.
 * Codex's error of a turn that failed because the server was overloaded or out of capacity carries `busy: true`.
 * Codex's error of a turn stopped for biology, for cybersecurity or for a misaligned agent carries `banner: true`: its
 * page tells of the stop by a banner over the message box, and the turn's end gets no notice in the log.
 * 'usageLimit' is a turn stopped at the account's usage limit: its message is the whole line the page shows, with no
 * label in front, and the page's notice of it is information (level 'info'), as Codex's page tells of it, carrying
 * `errorKind: 'usageLimit'` (chat/src/ui/view-model.js).
 */

/**
 * @typedef {{
 *   kind: 'edit' | 'write' | 'command' | 'read-outside' | 'other',
 *   tool: string,
 *   summary: string,
 *   detail?: string,
 *   path?: string,
 *   command?: string,
 *   cwd?: string,
 *   diff?: { path: string, before: string, after: string },
 *   allowSession?: {
 *     label: string, rules: string[], directories: string[], mode?: string,
 *     destination: string, where: string, file: string
 *   },
 *   places?: Array<{ destination: string, where: string, file: string, hint: string, label: string }>,
 *   noAllowSession?: true,
 *   choices?: Array<{ id: string, label: string, description?: string }>,
 *   plan?: string,
 *   heading?: string,
 *   title?: string,
 *   url?: string,
 *   destinationUrl?: string,
 *   paths?: string[],
 *   toolName?: string,
 *   riskLevel?: string,
 *   subtitle?: string,
 *   params?: Array<{ name: string, label: string, value: any }>,
 *   question?: string,
 *   questionClassic?: string,
 *   query?: string,
 *   allowedDomains?: string[],
 *   blockedDomains?: string[],
 *   host?: string,
 *   outsideSandbox?: true,
 *   input?: object,
 *   files?: Array<{ path: string, movePath?: string, kind: 'add' | 'delete' | 'update', added: number, removed: number, tooLarge?: true, patch?: string }>
 * }} PermissionRequest
 * Codex's approval to edit files lists each file in `files`: its lines added and removed, and its git-style diff in `patch`
 * unless it is past the preview limit (`tooLarge`).
 * `other` is any permission outside the four, such as fetching a web page or starting a subagent: `summary` names it and
 * `detail` carries its input.
 * `allowSession`, from Claude Code, says what the allowSession decision grants: `label` one line without a verb, such as
 * "Bash(npm test *) for this project (just you)", for a button that reads "Allow <label>"; `rules` each rule as the
 * settings file writes it, `directories` the folders it opens, `mode` a permission mode it switches to; `destination`
 * the program's name for where it is kept (localSettings, projectSettings, userSettings, session), `where` that place in
 * words and `file` the settings file ('' for the session). Without it, and without `noAllowSession`, the program offered
 * something a page cannot name, and the answer keeps words of its own. `places`, from Claude Code, when the grant names rules or folders the user may keep
 * elsewhere: each place by the same names, in the order a page goes through them (Claude Code's own: localSettings,
 * userSettings, projectSettings, session), with `where` and `file` as above, `hint` the line Claude Code's prompt shows
 * for it and `label` allowSession's label were it kept there.
 * `noAllowSession`, from Claude Code, marks a request its panel answers with no allowSession at all: the program
 * suggested nothing to keep, as for a long chain of commands, or asked for no such answer. The request then has
 * neither `allowSession` nor `places`, and a page leaves that answer out, as the panel does.
 * `cwd`, from Codex, is the folder of the command it asks about. Codex's `tool` is the name its hooks give the tool:
 * Bash or write_stdin for a command, request_permissions for permissions, mcp__<server>__<tool> for an MCP tool.
 * `choices`, from Codex, are the answers it offers, in its order, for a page to draw in place of the three decisions:
 * `id` is what respondPermission() takes in place of a decision, `label` the answer in words, `description` a line more
 * for its hover, such as that Codex keeps the rule in its own settings. A file change has four: accept,
 * acceptForSession, decline (Codex carries on) and cancel (the turn stops). A command has accept, a rule for the
 * commands that start the same way when Codex proposes one that fits on a line (acceptWithExecpolicyAmendment), decline
 * and cancel; a command that asks for network access has accept, acceptForSession, Always allow for the first host rule
 * Codex proposes that allows one (applyNetworkPolicyAmendment:allow:<host>), decline and cancel. Both go by the kind of
 * request as Codex's panel does, not by the decisions Codex lists. A request for permissions (network access, folders
 * to read or write) has three: allowOnce, allowSession and deny. Without `choices`, the three decisions are all there
 * is. Codex's `destinationUrl` is the web address a network approval asks to connect to (`<protocol>://<host>`, for
 * http and https only), which `title` names; its `paths` are the paths a permissions request names in `title`, in that
 * order, for a page to draw them. An MCP tool's call gives `riskLevel` (Codex's 'low' or 'high'), `subtitle` (Codex's
 * line under the question), `params` (the call's parameters, each { name, label, value }, `value` as Codex gives it)
 * and, for a connector's tool, `toolName`, the tool's name in `title` ("Allow <connector> to run <tool> tool?"), which
 * Codex's panel sets in bold.
 * `heading` and `title`, from Codex, are what its own panel shows: `heading` the card's top line (Terminal, Internet
 * access, Edit files, Permissions), `title` the question the card asks, which a page shows in place of its own "Allow
 * <tool>?". A command's `title` is the reason Codex gave for it when it gave one, and is then the same as `detail`.
 * `question`, from Claude Code, is the question its panel's new look asks in place of "Allow <tool>?" ("Allow fetching
 * this URL?", "Allow this web search?", "Allow network connection to this host?", "Run outside sandbox?", "Enter plan
 * mode?"), and `questionClassic` the one its older look asks where that differs. What such a request is about comes in
 * fields of its own, which `detail` then carries in place of the call's whole input: `url` the address WebFetch fetches,
 * which a page shows and does not open; `query` what WebSearch searches for, with `allowedDomains` the only sites it
 * searches and `blockedDomains` those it leaves out; `host` the host SandboxNetworkAccess connects to. `outsideSandbox`
 * marks a command the model asks to run outside the sandbox. `input`, from Claude Code, is the call's input as the
 * program gave it, on an `other` request whose `detail` is that input's JSON: its panel's new look shows it as a box of
 * the input's fields. A Read's `other` request names the file it reads in `path`. A Glob's or Grep's `read-outside`
 * request carries its `input` too, from which its card shows what it searches for.
 * `url`, from Codex, is the page an MCP server asks the user to open, asked as the Claude Code panel asks it: the
 * choice that opens it opens an https page in the browser and answers nothing, and the other two answer the request.
 * Such a request names no tool (`tool` ''), and the conversation waits for it with waitingKind 'choice'.
 * `plan`, from Claude Code, marks a request to accept a plan (an ExitPlanMode call): the plan's Markdown, '' when the
 * call brought none, with `path` the file the program keeps it in. `summary` is then the question Claude Code's plan
 * card asks ("Accept this plan?", "Exit plan mode?" without a plan), and `choices` its answers, also taken by
 * respondPermission() in place of a decision: acceptAuto or acceptEdits, acceptManual, and deny, which keeps the model
 * planning, with the words given with it as its feedback. The conversation waits for such a request with waitingKind
 * 'plan'.
 */

/** @typedef {'allowOnce' | 'allowSession' | 'deny'} PermissionDecision */

/**
 * Events the agent core emits for one conversation; the UI draws from these and nothing else.
 *
 *   turnStart        `modelId` is `provider/model`. `unsolicited: true` marks a turn the agent began itself, with no
 *                    userMessage, after a subagent or a background command it waited for finished, or (Codex) to keep
 *                    working toward the conversation's goal, each such turn one of its own. `effort` is the
 *                    level the turn runs at; Claude Code gives the one its program applies when none was chosen, and
 *                    a turn that has to start the program comes once the program has said both, or after a short
 *                    wait without them. Claude Code's unsolicited turn says what began it, when the program says, as
 *                    `origin`: 'task-notification' (a background task ended), 'subagent-report', 'subagent-message' (what
 *                    a subagent sent while it ran), 'peer' (another conversation's message), 'scheduled' (a scheduled
 *                    prompt) or 'event' (an event from outside the conversation: a channel's message, a timer, a
 *                    check-in), the `origin` of the synthetic
 *                    userMessage that follows. OpenCode's names the mode the turn runs in as `mode` (its agent: build,
 *                    plan), live and replayed, which the turn's figures keep for Implement this plan?.
 *   userMessage      `synthetic: true` says a plugin added the text for the model: a work-plan line, a turn-end
 *                    note. `attachments` names what was sent with the text. A replayed one carries `messageId`, the
 *                    agent's id of that message (rewinding goes by it). `hook: true`, from Codex and with `synthetic`,
 *                    marks a hook's prompt that keeps the agent going, such as a Stop hook's, so that the page can show
 *                    it folded. Codex also sends, live, a message another client sent into the conversation, in the
 *                    shape of a replayed one.
 *                    `goal: true` (Codex) marks the objective of a goal the user set with words of its own,
 *                    sent when the goal is set and before the turn Codex starts toward it, which Codex's page marks
 *                    "Sent as goal"; Codex does not record it, so a replay has no such message.
 *                    `questionReply` (Codex), [{ question, answer }], marks the answers to the model's questions in a
 *                    reply (answerQuestions), live and replayed: `text` is then each question over its answer, not the
 *                    reply Codex keeps.
 *                    `clientId` (Codex) on a message this conversation sent is the id it went to Codex under; the
 *                    message's own `messageId` comes after it in a userMessageRecorded, not in a second userMessage.
 *                    `command: true` (Claude Code, replayed) marks a message the program recorded as a slash command it
 *                    ran (`text` '/name args'), which the page draws as a command whether or not it knows the name yet.
 *                    `noLine: true` (Claude Code, live) marks the notice of the end of a task run in the background
 *                    (`origin` 'task-notification'), of which Claude Code's panel draws neither the line nor a
 *                    subagent's report while the conversation runs: the page draws no row for it.
 *                    A Codex subagent's report, its last answer when a wait call finds it completed, is a synthetic
 *                    userMessage of `origin` 'subagent-report', `from` the subagent's name as its subagent events name
 *                    it and `fromTool` the call that spawned it, once per completion, live and replayed.
 *                    `held: true` (Claude Code) marks a message sent while a turn runs: the agent has handed it on, and
 *                    no turn has taken it up yet. Claude Code's engine gives each message sent exactly one userMessage
 *                    when it writes the message to its program (once the program has started), with its `messageId`
 *                    and `at` the time it wrote it: held while a turn runs or the program holds messages it has not
 *                    taken up, without `held` for one that begins a turn. The page draws a held one at the end of the
 *                    conversation, after the running turn's rows, marked Queued. A userMessage with the `messageId` of
 *                    one already given takes that one's place instead of adding a row: the engine gives a held message
 *                    again without `held` once its program takes it up (its command_lifecycle 'started' or its replay,
 *                    whichever comes first; 'completed' or 'refused' for one not taken up yet count too), with every
 *                    earlier one still held, `at` the time it did, after the turnStart of the turn that takes it up
 *                    when that turn is a new one. A held message the program had not taken up when it exited stays
 *                    held, with no event: the engine hands it to the next program under the same `messageId`. Its whole
 *                    history() (no `before`) ends with each message still held, as that held userMessage again (same
 *                    `messageId`, `at` and words), unless the transcript has it, then the `queue` as it stands.
 *                    A message that cannot be written yet at all (a stale program has not gone, or another process has
 *                    the conversation open: sendWait) is given held at once with `waiting: true`, and so is each one
 *                    sent while one waits; takeBack() takes it back, and it is given held again without `waiting` as it
 *                    is written.
 *   userMessageTaken   (Claude Code and OpenCode, with the conversation's `takenSignal`) the program has taken the
 *                    message `messageId` that began the turn in progress, given without `held` as it was written
 *                    (Claude Code: its command_lifecycle 'started', its replay, the model request that names it, or its
 *                    reply, whichever comes first; OpenCode: the first thing it sends for the prompt, or its answer when
 *                    that is not an error or a stop), so that whoever handed the message on can tell it reached the program
 *                    (src/delivery-receipt.js): once, after its userMessage, from the process that takes it; none when
 *                    every process the engine wrote it to exited before taking it. A held message has its userMessage
 *                    without `held` instead. Codex's (with the conversation's `steerSignal`) carries `clientId` in
 *                    place of `messageId`: Codex took the message it was sent under `clientId` (its userMessage's) into
 *                    the turn that runs, as it answered the message's turn/steer; once, and none for a message Codex
 *                    did not take into the turn or for one that begins a turn. The page draws nothing for it. Live only.
 *   userMessageTime  (Claude Code) { messageId, at }: the program recorded the message `messageId`, given already
 *                    without `held`, at `at`, as its replay of the message says, which differs from the `at` it was
 *                    given; the time its transcript keeps, so a replay of the transcript gives the message that time.
 *                    The page gives the message's row that time, and measures the delays of its turn's rows from it,
 *                    as the Claude Code panel takes the time of the message's replay.
 *   userSkill        (Claude Code) { messageId, name, file, at }: the message `messageId`, a slash command you typed,
 *                    loaded skill `name` (the command without its slash), `file` its SKILL.md, '' until the program's
 *                    record after the command gives its folder and for a skill with none; given again once the file
 *                    is known. The page names it among the skills the message's turn read.
 *   userMessageRecorded   (Codex) { clientId, messageId }: Codex recorded the message sent under `clientId` as
 *                    `messageId`, once for each. The page gives that id to the message's row (bookmarks and rewinding
 *                    go by it) and adds no row. Live only.
 *   userMessageWithdrawn   the message `messageId` will not be taken up, and its row goes, once for each: `reason`
 *                    'takenBack' after takeBack() (Remove from queue, and Edit, whose words the page puts back in the
 *                    message box) or when the program cancelled it, 'discarded' when the program dropped it after an
 *                    interrupt, 'unsent' when it never reached the program (the conversation was let go first, writing
 *                    it failed, or the program did not start); an unsent one may have had no userMessage at all. The
 *                    page gives the words of a discarded or unsent one of the user's back to the message box.
 *   sendWait         (Claude Code) why the held messages cannot be written to the program yet, given at each change
 *                    and, at the end of a whole history, as it stands then: `reason` 'stale' while the program, which
 *                    no longer knows the whole transcript, has to stop first (`waitsFor` 'turn' or 'answer' while a
 *                    turn of its own or a prompt for the user keeps it running, '' while it stops; `canSwitch` while
 *                    switchNow() can stop it at once), 'elsewhere' while another process has the conversation open
 *                    (`where` names it, as "Claude Code's panel"; `openHere` once a message has waited for it as long
 *                    as Claude Code's panel waits before its notice, while openHereAnyway() can start the program here
 *                    anyway), 'left' while the conversation goes on in a program an earlier conversation host left
 *                    whose runner still holds its input, which no host here reaches and which does not end by itself
 *                    (`where` names that process; `canSwitch` while switchNow() can stop it), and '' once no message
 *                    waits. The page draws it as a line over the held rows.
 *   historyReplaced  (Claude Code) the turns another process added were given, and the conversation's replay no longer
 *                    has some of the turns given before them: they are on a branch the program does not go on with.
 *                    `events` is the whole history as it reads now (the events history() gives), which the page draws
 *                    in place of what it shows, as Claude Code's panel reads the transcript again then. The conversation
 *                    host starts the conversation's events again from them, as after reload(), and does not hand the
 *                    event on.
 *   goal             (Codex) the conversation's goal changed: `goal` is the Goal, or null once it is cleared. When the
 *                    model marks the goal complete, the event carries `achieved`, an Achievement, and the goal is then
 *                    cleared, as Codex's panel clears it; the page writes "Goal achieved in <time>" under the turn it
 *                    names. Only while the conversation is open here.
 *   text, reasoning  a replayed one may carry the `at` of its message. A Codex text carries `phase` when Codex classes
 *                    the message: 'commentary' for its narration between tool calls, 'partial_answer' or 'final_answer'
 *                    for its answer; live and replayed. Claude Code's reasoning carries `durationMs`, how long the model
 *                    thought in that thinking block (a positive whole number of milliseconds), when the program says,
 *                    live and replayed. A Claude Code reasoning with an empty `delta` is a thinking block of a signature
 *                    and no words (as Amazon Bedrock gives them), or, live, just after the words of a block that
 *                    streamed, how long that block thought (`durationMs`), its words not given again. OpenCode does
 *                    not say how long the model thought: for a live thought its engine gives `durationMs` the same way,
 *                    on a reasoning event without words just before the thought ends, and for a replayed thought on the
 *                    reasoning event itself, from the times OpenCode's export gives. A live one carries the time it
 *                    came as `at` (see `at`). Claude Code's `besideWords` is true on a thought with words of the
 *                    conversation's own that came in one message with words of the model's (a transcript record that
 *                    holds text alongside the thinking block, live and replayed), which Claude Code's panel draws in
 *                    the row of those words and its Focus view keeps, as it keeps a call there (toolCall); live, a
 *                    thought whose words streamed gets it on the reasoning event without words its whole block brings.
 *   textEnd          the text the page is writing as its reply's last row (the last text since the turn's last other
 *                    row) is whole: the agent finished that block of its reply, as Claude Code's content_block_stop of a
 *                    text block says, and a page that holds back part of a reply still being written (by paragraphs
 *                    or by lines) draws it all at once. `replyId` names the reply where the engine knows it; one of
 *                    another reply than that row's, or with no such row, changes nothing. Text that comes after it for
 *                    the same row goes on it, and is held back again until the next textEnd. Only live: a replay's text
 *                    is whole and has none. The Claude engine gives one for each text block of the conversation's own
 *                    model calls whose words streamed, not a subagent's. The Codex engine gives one, after the item's
 *                    text, as an agentMessage item of a live turn completes, whether its words streamed or came whole
 *                    with item/completed; none for a message that only lists questions, nor for reasoning. OpenCode
 *                    says over ACP when text comes but not when it is whole, so its engine gives one live before what
 *                    next comes that is not more of the same reply's text: a call (from the pending tool_call OpenCode
 *                    sends as the model starts writing the call's input), thinking, a permission request, a
 *                    compaction, a note for the model or another reply's text, and before the turn's end unless the
 *                    turn failed or was stopped (chat/src/opencode/mapper.js, which agy acp's engine shares).
 *   replyId          on text, reasoning and toolCall: the model's reply the event is part of, the message one model call
 *                    answered with (Claude Code's assistant message.id, OpenCode's assistant message id), live and
 *                    replayed; the events of one reply have the same one. Left out where the engine cannot tell, as for
 *                    an OpenCode call named after another call of its turn ended. A page tells by it whether a short
 *                    text is a remark on a call of the same reply and writes the model on each reply's first row; an
 *                    event without it is judged by its turn.
 *   byProgram        on text: words the agent's program wrote itself with no model call, live and replayed: Claude
 *                    Code's replies of its <synthetic> model, such as "No response requested." for a turn the user
 *                    stopped and an API error message. Drawn as any other reply. The conversation host does not take
 *                    them for a conversation going on after a stop cut off its turn (src/agent-host/host.js
 *                    resumeCut()). The other engines' programs write none.
 *   thinkingTokens   (Claude Code) `estimate`, a whole number, says the model call is in a thinking block that shows
 *                    no thinking text yet, and how many tokens Claude Code estimates the block has used: 0 as the block
 *                    starts, then each time it changes, from the program's running count (a thinking_tokens system
 *                    message) once the program gives one, before that from the estimates its thinking deltas carry,
 *                    added up. null ends that state, once: when the block ends, when its thinking text starts (which
 *                    then comes as reasoning), when the model starts on its reply, a tool call or its next model call,
 *                    and when the turn ends. Only while a turn runs, for the conversation's own model calls and not a
 *                    subagent's; a replay has none.
 *   at               in a replayed event, 0 says the engine does not know when it happened, and its row shows no time;
 *                    without `at`, a replayed event takes the time of the one before it. A window that attaches to the
 *                    conversation host later is given the live events the host kept as such a replay, so a live event
 *                    a row is drawn from carries `at` too: one without it would then show the time of the event before.
 *   permission       `toolId` names the call that asked. `permissionSettled.choice` is the id of the request's choice
 *                    it was answered with, when it was one, and `decision` then the decision closest to it.
 *                    `permissionSettled.backToPlan`, from Claude Code, says that a plan the user kept planning on
 *                    brought the conversation back to plan mode, which a page may tell a screen reader.
 *   usage            when the agent reports `contextWindow`, the share in use can be shown before the model list knows
 *                    the window. Codex also gives `lastTotal`, the last call's whole token count, its output too, from
 *                    which Codex's page reckons the context share /compact names; `reasoning`, the part of the last call's output spent reasoning;
 *                    `totals`, the conversation's tokens so far; and `compactAt`, the tokens in context at which the
 *                    agent compacts, with `compactSource` 'limit' when config.toml's model_auto_compact_token_limit sets
 *                    it and 'window' when it is the share of the model's window Codex compacts at. After a compaction,
 *                    `contextUsed` is the compacted context.
 *                    Codex's `contextWindowFrom` says where the window came from: { kind: 'setting' | 'config' |
 *                    'default', value, asked?, most?, file? }, `value` the whole window, `asked` the value set when Codex
 *                    cut it to the model's limit (with `most` true), and `file` the config.toml that set it, when known. A replayed turn's usage
 *                    has none. `model`, where the agent gives it, is the model the call came from (Claude Code's with its
 *                    [1m] mark, named as turnStart's `modelId`). A Claude Code usage may also come outside any turn,
 *                    with the newest reply's context and the window learned after that reply, which gives it its share.
 *                    One may also come during a turn with no tokens and only `costUsd`: what the turn has cost so far
 *                    beyond the usage events before it, as the program counts it when a request of the turn was
 *                    answered; the usage of the turn's result then has the rest.
 *                    Claude Code's `fast` is true when the reply was made in fast mode, and absent otherwise or when it
 *                    is not known. Claude Code's replay of a turn gives its usage `replayed: true`: the figures are the
 *                    turn's reply's, not its rows'.
 *   toolCall         Codex's file change (apply_patch) gives `input.offset`, the line its first file opens at: the first
 *                    line it added, else the first it removed, else 1, as Codex's page opens it from the row.
 *                    Codex's call of a dynamic tool (a tool a client gives Codex in thread/start) is named by the tool
 *                    alone, as Codex's page names it, with `namespace` beside it when Codex gives the tool under one; a
 *                    page tells two tools of one name in different namespaces apart by it.
 *                    Claude Code's `besideWords` is true on a call of the conversation's own that came in one message
 *                    with words of the model's (a transcript record that holds text alongside the call, live and
 *                    replayed), which Claude Code's panel draws in the row of those words and its Focus view keeps.
 *   toolOutput       What a call prints while it runs, as the agent passes it on: `delta` the text printed since the
 *                    last one, and `skipped`, when the agent passes on only the end of what was printed, how many
 *                    characters before `delta` it left out. A page shows the end of it in the call's row until the
 *                    call's toolResult, which gives all of it; one that comes after the turn was stopped still adds
 *                    to a call that has no result. Codex's commands give it live; a replayed turn and the other
 *                    agents give none.
 *   toolProgress     What a call's tool last said of the work it is doing, while the call runs: `message`, one line,
 *                    in place of the one before. A page shows it on the call's row until the call's toolResult or its
 *                    turn's end. Codex's MCP calls give it live, for a call whose server ran it as a task Codex waits
 *                    on; a replayed turn and the other agents give none.
 *   toolResult       Claude Code's `outcome` says what the user's answer did to the call: 'declined' (denied),
 *                    'interrupted' (stopped with Esc), 'approved' (a plan accepted) or 'kept' (a plan answered with
 *                    keep planning), with `reason` the words the user gave with a denial; a page names the row's end by
 *                    it rather than by what the program told the model. A declined one also has `unrecorded: true` when
 *                    the program's entry for the result does not say why the call did not run (an older transcript),
 *                    for which the Claude Code panel does not write Declined at the row's end; so does a call whose
 *                    result, giving no reason, is another of the program's sentences for a call that did not end on its
 *                    own (its stop line among them). A call the program says was interrupted, cancelled or left
 *                    unanswered is 'interrupted' whatever its words. A refused call that may have run (no answer of the
 *                    user's on the page refused it, and nothing says whether it ran) is 'interrupted' with `cut: true`,
 *                    and its row says Interrupted; it also has `beforeRun: true` where the program says its request
 *                    still waited. One cancelled with another call of its reply is 'interrupted'. A Claude Code call of
 *                    the conversation itself carries what its row says at its end beyond the user's answer
 *                    (src/engines/claude/mapper.js rowEndOf): `endWord` 'Not run', 'Blocked', 'Withheld' or 'Stopped'
 *                    for an error that the user's answer did not end; `turnedDown: true` where the settings or auto
 *                    mode turned it down; `longSleep`, `checkFailure`, `removalRisk` and `ruleTool` for the sentence
 *                    that says why; `rewritten: true` where a plugin rewrote a failed call's result; and for a Bash
 *                    call that is not an error, `runFailure` (the program's word for a call that failed even so,
 *                    'tests' when its tests failed) and `exitWords` with `exitMeaning` (what the program makes of its
 *                    exit code).
 *                    Claude Code's `failed: true` is set on a result whose `isError` is false but whose words, as the
 *                    program writes them, say the call failed (a WebSearch's "Web search error: <code>" with no
 *                    `Links:` line); a page draws it as a failed call. A WebSearch's `display.query` is the query the
 *                    program's account says the call ran, where the Claude Code panel reads it
 *                    (src/engines/claude/web-search-hits.js).
 *                    `display` is what the page draws of the result beyond its text. Codex's image generation gives
 *                    `display.image`, { path } for the file it saved the image in or { url } for the image itself as a
 *                    data: URL; a failed one has no `display`, and its `content` says why in Codex's words.
 *                    Claude Code's Edit, MultiEdit and Write give `display.patch`, { path, rows: [{ k, t, o?, n? }], added,
 *                    removed, more?, written? }: the lines changed (`k` ' ', '-' or '+'), numbered in the old file (`o`)
 *                    and the new (`n`), { k: '@', t: '' } between two runs; a Write's also has `written`, the text its
 *                    result says it wrote, left out over 20000 characters; a declined edit and an older transcript give none.
 *                    Claude Code's CronCreate gives `display.nextRun`, the time its job runs next, where the program's
 *                    account of the call gives it (nextFireAt), for the line under the call's row
 *                    (src/engines/claude/background.js nextRunOf()).
 *                    A Write that ended done without `display.patch` and without an account that says it made the file
 *                    has `uncounted: true`: its result tells no lines it added or removed, and a page counts the text
 *                    of its input by its lines alone, as the Claude Code panel does.
 *                    A replayed Claude Code command or monitor run in the background whose end the transcript does not
 *                    tell (the app stopped it, or the session ended while it ran) has `endUnknown: true` on its
 *                    result, for which a page draws it as ended in a way not known; no `background` event says it ended.
 *                    A Codex command gives `display.durationMs` and `display.processId`, how long it ran and its process
 *                    as Codex gives them (null when not). A Codex MCP call that did not fail gives `display.mcp`,
 *                    { content: its result's content blocks as the tool gave them, a block too large marked
 *                    `truncated`, structuredContent? }, for a page to draw each kind of block its own way.
 *                    A Codex command gives `display.exitCode`, its exit code (null when none), by which a page folds the
 *                    runs of a command that ended with 0; a declined one's `content` ends with the line "The command was
 *                    declined.", by which a page names it Declined. Its toolCall's `input.commandActions` are what Codex
 *                    read the command as, a row each on a Codex page when there are several.
 *   toolEnd          Claude Code: a call whose toolResult came earlier and that a result of another call of the same
 *                    reply now ends differently: its new `outcome`, `cut` and `beforeRun`, in place of the ones its
 *                    toolResult gave.
 *   toolSkill        Claude Code: the SKILL.md of the skill a Skill call loaded (`file`), from the message the program
 *                    adds after the call's result with the skill's folder; none for a skill with no folder.
 *   turnEnd          Codex's `waitingFor: 'question'` says its reply left questions for the user that no message has
 *                    answered yet: from that turn on, each turn that ends before the user writes again carries it, and
 *                    the conversation waits with no turn running (Conversation.turnRunning false). Codex's live turnEnd
 *                    carries `hookRuns`, the hook runs that finished in the turn in order: [{ id, eventName, source,
 *                    status: 'completed' | 'blocked' | 'failed' | 'stopped', statusMessage (null without one), entries:
 *                    [{ kind: 'warning' | 'stop' | 'feedback' | 'context' | 'error', text }], durationMs }]; a replayed one
 *                    has none, as Codex keeps no hook runs. Codex's turnEnd, live and replayed, carries `durationMs`, how
 *                    long the turn took as Codex measured it, for the time a "Worked for" line says, when Codex gives it.
 *                    Codex's live turnEnd also carries, when the turn has them, what Codex's panel lists beside the
 *                    reply: `autoReviewStats` { acceptedCount, rejectedCount, totalDurationMs, commands: [{ command,
 *                    decision: 'accepted' | 'rejected', durationMs, rationale }] }, `memoryCitations` [{ path, lineStart,
 *                    lineEnd, note }] and `skills` [{ name, path }] (the skills the turn used, by folder). A replayed
 *                    turnEnd carries the `memoryCitations` its replies keep, and the `autoReviewStats` of a turn this
 *                    process saw end: Codex keeps no reviews in the history, so one from before has none.
 *                    A turn that ran names itself (`turnId`); the turnEnd a refused send resolves with has '', and only
 *                    the first is a turn's end to the conversation host's supervisor notices (src/supervisors/turn-ends.js).
 *                    The turnEnd a Codex send() resolves with for a message whose turn/start or turn/steer its
 *                    app-server exited without answering, and which the engine does not send again (reason 'error',
 *                    turnId ''), says what is known of the message: `kept: true` when Codex has it all the same (it
 *                    reported the message's user message item, or the record the app-server started after it reads
 *                    holds the message), `unsure: true` when that is not known (the record cannot be read, or the
 *                    conversation could not be resumed on that app-server or was let go of meanwhile). Whoever handed
 *                    the message on (src/delivery-receipt.js) takes one with `kept` as the program having the message
 *                    and one with `unsure` as not knowing whether it does, where such an error alone says the program
 *                    did not get it. No other turnEnd carries them.
 *                    Claude Code's turnEnd carries `effort`, the effort its reply ran at, when the program says it.
 *   retry            the agent will call the model again in `waitMs`; `attempt` 0 says that call has started. Codex's
 *                    says which reconnect of how many as its page reads them from the message (`attempt`,
 *                    `maxAttempts`, null when the message says none), `serverBusy` when the server is overloaded or out
 *                    of capacity, Codex's own `message` and `details`, and `errorInfo`, its error kind as given.
 *                    Claude Code's carries `maxAttempts`, the attempts the program allows, when it says them;
 *                    `reason`, why it retries when the program's words name it ('noAnswer' for no answer from the
 *                    server, 'overloaded', 'serverError' for a status of 500 or above); and `hears` once the program
 *                    has said it sends a model request, so that it will also say when the retried one goes out.
 *                    OpenCode's carries `reason` 'overloaded' for a rate limit, 'serverError' for a status of 500 or
 *                    above or an error with neither a kind nor a status, or else `cause`, the error message, so that a
 *                    page can say why it retries.
 *   options          all of the conversation's settings, sent again each time one of them changes.
 *   commands         the slash commands the agent offers; a message `/<name> args` runs one.
 *   compaction       the agent compacting the conversation: 'running', then 'completed' with the summary it wrote,
 *                    or 'failed' / 'cancelled'. Claude Code's 'completed' carries `trigger`, 'manual' for /compact or
 *                    'auto', and `preTokens` and `postTokens`, the context's tokens before and after it, when the
 *                    program says them. Claude Code's carries `at`, live and replayed.
 *   context          the window the program counts the context in and where it compacts: Claude Code's account of
 *                    them after a switch of model, before a turn on that model reports them, and OpenCode's as its
 *                    engine reckons them from the model's limits and the compaction settings: `window` in tokens,
 *                    `autoCompactAt` the count at which the program compacts on its own (0 when it does not), `model`
 *                    the model the program says it counts for, when it names one, and `modelId` the conversation's model,
 *                    named as turnStart's. It counts nothing: the share in use comes with the next usage.
 *   subagent        a subagent of this conversation: its session `childId`, its title and status, `toolId` the call
 *                    of this conversation that started it, and `event` one text, reasoning, toolCall or toolResult
 *                    event of its own. `permission.subagent`, `question.subagent` and `toolCall.subagent` name the
 *                    subagent a request came from; Codex gives a subagent's approvals and questions to the open
 *                    conversation that started it. `noLine`: an end the agent's own page draws no line for (Codex: a
 *                    subagent a stop interrupted once its parent's turn was over, which Codex reports no item of;
 *                    src/engines/codex/subagent-stop.js), so the subagent's line keeps its words while it counts as
 *                    ended. Codex's `status` is also 'interrupted' or 'unavailable' (one Codex cannot find), each an end,
 *                    and one with `sent: true` and no status is a message the conversation sent the subagent (to the
 *                    parent when `title` is ''), which leaves the subagent's state as it was. A Claude Code subagent
 *                    whose call the user declined, or that did not get to its end, ends 'stopped', not 'failed'
 *                    (src/engines/claude/call-end.js agentStopped()).
 *                    Claude Code's also give `tokens`, the tokens it used so far, `transcript`, the absolute
 *                    path of its own transcript, `model`, the model it runs on, `backgrounded` (live only), whether its
 *                    task runs in the background once the program has said so, `progress`, what the program's
 *                    progress messages said of it live ({ step, tool, summary, toolUses, durationMs }, the last how long
 *                    the program says it has run, src/engines/claude/subagent-data.js) and, replayed, on a background
 *                    subagent's end the `durationMs` its notice gives (history.js), `replayed` (replayed
 *                    only) on a nested `event` read back
 *                    from its own transcript,
 *                    `startedAt`, when its call was made, and `at`, when the message the event comes from was written,
 *                    live and replayed.
 *   question         a form the agent asks the user to fill in, answered with respondQuestion(); `questionSettled`
 *                    says how it was answered. Its `schema` is a JSON Schema object whose properties are strings,
 *                    enums, arrays of enums, numbers, integers or booleans. A string may offer its answers as `oneOf`,
 *                    each { const, title, description? }, in place of `enum`. A property named `<key>_custom` is the
 *                    free answer of property `<key>` ("No, and tell Codex what to do differently" in Codex's): it is
 *                    not required, and the answer gives it only when none of `<key>`'s answers was picked. Codex's
 *                    model's questions (requestUserInput) require none: each may be skipped, its answer left empty. A question from a replay comes settled:
 *                    `settled` says how, and an accepted one carries the `answer` content. Codex's `blocking: false`
 *                    marks one the agent answers by itself when nobody does, after `autoResolveMs` when it says; the
 *                    conversation stays 'working' meanwhile, though a window lists it as waiting for the user until the
 *                    question is settled (chat/src/host/session-manager.js), as Codex's panel lists such a thread; its
 *                    `questionSettled` then carries `timedOut: true`; a
 *                    Codex `permission` with `blocking: false` (an MCP approval or a page to open with a countdown) is
 *                    declined so when `autoResolveMs` has passed, its `permissionSettled` carrying `timedOut: true`. A
 *                    Codex's `source` says which request a question came from: 'requestUserInput' (the model asking,
 *                    an MCP tool's approval among them) or 'elicitation' (an MCP server's form). One from
 *                    requestUserInput that waits for the user, answered with respondQuestion's cancel (Codex's panel's
 *                    × and Esc), stops the turn as a stop does; decline answers it with nothing. A
 *                    `questionSettled` may carry the `answer` given, by property, for the page to write it again when
 *                    the conversation is opened anew (Codex's for the model's questions). Its `approval` marks one asking to approve an MCP tool's
 *                    call, `tool` named as Codex's hooks name it (`mcp__<server>__<tool>`) when Codex says which; the
 *                    conversation's waitingKind is then 'permission', and its waitingTool that name when there is one.
 *                    Its `suggestion`, from Codex, marks a connector or plugin Codex suggests installing or turning on:
 *                    { kind: 'connector' | 'plugin', action: 'install' | 'enable', id, name, reason, installUrl?,
 *                    remotePluginId?, suggestionId? }, `installUrl` an https address where the user installs or
 *                    connects it; accept says the user took the suggestion, decline that they did not.
 *                    Its `server`, from Codex, names the MCP server whose form it is (an elicitation of mode 'form'):
 *                    Codex's page answers such a form with Accept (accept, with the answers), Deny (decline) or Cancel
 *                    (cancel), none of which stops the turn. Its `serverTitle`, when Codex has listed the server, is the
 *                    title the server gives itself (serverInfo), by which Codex's page names it.
 *                    Its `grant`, from Claude Code, marks a question whose card offers a second answer under Submit
 *                    answer, as on a request: { allowSession?, places? } as a PermissionRequest carries them;
 *                    respondQuestion's `always` gives that answer.
 *   background       work the agent left running after its turn, such as a shell command it moved to the background:
 *                    'running' until the process exits, then 'done'. `kind` is 'shell' for a command; Claude Code's
 *                    are also 'monitor', 'agent' and 'session' (a `claude --bg` session, its `id` the job id).
 *                    Claude Code's 'done' of a 'shell' or a 'monitor' has `outcome`, how the program said the task
 *                    ended: 'completed', 'failed' or 'stopped', live from its task_notification and in a replay from
 *                    its <task-notification> or the TaskStop call that stopped it; none when the program did not say,
 *                    as for one that ended with the program's process. Claude Code's panel draws a stopped one's row
 *                    with a hollow grey ring, a failed one's with a red dot, and one of unknown end with a quiet dot.
 *                    Its 'session' says 'done', 'failed', 'stopped' or 'died', its 'detached' and 'worker' 'ended' or
 *                    'stopped' (left-running.js); a 'worker' also says whether it `finished` its turn first, by its
 *                    transcript, when that transcript has a message to tell by.
 *                    Codex's are also the commands its subagents run, at any depth, during their turns and after
 *                    (src/engines/codex/subagent-work.js): the `id` of one (`subagent:<thread>:<item>`) names no call of
 *                    the conversation, and its `subagent` is { childId, title } of the subagent that runs it.
 *   runningInTurn    how many commands the running turn runs now (`count`), sent each time that number changes and
 *                    `count` 0 just before the turnEnd; the commands still running then come as `background` events.
 *                    Nothing is drawn for it: the background pill's terminals (or commands) are the running ones of
 *                    `background` and this count, from any agent that sends it. Codex's counts the turn's commands that
 *                    run through its unified exec, from their item/started to their item/completed; its subagents'
 *                    commands are `background` events from their start, so they are not in it.
 *   foreground      Claude Code: tool call `toolId`, a command or a subagent, has run in the foreground for a few
 *                    seconds; until its toolResult the conversation's runInBackground(toolId) can move it to the
 *                    background. `toolId` may name a subagent's call.
 *   pending          everything the conversation still waits for once its turn is over, each a PendingItem, sent whole
 *                    each time it changes and empty once nothing is left (see "In the conversation host" above).
 *   queue            the messages sent while a turn runs that the agent keeps waiting. Claude Code's gives `messageIds`,
 *                    in the order sent, whenever that changes: the held messages (userMessage `held`) its program says
 *                    it keeps queued, which takeBack() and sendNow() can now act on, then those given held as `waiting`,
 *                    which only takeBack() can; the page offers their buttons by it, and the conversation's queued()
 *                    gives the program's with their text. Codex's gives `items`, its own
 *                    queue, and `paused` 'interrupted' after the user stopped a turn.
 *   other            something of the agent's own that no type above carries, kept rather than dropped: `kind` is the
 *                    agent's own name for it (a Codex item type or notification method, for one), `title` one line for
 *                    the user, `text` and `detail` (any JSON) what opening the row shows. An event with the `id` of an
 *                    earlier one replaces it, so an item that changes (`status` running, then done or failed) stays one
 *                    row. The page draws every kind it has no drawing of its own for as a plain row; agents list the
 *                    kinds worth a drawing of their own with the page's owners. Codex's engine sends them
 *                    (src/engines/codex/native.js). Codex's `kind` 'turn/diff/updated', the turn's change card, carries
 *                    `turnId`, the turn whose files changed, live and in a replay; a turn whose applied changes Codex
 *                    sent no such row for ends with the one a replay gives it. Codex's `kind` 'agentMessage' with `detail.questions`, [{ id, title,
 *                    options }] (`id` 'q0', 'q1'... by position, `options` the answers it offers, [] for a free one), is
 *                    a reply's questions for the user, and `detail.itemId` the reply's, which answerQuestions names;
 *                    when the reply's text is only those questions, no `text` event comes for it. Codex's `kind` 'item/autoApprovalReview/started' and '…/completed' is one automatic
 *                    review's row: beside `title` and `text` it gives its parts as Codex's panel shows them, `action`
 *                    (what the action was), `verdict` (how the review went), `explain` (the reviewer's rationale, or
 *                    the outcome's sentence), `command` (the command reviewed) and, for a denied command or file
 *                    change, whose title is "Command declined by auto-review: …" or "File change declined by
 *                    auto-review: …", `authorization` (why it needs the user). Its kinds 'cyberPolicy', 'bioPolicy',
 *                    'misalignmentPolicyViolation' and 'tooManyDenials' are a turn stopped for a safety reason. Codex's `kind` 'cwdMissing' says the conversation's working folder is gone: `title`
 *                    'Working folder changed', 'Working folder missing' or 'Current working directory missing', `text`
 *                    what Codex does now, `detail` { from, to, worktree } (`to` '' when it could not move on, with
 *                    `status` 'failed'), in a conversation's history where it happened and live once for an open one.
 *                    Codex's `kind` 'turn/diff/updated' is the files a turn changed, for the page's change card: `id`
 *                    'diff:<turnId>', `title` "Changed <file or N files> (+added -removed)", `text` the unified diff and
 *                    `detail.files` [{ path, added, removed }], `path` relative to the conversation's folder when the
 *                    file is in it. Live, it is Codex's own; for a turn whose applied changes Codex sent none for (one
 *                    the user approved before Codex applied it), the engine gives the same row a replay gives, before
 *                    the turn's turnEnd (src/engines/codex/turn-changes.js). Codex's `kind` 'autoReviewNudge' is
 *                    the suggestion of Approve for me; the same row again with `withdrawn` true says it was answered
 *                    or withdrawn, and the page draws no card for it, live or drawn again.
 *                    Claude Code's `kind` 'plan' is the plan an ExitPlanMode call puts to the user, `text` its
 *                    Markdown, for a card of its own; 'localCommand' is what a command the program ran itself said
 *                    (/model, /cost), `title` its first line, `text` all of it, `detail` { command, args } when the
 *                    program names them, with `form` ('note', 'note_and_more' or 'columns') when the program gives the
 *                    answer in one of those note forms, `outcome` when it says how the command came out, and
 *                    `plugin: true` for a command a plugin started (`command` '' when only the outcome is known),
 *                    `status` 'failed' for what it wrote to stderr, and also a line the program gave
 *                    the user (an informational message, such as a model its organization's settings refuse), with its
 *                    `level`, its id starting with 'informational:', the same live and replayed; 'promptBlocked' is a message a
 *                    UserPromptSubmit hook stopped before the model saw it, `text` what the program told the user,
 *                    `detail` { reason, prompt }, `prompt` the message as it was sent, for a page to give back.
 * @typedef {(
 *   { type: 'turnStart', turnId: string, at: number, modelId?: string, effort?: string, mode?: string, unsolicited?: true,
 *     origin?: 'task-notification' | 'subagent-report' | 'subagent-message' | 'peer' | 'scheduled' | 'event' } |
 *   { type: 'userMessage', text: string, at: number, synthetic?: boolean, hook?: true, attachments?: Attachment[], messageId?: string,
 *     origin?: 'task-notification' | 'subagent-report' | 'subagent-message' | 'peer' | 'scheduled' | 'event', from?: string, fromSession?: string, agentId?: string,
 *     fromTool?: string, questionReply?: Array<Record<'question' | 'answer', string>>, held?: true, command?: true, noLine?: true, goal?: true } |
 *   { type: 'userMessageTaken', messageId: string } |
 *   { type: 'userMessageTaken', clientId: string } |
 *   { type: 'userMessageTime', messageId: string, at: number } |
 *   { type: 'userSkill', messageId: string, name: string, file: string, at: number } |
 *   { type: 'userMessageWithdrawn', messageId: string, reason: 'takenBack' | 'discarded' | 'unsent' } |
 *   { type: 'sendWait', reason: 'stale' | 'elsewhere' | 'left' | '', waitsFor?: 'turn' | 'answer' | '', canSwitch?: boolean, where?: string, at?: number } |
 *   { type: 'goal', goal: Goal | null, achieved?: Achievement } |
 *   { type: 'text', delta: string, at?: number, phase?: string, replyId?: string, byProgram?: true } |
 *   { type: 'reasoning', delta: string, at?: number, durationMs?: number, replyId?: string, besideWords?: boolean } |
 *   { type: 'textEnd', replyId?: string } |
 *   { type: 'thinkingTokens', estimate: number | null } |
 *   { type: 'toolCall', id: string, name: string, input: object, at: number, namespace?: string, subagent?: { childId: string, title: string },
 *     replyId?: string, besideWords?: boolean } |
 *   { type: 'toolOutput', id: string, delta: string, at: number, skipped?: number } |
 *   { type: 'toolProgress', id: string, message: string, at: number } |
 *   { type: 'toolResult', id: string, content: string, isError: boolean, display?: { image?: { path: string } | { url: string },
 *     patch?: { path: string, rows: Array<{ k: string, t: string, o?: number, n?: number }>, added: number, removed: number, more?: number }, [key: string]: any }, at: number,
 *     outcome?: 'declined' | 'interrupted' | 'approved' | 'kept', reason?: string, cut?: true, beforeRun?: true } |
 *   { type: 'toolEnd', id: string, outcome: 'declined' | 'interrupted', cut?: true, beforeRun?: true, at: number } |
 *   { type: 'toolSkill', id: string, file: string, at: number } |
 *   { type: 'permission', requestId: string, request: PermissionRequest, toolId?: string, subagent?: { childId: string, title: string },
 *     blocking?: false, autoResolveMs?: number } |
 *   { type: 'permissionSettled', requestId: string, decision: PermissionDecision, choice?: string, backToPlan?: true, timedOut?: true } |
 *   { type: 'question', requestId: string, message: string, schema: object, toolId?: string, subagent?: { childId: string, title: string }, source?: 'requestUserInput' | 'elicitation',
 *     settled?: 'accept' | 'decline' | 'cancel', answer?: object, blocking?: false, autoResolveMs?: number, approval?: { tool?: string }, server?: string, serverTitle?: string,
 *     grant?: { allowSession?: object, places?: object[] },
 *     suggestion?: { kind: 'connector' | 'plugin', action: 'install' | 'enable', id: string, name: string, reason: string, installUrl?: string, remotePluginId?: string, suggestionId?: string } } |
 *   { type: 'questionSettled', requestId: string, action: 'accept' | 'decline' | 'cancel', timedOut?: true, answer?: object } |
 *   { type: 'usage', input: number, output: number, cacheRead?: number, cacheWrite?: number, contextUsed: number, contextWindow?: number, costUsd?: number,
 *     reasoning?: number, totals?: { input: number, cacheRead: number, cacheWrite: number, output: number, reasoning: number, total: number },
 *     compactAt?: number, compactSource?: 'limit' | 'window',
 *     contextWindowFrom?: { kind: 'setting' | 'config' | 'default', value: number, asked?: number, most?: true, file?: string }, model?: string, fast?: true } |
 *   { type: 'turnEnd', turnId: string, reason: StopReason | 'aborted' | 'error', at: number, error?: ProviderError, waitingFor?: 'question', hookRuns?: object[], durationMs?: number, effort?: string,
 *     autoReviewStats?: object, memoryCitations?: object[], skills?: Array<{ name: string, path: string }>, kept?: true, unsure?: true } |
 *   { type: 'title', title: string } |
 *   { type: 'retry', attempt: number, waitMs?: number, error?: ProviderError, at: number, maxAttempts?: number | null, serverBusy?: boolean, message?: string,
 *     details?: string, errorInfo?: any, reason?: 'noAnswer' | 'overloaded' | 'serverError', hears?: true, cause?: string } |
 *   { type: 'options', options: ConfigOption[] } |
 *   { type: 'commands', commands: Array<{ name: string, description: string, aliases?: string[] }> } |
 *   { type: 'compaction', status: 'running' | 'completed' | 'failed' | 'cancelled', id?: string, summary?: string, error?: string,
 *     trigger?: 'manual' | 'auto', preTokens?: number, postTokens?: number, at?: number } |
 *   { type: 'context', window: number, autoCompactAt: number, model?: string, modelId: string } |
 *   { type: 'subagent', childId: string, title: string, status?: 'running' | 'done' | 'stopped' | 'failed' | 'interrupted' | 'unavailable', sent?: true, toolId?: string, error?: string, event?: AgentEvent, noLine?: true,
 *     tokens?: number, transcript?: string, model?: string, backgrounded?: boolean, startedAt?: number, at?: number,
 *     progress?: { step?: string, tool?: string, summary?: string, toolUses?: number, durationMs?: number } } |
 *   { type: 'background', id: string, kind: string, title: string, status: 'running' | 'done', pid?: number, at: number,
 *     subagent?: { childId: string, title: string }, outcome?: 'completed' | 'failed' | 'stopped' | 'done' | 'died' | 'ended', finished?: boolean } |
 *   { type: 'runningInTurn', count: number, at: number } |
 *   { type: 'foreground', toolId: string, at: number } |
 *   { type: 'pending', items: PendingItem[] } |
 *   { type: 'queue', messageIds?: string[], items?: Array<{ id: string, text: string, attachments?: Attachment[], mine?: boolean }>, paused?: 'interrupted' } |
 *   { type: 'promptSuggestion', suggestion: string } |
 *   { type: 'toast', level: 'info', text: string, at: number } |
 *   { type: 'historyFailed', message: string, at: number } |
 *   { type: 'other', kind: string, title: string, text?: string, detail?: any, id?: string, status?: 'running' | 'done' | 'failed', level?: string, withdrawn?: boolean, at: number }
 * )} AgentEvent
 */

/**
 * Something a conversation waits for after its turn: a timer or a scheduled wake-up (`until`, epoch milliseconds, when
 * it is due), a loop, a monitor, a goal, a background command or a subagent. `label` is what the user would call it.
 * Codex's wakeUp also carries its `prompt`, `firedAt` and `armed` (whether it will be sent), as Claude Code's timers do.
 * @typedef {{ kind: 'timer' | 'loop' | 'monitor' | 'wakeUp' | 'goal' | 'command' | 'subagent', until?: number, label: string, prompt?: string, firedAt?: number, armed?: boolean }} PendingItem
 */

/**
 * A conversation's goal (Codex's): an objective the agent works toward on its own, starting turns by itself while the
 * goal is active and the conversation is open and idle, until the model marks it complete or blocked, or the token
 * budget or the account's usage limit is reached. `tokenBudget` is null without a budget; `createdAt` and `updatedAt`
 * are epoch milliseconds. `actions` is what the user can do to it now: 'pause' while it is active, 'resume' while it is
 * paused, blocked or at the usage limit ('paused', 'blocked', 'usageLimited'; one that spent its token budget the agent
 * keeps stopped, so it offers no Resume), and 'clear' always.
 * @typedef {{
 *   status: 'active' | 'paused' | 'blocked' | 'usageLimited' | 'budgetLimited' | 'complete',
 *   objective: string, tokensUsed: number, tokenBudget: number | null, timeUsedSeconds: number,
 *   createdAt: number, updatedAt: number, actions: Array<'pause' | 'resume' | 'clear'>
 * }} Goal
 */

/**
 * A goal the model marked complete (Codex's), as its conversation keeps it: the objective, the tokens and time Codex
 * counted for it, `at` (epoch milliseconds) when it was marked, and `turnId`, the turn it was marked in ('' when Codex
 * did not name one; the page then takes the turn that ran at `at`, or the last that began before then).
 * @typedef {{ objective: string, tokensUsed: number, tokenBudget: number | null, timeUsedSeconds: number, at: number, turnId: string }} Achievement
 */

/**
 * Something sent along with a message's text, as the chat page names it: an image, a file the agent reads itself,
 * or a selection. An image carries what the page draws it from, when the agent says: `path`, a file on the machine
 * the agent runs on (absolute, unless the agent was given a relative one), or `url`, the image itself as a data: URL,
 * or the web address it was sent as, which the page does not fetch. Codex's carry them live and replayed. Codex's long
 * paste is a 'paste' named by its start, and the first message of a Codex subagent that took over its parent's turns
 * carries a 'parent-context' first, named "Parent chat" (src/engines/codex/subagent-open.js).
 * A 'document' is a file sent with the message (send's extra.documents): `name` is the file's name ('Document' when
 * it had none), `mediaType` 'application/pdf', 'text/plain' or, for a file of another type, 'application/octet-stream',
 * and `size` its bytes; it carries none of the file, live or replayed, but a long paste of a Claude Code message
 * (DocumentAttachment `pasted`), which
 * carries the paste's whole `text` for the page to open: live, from the userMessage the message is sent with on, and
 * replayed where Claude Code's panel shows a kept paste as an attachment (src/engines/claude/attachments.js
 * pastesRestored()), named Pasted text.
 * A 'selection' carries the `text` that went to the agent for it, for its card's Show the text that was sent, where
 * the engine has it: Claude Code's, the words of its <ide_selection> block, live and replayed, or the lines it sent
 * after the message's words (live only); OpenCode's, the selection as it sent it, live and replayed; none of Codex's,
 * whose panel sends no selection's text.
 * @typedef {{ kind: 'image' | 'file' | 'selection' | 'paste' | 'parent-context' | 'document', name: string, path?: string, url?: string, mediaType?: string, size?: number, text?: string }} Attachment
 */

/**
 * A PDF or a text file the user attached to a message, as Claude Code's panel takes one: `kind` 'pdf' with
 * `mediaType` 'application/pdf', or 'text' with 'text/plain'; or, for an engine whose attachments() says `anyFile`,
 * 'file' with 'application/octet-stream', a file of any other type; `name` the file's name without a folder; `data`
 * the file's bytes in base64, as they were (a text file is not decoded on the page: the engine decodes it as its agent
 * needs). The page sends one only to an engine whose attachments() says `pdf`, `text` or `anyFile` for its kind, at
 * most 8 with a message, each at most 32 MB and together at most 64 MB, and none that is empty. An engine sends them
 * after the message's images and before its words, in the order given, and gives each a 'document' Attachment on the
 * userMessage.
 * Codex's takes `text` and `anyFile`, and no `pdf`, since Codex takes no file's content with a message: each file is
 * written to a folder of the conversation's own, a text one decoded to UTF-8 and any other as it is, and named by its
 * path in the message's list of files, after the files the message names, as Codex's panel sends
 * a file picked with its "+"; the message's images go as their own items after its text, as ever
 * (src/engines/codex/documents.js).
 * `context` 'editor' marks a text an editor command attached (a notebook cell, the problems at a place, a failed
 * test), named as its card shows it rather than by a file; a Claude Code message sends it with the context Claude
 * Code's panel gives such a text (src/engines/claude/attachments.js EDITOR_CONTEXT), and the other engines as any text
 * file.
 * `pasted` marks a text the page made of a long paste, named Pasted text; a Claude Code message sends it as Claude
 * Code's panel sends a paste, as a text block in its place and listed in the message's inline_pastes, so that Claude
 * Code tells the model it was pasted (src/engines/claude/attachments.js wireContentOf()), and the other engines as any
 * text file.
 * @typedef {{ kind: 'pdf' | 'text' | 'file', name: string, mediaType: string, data: string, context?: 'editor', pasted?: true }} DocumentAttachment
 */

/**
 * A file to send with a message: `path` is absolute on the machine the agent runs on. With `text`, it is a selection
 * of lines `startLine` to `endLine` (1-based) sent with that text; without, the agent reads the file itself.
 * @typedef {{ path: string, name?: string, mimeType?: string, text?: string, startLine?: number, endLine?: number }} FileRef
 */

/**
 * A per-conversation setting the agent offers, such as OpenCode's mode (build / plan) or effort.
 * @typedef {{ id: string, name: string, value: string, values: Array<{ value: string, name: string, description?: string,
 *   disabledBy?: 'requirements' | 'sandbox' | 'required', kind?: 'profile', listed?: false }> }} ConfigOption
 * Codex's mode option is the menu of Codex's composer (src/engines/codex/permission-picks.js menuOf): its permission
 * profiles are values 'profile:<id>' of kind 'profile', and a choice it rules out has `disabledBy`: 'requirements'
 * (requirements.toml leaves it out), 'sandbox' (automatic review where the workspace's settings leave it out, which
 * Codex words as wanting the default sandboxed permissions) or 'required' (requirements.toml makes the conversation
 * run with automatic review). The conversation's own mode where the menu has
 * no row for it (Custom where config.toml sets no approval settings, a profile the requirements leave out) is a value
 * `listed: false`: the button names it and the menu draws no row for it. The option's value is the mode picked last on
 * this machine, in any Codex conversation, where Codex's composer shows that one in place of the conversation's own
 * (src/engines/codex/conversation.js keptOver, given opts.keptMode() by index.js); each open conversation sends an
 * `options` event when it changes (its _keptModeChanged()).
 */

/**
 * A conversation as an engine hands it to the chat page's host.
 *
 *   send             resolves with the turnEnd of the turn that took the message and never rejects. A message sent
 *                    while a turn runs waits for that turn to end, or, where the agent takes it sooner, goes into it
 *                    (Claude Code's goes in after a tool's result). `extra` may also be the images array alone.
 *                    Codex's takes `extra.mentions`, [{ kind: 'skill' | 'plugin', name, path }], the `mention` of a
 *                    skill (skillList) or a plugin (pluginList) picked in the message box; it sends them after the
 *                    text as Codex's own page does, and the other engines ignore them. Codex's also takes
 *                    `extra.followUp`, 'queue' or 'steer': what this message does when a turn runs, in place of the
 *                    followUpQueueMode setting (queued in Codex's queue for a turn of its own, or steered into the
 *                    running turn), as a message from another conversation is steered in. A Codex conversation started
 *                    with no folder resolves at once with a turnEnd whose reason is 'error' and whose error is
 *                    { kind: 'unavailable', message: sendBlocked(), noFolder: true }; nothing reaches Codex or the
 *                    page's log, and its sendNotice() resolves with null. So does a Codex conversation on Windows while
 *                    Codex's sandbox is not set up and the conversation is not read only, with error { kind:
 *                    'unavailable', message, windowsSandbox: true } (src/engines/codex/windows-sandbox.js).
 *                    Codex's first message of a conversation takes `extra.threadName`, the name given to it before it
 *                    had a thread (a renamed standby conversation): the engine names the thread with it, and gives the
 *                    title, before the message shows.
 *                    Codex's lists `extra.files` before the words as Codex's own page does (mapper.js filesHead):
 *                    files and selections under "# Files mentioned by the user:", then a long paste the page wrote
 *                    ("Pasted text.txt" in an attachments/<new id>/ folder, src/engines/codex/pasted.js) under "# Files
 *                    pasted by the user:", named by the start of its words; the userMessage's Attachment for such a
 *                    paste is a 'paste' with that start as its name, live and replayed. The first message of a
 *                    conversation Codex has not named names it before its turn starts, as Codex's page names one
 *                    (src/engines/codex/first-title.js: the words, then the start of each paste, one line of 60
 *                    characters at most), asked for before the turn starts without waiting for the answer: Codex keeps
 *                    the name (thread/name/set), its rename notice gives the page a `title` event, and the row is
 *                    `named` from then on. A later message, and a conversation that had messages before, name nothing.
 *                    A conversation that comes into the engine's sight from elsewhere with no name (Codex reports it
 *                    started with words in it already, or a turn here spawns it as a sub-agent with a call that gives
 *                    its prompt) is named by the same rule from its preview or that prompt, as Codex's page names one it
 *                    adds to its list (src/engines/codex/added-title.js); a sub-agent's row keeps its nickname as title.
 *   options          returns [] when the agent offers no settings. Claude Code's has, besides its model, effort, mode
 *                    and channel, three switches of its own model menu, each with `name` and `description` and the
 *                    values 'on' and 'off': `ultracode` (Ultracode, for this conversation only) and `thinking`
 *                    (Thinking) where its program says it has them, and `switchModelsOnFlag` (Switch models when a
 *                    message is flagged, a user setting of Claude Code's). Its mode offers bypassPermissions only while
 *                    claudeSettings() allows it.
 *   setOption        changes a setting from the next turn on.
 *   commands         its slash commands as the agent last offered them.
 *   respondPermission  answers a `permission` event; false when that request is no longer open. Claude Code takes a
 *                    third argument with 'deny': what the user tells the agent to do instead, which the model reads in
 *                    place of the call's result while the turn goes on (Claude Code's own "Tell Claude what to do
 *                    instead"); without it a denial stops the turn. It also takes, as `opts`, { message, input }: with an
 *                    allowing decision `input` changes the call's input before it runs, its fields over the call's own
 *                    (a part of an edit accepted: Write's content, Edit's old_string and new_string, MultiEdit's
 *                    edits); with allowSession, `destination`, one of the request's `places`, keeps the
 *                    grant there in place of the place it suggests; with 'deny', `byEscape` says the user declined
 *                    with Esc, as Claude Code's card tells its program. Codex's takes, in place of the decision, the `id`
 *                    of one of the request's `choices`; the permissionSettled then names that choice and gives the
 *                    decision closest to it.
 *   respondQuestion  answers a `question` event; false when that request is no longer open. With `always`, on a
 *                    question that carries a `grant`, it gives the card's second answer: it accepts with the answers
 *                    given so far and keeps what the grant names in `destination`, when that is the `destination` of
 *                    one of the grant's `places`.
 *   abort            stops the conversation's turn. Codex's returns a Promise, settled once every step of the stop is
 *                    done and never rejected; a caller need not wait for it.
 *   reload           used after a rewind.
 *   info             optional: Promise of [{ label, value }], rows for the conversation's information box beyond the
 *                    session, folder and program the chat page shows itself: the program's process, where it keeps the
 *                    conversation, its size on disk. Claude Code and Codex give it; Codex's rows also say the model and
 *                    effort, the context in use and where Codex compacts, the tokens used so far, what the work plan
 *                    plugin has added to the context since the last compaction, and the account.
 *   programVersion   optional (Claude Code, OpenCode): the version of the agent's program, as the program the
 *                    conversation started reports it ("2.1.347"), or '' while that is not known; the chat page writes it
 *                    at the foot of its command menu, as the Claude Code panel writes its own.
 *   runsNow          optional (every engine, among its remoteFields): whether the conversation's own program runs now:
 *                    Claude Code's claude process, which leaves after a while idle; the app-server Codex's thread is
 *                    loaded in; the OpenCode or agy it is loaded on. Its chat tab's icon is filled while it does and
 *                    framed otherwise, and so is its row in the session list.
 *   compact          optional (Codex): Promise, resolved once the agent has been asked to compact the conversation
 *                    now; the compaction comes as its `compaction` events, and a failure to ask as a 'failed' one.
 *                    Rejects, asking nothing, while a turn runs or waits for an answer: Codex would end that turn and
 *                    compact in its place.
 *   usePersistent    optional (Codex): Codex's Persistent mode. Promise of the model it put the conversation on, `model`
 *                    when given, else the conversation's own when that takes the "persistent" effort, else the first
 *                    listed model that does; the effort is then 'persistent'. Rejects when no such model is offered.
 *   givenEffort      optional (Codex, among its remoteCalls): Promise of the effort Codex runs the conversation with, ''
 *                    when it gives none; a page names it for a model Codex does not list, whose options() have no effort.
 *                    A change of it sends the conversation's `options` again.
 *   implementPlan    optional (Codex, among its remoteCalls; OpenCode, among its conversation's remoteCalls): leaves
 *                    plan mode and asks the agent to carry out the plan it proposed, the page's Implement this plan?;
 *                    resolves as send(). OpenCode's switches to build first and sends only once OpenCode has taken it,
 *                    and refuses while a turn runs.
 *   listModels       optional (Codex, among its remoteCalls): Promise<ModelInfo[]>, the models of the channel the
 *                    conversation is on, which its pages list in place of the engine's listModels() (the first
 *                    channel's): channels can run Codexes with models of their own. A move to another channel, or a
 *                    change of its channel's settings, sends a { type: 'modelsChanged' } event, and its pages list
 *                    them again.
 *   policy           optional (Codex): answers at once with { approvalPolicy, sandbox }, the approval policy and sandbox
 *                    the next turn runs with as Codex writes them: the mode's own for 'read-only' and 'full-access',
 *                    and for 'default' what Codex reported when the conversation started or was opened; null when it
 *                    reported nothing.
 *   goal, readGoal, onGoal, setGoal, pauseGoal, resumeGoal, clearGoal   optional (Codex): goal() answers at once with
 *                    the conversation's Goal as last known (null before the first read, or without one), readGoal() is
 *                    a Promise of it read anew, onGoal(fn) calls fn(goal) each time it changes and returns a function
 *                    that stops it; the other four are the engine's calls of the same names for this conversation.
 *   setShown         optional (Codex, Claude Code): setShown(shown), the conversation host telling the conversation
 *                    whether a window is attached to it now (src/agent-host/host.js), on each change of its state; never
 *                    told, it takes one as attached. A Codex conversation sends its wake-ups only while one is. A Claude
 *                    Code conversation with none stops its program once it has had nothing to do for five minutes (no
 *                    turn, no message waiting, no prompt waiting, an empty `pending` list) and stays open: the next
 *                    message resumes it in a program started anew.
 *   setShownIn       optional (Claude Code): setShownIn(pids), the conversation host telling the conversation which
 *                    windows are attached to it now, by their extension hosts' pids in the order they attached, with
 *                    setShown(); its session row's own process (`procs`, kind 'here') then names the last of them as its
 *                    `host`, and while none is attached the last one that was attached while the same program ran (none
 *                    for a program no window was attached to). A process whose last window left less than the idle time
 *                    ago is not idle. Never told, as in a window, the row names the extension host that started the
 *                    process.
 *   achievedGoal     optional (Codex): the Achievement of the goal achieved last while the conversation was open here,
 *                    null before one; setting a new goal keeps it, since the turn it labels is still there. Through the
 *                    conversation host it is a call, a Promise of the same.
 *   runsUnasked      optional: true when the conversation runs tools without asking first (Claude Code's
 *                    bypassPermissions mode, Codex's never-ask approval with full access, OpenCode with its permission
 *                    prompts off), false when it asks, null while that is not known. A message from another conversation
 *                    to one that answers true or null goes into its message box unsent, for the user to send. A Codex
 *                    conversation with no message yet takes no message from another conversation, as Codex keeps no
 *                    thread of it yet (src/agent-host/codex-deliver.js unstarted): in a window, as its hasThread() says;
 *                    in the conversation host, when lastUserAt and lastReplyAt are 0 and no message is among its events.
 *   hasThread        optional (Codex): whether Codex keeps a thread of the conversation, one opened from Codex's records
 *                    or one that has had a turn; false for a new one before its first message starts a turn. While it
 *                    is false the engine asks Codex nothing about the thread, as Codex's panel asks nothing for a new
 *                    tab: checkBackground() and the `pending` list read no background terminals, goal() stays as the
 *                    notifications of a change left it and readGoal() reads nothing, and the titles of its MCP
 *                    servers' tools are read with no thread; from its first turn on they are read as for any other
 *                    (src/engines/codex/unstarted.js). An answer that Codex has not loaded the thread ("thread not
 *                    found", as for a conversation started with no folder or a sub-agent opened without loading it) is
 *                    taken as nothing there, not logged, and the MCP servers are then listed with no thread.
 *   start            optional (Claude Code): Promise, settled once the conversation's program runs, started before any
 *                    message so that it says its mode, slash commands and model; a chat page calls it when it opens.
 *   runInBackground  optional (Claude Code): moves the call a `foreground` event named to the background; resolves to
 *                    'moved', 'notFound' (it no longer runs in the foreground, or the program does not run), 'disabled'
 *                    (the session runs nothing in the background) or 'failed' (worth trying again).
 *   commandOutput    optional (Claude Code): Promise of what the command a `foreground` event named has printed so far,
 *                    { output, totalBytes, truncated } (`output` its end when `truncated`), or null when the call is no
 *                    such command any more, the program does not run or does not answer.
 *   contextUsage     optional (Claude Code): Promise of what fills the context window, or null while the program does
 *                    not run: { model, totalTokens, maxTokens, modelWindow?, percentage, autoCompactAt, categories: [{
 *                    id, name, tokens, kind: 'used' | 'free' | 'buffer' | 'deferred' | 'part', count?, chars?, since? }],
 *                    memoryFiles: [{ path, type, tokens }], agents: [{ name, tokens }] }. `modelWindow`, only where
 *                    `maxTokens` is a window lower than the model's that the agent counts in to compact sooner: the
 *                    model's window, 0 when the answer does not give it. `autoCompactAt` is the token
 *                    count at which the agent compacts, 0 when it does not; 'deferred' categories are not loaded and not
 *                    counted. A 'part' category is a share of another one, which the total already counts: the work
 *                    plan plugin's notes (in Messages), with `count` and `chars`, how many there are and how long, and
 *                    `since`, where the count begins ('compaction', 'start' or 'limit'); the chat page shows it apart
 *                    from the others. With { estimate: true }
 *                    the program counts without asking the model, sooner and less exactly.
 *   waitingKind      what a waiting conversation waits for: 'permission' a tool call's approval, 'question' an
 *                    answer, 'plan' (Claude Code) a plan to review, a permission request with `plan`, 'choice' (Codex)
 *                    a choice that lets no tool run, such as a page an MCP server asks the user to open.
 *   waitingInput     optional (Claude Code): while a permission prompt or a question waits, what the call is about: its
 *                    command, its file, its address or pattern, or the question asked; '' otherwise.
 *   queued, takeBack, sendNow, queueActions   optional (Claude Code): queued() gives the messages its program keeps
 *                    queued while a turn runs, [{ messageId, text, attachments }] in the order sent (a `queue` event
 *                    says when that changes; through the conversation host it is a Promise). takeBack(messageId) takes
 *                    one back before the program starts on it, or one given held as `waiting` before it is written, as
 *                    Claude Code's Remove from queue and Edit do: its
 *                    send() then resolves with null, and a userMessageWithdrawn names it. sendNow(messageId) has the
 *                    program stop what it does and start on it. Each is a Promise of whether the program did it.
 *                    queueActions() answers at once with { takeBack, sendNow }: what the running program lets the
 *                    conversation do.
 *   turnRunning      optional (Codex): true while a turn runs or waits for an answer to one of its requests. With
 *                    `status` 'waiting' and `waitingKind` 'question' it is false while the conversation waits only for
 *                    the answer to questions its reply left (turnEnd.waitingFor), which needs no process kept for it.
 *   parent, readOnly optional (Codex, among its remoteFields): parent() is { id, title } of the conversation that started
 *                    this one when it is a subagent (`title` '' when not known), else null; with `agentName`, the
 *                    subagent's own name from its agent path ('Verify totals' for /root/verify_totals), which heads its
 *                    page as Codex's page heads it, while lists keep the nickname and its tab is titled Codex, as there;
 *                    with `nickname`, the subagent's nickname, and with `ownTitle`, its own title as Codex's page gives
 *                    it (the first message of the conversation that started it, cut to 60 characters): Codex's page
 *                    heads a subagent its parent no longer lists (its last turn stopped or failed) with `ownTitle`, then
 *                    its dot and `nickname` (src/engines/codex/subagent-open.js). A page with no message box for a
 *                    subagent whose readOnly() is not '' takes no message drafted from elsewhere either, nor a prefill
 *                    (the work plan's pen, a supervisor's suggested answer): each is not received, the reason saying
 *                    that its chat page shows no message box for it.
 *                    readOnly() is '' when the
 *                    conversation takes messages, else a sentence saying why it does not; send() then resolves with a
 *                    turnEnd whose reason is 'error' ('unavailable', that sentence) and nothing reaches the agent.
 *   sendBlocked      optional (Codex, among its remoteFields): '' when a message can be sent, else the sentence each one
 *                    is refused with, "Please open a folder or workspace to continue" for one started with no folder
 *                    open. Unlike readOnly(), the page is a new conversation's as any other: it says the sentence in a
 *                    dialog when a message is sent, and keeps the message in the box (chat/src/host/send-blocked.js).
 *   standsBy         optional (Codex, among its remoteFields): true for one made with createSession's `standby`, which
 *                    has no thread: send() resolves with a turnEnd whose reason is 'error' (error.standby true) and
 *                    nothing reaches the agent; the model, effort and modes picked on it stay with it, and its chat
 *                    page gives its first message to a conversation started in its place with them
 *                    (chat/src/ui/chat-panel.js startAnew).
 *   stopBackground   optional: stops one item of what the conversation left running after its turn, named by the id its
 *                    events gave it: a `background` event's id, or a `subagent` event's childId. Promise of { ok, said },
 *                    `said` a sentence for the user when nothing was stopped. Claude Code's stops its commands,
 *                    monitors, subagents and `claude --bg` sessions; Codex's the commands it left running and the ones
 *                    its subagents run (thread/backgroundTerminals/terminate on the subagent's thread).
 *   stopAllBackground optional (Codex, among its remoteCalls; OpenCode): stops every command the conversation left
 *                    running at once, as Codex's panel's "Stop all background terminals" does; the conversation host
 *                    calls it when its background conversations are stopped. Promise of { ok, said }, as
 *                    stopBackground's. Codex's stops its subagents' commands too, with thread/backgroundTerminals/clean
 *                    of each subagent that runs any, as the background pill counts them.
 *                    Codex's abort() leaves those commands running when it stops a turn, as Codex's panel does, and
 *                    stops them all when no turn runs.
 *   stopInfo, stopAll optional (Claude Code, among its remoteCalls): the session list's Stop...
 *                    (chat/src/host/conversation-stop.js). stopInfo() answers { pid, left, held }: the program it runs (0
 *                    for none), the pids of a program an earlier conversation host left whose turn it follows, and the
 *                    messages no turn has taken up, [{ messageId, text }]. stopAll({ discard, work }) takes those messages
 *                    back with `discard`, stops the turn, the background items `work` names by their event ids and the
 *                    program, or the program an earlier host left in its place; kept messages go to the next program.
 *                    Promise of { ok, said }, as stopBackground's.
 *   stopTurn         optional (OpenCode, among its conversation's remoteCalls): stops the running turn as abort() does
 *                    and keeps the messages queued behind it, which run once it has stopped.
 *   interrupt        optional (OpenCode, among its conversation's remoteCalls): stops the running turn as abort() does
 *                    and holds the messages queued behind it, as OpenCode's own interrupt does: they go, first and in
 *                    order, once another message is sent or one of them is sent at once (sendNow()). The page's Stop
 *                    and Esc use it where the conversation has it, abort() elsewhere.
 *   stopAllLeftRunning optional (Codex): stops everything the conversation left running at once, the commands that
 *                    left the agent too (Codex's: stopAllBackground(), then each of detached()'s detached commands,
 *                    its subagents' among them, its `codex exec`s going on); the conversation host calls it in place of
 *                    stopAllBackground() when its background conversations are stopped. Promise of { ok, said }, as
 *                    stopBackground's.
 *   detached, stopDetached   optional (Codex): detached() resolves what the conversation left running outside the
 *                    agent, { detached, runs, codexExec, workers, sessions }: its `claude -p` workers and the busy
 *                    `claude --bg` sessions it launched among them (src/engines/codex/background.js); stopDetached(entry)
 *                    stops one, by SIGTERM to its process group when it leads one, else to it, and a session (an entry
 *                    with `job`) with `claude stop <job>`.
 *   turnCommands     optional (Codex): the unified exec commands its running turn runs, [{ id, command, cwd, processId,
 *                    startedMs }], for Show Status.
 *   deniedReviews, approveDenied   optional (Codex, among its remoteCalls): deniedReviews() lists the actions automatic
 *                    review denied in this conversation, the most recent first, [{ reviewId, action, rationale,
 *                    riskLevel, at }]; approveDenied(reviewId) records the user's approval of one, as Codex's panel's
 *                    /approve does: the model may retry it once, still through automatic review, and nothing runs by
 *                    itself. It keeps the ten latest, as that panel lists them. Promise of true, with nothing added to
 *                    the conversation (Codex's panel says so in a toast); rejects for a review it does not know or that
 *                    Codex could not record.
 *   answerQuestions  optional (Codex, among its remoteCalls): answerQuestions(itemId, [{ index, question, answer }])
 *                    answers the questions of the reply `itemId` (an `other` row's detail.itemId; `index` a question's
 *                    place, `question` its title) as Codex's panel does: at once, steered into the running turn, or as a
 *                    turn of trigger send_user_message_async_question once that turn is over, never queued; a question
 *                    with no answer is left out. Promise of true once it is handed on, false for nothing to send
 *                    (src/engines/codex/async-answers.js).
 *   resumeInterrupted, resumeTurn, resumable   optional (Codex, among its remoteCalls and remoteFields): a turn with
 *                    no input, of trigger resume_interrupted_task or the `turnTrigger` given, as Codex's panel's
 *                    Resume; Promise of its turnEnd, or null while a turn runs. resumable() says whether the last turn
 *                    was stopped or failed with a turnEnd whose error has `resumable` true.
 *   memories, setMemories, setMemoryMode   optional (Codex): the /memories dialog's switches { useMemories,
 *                    generateMemories, started }; setMemoryMode('enabled' | 'disabled') sends thread/memoryMode/set,
 *                    setMemories changes either, useMemories only before the first turn.
 *   dismissNudge     optional (Codex): the suggestion of Approve for me was answered; until then the notices the
 *                    engine starts turns with wait; a wake-up goes at its time. Its row comes again marked
 *                    `withdrawn`, and its count of approvals starts again; dismissNudge(true), Keep manual approvals,
 *                    ends it.
 *   retrySafetyBuffered   optional (Codex): Retry of a reply Codex holds back for a safety check ({ turnId, model },
 *                    model the row's detail.fasterModel): a running turn is stopped, taken back and sent again on
 *                    `model` (turnTrigger safety_buffer_retry), one that ended only sets the next turn's model and
 *                    effort; the effort is kept where `model` supports it, else 'low'. Promise as send()'s (null when
 *                    only the settings changed); rejects when it cannot.
 *   stopSubagents    optional (Codex): stops the turns its sub-agents still run, at any depth, as after a stop, and
 *                    not its own. Promise; never rejects.
 *   subagents        optional (Codex): Promise of its sub-agents' cards [{ id, title, dot, lastActiveMs, createdMs, role?,
 *                    model?, linesAdded?, linesRemoved? }]: role (not 'default') and the model it was spawned with
 *                    when known, and the lines its latest turn added and removed when there are some.
 * @typedef {{
 *   id: string, cwd: string, title: string, status: 'working' | 'waiting' | 'idle', waitingTool: string,
 *   waitingKind: '' | 'permission' | 'question' | 'plan' | 'choice', waitingInput?: string, turnRunning?: boolean,
 *   lastUserAt: number, lastReplyAt: number, readonly takenSignal?: boolean, readonly steerSignal?: boolean,
 *   on(listener: (ev: AgentEvent) => void): () => void,
 *   send(text: string, extra?: { images?: Array<{ mediaType: string, data: string, name?: string }>, files?: FileRef[],
 *     documents?: DocumentAttachment[],
 *     mentions?: Array<{ kind: 'skill' | 'plugin', name: string, path: string }>, followUp?: 'queue' | 'steer' }): Promise<AgentEvent | null>,
 *   abort(): void | Promise<void>,
 *   setModel(model: ModelInfo | string): Promise<void>,
 *   getModel(): string,
 *   options(): ConfigOption[],
 *   setOption(id: string, value: string): Promise<void>,
 *   commands(): Array<{ name: string, description: string }>,
 *   attachments(): { images: boolean, files: boolean, selection: boolean, pdf?: boolean, text?: boolean, anyFile?: boolean },
 *   respondPermission(requestId: string, decision: PermissionDecision | string, opts?: string | { message?: string, input?: object, destination?: string, byEscape?: boolean }): boolean,
 *   respondQuestion(requestId: string, answer: { action: 'accept', content: object, always?: true, destination?: string } | { action: 'decline' | 'cancel' }): boolean,
 *   history(): Promise<AgentEvent[]>,
 *   reload(): Promise<AgentEvent[]>,
 *   checkBackground(): void,
 *   info?(): Promise<Array<{ label: string, value: string }>>,
 *   programVersion?(): string,
 *   runsNow?(): boolean,
 *   runsUnasked?(): boolean | null,
 *   hasThread?(): boolean,
 *   runInBackground?(toolId: string): Promise<'moved' | 'notFound' | 'disabled' | 'failed'>,
 *   commandOutput?(toolId: string): Promise<{ output: string, totalBytes: number, truncated: boolean } | null>,
 *   contextUsage?(opts?: { estimate?: boolean }): Promise<object | null>,
 *   stopBackground?(id: string): Promise<{ ok: boolean, said: string }>,
 *   stopAllBackground?(): Promise<{ ok: boolean, said: string }>,
 *   stopAllLeftRunning?(): Promise<{ ok: boolean, said: string }>,
 *   deniedReviews?(): Array<{ reviewId: string, action: string, rationale: string, riskLevel: string, at: number }>,
 *   approveDenied?(reviewId: string): Promise<true>,
 *   compact?(): Promise<void>,
 *   usePersistent?(model?: string): Promise<string>,
 *   givenEffort?(): Promise<string>,
 *   listModels?(): Promise<ModelInfo[]>,
 *   policy?(): { approvalPolicy: string | object, sandbox: object | null } | null,
 *   goal?(): Goal | null,
 *   readGoal?(): Promise<Goal | null>,
 *   onGoal?(fn: (goal: Goal | null) => void): () => void,
 *   setGoal?(wish: { objective?: string, status?: string, tokenBudget?: number | null, edit?: boolean }): Promise<Goal | null>,
 *   achievedGoal?(): Achievement | null | Promise<Achievement | null>,
 *   setShown?(shown: boolean): void,
 *   pauseGoal?(): Promise<Goal | null>,
 *   resumeGoal?(): Promise<Goal | null>,
 *   clearGoal?(): Promise<boolean>,
 *   parent?(): { id: string, title: string } | null,
 *   readOnly?(): string,
 *   queued?(): Array<{ messageId: string, text: string, attachments: Attachment[] }> | Promise<Array<{ messageId: string, text: string, attachments: Attachment[] }>>,
 *   takeBack?(messageId: string): Promise<boolean>,
 *   sendNow?(messageId: string): Promise<boolean>,
 *   queueActions?(): { takeBack: boolean, sendNow: boolean },
 *   sendBlocked?(): string,
 *   resumeInterrupted?(): Promise<AgentEvent | null>,
 *   resumeTurn?(o?: { turnTrigger?: string }): Promise<AgentEvent | null>,
 *   answerQuestions?(itemId: string, answers: Array<{ index: number, question: string, answer: string }>): Promise<boolean>,
 *   resumable?(): boolean,
 *   memories?(): { useMemories: boolean, generateMemories: boolean, started: boolean },
 *   setMemories?(m: { useMemories?: boolean, generateMemories?: boolean }): Promise<boolean>,
 *   setMemoryMode?(mode: 'enabled' | 'disabled'): Promise<void>,
 *   dismissNudge?(keep?: boolean): void,
 *   retrySafetyBuffered?(o: { turnId: string, model: string }): Promise<AgentEvent | null>,
 *   stopSubagents?(): Promise<void>,
 *   dispose(o?: { why?: string }): void
 * }} Conversation
 */

/* The engines, in the order the router loads them (src/engines/registry.js). */
const { ENGINE_IDS } = require('./registry');
const STOP_REASONS = Object.freeze(['endTurn', 'toolUse', 'maxTokens', 'refused', 'reasoningOnly']);
const ERROR_KINDS = Object.freeze(['auth', 'permission', 'modelNotEnabled', 'throttled', 'usageLimit', 'contextTooLong', 'badRequest', 'refused', 'unavailable', 'aborted', 'notStarted', 'notInstalled', 'exited']);
const PERMISSION_DECISIONS = Object.freeze(['allowOnce', 'allowSession', 'deny']);
/* What a rewind takes back (rewindModes()), in the order Claude Code's panel lists them. */
const REWIND_MODES = Object.freeze(['both', 'conversation', 'code']);

class EngineError extends Error {
  /* code: 'notFound' (no such program or engine), 'elsewhere' (another process runs the conversation), 'unsupported',
     'rewindFailed' (Codex's files could not go back: rewindStage above), or 'notKept' (the program never kept the conversation: one started here that sent no message before its program
     stopped; the error's `engine` names the engine, and `temporary` says whether it was started as a temporary one).
     An 'elsewhere' error from the router's session() carries `engine`, the engine's id, `retryable` true (the program
     that holds the conversation lets go of it some time, and the page opens it then) and `where`, the phrase
     runningElsewhere() gave. Codex's own refusal to open one carries the same three, `where` '' when it cannot name the
     holder; its refusal to rename or delete one carries `engine`, `where` when it can name the holder, and `retryable`
     only while the holder lets go of it. A start or an opening that fails because the agent's own program is not
     installed carries `notInstalled: true` and `engine`, whatever its code ('notFound' for Claude Code's), which a page
     offers to install it by; the window gets both as they are (src/agent-host/wire.js). An opening that fails because
     the agent has no conversation of that id carries `absent: true`, whatever its code, only where that is known: the
     conversation host's open() with the engine alone when absent() says so ('notFound'), Codex's when the app-server has
     no record of the thread and every channel keeps its conversations in one CODEX_HOME, OpenCode's when its whole list
     of conversations was read without it ('noConversation'). A scheduled task's run takes it for
     its conversation gone (src/agent-host/schedule-dispatch.js). */
  constructor(code, message) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
  }
}

module.exports = { ENGINE_IDS, STOP_REASONS, ERROR_KINDS, PERMISSION_DECISIONS, REWIND_MODES, EngineError };
