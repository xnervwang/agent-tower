// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Rows of a Claude Code turn's calls on its chat page, on the stand-in claude program (lib/t3-replies-common.js), as
 * the Claude Code panel's new look draws them. An MCP tool's call is "Importer MCP · import details" and what it looks
 * up, the tool's own name over its name; while it runs its row has no arrow and does not open; once it ends the row
 * opens by itself, its result showing and its input folded under Request at the right of the row, which a screen reader
 * names after the tool and its server: Request shows the input (IN) and folds it again, the row staying open; closed,
 * the row hides Request too. The editor's getDiagnostics, which the program asks to call in Manual mode, has its
 * request card ask "Allow MCP tool getDiagnostics from claude-vscode?" with Yes, Yes for this session and No; its row is
 * "Claude-vscode MCP · get diagnostics": with no problems, a line ending in No problems reported, which opens the call's
 * result; with one, the file in the text's colour and the problem under the row, its message's second line indented
 * under its first. A ReportFindings call is the Report findings card: "1 finding", the finding's place a link to the
 * file, its folder and Nit, its failure scenario folded under Show more, which unfolds it and turns into Show less; the
 * link opens the file. A WebFetch is "Web fetch" and its address, a link in the colour of links, with Fetched at the
 * end of the row.
 */
const fs = require('fs');
const path = require('path');
const common = require('./t3-replies-common');
const { CLOSE_DOC } = require('./t3-replies-paste');
const { OPENING, MCP, PROBLEM, FINDING, FETCH, CLOSING } = require('../helper/stand-in-turns/t3-replies-rows');

/* How the Claude Code panel names the editor's diagnostics tool and its server, and asks to call it. */
const DIAG_NAME = 'Claude-vscode MCP';
const DIAG_ASK = 'Allow MCP tool getDiagnostics from claude-vscode?';
const DIAG_SESSION = 'Yes, allow mcp__claude-vscode__getDiagnostics for this session';

/* Each call row of the page: its name, summary, state, classes and what shows under it. */
function readRows() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none';
  const probe = document.createElement('span');
  probe.style.color = 'var(--vscode-textLink-foreground)';
  document.body.append(probe);
  const linkColour = getComputedStyle(probe).color;
  probe.remove();
  return [...document.querySelectorAll('#log .tool:not(.other)')].map((r) => {
    const head = r.querySelector(':scope > .tool-head');
    const name = head.querySelector('.tool-name');
    const summary = head.querySelector('.tool-summary');
    const about = head.querySelector('.tool-about');
    const state = head.querySelector('.tool-state');
    const req = head.querySelector('.tool-request');
    const inBox = r.querySelector(':scope > .tool-body > .tool-in');
    const outBox = r.querySelector(':scope > .tool-body > .tool-out');
    const link = summary.querySelector('a.web-link');
    const chev = head.querySelector('.chev');
    const label = outBox ? outBox.querySelector(':scope > .tool-row-label') : null;
    const drawn = (n) => shown(n) && n.getBoundingClientRect().width > 2 && n.getBoundingClientRect().height > 2;
    return { outLabel: drawn(label) ? text(label) : '',
      name: text(name), nameTip: name.title || '', summary: text(summary), about: about && !about.hidden ? text(about) : '', dot: getComputedStyle(name, '::after').content,
      state: text(state), stateOpens: state.dataset.opens || '', stateRole: state.getAttribute('role') || '',
      run: (r.className.match(/\bstate-(\w+)/) || [])[1] || '', open: r.classList.contains('open'),
      classes: ['mcp-row', 'mcp-bare', 'diag-row', 'tool-line', 'tool-card', 'req-open'].filter((c) => r.classList.contains(c)),
      expanded: head.getAttribute('aria-expanded'), headTip: head.title || '', arrow: shown(chev),
      request: req ? { shown: shown(req), words: text(req), expanded: req.getAttribute('aria-expanded'), label: req.getAttribute('aria-label') || '' } : null,
      input: shown(inBox) ? text(inBox) : null, output: shown(outBox) ? text(outBox) : null,
      problems: outBox ? [...outBox.querySelectorAll('pre *, pre')].filter((n) => shown(n) && !n.children.length).map(text).filter(Boolean) : [],
      link: link ? { href: link.getAttribute('href'), text: text(link), colour: getComputedStyle(link).color, linkColour } : null };
  });
}

/* In the box of the getDiagnostics row that lists problems, the file's name and the problem of `message`: their
   colours, the colour of links, and where each line of the problem starts, with the width of one character. */
function readProblem({ file, message }) {
  const rowOf = [...document.querySelectorAll('#log .tool.diag-row')].find((r) => r.textContent.includes(message.slice(0, 40)));
  if (!rowOf) return null;
  const box = rowOf.querySelector('.tool-out') || rowOf;
  const deepest = (test) => [...box.querySelectorAll('*')].filter(test).filter((n) => ![...n.children].some(test)).shift() || null;
  const own = (n) => n.textContent.replace(/\s+/g, ' ').trim();
  const name = deepest((n) => own(n) === file);
  const problem = deepest((n) => own(n).includes(message.slice(0, 40)) && own(n).includes(':'));
  const probe = document.createElement('span');
  probe.style.color = 'var(--vscode-textLink-foreground)';
  document.body.append(probe);
  const linkColour = getComputedStyle(probe).color;
  probe.remove();
  let lines = [];
  let ch = 0;
  if (problem) {
    const range = document.createRange();
    range.selectNodeContents(problem);
    const tops = new Map();
    for (const r of range.getClientRects()) {
      if (r.width < 1) continue;
      const key = Math.round(r.top);
      tops.set(key, Math.min(tops.has(key) ? tops.get(key) : Infinity, r.left));
    }
    lines = [...tops.entries()].sort((a, b) => a[0] - b[0]).map(([top, left]) => ({ top, left }));
    const zero = document.createElement('span');
    zero.textContent = '0000000000';
    zero.style.whiteSpace = 'pre';
    problem.append(zero);
    ch = zero.getBoundingClientRect().width / 10;
    zero.remove();
  }
  return { name: name ? { text: own(name), colour: getComputedStyle(name).color } : null,
    problem: problem ? { colour: getComputedStyle(problem).color, lines, ch } : null, linkColour };
}

/* The request card waiting for an answer that answerAsk has not answered: its question and its answers, each without
   the number before it. */
function readAsk() {
  const card = [...document.querySelectorAll('.permission:not(.settled):not([data-t3-answered])')].find((c) => c.getClientRects().length > 0);
  if (!card) return null;
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  return { title: text(card.querySelector('.perm-title')), answers: [...card.querySelectorAll('[data-decision]')].filter((b) => b.getClientRects().length > 0)
    .map((b) => ({ decision: b.dataset.decision, words: text(b).replace(/^\d+\s*/, '') })) };
}

/* The Report findings card of the page: its findings and the button that unfolds them. */
function readCard() {
  const text = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : '');
  const shown = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).display !== 'none' && getComputedStyle(n).visibility !== 'hidden';
  const box = [...document.querySelectorAll('#log .tool .review-findings')].find((b) => !b.hidden);
  if (!box) return null;
  const li = box.querySelector('ol.findings > li');
  const place = li ? li.querySelector('.finding-place a.file-link') : null;
  return { count: box.querySelectorAll('ol.findings > li').length,
    place: place ? { text: text(place), path: place.dataset.path || '', line: place.dataset.line || '' } : null,
    folder: text(li && li.querySelector('.finding-folder')), severity: text(li && li.querySelector('.finding-severity')),
    paragraphs: li ? [...li.querySelectorAll('.finding-text')].filter(shown).map(text) : [],
    more: text(box.querySelector('.findings-more')), openWords: text(box.querySelector('.findings-open')) };
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  const { call, check, shot, until, sleep, root } = t;
  const gate = path.join(root, 't3-replies-rows-go');
  const c = await common.open(t, 'rows', { T3_REPLIES_GATE: gate, CLAUDE_STAND_IN_PROFILE: 't3-replies-ide' });
  if (!c) return;
  const rows = () => c.f.evaluate(readRows);
  const mcpOf = (x) => (x || []).find((r) => r.classes.includes('mcp-row')) || null;
  /* The read-only document the page opened last, as the active editor has it. */
  const opened = () => call('const e = vscode.window.activeTextEditor; return e ? { uri: e.document.uri.toString(), scheme: e.document.uri.scheme, path: e.document.uri.path, line: e.selection.active.line, text: e.document.getText().slice(0, 4000) } : null;');
  /* Closes the editor of `o` (what opened() answered) by its document rather than the active editor, which can be the
     conversation's tab when the chat page has just taken the focus back (CLOSE_DOC). */
  const closeEditor = async (o) => { await call(CLOSE_DOC, o.uri).catch(() => false); await c.again(); };
  /* Answers a request card waiting with its first answer once one is there, marking it so that it is not read or
     answered again: true, or null when none came. */
  const answerAsk = (ms) => until(() => c.f.evaluate(() => {
    const card = [...document.querySelectorAll('.permission:not(.settled):not([data-t3-answered])')].find((x) => x.getClientRects().length > 0);
    const first = card ? [...card.querySelectorAll('[data-decision]')].find((b) => b.getClientRects().length > 0) : null;
    if (!first) return null;
    card.dataset.t3Answered = '1';
    first.click();
    return true;
  }), ms);
  try {
    // R1. The MCP call runs.
    await c.send('[turn:t3-replies-rows]');
    const running = await until(async () => { const m = mcpOf(await rows()); return m && m.run === 'running' ? m : null; }, 30000);
    check(!!running && running.name === 'Importer MCP' && running.summary === 'import details' && running.about === MCP.input.query && running.nameTip === MCP.name && running.dot.includes('·'),
      'an MCP call\'s row is "Importer MCP · import details" and what it looks up, with the tool\'s own name over its name', running || await rows());
    check(!!running && !running.open && running.classes.includes('mcp-bare') && !running.arrow && running.expanded === null && running.input === null,
      'while it runs the row has no arrow, nothing under it and no open state', running);
    await c.f.click('#log .tool.mcp-row > .tool-head');
    const stillShut = mcpOf(await rows());
    check(!!stillShut && !stillShut.open, 'a click on the running row does not open it', stillShut);

    // R2. It ends: the row opens once, its result showing and its input under Request.
    fs.writeFileSync(gate, '');
    const done = await until(async () => { const m = mcpOf(await rows()); return m && m.run === 'done' ? m : null; }, 30000);
    check(!!done && done.open && !done.classes.includes('mcp-bare') && !!done.output && done.output.includes(MCP.output) && done.input === null,
      'once the call ends its row opens by itself on the result, without the input', done || await rows());
    check(!!done && !!done.request && done.request.shown && done.request.words === 'Request' && done.request.expanded === 'false'
      && done.request.label === 'Request, import_details (Importer)' && done.headTip === '',
      'Request is at the right of the row, named after the tool and its server for a screen reader', done && { request: done.request, headTip: done.headTip });
    // R2b. Request is pressed in a block 24px tall, 4px past its words either side; under the pointer its words are in
    // the text's colour.
    const reqOf = () => c.f.evaluate(() => {
      const q = document.querySelector('#log .tool.mcp-row .tool-request');
      const w = q.querySelector('.tool-request-words');
      const b = q.getBoundingClientRect(), wb = w.getBoundingClientRect();
      const p = document.createElement('span');
      p.style.color = 'var(--vscode-foreground)';
      document.body.append(p);
      const fg = getComputedStyle(p).color;
      p.remove();
      return { h: b.height, padLeft: wb.left - b.left, color: getComputedStyle(q).color, fg };
    });
    await c.f.hover('#log .tool.mcp-row .tool-request');
    const reqLit = await reqOf();
    check(Math.abs(reqLit.h - 24) <= 0.5 && Math.abs(reqLit.padLeft - 4) <= 0.5 && reqLit.color === reqLit.fg,
      'Request is pressed in a block 24px tall reaching 4px past its words, its words in the text\'s colour under the pointer', reqLit);
    await c.f.click('#log .tool.mcp-row .tool-request');
    const shownIn = await until(async () => { const m = mcpOf(await rows()); return m && m.request && m.request.expanded === 'true' ? m : null; }, 5000);
    check(!!shownIn && shownIn.open && !!shownIn.input && shownIn.input.startsWith('IN') && shownIn.input.includes(`query ${MCP.input.query}`) && !shownIn.input.includes(':') && !!shownIn.output,
      'Request shows the call\'s input (IN, read out) above its result, each field\'s name and value without a colon between them, and the row stays open', shownIn || mcpOf(await rows()));

    // R3. getDiagnostics asks first, in the Claude Code panel's words; each of its two calls is allowed once.
    const ask = await until(() => c.f.evaluate(readAsk), 20000);
    check(!!ask && ask.title === DIAG_ASK, `before getDiagnostics runs its request card asks "${DIAG_ASK}"`, ask);
    check(!!ask && ask.answers.map((a) => a.words).join(' | ') === `Yes | ${DIAG_SESSION} | No`, `and its answers are Yes, ${DIAG_SESSION}, and No`, ask);
    if (ask) {
      await shot('t3-diag-ask', { features: ['claude-diagnostics-findings-fetch'], part: common.EDITOR,
        expect: `A Claude Code chat tab: the MCP row "Importer MCP · import details" with a smaller grey "${MCP.input.query}" after it, open on its result, then a row "${DIAG_NAME} · get diagnostics" for the editor's diagnostics call, not yet run (no green dot); right above the message box a request card asking "${DIAG_ASK}", "getDiagnostics" and "claude-vscode" set apart from the words around them, and the numbered answers "Yes" (lit), "${DIAG_SESSION}" and "No", perhaps followed by a line to tell Claude what to do instead. No red error card.` });
    }
    const first = await answerAsk(1000);
    const again = await until(() => c.f.evaluate(readAsk), 20000);
    const second = again ? await answerAsk(1000) : null;
    check(!!first && !!again && !!second && again.title === ask.title, 'the second getDiagnostics call asks again, and both are allowed from their cards', { first: ask, again });

    // R4. The turn's other calls and its end.
    const ended = await c.ended(CLOSING);
    if (!check(!!ended, "the stand-in's turn of five calls ends", await c.state().catch(() => null))) return;
    const all = await rows();
    const mcpAfter = mcpOf(all);
    check(!!mcpAfter && mcpAfter.open && mcpAfter.request && mcpAfter.request.expanded === 'true', 'the MCP row stays as it was left while the turn goes on and ends', mcpAfter);
    await c.f.evaluate(() => { const r = document.querySelector('#log .tool.mcp-row'); if (r) r.scrollIntoView({ block: 'start' }); });
    await shot('t3-mcp-request', { features: ['claude-mcp-row'], part: common.EDITOR,
      expect: `A Claude Code chat tab: the line "${OPENING}", then a call row "Importer MCP · import details" with a smaller grey "${MCP.input.query}" after it and a small grey "Request" and a caret pointing down at its right; under it a box whose first line is the input, "query" in grey and "${MCP.input.query}" after it, then a thin line and the result "${MCP.output}"; no "IN" or "OUT" at the box's left, no colon after "query". Further down other call rows. No red error card.` });

    // R5. The editor's problems.
    const diag = all.filter((r) => r.classes.includes('diag-row'));
    const [none, one] = diag;
    check(diag.length === 2 && diag.every((r) => r.summary === 'get diagnostics' && r.dot.includes('·')), 'each getDiagnostics call is drawn as the editor\'s problems, "get diagnostics" after a dot', diag);
    check(diag.length === 2 && diag.every((r) => r.name === DIAG_NAME), `and named "${DIAG_NAME}", as the Claude Code panel names its editor's server`, diag.map((r) => r.name));
    check(!!none && none.state === 'No problems reported' && none.classes.includes('tool-line') && !none.arrow && none.output === null && none.stateOpens === 'output' && none.stateRole === 'link',
      'with no problems the row is a line ending in No problems reported, a link, with no arrow and no box', none);
    const fileShown = PROBLEM.file.replace(/\\/g, '/');
    check(!!one && one.open && one.state === '' && !!one.output && one.output.includes(fileShown) && one.output.includes(`${PROBLEM.line}:${PROBLEM.column}`)
      && one.output.includes('Error') && one.output.includes(PROBLEM.message.slice(0, 40)) && one.output.includes(`${PROBLEM.source} ${PROBLEM.code}`) && one.outLabel === '',
      'with a problem the row lists the file and the problem under it, without OUT', one);
    const problem = await c.f.evaluate(readProblem, { file: fileShown, message: PROBLEM.message });
    check(!!problem && !!problem.name && !!problem.problem && problem.name.colour !== problem.linkColour && problem.name.colour === problem.problem.colour,
      "the file's name in the box is in the colour of the problem's words, not of links", problem);
    const lines = problem && problem.problem ? problem.problem.lines : [];
    check(lines.length >= 2 && lines[1].left >= lines[0].left + problem.problem.ch - 0.5,
      'a problem whose message wraps has its second line indented under its first', problem && problem.problem);
    await c.f.click('#log .tool.diag-row .tool-state[data-opens="output"]');
    const result = await until(async () => { const o = await opened(); return o && o.scheme !== 'file' && o.text === '[]' ? o : null; }, 10000);
    check(!!result, 'No problems reported opens the call\'s result in an editor', await opened());
    if (result) await closeEditor(result);

    // R6. The Report findings card.
    const review = all.find((r) => r.name === 'Report findings');
    check(!!review && review.state === '1 finding' && review.open && review.input === null, 'a ReportFindings call is the Report findings card, "1 finding" at its right, open without its input', review);
    const card = await c.f.evaluate(readCard);
    /* The link opens the finding's file by its path in the folder, with forward slashes as the Claude Code panel links
       a finding given by its whole path: src/sum.js on Windows too. The problem's file above comes from a file:// URI,
       and has / there too. */
    const placed = FINDING.file.split(path.sep).join('/');
    check(!!card && card.count === 1 && !!card.place && card.place.text === `${path.basename(FINDING.file)}:${FINDING.line}` && card.place.path === placed
      && card.folder === path.dirname(placed) && card.severity === 'Nit' && card.paragraphs.length === 1 && card.paragraphs[0].includes(FINDING.summary)
      && card.more === 'Show more' && card.openWords === 'Open in editor',
      'the finding has its place as a link, its folder, Nit and its summary; its failure scenario folds under Show more beside Open in editor', card);
    await c.f.click('#log .review-findings .findings-more');
    const unfolded = await until(async () => { const x = await c.f.evaluate(readCard); return x && x.more === 'Show less' ? x : null; }, 5000);
    check(!!unfolded && unfolded.paragraphs.some((p) => p.startsWith('Failure scenario:') && p.includes(FINDING.failure_scenario)),
      'Show more unfolds the failure scenario and turns into Show less', unfolded || await c.f.evaluate(readCard));

    // R7. The web fetch.
    const fetched = all.find((r) => r.name === 'Web fetch');
    check(!!fetched && !!fetched.link && fetched.link.href === FETCH.url && fetched.link.text === FETCH.url && fetched.link.colour === fetched.link.linkColour,
      "a web fetch's row is Web fetch and its address, a link in the colour of links", fetched);
    check(!!fetched && fetched.state === 'Fetched' && fetched.classes.includes('tool-line') && !fetched.arrow, 'and Fetched at the end of its row, with no arrow', fetched);
    await c.f.evaluate(() => { const r = [...document.querySelectorAll('#log .tool.diag-row')][0]; if (r) r.scrollIntoView({ block: 'start' }); });
    await shot('t3-tool-rows', { features: ['claude-diagnostics-findings-fetch'], part: common.EDITOR,
      expect: `The same chat tab further down: a row "${DIAG_NAME} · get diagnostics" with "No problems reported" in grey at its right end and no arrow; a second "${DIAG_NAME} · get diagnostics" row with a box under it naming "${fileShown}" in the same light colour as the text under it (not blue), then "${PROBLEM.line}:${PROBLEM.column}", "Error" in red or orange, the message "${PROBLEM.message.slice(0, 50)}…" running onto a second line that starts a little to the right of where the first line starts, and "${PROBLEM.source} ${PROBLEM.code}"; a "Report findings" row with "1 finding" at its right and a card under it: "1", "${path.basename(FINDING.file)}:${FINDING.line}" in the colour of links, "${path.dirname(placed)}" in grey, "Nit" at the right, the summary "${FINDING.summary}", then "Failure scenario: ${FINDING.failure_scenario}" and at the card's foot "Show less" and "Open in editor"; then a row "Web fetch ${FETCH.url}", the address in the colour of links, "Fetched" at its right end; and the reply "${CLOSING}". No red error card.` });

    // R8. The finding's place opens the file at its line.
    await c.f.click('#log .review-findings .finding-place a.file-link');
    const file = await until(async () => { const o = await opened(); return o && o.scheme === 'file' && o.path.endsWith('/sum.js') ? o : null; }, 10000);
    check(!!file && file.line === FINDING.line - 1, "the finding's place opens its file at its line", await opened());
    if (file) await closeEditor(file);

    // R9. Closed, the MCP row hides Request with its box.
    await c.f.click('#log .tool.mcp-row > .tool-head');
    const shut = await until(async () => { const m = mcpOf(await rows()); return m && !m.open ? m : null; }, 5000);
    check(!!shut && !!shut.request && !shut.request.shown && shut.input === null && shut.output === null, 'a click on the row closes it, Request and the box going with it', shut || mcpOf(await rows()));

    common.drewCleanly(check, await c.state(), 'the rows of the MCP, getDiagnostics, ReportFindings and WebFetch calls');
  } finally {
    if (!fs.existsSync(gate)) fs.writeFileSync(gate, '');
    /* A request card left waiting is answered, so that the turn can end before the tab closes. */
    for (let i = 0; i < 2; i++) if (!await answerAsk(500).catch(() => null)) break;
    await c.close();
    await sleep(300);
  }
}

module.exports = { run, readRows, readProblem, readAsk, readCard, DIAG_NAME, DIAG_ASK, DIAG_SESSION };
