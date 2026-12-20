// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * pickMenuItem(page, item) clicks `item`, a locator of one item of the menu VS Code draws over the window (a context
 * menu, a tab's menu), the way a person's click takes it. VS Code's menu starts listening for the press on its items
 * 100ms after it draws them (src/vs/base/browser/ui/menu/menu.ts, runOnceToEnableMouseUp), so that letting go of the
 * right button that opened it picks nothing; a click before then is lost and the menu stays open. The menu closes as
 * it starts to run the item (contextMenuHandler.ts hides it from the action runner's onWillRun), so the click is made
 * again, at most `tries` times, while the menu is still drawn half a second after the last one. Resolves
 * to true once the menu is gone after a click, false when the item was not there to click or the menu stayed open;
 * a click that took more than one try is said in the log, with the try that took it.
 */
const { until } = require('./window');

/* Whether a menu of VS Code's is drawn over the window. */
const menuUp = (page) => page.evaluate(() => [...document.querySelectorAll('.context-view .monaco-menu')].some((e) => e.getClientRects().length > 0))
  .catch(() => false);

async function pickMenuItem(page, item, { tries = 5, what = '' } = {}) {
  for (let i = 0; i < tries; i++) {
    if (!(await item.isVisible().catch(() => false))) return i > 0 && !(await menuUp(page));
    await item.click({ timeout: 2000 }).catch(() => {});
    if (await until(async () => !(await menuUp(page)) || null, 500, 25)) {
      if (i) console.log(`  note  the menu took the click on ${what ? `"${what}"` : 'its item'} at try ${i + 1}`);
      return true;
    }
  }
  return false;
}

module.exports = { pickMenuItem, menuUp };
