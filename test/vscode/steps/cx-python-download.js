// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 1080,
  window: 'codex',
  needs: [],
  run: (context) => { with (context) return (async () => { 'use strict';
    /* python.org publishes an embeddable Python for Windows only; elsewhere the row's download says so and asks nothing. */
    if (process.platform !== 'win32') { note('cx-python-download: python.org has a build of Python to download for Windows only; not run here'); return; }
    await clearToasts();
    await start('agentTower.chat.downloadPythonForCodexWorkPlan');
    const ask = await dialogWith('from python.org?');
    /* The folder is the shared one under this profile's home, in this system's own separators. */
    const runtime = require(path.join(REPO, 'chat', 'src', 'shared', 'python-runtime.js'));
    const want = { message: `Download Python ${runtime.VERSION} from python.org?`, detail: `11 MB, saved in ${runtime.home(profile.shared)}.` };
    check(!!ask && ask.message === want.message && ask.detail === want.detail && ask.buttons.includes('Download') && ask.buttons.includes('Cancel'),
      'the download of the Codex work plan\'s no-Python row asks first, Download Python <version> from python.org?, with its size and folder, Download and Cancel',
      { want, got: ask || await dialog() });
    await look('cx-python-download', { expect: 'A dialog in the middle of the window: Download Python followed by a version number and from python.org? in bold, under it 11 MB, saved in followed by a folder, and the buttons Download and Cancel. No download has started: no progress notification.' },
      page.locator('.monaco-dialog-box').first());
    await dialogPress('Cancel');
    check(await noToast('Downloading Python', 4000), 'Cancel downloads nothing', await toasts());
  })(); },
};
