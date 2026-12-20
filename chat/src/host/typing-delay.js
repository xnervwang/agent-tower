// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The extension's side of the chat pages' key timing (media/key-times.js, agentTower.chat.typingDelay): the line a slow
 * key writes to the Agent Tower Chat log, what the page answers Show Typing Delay with, and the words the command shows.
 *
 * settingsOf(cfg) reads the two settings from agentTower.chat's configuration, as the message box's settings go to the
 * page ('composer'): { typingDelay, typingDelayLogAbove }.
 * slowLine(msg, id) is the log's line for the page's 'slowKey' { kind, ms, rows }, or '' for a message that is not one:
 * the conversation, the kind of key (never what it typed), its time and how many rows the page's log had.
 * answerOf(msg) keeps of the page's 'keyTimes' answer only the figures it is made of.
 * words(answer, { title }) is what Show Typing Delay shows for the page of the conversation titled `title`; null for an
 * answer means the page did not give one.
 */
const KT = require('../../media/key-times');

/* A key's kind as the page writes it (KT.kindOf), else 'other'. */
const kindOf = (v) => (KT.isKind(v) ? v : 'other');
const msOf = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null);
const countOf = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);

function settingsOf(cfg) {
  const get = (k, d) => { try { return cfg && typeof cfg.get === 'function' ? cfg.get(k, d) : d; } catch (_) { return d; } };
  return { typingDelay: get('typingDelay', true) !== false, typingDelayLogAbove: KT.thresholdOf(get('typingDelayLogAbove', KT.SLOW_MS)) };
}

function slowLine(msg, id) {
  const ms = msg && msOf(msg.ms);
  if (ms === null) return '';
  const rows = msg && Number.isInteger(msg.rows) && msg.rows >= 0 ? `, with ${msg.rows} ${msg.rows === 1 ? 'row' : 'rows'} in its log` : '';
  const who = typeof id === 'string' && id ? ` of ${id}` : '';
  return `the chat page${who}: a key (${kindOf(msg.kind)}) took ${Math.round(ms)} ms from key down to the end of the frame that showed it${rows}`;
}

function answerOf(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const slowest = (Array.isArray(msg.slowest) ? msg.slowest : []).slice(0, KT.SLOWEST)
    .map((x) => ({ ms: msOf(x && x.ms), kind: kindOf(x && x.kind) })).filter((x) => x.ms !== null);
  return {
    on: msg.on === true,
    slowMs: KT.thresholdOf(msg.slowMs),
    total: countOf(msg.total),
    size: countOf(msg.size) || KT.SIZE,
    count: countOf(msg.count),
    median: msOf(msg.median),
    p95: msOf(msg.p95),
    slow: countOf(msg.slow),
    slowest,
  };
}

const ms = (v) => `${Number.isInteger(v) ? v : v.toFixed(1)} ms`;

function words(answer, { title = '' } = {}) {
  const of = title ? ` of "${String(title).replace(/\s+/g, ' ').trim().slice(0, 80)}"` : '';
  if (!answer) return `The chat page${of} did not answer. Try again once it has loaded.`;
  if (!answer.on) return 'Typing delay is not measured: agentTower.chat.typingDelay is off.';
  if (!answer.count || answer.median === null) return `No key has been typed into the message box${of} since its page opened.`;
  const keys = answer.count === 1 ? '1 key' : `${answer.count} keys`;
  const latest = answer.total > answer.count ? `the latest ${keys} of ${answer.total}` : keys;
  const slowest = answer.slowest.map((x) => `${ms(x.ms)} (${x.kind})`).join(', ');
  const over = answer.slow ? `${answer.slow} took longer than ${ms(answer.slowMs)} and ${answer.slow === 1 ? 'is' : 'are'} in the Agent Tower Chat log.`
    : `None took longer than ${ms(answer.slowMs)}.`;
  return `Typing delay in the message box${of}, key down to drawn, ${latest}: median ${ms(answer.median)}, 95th percentile ${ms(answer.p95)}; slowest ${slowest}. ${over}`;
}

module.exports = { settingsOf, slowLine, answerOf, words };
