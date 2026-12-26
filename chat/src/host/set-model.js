// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * setModel(sessionId, { model, effort, by, shown }) (Agent Tower's docs/protocol.md, "Changing a conversation's model"):
 * at the user's request, a supervisor changes the model or effort a conversation uses from its next message.
 *
 *   shown      the conversation is open here: it changes as if the user picked in its chat tab, the model through
 *              setModel() and the effort through setOption(); a turn already running finishes on the old ones
 *   in the host  not open here, but its agent goes on in the conversation host with no window showing it
 *              (deps.inHost): it opens here with no page (deps.openUnshown) and changes as when it is shown, its agent
 *              using the new model and effort from its next message; this window tells the user
 *   not shown  the backend keeps the choice in opencode-choices.json (keepSupervisorChoice) and sets it when the
 *              conversation next opens; the model file says what it will use, with `told: false` so that the window that
 *              opens it tells the user
 *
 * A model is named as the picker shows it, <provider>/<model> or the model part alone; for one the picker does not
 * list, the refusal names the models it does. A Claude Code or Codex conversation's answer and refusal name its models
 * as that agent does, without the engine's prefix (codex/<model> is <model>), as its model file does. Each change
 * writes the model file with `change` (src/host/model-file.js), tells the user in the window that shows the
 * conversation, and writes a line to the output channel. A Claude Code conversation's model or effort is not changed
 * while the setting that keeps such a pick to its conversation is off (rememberRefusal).
 *
 * No editor API here.
 */
const { engineOfModel } = require('../../../src/engines/index');
const engineRegistry = require('../../../src/engines/registry');
const { withoutMarks } = require('../../../src/title-marks');
const brand = require('../brand');

const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;
const MAX_TEXT = 200;
/* A reason has room for a refusal's whole listing (`listing`): LIST_ROOM characters of models after its first words. */
const MAX_REASON = 4000;
const LIST_ROOM = 3500;
const MAX_LISTED = 40;

const text = (v) => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '');
const fullId = (m) => (String(m.id).includes('/') || !m.providerId ? String(m.id) : `${m.providerId}/${m.id}`);
const nameOf = (m) => String((m && (m.name || m.id)) || '');

/* The notice in English, Simplified Chinese ('zh') or Traditional Chinese ('zh-tw'). */
function noticeText(lang, { supervisor, conversation, label, effort }) {
  if (lang === 'zh' || lang === 'zh-tw') {
    const word = lang === 'zh-tw' ? '思考程度' : '思考档位';
    return `主管「${supervisor || '主管'}」照你的要求把「${conversation}」的模型改成了 ${label}${effort ? `，${word} ${effort}` : ''}。`;
  }
  return `Supervisor "${supervisor || 'supervisor'}" changed the model of "${conversation}" to ${label}${effort ? `, effort ${effort}` : ''}, as you asked.`;
}

/* 'zh', 'zh-tw' or 'en', chosen as for the badge on a supervisor's message: `mode` is
   agentTower.chat.supervisorBadgeLanguage, `ui` VS Code's display language; Chinese is Traditional when the display
   language is Traditional Chinese (zh-tw, zh-hk). */
function languageOf(mode, ui) {
  const traditional = /^zh-(tw|hk|hant)\b/i.test(String(ui || ''));
  if (mode === 'chinese') return traditional ? 'zh-tw' : 'zh';
  if (mode === 'english') return 'en';
  return /^zh\b/i.test(String(ui || '')) ? (traditional ? 'zh-tw' : 'zh') : 'en';
}

/* A model id as conversations of `engine` name it: Claude Code's and Codex's without the engine's prefix. */
const asNamed = (engine, model) => {
  const v = String(model || '');
  return engine && engine !== 'opencode' && v.startsWith(`${engine}/`) ? v.slice(engine.length + 1) : v;
};

/* Why a supervisor may not change a Claude Code conversation's model or effort while `remember` ({ model, effort }, the
   settings rememberModelPerConversation and rememberEffortPerConversation under `section`) keeps no pick for the
   conversation; '' when it may. With either setting off, the conversation keeps no such pick, and a supervisor's
   change is not saved as Claude Code's own default either, as a pick in a chat page is: it would last only until the
   conversation's program starts again (src/engines/claude/index.js setModel, setOption and setRemember). */
function rememberRefusal(remember, { model = '', effort = '' } = {}, section = 'agentTower.chat') {
  const r = remember && typeof remember === 'object' ? remember : {};
  if (model && r.model === false) {
    return `${section}.rememberModelPerConversation is off in this window, so a model chosen for one conversation would not be kept for it`;
  }
  if (effort && r.effort === false) {
    return `this window cannot keep an effort level to one conversation: ${section}.rememberEffortPerConversation is off`;
  }
  return '';
}

/* The models a refusal names: the first MAX_LISTED, and how many more there are. A listing longer than LIST_ROOM ends
   at the last whole model that fits, and the rest are counted. */
const listing = (models, agent = 'OpenCode', engine = 'opencode') => {
  const shown = [];
  let used = 0;
  for (const m of models.slice(0, MAX_LISTED)) {
    const one = `${nameOf(m)} (${asNamed(engine, fullId(m))})`;
    if (shown.length && used + one.length + 2 > LIST_ROOM) break;
    shown.push(one);
    used += one.length + 2;
  }
  return shown.length ? `it can switch to: ${shown.join(', ')}${models.length > shown.length ? `, and ${models.length - shown.length} more` : ''}` : `${agent} lists no models yet`;
};
/* Why a conversation of `engine` cannot take `model`, `list` being the models it can switch to. A Codex
   conversation's reason has its own wording. */
const notOffered = (engine, model, list) => {
  if (engine === 'codex') return `Codex has no model ${model} for this conversation; it can switch to ${list.slice(0, MAX_LISTED).map((m) => asNamed(engine, fullId(m))).join(', ')}`;
  const agent = engineRegistry.labelOf(engine) || 'This agent';
  return `${agent} does not offer ${model}; ${listing(list, agent, engine)}`;
};

/*
 * deps:
 *   manager            src/host/session-manager.js: get(id) gives { conversation, title, state } for one open here
 *   models()           Promise of the models the picker shows (ModelInfo[]), of every agent
 *   engineOf(id)       optional: 'opencode', 'claude', 'codex' or 'antigravity', the conversation's agent, whose models alone it can
 *                      take; without it, the default engine's (src/engines/registry.js isDefault). A conversation
 *                      it gives no engine for is refused
 *   files              src/host/model-file.js
 *   keep(id, { model, effort })  Promise<boolean>: the backend's keepSupervisorChoice
 *   title(id)          optional: the conversation's title for the notice
 *   notify(text)       optional: shows the notice in this window
 *   changed(id, model) optional: the chat tabs showing conversation `id` show `model` (a ModelInfo, or null for an
 *                      effort alone) and its options now
 *   remember()         optional: { model, effort }, this window's rememberModelPerConversation and
 *                      rememberEffortPerConversation under `section`; a Claude Code conversation's change is refused
 *                      while the one it needs is off (rememberRefusal)
 *   section            optional: the settings section, agentTower.chat by default
 *   inHost(id), openUnshown(id), letGo(id)  optional: whether the conversation host has the conversation open with no
 *                      window showing it; Promise of opening it here with no page (src/host/session-manager.js
 *                      openUnshown), resolving { ok }; and letting go of it here again once the change is made
 *   planOn()           optional: whether the work plan runs in Codex here; while it does not, a Codex conversation's
 *                      change is refused, since there is no model file then
 *   language()         optional: 'zh', 'zh-tw' or 'en'
 *   now(), log(line)
 */
function createSetModel(deps) {
  const now = deps.now || Date.now;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const lang = () => { try { return deps.language ? deps.language() : 'en'; } catch (_) { return 'en'; } };
  const inHost = (id) => { try { return typeof deps.inHost === 'function' && deps.inHost(id) === true; } catch (_) { return false; } };
  /* The conversation's title for the notice: the window's, else `hint` (the conversation's own, as it opens, before the
     window has it), else its id. */
  const titleOf = (id, hint) => {
    let t = '';
    try { t = String((deps.title && deps.title(id)) || ''); } catch (_) { t = ''; }
    return t || String(hint || '').trim() || id;
  };

  function tell(id, by, rec, hint) {
    const words = noticeText(lang(), { supervisor: by.title || by.key, conversation: titleOf(id, hint), label: rec.label || rec.model, effort: rec.effort });
    try { if (deps.notify) deps.notify(words); } catch (_) { /* not shown */ }
  }

  /* The answers to a request about a conversation of `engine`, its models named as that agent does. */
  const answerFor = (engine) => (outcome, reason, now_, from) => ({ outcome, reason: String(reason || '').slice(0, MAX_REASON),
    model: text(asNamed(engine, now_.model)), effort: text(now_.effort), label: text(now_.label || asNamed(engine, now_.model)),
    from: { model: text(asNamed(engine, from.model)), effort: text(from.effort) } });

  async function setModel(sessionId, args) {
    const a = args && typeof args === 'object' ? args : {};
    const model = typeof a.model === 'string' ? a.model : '';
    const effort = typeof a.effort === 'string' ? a.effort : '';
    /* The supervisor's title without any mark in it, such as the crown an earlier build put after it, as Codex's own
       extension names it. */
    const by = { key: text(a.by && a.by.key), title: text(withoutMarks(String((a.by && a.by.title) || '')).trim()) };
    const none = { model: '', effort: '', label: '' };
    const engine = typeof deps.engineOf !== 'function' ? engineRegistry.defaultEngine().id
      : (() => { try { return String(deps.engineOf(sessionId) || ''); } catch (_) { return ''; } })();
    const agent = engineRegistry.labelOf(engine);
    const answer = answerFor(engine);
    if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) {
      return answer('refused', agent ? `that is not ${/^[AEIOU]/.test(agent) ? 'an' : 'a'} ${agent} conversation id` : 'that is not a conversation id', none, none);
    }
    /* A conversation whose agent this window does not know: no model list to check the change against, and no engine
       to make it. */
    if (!agent) {
      log(`a model change for ${sessionId}: no engine here knows the conversation`);
      return answer('refused', 'no agent here knows this conversation', none, none);
    }
    if (!model && !effort) return answer('refused', 'name a model, an effort or both', none, none);
    if (engine === 'codex' && typeof deps.planOn === 'function' && deps.planOn() === false) {
      return answer('refused', `${brand.displayName} keeps no model file here, as the work plan is off`, none, none);
    }
    if (engine === 'claude' && deps.remember) {
      let r = null;
      try { r = deps.remember(); } catch (_) { r = null; }
      const why = rememberRefusal(r, { model, effort }, deps.section);
      if (why) return answer('refused', why, none, none);
    }
    let list = [];
    try { list = await deps.models(); } catch (e) { return answer('failed', `listing the models failed: ${(e && e.message) || e}`, none, none); }
    list = Array.isArray(list) ? list.filter((m) => m && m.id && engineOfModel(m) === engine) : [];
    const picked = model ? list.find((m) => fullId(m) === model || m.id === model || m.invokeId === model) : null;
    if (model && !picked) return answer('refused', notOffered(engine, model, list), none, none);
    const change = (from) => ({ by: by.key, byTitle: by.title, at: now(), from: { model: text(from.model), effort: text(from.effort) } });
    let entry = deps.manager.get(sessionId);
    let opened = false;
    if (!(entry && entry.conversation) && inHost(sessionId) && typeof deps.openUnshown === 'function') {
      try { await deps.openUnshown(sessionId); opened = true; } catch (e) { log(`opening ${sessionId} for the supervisor's model change failed: ${(e && e.message) || e}`); }
      entry = deps.manager.get(sessionId);
    }
    if (entry && entry.conversation) {
      try { return await changeOpen(sessionId, entry, { model, effort, by, picked, change, agent, engine, answer, list }); }
      finally {
        /* Opened here only for the change: let go of it at once, so that it goes on in the host with no window on it. */
        if (opened && typeof deps.letGo === 'function') { try { deps.letGo(sessionId); } catch (_) { /* it goes when its time is up */ } }
      }
    }
    return keepFor(sessionId, { effort, by, picked, change, engine, answer });
  }

  async function changeOpen(id, entry, { effort, by, picked, change, agent = 'OpenCode', engine = 'opencode', answer = answerFor(engine), list = [] }) {
    const conv = entry.conversation;
    const before = deps.files.currentOf(conv);
    const from = { model: before.model, effort: before.effort };
    const target = picked ? fullId(picked) : before.model;
    const shown = asNamed(engine, target);
    const newModel = target !== before.model;
    const running = entry.state === 'working' || entry.state === 'waiting';
    const effortNow = (cur) => cur.efforts.includes(effort);
    if (!newModel && (!effort || effort === before.effort)) {
      return answer('unchanged', '', { ...before, label: picked ? nameOf(picked) : '' }, from);
    }
    if (!newModel && effort && !effortNow(before)) {
      const current = list.find((m) => fullId(m) === before.model);
      const named = engine === 'codex' ? `${picked ? nameOf(picked) : current ? nameOf(current) : shown} takes the efforts` : `${shown} takes`;
      return answer('refused', before.efforts.length ? `${named} ${before.efforts.join(', ')}, not ${effort}` : `${agent} offers no effort for ${shown}`, { ...before, label: picked ? nameOf(picked) : '' }, from);
    }
    let note = '', pending = '', set = '';
    try {
      /* For this conversation alone: Codex does not carry it over to conversations started later, as it does with a
         model picked in its model menu. */
      if (newModel) await conv.setModel(picked, { forNew: false });
      if (effort) {
        const cur = deps.files.currentOf(conv);
        /* For this conversation alone too: a Claude Code conversation does not save it as the default for new ones. */
        if (effortNow(cur) && cur.effort !== effort && (!newModel || !running)) { await conv.setOption('effort', effort, { forNew: false }); set = effort; }
        else if (newModel && running && typeof conv.preferEffort === 'function') {
          conv.preferEffort(effort);
          pending = effort;
          note = `the effort is set with the model before the next message, if ${shown} offers it`;
        } else if (!effortNow(cur)) note = cur.efforts.length ? `${shown} takes ${cur.efforts.join(', ')}, not ${effort}, so the effort is ${cur.effort || 'unchanged'}` : `${agent} offers no effort for ${shown}`;
      }
    } catch (e) {
      log(`setting the model of ${id} for the supervisor ${by.title || by.key} failed: ${(e && e.message) || e}`);
      return answer('failed', String((e && e.message) || e), { ...before, label: '' }, from);
    }
    /* While a turn runs, the options read now are still the old model's: the effort asked for is the one the next
       message takes with the new model. An effort just set is the one asked for, though what the conversation reports
       may not have caught up yet, as for one that runs in the conversation host. */
    const over = pending ? { effort: pending } : set ? { effort: set } : null;
    const after = Object.assign(deps.files.currentOf(conv), over);
    const label = picked ? nameOf(picked) : '';
    const rec = { model: after.model, effort: after.effort, label: label || after.model };
    deps.files.write(id, conv, change(from), over);
    /* The chat tabs that show it name the new model at once, as after a pick in the tab. */
    try { if (deps.changed) deps.changed(id, picked || null); } catch (_) { /* shown with its next event */ }
    tell(id, by, rec);
    log(`the supervisor ${by.title || by.key} changed the model of ${id} to ${rec.model}${rec.effort ? `, effort ${rec.effort}` : ''}, from ${from.model || 'the default'}${from.effort ? ` ${from.effort}` : ''}${note ? ` (${note})` : ''}`);
    return answer('set', note, rec, from);
  }

  async function keepFor(id, { effort, by, picked, change, engine = 'opencode', answer = answerFor(engine) }) {
    const was = deps.files.read(id) || {};
    const from = { model: text(was.model), effort: text(was.effort) };
    const target = picked ? fullId(picked) : from.model;
    const label = picked ? nameOf(picked) : text(was.label) || target;
    const same = target === from.model && (!effort || effort === from.effort);
    if (same) return answer('unchanged', '', { model: target, effort: from.effort, label }, from);
    /* The file lists each model's efforts where its agent gives them (Codex for every model, OpenCode for the current one). */
    const listed = (Array.isArray(was.choices) ? was.choices : []).find((c) => c && c.model === target);
    if (effort && listed && Array.isArray(listed.efforts) && listed.efforts.length && !listed.efforts.includes(effort)) {
      return answer('refused', `${engine === 'codex' ? `${label} takes the efforts` : `${asNamed(engine, target)} takes`} ${listed.efforts.join(', ')}, not ${effort}`, { model: target, effort: from.effort, label }, from);
    }
    let kept = false;
    try { kept = await deps.keep(id, { model: picked ? target : '', effort }); } catch (e) { return answer('failed', String((e && e.message) || e), { model: from.model, effort: from.effort, label }, from); }
    if (!kept) return answer('failed', 'the choice could not be kept for the conversation', { model: from.model, effort: from.effort, label }, from);
    const rec = { model: target, effort: effort || (target === from.model ? from.effort : ''), label };
    deps.files.writeKept(id, rec, Object.assign(change(from), { told: false }));
    log(`the supervisor ${by.title || by.key} chose ${rec.model}${rec.effort ? `, effort ${rec.effort}` : ''} for ${id}, which no window shows; it is set when the conversation opens`);
    return answer('set', 'no window shows the conversation; it uses this from when it opens', rec, from);
  }

  /* A change made while no window showed the conversation, told by the window that shows it now (model-file.js). */
  function told(id, change, rec, title) {
    tell(id, { key: change.by, title: change.byTitle }, rec, title);
    log(`${id} uses ${rec.model}${rec.effort ? `, effort ${rec.effort}` : ''}, as the supervisor ${change.byTitle || change.by} asked while no window showed it`);
  }

  return { setModel, told };
}

/* The answer a chat source gives Agent Tower for setModel() (chat/src/host/agenttower-source.js, engine-source.js): every
   field it reads, the reason whole up to MAX_REASON. */
function sourceAnswer(r) {
  const o = r && typeof r === 'object' ? r : {};
  const t = (v, max = MAX_TEXT) => (typeof v === 'string' ? v.slice(0, max) : '');
  const from = o.from && typeof o.from === 'object' ? o.from : {};
  return { outcome: ['set', 'unchanged', 'refused', 'failed'].includes(o.outcome) ? o.outcome : 'failed', reason: t(o.reason, MAX_REASON) || (o.outcome ? '' : 'no answer'),
    model: t(o.model), effort: t(o.effort), label: t(o.label), from: { model: t(from.model), effort: t(from.effort) } };
}

module.exports = { createSetModel, noticeText, languageOf, rememberRefusal, notOffered, sourceAnswer, MAX_REASON };
