// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An OpenCode page's Export session, for test/vscode/chat/run.js on the run's fake backend (lib/opencode-turns.js),
 * opened as a Claude Code page's is (lib/t5-signin.js exportSession; chat/media/session-export.js). A turn plays a
 * command that prints, a read that fails, an edit whose request the step allows, a reply and an error that ends it; then:
 *   OX1  the command menu has Export session under Session, "Copy or save as Markdown" beside it, and picking it opens
 *        the dialog "Export session" with "Markdown, N characters", Copy to clipboard (the main button, with the focus)
 *        and Save to file;
 *   OX2  Copy to clipboard says "Copied to clipboard", and the clipboard holds N characters of Markdown as OpenCode's
 *        own export writes a session: "## User" with your words, "## Assistant" with each call as "**Tool: name**", its
 *        "**Input:**" and its "**Output:**" or "**Error:**", the request with its answer, the reply and the turn's error,
 *        each where the page shows it;
 *   OX3  Save to file asks where with VS Code's save dialog, starting in the conversation's folder with a name ending in
 *        .md; the step names a file there, the dialog closes and the file holds the same text;
 *   OX4  /export <name> typed in the box writes <name>.md in the conversation's folder at once, with no dialog;
 *   OX5  Esc closes the dialog and gives the message box the focus.
 * The files the step wrote are removed, the simple save dialog's setting put back and the tab closed.
 */
const fs = require('fs');
const path = require('path');
const oc = require('./opencode-turns');
const { readExport, readMenu } = require('./t5-signin');

const ASK = 'Export this one.';
const DONE = 'The sum is fixed now.';
const PRINTED = 'ox-printed-line';
const READ_FAILED = 'File not found: /nowhere/ox.txt';
const PROVIDER = 'Provider error: ox overloaded';
const SAVED = 'ox-export-saved.md';
const TYPED = 'ox-export-typed';
/* The parts the text holds, in the page's order. */
const ORDER = Object.freeze(['## User', ASK, '## Assistant', '**Tool: bash**', '"command": "echo ox"', '**Output:**', PRINTED,
  '**Tool: read**', '**Error:**', READ_FAILED, '**Tool: edit**', '**Permission: edit**', '_Allowed once_', DONE, '**Error:**', PROVIDER]);

/* t: { page, call, check, shot, until, sleep, folder } */
async function run(t) {
  const { page, call, check, shot, until, sleep, folder } = t;
  const setting = (k, v) => call('await vscode.workspace.getConfiguration().update(arg[0], arg[1], vscode.ConfigurationTarget.Global); return true;', [k, v]);
  const simpleWas = await call('return vscode.workspace.getConfiguration().inspect("files.simpleDialog.enable").globalValue;');
  const written = [path.join(folder, SAVED), path.join(folder, `${TYPED}.md`)];
  for (const f of written) fs.rmSync(f, { force: true });
  const c = await oc.open(t);
  if (!c) return;
  try {
    const f = c.f;
    const steps = [
      { type: 'text', delta: 'I will look first.', replyId: 'msg_ox_a' },
      { type: 'toolCall', id: 'ox-sh', name: 'bash', input: { command: 'echo ox', description: 'Print a line' }, replyId: 'msg_ox_a' },
      { type: 'toolResult', id: 'ox-sh', content: PRINTED, isError: false },
      { type: 'toolCall', id: 'ox-rd', name: 'read', input: { filePath: '/nowhere/ox.txt' }, replyId: 'msg_ox_a' },
      { type: 'toolResult', id: 'ox-rd', content: READ_FAILED, isError: true },
      { type: 'toolCall', id: 'ox-ed', name: 'edit', input: { filePath: path.join(folder, 'ox-sum.js'), oldString: 'a - b', newString: 'a + b' }, replyId: 'msg_ox_b' },
      { type: 'permission', requestId: 'ox-perm', toolId: 'ox-ed', request: { kind: 'edit', tool: 'edit', summary: 'Edit ox-sum.js', path: path.join(folder, 'ox-sum.js') } },
      { type: 'toolResult', id: 'ox-ed', content: 'Edit applied successfully.', isError: false },
      { type: 'text', delta: DONE, replyId: 'msg_ox_b' },
      { type: 'turnEnd', reason: 'error', error: { kind: 'unavailable', message: PROVIDER } },
    ];
    await c.play(steps, '', ASK);
    const allow = f.locator('#log .permission:not(.settled) .perm-actions > button[data-decision="allowOnce"]').first();
    const asked = await allow.waitFor({ state: 'visible', timeout: 30000 }).then(() => true, () => false);
    if (!check(asked, 'the turn asks to edit ox-sum.js with its card', (await c.state()).log.slice(-400))) return;
    await allow.click();
    const ended = await until(async () => { const s = await c.state().catch(() => null); return s && s.status === 'idle' && s.log.includes(DONE) && s.log.includes('ox overloaded') ? s : null; }, 60000, 300);
    if (!check(!!ended, 'the turn of a command, a failed read and an allowed edit ends in an error', ended || (await c.state()).log.slice(-400))) return;
    oc.drewCleanly(check, ended, 'the turn to export');

    // OX1. Export session from the command menu opens its dialog.
    await f.fill('#input', '/');
    const menu = await until(async () => { const m = await f.evaluate(readMenu); return m.open && m.rows.length ? m : null; }, 10000);
    const row = menu ? menu.rows.find((r) => r.name === 'Export session') : null;
    const note = await f.evaluate(() => { const r = [...document.querySelectorAll('#menu .menu-item')].find((x) => (x.querySelector('.menu-name') || {}).textContent === 'Export session'); return r ? r.textContent : ''; });
    check(!!row && row.section === 'Session' && note.includes('Copy or save as Markdown'), 'OX1: the command menu has Export session under Session, "Copy or save as Markdown" beside it', { menu, note });
    await f.locator('#menu .menu-item', { has: f.locator('.menu-name', { hasText: /^Export session$/ }) }).first().click();
    const d = await until(async () => { const r = await f.evaluate(readExport); return r.open ? r : null; }, 10000);
    const box = await f.inputValue('#input');
    check(!!d && d.title === 'Export session' && /^Markdown, [\d,]+ characters$/.test(d.size)
      && JSON.stringify((d.buttons || []).map((b) => [b.text, b.primary])) === JSON.stringify([['Copy to clipboard', true], ['Save to file', false]]) && d.buttons[0].focused && box === '',
    'OX1: Export session opens the dialog "Export session" with "Markdown, N characters", Copy to clipboard (the main button, with the focus) and Save to file; the box keeps nothing of the slash', { d, box });
    await shot('opencode-export-01-dialog', { features: ['opencode-export-session'], part: c.EDITOR,
      expect: 'An OpenCode chat tab, dimmed, with a dialog over it, centred across the page and from top to bottom, as on a Claude Code page: the title "Export session" with a × at its right, the line "Markdown, N characters" (N a number in the thousands or hundreds), and two buttons, "Copy to clipboard" filled in the button colour with a focus ring and "Save to file" outlined beside it.' });

    // OX2. Copy to clipboard copies the whole conversation in order.
    await call('await vscode.env.clipboard.writeText(""); return true;');
    await f.locator('.cl-export-actions button', { hasText: 'Copy to clipboard' }).first().click();
    const copied = await until(async () => { const r = await f.evaluate(readExport); return r.open && r.status === 'Copied to clipboard' ? r : null; }, 10000);
    const clip = String(await call('return vscode.env.clipboard.readText();') || '');
    const want = Number(String((d && d.size) || '').replace(/[^\d]/g, ''));
    let at = -1;
    const places = ORDER.map((p) => { const i = clip.indexOf(p, at + 1); if (i >= 0) at = i; return i; });
    check(!!copied && !copied.warn && clip.length === want && clip.startsWith('# ') && places.every((i) => i >= 0),
      'OX2: Copy to clipboard says "Copied to clipboard", and the clipboard holds the N characters: your message, each call with its input and its output or error, the request with its answer, the reply and the turn\'s error, in the page\'s order',
      { dialog: copied || await f.evaluate(readExport), length: clip.length, want, missing: ORDER.filter((p, i) => places[i] < 0), clip: clip.slice(0, 3000) });
    await shot('opencode-export-02-copied', { features: ['opencode-export-session'], part: c.EDITOR,
      expect: 'The same dialog "Export session", still centred, its line now a green check mark and "Copied to clipboard" in place of the count of characters; the two buttons Copy to clipboard and Save to file under it.' });

    // OX3. Save to file asks where and writes the file.
    await setting('files.simpleDialog.enable', true);
    await f.locator('.cl-export-actions button', { hasText: 'Save to file' }).first().click();
    const field = page.locator('.quick-input-widget input.input').first();
    const shown = await field.waitFor({ state: 'visible', timeout: 10000 }).then(() => true, () => false);
    /* VS Code's simple save dialog shows a folder of its own first and the path it was given (the folder and the file's
       name) once it has listed that folder: the value is read once it names a file. */
    const offered = shown ? (await until(async () => { const v = await field.inputValue().catch(() => ''); return /\.md$/.test(v) ? v : null; }, 10000, 200)) || await field.inputValue() : '';
    /* The same folder whatever its links and, on Windows, the case of its letters. */
    const norm = (p) => { const r = path.resolve(String(p || '').replace(/[\\/]+$/, '')); let real = r; try { real = fs.realpathSync(r); } catch (_) { /* as given */ } return process.platform === 'win32' ? real.toLowerCase() : real; };
    check(shown && offered.endsWith('.md') && norm(path.dirname(offered)) === norm(folder), "OX3: Save to file opens VS Code's save dialog in the conversation's folder, offering a name that ends in .md", { offered, folder });
    if (shown) {
      await field.fill(path.join(folder, SAVED));
      await page.keyboard.press('Enter');
    }
    const savedText = await until(() => (fs.existsSync(written[0]) ? fs.readFileSync(written[0], 'utf8') : null), 15000);
    const closed = await until(async () => { const r = await f.evaluate(readExport); return r.open ? null : r; }, 10000);
    check(savedText === clip && !!closed, 'OX3: the file named there holds the same text, and the dialog closes', { saved: savedText && savedText.length, clip: clip.length, closed: !!closed });

    // OX4. /export <name> writes <name>.md at once.
    await f.fill('#input', `/export ${TYPED}`);
    await f.press('#input', 'Enter');
    const typedText = await until(() => (fs.existsSync(written[1]) ? fs.readFileSync(written[1], 'utf8') : null), 15000);
    const none = await f.evaluate(readExport);
    check(typedText === clip && !none.open, `OX4: /export ${TYPED} writes ${TYPED}.md in the conversation's folder at once, with no dialog`, { typed: typedText && typedText.length, clip: clip.length, open: none.open });

    // OX5. Esc closes the dialog.
    await f.fill('#input', '/');
    await until(async () => { const m = await f.evaluate(readMenu); return m.open && m.rows.length ? m : null; }, 10000);
    await f.locator('#menu .menu-item', { has: f.locator('.menu-name', { hasText: /^Export session$/ }) }).first().click();
    await until(async () => { const r = await f.evaluate(readExport); return r.open ? r : null; }, 10000);
    await page.keyboard.press('Escape');
    const gone = await until(async () => { const r = await f.evaluate(readExport); return r.open ? null : r; }, 10000);
    const focus = await f.evaluate(() => document.activeElement === document.getElementById('input'));
    const after = await c.state();
    check(!!gone && focus && after.status === 'idle', 'OX5: Esc closes the dialog and gives the message box the focus', { gone: !!gone, focus, status: after.status });
  } finally {
    await setting('files.simpleDialog.enable', simpleWas).catch(() => {});
    await c.close();
    await sleep(300);
    for (const f of written) fs.rmSync(f, { force: true });
  }
}

module.exports = { run };
