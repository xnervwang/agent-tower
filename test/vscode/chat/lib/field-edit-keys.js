// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The editing keys and the right-click menu of the boxes on Agent Tower's pages other than the message box
 * (chat/media/edit-keys.js), for test/vscode/chat/run.js on the fake backend, with an OpenCode conversation's tab in
 * front, a custom editor as VS Code sees it. Each key is pressed with the shortcut of the test machine's system, on
 * macOS the way the window hands it to a webview (lib/box-edit-keys.js keysOf, pressRaw), in four boxes:
 *   name    the conversation's name edited in place in the Conversations list, a side bar webview
 *           (src/page/session-list-page.js editText), which kept every key from the list's page
 *   search  the list's search box, which leaves the keys to VS Code, and VS Code gives Undo and Redo to the tab in front
 *   title   the conversation's title edited in its tab's header (chat/media/claude-page-head.js), which kept every key
 *           from the page
 *   find    the Find bar of its tab (chat/media/claude-find.js), which leaves the keys to VS Code, and VS Code gives
 *           Undo and Redo to the tab itself
 * In each box: Select All selects the box's words and nothing else; words typed replace them; Undo takes them back and
 * Redo brings them back (with Ctrl+Y too off a Mac); copy puts the selection on the clipboard; paste puts the
 * clipboard's words at the caret; cut takes the selection out onto the clipboard. Then the box's right-click menu has
 * VS Code's own boxes' items in their groups, Undo and Redo, Cut, Copy and Paste, and Select All, and Select All, Paste,
 * Undo and Redo picked there act in the box, a name or a title being edited staying open meanwhile. The box's words and
 * the clipboard are read back after each. A row's right-click still opens the list's own menu.
 *
 * The page keeps one history of edits for all its boxes, so more: with words typed in the message box, Undo and Redo
 * in the title just opened, by their keys and from its menu, leave those words as they are, the title open and with
 * the keyboard; Undo in a name edited a second time on the same page, and in the Find bar opened again, takes back
 * nothing of the time before; and a name being edited in the list when the activity bar's Explorer is clicked, which
 * drops the list's page, is the conversation's name once the list is back, Enter never pressed.
 */
const { keysOf, pressRaw } = require('./box-edit-keys');
const opencode = require('./opencode-turns');
const sessionList = require('./session-list');
const { helpers } = require('./window');

const KEYS = keysOf(process.platform);
/* The conversation's title, and so the words of the name and the title boxes; the words put in the search box and the
   Find bar. */
const WORDS = 'alpha beta';
const TYPED = 'gamma';
/* Words typed in the message box before the title is opened; the name typed in the list before the side bar is
   switched away. */
const DRAFT = 'a draft';
const AWAY = 'renamed away';
const MENU = '.context-view .monaco-menu';
/* The groups of VS Code's own boxes' right-click menu (src/vs/workbench/browser/actions/textInputActions.ts). */
const OWN_MENU = Object.freeze([['Undo', 'Redo'], ['Cut', 'Copy', 'Paste'], ['Select All']]);
const SIDEBAR = '#workbench\\.parts\\.sidebar';
/* The activity bar's Explorer, and the title of the view container the side bar shows. */
const EXPLORER = '#workbench\\.parts\\.activitybar li.action-item:has(.codicon-explorer-view-icon)';
const SIDEBAR_TITLE = '#workbench\\.parts\\.sidebar .composite.title h2';
const EDITOR = '#workbench\\.parts\\.editor';

/* In the workbench: for each group of the shown menu, the words of its items in order. */
function groupsOf(items) {
  const groups = [[]];
  for (const li of items) {
    const a = li.querySelector('.action-label');
    const words = a ? (a.innerText || a.getAttribute('aria-label') || '').trim() : '';
    if (!words || li.classList.contains('separator') || a.classList.contains('separator')) {
      if (groups[groups.length - 1].length) groups.push([]);
    } else groups[groups.length - 1].push(words);
  }
  return groups.filter((g) => g.length);
}

/* Whether `groups` has VS Code's own boxes' groups one after the other. */
function hasOwnMenu(groups) {
  const at = (groups || []).findIndex((g) => JSON.stringify(g) === JSON.stringify(OWN_MENU[0]));
  return at >= 0 && OWN_MENU.every((g, i) => JSON.stringify(groups[at + i]) === JSON.stringify(g));
}

/* In a page: the box `sel` names: its words, its selection as offsets in them (-1 when the selection is not in it),
   whether it has the focus, whether a selection is outside it, whether its words are still edited in place, and how
   many elements it holds. */
function boxNow(sel) {
  const el = document.querySelector(sel);
  if (!el) return null;
  const focused = document.activeElement === el;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    return { text: el.value, start: el.selectionStart, end: el.selectionEnd, focused, outside: false, editing: true, elements: 0 };
  }
  const s = window.getSelection();
  let start = -1;
  let end = -1;
  let outside = false;
  if (s && s.rangeCount) {
    const r = s.getRangeAt(0);
    if (el.contains(r.startContainer) && el.contains(r.endContainer)) {
      const pre = document.createRange();
      pre.selectNodeContents(el);
      pre.setEnd(r.startContainer, r.startOffset);
      start = pre.toString().length;
      end = start + r.toString().length;
    } else if (!r.collapsed) outside = true;
  }
  return { text: el.textContent, start, end, focused, outside, editing: el.isContentEditable, elements: el.children.length };
}

/* In a page: puts the keyboard in box `sel` with the caret at `at` of its words, at their end for -1. */
function caretIn([sel, at]) {
  const el = document.querySelector(sel);
  if (!el) return false;
  el.focus();
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    const n = at < 0 ? el.value.length : at;
    el.setSelectionRange(n, n);
    return true;
  }
  const r = document.createRange();
  r.selectNodeContents(el);
  r.collapse(at < 0 ? false : true);
  if (at > 0) {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let left = at;
    for (let t = walk.nextNode(); t; t = walk.nextNode()) {
      if (left <= t.length) { r.setStart(t, left); r.collapse(true); break; }
      left -= t.length;
    }
  }
  const s = window.getSelection();
  s.removeAllRanges();
  s.addRange(r);
  return true;
}

/* In a page: the words of box `sel` set to `words`, as a script sets them, so that they are no step of its history. */
function wordsIn([sel, words]) {
  const el = document.querySelector(sel);
  if (!el) return false;
  el.focus();
  el.value = words;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

/* In a page: whether box `sel` has the keyboard: the page has it, and the box is the element that does. */
function hasKeys(sel) {
  const x = document.querySelector(sel);
  return !!x && document.hasFocus() && document.activeElement === x;
}

/* t: { page, call, ext, check, shot, until, sleep } */
async function run(t) {
  const { page, call, ext, check, shot, until, sleep } = t;
  const { viaUi } = helpers(call);
  const cdp = KEYS.mac ? await page.context().newCDPSession(page) : null;
  const press = async (combo) => { if (cdp && KEYS.raw.includes(combo)) await pressRaw(cdp, combo); else await page.keyboard.press(combo); };
  const clip = () => call('return vscode.env.clipboard.readText();').catch(() => null);
  const clipIs = async (words) => !!(await until(async () => ((await clip()) === words ? true : null), 3000, 100));
  /* Closes VS Code's menu when one is open; with none, Escape would be the box's, and end a name's editing. */
  const menuShown = () => page.evaluate(() => [...document.querySelectorAll('.context-view .monaco-menu, .context-view-block')].some((e) => e.getClientRects().length > 0)).catch(() => false);
  const closeMenu = async () => {
    if (!await menuShown()) return;
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => ![...document.querySelectorAll('.context-view .monaco-menu, .context-view-block')].some((e) => e.getClientRects().length > 0),
      null, { timeout: 5000 }).catch(() => {});
  };
  /* Opens the menu by a right click in box `sel` of page `f`, waits for `item` in it and gives its groups. A right click
     that opens no menu at all is tried once more, as a menu closes as it opens when the window loses the focus
     meanwhile. */
  const menuIn = async (f, sel, item) => {
    for (let i = 0; i < 2; i++) {
      const clicked = await f.locator(sel).click({ button: 'right', timeout: 5000 }).then(() => true, () => false);
      if (!clicked) return [];
      const shown = await page.locator(`${MENU} .action-label`, { hasText: item }).first().waitFor({ state: 'visible', timeout: 5000 }).then(() => true, () => false);
      if (shown || i) break;
      await closeMenu();
    }
    return page.locator(`${MENU} .actions-container > li`).evaluateAll(groupsOf).catch(() => []);
  };
  /* Picks `item` from the open menu with the keyboard: Down until the item is the one marked, then Enter. VS Code's
     menu takes a mouse click only once it has been open 100 ms (base/browser/ui/menu/menu.ts, "Add mouse up listener
     later"), which nothing on the page shows, and Enter from the start. Whether it was picked. */
  const marked = () => page.evaluate((m) => {
    const a = document.querySelector(`${m} .action-item.focused .action-label, ${m} .focused > .action-menu-item .action-label`);
    return a ? (a.innerText || a.getAttribute('aria-label') || '').trim() : '';
  }, MENU).catch(() => '');
  const pick = async (item) => {
    for (let i = 0; i < 16; i++) {
      if ((await marked()) === item) { await page.keyboard.press('Enter'); return true; }
      await page.keyboard.press('ArrowDown');
    }
    return false;
  };

  /* The keys, then the menu, in box `sel` of page `f`, box `name`, which holds `words` and has the keyboard; `open()`
     tells whether a name or a title is still being edited. */
  const box = async (f, sel, name, words, open = null, leaveOpen = false) => {
    const read = () => f.evaluate(boxNow, sel).catch((e) => ({ error: e.message }));
    /* Reads the box until `want` is true of the reading or `ms` pass, as VS Code carries out its side of a key a moment
       after the key. */
    const settle = async (want, ms = 3000) => {
      let last = null;
      const got = await until(async () => { last = await read(); return last && !last.error && want(last) ? last : null; }, ms, 50);
      return { r: got || last, held: !!got };
    };
    const expect = async (what, combo, want, ms) => {
      if (combo) await press(combo);
      const { r, held } = await settle(want, ms);
      return check(held, `${name}: ${what}${combo ? ` (${combo})` : ''}`, r);
    };
    const all = (w) => (r) => r.text === w && r.start === 0 && r.end === w.length && !r.outside && r.focused;

    // The keys.
    await f.evaluate(caretIn, [sel, 3]);
    await expect('Select All selects the box\'s words and nothing else', KEYS.selectAll, all(words));
    await page.keyboard.type(TYPED, { delay: 10 });
    await expect('words typed replace them', '', (r) => r.text === TYPED);
    /* One Undo takes back all the letters typed: the browser keeps them one step of its history while the page changes
       no node as they are typed (the list's titles and counts, the Find bar's count). */
    const undone = (r) => r.text === words;
    await expect('Undo takes them back, all the letters typed at once', KEYS.undo, undone);
    await expect('Redo brings them back', KEYS.redo, (r) => r.text === TYPED);
    if (!KEYS.mac) {
      await expect('Undo again', KEYS.undo, undone);
      await expect('and Ctrl+Y redoes too', KEYS.redoY, (r) => r.text === TYPED);
    }
    await expect('Select All', KEYS.selectAll, all(TYPED));
    await press(KEYS.copy);
    check(await clipIs(TYPED), `${name}: copy puts the selection on the clipboard (${KEYS.copy})`, await clip());
    await f.evaluate(caretIn, [sel, -1]);
    const twice = `${TYPED}${TYPED}`;
    await expect('paste puts the clipboard\'s words at the caret, as words alone', KEYS.paste, (r) => r.text === twice && r.start === twice.length && r.elements === 0);
    await expect('Select All', KEYS.selectAll, all(twice));
    await expect('cut takes the selection out', KEYS.cut, (r) => r.text === '');
    check(await clipIs(twice), `${name}: and puts it on the clipboard (${KEYS.cut})`, await clip());
    await expect('and paste puts it back', KEYS.paste, (r) => r.text === twice);

    // The right-click menu.
    const menuOn = (item) => menuIn(f, sel, item);
    const still = async (what) => { if (open) check(await open(), `${name}: ${what}, the box is still being edited`); };
    /* For a failure's evidence: the items the page was sent from the menu, and whether VS Code has the commands. */
    await f.evaluate(() => {
      window.__fekHeard = [];
      window.__fekTrace = [];
      if (window.__fekTraced) return;
      window.__fekTraced = true;
      const t0 = performance.now();
      const at = () => Math.round(performance.now() - t0);
      const who = (x) => (!x ? '' : x === window ? 'window' : x === document.body ? 'body' : `${x.tagName}.${String(x.className || '').split(' ')[0]}`);
      const note = (what, x) => { if (window.__fekTrace.length < 80) window.__fekTrace.push(`${at()} ${what} ${who(x)} active=${who(document.activeElement)} hasFocus=${document.hasFocus()}`); };
      window.addEventListener('message', (e) => { if (e.data && e.data.type === 'agentTowerEditCommand') { window.__fekHeard.push(e.data.command); note(`command:${e.data.command}`, null); } });
      for (const ev of ['focus', 'blur']) window.addEventListener(ev, (e) => note(`${ev}${e.target === window ? ':window' : ''}`, e.target), true);
      document.addEventListener('contextmenu', (e) => note('contextmenu', e.target), true);
      new MutationObserver(() => note(`bodyClass:${document.body.classList.contains('vscode-context-menu-visible') ? 'menu' : 'none'}`, null)).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }).catch(() => {});
    const heard = () => f.evaluate(() => ({ heard: window.__fekHeard || null, trace: (window.__fekTrace || []).slice(-24) })).catch((e) => e.message);
    const known = await call('const c = await vscode.commands.getCommands(true); return ["agentTower.editUndo", "agentTower.editRedo", "agentTower.editSelectAll"].filter((x) => c.includes(x));').catch(() => null);
    const byMenu = async (what, want, picked) => {
      const { r, held } = await settle(want);
      return check(held && picked, `${name}: ${what}`, { box: r, picked, heard: await heard(), known });
    };
    const groups = await menuOn('Select All');
    check(hasOwnMenu(groups), `${name}: a right click in the box opens a menu with VS Code's own boxes' items: Undo and Redo, Cut, Copy and Paste, Select All`, groups);
    const selectallPicked = await viaUi('agentTower.editSelectAll', () => pick('Select All'));
    await byMenu('Select All picked from the menu selects the box\'s words', all(twice), selectallPicked);
    await still('with the menu closed');
    await call('await vscode.env.clipboard.writeText(arg); return true;', words);
    await menuOn('Paste');
    check(await pick('Paste'), `${name}: the menu has Paste to pick`);
    await byMenu('Paste picked from the menu puts the clipboard\'s words in place of the selection', (r) => r.text === words, true);
    await menuOn('Undo');
    const undoPicked = await viaUi('agentTower.editUndo', () => pick('Undo'));
    await byMenu('Undo picked from the menu takes the paste back', (r) => r.text === twice, undoPicked);
    await menuOn('Redo');
    const redoPicked = await viaUi('agentTower.editRedo', () => pick('Redo'));
    await byMenu('Redo picked from the menu brings it back', (r) => r.text === words, redoPicked);
    await still('after Undo and Redo from the menu');
    /* For a picture, the menu open again. */
    if (leaveOpen) await menuOn('Select All');
    return groups;
  };
  /* Runs part `what` of the step; an error in it fails that part and the next part runs. */
  const part = async (what, fn) => { try { await fn(); } catch (e) { check(false, `${what}: the part ran to its end`, String((e && e.message) || e).split('\n')[0]); await closeMenu().catch(() => {}); } };

  const oc = await opencode.open(t);
  if (!oc || !oc.f) return;
  const h = sessionList.create(t);
  try {
    /* A conversation with a message, titled WORDS, in a tab in front. */
    await oc.send('Say: edit keys');
    await until(async () => { const s = await ext('return api.test.snapshot(arg);', oc.id); return s && s.activity === 'stopped' && s.lastReplyAt; }, 30000);
    await ext('return api.test.source.runSessionAction("rename", [arg[0]], { title: arg[1] });', [oc.id, WORDS]);
    const front = () => call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return !!x && x.input instanceof vscode.TabInputCustom;');

    // The name in the Conversations list.
    if (!check(!!await h.show(), "Agent Tower's Conversations list opens")) return;
    const row = await h.wait((r) => { const x = h.find(r, oc.id); return !!x && x.title === WORDS; }, 20000);
    if (check(!!row, `the conversation is listed as "${WORDS}"`, row || await h.rows())) {
      check(await front(), 'its tab, a custom editor, is the editor in front', await call('const x = vscode.window.tabGroups.activeTabGroup.activeTab; return x && x.label;'));
      await h.act(oc.id, 'rename');
      const NAME = '.sl-title.sl-editing';
      const editing = () => h.sl.evaluate((s) => !!document.querySelector(s), NAME).catch(() => false);
      if (check(!!await until(async () => (await editing()) || null, 5000), 'Rename puts the name in a box')) await part('the name in the list', async () => {
        await box(h.sl, NAME, 'the name in the list', WORDS, editing, true);
        await shot('fek1-name-menu', { features: ['box edit menu', 'box edit keys'], part: SIDEBAR,
          expect: `The Conversations list in the side bar, a conversation's name being edited in place and holding "${WORDS}", and over it VS Code's right-click menu with, in three groups, Undo and Redo, then Cut, Copy and Paste, then Select All.` });
        await closeMenu();
        check(!!await until(() => h.sl.evaluate(hasKeys, NAME).catch(() => false), 5000), 'once the menu closes, the name being edited has the keyboard again',
          await h.sl.evaluate(() => (window.__fekTrace || []).slice(-10)).catch((e) => e.message));
        await page.keyboard.press('Escape');
        check(!!await until(async () => (!(await editing()) ? true : null), 5000), 'Escape leaves the name as it was');
        /* The row's own menu is the list's, not VS Code's. */
        await h.row(oc.id).click({ button: 'right' });
        const items = await h.menu();
        const vs = await page.locator(`${MENU} .action-label`).count().catch(() => 0);
        check(!!items && items.length > 0 && items.some((x) => /^Rename/.test(x)) && vs === 0, 'a right click on the row still opens the list\'s own menu, with Rename in it', { items, vs });
        await h.done();
      });
      if (await editing()) await page.keyboard.press('Escape');

      /* A name being edited when the side bar is switched away, by a click on the activity bar's Explorer: the name typed
         is kept, as VS Code's own Explorer keeps a name being edited once the focus leaves it, though the list's page is
         dropped with the side bar. */
      await part('the name in the list, the side bar switched away', async () => {
        await h.act(oc.id, 'rename');
        if (!check(!!await until(async () => (await editing()) || null, 5000), 'the side bar switched away: Rename puts the name in a box')) return;
        /* The name was edited on this page before: Undo takes back nothing of that time. */
        await press(KEYS.undo);
        const again = await h.sl.evaluate(boxNow, NAME).catch((e) => ({ error: e.message }));
        check(!!again && again.text === WORDS && again.editing && again.focused, `the name edited a second time: Undo (${KEYS.undo}) before anything is typed leaves "${WORDS}" as it is`, again);
        await page.keyboard.type(AWAY, { delay: 10 });
        const typed = await h.sl.evaluate(boxNow, NAME).catch((e) => ({ error: e.message }));
        if (!check(!!typed && typed.text === AWAY && typed.editing, `the side bar switched away: "${AWAY}" typed in the name`, typed)) return;
        await page.locator(EXPLORER).first().click();
        const shown = () => page.evaluate((s) => { const x = document.querySelector(s); return x ? x.textContent.trim() : ''; }, SIDEBAR_TITLE).catch(() => '');
        check(!!await until(async () => ((await shown()) === 'Explorer' ? true : null), 5000), 'a click on the activity bar\'s Explorer shows the Explorer in the side bar', await shown());
        if (!check(!!await h.show(), 'the Conversations list opens again')) return;
        const back = await h.wait((r) => (h.find(r, oc.id) || {}).title === AWAY, 10000);
        check(!!back, `once the list is back, the conversation is named "${AWAY}", the words typed, with Enter never pressed`, (h.find(await h.rows().catch(() => []), oc.id) || null));
        await ext('return api.test.source.runSessionAction("rename", [arg[0]], { title: arg[1] });', [oc.id, WORDS]);
        check(!!await h.wait((r) => (h.find(r, oc.id) || {}).title === WORDS, 10000), `the conversation is named "${WORDS}" again for the parts after`);
      });

      // The list's search box.
      await call('return vscode.commands.executeCommand("agentTower.searchSessions");');
      const SEARCH = '.sl-search input';
      if (check(!!await until(() => h.sl.evaluate((s) => { const i = document.querySelector(s); return !!i && document.activeElement === i; }, SEARCH).catch(() => false), 5000), 'Search puts the keyboard in the list\'s search box')) {
        await part('the list\'s search box', async () => {
          await h.sl.evaluate(wordsIn, [SEARCH, WORDS]);
          await box(h.sl, SEARCH, 'the list\'s search box', WORDS);
        });
        await h.sl.evaluate(wordsIn, [SEARCH, '']).catch(() => {});
        await page.keyboard.press('Escape');
      }
    }

    // The title in the tab's header.
    await call('await vscode.commands.executeCommand("workbench.action.focusActiveEditorGroup"); return true;');
    const TITLE = '#pageHead .title-input';
    const head = oc.f.locator('#pageHead .title-text').first();
    if (check(await head.count() > 0, 'the tab\'s header has the conversation\'s title')) {
      await head.click();
      const titled = () => oc.f.evaluate((s) => !!document.querySelector(s), TITLE).catch(() => false);
      if (check(!!await until(async () => (await titled()) || null, 5000), 'a click on the title puts it in a box')) {
        await part('the title in the tab\'s header', async () => {
          /* The words set as a script sets them, whatever the title is now. */
          await oc.f.evaluate(wordsIn, [TITLE, WORDS]);
          await box(oc.f, TITLE, 'the title in the tab\'s header', WORDS, titled);
        });
        if (await titled()) {
          check(!!await until(() => oc.f.evaluate(hasKeys, TITLE).catch(() => false), 5000), 'once the menu closes, the title being edited has the keyboard again');
          await page.keyboard.press('Escape');
          check(!!await until(async () => (!(await titled()) ? true : null), 5000), 'Escape leaves the title as it was');
        }
      }

      /* The page keeps one history of edits for all its boxes. Undo and Redo in the title just opened, which has no edit
         of its own yet, change nothing: the words last typed in the message box stay, and the title keeps the keyboard
         and stays open. */
      await part('Undo in the title just opened', async () => {
        const MSG = '#input';
        const said = () => oc.f.evaluate((s) => { const x = document.querySelector(s); return x ? x.value : null; }, MSG).catch(() => null);
        await oc.f.click(MSG);
        await page.keyboard.type(DRAFT, { delay: 10 });
        if (!check(!!await until(async () => ((await said()) === DRAFT ? true : null), 3000), `words typed in the message box: "${DRAFT}"`, await said())) return;
        await head.click();
        if (!check(!!await until(async () => (await titled()) || null, 5000), 'a click on the title puts it in a box again')) return;
        const stays = async (what) => {
          const now = { message: await said(), open: await titled(), keys: await oc.f.evaluate(hasKeys, TITLE).catch(() => false) };
          check(now.message === DRAFT && now.open && now.keys, `the title just opened: ${what} leaves the message box's words as they were, the title open and with the keyboard`, now);
        };
        await press(KEYS.undo);
        await stays(`Undo (${KEYS.undo})`);
        await press(KEYS.redo);
        await stays(`Redo (${KEYS.redo})`);
        /* The items the page hears from the menu, by a listener added after the page's own, which has carried an item out
           by the time this one hears it. */
        await oc.f.evaluate(() => {
          window.__fekItems = [];
          if (!window.__fekItemsOn) window.addEventListener('message', (e) => { if (e.data && e.data.type === 'agentTowerEditCommand') window.__fekItems.push(e.data.command); });
          window.__fekItemsOn = true;
        }).catch(() => {});
        for (const [item, command] of [['Undo', 'undo'], ['Redo', 'redo']]) {
          await menuIn(oc.f, TITLE, item);
          const picked = await viaUi(`agentTower.edit${item}`, () => pick(item));
          const heard = await until(() => oc.f.evaluate((c) => (window.__fekItems || []).includes(c), command).catch(() => false), 5000);
          check(picked && !!heard, `the title just opened: ${item} is picked from its menu and reaches the page`, { picked, heard });
          await stays(`${item} from its menu`);
        }
        await closeMenu();
        await page.keyboard.press('Escape');
        check(!!await until(async () => (!(await titled()) ? true : null), 5000), 'the title just opened: Escape closes it');
        await oc.f.evaluate(wordsIn, [MSG, '']).catch(() => {});
      });
    }

    // The Find bar of the tab.
    await oc.f.click('#log').catch(() => {});
    await call('return vscode.commands.executeCommand("agentTower.chat.findInConversation");');
    const FIND = '#claudeFind input';
    if (check(!!await until(() => oc.f.evaluate((s) => { const i = document.querySelector(s); return !!i && !i.closest('[hidden]') && document.activeElement === i; }, FIND).catch(() => false), 5000), 'Find in Conversation puts the keyboard in the tab\'s Find bar')) {
      check(await front(), 'with the conversation\'s tab, a custom editor, in front');
      await part('the Find bar', async () => {
        await oc.f.evaluate(wordsIn, [FIND, WORDS]);
        await box(oc.f, FIND, 'the Find bar', WORDS, null, true);
      });
      await shot('fek2-find-menu', { features: ['box edit menu', 'box edit keys'], part: EDITOR,
        expect: `An OpenCode conversation in a tab with its Find bar open under the tab's title, the bar's box holding "${WORDS}", and over it VS Code's right-click menu with Undo and Redo, then Cut, Copy and Paste, then Select All, among the page's own items.` });
      await closeMenu();
      /* The count's words are a text node of its own (chat/media/claude-find.js); empty, it takes no room. */
      await oc.f.evaluate(wordsIn, [FIND, '']).catch(() => {});
      const bare = await until(() => oc.f.evaluate(() => {
        const c = document.querySelector('#claudeFind .cf-count');
        if (!c || c.textContent !== '') return null;
        const s = getComputedStyle(c);
        return { empty: c.matches(':empty'), pad: `${s.paddingLeft} ${s.paddingRight}` };
      }).catch(() => null), 3000);
      check(!!bare && bare.empty && bare.pad === '0px 0px', 'the Find bar: its field emptied, its count is empty and has no padding', bare);
      /* Opened again, the bar keeps its words, and Undo takes back nothing typed the time before. */
      await oc.f.evaluate(caretIn, [FIND, -1]);
      await page.keyboard.type('needle', { delay: 10 });
      const findNow = () => oc.f.evaluate(boxNow, FIND).catch((e) => ({ error: e.message }));
      const typedIn = await findNow();
      await page.keyboard.press('Escape');
      const closed = await until(() => oc.f.evaluate((s) => { const i = document.querySelector(s); return !!i && !!i.closest('[hidden]'); }, FIND).catch(() => false), 5000);
      await call('return vscode.commands.executeCommand("agentTower.chat.findInConversation");');
      const reopened = await until(() => oc.f.evaluate((s) => { const i = document.querySelector(s); return !!i && !i.closest('[hidden]') && document.activeElement === i; }, FIND).catch(() => false), 5000);
      if (check(!!typedIn && typedIn.text === 'needle' && !!closed && !!reopened, 'the Find bar: "needle" typed, Escape closes it and Find in Conversation opens it again', { typedIn, closed, reopened })) {
        await press(KEYS.undo);
        const kept = await findNow();
        check(!!kept && kept.text === 'needle' && kept.focused, `the Find bar opened again: Undo (${KEYS.undo}) leaves "needle", typed the time before`, kept);
      }
      await oc.f.evaluate(wordsIn, [FIND, '']).catch(() => {});
      await page.keyboard.press('Escape');
    }
  } finally {
    await closeMenu().catch(() => {});
    await oc.close();
    if (cdp) await cdp.detach().catch(() => {});
  }
  await sleep(200);
}

module.exports = { run, groupsOf, hasOwnMenu, OWN_MENU, WORDS };
