// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

module.exports = {
  order: 30,
  window: 'main',
  needs: ['first-start'],
  run: (context) => { with (context) return (async () => { 'use strict';
    needs('first-start');
    await clearToasts();
    await exec('agentTower.restoreWebviewRequestLimit');
    check(swLimit() === 32, 'Put Back VS Code\'s Request Limit returns it to 32', swLimit());
    const back = await toastWith('request limit is back to 32', 10000);
    check(!!back, 'and says so', back || await toasts());
    check(await userValue('agentTower.webviewRequestLimit') === 'leave', 'and sets agentTower.webviewRequestLimit to leave, so nothing raises it again');
    await clearToasts();
    await exec('agentTower.restoreWebviewRequestLimit');
    check(!!await toastWith('request limit is already 32', 10000), 'run again, it says the limit is already 32', await toasts());
    await clearToasts();
    await setting('agentTower.webviewRequestLimit', 'raise');
    if (linux) {
      check(await noToast(ASK_LIMIT, 6000) && swLimit() === 32, 'on Linux, with raise the limit is not raised without asking, and a build already asked about is not asked about again', swLimit());
    } else {
      check(!!await until(() => swLimit() === 1000000, 20000, 250), `on ${process.platform}, raise raises the limit at once`, swLimit());
      check(await noToast(ASK_LIMIT, 1000), 'without asking');
      check(!!await toastWith('request limit is now 1000000', 10000), 'and says it is now 1000000', await toasts());
      await exec('agentTower.restoreWebviewRequestLimit');
      check(swLimit() === 32, 'and putting it back returns it to 32 again', swLimit());
    }
    await setting('agentTower.webviewRequestLimit', 'leave');
    await sleep(1500);
    check(swLimit() === 32 && await noToast(ASK_LIMIT, 1500), 'with leave, the file is left alone', swLimit());
    await clearToasts();
  })(); },
};
