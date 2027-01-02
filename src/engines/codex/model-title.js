// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A short title for a new Codex conversation, asked of a model once its first message has named it (first-title.js),
 * as Codex's own page asks for one whatever the model provider: in a temporary thread of the same app-server, started
 * ephemeral, never asking, read-only, with its MCP servers, hooks and web search off and at low effort where the model
 * takes it, whose one turn gets the message's words and a schema for { title }. The title it
 * answers is cleaned (cleanTitle) and the thread is let go; an answer that is no title, a failed turn, or none within
 * timeoutMs (the turn is then interrupted) gives ''.
 *
 * The model is Codex's own title model where the channel's catalog lists it, else the catalog's default that takes low
 * effort and is for no special work, else the first such, else the conversation's model (titleModel). When the thread
 * on that model cannot start or its turn fails, as on a Bedrock account throttled on the catalog's default (HTTP 429 at
 * once, every time), the title is asked once more on the conversation's own model, at low effort where it takes it.
 *
 * Everything the temporary thread sends is this module's: the engine hands each notification to take() before
 * anything else sees it, and take() keeps those of the threads it started, and their thread/started, which can come
 * before thread/start's answer.
 *
 *   createTitles({ log, timeoutMs, setTimeout, clearTimeout })
 *     ask(s, { cwd, words, models, model, config })   a Promise of the title, '' for none; `s` the app-server handle,
 *                                                     `models` its catalog, `model` the conversation's, `config` what
 *                                                     config/read gives for the folder (its mcp_servers are turned off)
 *     take(method, params)                            whether the notification is one of a temporary thread's
 */

const MAX_CHARS = 60;
/* A title longer than MAX_CHARS is cut at the first word break from this character on, when there is one before
   MAX_CHARS. */
const WORD_FROM = 36;
const TIMEOUT_MS = 30000;
/* The title model Codex's page asks first, where the catalog lists it. */
const OWN_MODEL = 'gpt-6-luna';
/* Threads let go, whose last notifications (thread/closed and the like) are still this module's. */
const GONE_KEPT = 50;

const SCHEMA = Object.freeze({
  type: 'object',
  properties: Object.freeze({ title: Object.freeze({ type: 'string', minLength: 1, maxLength: MAX_CHARS }) }),
  required: Object.freeze(['title']),
  additionalProperties: false,
});

/* The words of the message a title is asked about, the longest part of the prompt. */
const WORDS_KEPT = 2000;
function promptOf(words) {
  const w = String(words == null ? '' : words).trim().slice(0, WORDS_KEPT);
  if (!w) return '';
  return ['Give this conversation a title for the list of conversations it will be found in later.',
    'The title is a few words, at most 36 characters, in the language of the message, and says what the message asks for',
    '(a change to make, or a question to answer). Keep file names, commands, error codes and ticket numbers as they are written.',
    'No quotes, no markdown, no label such as "Title:", no full stop at the end.',
    'Do not answer the message or do what it asks: only name it, in the title field.',
    '', '<message>', w, '</message>'].join('\n');
}

/* `raw`, a model's title, as the conversation's name: its first line, without a "Title:" label, the quotes or backticks
   around it, its closing punctuation and runs of white space; cut to MAX_CHARS, at a word where it can be. */
function cleanTitle(raw) {
  let t = String(raw == null ? '' : raw).trimStart().split('\n', 1)[0].trim();
  t = t.replace(/^title\s*:\s*/i, '').replace(/^[`"'\u201c\u201d\u2018\u2019]+|[`"'\u201c\u201d\u2018\u2019]+$/g, '').replace(/\s+/g, ' ').trim()
    .replace(/[.?!\u3002\uff1f\uff01]+$/, '').trim();
  if (t.length <= MAX_CHARS) return t;
  const space = t.slice(0, MAX_CHARS).indexOf(' ', WORD_FROM - 1);
  const keep = space < 0 ? MAX_CHARS - 1 : space;
  return `${t.slice(0, keep).replace(/[\uD800-\uDBFF]$/, '').trimEnd()}\u2026`;
}

const nameOf = (m) => String((m && (m.model || m.id)) || '');
const takesLow = (m) => !!m && Array.isArray(m.supportedReasoningEfforts)
  && m.supportedReasoningEfforts.some((e) => (e && typeof e === 'object' ? e.reasoningEffort : e) === 'low');

/* The model a title is asked of, and whether it takes low effort: { model, low }. */
function titleModel(models, fallback) {
  const list = (Array.isArray(models) ? models : []).filter((m) => m && nameOf(m));
  const own = list.find((m) => nameOf(m) === OWN_MODEL);
  if (own) return { model: OWN_MODEL, low: takesLow(own) };
  const fit = list.filter((m) => m.hidden !== true && (m.modelSpecialty === undefined || m.modelSpecialty === null) && takesLow(m));
  const pick = fit.find((m) => m.isDefault === true) || fit[0];
  if (pick) return { model: nameOf(pick), low: true };
  const mine = list.find((m) => nameOf(m) === String(fallback || ''));
  return { model: String(fallback || ''), low: takesLow(mine) };
}

/* A part of a config key path, quoted where TOML does not allow it as a bare key. */
const keyPart = (k) => (/^[A-Za-z0-9_-]+$/.test(k) ? k : JSON.stringify(k));

/* thread/start's params for the temporary thread. */
function threadParams({ cwd = '', model = '', low = false, config = null } = {}) {
  const servers = config && config.mcp_servers && typeof config.mcp_servers === 'object' ? Object.keys(config.mcp_servers) : [];
  const off = Object.fromEntries(servers.map((k) => [`mcp_servers.${keyPart(k)}.enabled`, false]));
  return {
    ...(cwd ? { cwd } : {}),
    ...(model ? { model } : {}),
    ephemeral: true,
    approvalPolicy: 'never',
    sandbox: 'read-only',
    config: { ...off, 'features.hooks': false, web_search: 'disabled', ...(low ? { model_reasoning_effort: 'low' } : {}) },
  };
}

/* The title in the reply `text`, which the schema makes JSON: '' for none. */
function titleIn(text) {
  let v = null;
  try { v = JSON.parse(String(text || '').trim()); } catch (_) { return ''; }
  return v && typeof v === 'object' && typeof v.title === 'string' ? cleanTitle(v.title) : '';
}

function createTitles({ log = () => {}, timeoutMs = TIMEOUT_MS, setTimeout: later = setTimeout, clearTimeout: cancel = clearTimeout } = {}) {
  const say = (line) => { try { log(line); } catch (_) { /* not logged */ } };
  /* Thread id -> the ask waiting on it. */
  const waiting = new Map();
  const gone = [];
  /* thread/start requests not yet answered: a temporary thread/started meanwhile is one of theirs. */
  let starting = 0;
  const early = new Set();

  function take(method, params) {
    const p = params || {};
    const id = String(p.threadId || (p.thread && p.thread.id) || '');
    if (method === 'thread/started' && p.thread && p.thread.ephemeral === true && starting > 0) { early.add(id); return true; }
    if (!id) return false;
    const w = waiting.get(id);
    if (!w) return early.has(id) || gone.includes(id);
    if (method === 'turn/started' && p.turn && p.turn.id && !w.turnId) w.turnId = String(p.turn.id);
    else if (method === 'item/agentMessage/delta' && typeof p.delta === 'string') w.text += p.delta;
    else if (method === 'item/completed' && p.item && p.item.type === 'agentMessage' && typeof p.item.text === 'string') w.text = p.item.text;
    else if (method === 'turn/completed' && p.turn && (!w.turnId || String(p.turn.id || '') === w.turnId)) w.end({ status: String(p.turn.status || ''), error: p.turn.error || null });
    return true;
  }

  /* One temporary thread on `pick` ({ model, low }): { title, failed }, `failed` when the thread could not start or its
     turn failed (not when it timed out, or ended with no title). */
  async function once(s, { cwd, prompt, pick, config }) {
    let threadId = '';
    let timer = null;
    const w = { text: '', turnId: '', end: () => {} };
    const ended = new Promise((resolve) => { w.end = resolve; });
    try {
      starting += 1;
      let r;
      try { r = await s.request('thread/start', threadParams({ cwd, model: pick.model, low: pick.low, config })); } finally { starting -= 1; }
      threadId = String((r && r.thread && r.thread.id) || '');
      if (!threadId) return { title: '', failed: true };
      early.delete(threadId);
      waiting.set(threadId, w);
      const out = new Promise((resolve) => { timer = later(() => resolve({ status: 'timedOut' }), timeoutMs); });
      const started = await s.request('turn/start', { threadId, input: [{ type: 'text', text: prompt, text_elements: [] }], outputSchema: SCHEMA });
      if (started && started.turn && started.turn.id && !w.turnId) w.turnId = String(started.turn.id);
      const end = await Promise.race([ended, out]);
      if (end.status === 'timedOut') {
        say(`no title came for the conversation in ${Math.round(timeoutMs / 1000)} seconds`);
        if (w.turnId) s.request('turn/interrupt', { threadId, turnId: w.turnId }).catch(() => {});
        return { title: '', failed: false };
      }
      if (end.status !== 'completed') {
        say(`the turn that names the conversation on ${pick.model || 'the default model'} ended ${end.status || 'without a status'}${end.error && end.error.message ? `: ${end.error.message}` : ''}`);
        return { title: '', failed: true };
      }
      const title = titleIn(w.text);
      if (!title) say('the turn that names the conversation gave no title');
      return { title, failed: false };
    } catch (e) {
      say(`asking for the conversation's title failed: ${(e && e.message) || e}`);
      return { title: '', failed: true };
    } finally {
      if (timer !== null) { try { cancel(timer); } catch (_) { /* gone */ } }
      if (threadId) {
        waiting.delete(threadId);
        gone.push(threadId);
        if (gone.length > GONE_KEPT) gone.shift();
        s.request('thread/unsubscribe', { threadId }).catch(() => {});
      }
    }
  }

  async function ask(s, { cwd = '', words = '', models = [], model = '', config = null } = {}) {
    const prompt = promptOf(words);
    if (!prompt || !s || typeof s.request !== 'function') return '';
    const pick = titleModel(models, model);
    const first = await once(s, { cwd, prompt, pick, config });
    const own = String(model || '');
    if (first.title || !first.failed || !own || pick.model === own) return first.title;
    /* The catalog's model can be one the account may not use (a provider that answers 429 on it at once): the
       conversation's own model is one it does use. */
    const mine = (Array.isArray(models) ? models : []).find((m) => nameOf(m) === own);
    return (await once(s, { cwd, prompt, pick: { model: own, low: takesLow(mine) }, config })).title;
  }

  return { ask, take };
}

module.exports = { createTitles, cleanTitle, titleModel, threadParams, promptOf, SCHEMA, MAX_CHARS, TIMEOUT_MS };
