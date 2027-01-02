// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * cx-diff-answers, for test/vscode/chat/run.js: the title bar of a Codex request's diff, on the stand-in app-server
 * with test/fake-codex/diff-edit.js. The step opens a new Codex conversation in a tab and sends
 * "edit for the title bar": the stand-in asks to add a file, and its card has View diff. The diff it opens has Allow
 * Once, Allow All Edits and Deny in its title bar, the words of the card's answers, and no Allow in This Project,
 * which names a grant Codex does not make. Allow All Edits answers the request as the card's Allow all edits does: the
 * stand-in gets Codex's acceptForSession, the diff closes and the reply says so.
 */
const fs = require('fs');
const path = require('path');
const cx = require('./cx-timeline-rows');
const { helpers, focusDiffGroup } = require('./window');
const { ownTabsClosed } = require('./own-tabs');

const ROOT = path.join(__dirname, '..', '..', '..', '..');
const DIFF_EDIT = path.join(ROOT, 'test', 'fake-codex', 'diff-edit.js');
const { TEXT } = require(DIFF_EDIT);
const EDITOR = '#workbench\\.parts\\.editor';
const TITLE_ACTIONS = '.editor-actions';

/* In the window: the names of the actions in the title bars of the editor groups, as their hovers give them. */
function titleActions(sel) {
  return [...document.querySelectorAll(`${sel} .action-label`)].map((a) => a.getAttribute('aria-label') || '').filter(Boolean);
}

/* t: { page, call, check, shot, until, sleep, frameWith, out } */
async function run(t) {
  const { page, call, check, shot, until, out } = t;
  const { viaUi } = helpers(call);
  const work = path.join(out, 'cx-diff-answers');
  fs.mkdirSync(work, { recursive: true });
  const answerFile = path.join(work, 'answer.json');
  const answer = () => { try { return JSON.parse(fs.readFileSync(answerFile, 'utf8')); } catch (_) { return undefined; } };
  const diffOpen = () => call('return vscode.window.tabGroups.all.flatMap((g) => g.tabs).some((x) => /proposed change/.test(x.label));');
  try {
    const opened = await cx.codexPage(t, { FAKE_CODEX_EXTRA: DIFF_EDIT, FAKE_CODEX_DIFF_DIR: work, FAKE_CODEX_DIFF_ANSWER: answerFile }, 'Diff answers stand-in');
    if (!check(!!opened, 'a new Codex conversation on the stand-in app-server opens in a tab')) return;
    const { chat } = opened;
    await cx.pageSettled(t, chat);
    await chat.click('#input', { timeout: 10000 }).catch(() => {});
    await page.keyboard.type(TEXT, { delay: 2 });
    await page.keyboard.press('Enter');
    const view = await until(() => chat.$('#log .permission:not(.settled) button.diff:not([hidden])'), 30000);
    if (!check(!!view, 'the stand-in\'s request to add a file comes as a card with View diff')) return;
    await view.click();
    await focusDiffGroup(call);
    const button = await page.waitForSelector(`${TITLE_ACTIONS} [aria-label="Allow All Edits"]`, { timeout: 15000 }).catch(() => null);
    const names = await page.evaluate(titleActions, TITLE_ACTIONS);
    check(!!button && names.includes('Allow Once') && names.includes('Deny') && !names.includes('Allow in This Project'),
      'the diff\'s title bar has Allow Once, Allow All Edits and Deny, the card\'s words, and no Allow in This Project', names);
    if (!button) return;
    await shot('cx-diff-01-all-edits', { features: ['codex-diff-title-bar'],
      expect: 'A diff editor "all-edits.txt (proposed change)" beside the Codex conversation, its added line "Kept for the title bar."; at the right end of its tab row, first among the title bar\'s buttons, a check (Allow Once), a double check (Allow All Edits) and a cross (Deny). No button is named Allow in This Project.' });
    await viaUi('agentTower.chat.diffAllowAllEdits', () => page.locator(`${TITLE_ACTIONS} [aria-label="Allow All Edits"]`).first().click());
    const got = await until(() => { const a = answer(); return a === undefined ? null : a; }, 15000, 200);
    check(!!got && got.decision === 'acceptForSession', 'Allow All Edits sends Codex acceptForSession, the card\'s Allow all edits', got);
    const closed = await until(async () => (!(await diffOpen()) ? true : null), 10000);
    check(!!closed, 'and the diff closes');
    const replied = await until(() => chat.evaluate(() => ((document.getElementById('log').innerText || '').includes('Edit acceptForSession.') ? true : null)), 15000);
    check(!!replied, 'the stand-in\'s reply says the edit was allowed for the rest of the conversation');
    await cx.closeTab(call, opened.uri);
  } finally {
    await cx.dropStandIn(call);
  }
}

/* However the step ends, its tab is closed by its id (lib/own-tabs.js). */
module.exports = { run: ownTabsClosed(run) };
