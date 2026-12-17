// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a screen reader calls an open request's card on Claude Code and OpenCode pages, as the Claude Code panel's new
 * look groups its card over the message box (chat/media/claude-card-groups.js), for test/vscode/chat/run.js, read from
 * the accessibility tree Chromium builds for the page (the DevTools protocol's Accessibility domain), which is what a
 * screen reader is given:
 * - an Edit's card is a group "Waiting for permission" holding its fold button, then a group "Details of the request"
 *   with the card's question in it and the group "Proposed change" with the lines of the change, then the answers,
 *   outside the details; the same in a dark and a light theme; the card's title still right inside its edge, the
 *   details group taking no room; folded, the details group holds only the question's words;
 * - a plan's card is a group "Waiting for your review" with its details group, a question's card a group "Waiting for
 *   your answer" with none;
 * - once every one is answered, no group of either name is left;
 * - on an OpenCode page, the card of a made-up edit's request the same way, and a question's card the group "Waiting
 *   for your answer".
 * On the stand-in claude program (helper/stand-in-turns/claude-card-groups.js). The theme and the tabs are put back.
 */
const path = require('path');
const C = require('./t2-cards');
const vm = require(path.join(__dirname, '..', '..', '..', '..', 'chat', 'src', 'ui', 'view-model.js'));
const { pointerAway } = require('./pointer-away');

const MESSAGE = '[turn:claude-card-groups] Count the items.';
const DARK = 'Default Dark Modern';
const LIGHT = 'Default Light Modern';
const WAITING = 'Waiting for permission';
const REVIEW = 'Waiting for your review';
const ANSWER = 'Waiting for your answer';
const DETAILS = 'Details of the request';
const CARD = '#log .permission:not(.settled)';
/* A Claude Code question's card waits over the message box, out of the log (chat.js dockAsk). */
const QUESTION = '.question:not(.settled)';

/* The accessibility tree Chromium gives the first element `sel` of frame `f` in `page`: its nodes a screen reader is
   given, [{ role, name, kids }], with the nodes Chromium leaves out (and generic ones) replaced by their children;
   null when there is no such element. */
async function axOf(page, f, sel) {
  let s = null;
  for (let x = f; x && !s; x = x.parentFrame()) {
    try { s = await page.context().newCDPSession(x); } catch (_) { s = null; }
  }
  if (!s) return null;
  try {
    await s.send('DOM.enable');
    await s.send('Accessibility.enable');
    await s.send('Page.enable');
    const { frameTree } = await s.send('Page.getFrameTree');
    const frames = [];
    const flat = (t) => { frames.push(t.frame); for (const c of t.childFrames || []) flat(c); };
    flat(frameTree);
    for (const fr of frames) {
      const { executionContextId } = await s.send('Page.createIsolatedWorld', { frameId: fr.id, worldName: 'card-groups' });
      const r = await s.send('Runtime.evaluate', { expression: `document.querySelector(${JSON.stringify(sel)})`, contextId: executionContextId });
      if (!r.result || !r.result.objectId) continue;
      const { node } = await s.send('DOM.describeNode', { objectId: r.result.objectId });
      const { nodes } = await s.send('Accessibility.getFullAXTree', { frameId: fr.id });
      const by = new Map(nodes.map((n) => [n.nodeId, n]));
      const root = nodes.find((n) => n.backendDOMNodeId === node.backendNodeId);
      if (!root) return [];
      const left = new Set(['generic', 'none', 'InlineTextBox', 'LineBreak']);
      const build = (n) => {
        const kids = (n.childIds || []).map((id) => by.get(id)).filter(Boolean).flatMap(build);
        const role = n.role && n.role.value;
        return n.ignored || left.has(role) ? kids : [{ role, name: String((n.name && n.name.value) || ''), kids }];
      };
      return build(root);
    }
    return null;
  } finally {
    await s.detach().catch(() => {});
  }
}

/* Every node of `nodes` and under them that `pred` holds for. */
function all(nodes, pred, out = []) {
  for (const n of nodes || []) { if (pred(n)) out.push(n); all(n.kids, pred, out); }
  return out;
}
const isGroup = (name) => (n) => n.role === 'group' && n.name === name;
/* The words of the text under `node`, run together. */
const words = (node) => all([node], (n) => n.role === 'StaticText').map((n) => n.name).join(' ').replace(/\s+/g, ' ').trim();
/* A tree as indented lines, for a failed check's details. */
const lines = (nodes, depth = 0) => (nodes || []).flatMap((n) => [`${'  '.repeat(depth)}${n.role}${n.name ? ` "${n.name.slice(0, 60)}"` : ''}`, ...(n.role === 'StaticText' ? [] : lines(n.kids, depth + 1))]).slice(0, 80);

/* What the tree of card `tree` says: its group and name, the details group, the nodes before and after it. */
function parts(tree) {
  const card = tree && tree.length === 1 ? tree[0] : null;
  const kids = card ? card.kids : [];
  const at = kids.findIndex(isGroup(DETAILS));
  return { card, details: at >= 0 ? kids[at] : null, before: at >= 0 ? kids.slice(0, at) : kids, after: at >= 0 ? kids.slice(at + 1) : [] };
}

/* In the page: the open card's details group, its size, and where the title is in the card ({ dx, dy }) against the
   card's padding and edge ({ px, py }); whether the theme is light. */
function readLayout(sel) {
  const c = document.querySelector(sel);
  if (!c) return null;
  const g = c.querySelector(':scope > .perm-details');
  const t = c.querySelector(':scope > .perm-title');
  const r = c.getBoundingClientRect();
  const h = t.getBoundingClientRect();
  const s = getComputedStyle(c);
  const gr = g ? g.getBoundingClientRect() : null;
  return { group: gr && { width: gr.width, height: gr.height, after: g.previousElementSibling === t }, dx: h.left - r.left, dy: h.top - r.top,
    px: parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth), py: parseFloat(s.paddingTop) + parseFloat(s.borderTopWidth),
    folded: c.classList.contains('folded'), light: document.body.classList.contains('vscode-light') };
}

/* The view of an OpenCode conversation whose turn asks to make an edit, or (`asks`) asks a question. */
function openCodeView(now, asks) {
  const at = (s) => now - 60000 + s * 1000;
  const file = '/work/app/limits.js';
  const events = [
    { type: 'userMessage', text: 'Raise the limit.', at: at(1) },
    { type: 'turnStart', turnId: 'cg1', at: at(1) },
    ...(asks
      ? [{ type: 'question', requestId: 'cg-ask-1', message: 'Which color?', at: at(2),
        schema: { type: 'object', properties: { color: { type: 'string', title: 'Which color?', enum: ['Red', 'Blue'] } }, required: ['color'] } }]
      : [{ type: 'toolCall', id: 'cg-call-1', name: 'edit', input: { filePath: file, oldString: 'const LIMIT = 10;', newString: 'const LIMIT = 12;' }, at: at(2) },
        { type: 'permission', requestId: 'cg-req-1', toolId: 'cg-call-1', at: at(3),
          request: { kind: 'edit', tool: 'edit', summary: `Edit ${file}`, path: file, diff: { path: file, before: 'const LIMIT = 10;\n', after: 'const LIMIT = 12;\n' } } }]),
  ];
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'opencode' });
  s = vm.reduceAll(events, s, now);
  return vm.toView(s);
}

/* t: { page, call, check, shot, until, sleep, frameWith, folder, root } */
async function run(t) {
  const { call } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  try {
    await theme(DARK);
    await claudeCode(t, theme);
    await theme(DARK);
    await openCode(t);
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
  }
}

async function claudeCode(t, theme) {
  const { page, check, shot, until, folder } = t;
  const { EDIT, DONE } = C.turnOf('claude-card-groups');
  C.putFiles(folder, { [EDIT.file]: EDIT.before });
  const conv = await C.open(t, { channel: 'Stand-in card groups' });
  if (!conv) return;
  const { f } = conv;
  const tree = (sel) => axOf(page, f, sel);
  const layout = () => f.evaluate(readLayout, CARD);
  const cardWith = (pred) => until(async () => { const r = await f.evaluate(C.readCards); return r.cards.find(pred) || null; }, 30000, 300);
  /* The Edit's card, in theme `kind`: the group, the fold button before the details, the question and the change in
     them, the answers after them; the title where it was. */
  const judgeEdit = async (kind) => {
    const l = await until(async () => { const v = await layout(); return v && v.light === (kind === 'light') ? v : null; }, 20000, 300);
    check(!!l && !!l.group && l.group.after && l.group.width === 0 && l.group.height === 0 && Math.abs(l.dx - l.px) <= 0.5 && Math.abs(l.dy - l.py) <= 0.5,
      `${kind}: the details group is right after the title and takes no room; the title is ${l ? `${l.px}px, ${l.py}px` : ''} inside the card's edge as before`, l);
    const x = parts(await tree(CARD));
    check(!!x.card && x.card.role === 'group' && x.card.name === WAITING, `${kind}: the Edit's card is the group "${WAITING}"`, lines(x.card ? [x.card] : []));
    check(!!x.details && x.before.some((n) => n.role === 'button'), `${kind}: in it the fold button, then the group "${DETAILS}"`, lines(x.card ? x.card.kids : []));
    const said = x.details ? words(x.details) : '';
    check(said.startsWith('Make this edit to') && said.includes(path.basename(EDIT.file)), `${kind}: the card's question is in the details`, said.slice(0, 200));
    const change = x.details ? all(x.details.kids, isGroup('Proposed change'))[0] : null;
    check(!!change && change.kids.some(isGroup('Diff of total.js: 1 line added, 1 removed')), `${kind}: the group "Proposed change" with the lines of the change is in the details`, lines(x.details ? [x.details] : []));
    const answers = x.after.filter((n) => n.role === 'button').map((n) => n.name);
    check(answers.some((n) => /^1 Yes/.test(n)) && answers.some((n) => /^3 No/.test(n)) && !all(x.details ? [x.details] : [], (n) => n.role === 'button' && /^\d /.test(n.name)).length,
      `${kind}: the answers come after the details, not in them`, answers);
  };
  try {
    await C.send(f, MESSAGE);
    const e = await cardWith((c) => c.label === 'Make this edit to' && c.tool === `${path.basename(EDIT.file)}?`);
    if (!check(!!e, 'the Edit of total.js asks with its card', await f.evaluate(C.readCards))) return;

    // CG1. The Edit's card, dark and light.
    await judgeEdit('dark');
    await pointerAway(page, f, until);
    await shot('card-groups-01-edit-dark', { features: ['claude-card-groups'], part: C.EDITOR,
      expect: 'Over the message box the card "Make this edit to total.js?" with its folder line and the lines of the change, one removed and one added, then the answers "1 Yes", "2 Yes, allow all edits and deletes this session", "3 No" and the box numbered 4. The names a screen reader reads ("Waiting for permission", "Details of the request") are not drawn. Not: a gap, a line or an empty box between the title and the folder line, or the title pushed down or to the right.' });
    await theme(LIGHT);
    await judgeEdit('light');
    await pointerAway(page, f, until);
    await shot('card-groups-02-edit-light', { features: ['claude-card-groups'], part: C.EDITOR,
      expect: 'The same card in the light theme, on white: the question, its folder line, the change and the answers as in the dark one. Not: a gap or an empty box under the title.' });
    await theme(DARK);

    // CG2. Folded, the details group holds only the question's words.
    await C.tap(f, `${CARD} .perm-fold`);
    const folded = await until(async () => { const v = await layout(); return v && v.folded ? v : null; }, 10000, 200);
    const y = parts(await tree(CARD));
    check(!!folded && !!y.card && y.card.name === WAITING && !!y.details && words(y.details).startsWith('Make this edit to') && !all([y.details], isGroup('Proposed change')).length,
      `folded, the card is still the group "${WAITING}" and its details group holds only the question`, lines(y.card ? [y.card] : []));
    await pointerAway(page, f, until);
    await shot('card-groups-03-folded-dark', { features: ['claude-card-groups'], part: C.EDITOR,
      expect: 'The card folded to its title over the message box: "Make this edit to total.js?" and the arrow that unfolds it, nothing else of the card. Not: the lines of the change or the answers, or an empty row under the title.' });
    await C.tap(f, `${CARD} .perm-fold`);
    await until(async () => { const v = await layout(); return v && !v.folded ? v : null; }, 10000, 200);
    await C.tap(f, `${CARD} button[data-decision="deny"][data-request="${e.request}"]`);

    // CG3. The plan's card.
    const p = await cardWith((c) => c.label === 'Accept this plan?');
    if (!check(!!p, 'the plan asks with its card', await f.evaluate(C.readCards))) return;
    const z = parts(await until(async () => { const v = await tree(CARD); const w = parts(v); return w.card && w.card.name === REVIEW ? v : null; }, 10000, 300) || await tree(CARD));
    check(!!z.card && z.card.name === REVIEW && !!z.details && words(z.details).startsWith('Accept this plan?'),
      `the plan's card is the group "${REVIEW}" with the question in its details group`, lines(z.card ? [z.card] : []));
    await pointerAway(page, f, until);
    await shot('card-groups-04-plan-dark', { features: ['claude-card-groups'], part: C.EDITOR,
      expect: 'Over the message box the card "Accept this plan?" with "Select text in the plan to add comments" under it, then the answers "1 Yes, and auto-accept edits", "2 Yes, and manually approve edits", "3 No, keep planning". Not: a gap or an empty box under the title.' });
    /* A plan's answers are its own (acceptEdits, acceptManual, deny), with no Yes to read the request's id from. */
    await C.tap(f, `${CARD} button[data-decision="deny"]`);

    // CG4. The question's card, and none of the groups left once all are answered.
    const q = await until(async () => (await f.evaluate((s) => { const n = document.querySelector(s); return !!n && !n.hidden; }, QUESTION)) || null, 30000, 300);
    if (!check(!!q, 'the question asks with its card', await f.evaluate(C.readCards))) return;
    const qt = await tree(QUESTION);
    check(!!qt && qt.length === 1 && qt[0].role === 'group' && qt[0].name === ANSWER && !all(qt, isGroup(DETAILS)).length,
      `the question's card is the group "${ANSWER}", with no details group`, lines(qt));
    await C.tap(f, `${QUESTION} .q-card-close`);
    const ended = await until(async () => { const r = await f.evaluate(C.readCards); return r.status === 'idle' && r.log.includes(DONE) ? r : null; }, 30000, 300);
    check(!!ended && !ended.broken.length && !C.BROKEN.test(ended.log) && !ended.errors.length, 'the turn ends with its reply, and the page logs no error', ended && { broken: ended.broken, errors: ended.errors });
    const left = await f.evaluate(() => ({ named: document.querySelectorAll('[aria-label^="Waiting for"], [aria-label="Details of the request"]').length, owning: document.querySelectorAll('.perm-details[aria-owns]').length }));
    const logTree = await tree('#log');
    check(left.named === 0 && left.owning === 0 && !all(logTree, (n) => n.role === 'group' && (/^Waiting for/.test(n.name) || n.name === DETAILS)).length,
      'once all are answered, no group "Waiting for …" or "Details of the request" is left and nothing takes parts in', left);
    check(C.fileText(folder, EDIT.file) === EDIT.before, 'total.js is as it was', C.fileText(folder, EDIT.file));
  } finally {
    await conv.close();
  }
}

async function openCode(t) {
  const { page, call, check, shot, until, frameWith } = t;
  await call('await vscode.commands.executeCommand("notifications.clearAll"); await vscode.commands.executeCommand("workbench.action.closeAllEditors"); return true;').catch(() => {});
  const activeId = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.input instanceof vscode.TabInputCustom ? x.input.uri.path.split("/")[1] : "";');
  await call('return vscode.commands.executeCommand("agentTower.chat.newConversation");').catch(() => {});
  const id = await until(async () => (await activeId()) || null, 30000);
  if (!check(!!id, 'a new OpenCode conversation opens in a tab')) return;
  const f = await frameWith(page, '#input', 30000, id);
  if (!check(!!f, 'its page loads')) return;
  try {
    // CG5. An OpenCode request's card, then a question's.
    await f.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), openCodeView(Date.now(), false));
    const drawn = await until(async () => { const v = await f.evaluate((s) => { const c = document.querySelector(s); return c && !c.hidden && c.getAttribute('aria-label') ? { agent: document.body.dataset.agent } : null; }, CARD); return v; }, 15000, 300);
    if (!check(!!drawn && drawn.agent === 'OpenCode', 'the OpenCode page draws the card of the request', drawn)) return;
    const x = parts(await axOf(page, f, CARD));
    check(!!x.card && x.card.name === WAITING && !!x.details && all(x.details.kids, isGroup('Proposed change')).length === 1 && x.after.some((n) => n.role === 'button'),
      `on an OpenCode page the request's card is the group "${WAITING}", its details group holding the change, the answers after it`, lines(x.card ? [x.card] : []));
    await pointerAway(page, f, until);
    await shot('card-groups-05-opencode-dark', { features: ['claude-card-groups'], part: C.EDITOR,
      expect: 'An OpenCode conversation with the card of a request to edit limits.js over the message box: its question, the change (const LIMIT = 10; removed, const LIMIT = 12; added) and its answers. Not: a gap or an empty box under the title.' });
    await f.evaluate((v) => window.postMessage({ type: 'reset', items: v.items, head: v.head, now: Date.now() }, '*'), openCodeView(Date.now(), true));
    const asked = await until(async () => (await f.evaluate((s) => { const n = document.querySelector(s); return !!n && !n.hidden && !!n.getAttribute('role'); }, QUESTION)) || null, 15000, 300);
    const qt = asked ? await axOf(page, f, QUESTION) : null;
    check(!!qt && qt.length === 1 && qt[0].name === ANSWER && !all(qt, isGroup(DETAILS)).length && !(await f.evaluate((s) => !!document.querySelector(s), CARD)),
      `on an OpenCode page a question's card is the group "${ANSWER}", with no details group`, lines(qt));
  } finally {
    await page.mouse.move(5, 5).catch(() => {});
    await call('return vscode.commands.executeCommand("workbench.action.closeActiveEditor");').catch(() => {});
  }
}

module.exports = { run, axOf, parts, readLayout, openCodeView };
