// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An Antigravity conversation as a supervisor, for test/vscode/chat/run.js: an Antigravity conversation on the stand-in
 * agy (lib/agy.js), "text Antigravity lead" as agy names it, leads "Docs pass", an OpenCode conversation on the fake
 * backend whose plan has a row in progress, in the supervisors' table as the Supervisor panel writes it. Then:
 *   - Agent Tower lists the lead with steward true, under its own source, antigravity;
 *   - the Supervisor panel draws the lead's icon as the supervisor's gold A edged in black on Antigravity's magenta
 *     square (chat/src/host/logo.js tabDrawings stewardStopped), not a grey letter;
 *   - Docs pass's plan bar ends with the supervisor's label, "Supervisor: text Antigravity lead", its words in
 *     Antigravity's magenta (palette.css --palette-antigravity-icon, shared/page/plan-bar.js LEAD_COLOR).
 * The table is emptied, and the channel and the tabs are put back.
 */
const fs = require('fs');
const path = require('path');
const agy = require('./agy');

const EDITOR = '#workbench\\.parts\\.editor';
const PANEL = '#workbench\\.parts\\.panel';
const LEAD = 'text Antigravity lead';
const DOCS = 'Docs pass';
const MAGENTA = '#E25FCF';
const GOLD = '#FFC83D';
const GREY = '#808080';

/* In the Supervisor panel's page: each supervisor's icon there, as its drawing. */
function readPanel() {
  return { icons: [...document.querySelectorAll('.steward')].map((s) => s.innerHTML), text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 2000) };
}
/* In a chat page: its plan bar's supervisor label, and the colour Antigravity's icon variable gives. */
function readLabel() {
  const bar = document.querySelector('[data-agent-tower-plan-bar]');
  const sup = bar && bar.querySelector('.apb-sup');
  const words = sup && sup.querySelector('.apb-text');
  const probe = document.createElement('span');
  probe.style.color = 'var(--palette-antigravity-icon)';
  document.body.appendChild(probe);
  const want = getComputedStyle(probe).color;
  probe.remove();
  return sup && words ? { text: words.textContent, kind: sup.getAttribute('data-lead'), color: getComputedStyle(words).color, want } : { want, bar: !!bar };
}

/* t: { page, call, ext, check, shot, until, sleep, root } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep, root } = t;
  const k = agy.kit(t);
  const was = await k.was();
  const made = [];
  let tabled = false;
  try {
    await call(agy.LISTEN);
    await k.channel({ FAKE_AGY_LOG: path.join(root, 'antigravity-supervisor.jsonl') });
    // SV1. The two conversations.
    const o = await k.open();
    if (o.id) made.push(o.id);
    if (!check(!!o.f, 'antigravity supervisor: New Antigravity Conversation opens a page', o.id)) return;
    await k.send(o.f, LEAD);
    const named = await until(async () => { const c = await agy.listed(call, o.id); return c && c.title === LEAD ? c : null; }, 30000, 300);
    if (!check(!!named && named.sourceId === 'antigravity', `antigravity supervisor: Agent Tower lists the conversation "${LEAD}" under the source antigravity`, named || await agy.listed(call, o.id))) return;
    const known = ((await k.tabs()) || []).map((x) => x.id);
    await call('return vscode.commands.executeCommand("agentTower.chat.newOpenCodeConversation");');
    const docsId = await until(async () => { const x = ((await k.tabs()) || []).find((y) => y.active && !known.includes(y.id)); return x ? x.id : null; }, 30000);
    if (docsId) made.push(docsId);
    const df = docsId ? await until(() => k.pageOf(docsId), 30000) : null;
    if (!check(!!df, 'antigravity supervisor: a new OpenCode conversation opens a page', docsId)) return;
    await df.fill('#input', 'Reply with only the word ready.');
    await df.press('#input', 'Enter');
    await until(() => df.evaluate(() => document.body.dataset.status === 'idle' && !!document.querySelector('#log .msg.reply') || null), 30000, 300);
    await ext('return api.test.rename(arg.id, arg.title);', { id: docsId, title: DOCS });
    const docs = await until(async () => { const c = await agy.listed(call, docsId); return c && c.title === DOCS ? c : null; }, 15000, 300);
    if (!check(!!docs, `antigravity supervisor: Agent Tower lists the OpenCode conversation as "${DOCS}"`, docs)) return;
    const plans = await ext('return api.test.plan().dir;');
    const plan = path.join(plans, `${docsId}.json`);
    fs.mkdirSync(plans, { recursive: true });
    fs.writeFileSync(plan, JSON.stringify({ format: 1, nodes: [{ title: 'Write the docs', state: 'doing' }] }));

    // SV2. The table makes the Antigravity conversation Docs pass's lead.
    const leadKey = `antigravity:${o.id}`;
    await agy.lead(call, { key: leadKey, title: LEAD }, [{ key: `${docs.sourceId}:${docsId}`, name: DOCS, plan }]);
    tabled = true;
    const steward = await until(async () => { const c = await agy.listed(call, o.id); return c && c.steward ? c : null; }, 40000, 500);
    check(!!steward, 'antigravity supervisor: once the table names it, Agent Tower lists the Antigravity conversation with steward true', steward || await agy.listed(call, o.id));

    // SV3. The Supervisor panel's icon.
    await call('await vscode.commands.executeCommand("agentTower.supervisor.focus"); return true;').catch(() => {});
    const panel = await until(async () => {
      for (const fr of page.frames()) {
        try { const r = await fr.evaluate(readPanel); if (r.icons.some((x) => x.includes(MAGENTA))) return { fr, r }; } catch (_) { /* not that frame */ }
      }
      return null;
    }, 30000, 500);
    const icon = panel ? panel.r.icons.find((x) => x.includes(MAGENTA)) : '';
    check(!!icon && icon.includes(GOLD) && !icon.toUpperCase().includes(GREY), 'antigravity supervisor: the Supervisor panel draws the lead\'s icon as the gold A on Antigravity\'s magenta, not a grey letter',
      panel ? panel.r : 'no Supervisor panel page with a magenta icon');
    await page.mouse.move(2, 300);
    await shot('antigravity-supervisor-01-panel', { on: page, part: PANEL, features: ['antigravity-supervisor'],
      expect: `The bottom panel shows the Supervisor tab for the conversation in front, "${DOCS}": "Led by ${LEAD}" near its top, and in the list under an Antigravity group the row "${LEAD}" with its icon, a magenta square holding a gold A edged in black inside a gold frame, and "a supervisor" after it. Not: a grey circle with a letter, an orange, green or blue square for the lead, or the icon missing.` });
    await call('await vscode.commands.executeCommand("workbench.action.closePanel"); return true;').catch(() => {});

    // SV4. Docs pass's plan bar names its lead in Antigravity's magenta.
    const label = await until(async () => { const r = await df.evaluate(readLabel).catch(() => null); return r && r.text ? r : null; }, 30000, 500);
    const l = label || await df.evaluate(readLabel).catch(() => null);
    check(!!label && label.text === `Supervisor: ${LEAD}` && label.kind === 'antigravity' && label.color === label.want,
      'antigravity supervisor: Docs pass\'s plan bar ends with "Supervisor: <lead>" in Antigravity\'s magenta', l);
    await page.mouse.move(2, 450);
    await shot('antigravity-supervisor-02-plan-bar', { on: page, part: EDITOR, features: ['antigravity-supervisor'],
      expect: `The OpenCode conversation "${DOCS}" in a dark theme, its plan bar over the message box, folded to "Plan" and a count of 1, and at its right end a compass and "Supervisor: ${LEAD}" in magenta on a faint magenta fill. Not: the label in orange, green or blue, or cut off.` });
    void sleep;
  } finally {
    if (tabled) await agy.unlead(call).catch(() => {});
    for (const id of made) await k.close(id);
    await call(agy.UNLISTEN).catch(() => {});
    await k.putBack(was).catch(() => {});
  }
}

module.exports = { run };
