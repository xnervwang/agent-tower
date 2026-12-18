// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Window steps of Codex pages that read lengths off the page, judged as a window zoomed out draws them. The macOS
 * runners zoom VS Code to level -2 to lay out a 1440 by 900 page (test/vscode/chat/run.js fitZoom), where one screen
 * pixel is 1.44 page pixels (test/vscode/chat/lib/screen-px.js): a 1px edge is drawn on one screen pixel and reads
 * 1.44px, a box's size grows by what its edges gain, the log's 10px scrollbar is laid on whole screen pixels and reads
 * 8px, and two boxes laid edge to edge can read a few millionths of a pixel apart. The readings below are those of such
 * a window; the same readings at level 0 still have to fail where a page draws wrong.
 *
 * The step cx-reviewopen opens a new Codex page right after it makes the window's folder a git repository. The / list
 * that page is given comes from the Codex engine when the page is made, with /review only while the folder is in a
 * repository, an answer the engine keeps a few seconds (src/engines/codex/review-init.js): the step waits that long
 * after making the repository, and waits for the menu to list Code review rather than taking its first rows.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const LIB = path.join(ROOT, 'test', 'vscode', 'chat', 'lib');
const lib = (name) => require(path.join(LIB, `${name}.js`));
const src = (name) => fs.readFileSync(path.join(LIB, `${name}.js`), 'utf8');
const ZOOMED = 1.44;

/* The source of `name`'s function `fn`, up to the next top-level function. */
function body(name, fn) {
  const all = src(name);
  const start = all.search(new RegExp(`\\n(?:async )?function ${fn}\\(`));
  assert.ok(start >= 0, `${fn} is in ${name}.js`);
  const rest = all.slice(start + 1);
  const end = rest.search(/\n(?:async )?function |\nmodule\.exports/);
  return all.slice(start, start + 1 + (end < 0 ? rest.length : end));
}

test('cx-tl-cards: the change card and View changes have a 1px edge as the screen draws it', () => {
  const { cardEdgeOk } = lib('cx-timeline-rows');
  /* As read in a window zoomed to level -2. */
  const card = { edge: 'color(srgb 0.8 0.8 0.8 / 0.08)', edgeWidth: '1.44px', radius: '10px', head: 64 };
  const view = { font: '12px', height: 28, radius: '10px', edge: 'color(srgb 0.8 0.8 0.8 / 0.08)', edgeWidth: '1.44px' };
  assert.equal(cardEdgeOk(card, ZOOMED), true, "the card's edge, one screen pixel");
  assert.equal(cardEdgeOk(view, ZOOMED), true, "View changes' edge, one screen pixel");
  assert.equal(cardEdgeOk({ edgeWidth: '1px' }, 1), true, 'at level 0 the edge is 1px');
  assert.equal(cardEdgeOk(card, 1), false, 'at level 0 an edge of 1.44px is not the 1px edge');
  assert.equal(cardEdgeOk({ edgeWidth: '2px' }, 1), false, 'nor is one of 2px');
  assert.equal(cardEdgeOk({ edgeWidth: '2.88px' }, ZOOMED), false, 'nor, zoomed out, one of two screen pixels');
  const cards = body('cx-timeline-rows', 'cards');
  assert.doesNotMatch(cards, /edgeWidth === '1px'/, 'the step compares no edge with 1px as written');
  assert.equal((cards.match(/cardEdgeOk\((?:look|look\.view), PX\)/g) || []).length, 2, 'both edges are judged at the page\'s screen pixel');
  assert.match(cards, /const PX = await SP\.screenPx\(chat\);/, "the screen pixel is the Codex page's own");
});

test("cx-composer-page: the paste card's parts are compared with one another to within the page's screen pixel, and the card has no fixed size", () => {
  const step = body('cx-composer', 'pageStep');
  assert.match(step, /const px = await SP\.screenPx\(chat\);/, "the screen pixel is the Codex page's own");
  assert.match(step, /SP\.near\(part\.name\.left, part\.show\.left, px, 1\)/, "the first words and Show in text field start at one left edge, to within a screen pixel");
  assert.match(step, /SP\.near\(part\.icon\.top - part\.card\.top, part\.card\.bottom - part\.icon\.bottom, px, 1\)/, 'the square centred between the card\'s top and bottom');
  assert.doesNotMatch(step, /pasteCardFits|looks\.(?:w|h|iconW|iconH) === \d/, 'no fixed size for the card or its square');
});

test('cx-cxreview: the Worked line lies between the prompt and the reply, to within a rounding error', () => {
  const { lineBetween } = lib('cx-cxreview');
  /* In a tab and in the side bar, zoomed out: the line's bottom some millionths of a pixel under the reply's top. */
  assert.equal(lineBetween(213.36753463745117, 221.3550262451172, 250.85252952575684, 250.85252380371094), true, 'in a tab');
  assert.equal(lineBetween(356.80504608154297, 364.79254150390625, 394.2900447845459, 394.2900390625), true, 'in the side bar');
  assert.equal(lineBetween(213.4, 221.4, 253.9, 250.9), false, 'a line running 3px into the reply is not between');
  assert.equal(lineBetween(213.4, 210.4, 240.9, 250.9), false, 'nor one starting 3px over the prompt');
  assert.equal(lineBetween(213.4, 221.4, 250.9, null), false, 'nor one with no reply after it');
  assert.match(src('cx-cxreview'), /check\(lineBetween\(rv\.bottom, w\.top, w\.bottom, seen\.replyTop\), /, 'the step judges it so');
});

test("cx-jumpbar-rail: the log's 10px scrollbar and the column's end, as the screen lays the scrollbar", () => {
  const { scrollbarOk, columnOk } = lib('cx-jumpbar');
  const mac = { page: 907, logRight: 907, sb: 8, rail: { left: 872, right: 899, top: 320, width: 27, height: 166 }, pad: 44, column: 839, columnEnd: 855, rows: 9, rowsRight: 855 };
  const level0 = { page: 1046, logRight: 1046, sb: 10, rail: { left: 1009, right: 1036 }, pad: 44, columnEnd: 992 };
  assert.equal(scrollbarOk(mac, ZOOMED), true, 'zoomed out, the scrollbar reads 8px on its whole screen pixels');
  assert.equal(columnOk(mac, ZOOMED), true, 'and the column ends that and the 44px short of the page\'s right edge, 17px clear of the rail');
  assert.equal(scrollbarOk(level0, 1), true, 'at level 0 the scrollbar is 10px');
  assert.equal(columnOk(level0, 1), true, 'and the column ends 54px short');
  assert.equal(scrollbarOk(mac, 1), false, 'at level 0 a scrollbar of 8px is too narrow');
  assert.equal(columnOk(mac, 1), false, 'and a column ending 52px short ends too late');
  assert.equal(columnOk({ ...level0, columnEnd: 993, rail: { left: 1010 } }, 1), false, 'a column a pixel off at level 0');
  assert.equal(columnOk({ ...mac, pad: 35 }, ZOOMED), false, 'a log without the rail\'s padding');
  assert.equal(columnOk({ ...mac, rail: { ...mac.rail, left: 870 } }, ZOOMED), false, 'a column 15px clear of the rail');
  const run = body('cx-jumpbar', 'run');
  assert.match(run, /check\(scrollbarOk\(m, PX\), /, 'the step judges the scrollbar so');
  assert.match(run, /check\(columnOk\(m, PX\),/, 'and the column');
  assert.match(run, /const PX = await SP\.screenPx\(chat\);/, "at the page's screen pixel");
});

test('cx-reviewopen: the / menu is read once it lists Code review, not at its first rows', () => {
  const { listsReview } = lib('cx-reviewopen');
  const early = [{ text: 'No commands', item: false, name: '', index: '' }];
  const listed = [{ text: 'Code review Review uncommitted changes or compare against a branch', item: true, name: 'Code review', index: '0' }];
  assert.equal(listsReview(early), false, 'No commands is no answer yet');
  assert.equal(listsReview(listed), true, 'Code review is');
  assert.equal(listsReview(null), false, 'a closed menu is none');
  assert.match(body('cx-reviewopen', 'run'), /await until\(\(\) => first\.evaluate\(readMenu\)\.then\(\(r\) => \(listsReview\(r\) \? r : null\)\), 8000\)/,
    'the step waits until the menu lists it');
});

test("cx-reviewopen: a folder just made a repository is given /review on a page opened once the engine's kept answer has run out", () => {
  const review = require(path.join(ROOT, 'src', 'engines', 'codex', 'review-init.js'));
  assert.ok(Number.isFinite(review.REPO_KEPT_MS) && review.REPO_KEPT_MS > 0, 'the engine says how long it keeps the answer');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cxconfmac-repo-'));
  const t0 = Date.parse('2026-12-01T10:00:00Z');
  assert.equal(review.inRepository(folder, t0), false, 'asked by the page before, the folder is in no repository');
  fs.mkdirSync(path.join(folder, '.git'));
  fs.writeFileSync(path.join(folder, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  assert.equal(review.inRepository(folder, t0 + review.REPO_KEPT_MS - 1), false, 'made one, a page made at once is still told it is none');
  assert.equal(review.inRepository(folder, t0 + review.REPO_KEPT_MS + 250), true, 'once the kept answer has run out it is in one');
  fs.rmSync(folder, { recursive: true, force: true });
  const run = body('cx-reviewopen', 'run');
  const made = run.indexOf('makeRepo(t.folder)');
  const wait = run.indexOf('if (made) await sleep(Math.max(0, madeAt + REPO_KEPT_MS + 250 - Date.now()));');
  const open = run.indexOf('agentTower.chat.newCodexConversation');
  assert.ok(made >= 0 && wait > made && open > wait, 'the step opens its page only after waiting that long past making the repository');
  assert.match(run, /const made = !!t\.folder && !fs\.existsSync\(path\.join\(t\.folder, '\.git'\)\);/, 'and only when it made the repository itself');
});

test("cx-messages-chat: the goal's row takes a label as whole when its letters run less than a screen pixel past its box, as they do in a window zoomed out", () => {
  const { goalRowClear, goalLabelWhole } = lib('cx-messages');
  /* At 220 pixels wide in a window zoomed to level -2: the label's letters run 0.9px past the words' box. */
  const mac = { width: 220, iconLeft: 11.4, iconRight: 25.4, labelLeft: 33.4, labelRight: 121.5, labelCut: true, textRight: 120.6, boxEnd: 99.3,
    objective: 0, objectiveCut: true, objectiveAfter: 4, figureAfter: 6, figureEnd: 146.5, figureShown: false,
    buttons: [[128.6, 24, 24], [156.6, 24, 24], [184.6, 24, 24]], gaps: [4, 4], lastEnd: 11.4 };
  assert.equal(goalLabelWhole(mac, ZOOMED), true, 'zoomed out, a label less than a screen pixel past the box is whole');
  assert.equal(goalRowClear(mac, 220, ZOOMED), true, 'and the row is clear');
  assert.equal(goalLabelWhole(mac, 1), false, 'at level 0 a label 0.9px past the box is cut short');
  assert.equal(goalRowClear(mac, 220, 1), false, 'and the row is not clear');
  assert.equal(goalLabelWhole({ ...mac, labelRight: 122.3 }, ZOOMED), false, 'zoomed out, a label more than a screen pixel past the box is cut short');
  assert.equal(goalRowClear({ ...mac, labelRight: 120.6, buttons: [[118.6, 24, 24], [146.6, 24, 24], [174.6, 24, 24]] }, 220, ZOOMED), false,
    'words run under the buttons are not clear at any zoom');
  assert.equal(goalRowClear({ ...mac, labelRight: 120.6, gaps: [4, 6] }, 220, ZOOMED), false, 'nor are unevenly spaced buttons');
  const step = body('cx-messages', 'chatStep');
  assert.match(step, /const px = await SP\.screenPx\(chat\);/, "the screen pixel is the Codex page's own");
  assert.match(step, /\[220, 304, 499\]\.every\(\(w, k\) => goalRowClear\(room\.wide\[k\], w, px\)\)/, 'the row is judged at that pixel at each width');
  assert.match(step, /goalLabelWhole\(room\.narrow, px\)/, 'and the label in the bar with room for the label alone');
  assert.doesNotMatch(step, /!room\.narrow\.labelCut|!x\.labelCut/, 'not by labelCut, which counts half a page pixel past the box as cut');
});
