# OpenCode

Agent Tower runs OpenCode conversations through the OpenCode server using models from the providers you connect to it. These conversations use the same [chat page](chat.md) as Claude Code and Codex conversations.

![An OpenCode conversation in an editor tab, with its message box, its model and the plan bar with the conversation's work plan above the message box](../images/shots/chat-tab.png)

## Start an OpenCode conversation

Run **New OpenCode Conversation** from the Command Palette to open an OpenCode conversation in a chat tab, or use the New bar in the Conversations sidebar as described in [Start a conversation](conversations.md#start-a-conversation). If `agentTower.chat.model` is empty, the new conversation asks you to choose a model when you send your first message.

## Install OpenCode

To install OpenCode 2 yourself, run `npm install -g @opencode/cli`. You can also download OpenCode 2.4.1 from GitHub with **Download OpenCode 2.4.1**. OpenCode 1 also works for chatting. To install it, run `curl -fsSL https://opencode.ai/install | bash` or `npm install -g opencode-ai`.

When `agentTower.chat.opencode.path` is empty, Agent Tower looks for `opencode` in this order:

1. Each folder on `PATH`.
2. `~/.opencode/bin`, `~/.local/bin`, `~/.bun/bin`, `~/.npm-global/bin`, `~/.volta/bin` and `~/.local/share/pnpm`.
3. On Windows, `%APPDATA%\npm` and `%LOCALAPPDATA%\opencode\bin`. On Linux and macOS, `/opt/homebrew/bin`, `/usr/local/bin` and `/usr/bin`.
4. The copy downloaded with **Download OpenCode 2.4.1**, in `~/.agent-tower-chat/opencode/2.4.1/`, or in `opencode/2.4.1/` in the folder `AGENT_TOWER_CHAT_HOME` names.
5. The copy OpenCode Agent Plus downloaded, in `~/.opencode-agent-plus/opencode/2.4.1/`, or in `opencode/2.4.1/` in the folder `OPENCODE_AGENT_PLUS_HOME` names.

Agent Tower skips a copy older than 1.19.6 and keeps looking. It uses that copy only if it finds nothing else ([why](#opencode-next-to-opencode-agent-plus)). A copy you install yourself takes precedence over the downloaded copies if it meets the version requirement.

If OpenCode is somewhere else, set `agentTower.chat.opencode.path` to its path in your User settings. In a Remote-SSH window, set it in the remote machine's settings. Agent Tower uses the copy you specify even if it is older than 1.19.6.

The first time you start or open an OpenCode conversation in a window, Agent Tower asks whether to download OpenCode 2.4.1 from GitHub if it cannot find OpenCode. The notification shows the download size and has a **Download OpenCode** button. Agent Tower asks only once in that window. You get no prompt if you never open an OpenCode conversation there, or if `agentTower.chat.opencode.path` points to a file that is not a program.

If Agent Tower finds a version older than 1.19.6, the Conversations sidebar shows this message above the list: `OpenCode <version> is too old: Agent Tower needs 1.19.6 or later. Update it with npm install -g opencode-ai@latest and reload the window.` If `agentTower.chat.opencode.path` is empty and a download is available for your machine, the message adds `Or download it with the button here.` and a **Download OpenCode** button.

### A copy downloaded with OpenCode Agent Plus

If you downloaded OpenCode with OpenCode Agent Plus, the extension Agent Tower replaces, Agent Tower looks in OpenCode Agent Plus's folder only for version 2.4.1, the version **Download OpenCode 2.4.1** downloads. If Agent Tower finds no earlier match, it uses that copy without asking you to download it again.

The first time Agent Tower starts after you uninstall the old extensions, it makes [one last copy of their data](migrate.md#after-the-old-extensions-are-gone), copying `~/.opencode-agent-plus/opencode/2.4.1/` to `~/.agent-tower-chat/opencode/2.4.1/` unless the destination folder already exists. Agent Tower leaves the original and the old extensions' folders in place, but from the next time it starts OpenCode, it runs the copy in its own folder because it checks that folder first.

## Connect OpenCode to a model provider


![The settings Agent Tower passes to OpenCode for Amazon Bedrock, with a made-up AWS profile name and an AWS Region](../images/shots/opencode-provider.png)
In a chat tab, open the model list under the message box and choose `Connect a provider…`, or run **Connect a Model Provider**. Agent Tower runs `opencode auth login` in a VS Code terminal, where you choose a provider and enter its credentials. In a Remote-SSH window, the terminal runs on the remote machine and OpenCode saves the credentials there.

When you close the terminal, OpenCode restarts and each chat tab reloads its model list. If any OpenCode turns are still running, you see `OpenCode will restart for the new provider when the OpenCode turns running in this window have ended.` A notification then tells you whether sign-in connected a provider, saved new credentials for a provider already connected, or saved nothing.

### Amazon Bedrock

OpenCode connects to Amazon Bedrock through the AWS credential chain. Bedrock models appear under the `amazon-bedrock` provider.

To configure Bedrock through Agent Tower, set your profile and Region in User settings, or in Remote settings in a Remote-SSH window. Agent Tower passes only the values you set.

| Setting or command | What OpenCode gets |
|---|---|
| `agentTower.chat.bedrock.profile` | `AWS_PROFILE` |
| `agentTower.chat.bedrock.region` | `AWS_REGION` |
| **Set Amazon Bedrock API Key** | `AWS_BEARER_TOKEN_BEDROCK` |

Agent Tower keeps the key in VS Code's secret storage on your computer. In a Remote-SSH window, Agent Tower reads the key from your computer and passes it to OpenCode on the remote machine. **Clear Amazon Bedrock API Key** removes the key. Changing the profile, Region or key restarts OpenCode once no OpenCode conversation is running a turn.

You can also configure Bedrock in `~/.config/opencode/opencode.json`. Add the example for your OpenCode version, replacing `<profile>` with your profile and `us-east-1` with your Region.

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

You can also set variables in the environment VS Code starts with. Use `AWS_PROFILE` and `AWS_REGION` for your profile and Region, `AWS_BEARER_TOKEN_BEDROCK` for a Bedrock API key, or `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` for access keys.

OpenCode reads its environment only when it starts. If `agentTower.chat.runInBackground` is off, OpenCode runs in the VS Code window. Reload the window to restart OpenCode. With the setting on (the default), OpenCode runs in Agent Tower's background process, which all VS Code windows on the machine share. Reloading a window does not restart the background process.

Each time a window opens or reloads and connects to the background process, Agent Tower compares values in the window's environment with the values OpenCode started with. It checks variables whose names start with `AWS_` or end in `_API_KEY`, as well as `OPENCODE_CONFIG`, `OPENCODE_CONFIG_DIR` and `OPENCODE_CONFIG_CONTENT`. Values you set with `agentTower.chat.bedrock.profile`, `agentTower.chat.bedrock.region` or the Bedrock API key command override the corresponding environment variables.

If a value differs, for example because you started VS Code again with a different `AWS_PROFILE`, Agent Tower lets any running OpenCode turns finish and stops OpenCode when no turn is running. The next message in an OpenCode conversation starts OpenCode with that window's environment. Run **Stop Background Conversations** to stop the background process and all its conversations immediately, including OpenCode conversations. Reopen the conversation to start OpenCode with the new environment.

### Other providers

Run **Connect a Model Provider**, or run `opencode auth login` on the machine where OpenCode runs. Agent Tower's profile, Region and key settings apply only to Amazon Bedrock.

To add environment variables to the OpenCode process that Agent Tower starts, set `agentTower.chat.opencode.environment` in User or Remote settings, for example `{ "OPENAI_BASE_URL": "https://…" }`. You cannot set it in Workspace settings. The Bedrock profile, Region and stored key take precedence over `AWS_PROFILE`, `AWS_REGION` and `AWS_BEARER_TOKEN_BEDROCK` set in `agentTower.chat.opencode.environment`. Permission rules you set there in `OPENCODE_CONFIG_CONTENT` replace Agent Tower's permission rules.

### Check the connection

Run **Test OpenCode Connection** to count the models OpenCode lists. For example, you might see `OpenCode 2.4.1 is connected: 120 models, 40 of them on Amazon Bedrock.` Until you open a conversation, you see `OpenCode <version> is installed. Its models show up once you open a conversation.`

If OpenCode lists no Bedrock models, you see `OpenCode <version> lists N models, none on Amazon Bedrock.` If Bedrock refuses your credentials, you see `Amazon Bedrock refused the credentials: <error>`. Both messages have a **How to fix** button that lists the ways to set up Bedrock credentials.

## Coming from OpenCode Agent Plus

In Agent Tower, your OpenCode and Claude Code conversations use the same chat page, with controls and rows where you see them in Claude Code's own panel. That's why your OpenCode conversation looks different from one in OpenCode Agent Plus. Some controls are in different places.

| In OpenCode Agent Plus | In Agent Tower |
| --- | --- |
| The selection chip under the message box shows the file and lines, such as `extension.js:12-20` | It shows `N lines selected`; hover over it for the file and lines |
| A sent message lists its attachments as `Image`, `Selection <file>:<lines>` or a file name | Each attachment is a card: an image with its thumbnail, a selection as `<file>#12-20` with the file's type, and a file you can click to open |
| The effort is a drop-down of its own beside the model | The model pill shows `<model> · <effort>`. Click it to open the model list, whose bottom row sets the effort: click a level, or click `Effort (<level>)` for the next one |
| The model list is as wide as the message box | The list is titled `Model` and lines up with the model pill; its filter works the same |
| The mode is a drop-down | The mode pill opens a menu titled `Mode`, with each mode's description and the current one checked. Shift+Tab in the message box moves to the next mode |
| A permission request names the file to edit | An edit request shows the whole change in the card. A path shows as the file's name with its folder in grey, without the conversation's folder |
| Each answered permission request leaves a line such as `Allowed once` | Answered requests leave no line: the tool's row shows what ran. A denied request keeps its line only when its call has no row of its own |
| An answered question shows the whole form | It shows only what you chose; **Show all options** and **Show only the answer** switch between the two |
| Hover over your message for **Rewind to here** and **Fork from here** | Hover over it for one **Fork or rewind** button, whose menu has **Fork session from here** and **Rewind to here**, while no turn runs. Each reply also has **Fork from here**, which forks the conversation with everything up to that reply |
| A rewind asks for confirmation in a VS Code dialog | It asks at the top of the chat page and quotes the message; a VS Code dialog asks only when the page cannot |
| Clicking a subagent's card in the Agent map scrolls to the call that started it | Clicking it opens the subagent's details. The card shows the subagent's latest step (`Working` before its first), how long it has run and its tokens, updated every second. The conversation's own card reads `Main agent · <model> · <tokens> tokens in context`. A background command's card still scrolls to its call |
| The copy of your current message pinned at the top folds to `agentTower.chat.foldedMessageLines` | It shows two lines; **Show more of the message** unfolds it to that height |
| A dot marks each line of a reply, with a line from the first dot to the last | Reply text has no dot, except a short one-line remark just before a tool call, which has a grey dot; a line joins only the tool calls, requests and remarks that follow one another |
| A date line sits above the first message of each day | There is none above the conversation's first message, only where the day changes |
| A finished edit row is folded, and unfolds into red and green lines in one column | It starts unfolded, and a change that deletes lines shows the two versions side by side |
| A compaction shows `Compacting the conversation…` | It shows `Compacting conversation` |
| A `Summary` row under the compaction line shows the summary | Click the compaction line itself |

### Your OpenCode Agent Plus settings

As described in [Your settings](migrate.md#your-settings), Agent Tower copies each `opencodeAgentPlus.*` setting you changed to the same setting under `agentTower.chat` (for example, `opencodeAgentPlus.bedrock.profile` becomes `agentTower.chat.bedrock.profile`).

| Setting | In Agent Tower |
| --- | --- |
| `opencodeAgentPlus.loadRestoredTabs` | Not copied: Agent Tower has no matching setting |
| `opencodeAgentPlus.model` | Copied only when it names an OpenCode model, not a `claude/...` or `codex/...` one |

With `agentTower.chat.engine` set to `auto` and an OpenCode model in `agentTower.chat.model`, New Conversation starts OpenCode.

### OpenCode next to OpenCode Agent Plus

Agent Tower intentionally handles OpenCode restarts and version selection differently from OpenCode Agent Plus.

If you change a setting that OpenCode starts with, Agent Tower waits until no OpenCode conversation is running a turn before it restarts OpenCode. Examples include `agentTower.chat.opencode.path`, `agentTower.chat.opencode.environment`, `agentTower.chat.todoList`, `agentTower.chat.bedrock.profile`, `agentTower.chat.bedrock.region`, and the stored Bedrock API key. This lets running turns finish. Messages you send while it waits go to the running OpenCode. OpenCode Agent Plus restarts OpenCode at once, so a running turn ends with an error.

If `agentTower.chat.opencode.path` is empty, Agent Tower skips copies older than 1.19.6 on `PATH` or in an installer's folder and keeps looking, including for a copy installed with **Download OpenCode 2.4.1**. It uses an old copy only if it finds nothing else. OpenCode Agent Plus uses the first copy it finds and reports it if it is too old, so an old copy on `PATH` can block the conversation list and keep you from starting conversations even when a working copy is installed. If you set `agentTower.chat.opencode.path`, both extensions use the copy you specify, even if it is too old.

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

In the Command Palette, you see `Agent Tower: ` before each command title, as in **Agent Tower: New OpenCode Conversation**.

| Command | What it does |
| --- | --- |
| **Connect a Model Provider** | Runs OpenCode's sign-in, `opencode auth login`, in a terminal |
| **Test OpenCode Connection** | Reports how many models OpenCode lists, and how many of them are on Amazon Bedrock |
| **Download OpenCode 2.4.1** | Downloads OpenCode 2.4.1 from OpenCode's GitHub releases |
| **Set Amazon Bedrock API Key**, **Clear Amazon Bedrock API Key** | Stores a Bedrock API key for OpenCode in VS Code's secret storage, or removes it |

## Limits

- With OpenCode 2, you can stop one subagent from its details in the Agent map with **Stop agent**, and stopping the turn leaves its subagents running. With OpenCode 1, a subagent stops only with its turn.
- With OpenCode 1, a conversation has no work plan or plan bar, [conversation brief](conversations-panel.md#see-where-a-conversation-stands), time-zone note, subagent progress, todo list, notices while OpenCode retries a request, messages to and from other conversations, [supervising](supervisor.md) or [skill search](skill-search.md), and you cannot rename it, rewind it (take the conversation and the files it changed back to before one of your messages) or fork it from a message; Agent Tower tells you once that the work plan needs OpenCode 2.
- The work plan also needs Python 3.7 or later on the machine where OpenCode runs.
- Agent Tower can list OpenCode conversations starting with OpenCode 1.19.6. Starting with OpenCode 2.4.1, the model can ask you questions, which appear as forms. If your version is too old for a feature you need, update OpenCode.
- **Download OpenCode 2.4.1** downloads only that version and is available only for macOS, Linux and Windows on x64 or arm64.
- OpenCode marks its rewind interface as experimental, so rewinding a conversation may stop working after an OpenCode update. The confirmation says "Rewinding is experimental in OpenCode."
- If you close the window while a rewind waits for your confirmation, the rewind OpenCode has staged stays pending in OpenCode; Agent Tower does not clear it.
- On Windows, start OpenCode's terminal interface with the project folder's full path on the command line. Without the full path, a chat tab opens the conversation even while the terminal interface has it open.
- On Windows, conversations started by `opencode run` appear in the **Conversations** sidebar even when `agentTower.sessions.hideBackground` is on. On Linux and macOS, that setting hides them along with other [background runs](organize-conversations.md#show-background-runs-sub-agents-and-empty-conversations).
- With OpenCode 2, connecting Amazon Bedrock adds OpenCode's full Bedrock catalog to the model list, including models your account or Region cannot call. Choose one you have access to in your selected Region.
- In a Remote-SSH window, OpenCode runs on the remote machine, so keep its configuration, AWS profiles and provider credentials there.

### Reopening an OpenCode conversation

Agent Tower reads a conversation back from OpenCode when you reopen it after using **Stop Background Conversations**. It also reads it back when you reopen it after the background process closed it because it was idle and no window had shown it for 30 minutes. With `agentTower.chat.runInBackground` off, this happens each time you reopen the conversation or reload the window (see [Conversations in the background](background.md)). In these cases, the page shows fewer details:

- Each reply's figures omit effort.
- Permission requests you already answered no longer appear.
- Each subagent call shows its prompt and result but omits the subagent's status line and steps.
- A turn OpenCode started on its own appears as part of the preceding turn. There is no notice, and the two turns share one figures line.

If OpenCode's export of the conversation fails or takes longer than 5 seconds, every message shows the time you reopened the conversation, and reply figures omit context and cost. If the background process still has the conversation open, you can close and reopen its tab and still see all the details, including the separate turns.

## See also

- [Chat pages](chat.md)
- [Conversations in the background](background.md)
- [Coming from another extension](migrate.md)
- [Settings and commands](settings.md)
