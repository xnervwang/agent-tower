// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn in which the model looks at an image several times from one code-mode `exec` script, as `codex app-server`
 * reports it, its notifications in the order it sends them: the model's commentary; for each look an imageView item,
 * started and completed, with an id of the script's (exec-...) and no item for the script itself; the token usage of
 * the model call that ran the script, sent as the script's output goes back to the model; then, once the next call
 * answers, the reply, its usage and the turn's end.
 *
 * lookTurn({ threadId, turnId, image, looks }) gives them as [method, params] pairs in two parts: `ran`, the looks and
 * the usage sent as the script ends, and `answered`, the rest. Before `ran` the turn starts and the commentary comes
 * (`started`).
 *
 * handle() answers for test/fake-codex-app-server.js (FAKE_CODEX_EXTRA) a turn/start whose message is LOOK_ASK with
 * such a turn, on the image GALLERY_IMAGE names, LOOKS times (2 without it). So that a check sees the page at each
 * moment, it sends the usage once the file `<GALLERY_GO>.ran` exists and the reply once `<GALLERY_GO>.answer` does,
 * waiting for each at most HOLD_MS. With GALLERY_GATED=1 it also holds each look after the first until
 * `<GALLERY_GO>.look<N>` exists.
 */
const fs = require('fs');

const LOOK_ASK = 'Look at the screenshot from one script, then tell me what it shows.';
const REPLY = 'The screenshot shows the import page.';
const HOLD_MS = 120000;

const usageOf = (input, totalInput) => ({
  total: { totalTokens: totalInput + 60, inputTokens: totalInput, cachedInputTokens: Math.floor(totalInput / 2), cacheWriteInputTokens: 0, outputTokens: 60, reasoningOutputTokens: 0 },
  last: { totalTokens: input + 60, inputTokens: input, cachedInputTokens: Math.floor(input / 2), cacheWriteInputTokens: 0, outputTokens: 60, reasoningOutputTokens: 0 },
  modelContextWindow: 258400,
});
const RATE_LIMITS = { rateLimits: { limitId: 'codex', limitName: null, normalModelSlug: null, primary: null, secondary: null, credits: null, individualLimit: null,
  spendControlReached: null, planType: null, rateLimitReachedType: null } };

function lookTurn({ threadId, turnId, image, looks = 2, now = Date.now }) {
  const on = (p) => ({ ...p, threadId, turnId });
  const message = (id, phase, text) => {
    const at = now();
    return [
      ['item/started', on({ item: { type: 'agentMessage', id, text: '', phase }, startedAtMs: at })],
      ['item/agentMessage/delta', on({ itemId: id, delta: text })],
      ['item/completed', on({ item: { type: 'agentMessage', id, text, phase }, completedAtMs: at })],
    ];
  };
  const started = [
    ['turn/started', { threadId, turn: { id: turnId, items: [], status: 'inProgress', error: null } }],
    ...message(`msg-${turnId}-1`, 'commentary', `I'll open the image ${looks === 1 ? 'once' : `${looks} times`} in order.`),
  ];
  const ran = [];
  for (let i = 0; i < looks; i++) {
    const id = `exec-${turnId}-${i + 1}`;
    const at = now();
    ran.push(['item/started', on({ item: { type: 'imageView', id, path: image }, startedAtMs: at })]);
    ran.push(['item/completed', on({ item: { type: 'imageView', id, path: image }, completedAtMs: at })]);
  }
  ran.push(['thread/tokenUsage/updated', on({ tokenUsage: usageOf(2100, 2100) })], ['account/rateLimits/updated', RATE_LIMITS]);
  const answered = [
    ...message(`msg-${turnId}-2`, 'final_answer', REPLY),
    ['thread/tokenUsage/updated', on({ tokenUsage: usageOf(3000, 5100) })], ['account/rateLimits/updated', RATE_LIMITS],
    ['thread/status/changed', { threadId, status: { type: 'idle' } }],
    ['turn/completed', { threadId, turn: { id: turnId, items: [], status: 'completed', error: null } }],
  ];
  return { started, ran, answered };
}

/* Resolves once `file` exists, or after HOLD_MS. */
function whenThere(file) {
  return new Promise((resolve) => {
    const end = Date.now() + HOLD_MS;
    const look = () => { if (!file || fs.existsSync(file) || Date.now() > end) resolve(); else setTimeout(look, 25); };
    look();
  });
}

function handle(method, params, fake) {
  if (method !== 'turn/start') return false;
  const text = ((params.input || []).find((c) => c && c.type === 'text') || {}).text || '';
  if (text !== LOOK_ASK) return false;
  const threadId = params.threadId;
  const turnId = `turn-look-${fake.uuid()}`;
  fake.reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const go = process.env.GALLERY_GO || '';
  const turn = lookTurn({ threadId, turnId, image: process.env.GALLERY_IMAGE || '', looks: Number(process.env.LOOKS) > 0 ? Number(process.env.LOOKS) : 2 });
  const send = (list) => { for (const [m, p] of list) fake.send({ method: m, params: p }); };
  /* With GALLERY_GATED=1 the Nth look, from the second on, waits for the file `<GALLERY_GO>.look<N>`, so that a check
     sees the gallery grow one look at a time while the turn runs. */
  const gated = !!go && process.env.GALLERY_GATED === '1';
  setImmediate(async () => {
    send(turn.started);
    const looks = turn.ran.filter(([m]) => m.startsWith('item/'));
    for (let i = 0; i < looks.length; i += 2) {
      if (i && gated) await whenThere(`${go}.look${i / 2 + 1}`);
      send(looks.slice(i, i + 2));
    }
    await whenThere(go && `${go}.ran`);
    send(turn.ran.slice(looks.length));
    await whenThere(go && `${go}.answer`);
    send(turn.answered);
  });
  return true;
}

module.exports = { lookTurn, handle, LOOK_ASK, REPLY };
