// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The box over the context ring while a request waits, on a Claude Code, a Codex and an OpenCode page, for
 * test/vscode/chat/run.js on the fake backend: the stand-in claude program asks to run a command
 * (helper/stand-in-turns/echo.js), the stand-in app-server asks for a command's approval and one of Codex's own
 * questions (test/fake-codex-app-server.js), and the OpenCode conversation plays a turn that asks to edit a file
 * (lib/opencode-turns.js). On each page, with the request waiting, the keyboard's focus brought to the ring with Tab
 * from the message box and then the pointer resting on the ring leave every answer of the request in sight: the box is
 * not drawn over any part of a waiting request that shows (chat/media/dock-yield.js overAsk). The next Tab takes the box
 * away at once, before the page draws again, so the next stop is not left under it. With the request answered the
 * ring's box opens on the keyboard's focus as before and closes at once when the focus moves on.
 * On the Codex page both requests take the message box's place, as on Codex's own page (chat/media/chat.js coverBox):
 * a command's approval with its card open, then one of Codex's own questions. While either waits the box, its row of
 * buttons and the ring leave the page, so no box over the ring can cover the card. If the pointer had the ring's box
 * open when the request came, that box goes with the ring in the same frame. Once the request is answered, the message
 * box and the ring come back.
 * If a part fails on one page, the step records the failure, answers that page's request, closes its conversation and
 * goes on to the next page.
 */
const fs = require('fs');
const path = require('path');
const claude = require('./t6-asks-claude');
const opencode = require('./opencode-turns');
const { pointerAway } = require('./pointer-away');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE_CODEX = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const EDITOR = '#workbench\\.parts\\.editor';
/* What a picture with the ring focused and a request waiting shows. */
const FOCUSED = (name) => `A ${name} conversation with a request waiting over or just above its message box, every one of its answers in full view and nothing drawn over them; the small round context ring under the message box has the keyboard's focus ring. No box with "of context remaining" covers any part of the request.`;
/* What a picture of the Codex page shows with its question waiting in the message box's place. */
const QUESTION_COVERS = 'A Codex conversation with the question "Which colour?" in the place of its message box, the answers "red" and "blue" and its Submit in full view and nothing drawn over them. The message box, the row of buttons under it and the small round context ring are not shown while the question waits, and no box with "of context remaining" is drawn anywhere.';
/* The stand-in claude program's turn asking to run a command, and the stand-in app-server's message asking to approve
   one. */
const CL_ASK = '[turn:echo] ask echo ring box';
const CX_APPROVE = 'approve';
/* The stand-in app-server's message asking a question over the message box, and that question's first answer and its
   Submit. */
const CX_QUESTION = 'ask';
const CX_PICK = '#dock > .question:not(.settled) .q-option';
const CX_SUBMIT = '#dock > .question:not(.settled) button.q-submit';
/* A permission request on an edit, as lib/opencode-gaps.js plays one. */
const OC_ASK = [
  { type: 'toolCall', id: 'rba-e1', name: 'edit_file', input: { path: 'ring-box.js', old_string: 'a - b', new_string: 'a + b' } },
  { type: 'permission', requestId: 'rba-perm-1', toolId: 'rba-e1',
    request: { kind: 'edit', tool: 'edit_file', summary: 'Edit ring-box.js', path: 'ring-box.js', diff: { path: 'ring-box.js', before: 'module.exports = (a, b) => a - b;\n', after: 'module.exports = (a, b) => a + b;\n' } } },
  { type: 'toolResult', id: 'rba-e1', content: 'Edited ring-box.js (1 replacement).', isError: false },
];
/* A waiting request's answers, which the page's own selector list names (chat/media/rail-over.js ASKS). */
const ANSWER = '.permission:not(.settled) .perm-actions button[data-decision], .permission:not(.settled) button[data-decision]';

/* In the page: whether the ring has the focus, the box over it and where it is, the waiting requests as much of each
   as shows in the part of the page it is drawn in, and how many of them the box is drawn over. */
function ringNow() {
  const sel = window.RailOver ? window.RailOver.ASKS : '#log > .permission:not(.settled), #log > .question:not(.settled), #dock > .permission:not(.settled), #dock > .question:not(.settled)';
  const rect = (b) => ({ left: Math.round(b.left), top: Math.round(b.top), right: Math.round(b.right), bottom: Math.round(b.bottom) });
  const seen = (e) => {
    let b = e.getBoundingClientRect();
    let r = { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      if (getComputedStyle(p).overflowY === 'visible') continue;
      b = p.getBoundingClientRect();
      r = { left: Math.max(r.left, b.left), top: Math.max(r.top, b.top), right: Math.min(r.right, b.right), bottom: Math.min(r.bottom, b.bottom) };
    }
    return r.right > r.left && r.bottom > r.top ? r : null;
  };
  const asks = [...document.querySelectorAll(sel)].filter((c) => !c.hidden && c.getClientRects().length).map(seen).filter(Boolean);
  const box = document.getElementById('ctxBox');
  const ring = document.getElementById('ring');
  const shown = !!box && !box.hidden && box.getClientRects().length > 0 && getComputedStyle(box).visibility !== 'hidden';
  const b = shown ? box.getBoundingClientRect() : null;
  const over = b ? asks.filter((a) => b.left < a.right - 0.5 && a.left < b.right - 0.5 && b.top < a.bottom - 0.5 && a.top < b.bottom - 0.5) : [];
  const a = document.activeElement;
  const composer = document.getElementById('composer');
  const bottom = document.getElementById('bottom');
  return { agent: document.body.dataset.agent || '', ring: !!ring && ring.getClientRects().length > 0, focused: !!ring && a === ring,
    active: a ? `${a.tagName}#${a.id}.${String(a.className).slice(0, 40)}` : '', shown, box: b && rect(b), text: shown ? box.innerText.slice(0, 160) : '',
    asks: asks.map(rect), over: over.length, composer: !!composer && composer.getClientRects().length > 0,
    covered: !!bottom && bottom.hasAttribute('data-cx-approval') };
}

/* In the page: waits up to `ms` for the first frame in which an approval takes the message box's place (the bottom bar
   marked data-cx-approval) and resolves to `read()` (ringNow) in that frame, with `before`, what it read in the frame
   before; null if no approval came by then. The page gets it as one expression with ringNow written into it (coverFrameIn), since a function the page
   is handed does not take the functions of this file with it. */
function coverFrame(ms, read) {
  return new Promise((resolve) => {
    const end = Date.now() + ms;
    let before = null;
    const tick = () => {
      const bottom = document.getElementById('bottom');
      if (bottom && bottom.hasAttribute('data-cx-approval')) { resolve({ ...read(), before }); return; }
      if (Date.now() > end) { resolve(null); return; }
      before = read();
      requestAnimationFrame(tick);
    };
    tick();
  });
}
const coverFrameIn = (ms) => `(${coverFrame})(${Number(ms) || 0}, ${ringNow})`;

/* t: { page, call, ext, check, shot, until, sleep, frameWith, folder, root, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  const setting = (key, value) => call('await vscode.workspace.getConfiguration().update(arg.key, arg.value, vscode.ConfigurationTarget.Global); return true;', { key, value });
  const work = path.join(out, 'ring-box-asks');
  fs.mkdirSync(path.join(work, 'codex-home'), { recursive: true });
  const read = (f) => f.evaluate(ringNow).catch((e) => ({ error: e.message }));
  /* Tab from the message box until the ring has the keyboard's focus, at most ten times; the page's state then, with
     where each Tab put the focus. */
  const tabToRing = async (f) => {
    await f.click('#input', { timeout: 10000 }).catch(() => {});
    const stops = [];
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab');
      const r = await read(f);
      stops.push(r.active);
      if (r.focused) { await sleep(400); return { ...(await read(f)), stops }; }
    }
    return { ...(await read(f)), stops };
  };
  /* The four looks of one page: the request waiting with the ring focused, the next Tab, the ring hovered, and with the
     request answered the ring focused and the focus moved on. `ask` makes the request, `answer` answers it, `picture`
     takes the page's picture with the ring focused. */
  const looks = async (f, name, ask, answer, picture) => {
    await ask();
    const waiting = await until(async () => { const r = await read(f); return r.asks && r.asks.length ? r : null; }, 30000);
    if (!check(!!waiting, `${name}: a request waits on the page`, await read(f))) return;
    const focused = await tabToRing(f);
    if (!check(focused.focused, `${name}: Tab from the message box brings the keyboard's focus to the context ring`, focused)) return;
    check(focused.over === 0, `${name}: with the request waiting and the ring focused, the box over the ring is not drawn over the request`, focused);
    if (picture) await picture();
    await page.keyboard.press('Tab');
    const next = await read(f);
    check(!next.focused && !next.shown, `${name}: the next Tab takes the box away at once`, next);
    await pointerAway(page, f, until);
    await f.hover('#ring').catch(() => {});
    await sleep(700);
    const hovered = await read(f);
    check(hovered.over === 0, `${name}: with the request waiting and the pointer on the ring, the box is not drawn over the request`, hovered);
    await pointerAway(page, f, until);
    await answer();
    const calm = await until(async () => { const r = await read(f); return r.asks && !r.asks.length ? r : null; }, 30000);
    if (!check(!!calm, `${name}: answered, no request waits`, await read(f))) return;
    const again = await tabToRing(f);
    check(again.focused && again.shown && /of context remaining/.test(again.text), `${name}: with nothing waiting, the ring's box opens on the keyboard's focus`, again);
    await page.keyboard.press('Tab');
    const gone = await read(f);
    check(!gone.focused && !gone.shown, `${name}: and the next Tab takes it away at once`, gone);
  };

  /* Runs one page's part, `body`: if it throws, that counts as a failed check, and the next page's part still runs. */
  const part = async (name, body) => {
    try { await body(); } catch (e) { check(false, `${name}: this page's part of the step finished without an error`, String(e && e.stack || e).slice(0, 600)); }
  };
  /* Answers, from its card, any request still waiting on page `f`, so that a part cut short leaves no request
     behind. */
  const settle = async (f) => {
    if (!f) return;
    await f.click(ANSWER, { timeout: 2000 }).catch(() => {});
    await f.click(CX_PICK, { timeout: 1000 }).catch(() => {});
    await f.click(CX_SUBMIT, { timeout: 1000 }).catch(() => {});
  };

  /* The Claude Code page. */
  await part('Claude Code', async () => {
    const cl = await claude.open(t, 'ring-box-asks');
    if (!cl) return;
    try {
      await looks(cl.page, 'Claude Code', () => cl.send(CL_ASK), async () => { await cl.page.click(ANSWER).catch(() => {}); },
        () => shot('rba1-claude-approval-ring', { features: ['context ring box beside a request'], part: EDITOR, expect: FOCUSED('Claude Code') }));
    } finally { await settle(cl.page); await cl.close(); }
  });

  /* On the Codex page, with nothing waiting, the pointer rests on the ring until its box opens; a request then comes,
     `what` named in the checks, sent by `ask` and answered by `answer`. In the frame its card takes the message box's
     place the box, its row of buttons and the ring are out of the page, and the box over the ring with them; a moment
     later too, when `picture`, if given, takes the page's picture. Once the request is answered, the message box and
     the ring come back. */
  const covered = async (f, what, ask, answer, picture) => {
    await pointerAway(page, f, until);
    await f.hover('#ring', { timeout: 10000 }).catch(() => {});
    const open = await until(async () => { const r = await read(f); return r.shown ? r : null; }, 5000);
    if (!check(!!open, `Codex: with nothing waiting, the pointer resting on the ring opens its box (before ${what})`, await read(f))) return;
    const frame = f.evaluate(coverFrameIn(30000)).catch((e) => ({ error: e.message }));
    await ask();
    const first = await frame;
    if (!check(!!first && !first.error, `Codex: ${what} comes and takes the message box's place`, first || await read(f))) return;
    check(first.asks.length > 0 && !first.composer && !first.ring,
      `Codex: while ${what} waits the message box, its row of buttons and the context ring leave the page, as on Codex's own page`, first);
    check(!!first.before && first.before.shown, `Codex: in the frame before ${what} comes, the box over the ring is still open with the pointer on the ring`, first.before);
    check(!first.shown, `Codex: and the box the pointer had open over the ring disappears with the ring, in the same frame ${what} takes the box's place`, first);
    await sleep(700);
    const later = await read(f);
    check(later.asks.length > 0 && later.covered && !later.shown && !later.ring, `Codex: a moment later ${what} still waits and no box over the ring is drawn`, later);
    if (picture) await picture();
    await pointerAway(page, f, until);
    await answer();
    const back = await until(async () => { const r = await read(f); return r.asks && !r.asks.length && r.composer && r.ring ? r : null; }, 30000);
    check(!!back, `Codex: once ${what} is answered, the message box and the ring are back`, back || await read(f));
  };

  /* The Codex page: the approval, then one of Codex's own questions, each taking the message box's place (covered). */
  await part('Codex', async () => {
    const wasChannels = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.channels").globalValue;');
    const wasMeter = await call('return vscode.workspace.getConfiguration().inspect("agentTower.chat.codex.contextMeter").globalValue;');
    let cx = null;
    try {
      /* A Codex page draws its ring only with the setting on. */
      await setting('agentTower.chat.codex.contextMeter', true);
      await setting('agentTower.chat.codex.channels', [{ name: 'Ring box stand-in', program: process.execPath, args: [FAKE_CODEX],
        env: { CODEX_HOME: path.join(work, 'codex-home'), FAKE_CODEX_LOG: path.join(work, 'app-server.jsonl') } }]);
      await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return vscode.commands.executeCommand("agentTower.chat.newCodexConversation");').catch(() => {});
      cx = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
      if (!check(!!cx, 'a Codex conversation opens on the stand-in app-server')) return;
      await covered(cx, 'a command\'s approval', async () => { await cx.fill('#input', CX_APPROVE); await cx.press('#input', 'Enter'); },
        async () => { await cx.click(ANSWER).catch(() => {}); });
      await covered(cx, 'one of Codex\'s own questions', async () => { await cx.fill('#input', CX_QUESTION); await cx.press('#input', 'Enter'); },
        async () => {
          await cx.click(CX_PICK).catch(() => {});
          await sleep(300);
          await cx.click(CX_SUBMIT).catch(() => {});
        },
        () => shot('rba2-codex-question-ring', { features: ['context ring box beside a request'], part: EDITOR, expect: QUESTION_COVERS }));
    } finally {
      await settle(cx);
      await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
      await setting('agentTower.chat.codex.channels', wasChannels).catch(() => {});
      await setting('agentTower.chat.codex.contextMeter', wasMeter).catch(() => {});
    }
  });

  /* The OpenCode page. */
  await part('OpenCode', async () => {
    const oc = await opencode.open(t);
    if (!oc) return;
    try {
      await looks(oc.f, 'OpenCode', () => oc.play(OC_ASK, 'Edited it.'), async () => { await oc.f.click(ANSWER).catch(() => {}); }, null);
    } finally { await settle(oc.f); await oc.close(); }
  });
}

module.exports = { run, ringNow, coverFrame, coverFrameIn };
