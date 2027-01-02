# Set up Antigravity

Install Antigravity CLI (`agy`) on the machine where Agent Tower runs and [sign in](#sign-in) with a supported account or credential. Choose a [channel](#choose-how-agy-starts) to set how Agent Tower starts `agy`. Then [start an Antigravity conversation](antigravity.md#start-an-antigravity-conversation).

## Install Antigravity CLI

If Agent Tower can't find `agy`, it offers to install it. **Install Antigravity CLI** runs Google's install script in a VS Code terminal, then runs **Sign In to an Agent** for Antigravity; see [Let Agent Tower install it](install-agents.md#let-agent-tower-install-it). In a Remote-SSH window, `agy` goes on the remote machine, where Agent Tower runs.

Google's install commands for macOS, Linux and Windows, and the folders they put `agy` in, are in [Install Antigravity CLI](install-agents.md#install-antigravity-cli) in Install the agents.

If you have the Google Antigravity extension for VS Code, you may not need the install script. That extension downloads its own copy of `agy` to `~/.gemini/bin/agy`.

### Where Agent Tower looks for agy

When your [channel](#choose-how-agy-starts) has no `program`, Agent Tower uses the first `agy` it finds in this order:

1. Each folder on `PATH` (`agy.exe` on Windows).
2. On Windows, `%LOCALAPPDATA%\agy\bin`.
3. `~/.local/bin`.
4. `~/.gemini/bin`.

No window reload is needed after installation because Agent Tower checks these locations each time it starts `agy`.

### When agy cannot be found or started

You'll see this in the conversation if Agent Tower can't find `agy`:

`Antigravity is not installed: no agy program on PATH, in ~/.local/bin or in ~/.gemini/bin. Install the Antigravity CLI (agy) with Agent Tower: Install an Agent, or set "program" in a channel of the agentTower.chat.antigravity.channels setting to the path of the agy program.`

Under that message is **Install Antigravity CLI**. If you've started or opened an Antigravity conversation in this window, or the `agentTower.chat.engine` setting is `antigravity`, a note above the **Conversations** list says the same, with **Install Antigravity CLI** and **Open Settings**.

On Windows, the message also names `%LOCALAPPDATA%\agy\bin`.

For a channel whose configured program won't start:

`Antigravity could not be started: <path> <reason>. Set "program" in the <name> channel of the agentTower.chat.antigravity.channels setting to the path of the agy program, or remove it to use the one Agent Tower finds.` Here, "it" is the channel's `program` field.

### Update Antigravity CLI

Starting with [1.5.15](https://antigravity.google/docs/changelog/), `agy` keeps all saved conversations in `~/.gemini/antigravity-cli/conversations` by default. Older versions delete all but your 500 most recent each time they start. Pinning or archiving a conversation in Agent Tower doesn't protect its file.

Agent Tower runs `agy acp` and talks to Antigravity CLI through it. Starting with [1.5.20](https://antigravity.google/docs/changelog/), the server hides conversations saved by other apps, such as the Antigravity desktop app, and refuses to open them. With older versions, you can open those conversations from Agent Tower's **Conversations** list, but your next message fails with `trajectory not found`.

If your CLI version is older than 1.5.20, you can still open or start an Antigravity conversation. When you do, Agent Tower shows a warning in the bottom-right corner asking you to update to 1.5.20 or later. For versions before 1.5.15, the warning says the CLI deletes all but your 500 most recent saved conversations each time it starts. For versions 1.5.15 through 1.5.19, it says you can't continue conversations from the Antigravity desktop app. You see the warning once per version across all VS Code windows.

**How to Update** in the warning opens this section. When an older `agy` can't delete a conversation, the notification has the same button. Run `agy update` in a terminal on the host running Agent Tower. In a Remote-SSH window, use the remote terminal. Check the installed version with `agy --version`. See "Updating the CLI" in Google's [CLI commands](https://antigravity.google/docs/cli/reference/). Agent Tower uses the new version [the next time it starts `agy`](antigravity.md#when-agent-tower-starts-and-stops-agy).

## Sign in

Sign in to `agy` to list, start or open Antigravity conversations. The error `Sign in to Antigravity to continue` appears if you try any of these actions before signing in, or if a turn ends because it needs a sign-in.

| Account | How to sign in |
| --- | --- |
| Personal Google account | Run **Agent Tower: Sign In to an Agent** from the Command Palette and choose Antigravity |
| Google Workspace, Gemini Enterprise or Google Cloud account | Run `agy` in a terminal once and sign in there. `agy acp`, the server Agent Tower runs, uses the saved sign-in |
| Gemini API key | Set `GEMINI_API_KEY` in the channel's `env` ([example](#choose-how-agy-starts)), and set `"modelProvider": "gemini"` in `~/.gemini/antigravity-cli/settings.json`; Google's [Authenticate](https://antigravity.google/docs/install/) page says the key alone has no effect |
| Google Cloud credentials you set up with `gcloud`, Application Default Credentials (ADC) | Run `gcloud auth application-default login --project <project ID>`, then set `AGY_ADC_AUTH` to `true` in the channel's `env` |

If you have more than one channel, **Agent Tower: Sign In to an Agent** asks which one to sign in to.

The command first runs `agy login --status` with the channel's program, arguments and environment variables. If `agy` is already signed in on that channel, no terminal opens. Any account name in the command's output appears in the notification. The message for a single channel is `Antigravity is signed in as <account>.` The notification includes the channel name if you have more than one: `Antigravity is signed in as <account> on the "<channel>" channel.` If the output doesn't name an account, you see `Antigravity is already signed in.`, with the channel added in the same way. Choose **Sign In Again** to open the sign-in terminal, for example to sign in with another account.

Otherwise, the command opens a terminal named `Antigravity: Sign In (<channel>)` and runs `agy acp --login` with the channel's program, arguments and environment variables. It does this even if `agy login --status` cannot run or does not answer within 10 seconds.

Open the address that `agy` prints in a browser on your own computer and sign in there. Paste the code from your browser, or the full URL of the page you land on, into the terminal. `agy` signs you in and exits.

The sign-in page also opens automatically in a browser on the machine running `agy acp --login`. The browser inherits the environment variables from the channel's `env`. If the channel's `env` sets `USERPROFILE` (on Windows) or `HOME` to a folder other than your usual home folder on that machine, the browser starts with a new profile there.

In a Remote-SSH window, the terminal runs on the remote machine and `agy` saves the sign-in there. Agent Tower never sees the sign-in tokens.

### Check that it works

To check your sign-in, open or start an Antigravity conversation. To check the status without starting `agy`, run **Agent Tower: Show Status** and look in the **Agent Tower** output channel:

- `Antigravity program: <path>, version <version>`. If Agent Tower finds no `agy`, this line gives the reason instead.
- `Antigravity agy acp: running as process <pid>, channel <name>`, or `Antigravity agy acp: not running in this window`.
- `Antigravity sign-in: agy asks for one; run Sign In to an Agent and pick Antigravity`. This line appears when `agy` refuses a request because you need to sign in. It stays until a request succeeds.

## Choose how agy starts

`agentTower.chat.antigravity.channels` lists the ways you can start `agy`. Agent Tower reads the channel list from your User settings or, in a Remote-SSH window, from the remote machine's settings.

| Field | What it does |
| --- | --- |
| `name` | The channel's name. Required |
| `program` | The `agy` program to start, where `~` stands for your home folder. Empty, Agent Tower looks for one as [Where Agent Tower looks for agy](#where-agent-tower-looks-for-agy) describes |
| `args` | Arguments that go before Agent Tower's own `acp --disable-telemetry`, which starts the server with `agy`'s telemetry turned off |
| `env` | Environment variables for `agy`, such as `GEMINI_API_KEY`, which also needs the `modelProvider` setting in [Sign in](#sign-in) |

Antigravity conversations use the first channel in the list. Here, `Personal` starts the copy of `agy` that Agent Tower finds. Move the `API key` channel above `Personal` to start `agy` with your Gemini API key.

```json
"agentTower.chat.antigravity.channels": [
  { "name": "Personal" },
  { "name": "API key", "env": { "GEMINI_API_KEY": "<your API key>" } }
]
```

## See also

- [Antigravity](antigravity.md)
- [Chat pages](chat.md)
- [Settings and commands](settings.md)
