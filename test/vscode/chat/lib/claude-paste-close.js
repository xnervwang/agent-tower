// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Pasted text's editor closed while its Claude Code conversation's editor group is the active one, on the stand-in
 * claude program (lib/t3-replies-common.js), as lib/t3-replies-paste.js closes the editors it opens (its CLOSE_DOC).
 * A paste of more than 50,000 characters goes as a Pasted text card over the message box, and a click on the card
 * opens the words in an Attachment editor beside the conversation. The focus is then put on the conversation's group,
 * which VS Code can make the active one just after such an editor opened: the Attachment editor stays open, and the
 * active editor is now the conversation's tab. Closed by its document, the Attachment editor goes, and the
 * conversation's tab stays open and in front with the card and the words in its box. Enter on the card right after,
 * with the page just given the focus back, opens the words again, and they close the same way.
 */
const common = require('./t3-replies-common');
const paste = require('./t3-replies-paste');

const FOCUS_GROUP = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];

/* The step's checks on conversation `c`; t: { call, check, shot, until }. */
async function steps(t, c) {
  const { call, check, shot, until } = t;
  const k = paste.kit(t, c);
  await c.f.fill('#input', paste.WORDS);
  await c.f.evaluate(paste.pasteInto, paste.PASTE);
  const carded = await until(async () => { const x = await c.f.evaluate(paste.readCards); return x.box.length === 1 && x.box[0].pasted ? x : null; }, 10000);
  if (!check(!!carded, 'the long paste goes as a Pasted text card over the message box', await c.f.evaluate(paste.readCards))) return;

  if (!await k.ready(paste.BOX_CARD, "the box's Pasted text card")) return;
  await c.f.click(paste.BOX_CARD, { timeout: 5000 });
  const first = await k.opened();
  const at = await k.tab();
  if (!check(!!first && !!at && first.column !== at.column, "a click on the card opens the paste in an editor in a group beside the conversation's",
    { first, tab: at, shown: await k.shown() })) return;

  /* The conversation's group made the active one, the Attachment editor still open beside it. */
  const command = FOCUS_GROUP[at.column - 1];
  if (!check(!!command, "the conversation's group is one a command can focus", at)) return;
  await call('await vscode.commands.executeCommand(arg); return true;', `workbench.action.focus${command}EditorGroup`);
  const held = await until(async () => { const x = await k.tab(); return x && x.groupActive && x.front ? x : null; }, 10000);
  const shown = await k.shown();
  check(!!held && Array.isArray(shown) && shown.some((e) => e.uri === first.uri),
    "with the Attachment editor open beside it, the conversation's group is the active one and its tab the active editor", { held, shown });

  if (!await k.close(first, "the Attachment editor, the conversation's group being the active one")) return;
  const kept = await c.f.evaluate(paste.readCards);
  check(kept.box.length === 1 && kept.box[0].pasted && kept.box[0].name === 'Pasted text' && kept.input === paste.WORDS,
    'the conversation keeps its draft: the Pasted text card over the box and the words typed in it', { box: kept.box, input: kept.input.slice(0, 200) });
  await shot('claude-paste-close-01-closed', { features: ['claude-paste-close'], part: common.EDITOR,
    expect: `One editor group, the Claude Code conversation's tab in front of it and no Attachment tab anywhere. Nothing sent yet: the Claude Code name in the middle of the page. In the top part of the message box a card with a file icon and "Pasted text" and a small × at its right; in the box the words "${paste.WORDS}" and nothing else. No red error card.` });

  /* Enter on the card at once, the page having just been given the focus back. */
  if (!await k.ready(paste.BOX_CHIP, "the box's Pasted text card, for a key")) return;
  await c.f.focus(paste.BOX_CHIP, { timeout: 5000 });
  await c.f.press(paste.BOX_CHIP, 'Enter', { timeout: 5000 });
  const again = await k.opened();
  if (!check(!!again, 'Enter on the card right after opens the paste again', await k.shown())) return;
  if (!await k.close(again, 'the Attachment editor Enter opened')) return;
  const still = await c.f.evaluate(paste.readCards);
  check(still.box.length === 1 && still.box[0].pasted && still.input === paste.WORDS, 'and the draft is still there', { box: still.box, input: still.input.slice(0, 200) });
  common.drewCleanly(check, await c.state(), 'the conversation whose Attachment editors closed');
}

/* t: { page, call, check, shot, until, sleep, folder, root } */
async function run(t) {
  await paste.contained(t, 'paste-close', "the Attachment editor closed with the conversation's group active", steps);
}

module.exports = { run };
