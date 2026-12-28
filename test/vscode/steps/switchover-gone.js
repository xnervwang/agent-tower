// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

/* The old extensions uninstalled before Agent Tower's first gather, with their data left and a key binding of an Agent
   Plus command in the user's keybindings.json (src/switchover/): after a reload the gather brings the data over and
   renames the binding to Agent Tower's command, and one notice with no buttons says what came over, that one keyboard
   shortcut changed and where the backup is; the next reload says nothing. */
module.exports = {
  order: 960,
  window: 'main',
  needs: ['switchover'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('switchover');
    const H = profile.home;
    const sid = '00000000-1111-4222-8333-0000000000f1';
    const record = path.join(H, '.agent-tower', 'switchover.json');
    const keysFile = path.join(profile.user, 'User', 'keybindings.json');
    const put = (file, body) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof body === 'string' ? body : JSON.stringify(body)); };
    const reloadHere = async () => {
      const before = Date.now();
      await call('setTimeout(() => vscode.commands.executeCommand("workbench.action.reloadWindow"), 200); return true;');
      await sleep(2000);
      await page.waitForSelector('.monaco-workbench', { timeout: 90000 });
      return w.hostUp(before);
    };
    const keysBefore = fs.existsSync(keysFile) ? fs.readFileSync(keysFile, 'utf8') : null;
    try { fs.unlinkSync(record); } catch (_) { /* not written */ }
    const ccp = path.join(H, '.claude', 'plugins', 'data', 'agent-work-plan-claude-code-plus');
    put(path.join(ccp, 'data-folder.json'), {});
    put(path.join(ccp, `${sid}.json`), { rows: [{ id: 'r1', title: 'A plan left behind' }] });
    put(keysFile, '// mine\n[\n  { "key": "ctrl+alt+shift+f9", "command": "agentPlus.showConversations" }\n]\n');
    const MOVED = 'Agent Tower has copied over what the extensions it replaces kept on this machine: the work plans of 1 Claude Code conversation. '
      + 'It also changed 1 keyboard shortcut in keybindings.json from Agent Plus\'s commands to Agent Tower\'s. A backup of everything as it was is in ';
    await exec('notifications.clearAll');
    try {
      check(!!await reloadHere(), 'the window reloads with their data left and none of them installed');
      const said = await toastWith('Agent Tower has copied over', 90000);
      check(!!said && said.text.replace(STAMP, '').startsWith(MOVED) && /\.agent-tower-migration[\\/]\d{4}-/.test(said.text) && sameList(said.buttons, ['OK']) && STAMP.test(said.text),
        'one notice, starting with the time, says what was carried over, that one keyboard shortcut changed and where the backup is, with an OK button', said || await toasts());
      /* VS Code shows a notification with no button cut to one line; the OK button has it shown whole. */
      const whole = await toastLoc('Agent Tower has copied over').evaluate((e) => {
        const m = e.querySelector('.notification-list-item-message');
        return { expanded: !!e.querySelector('.notification-list-item.expanded'), cut: !m || m.scrollWidth > m.clientWidth + 1 };
      }).catch(() => null);
      check(!!whole && whole.expanded && !whole.cut, 'and VS Code shows it in full, on as many lines as it needs', whole);
      const keys = fs.readFileSync(keysFile, 'utf8');
      check(/"agentTower\.showConversations"/.test(keys) && !/agentPlus\./.test(keys) && keys.startsWith('// mine'),
        'the binding names Agent Tower\'s command now, the comment kept', keys);
      const rec = (() => { try { return JSON.parse(fs.readFileSync(record, 'utf8')); } catch (_) { return null; } })();
      check(!!rec && !!rec.done && !!rec.told && !!rec.keys && !rec.answer, 'the record is done, notes that it said so and looked at the key bindings, and keeps no answer', rec);
      await look('switchover-gone-notice', { toasts: true, expect: `An information notification at the bottom right that starts with a time in brackets and says "${MOVED}`
        + '<a folder under .agent-tower-migration>." on a few lines, and one button, OK. No text cut off.' }, toastLoc('Agent Tower has copied over'));
      await exec('notifications.clearAll');
      check(!!await reloadHere(), 'the window reloads again');
      check(await noToast('Agent Tower has copied over', 15000), 'and nothing more is said about it', await toasts());
    } finally {
      if (keysBefore === null) { try { fs.unlinkSync(keysFile); } catch (_) { /* gone */ } } else put(keysFile, keysBefore);
      await exec('notifications.clearAll').catch(() => {});
    }
  })(); },
};
