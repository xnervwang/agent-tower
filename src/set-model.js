// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * setModel({ sourceId, sessionId, model, effort, by }) (docs/protocol.md, "Changing a conversation's model"): has the
 * conversation's own source switch it to that model and effort from its next message, when an extension carries out a
 * supervisor's model change. The change is made in this window when it shows the conversation, else in the window that
 * takes a request of kind 'model' (src/window-open.js modelElsewhere). When no window takes the request within 5
 * seconds, this window's source makes the change with `shown: false`: on the conversation its agent runs, when the
 * conversation host has it open, or else keeps the choice for the next time the conversation opens. A conversation
 * whose agent goes on in the host while no window shows it (`unshown`) goes to this window's source at once.
 *
 * No editor API here: the tests load this file directly.
 */
const sources = require('./sources');

const OUTCOMES = Object.freeze(['set', 'unchanged', 'refused', 'notReceived', 'failed']);
const MAX_TEXT = 200;
/* Room for a refusal's whole list of the models a conversation can switch to (chat/src/host/set-model.js listing). */
const MAX_REASON = 4000;
/* How long a source has to answer its setModel(). */
const SOURCE_MS = 12000;

const text = (v, max = MAX_TEXT) => (typeof v === 'string' ? v.slice(0, max) : '');
const unusable = (v) => typeof v !== 'string' || v.length > MAX_TEXT || /[\u0000-\u001f\u007f]/.test(v);
const words = (e) => { try { return String((e && e.message) || e).slice(0, MAX_REASON); } catch (_) { return 'it failed'; } };

/* `r` as setModel() resolves it. */
function resultOf(r, fallback = 'failed') {
  try {
    const o = r && typeof r === 'object' ? r : {};
    const from = o.from && typeof o.from === 'object' ? o.from : {};
    return Object.freeze({ outcome: OUTCOMES.includes(o.outcome) ? o.outcome : fallback, reason: text(o.reason, MAX_REASON),
      model: text(o.model), effort: text(o.effort), label: text(o.label), from: Object.freeze({ model: text(from.model), effort: text(from.effort) }) });
  } catch (e) {
    return resultOf({ outcome: 'failed', reason: words(e) });
  }
}

/*
 * `registry` holds the sources registered in this window; `trusted()` is false in Restricted Mode and `closing()` true
 * once the window is closing. `shows(sourceId, sessionId)` says whether this window shows the conversation, and
 * `elsewhere({ sourceId, sessionId, model, effort, by })` asks the other windows, resolving { taken, ...result }.
 * `unshown(sourceId, sessionId)`, optional, says whether its agent goes on in the conversation host while no window
 * shows it, so that no other window is asked.
 * `later` and `cancel` time the source's answer; once the window closes, `later` runs its callback at once.
 */
function create({ registry, trusted, closing, shows, elsewhere, unshown = () => false, say = () => {}, sourceMs = SOURCE_MS, later = setTimeout, cancel = clearTimeout }) {
  const tell = (m) => { try { say(m); } catch (_) { /* no log */ } };
  const LATE = {};

  async function here(sourceId, sessionId, { model, effort, by }, shown) {
    const source = registry.get(sourceId);
    if (!source) return resultOf({ outcome: 'notReceived', reason: `no extension in this window registered ${sourceId}` });
    const label = sources.labelOf(source);
    const fn = sources.optional(source, 'setModel');
    if (!fn) return resultOf({ outcome: 'refused', reason: `${label} cannot change a conversation's model from here` });
    let timer = 0;
    try {
      const args = Object.freeze({ model, effort, by: Object.freeze({ key: by.key, title: by.title }), shown: shown === true });
      const r = await Promise.race([Promise.resolve().then(() => fn(sessionId, args)), new Promise((resolve) => { timer = later(() => resolve(LATE), sourceMs); })]);
      if (r === LATE) {
        return resultOf({ outcome: 'failed', reason: closing() ? 'this window closed before its extension answered'
          : `${label} did not answer within ${Math.round(sourceMs / 1000)} seconds; the model may have changed` });
      }
      return resultOf(r);
    } catch (e) {
      return resultOf({ outcome: 'failed', reason: words(e) });
    } finally { cancel(timer); }
  }

  async function setModel(target) {
    const end = (r, where) => {
      const out = resultOf(r);
      tell(`set model ${text(sources.get(target, 'sourceId'))}/${text(sources.get(target, 'sessionId'))}${where ? ` (${where})` : ''}: ${out.outcome}${out.reason ? ' (' + out.reason + ')' : ''}`);
      return out;
    };
    const refused = (reason) => end({ outcome: 'refused', reason });
    try {
      const sourceId = sources.get(target, 'sourceId'), sessionId = sources.get(target, 'sessionId');
      if (!sources.usableId(sourceId) || !sources.usableId(sessionId)) return refused('the target has no usable sourceId and sessionId');
      const given = (k) => { const v = sources.get(target, k); return v === undefined || v === null ? '' : v; };
      const model = given('model'), effort = given('effort');
      if (unusable(model) || unusable(effort)) return refused(`model and effort are strings of at most ${MAX_TEXT} characters with no control characters`);
      if (!model && !effort) return refused('name a model, an effort or both');
      const who = sources.get(target, 'by');
      const by = { key: text(sources.get(who, 'key')), title: text(sources.get(who, 'title')) };
      if (closing()) return refused('this window is closing');
      if (!trusted()) return refused('Agent Tower changes nothing in Restricted Mode');
      const local = registry.get(sourceId);
      if (local && !sources.supports(local, 'setModel')) return refused(`${sources.labelOf(local)} cannot change a conversation's model from here`);
      const args = { model, effort, by };
      if (local && shows(sourceId, sessionId) === true) return end(await here(sourceId, sessionId, args, true), 'shown here');
      let alone = false;
      try { alone = !!local && unshown(sourceId, sessionId) === true; } catch (_) { alone = false; }
      if (alone) return end(await here(sourceId, sessionId, args, false), 'in the conversation host, shown in no window');
      const got = await elsewhere({ sourceId, sessionId, model, effort, by });
      if (got && got.taken) return end(got, 'shown in another window');
      if (local) return end(await here(sourceId, sessionId, args, false), 'shown in no window');
      return end({ outcome: 'notReceived', reason: `no VS Code window that shows it took the request, and no extension in this window registered ${sourceId}` });
    } catch (e) {
      return end({ outcome: 'failed', reason: words(e) });
    }
  }

  return { setModel, here };
}

module.exports = { OUTCOMES, MAX_TEXT, SOURCE_MS, resultOf, create };
