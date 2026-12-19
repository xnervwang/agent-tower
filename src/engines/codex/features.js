// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The parts of the Codex engine kept in files of their own. Each module here exports create(api) and returns an
 * object with any of these:
 *   engine                    methods added to the engine, when it has none of that name
 *   conversation(conv)        an object of methods added to each Conversation the engine makes, when it has none of
 *                             that name
 *   onNotification(m, p, ch)  each notification from any of this window's app-servers, after the open conversation
 *                             it is for has had it; ch is the name of the channel whose app-server sent it
 *   sessionInfo(info, t)      fields added to the row a listed conversation gets, from Codex's thread `t`, or a Promise
 *                             of them for a row whose fields it reads first; the listing waits for those a little
 *   status()                  lines for Show Status: a string, an array of strings, or a Promise of either, each line
 *                             starting with what it is about ("Codex wake-ups: ..."); the engine's statusRows()
 *                             (src/engines/codex/status.js) puts them after its own
 *   held(id, holder)          the engine did not open conversation `id` because another process holds it (holder as
 *                             holders.js holderOfThread gives it, or null when this system cannot name it)
 *   pending(id)               PendingItems of its own for conversation `id`, which pending.js adds to the list it
 *                             sends once a turn is over
 *   resumeFailed(s, id, err)  thread/resume of `id` on handle `s` failed with `err`: a Promise of an answer to open the
 *                             conversation with in its place ({ thread, model, reasoningEffort }), or of null
 *   beforeOpen(s, thread)     a Promise session() waits for before it makes the conversation of `thread`
 *   aborting(conv)            the user is stopping `conv`'s turn: a Promise that turn/interrupt waits for
 *   subagentStopped(conv, child)   that stop has stopped `conv`'s sub-agent thread `child` (at any depth): a Promise the
 *                             stop waits for
 *   channelsChanged(names)    the window's channels changed, and channels `names` start Codex otherwise now or are gone:
 *                             their app-servers take no new turn (index.js channelsChanged)
 *   adoptedHost({ hostPid, pid, threads })   the engine took on app-server `pid` an earlier conversation host left
 *                             running (index.js adopt()), with the conversations `threads`; `hostPid` is that host's.
 *                             Each of those conversations is made as one opened here is, conversation(conv) and all
 *   suspend()                 when the conversation host hands over and the engine leaves its app-servers running for
 *                             the next one (index.js suspend()); dispose() for a part that has none
 *   dispose()                 when the engine is disposed
 * `api` is { ctx, log, server(channel), open, fireSessions(ev), holderOf(id, s), subAgentsOf(s, id), codexHomeOf(s),
 * ownServers(), serverPids(), pick(channel), features, openConfig(s, model), modelOf(s, id), choiceOf(s, id),
 * forkParams(s, id), noteFork(id, model) }: open is the Map of this window's open conversations by id, serverPids the
 * pids of every app-server running, those that take no new turn too, features the list of the others' objects,
 * openConfig the `config` a request that opens a conversation of `model` gets, modelOf the model a thread last ran with,
 * choiceOf its { model, effort } now, forkParams what a thread/fork of it carries besides where it forks, and noteFork
 * records a fork the engine made.
 */
module.exports = [
  require('./temporary'),
  require('./account'),
  require('./goals'),
  require('./wakeup'),
  require('./page-info'),
  require('./status'),
  /* The work plan plugin in Codex: installing, checking, trusting, the token mode, and removing it. */
  require('./plugin'),
  require('./elsewhere'),
  require('./pending'),
  require('./session-list'),
  require('./background'),
  /* The mode menu's choices from Codex's permission profiles and requirements. */
  require('./permission-picks'),
  /* Everything a conversation left running, stopped at once when the user stops the background conversations. */
  require('./stop-left'),
  require('./native'),
  /* A supervisor's model and effort for a conversation no window shows, set when one opens it. */
  require('./supervisor-choice'),
  /* The skill list beside each open conversation's plan, for the plugin's skill search. */
  require('./skill-list'),
  /* The skills list budget and the skills turned off, written into Codex's config.toml. */
  require('./skill-settings'),
  /* Approvals asked for in another window or in the terminal interface, from the plugin's marks. */
  require('./waiting-marks'),
  /* Forking from a turn or before a message, and rewinding to before a message. */
  require('./branching'),
  /* A listed conversation's name from Codex's session index when its database row has none, and the MCP tools' titles. */
  require('./items'),
  /* A listed conversation waiting for the answer to questions Codex left in a reply. */
  require('./reply-questions'),
  /* The answers to those questions, steered into the turn that asked as Codex's panel sends them. */
  require('./async-answers'),
  /* The open conversations that keep the context window Codex loaded them with after the setting changed. */
  require('./context-window'),
  /* A sub-agent's conversation opened in its own tab: unloaded when Codex will not resume it, and naming its parent. */
  require('./subagent-open'),
  /* A sub-agent card's role, spawn model and latest turn's lines, heard before subagents.js tells of a change. */
  require('./subagent-cards'),
  /* Each open conversation's sub-agents for its agent map, the finished ones too, with what each is doing. */
  require('./subagents'),
  /* The end of a sub-agent a stop interrupted after its parent's turn was over, which Codex reports no item of. */
  require('./subagent-stop'),
  /* The commands each open conversation's sub-agents run, as background work of the conversation itself. */
  require('./subagent-work'),
  /* A name for a conversation added from elsewhere with none, as Codex's page names one it adds to its list. */
  require('./added-title'),
  /* Codex's own settings and information: skills for `$`, MCP servers, hooks, plugins, AGENTS.md and memories,
     config.toml, signing out and feedback. */
  require('./settings'),
  /* The apps a conversation can use, for `$` after the skills. */
  require('./app-list'),
  /* What the model list offers a signed-in account: the persistent effort, and a retiring model's replacement. */
  require('./model-offers'),
  /* Whether each channel's Codex is the build the engine's protocol was checked against. */
  require('./protocol-check'),
  /* What another Codex process changes in Codex's files, for the session list to read again. */
  require('./outside-changes'),
  /* Actions automatic review denied, and approving one for a retry. */
  require('./approvals'),
  /* An MCP server whose sign-in expired, as Codex's page prompts to reconnect it. */
  require('./mcp-reauth'),
  /* Signing Codex in from its page when it has no credentials: ChatGPT, a device code or an API key. */
  require('./sign-in'),
  /* The tool a listed conversation open here waits for an approval of. */
  require('./waiting-tool'),
  /* config.toml read again by the app-servers, so that their conversations run the hooks trusted elsewhere. */
  require('./config-reload'),
];
