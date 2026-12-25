# VS Code's request limit

You can raise VS Code's limit from 32 to 1000000 concurrent webview requests by letting Agent Tower edit a file in your local VS Code installation. Webview tabs in all your windows share it, so any of Agent Tower's chat tabs can stay blank until a request slot frees up.

## When Agent Tower asks

About 8 seconds after Agent Tower starts in a trusted window, it checks the limit. VS Code 1.130 and later set the limit to 32 in their files, and Agent Tower asks only when it finds that value. It skips this in Restricted Mode.

With `agentTower.webviewRequestLimit` set to its default, `ask`, you see the notice once per VS Code build on your computer. If several windows start at once, only one asks:

`Webview tabs across all VS Code windows share a limit of 32 requests in flight, so a tab such as an Agent Tower chat page can stay blank while it waits for a request slot. Raise the limit to 1000000 in VS Code's own files?`

- **Raise it, now and after updates**: Changes the limit now and sets `agentTower.webviewRequestLimit` to `raise`.
- **Raise it this time**: Changes it for this build only. Agent Tower asks again after the next VS Code update.
- **Leave it**: Keeps the current limit and sets `agentTower.webviewRequestLimit` to `leave`.

You can also close the notice. This changes nothing, and Agent Tower won't ask again for this build.

If you run VS Code on a Linux computer, the notice adds `VS Code added the limit for Linux, where too many open files can crash a window.` You can choose **Raise it this time** or **Leave it**. Agent Tower asks again after every VS Code update, even with `agentTower.webviewRequestLimit` set to `raise`.

## What raising it changes

When you raise the limit, Agent Tower edits `out/vs/workbench/contrib/webview/browser/pre/service-worker.js` under VS Code's application folder. It replaces `maxActiveHostResourceResponseBodies=32,` with `maxActiveHostResourceResponseBodies=1000000,`.

After the change, you see `VS Code's request limit is now 1000000. Quit and reopen VS Code for this to apply.` Reloading the window isn't enough.

A VS Code update replaces the file and brings back the limit of 32. With `agentTower.webviewRequestLimit` set to `raise`, Agent Tower raises it again without asking when the next window starts.

If you change the setting to `raise`, Agent Tower raises the limit right away. On Linux it asks you instead, unless it has already asked about this build.

Only one window on your computer can change the limit at a time. Any other window that tries shows `Another window is changing VS Code's request limit. Try again in a minute.`

## When Agent Tower cannot write the file

If Agent Tower doesn't have permission to write the file, you see `Could not change VS Code's request limit (no permission to write the file). To change it yourself, <how>: <command>`

The instructions depend on the system where VS Code is installed. **Copy the command** puts only `<command>` on your clipboard.

| System | `<how>` | `<command>` |
| --- | --- | --- |
| macOS | `turn on Terminal in System Settings > Privacy & Security > App Management, then run this in Terminal` | `sudo sed -i '' ...` |
| Windows | `run this in PowerShell opened with Run as administrator` | A PowerShell command |
| Linux | `run this in a terminal` | `sudo sed -i ...` |

On macOS, App Management protects the files inside every app. Until you turn on Terminal there, the command fails with `Operation not permitted` even with `sudo`. macOS shows `"Terminal" was prevented from modifying apps on your Mac.` After you turn on Terminal, run the same command again.

On Windows, VS Code installed for all users is under `Program Files`. To write there from PowerShell, open it with **Run as administrator**. Without that, the command fails with an access denied error.

On Linux, root owns `/usr/share/code` for installations from Microsoft's `.deb` or `.rpm` package. The `sudo` command works for those installations.

A snap installation is on a read-only file system, so even `sudo` can't change its files. Agent Tower leaves the limit alone without asking. You see `webview request limit: <folder> is a snap installation, read-only, left alone` in the **Agent Tower** channel of the **Output** panel.

In a local window in desktop VS Code, you can also choose **Change It in an Editor**. This opens the file with the number already changed.

On macOS and Linux, you see `The request limit reads 1000000 in the editor; save the file, choose Retry as Sudo when VS Code offers it, enter your password, then quit and reopen VS Code.` On macOS, VS Code writes the file itself, so you can save it without changing anything in App Management.

On Windows, you see `The request limit reads 1000000 in the editor; save the file, choose Retry as Admin when VS Code offers it, allow the change when Windows asks, then quit and reopen VS Code.`

Whether you run the command or save the file in the editor, quit and reopen VS Code for the new limit to apply. Reloading the window isn't enough.

## Put the limit back

Run **Agent Tower: Put Back VS Code's Request Limit** to return the limit to 32 and stop Agent Tower from raising it again. The command first sets `agentTower.webviewRequestLimit` to `leave`. After it restores the limit, you see `VS Code's request limit is back to 32 and will stay there. Quit and reopen VS Code for this to apply.`

If the limit is already 32, you see `VS Code's request limit is already 32.` If it reads any value but 32 or 1000000, you see `VS Code's request limit is not 1000000 (<what it read>), so it was left alone. It will not be raised again.`

When Agent Tower can't find the VS Code installation for your window, you see `The VS Code installation this window belongs to could not be found on the client, so its request limit was left alone. It will not be raised again.` If it finds the file but can't write it, you see the same `Could not change VS Code's request limit (…)` notice, with a command that puts 32 back.

In Restricted Mode, the command leaves both the file and the setting alone. You see `In Restricted Mode VS Code's files are left alone. Trust the workspace first.`

Uninstalling Agent Tower doesn't put the limit back. Run the command [before you uninstall](uninstall.md#before-you-uninstall).

## Remote windows

The limit belongs to the copy of VS Code on your computer. In a local window, Agent Tower changes the VS Code you're running, wherever it's installed.

When you use Remote-SSH, WSL or a dev container, Agent Tower runs on the remote side. It uses VS Code's file system API to read and write files in your local VS Code installation. It looks only in these folders for a copy of the same VS Code build as your window.

| System | Folders |
| --- | --- |
| macOS | `/Applications` and each user's `~/Applications`, for VS Code and VS Code Insiders |
| Linux | `/usr/share/code`, `/usr/share/code-insiders`, `/opt/visual-studio-code`, and the snap installation (`/snap/code/current`) |
| Windows | Under `Program Files` and each user's `AppData\Local\Programs` on drive C: the VS Code and VS Code Insiders folders and their immediate subfolders (including version folders) |

If Agent Tower finds a snap installation, it leaves it alone. If it doesn't find a matching copy, it leaves the limit alone without asking. You see `webview request limit: no installation found` in the **Agent Tower** channel of the **Output** panel. To raise the limit yourself in a writable installation, make the `service-worker.js` text change described above, then quit and reopen VS Code.

If Agent Tower finds the file but doesn't have permission to write it, the notice offers only **Copy the command**. Run the command on your local computer. VS Code can use your password to save a file only on the machine where the window runs. In a remote window, the file you need to change is on your local computer.

## Settings

`agentTower.webviewRequestLimit` is a user setting, so you can't set it for one workspace.

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.webviewRequestLimit` | `ask` | `ask`: ask once for each VS Code build. `raise`: raise it without asking, again after each update; on Linux it still asks. `leave`: do not change it |

## See also

- [Uninstall](uninstall.md)
- [Known limits](known-limits.md)
- [Settings and commands](settings.md)