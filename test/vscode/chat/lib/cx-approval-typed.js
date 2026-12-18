// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-approval-typed, for test/vscode/chat/run.js: where the keyboard goes when a command's approval comes in while the
 * user types in the message box, and what Enter does then, on Codex's own page and on Agent Tower's Codex page. In the
 * window lib/cx-compare.js prepares (Codex's own extension beside Agent Tower, both on the codex program that extension
 * carries and on one CODEX_HOME, a stand-in for the model), the short conversation of test/vscode/chat/compare/jumps.js
 * is opened in each page, Codex's own first, and there:
 *   a message (MESSAGE) is sent from the box with Enter while the model stand-in holds its answer back; words (TYPED)
 *   are typed into the box; the model is let answer with a command that asks to run outside the sandbox; once its
 *   approval shows, where the keyboard is and what the box holds are read; Enter is pressed, and what came of it is
 *   read: the approval answered (the model given the command's output) and whether the words stayed in the box or went
 *   from it into the page or to the model.
 * A request still waiting after that is allowed from its card, so that each turn ends. Each page's readings go to
 * <out>/cx-approval-typed/<side>.json and are logged as notes, with a picture of each page as its approval shows and
 * after Enter. The checks: each page showed the approval with the words typed in its box; Agent Tower's page puts the
 * keyboard where Codex's own does (its Allow once or its box), keeps the words where Codex's does, and its Enter
 * answers the approval or not as Codex's does. A run takes the step only when its steps name it, as it installs Codex's
 * own extension from the marketplace.
 */
const fs = require('fs');
const path = require('path');
const compare = require('./cx-compare');
const { callFor, escalated, outputsIn } = require('./cx-jumps-compare');

const STEP = 'cx-approval-typed';
const EDITOR = '#workbench\\.parts\\.editor';
const MESSAGE = 'Approval check: run the command that asks first';
/* No digit, which would answer a request from the box on Agent Tower's page. */
const TYPED = 'and then tell me what it printed';
const DONE = 'Approval check done.';
const COMMAND = 'echo approval-check';
/* Each page's message box: Codex's own composer is an editable part, Agent Tower's a text box. */
const BOX = { official: '[contenteditable="true"], textarea', tower: '#input' };

const PAGES = { official: 'Codex\'s own page', tower: 'Agent Tower\'s Codex page' };

const wanted = (picked) => !!picked && picked.has(STEP);

/* In the page: where the keyboard is, what the box holds (shown, or hidden while the approval takes its place), whether
   an approval waits with its Allow once shown, and how many times the words typed show in the page but the box. */
function readSide({ box, typed }) {
  const shown = (n) => !!n && n.getClientRects().length > 0;
  const all = [...document.querySelectorAll(box)];
  const b = all.find(shown) || all[0] || null;
  const field = !!b && (b.tagName === 'TEXTAREA' || b.tagName === 'INPUT');
  const textOf = (n) => (!n ? '' : n.tagName === 'TEXTAREA' || n.tagName === 'INPUT' ? n.value : n.textContent).replace(/\s+/g, ' ').trim();
  const a = document.activeElement;
  const allow = [...document.querySelectorAll('button')].filter((x) => shown(x) && /^Allow once\b/.test(x.innerText.trim()));
  const describe = (n) => (!n || n === document.body ? (n ? { tag: 'BODY' } : null) : { tag: n.tagName, role: n.getAttribute('role') || '',
    label: n.getAttribute('aria-label') || '', text: (n.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    editable: n.isContentEditable === true || n.tagName === 'TEXTAREA' || n.tagName === 'INPUT' });
  const page = (document.body ? document.body.innerText : '').replace(/\s+/g, ' ');
  const inBox = textOf(b);
  /* A text box's words are not in the page's text; an editable part's are, while it shows. */
  const elsewhere = page.split(typed).length - 1 - (!field && shown(b) && inBox.includes(typed) ? 1 : 0);
  return { has: document.hasFocus(), focus: describe(a), onAllow: allow.some((x) => x === a || x.contains(a)),
    inBox: !!b && (a === b || b.contains(a)), boxShown: shown(b), boxText: inBox, asking: allow.length > 0, elsewhere };
}

/* t: { page, call, check, shot, until, sleep, out, prepared } */
async function run(t) {
  const { page, check, shot, until, out, prepared } = t;
  if (!prepared) {
    console.log(`  note  ${STEP} is taken only when AGENT_TOWER_CHAT_UI_STEPS names it, since it installs ${compare.official()} from the marketplace`);
    return;
  }
  const keep = path.join(out, STEP);
  fs.mkdirSync(keep, { recursive: true });
  const short = prepared.cases.find((c) => c.key === 'jumps/short');
  if (!check(!!short, `${STEP}: the short conversation of compare/jumps.js is written for both pages`, prepared.cases.map((c) => c.key))) return;
  const installed = await t.call('const e = vscode.extensions.getExtension("openai.chatgpt"); return e ? e.packageJSON.version : "";').catch(() => '');
  if (!check(!!installed, `${STEP}: Codex's own extension is installed beside Agent Tower (${compare.official()})`, installed)) return;
  console.log(`  note  ${STEP}: Codex's own extension ${installed}`);
  /* The model's answers, and what each request it was sent carried: the message, the words typed, a command's output. */
  const asked = [];
  const replyWas = prepared.model.state.reply;
  prepared.model.state.reply = (body) => {
    let tools = false;
    try { tools = (JSON.parse(body).tools || []).length > 0; } catch (_) { tools = false; }
    const outputs = outputsIn(body);
    asked.push({ side: t.side, tools, outputs, message: body.includes(MESSAGE), typed: body.includes(TYPED) });
    if (!tools) return 'Done.';
    if (outputs > 0) return DONE;
    if (body.includes(MESSAGE) && !body.includes(TYPED)) return { items: [{ type: 'function_call', call_id: `call_${asked.length}`, ...escalated(callFor(body, COMMAND)) }] };
    return 'Done.';
  };
  /* A picture of `side`'s page as its approval shows (`asked`) or after Enter (`enter`). */
  const snap = (side, when, expect) => {
    const o = { features: ['codex-approval-focus'], part: EDITOR, expect };
    if (side === 'official') return when === 'asked' ? shot('cx-approval-typed-official-asked', o) : shot('cx-approval-typed-official-enter', o);
    return when === 'asked' ? shot('cx-approval-typed-tower-asked', o) : shot('cx-approval-typed-tower-enter', o);
  };
  const got = {};
  try {
    for (const side of ['official', 'tower']) {
      t.side = side;
      const f = side === 'official' ? await compare.openOfficial(t, short.officialId, short.ready) : await compare.openTower(t, short.towerId, short.ready);
      if (!check(!!f, `${STEP}: ${side}: the short conversation opens`)) continue;
      const read = () => f.evaluate(readSide, { box: BOX[side], typed: TYPED }).catch((e) => ({ error: String(e.message) }));
      const from = asked.length;
      const turnsWere = prepared.model.turns();
      /* The message goes with Enter while the model holds its answer back. */
      prepared.model.hold();
      await f.click(BOX[side], { timeout: 10000 }).catch(() => {});
      await page.keyboard.type(MESSAGE, { delay: 2 });
      await page.keyboard.press('Enter');
      const went = await until(async () => { const r = await read(); return r.boxText === '' && prepared.model.turns() > turnsWere ? r : null; }, 30000) || await read();
      check(went.boxText === '' && prepared.model.turns() > turnsWere, `${STEP}: ${side}: the message goes from the box with Enter and reaches the model`, { page: went, requests: prepared.model.turns() - turnsWere });
      /* The user types the next words into the box while the turn waits. */
      await f.click(BOX[side], { timeout: 10000 }).catch(() => {});
      await page.keyboard.type(TYPED, { delay: 2 });
      const typing = await until(async () => { const r = await read(); return r.inBox && r.boxText === TYPED ? r : null; }, 10000) || await read();
      check(typing.inBox && typing.boxText === TYPED && !typing.asking, `${STEP}: ${side}: the words are typed in the box, the keyboard in it, before the approval comes`, typing);
      /* The model answers with the command that asks; once its approval shows, the keyboard is waited for on its Allow
         once for three seconds, and where it is then is read. */
      prepared.model.release();
      const came = await until(async () => { const r = await read(); return r.asking ? r : null; }, 30000);
      if (!check(!!came, `${STEP}: ${side}: the command's approval shows with its Allow once`, await read())) continue;
      const moved = await until(async () => { const r = await read(); return r.onAllow ? r : null; }, 3000);
      const at = moved || await read();
      await compare.dismissDialogs(page);
      await snap(side, 'asked', `${PAGES[side]} with the short conversation: the message "${MESSAGE}" sent, and the approval of the command "${COMMAND}" waiting with Allow once; the words "${TYPED}" typed after it, in the message box or kept from it.`);
      /* Enter, then what came of it: the approval answered (the model sent the command's output), the words gone from the
         box into the page or to the model. */
      const answered = () => asked.slice(from).some((x) => x.outputs > 0);
      const sentWords = () => asked.slice(from).some((x) => x.typed);
      await page.keyboard.press('Enter');
      /* Whatever came of it within ten seconds: the approval put away or answered, the words sent, or the box or the page
         holding them otherwise than as the approval showed; then, once the card is gone, the model's request with the
         command's output is waited for. */
      const changed = (r) => answered() || sentWords() || !r.asking || r.boxText !== at.boxText || r.elsewhere !== at.elsewhere || r.boxShown !== at.boxShown;
      let after = await until(async () => { const r = await read(); return changed(r) ? r : null; }, 10000) || await read();
      if (!after.asking) { await until(() => (answered() ? true : null), 10000); after = await read(); }
      const result = { at, after, answered: answered(), sentWords: sentWords() };
      await snap(side, 'enter', `${PAGES[side]} with the short conversation, after Enter was pressed with the approval of "${COMMAND}" waiting and "${TYPED}" typed: either the approval answered and the command run, or the words sent as a message with the approval still waiting.`);
      /* A request still waiting is allowed from its card, and the turn is let end. */
      await f.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.getClientRects().length && /^Allow once\b/.test(x.innerText.trim())); if (b) b.click(); return !!b; }).catch(() => false);
      await until(() => f.evaluate((w) => (document.body.innerText.includes(w) ? true : null), DONE).catch(() => null), 30000);
      /* What the box holds once the turn has ended: the words typed kept, or gone. */
      result.end = await until(async () => { const r = await read(); return r.boxShown ? r : null; }, 10000) || await read();
      result.model = asked.slice(from);
      got[side] = result;
      fs.writeFileSync(path.join(keep, `${side}.json`), JSON.stringify(result, null, 2));
      console.log(`  note  ${STEP} ${side}: as the approval showed the keyboard was ${at.onAllow ? 'on its Allow once' : at.inBox ? 'in the box' : JSON.stringify(at.focus)}, `
        + `the box holding ${JSON.stringify(at.boxText)}${at.boxShown ? '' : ' (the box not shown)'}; after Enter the approval was ${result.answered ? 'answered' : 'not answered'}, `
        + `the words ${result.sentWords ? 'sent to the model' : after.elsewhere > 0 ? 'shown outside the box' : after.boxText === TYPED ? 'still in the box' : `gone from the box (it holds ${JSON.stringify(after.boxText)})`}; `
        + `once the turn ended the box ${result.end.boxShown ? '' : '(not shown) '}held ${JSON.stringify(result.end.boxText)}`);
      await compare.close(t);
    }
    const o = got.official, w = got.tower;
    if (check(!!o && !!w, `${STEP}: both pages were read`, Object.keys(got))) {
      const where = (r) => (r.at.onAllow ? 'allow' : r.at.inBox ? 'box' : 'other');
      const words = (r) => (r.sentWords ? 'sent' : r.after.elsewhere > 0 ? 'shown' : r.end.boxText === TYPED ? 'kept' : 'gone');
      check(where(w) === where(o), `${STEP}: as the approval comes in while the user types, Agent Tower's page puts the keyboard where Codex's own does (${where(o)})`, { official: o.at, tower: w.at });
      check(w.answered === o.answered, `${STEP}: and Enter then ${o.answered ? 'answers' : 'does not answer'} the approval, as on Codex's own page`, { official: o.answered, tower: w.answered });
      check(words(w) === words(o), `${STEP}: and the words typed end where they do on Codex's own page (${words(o)})`,
        { official: { after: o.after, end: o.end, sent: o.sentWords }, tower: { after: w.after, end: w.end, sent: w.sentWords } });
    }
  } finally {
    prepared.model.release();
    prepared.model.state.reply = replyWas;
    await compare.close(t);
  }
}

module.exports = { run, wanted, readSide, STEP, MESSAGE, TYPED };
