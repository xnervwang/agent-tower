// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The row of buttons under the message box, while a turn runs and while none does, on Codex's own page and on Agent
 * Tower's Codex page, for lib/cx-approval-typed.js, which takes it on each page after its own turns. Three turns
 * (TURNS) are taken, the model stand-in holding its answer back in each, so that the turn stays running while the page
 * is read:
 *   `send`, the message typed in the box while no turn runs (idle-typed) and sent with a click on the button at the
 *   row's end; then, the turn running, the row is read with the box empty (running), with words (TYPED) typed in it
 *   (typed) and with them taken out again (cleared), and the button at the row's end is clicked with the box empty,
 *   the page read again at once (stop-now) and once the row has no stop button (stopped);
 *   `queue`, sent with Enter; the row read with the words typed (queue-typed) and the button at its end clicked, then
 *   read with only a long paste in the box, which each page keeps as an attachment with no words in the box
 *   (attached, once the page has added it); the attachment is taken off (queue-held) and the model let answer, the
 *   page read once the turn the queued words start is over (queue-end), no click on the page since the paste;
 *   `steer`, with Agent Tower's agentTower.chat.codex.followUpQueueMode and Codex's chatgpt.followUpQueueMode at steer
 *   and the conversation opened again on its page, sent with Enter; the row read with the box empty (steer-running) and
 *   with the words typed (steer-typed), and the button at its end clicked, the page read then (steer-after) and once
 *   the turn is over (steer-end). Both settings are put back afterwards.
 * The box empty while no turn runs is read first (idle). Each reading (readFoot) is the box's place, what it holds and
 * its placeholder, where the keyboard is (the element, and whether it is the box or in it), and every button in the
 * row under the box, left to right: its name (aria-label, else its title, else its words), whether it is disabled, its
 * place and colours; with the hover the button at the row's end shows once the pointer is on it (within one and a half
 * seconds). What each click did: whether the codex program dropped the request the model stand-in holds, as it does
 * when the turn is stopped (waited for three seconds), whether it sent the model another request, what the box holds
 * then and whether the words show elsewhere in the page (a queued message), how many times and where (findWords),
 * before the click and after; and once the model has answered, whether the words reached it. The readings go to the
 * page's JSON of cx-approval-typed under `foot`, with pictures of each page while no turn runs with the message typed,
 * while the turn runs with the box empty, with the words typed, with only the attachment, and in steer mode with the
 * words typed.
 * compare() holds Agent Tower's page to Codex's own: in each reading whether the row has a stop button and what the
 * button at its end is (stop, queue, steer, send), what each click did, and where the keyboard is, in the message box
 * or out of it, after a click on Send, Queue or Steer at the row's end (FOCUS; after Stop it is only noted).
 */
const fs = require('fs');
const path = require('path');

const STEP = 'cx-approval-typed';
const EDITOR = '#workbench\\.parts\\.editor';
/* The turns, each with the message that starts it and the model's last words. */
const TURNS = Object.freeze({
  send: { key: 'foot-send', message: 'Row check: answer once I have looked at the buttons', commands: [], done: 'Row check done.' },
  queue: { key: 'foot-queue', message: 'Row check with Queue: answer once I have looked at the buttons', commands: [], done: 'Row queue check done.' },
  steer: { key: 'foot-steer', message: 'Row check with Steer: answer once I have looked at the buttons', commands: [], done: 'Row steer check done.' },
});
/* The first words of the long paste, which each page shows on the attachment it becomes. */
const PASTE_HEAD = 'Row check paste';
/* At least the 5000 characters at which both pages keep a paste as an attachment of its own. */
const PASTE_CHARS = 6000;
const FOLLOW_KEY = 'chatgpt.followUpQueueMode';
/* What the readings are, in the order they are taken, for the checks' words. */
const STATES = Object.freeze([
  ['idle', 'no turn running, the box empty'],
  ['idleTyped', 'no turn running, the message typed in the box'],
  ['running', 'the turn running, the box empty'],
  ['typed', 'the turn running, words typed in the box'],
  ['cleared', 'the turn running, the words typed and taken out again'],
  ['queueTyped', 'the turn running, words typed in the box (a second turn)'],
  ['queueAfter', 'the turn running, the words sent from the box with the button at the row\'s end'],
  ['attached', 'the turn running, only a long paste in the box, kept as an attachment'],
  ['steerRunning', 'the turn running in steer mode, the box empty'],
  ['steerTyped', 'the turn running in steer mode, words typed in the box'],
]);

/* The words of the long paste: PASTE_HEAD, then lines of filler up to PASTE_CHARS characters. */
function pasteWords() {
  let s = `${PASTE_HEAD}: the lines below are filler.\n`;
  for (let i = 0; s.length < PASTE_CHARS; i++) s += `line ${String(i).padStart(4, '0')} of a long paste`.padEnd(49, '.') + '\n';
  return s;
}

/* In the page `box` is the message box of: the box's place, the words it holds and its placeholder, and each button
   in the row under it, left to right (those whose middle is below the box's bottom, within 72 pixels of it), with its
   name, words, whether it is disabled, its place and its colours; the last of them is marked data-cx-foot-end, for a
   hover or a click. With `paste`, also whether that text shows in the page outside the box, and whether the page
   still says it is adding a paste (pastePending) or offers to show one in the box (pasteReady), as each page's
   attachment of a long paste does once it is added. */
function readFoot({ box, paste = '' }) {
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0;
  const b = [...document.querySelectorAll(box)].find(shown) || null;
  const field = !!b && (b.tagName === 'TEXTAREA' || b.tagName === 'INPUT');
  const boxText = !b ? '' : (field ? b.value : b.textContent).replace(/\s+/g, ' ').trim();
  const rect = (n) => { const x = n.getBoundingClientRect(); return { top: Math.round(x.top), bottom: Math.round(x.bottom), left: Math.round(x.left), right: Math.round(x.right) }; };
  const words = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  let placeholder = '';
  if (b) {
    placeholder = b.getAttribute('placeholder') || b.getAttribute('aria-placeholder') || b.getAttribute('data-placeholder') || '';
    const p = placeholder ? null : b.querySelector('[data-placeholder]');
    if (p) placeholder = p.getAttribute('data-placeholder') || '';
    for (const n of placeholder ? [] : [b, ...b.querySelectorAll('*')].slice(0, 12)) {
      const c = getComputedStyle(n, '::before').content;
      if (c && c !== 'none' && c !== 'normal' && c.length > 2) { placeholder = c.replace(/^"|"$/g, ''); break; }
    }
  }
  for (const n of document.querySelectorAll('[data-cx-foot-end]')) n.removeAttribute('data-cx-foot-end');
  const a = document.activeElement;
  const out = { box: b ? rect(b) : null, boxText, placeholder: words(placeholder), row: [], focus: a ? a.tagName : '',
    inBox: !!b && !!a && (a === b || b.contains(a)),
    focusName: a && a !== document.body ? words(a.getAttribute('aria-label') || a.getAttribute('title') || a.id || '').slice(0, 60) : '' };
  if (paste) {
    const page = words(document.body ? document.body.innerText : '');
    out.pasteShown = page.includes(paste) && !boxText.includes(paste);
    out.pastePending = page.includes('Adding pasted text');
    out.pasteReady = page.includes('Show in text field') && !out.pastePending;
  }
  if (!b) return out;
  const r = b.getBoundingClientRect();
  const row = [...document.querySelectorAll('button, [role="button"]')]
    .filter((n) => shown(n) && !n.closest('[role="menu"], [role="dialog"], [role="listbox"], [role="tooltip"]'))
    .map((n) => ({ n, x: n.getBoundingClientRect() }))
    .filter(({ x }) => x.top + x.height / 2 > r.bottom - 2 && x.top < r.bottom + 72)
    .sort((p, q) => p.x.left - q.x.left);
  out.row = row.map(({ n }) => {
    const s = getComputedStyle(n);
    const aria = n.getAttribute('aria-label') || '';
    const title = n.getAttribute('title') || '';
    const text = words(n.innerText).slice(0, 40);
    return { name: words(aria || title || text).slice(0, 60), aria, title, text, id: n.id || '', disabled: n.disabled === true || n.getAttribute('aria-disabled') === 'true',
      ...rect(n), bg: s.backgroundColor, color: s.color, state: n.getAttribute('data-state') || '' };
  });
  if (row.length) row[row.length - 1].n.setAttribute('data-cx-foot-end', '');
  return out;
}

/* In the page: how many times `words` show in the page's text outside the box `box`, and where each shows outside it:
   the element that holds them and up to three around it (tag, id and classes), its place and size, whether it takes
   room on the page (a copy only a screen reader reads takes none, or a pixel), and the role it is under. */
function findWords({ words, box }) {
  const flat = (s) => String(s || '').replace(/\s+/g, ' ');
  const page = flat(document.body ? document.body.innerText : '');
  const b = [...document.querySelectorAll(box)].find((n) => n.getClientRects().length > 0) || null;
  const inPart = !!b && b.tagName !== 'TEXTAREA' && b.tagName !== 'INPUT' && flat(b.textContent).includes(words);
  const where = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n && where.length < 6; n = walk.nextNode()) {
    const at = n.parentElement;
    if (!at || !flat(n.nodeValue).includes(words) || (b && b.contains(at))) continue;
    const names = [];
    for (let e = at; e && e !== document.body && names.length < 4; e = e.parentElement) {
      names.push(`${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${e.classList.length ? `.${[...e.classList].join('.')}` : ''}`);
    }
    const r = at.getBoundingClientRect();
    const under = at.closest('[role]');
    where.push({ path: names.join(' < '), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height),
      shown: at.getClientRects().length > 0 && r.width > 1 && r.height > 1 && getComputedStyle(at).visibility === 'visible',
      role: under ? under.getAttribute('role') : '' });
  }
  return { n: page.split(words).length - 1 - (inPart ? 1 : 0), where };
}

/* In the page: the words of each tooltip shown. */
function readTips() {
  const shown = (n) => !!n && n.getClientRects().length > 0 && n.getBoundingClientRect().width > 0;
  return [...document.querySelectorAll('[role="tooltip"], [data-radix-popper-content-wrapper], [class*="tooltip" i]')]
    .filter(shown).map((n) => (n.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean).filter((w, i, a) => a.indexOf(w) === i).slice(0, 6);
}

/* What a button is, by its name: stop, queue, steer or send, else its name in quotes; 'none' for no button. */
function kindOf(b) {
  if (!b) return 'none';
  const n = `${b.aria} ${b.title} ${b.text}`;
  if (/\b(stop|interrupt|cancel)\b/i.test(n)) return 'stop';
  if (/\bqueue\b/i.test(n)) return 'queue';
  if (/\bsteer\b/i.test(n)) return 'steer';
  if (/\b(send|submit)\b/i.test(n)) return 'send';
  return JSON.stringify(b.name);
}
/* A reading's row in brief: whether it has a stop button, what the button at its end is. */
const ends = (x) => {
  const row = (x && x.row) || [];
  return { stop: row.some((b) => kindOf(b) === 'stop'), end: kindOf(row[row.length - 1]) };
};
const sigOf = (x) => JSON.stringify(((x && x.row) || []).map((b) => [b.name, b.disabled]));
/* The readings in which where the keyboard is, in the message box or out of it, is held to Codex's own (`held`), each
   a moment after a click on the button at the row's end. After a click on the stop button Agent Tower's page puts the
   keyboard back in the message box (media/chat.js, the stop button's click), where Codex's own page leaves it on
   nothing: that one is read and noted, not held. */
const FOCUS = Object.freeze([
  ['running', 'once the message typed is sent with a click on the button at the row\'s end and its turn runs', true],
  ['queueAfter', 'once the words typed while the turn runs are queued with a click on it', true],
  ['steerAfter', 'once the words typed while the turn runs in steer mode go into it with a click on it', true],
  ['stopped', 'once the turn is stopped with a click on it and the row has no stop button', false],
]);

/* The readings of `side`'s page `f` (see the top of this file). t: cx-approval-typed's, with `asked`, the model's
   requests as it answered them; `reopen(ready)` opens the conversation on the page again and gives its frame once it
   shows the text `ready`. */
async function run(t, { f, side, box, typed, asked, reopen }) {
  const { page, until, prepared } = t;
  const model = prepared.model;
  const res = {};
  const foot = (fr = f) => fr.evaluate(readFoot, { box, paste: PASTE_HEAD }).catch((e) => ({ error: String(e.message), row: [] }));
  /* The row once it differs from `was` (within `ms`), with `also` true of it; else as it is then. */
  const changed = async (was, also = () => true, ms = 5000) => (await until(async () => { const x = await foot(); return sigOf(x) !== sigOf(was) && also(x) ? x : null; }, ms)) || foot();
  /* The tooltips the pointer on the button at the row's end brings: those shown then that were not before. */
  const hover = async () => {
    await foot();
    const was = await f.evaluate(readTips).catch(() => []);
    await f.hover('[data-cx-foot-end]', { timeout: 5000 }).catch(() => {});
    const fresh = async () => (await f.evaluate(readTips).catch(() => [])).filter((w) => !was.includes(w));
    const tips = (await until(async () => { const x = await fresh(); return x.length ? x : null; }, 1500)) || [];
    await f.hover(box, { timeout: 5000 }).catch(() => {});
    return tips;
  };
  /* A click on the button at the row's end, marked anew just before it; its name. */
  const clickEnd = async () => {
    const x = await foot();
    const b = x.row[x.row.length - 1] || null;
    await f.click('[data-cx-foot-end]', { timeout: 5000 }).catch(() => {});
    return b ? b.name : '';
  };
  const clear = async () => {
    await f.click(box, { timeout: 10000 }).catch(() => {});
    await page.keyboard.press('End');
    for (let i = 0; i < 80 && (await foot()).boxText !== ''; i++) await page.keyboard.press('Backspace');
  };
  const typeIn = async (words) => {
    await f.click(box, { timeout: 10000 }).catch(() => {});
    await page.keyboard.type(words, { delay: 2 });
    return (await until(async () => { const x = await foot(); return x.boxText === words ? x : null; }, 5000)) || foot();
  };
  /* The turn `r` sent with Enter, the model holding its answer: whether it reached the model, and the row then. */
  const start = async (r) => {
    t.round = r;
    const was = model.turns();
    model.hold();
    await typeIn(r.message);
    const before = await foot();
    await page.keyboard.press('Enter');
    const went = !!(await until(async () => { const x = await foot(); return x.boxText === '' && model.turns() > was ? true : null; }, 30000));
    return { went, row: went ? await changed(before, (x) => x.boxText === '') : await foot() };
  };
  /* What a click on the button at the row's end did with the words typed: what the box holds once it changes (within
     three seconds), whether the model's request was dropped or another sent (within three seconds), and whether the
     words show elsewhere in the page. */
  const seen = (words) => f.evaluate(findWords, { words, box }).catch(() => ({ n: 0, where: [] }));
  const clickTyped = async (words) => {
    const turnsWere = model.turns(), cutWere = model.dropped();
    const before = await seen(words);
    const name = await clickEnd();
    const after = (await until(async () => { const x = await foot(); return x.boxText !== words ? x : null; }, 3000)) || await foot();
    await until(() => (model.dropped() > cutWere || model.turns() > turnsWere ? true : null), 3000);
    /* A text box's words are not in the page's text; an editable part's are, while it shows (findWords). */
    const now = await seen(words);
    return { name, boxText: after.boxText, cut: model.dropped() > cutWere, asked: model.turns() - turnsWere, shown: now.n, where: now.where,
      shownBefore: before.n, whereBefore: before.where };
  };
  /* Once the model is let answer: with `words`, whether the words typed reached it (within twenty seconds); and the
     turn's end, when the row has no stop button (within fifteen). */
  const finish = async (from, words = true) => {
    model.release();
    const went = words && !!(await until(() => (asked.slice(from).some((x) => x.last.includes(typed)) ? true : null), 20000));
    await until(async () => { const x = await foot(); return !ends(x).stop ? x : null; }, 15000);
    return went;
  };
  /* Pictures of the page: idle, running, typed, attached and steer (see the top of this file). */
  const shoot = (when, expect) => {
    const o = { features: ['codex-busy-foot'], part: EDITOR, expect };
    if (side === 'official') {
      if (when === 'idle') return t.shot('cx-approval-typed-official-foot-idle', o);
      if (when === 'running') return t.shot('cx-approval-typed-official-foot-running', o);
      if (when === 'typed') return t.shot('cx-approval-typed-official-foot-typed', o);
      if (when === 'attached') return t.shot('cx-approval-typed-official-foot-attached', o);
      return t.shot('cx-approval-typed-official-foot-steer', o);
    }
    if (when === 'idle') return t.shot('cx-approval-typed-tower-foot-idle', o);
    if (when === 'running') return t.shot('cx-approval-typed-tower-foot-running', o);
    if (when === 'typed') return t.shot('cx-approval-typed-tower-foot-typed', o);
    if (when === 'attached') return t.shot('cx-approval-typed-tower-foot-attached', o);
    return t.shot('cx-approval-typed-tower-foot-steer', o);
  };
  const PAGE = side === 'official' ? 'Codex\'s own page' : 'Agent Tower\'s Codex page';
  try {
    /* send: the message typed and sent with the button at the row's end; then the turn's readings and its stop. */
    await clear();
    res.idle = await foot();
    t.round = TURNS.send;
    let from = asked.length;
    model.hold();
    res.idleTyped = await typeIn(TURNS.send.message);
    res.idleTypedTips = await hover();
    await shoot('idle', `${PAGE} with the short conversation and no turn running, the message "${TURNS.send.message}" typed in the box; the row of buttons under it with its send button at its end.`);
    const was = model.turns();
    res.sendClick = { name: await clickEnd() };
    res.sendClick.went = !!(await until(async () => { const x = await foot(); return x.boxText === '' && model.turns() > was ? true : null; }, 30000));
    if (res.sendClick.went) {
      res.running = await changed(res.idleTyped, (x) => x.boxText === '');
      await shoot('running', `${PAGE} with the short conversation, the message "${TURNS.send.message}" sent and its turn running, the model holding its answer; the box empty, the row of buttons under it.`);
      await typeIn(typed);
      res.typed = await changed(res.running, (x) => x.boxText === typed, 3000);
      res.typedTips = await hover();
      await shoot('typed', `${PAGE} with the short conversation, its turn running, the model holding its answer, "${typed}" typed in the box; the row of buttons under it.`);
      await clear();
      res.cleared = await changed(res.typed, (x) => x.boxText === '', 3000);
      const cutWas = model.dropped();
      res.stopClick = { name: await clickEnd() };
      res.stopNow = await foot();
      res.stopClick.cut = !!(await until(() => (model.dropped() > cutWas ? true : null), 3000));
      res.stopped = await changed(res.cleared, (x) => !ends(x).stop);
    }
    await finish(from, false);
    res.sendEnd = await foot();

    /* queue: the words typed and sent with the button at the row's end; then only the long paste in the box. */
    from = asked.length;
    const q = await start(TURNS.queue);
    res.queueWent = q.went;
    if (q.went) {
      await typeIn(typed);
      res.queueTyped = await changed(q.row, (x) => x.boxText === typed, 3000);
      res.queueClick = await clickTyped(typed);
      res.queueAfter = await foot();
      await t.call('await vscode.env.clipboard.writeText(arg); return true;', pasteWords()).catch(() => false);
      await f.click(box, { timeout: 10000 }).catch(() => {});
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+V' : 'Control+V');
      /* Read once the attachment is added: while it is being added Codex's own page does not count it yet. */
      res.attached = (await until(async () => { const x = await foot(); return x.boxText === '' && x.pasteShown && x.pasteReady ? x : null; }, 8000)) || await foot();
      res.attachedTips = await hover();
      await shoot('attached', `${PAGE} with the short conversation, its turn running, the model holding its answer, a paste of ${PASTE_CHARS} characters starting "${PASTE_HEAD}" kept as an attachment over the box, no words in the box; the row of buttons under it.`);
      /* The attachment is taken off with its Remove, or Backspace in the empty box where it has none. */
      res.attachRemove = await f.evaluate(() => {
        const b = [...document.querySelectorAll('button, [role="button"]')].find((n) => /^Remove\b/i.test(n.getAttribute('aria-label') || n.getAttribute('title') || ''));
        if (b) b.click();
        return b ? b.getAttribute('aria-label') || b.getAttribute('title') : '';
      }).catch(() => '');
      if (!res.attachRemove) { await f.click(box, { timeout: 10000 }).catch(() => {}); await page.keyboard.press('Backspace'); }
      res.attachGone = !!(await until(async () => { const x = await foot(); return !x.pasteShown ? true : null; }, 5000));
      res.queueHeld = await foot();
    }
    res.queueWords = await finish(from);
    if (q.went) res.queueEnd = await foot();

    /* steer: both settings at steer and the conversation opened again; the words typed and sent with the button. */
    /* Opened again once it shows the queue turn's last words: a page shows the end of a long conversation, not its first
       message. */
    res.steerSet = await followUp(t, 'steer');
    f = await reopen(TURNS.queue.done);
    res.reopened = !!f;
    if (f) {
      from = asked.length;
      const s = await start(TURNS.steer);
      res.steerWent = s.went;
      if (s.went) {
        res.steerRunning = s.row;
        await typeIn(typed);
        res.steerTyped = await changed(s.row, (x) => x.boxText === typed, 3000);
        res.steerTypedTips = await hover();
        await shoot('steer', `${PAGE} with the short conversation, messages sent while a turn runs set to join it (steer), its turn running, the model holding its answer, "${typed}" typed in the box; the row of buttons under it.`);
        res.steerClick = await clickTyped(typed);
        res.steerAfter = await foot();
      }
      res.steerWords = await finish(from);
      if (s.went) res.steerEnd = await foot();
    }
  } finally {
    model.release();
    t.round = null;
    res.unset = await followUp(t, null);
  }
  return { readings: res, frame: f };
}

/* Agent Tower's agentTower.chat.codex.followUpQueueMode through the configuration API and Codex's chatgpt.followUpQueueMode
   in the window's settings file (`t.user`), which VS Code reads again once it changes; `mode` null takes both away.
   Whether both read back as set, within fifteen seconds. */
async function followUp(t, mode) {
  await t.call('for (const [k, v] of Object.entries(arg)) await vscode.workspace.getConfiguration().update(k, v === null ? undefined : v, vscode.ConfigurationTarget.Global); return true;',
    { 'agentTower.chat.codex.followUpQueueMode': mode }).catch(() => false);
  const file = t.user ? path.join(t.user, 'User', 'settings.json') : '';
  if (file) {
    await t.until(() => {
      try {
        const s = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
        if (mode === null) delete s[FOLLOW_KEY]; else s[FOLLOW_KEY] = mode;
        fs.writeFileSync(file, `${JSON.stringify(s, null, 2)}\n`);
        return true;
      } catch (_) { return false; }
    }, 5000, 200);
  }
  const read = () => t.call('return [vscode.workspace.getConfiguration("chatgpt").get("followUpQueueMode"), vscode.workspace.getConfiguration("agentTower.chat").inspect("codex.followUpQueueMode").globalValue];').catch(() => []);
  const both = await t.until(async () => { const r = await read(); return (mode === null ? r[1] == null && r[0] !== 'steer' : r[1] === mode && r[0] === mode) ? r : null; }, 15000, 300);
  return { file: !!file, read: both || await read(), ok: !!both };
}

/* Where the keyboard is in a reading, in brief. */
const keyboard = (x) => (!x ? null : { focus: x.focus, inBox: x.inBox, name: x.focusName || '' });

/* Agent Tower's page held to Codex's own (see the top of this file); `check` is the run's. */
function compareFoot(check, o, w) {
  if (!check(!!o && !!w, `${STEP}: foot: both pages were read`, { official: !!o, tower: !!w })) return;
  for (const [key, how] of STATES) {
    const p = o[key], q = w[key];
    if (!p) { console.log(`  note  ${STEP}: foot: Codex's own page was not read ${how}`); continue; }
    if (!check(!!q, `${STEP}: foot: Agent Tower's page is read ${how}`, { official: p })) continue;
    if (key === 'attached' && (p.boxText !== '' || !p.pasteShown)) { console.log(`  note  ${STEP}: foot: on Codex's own page the paste did not become an attachment: ${JSON.stringify(p.boxText.slice(0, 80))}`); continue; }
    const x = ends(p), y = ends(q);
    check(y.stop === x.stop, `${STEP}: foot: ${how}: the row under the box ${x.stop ? 'has a stop button' : 'has no stop button'}, as on Codex's own page`, { official: p.row, tower: q.row });
    check(y.end === x.end, `${STEP}: foot: ${how}: and the button at its end is ${x.end}, as on Codex's own page`, { official: p.row, tower: q.row });
  }
  for (const [key, how, held] of FOCUS) {
    const p = o[key], q = w[key];
    if (!p || typeof p.inBox !== 'boolean') { console.log(`  note  ${STEP}: foot: Codex's own page was not read ${how}`); continue; }
    const where = (x) => (!x ? 'not read' : x.inBox ? 'in the message box' : `out of the message box (${x.focus})`);
    if (!held) { console.log(`  note  ${STEP}: foot: ${how}, the keyboard is ${where(p)} on Codex's own page, ${where(q)} on Agent Tower's (not held)`); continue; }
    check(!!q && q.inBox === p.inBox, `${STEP}: foot: ${how}, the keyboard is ${where(p)}, as on Codex's own page`, { official: keyboard(p), tower: keyboard(q) });
  }
  const fate = (c) => (!c ? 'not clicked' : c.cut ? 'stops the turn' : 'leaves the turn going on');
  if (o.stopClick) check(fate(w.stopClick) === fate(o.stopClick), `${STEP}: foot: a click on the button at the row's end, the turn running and the box empty, ${fate(o.stopClick)}, as on Codex's own page`, { official: o.stopClick, tower: w.stopClick || null });
  if (o.sendClick) check(!!w.sendClick && w.sendClick.went === o.sendClick.went, `${STEP}: foot: a click on it with the message typed and no turn running ${o.sendClick.went ? 'sends the message' : 'does not send it'}, as on Codex's own page`, { official: o.sendClick, tower: w.sendClick || null });
  const did = (c, went) => (!c ? 'not clicked' : `${c.cut ? 'stops the turn' : c.asked ? 'asks the model again at once' : 'leaves the request waiting'}, the box ${c.boxText === '' ? 'emptied' : 'keeping the words'}, the words ${c.shown > 0 ? 'shown in the page' : 'not shown'}, ${went ? 'reaching the model before the turn is over' : 'not reaching the model'}`);
  if (o.queueClick) check(did(w.queueClick, w.queueWords) === did(o.queueClick, o.queueWords), `${STEP}: foot: a click on it with words typed, the turn running, ${did(o.queueClick, o.queueWords)}, as on Codex's own page`, { official: o.queueClick, tower: w.queueClick || null });
  if (o.steerClick) check(did(w.steerClick, w.steerWords) === did(o.steerClick, o.steerWords), `${STEP}: foot: in steer mode a click on it with words typed, the turn running, ${did(o.steerClick, o.steerWords)}, as on Codex's own page`, { official: o.steerClick, tower: w.steerClick || null });
}

/* The readings in brief, for the run's notes. */
function notes(side, res) {
  const said = (x) => (!x ? 'not read' : `row [${(x.row || []).map((b) => `${b.name}${b.disabled ? ' (disabled)' : ''}`).join(', ')}]${x.placeholder ? `, placeholder "${x.placeholder}"` : ''}${x.boxText ? `, box "${x.boxText.slice(0, 40)}"` : ''}`
    + `${x.pasteShown ? `, the paste ${x.pasteReady ? 'added' : x.pastePending ? 'being added' : 'shown'}` : ''}`);
  for (const [key, how] of STATES) console.log(`  note  ${STEP} ${side} foot ${key} (${how}): ${said(res[key])}`);
  for (const k of ['idleTypedTips', 'typedTips', 'attachedTips', 'steerTypedTips']) if (res[k]) console.log(`  note  ${STEP} ${side} foot ${k}: ${JSON.stringify(res[k])}`);
  for (const k of ['sendClick', 'stopClick', 'queueClick', 'steerClick']) if (res[k]) console.log(`  note  ${STEP} ${side} foot ${k}: ${JSON.stringify(res[k])}`);
  for (const k of ['idleTyped', 'running', 'cleared', 'stopNow', 'stopped', 'sendEnd', 'queueTyped', 'queueAfter', 'queueHeld', 'queueEnd', 'steerTyped', 'steerAfter', 'steerEnd']) {
    if (res[k]) console.log(`  note  ${STEP} ${side} foot keyboard ${k}: ${JSON.stringify(keyboard(res[k]))}`);
  }
  console.log(`  note  ${STEP} ${side} foot: words reached the model: queue ${res.queueWords}, steer ${res.steerWords}; opened again for steer ${res.reopened}; attachment removed by ${JSON.stringify(res.attachRemove || '')}, gone ${res.attachGone}; settings ${JSON.stringify(res.steerSet)} then ${JSON.stringify(res.unset)}`);
}

module.exports = { run, compare: compareFoot, notes, readFoot, findWords, kindOf, ends, TURNS, STATES, FOCUS, PASTE_HEAD, pasteWords };
