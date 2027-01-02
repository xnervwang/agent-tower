// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Shapes shared by src/opencode/, src/host/ and src/ui/. Only JSDoc and frozen constants live here, so every module
 * can require it without pulling in the vscode API.
 */

/**
 * @typedef {{ role: 'user' | 'assistant', content: ContentBlock[] }} Message
 */

/**
 * @typedef {(
 *   { type: 'text', text: string } |
 *   { type: 'image', mediaType: string, data: string } |
 *   { type: 'toolUse', id: string, name: string, input: object } |
 *   { type: 'toolResult', toolUseId: string, content: Array<{ type: 'text', text: string } | { type: 'image', mediaType: string, data: string }>, isError?: boolean } |
 *   { type: 'reasoning', text: string, providerId?: string, opaque?: unknown }
 * )} ContentBlock
 * `image.data` is base64. `reasoning.opaque` is whatever the provider must get back unchanged (a signature, encrypted
 * content); it is sent back only to the provider named by `providerId`.
 */

/**
 * @typedef {{ name: string, description: string, inputSchema: object }} ToolSpec  JSON Schema for the input.
 */

/**
 * @typedef {{
 *   model: ModelInfo,
 *   system: Array<{ text: string, cache?: boolean }>,
 *   messages: Message[],
 *   tools: ToolSpec[],
 *   maxOutputTokens?: number,
 *   effort?: 'low' | 'medium' | 'high',
 *   cacheLastMessage?: boolean
 * }} ChatRequest
 * `cache: true` on a system part, and `cacheLastMessage`, mark prompt-cache points.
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

/**
 * @typedef {(
 *   { type: 'text', delta: string } |
 *   { type: 'reasoning', delta: string, opaque?: unknown } |
 *   { type: 'toolUseStart', index: number, id: string, name: string } |
 *   { type: 'toolUseDelta', index: number, inputDelta: string } |
 *   { type: 'toolUseEnd', index: number } |
 *   { type: 'usage', input: number, output: number, cacheRead?: number, cacheWrite?: number } |
 *   { type: 'stop', reason: StopReason } |
 *   { type: 'error', error: ProviderError }
 * )} StreamEvent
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
 *   { kind: 'exited', message: string, exitCode?: number, signal?: string, stderr?: string } |
 *   { kind: 'disconnected', message: string }
 * )} ProviderError
 * 'notInstalled': the agent's own program is not installed, so it could not start; `engine` names the agent. An error
 * of another kind that says so carries `notInstalled: true` and `engine` too; the turn's row on the page carries both
 * (src/ui/view-model.js endTurn).
 * Claude Code's 'exited' error of a program that wrote to its error output has that output as its message and in
 * `stderr`, with its `exitCode` or `signal`, which the message then no longer names.
 * 'disconnected': OpenCode no longer reads the events of its own server (src/opencode/mapper.js streamLost), so its
 * engine starts it again; the model is not at fault.
 */

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   checkAuth(signal?: AbortSignal): Promise<{ ok: boolean, detail: string }>,
 *   listModels(signal?: AbortSignal): Promise<ModelInfo[]>,
 *   stream(req: ChatRequest, signal?: AbortSignal): AsyncIterable<StreamEvent>
 * }} ModelProvider
 */

/**
 * `run` does not throw for an ordinary failure: it returns `isError: true` with a message the model can read.
 * @typedef {{
 *   spec: ToolSpec,
 *   needsPermission(input: object, ctx: ToolContext): PermissionRequest | null,
 *   run(input: object, ctx: ToolContext): Promise<{ content: string, isError?: boolean, display?: object }>
 * }} Tool
 */

/**
 * @typedef {{ cwd: string, signal: AbortSignal, sessionId: string }} ToolContext
 */

/**
 * @typedef {{
 *   kind: 'edit' | 'write' | 'command' | 'read-outside' | 'other',
 *   tool: string,
 *   summary: string,
 *   detail?: string,
 *   path?: string,
 *   command?: string,
 *   diff?: { path: string, before: string, after: string }
 * }} PermissionRequest
 * `other` is any permission outside the four, such as fetching a web page or starting a subagent: `summary` names it and
 * `detail` carries its input.
 */

/** @typedef {'allowOnce' | 'allowSession' | 'deny'} PermissionDecision */

/**
 * Events the agent core emits for one conversation; the UI draws from these and nothing else.
 *
 *   turnStart        `modelId` is `provider/model`. `unsolicited: true` marks a turn the agent began itself, with no
 *                    userMessage, after a subagent or a background command it waited for finished. `origin`, when
 *                    given, names what began it, as on userMessage.
 *   userMessage      `synthetic: true` says the user did not type the text. With `origin` it is what the program gave
 *                    the model: 'task-notification' (a background task ended), 'peer' (another conversation's message,
 *                    `from` its name and `fromSession` its session id, when the agent can tell it), 'subagent-report' (a
 *                    subagent handed back, `from` its name), 'subagent-message' (what a subagent sent while it ran,
 *                    `from` its name; both with `agentId`, the call that started it, where the agent can tell it),
 *                    'scheduled' (a
 *                    scheduled prompt, `wakeup` naming what set it: 'schedule_wakeup', 'loop_wakeup' or 'cron'; when
 *                    Claude Code receives such a prompt's text later, it sends the prompt again under the
 *                    same `messageId`, which replaces the first) or
 *                    'event' (an event from outside the conversation: a channel's message, a timer, a check-in);
 *                    without one, a plugin added it for the model: a work-plan line, a turn-end note. `attachments`
 *                    names what was sent with the text. A replayed one carries `messageId`, the agent's id of that
 *                    message (rewinding goes by it).
 *                    `held: true` marks a message sent while a turn runs that waits for a turn to take it up, given at
 *                    once with a `messageId`; the page draws it at the end of the conversation, marked Queued. A
 *                    userMessage with the `messageId` of one already given takes its place instead of adding a row: the
 *                    agent gives the message again without `held` when a turn takes it up, after that turn's turnStart
 *                    and with `at` the time it did. `ownId: true` says the `messageId` is the agent core's own, which
 *                    pairs the two and names the held message to takeBack() and sendNow(); it is not the agent's id
 *                    of the message, so rewinding and forking do not go by it.
 *   userMessageTaken   the program took a message, for whoever handed it on (src/delivery-receipt.js); the page draws
 *                    nothing for it. `messageId` names the message that began the turn in progress, from a
 *                    conversation whose `takenSignal` is true (OpenCode's here, and Claude Code's); `clientId`, from one
 *                    whose `steerSignal` is true (Codex's), names a message Codex took into the turn that runs, as it
 *                    answered the message's turn/steer. src/engines/contract.js says when each comes. Live only.
 *   userMessageWithdrawn   the held message `messageId` will not be taken up, and its row goes: `reason` 'takenBack'
 *                    after takeBack(), 'discarded' when the agent dropped it (OpenCode's, when the user stops the turn
 *                    it waited behind), 'unsent' when the conversation was let go before it went. The page gives the
 *                    words of a discarded or unsent one of the user's back to the message box.
 *   queue            `messageIds`, in the order sent, whenever that changes: the held messages takeBack() and
 *                    sendNow() can act on.
 *   text, reasoning  a replayed one may carry the `at` of its message.
 *   permission       `toolId` names the call that asked.
 *   usage            when the agent reports `contextWindow`, the share in use can be shown before the model list knows
 *                    the window. `model`, where the agent gives it, is the model the call came from, which the reply's
 *                    figures name in place of the one picked; Claude Code's carries its [1m] mark, as turnStart's
 *                    `modelId` names the model.
 *   turnEnd          `kept` and `unsure`, from Codex only, on the end a send() resolves with for a message its app-server
 *                    exited without answering and that is not sent again: `kept` says Codex has the message all the
 *                    same, `unsure` that whether it does is not known (src/engines/contract.js turnEnd). Whoever handed
 *                    the message on takes the first as taken and the second as not known, where such an error alone
 *                    says it was not taken.
 *   retry            the agent will call the model again in `waitMs`; `attempt` 0 says that call has started.
 *   options          all of the conversation's settings, sent again each time one of them changes.
 *   commands         the slash commands the agent offers; a message `/<name> args` runs one.
 *   compaction       the agent compacting the conversation: 'running', then 'completed' with the summary it wrote,
 *                    or 'failed' / 'cancelled'.
 *   subagent         a subagent of this conversation: its session `childId`, its title and status, `toolId` the call
 *                    of this conversation that started it, and `event` one text, reasoning, toolCall or toolResult
 *                    event of its own; `tokens`, where the agent counts them, the tokens it has used so far, which
 *                    the agent map shows on its card, and `transcript`, the absolute path of the subagent's own
 *                    transcript, which its details open; `model`, the model it runs on, which its details name;
 *                    `startedAt`, when its call was made, and `at`, when the message the event comes from was written.
 *                    `permission.subagent` and `toolCall.subagent` name the subagent a request came from.
 *   question         a form the agent asks the user to fill in, answered with respondQuestion(); `questionSettled`
 *                    says how it was answered. Its `schema` is a JSON Schema object whose properties are strings,
 *                    enums, arrays of enums, numbers, integers or booleans. A question from a replay comes settled:
 *                    `settled` says how, and an accepted one carries the `answer` content. A `questionSettled` may
 *                    carry the `answer` given, keyed by property, which the question's row keeps. A `grant`
 *                    ({ allowSession?, places? }, as a permission request carries them in src/engines/contract.js)
 *                    marks a question whose card offers a second answer ("Yes, and don't ask again").
 *   background       work the agent left running after its turn, such as a shell command it moved to the background:
 *                    'running' until the process exits, then 'done'. `kind` is 'shell', or the kind of task the agent
 *                    names otherwise (Claude Code's 'monitor', 'workflow'), which the agent map names.
 * @typedef {(
 *   { type: 'turnStart', turnId: string, at: number, modelId?: string, effort?: string, mode?: string, unsolicited?: true, origin?: Origin } |
 *   { type: 'userMessage', text: string, at: number, synthetic?: boolean, origin?: Origin, from?: string, fromSession?: string, agentId?: string, wakeup?: string,
 *     attachments?: Attachment[], messageId?: string, held?: true, ownId?: true } |
 *   { type: 'userMessageTaken', messageId: string } |
 *   { type: 'userMessageTaken', clientId: string } |
 *   { type: 'userMessageWithdrawn', messageId: string, reason: 'takenBack' | 'discarded' | 'unsent' } |
 *   { type: 'queue', messageIds: string[] } |
 *   { type: 'text', delta: string, at?: number } |
 *   { type: 'reasoning', delta: string, at?: number } |
 *   { type: 'textEnd', replyId?: string } |
 *   { type: 'thinkingTokens', estimate: number | null } |
 *   { type: 'toolCall', id: string, name: string, input: object, at: number, subagent?: { childId: string, title: string }, namespace?: string } |
 *   { type: 'toolResult', id: string, content: string, isError: boolean, display?: object, at: number } |
 *   { type: 'permission', requestId: string, request: PermissionRequest, toolId?: string, subagent?: { childId: string, title: string } } |
 *   { type: 'permissionSettled', requestId: string, decision: PermissionDecision } |
 *   { type: 'question', requestId: string, message: string, schema: object, toolId?: string, subagent?: { childId: string, title: string },
 *     settled?: 'accept' | 'decline' | 'cancel', answer?: object, grant?: { allowSession?: object, places?: object[] } } |
 *   { type: 'questionSettled', requestId: string, action: 'accept' | 'decline' | 'cancel', answer?: object } |
 *   { type: 'usage', input: number, output: number, cacheRead?: number, cacheWrite?: number, contextUsed: number, contextWindow?: number, costUsd?: number,
 *     model?: string } |
 *   { type: 'turnEnd', turnId: string, reason: StopReason | 'aborted' | 'error', at: number, error?: ProviderError, kept?: true, unsure?: true } |
 *   { type: 'title', title: string } |
 *   { type: 'retry', attempt: number, waitMs?: number, error?: ProviderError, at: number } |
 *   { type: 'options', options: ConfigOption[] } |
 *   { type: 'commands', commands: Array<{ name: string, description: string, menuDescription?: string, aliases?: string[] }> } |
 *   { type: 'compaction', status: 'running' | 'completed' | 'failed' | 'cancelled', id?: string, summary?: string, error?: string } |
 *   { type: 'subagent', childId: string, title: string, status: 'running' | 'done' | 'stopped' | 'failed', toolId?: string, error?: string, event?: AgentEvent,
 *     tokens?: number, transcript?: string, model?: string, startedAt?: number, at?: number } |
 *   { type: 'background', id: string, kind: string, title: string, status: 'running' | 'done', pid?: number, at: number,
 *     outcome?: 'completed' | 'failed' | 'stopped' }
 * )} AgentEvent
 */

/**
 * Something sent along with a message's text, as the chat page names it: an image, a file the agent reads itself,
 * or a selection. An image carries what the page draws it from, when the agent says: `path`, a file on the machine
 * the agent runs on (absolute, unless the agent was given a relative one), or `url`, the image itself as a data: URL,
 * or the web address it was sent as, which the page does not fetch. Codex's carry them live and replayed.
 * @typedef {{ kind: 'image' | 'file' | 'selection', name: string, path?: string, url?: string }} Attachment
 * @typedef {'task-notification' | 'peer' | 'subagent-report' | 'subagent-message' | 'scheduled' | 'event'} Origin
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
 * A conversation as the agent core hands it to the UI (src/opencode/index.js makes them; src/host/backend.js lists
 * what the host relies on).
 *
 *   send             resolves with the message's turnEnd and never rejects. A message sent while a turn runs waits
 *                    for that turn, held (userMessage `held`). `extra` may also be the images array alone.
 *   takenSignal, steerSignal   read-only; true where the conversation gives the userMessageTaken that says its program
 *                    took a message: takenSignal for a message that begins a turn (OpenCode's here, and Claude Code's),
 *                    steerSignal for one steered into the turn that runs (Codex's). src/engines/contract.js says when
 *                    each comes.
 *   takeBack, sendNow, queueActions, queued   takeBack(messageId) takes a held message back: its send() resolves
 *                    with null. sendNow(messageId) stops the running turn, so that every message held then goes next,
 *                    together in one prompt in the order sent, as Claude Code's program takes up the messages that
 *                    waited; the page offers it as Send now, Send all now for more than one. Each is a Promise of
 *                    whether it did it. queueActions() is { takeBack, sendNow }, what the conversation can
 *                    do; queued() gives the held messages, [{ messageId, text, attachments }] in the order sent.
 *   options          returns [] when the agent offers no settings.
 *   setOption        changes a setting from the next turn on.
 *   commands         its slash commands as the agent last offered them.
 *   respondQuestion  answers a `question` event; false when that request is no longer open; `always` answers a question
 *                    that carries a `grant` with its second answer, and `destination` names which of the grant's
 *                    `places` keeps it.
 *   reload           used after a rewind.
 * @typedef {{
 *   id: string, cwd: string, title: string, status: 'working' | 'waiting' | 'idle', waitingTool: string,
 *   waitingKind: '' | 'permission' | 'question' | 'plan',
 *   lastUserAt: number, lastReplyAt: number, readonly takenSignal?: boolean, readonly steerSignal?: boolean,
 *   on(listener: (ev: AgentEvent) => void): () => void,
 *   send(text: string, extra?: { images?: Array<{ mediaType: string, data: string, name?: string }>, files?: FileRef[] }): Promise<AgentEvent | null>,
 *   abort(): void,
 *   setModel(model: ModelInfo | string): Promise<void>,
 *   getModel(): string,
 *   options(): ConfigOption[],
 *   setOption(id: string, value: string): Promise<void>,
 *   commands(): Array<{ name: string, description: string }>,
 *   attachments(): { images: boolean, files: boolean, selection: boolean },
 *   respondPermission(requestId: string, decision: PermissionDecision): boolean,
 *   respondQuestion(requestId: string, answer: { action: 'accept', content: object, always?: true, destination?: string } | { action: 'decline' | 'cancel' }): boolean,
 *   history(): Promise<AgentEvent[]>,
 *   reload(): Promise<AgentEvent[]>,
 *   checkBackground(): void,
 *   takeBack?(messageId: string): Promise<boolean>,
 *   sendNow?(messageId: string): Promise<boolean>,
 *   queueActions?(): { takeBack: boolean, sendNow: boolean },
 *   queued?(): Array<{ messageId: string, text: string, attachments: Attachment[] }>,
 *   dispose(): void
 * }} Conversation
 */

/**
 * @typedef {(
 *   { kind: 'meta', format: 1, id: string, cwd: string, createdAt: number, providerId: string, modelId: string, title?: string } |
 *   { kind: 'message', at: number, message: Message } |
 *   { kind: 'usage', at: number, input: number, output: number, cacheRead?: number, cacheWrite?: number, costUsd?: number } |
 *   { kind: 'title', at: number, title: string } |
 *   { kind: 'model', at: number, providerId: string, modelId: string }
 * )} SessionRecord
 */

const STOP_REASONS = Object.freeze(['endTurn', 'toolUse', 'maxTokens', 'refused', 'reasoningOnly']);
const ERROR_KINDS = Object.freeze(['auth', 'permission', 'modelNotEnabled', 'throttled', 'usageLimit', 'contextTooLong', 'badRequest', 'refused', 'unavailable', 'aborted', 'stuck', 'notStarted', 'notInstalled', 'exited', 'disconnected']);
const PERMISSION_DECISIONS = Object.freeze(['allowOnce', 'allowSession', 'deny']);

module.exports = { STOP_REASONS, ERROR_KINDS, PERMISSION_DECISIONS };
