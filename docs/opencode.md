# OpenCode

You can chat with models from any provider you connect to OpenCode. Agent Tower runs `opencode acp`, OpenCode's mode for editors, and shows your conversations on the same [chat page](chat.md) that Claude Code and Codex use.

![An OpenCode conversation in an editor tab, with the plan bar above the message box](../images/shots/chat-tab.png)

## Start an OpenCode conversation

Run **New OpenCode Conversation** in the **Command Palette** to open a chat tab. You can also use the **New** bar in the [**Conversations** sidebar](conversations.md#start-a-conversation). If `agentTower.chat.model` doesn't name an OpenCode model, the chat page asks you to choose one when you send your first message. Later OpenCode conversations start with that model and don't ask again, and the choice doesn't change which agent **New Conversation** starts. To use another model, run **Choose Model for New Conversations**. It sets `agentTower.chat.model`, which also [picks the agent](chat.md#start-a-conversation) of **New Conversation**.

## Install OpenCode

To install OpenCode 2, run `npm install -g @opencode/cli`, or get it from GitHub with **Download OpenCode 2.4.1**. You can also chat with OpenCode 1. Install it with `curl -fsSL https://opencode.ai/install | bash` or `npm install -g opencode-ai`.

When `agentTower.chat.opencode.path` is empty, Agent Tower looks for `opencode` in this order:

1. Each folder on `PATH`.
2. `~/.opencode/bin`, `~/.local/bin`, `~/.bun/bin`, `~/.npm-global/bin`, `~/.volta/bin` and `~/.local/share/pnpm`.
3. On Windows, `%APPDATA%\npm` and `%LOCALAPPDATA%\opencode\bin`. On Linux and macOS, `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`.
4. The copy from **Download OpenCode 2.4.1**, in `~/.agent-tower-chat/opencode/2.4.1/`, or `$AGENT_TOWER_CHAT_HOME/opencode/2.4.1/`.
5. The copy downloaded by OpenCode Agent Plus, in `~/.opencode-agent-plus/opencode/2.4.1/`, or `$OPENCODE_AGENT_PLUS_HOME/opencode/2.4.1/`.

Agent Tower skips copies older than 1.19.6 and uses an older copy only if it finds nothing else ([why](#opencode-next-to-opencode-agent-plus)).

If you install OpenCode somewhere else, set `agentTower.chat.opencode.path` to the program's path in your User settings. In a Remote-SSH window, use the remote machine's settings. Agent Tower uses the copy you name even if it is older than 1.19.6.

The first time a conversation fails because Agent Tower cannot find OpenCode, a notification offers to download OpenCode 2.4.1 from GitHub. It shows the download size and a **Download OpenCode** button. The offer appears once per window and only on macOS, Linux and Windows on x64 or arm64, where a download is available. You won't see the offer if `agentTower.chat.opencode.path` names a file that is not a program.

If Agent Tower finds a copy older than 1.19.6, the **Conversations** sidebar shows this message above the list: `OpenCode <version> is too old: Agent Tower needs 1.19.6 or later. Update it with npm install -g opencode-ai@latest.` If `agentTower.chat.opencode.path` is empty and a download is available for your machine, the message adds `Or download it with the button here.` and a **Download OpenCode** button.

### A copy downloaded with OpenCode Agent Plus

In the OpenCode Agent Plus folder, Agent Tower looks only for version 2.4.1. It uses that version without asking you to download it again.

After you uninstall the old extensions, Agent Tower makes [one last copy of their data](migrate.md#after-the-old-extensions-are-gone) the next time it starts. It copies each version folder from the OpenCode Agent Plus `opencode/` folder to `~/.agent-tower-chat/opencode/` unless Agent Tower already has that version. Agent Tower then runs the copy in its own folder.

## Connect OpenCode to a model provider

Choose **Connect a provider…** from a chat tab's model list, or run **Connect a Model Provider**. Agent Tower runs `opencode auth login` in a VS Code terminal. Choose a provider and enter its credentials there. In a Remote-SSH window, the terminal runs on the remote machine, and OpenCode saves the credentials on it.

When you close the terminal, OpenCode restarts and each chat tab reloads its model list. If any OpenCode turns are running, you see `OpenCode will restart for the new provider when the OpenCode turns running in this window have ended.` A notification then says whether you connected a new provider, saved new credentials for one you already had, or saved nothing.


### Amazon Bedrock

OpenCode connects to Amazon Bedrock through the AWS credential chain. Its Bedrock models appear under the `amazon-bedrock` provider.

To set up Bedrock through Agent Tower, set your profile and Region in your User settings, or in Remote settings in a Remote-SSH window. Agent Tower passes only the values you set to OpenCode.

![The settings Agent Tower passes to OpenCode for Amazon Bedrock, with a made-up AWS profile name and an AWS Region](../images/shots/opencode-provider.png)

| Setting or command | What OpenCode gets |
| --- | --- |
| `agentTower.chat.bedrock.profile` | `AWS_PROFILE` |
| `agentTower.chat.bedrock.region` | `AWS_REGION` |
| **Set Amazon Bedrock API Key** | `AWS_BEARER_TOKEN_BEDROCK` |

Agent Tower stores your Bedrock API key in VS Code's secret storage on your computer. Over Remote-SSH, Agent Tower reads the key from your computer and passes it to OpenCode on the remote machine. To remove the key, run **Clear Amazon Bedrock API Key**. When you change the profile, Region or key, Agent Tower restarts OpenCode after any running OpenCode turns end.

You can also configure Bedrock in `~/.config/opencode/opencode.json`. Use the example for your OpenCode version and replace `<profile>` with your profile and `us-east-1` with your Region.

OpenCode 2:


```json
{
  "providers": {
    "amazon-bedrock": {
      "settings": {
        "profile": "<profile>",
        "region": "us-east-1"
      }
    }
  }
}
```

OpenCode 1:

```json
{
  "provider": {
    "amazon-bedrock": {
      "options": {
        "profile": "<profile>",
        "region": "us-east-1"
      }
    }
  }
}
```

You can also set `AWS_PROFILE` and `AWS_REGION` in the environment you start VS Code with. For a Bedrock API key, set `AWS_BEARER_TOKEN_BEDROCK`. For access keys, set `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`.

OpenCode reads its environment only when it starts. With `agentTower.chat.runInBackground` off, OpenCode runs in the VS Code window, so reloading the window restarts it. With the setting on (the default), OpenCode runs in Agent Tower's background process, which the windows on the machine share. Reloading a window does not restart that process or OpenCode.

Each time a window opens or reloads and connects to the background process, Agent Tower compares the window's environment with the environment OpenCode started with. It checks variables whose names start with `AWS_` or end in `_API_KEY`, plus `OPENCODE_CONFIG`, `OPENCODE_CONFIG_DIR` and `OPENCODE_CONFIG_CONTENT`. Values you set with `agentTower.chat.bedrock.profile`, `agentTower.chat.bedrock.region` or the Bedrock API key command take precedence over the matching variables.

If a value differs, for example because you restarted VS Code with another `AWS_PROFILE`, Agent Tower waits for running OpenCode turns to finish and then stops OpenCode. Your next message in an OpenCode conversation starts it again with that window's environment. To stop the background process and all its conversations at once, run **Stop Background Conversations**. Reopen the conversation to start OpenCode with the new environment.

### Other providers

Run **Connect a Model Provider**, or run `opencode auth login` on the machine where OpenCode runs. Agent Tower's profile, Region and key settings apply only to Amazon Bedrock.

To pass environment variables to OpenCode, set `agentTower.chat.opencode.environment` in User or Remote settings, for example `{ "OPENAI_BASE_URL": "https://…" }`. You cannot set it in Workspace settings. The Bedrock profile, Region and stored key take precedence over `AWS_PROFILE`, `AWS_REGION` and `AWS_BEARER_TOKEN_BEDROCK` set there. If you set `OPENCODE_CONFIG_CONTENT` in `agentTower.chat.opencode.environment`, its permission rules replace Agent Tower's.

### Check the connection

Run **Test OpenCode Connection** to count the models OpenCode lists. For example, you might see `OpenCode 2.4.1 is connected: 120 models, 40 of them on Amazon Bedrock.` Before you open a conversation, you see `OpenCode <version> is installed. Its models show up once you open a conversation.`

The test can also report `OpenCode <version> lists N models, none on Amazon Bedrock.` or `Amazon Bedrock refused the credentials: <error>.` Both messages have a **How to fix** button that lists the ways to set up Bedrock credentials.

## Coming from OpenCode Agent Plus

In Agent Tower, OpenCode and Claude Code conversations share a chat page. The controls and rows are laid out as in Claude Code's own panel, so some have moved from where OpenCode Agent Plus put them.

| In OpenCode Agent Plus | In Agent Tower |
| --- | --- |
| The selection chip under the message box shows the file and lines, such as `extension.js:12-20` | It shows `N lines selected`; hover over it for the file and lines |
| A sent message lists its attachments as `Image`, `Selection <file>:<lines>` or a file name | Each attachment is a card: an image with its thumbnail, a selection with the file's name and its lines beside it (`extension.js` `12-20`), a file you can click to open |
| The effort is a drop-down of its own beside the model | The model pill shows the model and, in grey after it, the effort. Click it for the model list, whose bottom row sets the effort: click a level, or `Effort (<level>)` for the next one |
| The model list is as wide as the message box | The list is titled `Model` and lines up with the model pill; its filter works the same |
| The mode is a drop-down | The mode pill opens a menu titled `Mode`, with each mode's description and the current one checked. Shift+Tab in the message box moves to the next mode |
| A permission request names the file to edit | An edit request shows the whole change in the card. A path shows as the file's name with its folder in grey, without the conversation's folder |
| Each answered permission request leaves a line such as `Allowed once` | Answered requests leave no line: the tool's row shows what ran. A denied request keeps its line only when its call has no row of its own |
| An answered question shows the whole form | When two or more choices were left unpicked, it shows only what you chose, with **Show all options** and **Show only the answer** to switch |
| Hover over your message for **Rewind to here** and **Fork from here** | Hover over it for one **Fork or rewind** button: its menu has **Fork session from here**, and **Rewind to here** while no turn runs. While the conversation is idle, each reply also has **Fork from here**, which forks everything up to that reply |
| A rewind asks for confirmation in a VS Code dialog | It asks at the top of the chat page and quotes the message; a VS Code dialog asks only when the page cannot |
| Clicking a subagent's card in the Agent map scrolls to the call that started it | Clicking a subagent's or a background command's card opens its details in the [Agent map](chat.md#agent-map). A subagent's card shows its latest step (`Working` before its first), how long it has run and its tokens, updated every second; the conversation's own card reads `Main agent · <model> · <tokens> tokens in context` |
| The copy of your current message pinned at the top folds to `agentTower.chat.foldedMessageLines` | It shows two lines; **Show more of the message** unfolds it to that height |
| A dot marks each line of a reply, with a line from the first dot to the last | Reply text has no dot, a short line just before a tool call included, so text you have read doesn't move when the call comes; a line joins only the tool calls and requests that follow one another |
| A date line sits above the first message of each day | There is none above the conversation's first message, only where the day changes |
| A finished edit row is folded, and unfolds into red and green lines in one column | It starts unfolded, and a change that deletes lines shows the two versions side by side |
| A compaction shows `Compacting the conversation…` | It shows `Compacting conversation` |
| A `Summary` row under the compaction line shows the summary | Click the compaction line itself |

### Your OpenCode Agent Plus settings

Agent Tower copies each `opencodeAgentPlus.*` setting you changed to the setting with the same name under `agentTower.chat`, with two exceptions. For example, `opencodeAgentPlus.bedrock.profile` becomes `agentTower.chat.bedrock.profile`. Each setting is copied once, and only if you haven't set the Agent Tower setting yourself. If Claude Code Plus or Codex Plus also set a chat setting, [their value takes precedence](migrate.md#your-settings).

| Setting | In Agent Tower |
| --- | --- |
| `opencodeAgentPlus.loadRestoredTabs` | Not copied: Agent Tower has no such setting |
| `opencodeAgentPlus.model` | Copied as the model new OpenCode conversations start with, not to `agentTower.chat.model`. Copied only if it names an OpenCode model, not a `claude/...` or `codex/...` one, and you haven't chosen an OpenCode model in Agent Tower |

The copied model doesn't change which agent **New Conversation** starts.

### OpenCode next to OpenCode Agent Plus

Agent Tower restarts OpenCode when you change `agentTower.chat.opencode.path`, `agentTower.chat.opencode.environment`, `agentTower.chat.todoList`, `agentTower.chat.bedrock.profile`, `agentTower.chat.bedrock.region` or the stored Bedrock API key. It waits until no OpenCode conversation is running a turn; messages you send meanwhile go to the old OpenCode process. OpenCode Agent Plus restarts OpenCode at once, so a running turn ends with an error.

When `agentTower.chat.opencode.path` is empty, Agent Tower skips copies older than 1.19.6 on `PATH` or in an installer's folder and keeps looking, including for the copy installed by **Download OpenCode 2.4.1**. It uses an old copy only if it finds nothing else. OpenCode Agent Plus uses the first copy it finds and reports when it is too old, so an old copy on `PATH` can block the conversation list and keep you from starting conversations even if you have a working copy installed. When you set `agentTower.chat.opencode.path`, both extensions use that copy even if it is too old.

## Settings

| Setting | Default | What it does |
| --- | --- | --- |
| `agentTower.chat.openCodeModels` | `auto` | Whether model lists include OpenCode's own free models, which run on opencode.ai: `auto` while no other provider is connected, `show` always, `hide` never, which also turns off OpenCode's own provider |
| `agentTower.chat.opencode.path` | empty | The `opencode` program. Empty, Agent Tower looks on PATH and in the folders OpenCode's installers use |
| `agentTower.chat.opencode.askPermissions` | `true` | Asks before OpenCode edits files, runs commands, fetches web pages, or reads or writes files outside the project, in place of your OpenCode configuration's permission rules for those actions |
| `agentTower.chat.opencode.environment` | `{}` | Environment variables for OpenCode. A change restarts it once no conversation is running a turn |
| `agentTower.chat.bedrock.profile` | empty | The AWS profile OpenCode uses for Amazon Bedrock, as `AWS_PROFILE` |
| `agentTower.chat.bedrock.region` | empty | The AWS Region OpenCode uses for Amazon Bedrock, as `AWS_REGION` |
| `agentTower.chat.todoList` | `true` | Turns on OpenCode 2's todo list tool; the model's todo list then shows in the conversation. A change restarts OpenCode once no conversation is running a turn |
| `agentTower.chat.tellOpenCodeYourTimeZone` | `true` | Tells OpenCode's model your time zone when it differs from that of the machine OpenCode runs on. Applies only in the Custom [token mode](token-costs.md) |

## Commands

In the **Command Palette**, each command title starts with `Agent Tower: `.

| Command | What it does |
| --- | --- |
| **New OpenCode Conversation** | Starts an OpenCode conversation in a chat tab |
| **Connect a Model Provider** | Runs OpenCode's sign-in, `opencode auth login`, in a terminal |
| **Test OpenCode Connection** | Reports how many models OpenCode lists, and how many of them are on Amazon Bedrock |
| **Download OpenCode 2.4.1** | Downloads OpenCode 2.4.1 from OpenCode's GitHub releases |
| **Set Amazon Bedrock API Key**, **Clear Amazon Bedrock API Key** | Stores a Bedrock API key for OpenCode in VS Code's secret storage, or removes it |

## Limits

### OpenCode versions

- With OpenCode 2, **Stop agent** in a subagent's details in the [Agent map](chat.md#agent-map) stops that subagent, also while it waits for you to answer a request, which then ends unanswered. Stopping the turn leaves its subagents running. With OpenCode 1, a subagent stops only when you stop its turn.
- OpenCode 1 conversations have no work plan or plan bar, [conversation brief](conversations-panel.md#see-where-a-conversation-stands), time-zone note, todo list, notices while OpenCode retries a request, messages to and from other conversations, [supervising](supervisor.md) or [skill search](skill-search.md). You cannot rename a conversation, fork it from a message or rewind it and the files it changed to before one of your messages. The **Work plan** view shows a `Work plans need OpenCode 2` row, and a notice says the same once per workspace and OpenCode version.
- Work plans also require Python 3.7 or later on the machine where OpenCode runs.
- Agent Tower can list conversations with OpenCode 1.19.6 or later. With OpenCode 2.4.1 or later, the model can ask you questions that appear as forms.
- **Download OpenCode 2.4.1** is available only for macOS, Linux and Windows on x64 or arm64.
- OpenCode marks its rewind interface as experimental, so rewinding may stop working after an OpenCode update. The confirmation says `Rewinding is experimental in OpenCode.`
- If the window closes or reloads while a rewind waits for your confirmation, the rewind stays pending in OpenCode. When the window opens again, the confirmation is gone and the chat page still shows every message, and you can go on chatting. In a Git repository, the files stay as the rewind put them back. A conversation you fork later leaves out the message you were rewinding to and the ones after it.

### Windows

- Start OpenCode's terminal interface with the project's full folder path on the command line. Without it, a chat tab opens the conversation even while the terminal interface has it open.
- On Windows, conversations you start with `opencode run` appear in the **Conversations** sidebar even with `agentTower.sessions.hideBackground` on. On Linux and macOS, that setting hides them with the other [background runs](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations).

### Amazon Bedrock and Remote-SSH

- With OpenCode 2, connecting Amazon Bedrock adds OpenCode's whole Bedrock catalog to the model list, including models your account or Region cannot call. Choose a model you can access in your Region. In a Remote-SSH window, OpenCode runs on the remote machine, so keep its configuration, AWS profiles and provider credentials there. The Bedrock API key you store with **Set Amazon Bedrock API Key** is the exception: it stays on your computer.

### Reopening an OpenCode conversation

When you reopen a conversation after **Stop Background Conversations**, or after the background process closed it because no window had shown it for 30 minutes, Agent Tower reads it back from OpenCode. With `agentTower.chat.runInBackground` off, this happens each time you reopen the conversation or reload the window ([Conversations in the background](background.md)). In these cases, the chat page shows fewer details:

- Permission requests you already answered no longer appear.
- Each subagent call shows its prompt and result. The subagent's status line and steps no longer appear.
- A turn OpenCode started on its own appears as part of the preceding turn, with no notice. The two turns share one figures line.
- A turn's figures show its effort only when OpenCode's export includes it.

If OpenCode's conversation export fails or does not return within 5 seconds, each message shows the time you reopened the conversation. Reply figures then omit context and cost. While the background process still has the conversation open, you can close and reopen its tab and see all the details, including the separate turns.

## See also

- [Chat pages](chat.md)
- [Conversations in the background](background.md)
- [Coming from another extension](migrate.md)
- [Settings and commands](settings.md)
