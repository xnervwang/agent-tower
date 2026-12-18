// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-jumps: a Codex page whose parts do not jump, for test/vscode/chat/run.js on the stand-in app-server
 * (test/fake-codex/jumps.js, as the first Codex channel). Each case changes one thing on the page while lib/jump-watch.js
 * reads it on every frame, and checks that the parts it names neither move and come back within a moment nor move while
 * nothing on the page changed:
 *
 *   turn       a turn starts, thinks, streams its reply, runs a slow command, eight quick ones and a terminal,
 *              updates its plan and the context window's share, and ends; on pages 262, 393 and 541 pixels wide and as
 *              wide as the editor area. The message box, its text, its row of buttons, each button, the bottom bar,
 *              the log's sides and the bars at the top stay put all along
 *   cards      a command's approval and a question of the model's come over the message box and are answered
 *   agent      a sub-agent is spawned, the background agents' panel comes over the box, and the sub-agent ends
 *   leftover   a turn leaves a command running and ends (the agent map's pill of the host's own, "1 terminal", comes),
 *              and a later turn ends the command (the pill goes)
 *   goal       a goal is set with /goal, is paused and is cleared
 *   model      the model and then the effort are picked in the model popup
 *   attach     an image is pasted and taken off, then two files come as the host's pick
 *   typing     six lines are typed into the box one at a time and taken out again
 *   width      the page is laid out to 541, 393, 300, 262 pixels, back to 393 and to the editor area's width
 *   side       a new Codex conversation in the secondary side bar, read from its first frames, dragged to 346, 262
 *              and back
 *   theme      the theme goes to a light one and back
 *   planbar    Agent Tower's plan bar comes over the box, changes its counts and goes, the log at its end
 *   queue      a message sent while a turn runs, and the turn ended, the turn of the message held for it starting
 *              QUEUE_LAG_MS after its message is given back, as on a slow machine: the page is never at rest between
 *              the two turns, and the log's last row against the bar under it does not move between them
 *   stop       Esc pressed once while a turn runs (the stop button says Esc) and again, which stops the turn, the
 *              background pill's words read at each change
 *   loadingbar the page a few pixels over and under the width at which its row just fits on one line with the model's
 *              name, and the model pill turned to its loading bar, as while the models load: the row takes as many
 *              lines as with the name
 *   open       conversations opened, read from the page's first frame: a short one, a long one, a compacted one and
 *              one whose turn is still running; and a tab of another file shown over the long one and then the long
 *              one again
 *
 * AGENT_TOWER_CX_JUMPS, a regular expression of case names, runs only those. Each case's readings are kept as
 * <out>/cx-jumps/<case>.json, and its jumps are logged as notes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const JW = require('./jump-watch');
const OB = require('./menu-over-bar');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const FAKE = path.join(ROOT, 'test', 'fake-codex-app-server.js');
const PART = path.join(ROOT, 'test', 'fake-codex', 'jumps.js');
const GOALS = path.join(ROOT, 'test', 'fake-codex', 'goals.js');
const { WORD, THREADS } = require(PART);
const EDITOR = '#workbench\\.parts\\.editor';
const AUX = '#workbench\\.parts\\.auxiliarybar';
const CHANNEL = 'Jump watch stand-in';
const QUIET = 'agentTower.notifications.waiting';
const CASES = ['turn', 'cards', 'agent', 'leftover', 'goal', 'model', 'attach', 'typing', 'width', 'side', 'theme', 'planbar', 'queue', 'stop', 'loadingbar', 'open'];
/* The parts that hold their place in every case but where the case moves them itself. */
const STILL = ['box.', 'text.', 'row.', 'row>', 'foot.', 'over>', 'log.left', 'log.right', 'log.inner', 'log.rowLeft', 'log.rowWidth', 'head>'];
/* And the part that a reader sees move in the log: the last row against the bar under it. (How far the log is from
   its end is read too, but a log scrolled by half pixels, as on a screen of two pixels to one, is a pixel or so off
   its end while its last row stays where it was.) */
const LOG = ['log.lastGap'];
/* How late the turn of a message held for the end of a turn says it started (test/fake-codex/jumps.js slowstart): long
   enough that the page draws frames between the message given back and the turn's start on every machine. */
const QUEUE_LAG_MS = 150;
/* How late the list of background terminals asked for as a stopped turn ends is answered (test/fake-codex/jumps.js
   slowlist): long enough to span several frames, and short enough that what it would bring and take away again does
   so within JW.BACK_MS on Linux. On a Windows runner that takes some 850 ms however late the list is, past JW.BACK_MS:
   there the pill's words, read at each change, are what tell it. */
const STOP_LIST_LAG_MS = 150;

/* ---- in the page ---- */

/* Whether a button whose words are `words` is shown anywhere on the page. */
function hasButton(words) {
  return [...document.querySelectorAll('button')].some((b) => b.getClientRects().length > 0 && b.innerText.trim() === words);
}
/* Clicks the first shown button whose words are `words`. */
function clickButton(words) {
  const b = [...document.querySelectorAll('button')].find((x) => x.getClientRects().length > 0 && x.innerText.trim() === words);
  if (!b) return false;
  b.click();
  return true;
}
/* Answers the question on the page: picks its option ISO 8601 (the innermost element shown with those words), then
   its Submit answer or Send where there is one. */
function answerAsk() {
  const all = [...document.querySelectorAll('#dock *, #log *')].filter((x) => x.getClientRects().length > 0 && /ISO 8601/.test(x.textContent));
  const opt = all.find((x) => ![...x.children].some((c) => /ISO 8601/.test(c.textContent)));
  if (!opt) return false;
  (opt.closest('button, [role="radio"], [role="option"], label') || opt).click();
  const send = [...document.querySelectorAll('button')].find((x) => x.getClientRects().length > 0 && /^(Submit answer|Send)$/.test(x.innerText.trim()) && !x.disabled);
  if (send) send.click();
  return true;
}
/* Whether the question is still on the page. */
const askShown = () => /Which date format should the report use\?/.test(document.getElementById('dock').innerText);
/* Pastes a small image into the message box, as a paste of a screenshot does. */
function pasteImage() {
  const bytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
  const file = new File([bytes], 'shot.png', { type: 'image/png' });
  const dt = new DataTransfer();
  dt.items.add(file);
  const input = document.getElementById('input');
  input.focus();
  input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  return true;
}
/* What is attached to the message: the attachments' chips and the files' pills. */
function attached() {
  const a = document.getElementById('attachments');
  return a ? [...a.children].filter((e) => e.getClientRects().length > 0).length : 0;
}
/* Takes the first attachment off. */
function unattach() {
  const a = document.getElementById('attachments');
  const x = a && a.querySelector('button');
  if (!x) return false;
  x.click();
  return true;
}
/* Sets the box's text to `text` as typing it does. */
function typeText(text) {
  const input = document.getElementById('input');
  input.focus();
  input.value = text;
  input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: text ? 'insertText' : 'deleteContentBackward', data: null }));
  return input.value;
}
/* The model pill's words. */
const pillWords = () => { const m = document.getElementById('model'); return m ? m.innerText.trim() : ''; };
/* Opens the model popup; whether it is open. */
function openModels() {
  const menu = document.getElementById('modelMenu');
  if (menu && !menu.hidden) return true;
  const m = document.getElementById('model');
  if (!m) return false;
  m.click();
  return !!menu && !menu.hidden;
}
/* Picks the row of the model popup whose words hold `name`. */
function pickRow(name) {
  const menu = document.getElementById('modelMenu');
  const rows = menu ? [...menu.querySelectorAll('button, [role="option"]')].filter((x) => x.getClientRects().length > 0) : [];
  const row = rows.find((x) => x.innerText.split('\n')[0].trim() === name) || rows.find((x) => x.innerText.includes(name));
  if (!row) return false;
  row.click();
  return true;
}
/* Picks the first stop of the effort row of the model popup that is not the one in use. */
function pickEffort() {
  const menu = document.getElementById('modelMenu');
  const stops = menu ? [...menu.querySelectorAll('.cx-effort-stop, .effort-stop, [data-effort]')].filter((x) => x.getClientRects().length > 0) : [];
  const s = stops.find((x) => !x.classList.contains('current') && x.getAttribute('aria-checked') !== 'true') || stops[0];
  if (!s) return false;
  s.click();
  return true;
}

/* ---- the step ---- */

/* t: { page, call, check, shot, until, sleep, frameWith, out } */
async function run(t) {
  const { page, call, check, shot, until, sleep, frameWith, out } = t;
  const { setting } = require('./window').helpers(call);
  const wanted = process.env.AGENT_TOWER_CX_JUMPS ? new RegExp(process.env.AGENT_TOWER_CX_JUMPS) : null;
  const doing = (name) => !wanted || wanted.test(name);
  const keep = path.join(out || os.tmpdir(), 'cx-jumps');
  fs.mkdirSync(keep, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-jumps-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const say = (line) => fs.appendFileSync(ctl, `${line}\n`);
  const frame = () => until(async () => {
    const f = await frameWith(page, 'body[data-agent="Codex"] #input', 30000);
    if (!f) return null;
    return (await f.evaluate(() => !!document.body.dataset.status).catch(() => false)) ? f : null;
  }, 30000);
  const layout = (left) => call('await vscode.commands.executeCommand("vscode.setEditorLayout", { orientation: 0, groups: [{ size: arg }, { size: 1 - arg }] }); return true;', left);
  const setTheme = (name) => call('await vscode.workspace.getConfiguration("workbench").update("colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  const themeWas = await call('const i = vscode.workspace.getConfiguration("workbench").inspect("colorTheme"); return i ? i.globalValue : undefined;').catch(() => undefined);
  let chat = null, k = 0;
  const tally = {};
  await setting(QUIET, false).catch(() => {});
  try {
    await setting('agentTower.chat.codex.channels', [{ name: CHANNEL, program: process.execPath, args: [FAKE],
      env: { FAKE_CODEX_EXTRA: [PART, GOALS].join(path.delimiter), FAKE_CODEX_JUMPS: ctl, FAKE_CODEX_GOALS: path.join(dir, 'goals.json') } }]);
    await sleep(500);
    await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("agentTower.chat.newCodexConversation"); return true;').catch(() => {});
    await sleep(1000);
    chat = await frame();
    if (!check(!!chat, 'cx-jumps: a Codex page opens through the stand-in channel')) return;
    /* How many turns the stand-in has started, each once it has counted the lines already in the file, which are an
       earlier turn's (test/fake-codex/jumps.js): the lines for a turn are written after that, however soon the page
       shows the turn running, which it does as soon as the message is given back, before Codex starts the turn. */
    const begun = () => { try { return fs.readFileSync(`${ctl}.started`, 'utf8').split('\n').filter(Boolean).length; } catch (_) { return 0; } };
    const sendWait = async (words) => {
      const before = begun();
      await chat.fill('#input', words);
      await chat.press('#input', 'Enter');
      const f = await until(async () => {
        const x = await frame();
        return x && (await x.evaluate(() => document.body.dataset.status !== 'idle' && !document.getElementById('input').value).catch(() => false)) ? x : null;
      }, 30000);
      if (f) chat = f;
      return !!f && !!(await until(() => (begun() > before ? true : null), 30000, 20));
    };
    const idleWait = async () => {
      const f = await until(async () => {
        const x = await frame();
        return x && (await x.evaluate(() => document.body.dataset.status === 'idle').catch(() => false)) ? x : null;
      }, 30000);
      if (f) chat = f;
      return !!f;
    };
    if (!check(await sendWait(`${WORD}, first`), 'cx-jumps: a first message starts a turn the step drives')) return;
    say('usage 120000');
    say('end');
    if (!check(await idleWait(), 'cx-jumps: and that turn ends when the step tells it to')) return;
    const all = await page.evaluate((sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().width : 0; }, EDITOR);
    /* Makes the page `want` pixels wide (0: the editor area's own width) by sizing its editor group beside an empty one. */
    const widthTo = async (want) => {
      if (!want) {
        await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
        chat = (await frame()) || chat;
        return until(() => chat.evaluate((a) => (innerWidth >= a - 40 ? innerWidth : null), all).catch(() => null), 8000);
      }
      let share = all > 0 ? Math.min(0.85, Math.max(0.1, want / all)) : 0.45;
      let w = 0;
      for (let i = 0; i < 5; i++) {
        await layout(share);
        chat = (await frame()) || chat;
        w = await until(() => chat.evaluate(() => (innerWidth > 0 ? innerWidth : null)).catch(() => null), 5000);
        if (w && Math.abs(w - want) <= 2) break;
        if (w) share = Math.min(0.85, Math.max(0.05, share * want / w));
      }
      return w && Math.abs(w - want) <= 3 ? w : null;
    };
    /* `n` more frames read in frame `f`; false where its watch stopped (a page loaded again). */
    const framesMore = async (n, f = chat) => {
      const at = await f.evaluate(JW.frames).catch(() => -1);
      if (at < 0) return false;
      return !!(await until(() => f.evaluate(JW.frames).then((c) => (c >= at + n ? c : null)).catch(() => null), Math.max(5000, n * 200)));
    };
    /* Names what the case does next, then waits for `shows` in the log where given, then `n` frames. */
    const phase = async (name, { shows = '', n = 30, f = chat } = {}) => {
      if ((await f.evaluate(JW.mark, name).catch(() => -1)) < 0) return false;
      const ok = !shows || !!(await until(() => f.evaluate((w) => (document.getElementById('log').textContent.includes(w) ? true : null), shows).catch(() => null), 20000));
      return ok && framesMore(n, f);
    };
    /* Checks what the watch `got` of case `name` kept: no part of `only` jumps back or moves unasked in the marks
       other than `skip`, and logs every jump of any part as a note. Keeps the readings. */
    /* `marks` (the case's own when not given) are the marks whose frames are checked; `as` names the check. Where
       `back` is false the jumps back are only noted: a case that makes the page narrower and wider again has its parts
       move and come back by the widths it goes through, and is checked by its shape at each width instead
       (sameShapes). */
    const judge = (name, got, { only = STILL, skip = ['typing', 'start'], unasked = true, marks = null, as = name, back: backs = true } = {}) => {
      if (!got) { check(false, `${as}: the page was read on every frame`); return []; }
      if (as === name) fs.writeFileSync(path.join(keep, `${name.replace(/[^\w.-]+/g, '_')}.json`), JSON.stringify(got));
      const read = marks || [...new Set(got.marks.map((m) => m.name))].filter((m) => !skip.includes(m));
      const every = JW.jumps(got, { marks: read });
      for (const j of every.slice(0, 60)) console.log(`  note  ${as}: ${j.kind} ${JW.say(j)}`);
      if (every.length > 60) console.log(`  note  ${as}: and ${every.length - 60} more jumps`);
      tally[as] = every.length;
      const back = every.filter((j) => (j.kind === 'back' || j.kind === 'flicker') && only.some((p) => j.key.startsWith(p)));
      const loose = unasked ? every.filter((j) => j.kind === 'unasked' && only.some((p) => j.key.startsWith(p))) : [];
      if (backs) check(!back.length, `${as}: no part of the box, its row, the bars or the log's sides moves and comes back, or one way and then the other, within ${JW.BACK_MS}ms`, { count: back.length, jumps: back.slice(0, 20).map(JW.say) });
      if (unasked) check(!loose.length, `${as}: and none moves while nothing on the page changed`, { count: loose.length, jumps: loose.slice(0, 20).map(JW.say) });
      return every;
    };
    /* The box and its row have one shape at each width the frames of `marks` show the page at, from its first frame at
       that width (JW.shapes): measured from the box and the page's bottom, so that VS Code making the page taller or
       shorter at its top, as its tab bar takes a second line or gives it up, moves none of it. */
    const sameShapes = (as, got, marks = null) => {
      if (!got) return;
      const d = JW.shapes(got, marks);
      for (const x of d.slice(0, 40)) console.log(`  note  ${as}: ${JW.sayShape(x)}`);
      check(!d.length, `${as}: at every width the page is shown at, the box and its row have one shape from the first frame at that width`, { count: d.length, shapes: d.slice(0, 20).map(JW.sayShape) });
    };
    /* A picture of the editor area (or of the side bar) beside the readings, for the notes. */
    const snap = async (name, part = EDITOR) => {
      const el = await page.$(part).catch(() => null);
      if (el) await el.screenshot({ path: path.join(keep, `${name.replace(/[^\w.-]+/g, '_')}.png`), timeout: 10000 }).catch(() => {});
    };
    /* The buttons' line (the send button's group) and the box's bottom edge stay where they were over the case's marks
       but typing: what comes and goes over the buttons takes room above them, not under them. */
    const linesStill = (label, got) => {
      if (!got) return;
      const marks = [...new Set(got.marks.map((m) => m.name))].filter((m) => m !== 'typing');
      const m = JW.moved(got, marks, ['row>send-group.top', 'box.bottom'], JW.EPS);
      check(!m.length, `${label}: the buttons' line and the box's bottom edge stay where they were`, m);
    };
    const settle = () => chat.evaluate(() => new Promise((resolve) => {
      let last = '', same = 0, n = 0;
      const tick = () => {
        const c = document.getElementById('composer').getBoundingClientRect(), r = document.getElementById('tools').getBoundingClientRect();
        const key = [c.top, c.bottom, r.top, r.bottom, innerWidth].map((v) => Math.round(v * 10)).join(',');
        same = key === last ? same + 1 : 0;
        last = key;
        if (same >= 20) { resolve(true); return; }
        if (++n > 600) { resolve(false); return; }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    })).catch(() => false);
    /* A case starts with the conversation idle: a turn an earlier case left running is ended, or stopped. */
    const ensureIdle = async () => {
      if (await chat.evaluate(() => document.body.dataset.status === 'idle').catch(() => false)) return true;
      say('end');
      if (await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' ? true : null)).catch(() => null), 8000)) return true;
      await chat.press('#input', 'Escape').catch(() => {});
      await chat.press('#input', 'Escape').catch(() => {});
      return check(!!(await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' ? true : null)).catch(() => null), 10000)), 'cx-jumps: a turn an earlier case left running is stopped');
    };
    const watchOn = async (first = 'idle') => { await ensureIdle(); await settle(); await JW.begin(chat, 'tower', first); return framesMore(20); };
    const watchOff = () => chat.evaluate(JW.stop).catch(() => null);

    /* A turn of every kind of item, read on page `label`. */
    const turnCase = async (label) => {
      k++;
      await watchOn();
      await chat.evaluate(JW.mark, 'typing');
      const ok = [];
      ok.push(['start', await sendWait(`${WORD}, turn ${k}`)]);
      ok.push(['started', await phase('started')]);
      say(`think r${k}`);
      ok.push(['thinking', await phase('thinking', { n: 70 })]);
      say(`usage ${121000 + k * 2000}`);
      say(`stream m${k} 60`);
      ok.push(['streaming', await phase('streaming', { shows: `done-m${k}.` })]);
      say(`slow s${k} 2500`);
      ok.push(['slow command', await phase('slow command', { shows: `npm test -- s${k}`, n: 180 })]);
      say(`quick q${k} 8 60`);
      ok.push(['quick commands', await phase('quick commands', { shows: `npm test -- q${k}-7`, n: 40 })]);
      say(`exec e${k}`);
      ok.push(['terminal', await phase('terminal', { shows: 'npm run build' })]);
      await snap(`${label} terminal`);
      if (label === 'turn at 393px') {
        await shot('cxjw1-terminal-393', { features: ['codex-no-jumps'], part: EDITOR,
          expect: 'A Codex conversation tab 393px wide whose turn is running a command through unified exec ("npm run build" is the last row of the log). At the bottom the message box with its placeholder, and under its text the model\'s name on a line of its own with IDE context after it and, at the right end of that line, the agent map\'s pill "1 terminal"; under them the buttons\' line with +, /, the context ring, the information, Focus and sound buttons, the approval mode and the stop button, all inside the box, with no empty room under the buttons or under the box.' });
      }
      say(`execend e${k}`);
      ok.push(['terminal ended', await phase('terminal ended')]);
      await snap(`${label} terminal ended`);
      say('plan 1');
      ok.push(['plan', await phase('plan')]);
      say(`usage ${122000 + k * 2000}`);
      say('plan 2');
      ok.push(['usage', await phase('usage')]);
      say('end');
      await chat.evaluate(JW.mark, 'ending');
      ok.push(['idle', await idleWait()]);
      ok.push(['ended', await phase('ended', { n: 90 })]);
      const got = await watchOff();
      check(ok.every(([, x]) => x), `${label}: the turn goes through its phases`, ok);
      judge(label, got);
    };

    if (doing('turn')) {
      for (const want of [262, 393, 541, 0]) {
        const w = await widthTo(want);
        if (!check(!!w, `cx-jumps turn: the page is laid out ${want || 'as wide as the editor area'}`, w)) continue;
        await turnCase(`turn at ${want ? `${want}px` : `the editor area's width (${w}px)`}`);
      }
    }

    if (doing('cards')) {
      for (const want of [393, 0]) {
        const w = await widthTo(want);
        if (!w) continue;
        const label = `cards at ${want ? `${want}px` : `${w}px`}`;
        k++;
        await watchOn();
        await chat.evaluate(JW.mark, 'typing');
        const ok = [];
        ok.push(['start', await sendWait(`${WORD}, cards ${k}`)]);
        ok.push(['started', await phase('started')]);
        say(`approve a${k}`);
        await chat.evaluate(JW.mark, 'approval comes');
        ok.push(['approval shown', !!(await until(() => chat.evaluate(hasButton, 'Allow once').then((x) => x || null).catch(() => null), 20000))]);
        ok.push(['approval held', await framesMore(40)]);
        await snap(`${label} approval`);
        await chat.evaluate(JW.mark, 'approval answered');
        ok.push(['allowed', await chat.evaluate(clickButton, 'Allow once').catch(() => false)]);
        ok.push(['approval gone', !!(await until(() => chat.evaluate(hasButton, 'Allow once').then((x) => (x ? null : true)).catch(() => null), 20000))]);
        ok.push(['after approval', await framesMore(40)]);
        say(`ask q${k}`);
        await chat.evaluate(JW.mark, 'question comes');
        ok.push(['question shown', !!(await until(() => chat.evaluate(askShown).then((x) => x || null).catch(() => null), 20000))]);
        ok.push(['question held', await framesMore(40)]);
        await snap(`${label} question`);
        await chat.evaluate(JW.mark, 'question answered');
        ok.push(['answered', await chat.evaluate(answerAsk).catch(() => false)]);
        ok.push(['question gone', !!(await until(() => chat.evaluate(askShown).then((x) => (x ? null : true)).catch(() => null), 10000))]);
        ok.push(['after question', await framesMore(60)]);
        say('end');
        await chat.evaluate(JW.mark, 'ending');
        ok.push(['idle', await idleWait()]);
        ok.push(['ended', await phase('ended', { n: 60 })]);
        const got = await watchOff();
        check(ok.every(([, x]) => x), `${label}: a command's approval and a question come over the box and are answered`, ok);
        judge(label, got, { unasked: false });
      }
    }

    if (doing('agent')) {
      for (const want of [262, 393, 0]) {
        const w = await widthTo(want);
        if (!w) continue;
        const label = `agent at ${want ? `${want}px` : `${w}px`}`;
        k++;
        /* The panel over the box is the latest turn's: the one an earlier width's turn left goes as this turn starts, and
           comes back as its sub-agent does, as Codex's does. A turn without one is run first, unread, so that the case
           reads its own sub-agent's panel coming and going, whatever the time its sub-agent takes to start. */
        const panelUp = () => chat.evaluate(() => !!(document.querySelector('#dock .cx-agents') && document.querySelector('#dock .cx-agents').getClientRects().length)).catch(() => false);
        if (await panelUp()) {
          await sendWait(`${WORD}, before agent ${k}`);
          say('end');
          await idleWait();
          await until(async () => ((await panelUp()) ? null : true), 10000);
        }
        await watchOn();
        await chat.evaluate(JW.mark, 'typing');
        const ok = [];
        ok.push(['start', await sendWait(`${WORD}, agent ${k}`)]);
        ok.push(['started', await phase('started')]);
        say(`agent g${k}`);
        await chat.evaluate(JW.mark, 'agent spawned');
        ok.push(['panel', !!(await until(() => chat.evaluate(() => (document.querySelector('#dock .cx-agents') && document.querySelector('#dock .cx-agents').getClientRects().length > 0) || null).catch(() => null), 20000))]);
        ok.push(['agent works', await framesMore(60)]);
        await snap(`${label} panel`);
        say(`agentdone g${k}`);
        ok.push(['agent done', await phase('agent done', { n: 60 })]);
        say('end');
        await chat.evaluate(JW.mark, 'ending');
        ok.push(['idle', await idleWait()]);
        ok.push(['ended', await phase('ended', { n: 60 })]);
        const got = await watchOff();
        check(ok.every(([, x]) => x), `${label}: a sub-agent's panel comes over the box while it works`, ok);
        judge(label, got);
        linesStill(label, got);
      }
    }

    const pillEnds = [];
    if (doing('leftover')) {
      for (const want of [262, 393, 541, 0]) {
        const w = await widthTo(want);
        if (!w) continue;
        const label = `leftover at ${want ? `${want}px` : `${w}px`}`;
        k++;
        await watchOn();
        await chat.evaluate(JW.mark, 'typing');
        const ok = [['start', await sendWait(`${WORD}, leave ${k}`)]];
        say(`keep b${k}`);
        ok.push(['running', await phase('command left running', { shows: `npm run serve b${k}` })]);
        say('end');
        await chat.evaluate(JW.mark, 'turn ended');
        ok.push(['idle', await idleWait()]);
        ok.push(['pill', !!(await until(() => chat.evaluate(() => { const b = document.getElementById('background'); return b && !b.hidden && /terminal/.test(b.innerText) ? true : null; }).catch(() => null), 20000))]);
        ok.push(['held', await framesMore(90)]);
        await snap(`${label} pill`);
        await chat.evaluate(JW.mark, 'typing');
        ok.push(['again', await sendWait(`${WORD}, end what was left ${k}`)]);
        say(`bgend b${k}`);
        await chat.evaluate(JW.mark, 'command ended');
        ok.push(['gone', !!(await until(() => chat.evaluate(() => { const b = document.getElementById('background'); return !b || b.hidden || !/terminal/.test(b.innerText) ? true : null; }).catch(() => null), 20000))]);
        ok.push(['after', await framesMore(60)]);
        say('end');
        await chat.evaluate(JW.mark, 'ending');
        ok.push(['idle again', await idleWait()]);
        ok.push(['ended', await phase('ended', { n: 60 })]);
        const got = await watchOff();
        check(ok.every(([, x]) => x), `${label}: a command left running brings the host's pill, and its end takes it away`, ok);
        /* The pill's own place and width follow its words, which change as the command starts and ends. */
        judge(label, got, { only: STILL.filter((p) => p !== 'row>').concat(['row>attach', 'row>slashBtn', 'row>ring', 'row>model-pill', 'row>ideCtx', 'row>infoBtn', 'row>focusBtn', 'row>sound', 'row>send-group', 'row>subBtn']) });
        linesStill(label, got);
        /* As the turn ends, the pill keeps the command left running: its words do not shrink for a frame and grow back. */
        if (got) pillEnds.push(...JW.jumps(got, { only: ['row>background.width'], marks: ['turn ended'] }).map((j) => `${label}: ${JW.say(j)}`));
      }
      check(!pillEnds.length, "leftover: as a turn that leaves a command running ends, the agent map's pill keeps its words, at every width", pillEnds);
    }

    if (doing('goal')) {
      for (const want of [393, 0]) {
        const w = await widthTo(want);
        if (!w) continue;
        const label = `goal at ${want ? `${want}px` : `${w}px`}`;
        await watchOn();
        await chat.evaluate(JW.mark, 'typing');
        await chat.fill('#input', '/goal Keep the monthly totals right');
        await chat.press('#input', 'Enter');
        await chat.evaluate(JW.mark, 'goal set');
        const set = await until(async () => {
          const f = await frame();
          return f && (await f.evaluate(() => document.body.dataset.status === 'idle' && !!document.querySelector('.goal-bar:not([hidden])')).catch(() => false)) ? f : null;
        }, 40000);
        if (set && set !== chat) { chat = set; }
        const ok = [['goal bar', !!set], ['held', await framesMore(60)]];
        await snap(`${label} goal bar`);
        await chat.evaluate(JW.mark, 'typing');
        await chat.fill('#input', 'goal paused');
        await chat.press('#input', 'Enter');
        await chat.evaluate(JW.mark, 'goal paused');
        ok.push(['paused', !!(await until(() => chat.evaluate(() => (document.body.dataset.status === 'idle' && /paused/i.test(document.getElementById('tools').innerText + document.getElementById('dock').innerText)) || null).catch(() => null), 30000))]);
        ok.push(['held paused', await framesMore(60)]);
        await snap(`${label} goal paused`);
        await chat.evaluate(JW.mark, 'goal cleared');
        await chat.click('.goal-bar:not([hidden]) button[data-goal="clear"]', { timeout: 5000 }).catch(() => {});
        ok.push(['cleared', !!(await until(() => chat.evaluate(() => (document.querySelector('.goal-bar:not([hidden])') ? null : true)).catch(() => null), 15000))]);
        ok.push(['after', await framesMore(60)]);
        const got = await watchOff();
        check(ok.every(([, x]) => x), `${label}: a goal is set, paused and cleared`, ok);
        judge(label, got, { unasked: false });
      }
    }

    if (doing('model')) {
      for (const want of [393, 0]) {
        const w = await widthTo(want);
        if (!w) continue;
        const label = `model at ${want ? `${want}px` : `${w}px`}`;
        await watchOn();
        const ok = [];
        const before = await chat.evaluate(pillWords);
        await chat.evaluate(JW.mark, 'model popup');
        ok.push(['open', !!(await until(() => chat.evaluate(openModels).then((x) => x || null).catch(() => null), 5000))]);
        ok.push(['held open', await framesMore(30)]);
        await chat.evaluate(JW.mark, 'model picked');
        const target = /Mini/.test(before) ? 'Test' : 'Mini';
        ok.push(['picked', await chat.evaluate(pickRow, target).catch(() => false)]);
        ok.push(['pill', !!(await until(() => chat.evaluate(pillWords).then((x) => (x !== before ? x : null)).catch(() => null), 10000))]);
        ok.push(['after model', await framesMore(60)]);
        await chat.evaluate(JW.mark, 'effort popup');
        ok.push(['open again', !!(await until(() => chat.evaluate(openModels).then((x) => x || null).catch(() => null), 5000))]);
        ok.push(['held', await framesMore(30)]);
        const mid = await chat.evaluate(pillWords);
        await chat.evaluate(JW.mark, 'effort picked');
        ok.push(['effort', await chat.evaluate(pickEffort).catch(() => false)]);
        await until(() => chat.evaluate(pillWords).then((x) => (x !== mid ? x : null)).catch(() => null), 5000);
        ok.push(['after effort', await framesMore(60)]);
        await chat.evaluate(JW.mark, 'popup closed');
        await chat.press('#input', 'Escape').catch(() => {});
        ok.push(['closed', await framesMore(40)]);
        const got = await watchOff();
        console.log(`  note  ${label}: the pill said ${JSON.stringify(before)}, then ${JSON.stringify(mid)}, then ${JSON.stringify(await chat.evaluate(pillWords).catch(() => ''))}`);
        check(ok.every(([, x]) => x), `${label}: the model and the effort are picked in the popup`, ok);
        judge(label, got, { unasked: false });
      }
    }

    if (doing('attach')) {
      for (const want of [393, 0]) {
        const w = await widthTo(want);
        if (!w) continue;
        const label = `attach at ${want ? `${want}px` : `${w}px`}`;
        await watchOn();
        const ok = [];
        await chat.evaluate(JW.mark, 'image pasted');
        ok.push(['pasted', await chat.evaluate(pasteImage).catch(() => false)]);
        ok.push(['attached', !!(await until(() => chat.evaluate(attached).then((x) => (x > 0 ? x : null)).catch(() => null), 10000))]);
        ok.push(['held', await framesMore(60)]);
        await chat.evaluate(JW.mark, 'image taken off');
        ok.push(['off', await chat.evaluate(unattach).catch(() => false)]);
        ok.push(['none', !!(await until(() => chat.evaluate(attached).then((x) => (x === 0 ? true : null)).catch(() => null), 10000))]);
        ok.push(['after', await framesMore(60)]);
        await chat.evaluate(JW.mark, 'files picked');
        await chat.evaluate(() => { window.postMessage({ type: 'cxChromePicked', paths: ['/w/src/report.js', '/w/README.md'], images: [] }, '*'); return true; });
        ok.push(['files held', await framesMore(90)]);
        const got = await watchOff();
        console.log(`  note  ${label}: after the pick the box holds ${await chat.evaluate(attached).catch(() => -1)} attachments and says ${JSON.stringify(await chat.evaluate(() => document.getElementById('input').value).catch(() => ''))}`);
        await chat.evaluate(typeText, '').catch(() => {});
        for (let i = 0; i < 4 && (await chat.evaluate(unattach).catch(() => false)); i++) await sleep(200);
        check(ok.every(([, x]) => x), `${label}: an image is pasted and taken off, and files come as picked`, ok);
        judge(label, got, { unasked: false });
      }
    }

    if (doing('typing')) {
      for (const want of [262, 393, 0]) {
        const w = await widthTo(want);
        if (!w) continue;
        const label = `typing at ${want ? `${want}px` : `${w}px`}`;
        await watchOn();
        const lines = ['Fix the monthly totals', 'and check the rounding of each row', 'then run the tests', 'and the linter', 'and say what changed', 'with the numbers'];
        for (let i = 1; i <= lines.length; i++) {
          await chat.evaluate(JW.mark, `line ${i}`);
          await chat.evaluate(typeText, lines.slice(0, i).join('\n'));
          await framesMore(12);
        }
        for (let i = lines.length - 1; i >= 0; i--) {
          await chat.evaluate(JW.mark, `back to ${i} lines`);
          await chat.evaluate(typeText, lines.slice(0, i).join('\n'));
          await framesMore(12);
        }
        await chat.evaluate(JW.mark, 'empty');
        await framesMore(40);
        const got = await watchOff();
        /* The box grows and shrinks with its lines, so each mark is read for its direction alone. */
        judge(label, got, { only: ['row>', 'log.left', 'log.right', 'log.inner', 'head>'], unasked: false });
        /* Each line typed or taken out moves the box's top one way only. */
        const turns = [];
        for (const m of [...new Set(got.marks.map((x) => x.name))]) turns.push(...JW.turned(got, [m], ['box.top', 'text.height', 'row.top']).map((x) => ({ mark: m, ...x })));
        check(!turns.length, `${label}: each line typed or taken out moves the box's top, its text and its row one way only`, turns.slice(0, 10));
      }
    }

    if (doing('width')) {
      await widthTo(0);
      await watchOn();
      for (const want of [541, 393, 300, 262, 393, 0]) {
        await chat.evaluate(JW.mark, `to ${want || 'the editor area'}`).catch(() => {});
        const w = await widthTo(want);
        if (!w) continue;
        await framesMore(40);
      }
      const got = await watchOff();
      if (got) fs.writeFileSync(path.join(keep, 'width_changes.json'), JSON.stringify(got));
      /* A row wider than the narrow box is laid out by codex-chrome.js, the narrow box's by composer-fit.js. */
      judge('width changes', got, { unasked: false, marks: ['to 541', 'to the editor area'], as: 'width changes to a row wider than the narrow box' });
      judge('width changes', got, { unasked: false, marks: ['to 393', 'to 300', 'to 262'], as: 'width changes within the narrow box', back: false });
      sameShapes('width changes within the narrow box', got, ['to 393', 'to 300', 'to 262']);
    }

    if (doing('side')) {
      /* The side bar's page is read from its first frames (JW.install), so that what it shows before its first state is
         read however soon that state comes. */
      await JW.install(page, 60000);
      const state = await call('return vscode.commands.executeCommand("agentTower.chat.newCodexConversationInSidebar").then(() => true, () => false);').catch(() => false);
      const inSide = (ms) => until(async () => {
        const area = await page.locator(AUX).first().boundingBox().catch(() => null);
        if (!area) return null;
        for (const fr of page.frames()) {
          try {
            if (!(await fr.$('#input')) || (await fr.evaluate(() => document.body.dataset.agent || '')) !== 'Codex') continue;
            let top = fr;
            while (top.parentFrame() && top.parentFrame().parentFrame()) top = top.parentFrame();
            const el = top.parentFrame() ? await top.frameElement() : null;
            const b = el && (await el.isVisible()) ? await el.boundingBox() : null;
            if (b && b.x + b.width / 2 >= area.x && b.x + b.width / 2 <= area.x + area.width) return fr;
          } catch (_) { /* detached */ }
        }
        return null;
      }, ms);
      const side = state ? await inSide(30000) : null;
      if (check(!!side, 'cx-jumps side: a new Codex conversation opens in the side bar')) {
        const dragTo = async (want) => {
          for (let i = 0; i < 4; i++) {
            const edge = await page.evaluate(() => {
              const b = document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect();
              const s = [...document.querySelectorAll('.monaco-sash.vertical')].map((e) => e.getBoundingClientRect())
                .find((r) => r.height > 100 && Math.abs((r.left + r.right) / 2 - b.left) < 4);
              return s && { x: (s.left + s.right) / 2, y: b.top + b.height / 2, width: b.width };
            });
            if (!edge) return 0;
            if (Math.abs(edge.width - want) < 1) break;
            await page.mouse.move(edge.x, edge.y);
            await page.mouse.down();
            await page.mouse.move(edge.x - (want - edge.width), edge.y, { steps: 10 });
            await page.mouse.up();
            await sleep(600);
          }
          return page.evaluate(() => Math.round(document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect().width));
        };
        const was = await page.evaluate(() => Math.round(document.getElementById('workbench.parts.auxiliarybar').getBoundingClientRect().width));
        /* The watch the page has had from its first frames goes on (or, where it has none, one starts now). */
        await JW.begin(side, 'tower', 'side idle');
        await side.evaluate(JW.mark, 'side idle').catch(() => {});
        await framesMore(30, side);
        await snap('side idle', AUX);
        for (const want of [346, 262, 346]) {
          await side.evaluate(JW.mark, `side to ${want}`).catch(() => {});
          await dragTo(want);
          await framesMore(40, side);
        }
        const got = await side.evaluate(JW.stop).catch(() => null);
        /* The frames VS Code still kept the page's frame hidden in are not seen. */
        const seen = side.parentFrame() ? await side.parentFrame().evaluate(JW.framesSeen).catch(() => []) : [];
        const from = got ? JW.seenFrom(got, seen) : 1;
        judge('side bar widths', got, { unasked: false, back: false, skip: ['opening', 'typing', 'start'] });
        /* Over the drags only: the frames before them are the new conversation's page coming in. */
        sameShapes('side bar widths', got, [346, 262].map((x) => `side to ${x}`));
        /* A new conversation whose folder is in no git repository has no Work locally row (codex-chrome.js
           whereShown), and no header of Codex's own in the side bar (paintTitle), from the first frame shown: the page's
           HTML says the conversation has not started and where its folder is, so the page waits neither for the host's
           word nor for its first state. */
        if (got) {
          const idle = JW.spanOf(got, ['opening', 'side idle']);
          /* Each frame's value of part `k` from the first frame shown: the value it had then, carried from the frame
             it was last read to change on, and each change after it. */
          const none = (k, words) => {
            const tr = got.moves.filter((m) => m.k === k);
            const last = tr[tr.length - 1];
            if (!idle || (last && last.v !== null)) return;
            const a = Math.max(idle[0], from), b = idle[1];
            const then = [...tr].reverse().find((m) => m.f <= a);
            const shown = [...(then && then.v !== null ? [{ ...then, f: a, since: then.f }] : []), ...tr.filter((m) => m.f > a && m.f <= b && m.v !== null)];
            check(!shown.length, `side bar: a new conversation ${words} on any frame shown`, { from, shown: shown.slice(0, 5) });
          };
          none('over>cx-where.height', 'outside git shows no Work locally row');
          none('head>cxHead.height', 'shows no header of Codex\'s own');
        }
        if (was) await dragTo(was);
        await call('return vscode.commands.executeCommand("agentTower.chat.closeSidebarConversation");').catch(() => {});
      }
      await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); return true;').catch(() => {});
      chat = (await frame()) || chat;
      /* The side bar's short watch of the frames that load does not hold back a later case's own (JW.install keeps the
         window's until it has under 30 seconds left). */
      page.__jwUntil = 0;
    }

    if (doing('theme')) {
      await widthTo(393);
      await watchOn('dark');
      for (const [name, kind] of [['Light 2026', 'vscode-light'], ['Dark 2026', 'vscode-dark']]) {
        await chat.evaluate(JW.mark, `to ${name}`);
        await setTheme(name);
        await until(() => chat.evaluate((c) => (document.body.classList.contains(c) ? true : null), kind).catch(() => null), 10000);
        await framesMore(60);
      }
      const got = await watchOff();
      judge('theme changes', got, { unasked: false });
    }

    if (doing('planbar')) {
      for (const want of [393, 0]) {
        const w = await widthTo(want);
        if (!w) continue;
        const label = `plan bar at ${want ? `${want}px` : `${w}px`}`;
        await watchOn();
        const ok = [];
        await chat.evaluate(JW.mark, 'bar comes');
        ok.push(['shown', !!(await OB.show(chat, until))]);
        ok.push(['held', await framesMore(60)]);
        await snap(`${label} shown`);
        await chat.evaluate(JW.mark, 'bar changes');
        const more = { ...OB.SUMMARY, total: OB.SUMMARY.total + 2, counts: { ...OB.SUMMARY.counts, todo: OB.SUMMARY.counts.todo + 2 } };
        await chat.evaluate((x) => { window.postMessage({ type: 'planBar', summary: x }, '*'); return true; }, more);
        ok.push(['changed', await framesMore(60)]);
        await chat.evaluate(JW.mark, 'bar goes');
        ok.push(['gone', !!(await OB.hide(chat, until))]);
        ok.push(['after', await framesMore(60)]);
        const got = await watchOff();
        check(ok.every(([, x]) => x), `${label}: the plan bar comes, changes and goes`, ok);
        judge(label, got, { only: [...STILL, ...LOG], unasked: false });
      }
    }

    if (doing('queue')) {
      for (const want of [393, 0]) {
        const w = await widthTo(want);
        if (!w) continue;
        const label = `queue at ${want ? `${want}px` : `${w}px`}`;
        k++;
        await watchOn();
        await chat.evaluate(JW.mark, 'typing');
        const ok = [['start', await sendWait(`${WORD}, queue ${k}`)]];
        say(`stream m${k} 30`);
        ok.push(['streaming', await phase('streaming', { shows: `done-m${k}.` })]);
        await chat.evaluate(JW.mark, 'typing');
        await chat.fill('#input', `${WORD}, queued after ${k}`);
        await chat.press('#input', 'Enter');
        await chat.evaluate(JW.mark, 'sent while running');
        ok.push(['sent', !!(await until(() => chat.evaluate(() => (!document.getElementById('input').value ? true : null)).catch(() => null), 10000))]);
        ok.push(['held', await framesMore(60)]);
        await snap(`${label} sent while running`);
        say(`slowstart ${QUEUE_LAG_MS}`);
        say('end');
        await chat.evaluate(JW.mark, 'turn ended');
        ok.push(['after', await framesMore(120)]);
        /* Whichever turn now runs, the queued message's or none, ends. */
        await chat.evaluate(JW.mark, 'second turn ends');
        say('end');
        await idleWait();
        await chat.evaluate(JW.mark, 'ended');
        ok.push(['ended', await framesMore(60)]);
        const got = await watchOff();
        check(ok.every(([, x]) => x), `${label}: a message sent while a turn runs, and the turn's end`, ok);
        judge(label, got, { only: [...STILL, ...LOG], unasked: false });
        /* The held message is given back with the turn's end and its turn starts QUEUE_LAG_MS later: the page is busy
           all along, its working line under the message, rather than at rest for the frames between. */
        const span = got ? JW.spanOf(got, ['turn ended']) : null;
        const rest = span ? got.changes.filter((c) => c.f >= span[0] && c.f <= span[1] && c.status === 'idle').map((c) => c.f) : null;
        check(!!rest && !rest.length, `${label}: from the turn's end to the turn of the message held for it, the page is never at rest`, { frames: rest });
      }
    }

    if (doing('stop')) {
      for (const want of [393, 0]) {
        const w = await widthTo(want);
        if (!w) continue;
        const label = `stop at ${want ? `${want}px` : `${w}px`}`;
        k++;
        await watchOn();
        await chat.evaluate(JW.mark, 'typing');
        const ok = [['start', await sendWait(`${WORD}, stop ${k}`)]];
        /* Codex's list of the commands it runs on after a turn answers late, as on a slow machine (STOP_LIST_LAG_MS):
           were the turn's command, which is not of Codex's unified exec, taken for one until it answers, the pill
           would count it as a terminal for that long. */
        say(`slowlist ${STOP_LIST_LAG_MS}`);
        say(`cmd c${k}`);
        ok.push(['running', await phase('running', { shows: `npm test -- c${k}` })]);
        await chat.evaluate(JW.mark, 'esc once');
        /* The background pill's words at each change, not only on the frames read (pillSaid): its summary's, the agent
           map it opens being under it too, and while the turn runs commands the whole of them (chat.js .cx-pill-all). */
        await chat.evaluate(() => {
          const tools = document.getElementById('tools');
          const words = () => {
            const el = document.getElementById('background');
            const sum = el && !el.hidden ? el.querySelector('summary') : null;
            return sum ? (sum.querySelector('.cx-pill-all') || sum).textContent.trim() : '';
          };
          const said = [words()];
          const mo = new MutationObserver(() => { const w = words(); if (w !== said[said.length - 1]) said.push(w); });
          if (tools) mo.observe(tools, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
          window.__cxPillSaid = { said, mo };
        }).catch(() => {});
        await chat.press('#input', 'Escape').catch(() => {});
        ok.push(['armed', await framesMore(60)]);
        await snap(`${label} armed`);
        await chat.evaluate(JW.mark, 'esc again');
        await chat.press('#input', 'Escape').catch(() => {});
        ok.push(['stopped', await idleWait()]);
        await chat.evaluate(JW.mark, 'stopped');
        ok.push(['after', await framesMore(90)]);
        const got = await watchOff();
        check(ok.every(([, x]) => x), `${label}: Esc twice stops the turn`, ok);
        judge(label, got, { unasked: false });
        /* The command the turn ran is not one of Codex's unified exec, so it counts as no terminal on the pill while it
           runs, nor once the stop has ended the turn (src/engines/codex/conversation.js): no word of the pill's from the
           first Esc on counts more terminals than before it, however soon after the turn's end the host's list of the
           commands Codex runs on answers. */
        const pillSaid = await chat.evaluate(() => { const x = window.__cxPillSaid; window.__cxPillSaid = null; if (!x) return null; x.mo.disconnect(); return x.said; }).catch(() => null);
        const terms = (w) => { const m = /(\d+) terminals?\b/.exec(String(w || '')); return m ? Number(m[1]) : 0; };
        if (check(!!pillSaid, `${label}: the background pill's words are read at each change`)) {
          console.log(`  note  ${label}: the background pill said ${JSON.stringify(pillSaid.slice(0, 10))}`);
          check(pillSaid.every((w) => terms(w) <= terms(pillSaid[0])), `${label}: from the first Esc on, the background pill counts no more terminals than before it`, { said: pillSaid.slice(0, 10) });
        }
      }
    }

    if (doing('loadingbar')) {
      /* The narrowest page wider than the narrow box whose row is on one line with the model's name, a few pixels more. */
      const w = await widthTo(0);
      const edge = w ? await chat.evaluate(async ([lo, hi]) => {
        const html = document.documentElement, tools = document.getElementById('tools');
        const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
        const one = async (x) => { html.style.width = `${x}px`; html.style.overflowX = 'hidden'; await frames(4); return getComputedStyle(tools, '::before').content === 'none' && tools.dataset.cxLine === undefined; };
        if (!(await one(hi)) || (await one(lo))) return null;
        let a = lo, b = hi;
        while (b - a > 1) { const m = Math.floor((a + b) / 2); if (await one(m)) b = m; else a = m; }
        await one(b + 6);
        return b;
      }, [420, Math.floor(w) - 1]).catch(() => null) : null;
      if (check(!!edge, 'loadingbar: the row under the box is on one line just under the editor area\'s width and not at 420px', { w })) {
        await watchOn('name');
        /* As codex-chrome.js modelPillState draws the pill while the models load, at a page a few pixels wider than the
           narrowest whose row is on one line with the model's name and at one a few pixels narrower; the pill's own
           words are put back after each. */
        const reads = [];
        for (const x of [edge + 6, edge - 6]) {
          await chat.evaluate(JW.mark, `loading bar at ${x}px`);
          const read = await chat.evaluate(async (px) => {
            const html = document.documentElement, tools = document.getElementById('tools');
            const frames = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
            html.style.width = `${px}px`;
            html.style.overflowX = 'hidden';
            await frames(6);
            const named = tools.dataset.cxLine !== undefined;
            const m = document.getElementById('model');
            const kept = [...m.childNodes];
            const bar = document.createElement('span');
            bar.className = 'cx-model-shimmer';
            m.dataset.cxModelState = 'loading';
            m.replaceChildren(bar);
            await frames(6);
            const pill = m.closest('.model-pill');
            const cs = (e) => { const c = getComputedStyle(e); return { w: Math.round(e.getBoundingClientRect().width * 100) / 100, flex: `${c.flexGrow} ${c.flexShrink} ${c.flexBasis}`, maxWidth: c.maxWidth }; };
            const out = { px, named, line: tools.dataset.cxLine !== undefined, icons: tools.dataset.cxIcons || '', guessLeft: tools.dataset.cxGuess !== undefined,
              pill: cs(pill), bar: cs(bar), spacer: cs(tools.querySelector(':scope > .spacer')), row: Math.round(tools.clientWidth), current: m.dataset.current || '' };
            delete m.dataset.cxModelState;
            m.replaceChildren(...kept);
            await frames(6);
            out.after = tools.dataset.cxLine !== undefined;
            return out;
          }, x).catch((e) => ({ error: String(e && e.message) }));
          console.log(`  note  loadingbar at ${x}px (one line from ${edge}px): ${JSON.stringify(read)}`);
          reads.push(read);
        }
        await framesMore(20);
        const got = await watchOff();
        if (got) fs.writeFileSync(path.join(keep, 'loading_bar.json'), JSON.stringify(got));
        check(reads.length === 2 && reads.every((r) => !r.error && r.named === (r.px < edge) && r.line === r.named && r.after === r.named && !r.guessLeft),
          `loadingbar: just over and just under the narrowest page whose row is on one line with the model's name (${edge}px), the row takes as many lines with the loading bar as with the name`, reads);
        await chat.evaluate(() => { document.documentElement.style.width = ''; document.documentElement.style.overflowX = ''; return true; }).catch(() => {});
      }
    }

    if (doing('open')) {
      await widthTo(0);
      await JW.install(page, 600000);
      const open = (id) => call('await vscode.commands.executeCommand("notifications.clearAll"); return vscode.commands.executeCommand("agentTower.chat.openConversation", arg);', id).catch(() => {});
      for (const [name, id] of Object.entries(THREADS)) {
        await open(id);
        const f = await until(async () => {
          const g = await frameWith(page, '#input', 5000, id);
          return g && (await g.evaluate(() => !!window.__jw).catch(() => false)) ? g : null;
        }, 30000, 200);
        if (!check(!!f, `cx-jumps open: the ${name.toLowerCase()} conversation opens in a tab, read from its first frames`)) continue;
        await f.evaluate(JW.mark, 'shown').catch(() => {});
        await framesMore(name === 'RUNNING' ? 300 : 180, f);
        await snap(`open ${name.toLowerCase()}`);
        const raw = await f.evaluate(JW.stop).catch(() => null);
        /* The frames read while VS Code still kept the page's frame hidden are not seen. */
        const seen = f.parentFrame() ? await f.parentFrame().evaluate(JW.framesSeen).catch(() => []) : [];
        const from = raw ? JW.seenFrom(raw, seen) : 1;
        console.log(`  note  open ${name}: the page's frame was shown from the watch's frame ${from} (${raw && raw.frames[from - 1] !== undefined ? raw.frames[from - 1] : '?'}ms); its frame's shows and hides ${JSON.stringify(seen.map((x) => ({ at: raw ? Math.round(x.at - raw.t0) : x.at, n: x.n, id: x.id, shown: x.shown })))}`);
        const got = raw ? JW.unseenBefore(raw, from) : null;
        if (got) {
          const tr = JW.tracks(got);
          const first = (k2) => (tr[k2] && tr[k2].length ? tr[k2].slice(0, 8).map(([fr, v]) => `${fr}:${v}`).join(' ') : 'none');
          for (const k2 of ['log.fromEnd', 'log.scroll', 'log.lastGap', 'box.top', 'row.top', 'log.inner']) console.log(`  note  open ${name}: ${k2} by frame ${first(k2)}`);
        }
        judge(`open ${name.toLowerCase()}`, got, { only: [...STILL, ...LOG], skip: ['unseen'], unasked: false });
        /* The Work locally row over the box is there from the first frame shown and stays, as on Codex's page: an opened
           conversation has started, so the row is not taken away while the page waits for its first state, nor put in
           once its history comes (the bottom bar growing by the row's height). */
        if (got) {
          const span = JW.spanOf(got, [...new Set(got.marks.map((m) => m.name))].filter((m) => m !== 'unseen'));
          /* From the first frame the box itself shows on (the page is kept hidden until its style sheets are in). */
          const boxAt = span ? got.moves.find((m) => m.k === 'box.top' && m.v !== null && m.f >= span[0] && m.f <= span[1]) : null;
          if (span && boxAt) {
            let at = null;
            const later = [];
            for (const m of got.moves) {
              if (m.k !== 'over>cx-where.height') continue;
              if (m.f <= boxAt.f) at = m.v;
              else if (m.f <= span[1]) later.push([m.f, m.v]);
            }
            const moves = later.filter(([, v]) => (v === null) !== (at === null) || (v !== null && Math.abs(v - at) > JW.EPS));
            check(at !== null && !moves.length, `open ${name.toLowerCase()}: the Work locally row over the box is there from the first frame shown and stays`, { first: at, moves: moves.slice(0, 5) });
          }
        }
        if (name === 'LONG') {
          await JW.begin(f, 'tower', 'before');
          await framesMore(20, f);
          await f.evaluate(JW.mark, 'away');
          await call('await vscode.commands.executeCommand("workbench.action.files.newUntitledFile"); return true;').catch(() => {});
          await sleep(1500);
          await call('await vscode.commands.executeCommand("workbench.action.previousEditor"); return true;').catch(() => {});
          const back = await until(async () => {
            const g = await frameWith(page, '#input', 5000, id);
            return g && (await g.evaluate(() => !!window.__jw).catch(() => false)) ? g : null;
          }, 20000, 200);
          if (check(!!back, 'cx-jumps open: the long conversation shows again after another tab')) {
            await back.evaluate(JW.mark, 'back').catch(() => {});
            await framesMore(120, back);
            judge('tab switched back to the long conversation', await back.evaluate(JW.stop).catch(() => null), { only: [...STILL, ...LOG], skip: ['before', 'away'], unasked: false });
          }
          await call('await vscode.commands.executeCommand("workbench.action.revertAndCloseActiveEditor"); return true;').catch(() => {});
        }
      }
    }
    console.log(`  note  cx-jumps: jumps by case ${JSON.stringify(tally)}`);
  } finally {
    await setTheme(themeWas).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    if (chat) await chat.evaluate(JW.stop).catch(() => {});
    await call('await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
    await setting('agentTower.chat.codex.channels', undefined).catch(() => {});
    await setting(QUIET, undefined).catch(() => {});
  }
}
module.exports = { run, CASES, hasButton, clickButton };
