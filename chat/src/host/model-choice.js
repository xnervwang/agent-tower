// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A session object (src/host/backend.js) that asks the user for a model before the first message of a new
 * conversation when OpenCode lists neither the model set for new OpenCode conversations nor the one used last
 * (src/host/models.js startListed): OpenCode gives every new session a default model of its own, which may not be one
 * the user wants. The choice reaches the chat page as a { type: 'ui.model', model } event,
 * which src/ui/view-model.js reduces. Everything else passes through.
 */
/* What a message whose models could not be listed for want of the background process says (background.js). */
const { unreachedNotice } = require('./background');

/*
 * deps:
 *   needsChoice        whether the first message waits for the user to pick a model
 *   choose()           Promise of the picked ModelInfo, or null when the user dismissed the picker
 *   tell(text)         says why a message was not sent
 */
function withModelChoice(inner, deps) {
  const listeners = new Set();
  const emit = (ev) => { for (const fn of [...listeners]) { try { fn(ev); } catch (_) { /* the others still run */ } } };
  const raw = inner.on((ev) => emit(ev));
  const unsubscribe = typeof raw === 'function' ? raw : () => { if (raw && typeof raw.dispose === 'function') raw.dispose(); };
  let chosen = null;
  let pending = deps.needsChoice === true;
  let choosing = null;

  /* `how`, when given, goes to the engine's conversation as it is (a Codex conversation's { forNew }). */
  function setModel(model, how) {
    pending = false;
    chosen = model;
    const r = how === undefined ? inner.setModel(model) : inner.setModel(model, how);
    emit({ type: 'ui.model', model });
    return r;
  }

  async function ensureModel() {
    if (!pending) return true;
    if (!choosing) {
      choosing = Promise.resolve().then(() => deps.choose()).then(async (m) => {
        if (m && pending) await setModel(m);
        return !pending;
      }).finally(() => { choosing = null; });
    }
    return choosing;
  }

  const pass = (name) => (...a) => (typeof inner[name] === 'function' ? inner[name](...a) : undefined);
  const facade = {
    get id() { return inner.id; },
    /* The engine the conversation runs on (src/engines/contract.js), as the router marked it; '' for none. */
    get engine() { return inner.engine || ''; },
    get cwd() { return inner.cwd; },
    get title() { return inner.title; },
    get status() { return inner.status; },
    get waitingTool() { return inner.waitingTool; },
    get waitingInput() { return inner.waitingInput; },
    get waitingKind() { return inner.waitingKind || ''; },
    get turnRunning() { return inner.turnRunning; },
    /* Whether a message steered into the running turn has a userMessageTaken of its clientId once the program took
       it there (src/engines/contract.js), for the window's receipt of a message it hands on (src/delivery-receipt.js). */
    get steerSignal() { return inner.steerSignal === true; },
    /* Whether a message that begins a turn has a userMessageTaken once its program takes it (Claude Code's and
       OpenCode's), so that the same receipt waits for the program to take the message. */
    get takenSignal() { return inner.takenSignal === true; },
    /* Whether send() takes { op, before } and keeps the message until the conversation host has it
       (src/agent-host/remote.js). */
    get keepsSends() { return inner.keepsSends === true; },
    get lastUserAt() { return inner.lastUserAt; },
    get lastReplyAt() { return inner.lastReplyAt; },
    /* When the conversation last had a message, where its engine knows: the session manager starts from it instead of
       the moment the conversation was opened. */
    get lastActiveAt() { return inner.lastActiveAt; },
    get createdAt() { return inner.createdAt; },
    get model() { return chosen; },
    /* As <provider>/<model>. A Claude Code conversation's is the model its program runs on, which need not be the one
       picked (one its organization's settings refuse). */
    get modelName() {
      if ((inner.engine || '') === 'claude') {
        let running = '';
        try { running = typeof inner.getModel === 'function' ? String(inner.getModel() || '') : ''; } catch (_) { running = ''; }
        if (running) return running;
      }
      if (chosen) return chosen.id;
      try { return typeof inner.getModel === 'function' ? String(inner.getModel() || '') : ''; } catch (_) { return ''; }
    },
    get needsChoice() { return pending; },
    on(fn) {
      listeners.add(fn);
      const off = () => { listeners.delete(fn); };
      off.dispose = off;
      return off;
    },
    /* Null when no model was picked: a message not taken (src/delivery-receipt.js), whose words the page puts back in
       the box. */
    async send(text, extra, how) {
      let ok;
      try { ok = await ensureModel(); } catch (e) {
        deps.tell(unreachedNotice(e) || `Couldn't send the message: listing the models failed (${(e && e.message) || e}).`);
        return null;
      }
      if (!ok) { deps.tell("Couldn't send the message: choose a model first."); return null; }
      return how !== undefined && inner.keepsSends === true ? inner.send(text, extra, how) : inner.send(text, extra);
    },
    abort: pass('abort'),
    unsent: () => (typeof inner.unsent === 'function' ? inner.unsent() : []),
    setModel,
    getModel: () => facade.modelName,
    preferEffort: pass('preferEffort'),
    options: () => (typeof inner.options === 'function' ? inner.options() : []),
    commands: () => (typeof inner.commands === 'function' ? inner.commands() : []),
    attachments: () => (typeof inner.attachments === 'function' ? inner.attachments() : { images: false, files: false, selection: false }),
    respondQuestion(requestId, answer) { return typeof inner.respondQuestion === 'function' ? inner.respondQuestion(requestId, answer) : false; },
    setOption(optionId, value, o) {
      if (typeof inner.setOption !== 'function') return Promise.reject(new Error('This agent has no settings for a conversation.'));
      return Promise.resolve().then(() => (o === undefined ? inner.setOption(optionId, value) : inner.setOption(optionId, value, o)));
    },
    /* `message`, with a Deny: what the user wrote for the agent instead (src/engines/contract.js respondPermission).
       The page hands it over as { message }; the conversation gets the string, or an object with what an allow passes
       on as well (allowExtras). */
    respond(requestId, decision, message) {
      const words = message && typeof message === 'object' ? message.message : message;
      const extras = allowExtras(message);
      const more = extras ? [{ ...(typeof words === 'string' ? { message: words } : {}), ...extras }] : typeof words === 'string' ? [words] : [];
      if (typeof inner.respondPermission === 'function') return inner.respondPermission(requestId, decision, ...more);
      return typeof inner.respond === 'function' ? inner.respond(requestId, decision, ...more) : false;
    },
    respondPermission(requestId, decision, message) { return facade.respond(requestId, decision, message); },
    runInBackground: (toolId) => (typeof inner.runInBackground === 'function' ? Promise.resolve().then(() => inner.runInBackground(toolId)) : Promise.resolve('notFound')),
    commandOutput: (toolId) => (typeof inner.commandOutput === 'function' ? Promise.resolve().then(() => inner.commandOutput(toolId)) : Promise.resolve(null)),
    /* Only for an agent that can say what fills its context: the panel offers the breakdown when the conversation has
       contextUsage, and an agent without one (OpenCode) would answer null, which the box over the ring shows as a failure. */
    ...(typeof inner.contextUsage === 'function' ? { contextUsage: (o) => Promise.resolve().then(() => inner.contextUsage(o)) } : {}),
    /* Only for an agent whose commands can change while nothing runs (Codex's /review once its folder is a repository):
       the panel asks it again as the page's / menu opens. */
    ...(typeof inner.refreshCommands === 'function' ? { refreshCommands: () => inner.refreshCommands() } : {}),
    /* With { before }, the turns before an earlierHistory event's place. */
    history: (...a) => (typeof inner.history === 'function' ? inner.history(...a) : []),
    reload: () => (typeof inner.reload === 'function' ? Promise.resolve().then(() => inner.reload()) : Promise.reject(new Error("This agent doesn't support reloading a conversation."))),
    checkBackground: pass('checkBackground'),
    /* Whether the engine's conversation runs tools unasked (src/engines/contract.js); undefined when it cannot say. */
    runsUnasked: () => (typeof inner.runsUnasked === 'function' ? inner.runsUnasked() : undefined),
    dispose() {
      unsubscribe();
      listeners.clear();
      if (typeof inner.dispose === 'function') inner.dispose();
    },
  };
  /* What only some engines' conversations offer (src/engines/contract.js): the information box's own rows, compacting
     the conversation now, and stopping what it left running; Codex's approval policy and sandbox, carrying out the plan
     plan mode proposed, Branch in new chat, and what its agent map reads and does (src/host/codex-map.js): its goal and
     its changes, the commands that left it and stopping one, and removing its wake-up, and its sub-agents; Codex's queue and its buttons,
     Edit message, setting, pausing, resuming and clearing the goal, a sub-agent's parent and why it takes no
     messages, whether Codex keeps a thread of it, Persistent mode, stopping every command it left running, the actions automatic review denied and
     approving one for a retry, the effort Codex runs it with, and the models of its channel; Claude Code's choice of model for its list, the model its
     settings name and the models the account cannot use, session changes, prompt cache, Status,
     MCP status, Sandbox, Skills, Hooks, Permission rules and Memory dialogs with their edits, its MCP servers read on
     their own, the Marketplaces tab's adding and removing, restarting its program, auto mode's offer and cards, the
     messages from other sessions it holds, turning an MCP server on, off or connecting it again, the switch back to
     Bypass permissions, its plan, spend tags and output styles, Report a problem, the text of its Export session
     (src/engines/claude/extras.js), and
     handing it over to the window that takes it over, and Switch now over the messages that wait for its program to go; its taking a queued message back or sending it at once; OpenCode's stopping one
     subagent; the version of the agent's program, for the foot of the command menu. Absent when the engine's
     conversation has none. Every call and field an engine's conversation names for
     the conversation host (its remoteCalls and remoteFields) is here: test/parts/97j-forwarded-calls.js fails on one
     left out. */
  /* A Claude Code conversation's program, started before the first message (its start()). */
  if ((inner.engine || '') === 'claude' && typeof inner.start === 'function') facade.startProgram = () => inner.start();
  /* The engine conversation's methods the facade passes on when it has them, one a line and sorted. */
  for (const name of [
    'achievedGoal',
    'addMarketplace',
    'addPermissionRules',
    'alwaysDeliver',
    'answerAutoDefault',
    'answerBypassSwitch',
    'answerHeldMessage',
    'answerQuestions',
    'approveDenied',
    'authStatus',
    'autoMode',
    'backgroundWork',
    'chromeBrowsers',
    'chromeInfo',
    'chromeProbe',
    'chromeState',
    'clearGoal',
    'clearQueue',
    'compact',
    'connectChrome',
    'deleteMemoryFile',
    'deniedReviews',
    'detached',
    'disconnectChrome',
    'dismissNudge',
    'editHook',
    'editMessage',
    'editQueued',
    'exportConversation',
    'feedback',
    'feedbackFolder',
    'folderTrust',
    'forkThrough',
    'givenEffort',
    'goal',
    'handOver',
    'hasThread',
    'heldMessages',
    'holdsFirstMessage',
    'hooksInfo',
    'implementPlan',
    'info',
    'interrupt',
    'leftHeld',
    'listModels',
    'mcpAuthenticate',
    'mcpClearAuth',
    'mcpReconnect',
    'mcpRemove',
    'mcpServers',
    'mcpStatus',
    'mcpSubmitCallback',
    'mcpToggle',
    'memories',
    'memoryFileToOpen',
    'memoryFolderToOpen',
    'memoryInfo',
    'modelSelection',
    'onGoal',
    'openHereAnyway',
    'outputStyles',
    'parent',
    'pauseGoal',
    'pauseSuggestions',
    'pendingItems',
    'permissionRulesInfo',
    'pickHeldBy',
    'policy',
    'programRun',
    'programVersion',
    'promptCache',
    'promptCachingOff',
    'queueActions',
    'queued',
    'readGoal',
    'readMemoryFile',
    'readOnly',
    'readPlan',
    'readSessionChanges',
    'refreshMarketplace',
    'reloadOutputStyles',
    'removeMarketplace',
    'removePermissionRule',
    'removeWakeup',
    'reorderQueued',
    'requestAdminLimitIncrease',
    'respondDialog',
    'restartProgram',
    'resumable',
    'resumeGoal',
    'resumeInterrupted',
    'resumeQueue',
    'resumeTurn',
    'retrySafetyBuffered',
    'runsNow',
    'sandboxInfo',
    'savedModel',
    'selectChromeBrowser',
    'sendBlocked',
    'sendNow',
    'sendOne',
    'sessionChangeText',
    'sessionChanges',
    'setChromeSetting',
    'setGoal',
    'setMemories',
    'setMemoryMode',
    'setMemorySetting',
    'setOutputStyle',
    'setSandboxSetting',
    'setSkillState',
    'setSpendTags',
    'sideQuestion',
    'signInExpiresAt',
    'skillsInfo',
    'spendTags',
    'standsBy',
    'statusInfo',
    'steerQueued',
    'stopAll',
    'stopAllBackground',
    'stopAllLeftRunning',
    'stopAlwaysDeliver',
    'stopBackground',
    'stopDetached',
    'stopInfo',
    'stopSubagent',
    'stopSubagents',
    'stopTurn',
    'stopsSubagents',
    'subagents',
    'submitFeedback',
    'switchNow',
    'takeBack',
    'trustFolder',
    'unavailableModels',
    'unqueue',
    'usePersistent',
    'wakeup',
    'workLeft',
    'wouldWait',
    'writeMemoryFile',
  ]) {
    if (typeof inner[name] === 'function') facade[name] = (...a) => inner[name](...a);
  }
  return facade;
}

/* What an answer to a permission request passes on to the conversation besides its decision (src/engines/contract.js
   respondPermission), from the options the chat page answered with: the call's input changed before it runs (a part of
   an edit accepted), where the second answer keeps its grant (`destination`, the place picked on Claude Code's card),
   that the user read the request's message to its end (`readToEnd`), and that a deny was given with Esc (`byEscape`,
   on a Claude Code page). null when it passes on none of them. */
function allowExtras(opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const out = {};
  if (o.input && typeof o.input === 'object' && !Array.isArray(o.input)) out.input = o.input;
  if (typeof o.destination === 'string' && o.destination) out.destination = o.destination;
  if (o.readToEnd === true) out.readToEnd = true;
  if (o.byEscape === true) out.byEscape = true;
  return Object.keys(out).length ? out : null;
}

/* Whether a conversation's history has a turn or a message in it: one that has not asks for a model before its first
   message, whatever else its history holds, such as its options or its model. */
function hadTurn(events) {
  return Array.isArray(events) && events.some((ev) => !!ev && (ev.type === 'turnStart' || ev.type === 'userMessage'));
}

module.exports = { withModelChoice, hadTurn, allowExtras };
