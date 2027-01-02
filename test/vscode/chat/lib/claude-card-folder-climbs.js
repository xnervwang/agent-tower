// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The folder Claude Code's request card names for a Write whose path, past the conversation's folder, has a ".." name
 * in it, as the Claude Code panel's new look names it, for test/vscode/chat/run.js on the stand-in claude program
 * (helper/stand-in-turns/claude-card-folder-climbs.js; chat/media/claude-request-card.js folderOf): created/../a/notes.txt
 * in the conversation's folder (backslashes on Windows) is taken to be outside it, and the folder line names the folder
 * in full, the conversation's folder first and the ".." kept, not created/../a. In Dark Modern; the tab is put back and
 * the write declined.
 */
const path = require('path');
const common = require('./t3-replies-common');
const { readFolder } = require('./claude-card-folder-runs');
const { CLIMBS, pathAsked } = require('../helper/stand-in-turns/claude-card-folder-climbs');

/* t: { page, call, check, shot, until, folder, root } */
async function run(t) {
  const { call, check, shot, until, folder } = t;
  const themeWas = await call('return vscode.workspace.getConfiguration().inspect("workbench.colorTheme").globalValue;');
  const theme = (name) => call('await vscode.workspace.getConfiguration().update("workbench.colorTheme", arg, vscode.ConfigurationTarget.Global); return true;', name);
  await theme('Default Dark Modern');
  const c = await common.open(t, 'card-folder-climbs');
  if (!c) { await theme(themeWas === undefined ? null : themeWas).catch(() => {}); return; }
  try {
    await c.send('[turn:claude-card-folder-climbs] Create the notes file.');
    /* The path as the stand-in asked for it, from the conversation's folder as the program has it, which the card's
       hover shows: the folder line names all of it but the file's name. */
    const relative = CLIMBS.parts.slice(0, -1).join(path.sep);
    const x = (await until(async () => { const v = await c.f.evaluate(readFolder, relative).catch(() => null); return v && v.folder ? v : null; }, 30000, 200))
      || await c.f.evaluate(readFolder, relative).catch(() => null);
    const asked = x ? x.title : pathAsked(folder);
    const want = asked.slice(0, asked.length - CLIMBS.parts[CLIMBS.parts.length - 1].length - 1);
    check(!!x && asked.endsWith(`${path.sep}${CLIMBS.parts.join(path.sep)}`) && x.label === x.title, 'its hover and the words it is read out as are the path as asked, the ".." in it', x && { title: x.title, label: x.label });
    check(!!x && x.folder === want && want.length > relative.length, `the card for ${CLIMBS.parts.join(path.sep)} names its folder in full, ${want}, not ${relative}`, x && { folder: x.folder, want });
    /* As the panel's new look says it of a file outside the conversation's folder whose request opens a folder. */
    const outside = `Outside the ${path.basename(folder)} folder.`;
    check(!!x && x.outside === outside && x.outsideGap >= 0 && x.outsideGap < x.lineHeight, `under the folder line, "${outside}"`, x && { outside: x.outside, gap: x.outsideGap });
    await shot('claude-card-folder-climbs-01-dark', { features: ['claude-card-folder-climbs'], part: common.EDITOR,
      expect: `A Claude Code chat tab in Dark Modern with the card "Allow write to notes.txt?" over the message box. On the line under the title the grey folder in full, from the ${path.sep === '\\' ? 'drive' : 'root'} to "created${path.sep}..${path.sep}a", the two dots kept; under it, after a small warning triangle, "${outside}" in the card's smaller type. Not: the folder "${relative}" alone, no line saying the file is outside the folder.` });
    await c.f.locator('#log .permission:not(.settled) .perm-actions > button[data-decision="deny"]').first().click();
    const ended = await c.ended(CLIMBS.done);
    check(!!ended, 'the write declined, the turn ends', ended && ended.log.slice(-300));
    common.drewCleanly(check, ended, 'the card of a path that climbs out of the folder');
  } finally {
    await theme(themeWas === undefined ? null : themeWas).catch(() => {});
    await c.close();
  }
}

module.exports = { run };
