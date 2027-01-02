# Polish log

Overnight improvement job, Jan 2, 2027. One section per round. Work stays on a branch and is never merged automatically.

## Decisions made without asking

- The brief was cut off at "Art director: the". The panel used is art director, product designer, workflow designer, and assistant and phone designer.
- Screenshots come from the real UI in Chromium, not `screencapture`. The session could not run apps on the Mac. Alert screenshots use a simulated Mac bridge.
- Nothing is ever sent to a terminal without the user pressing Return, and nothing auto-approves. Labels state output timing and exit codes only.
- The boss's desk and chair were removed. They cost a quarter of the window and hid the floor.

## Round 1

- **Floor:** edge-to-edge room with a window wall, desks about twice as wide, labels at least 11 px on screen, workspace names above each group. Amber and bright red are used only when an agent needs a look.
- **Attention:** new model in `floor-model.js` and `attention.js`, in-app notices, badges in the sidebar and menu bar, ⌥5 to jump, arrow keys on the floor.
- **Fixed:** idle agents no longer turn amber after a minute. A session you stop no longer shows as failed. Brief used Health's button color. Red confirm buttons in Markets and Creator showed as mint or peach. Disabled primary buttons looked enabled.
- **Suite:** shared tokens for color, radius, type, buttons, cards and page width. All sidebar tools fit without scrolling. Split windows use the full stage.

## Round 2

- **Mac notifications** when an agent stops, goes silent or fails while Jarv is behind other apps or you step away. Off until you turn them on with the bell on the agent floor. They show the agent and workspace name, never terminal text. At most one per agent each minute.
- **Background clock:** the app keeps time for the page, so alerts don't depend on the window being visible. It asks macOS not to nap while agents run. The Mac can still sleep.
- **Jarvis answers** "who needs me?", "what are my agents doing?" and "what is Codex doing in Jarv?" from real sessions. It reads state aloud, never terminal text or prompts.
- **Phrasing:** polite openers, "remind me Friday at 3 pm to…", "when is my next meeting", "stop the timer", "take me to…", "run the tests in Jarv". "Jarvis" is understood as the Jarv workspace.
- **Fixed:** "remind me at 5" drafted 5 am. It now picks the next 5 o'clock, or waking hours on another day, and asks you to check it.
- **Floor:** starting an agent from the floor keeps you on the floor.
- **Empty states:** words and one clear action instead of bare dashes in Health, Markets and Creator.

## Round 3

- **Instruct in two keystrokes:** Command-Return pastes, then Return runs it. Holding the keys never pastes and runs. If new output arrives in between, focus moves to the output first, because it could be an approval question. Up arrow in an empty box recalls earlier instructions for that desk, kept in memory only.
- **Daily brief** includes coding agents: every failure, and at most one quiet agent.
- **Dock icon** shows the number of agents to check.
- **Floor art:** skyline with lit windows, new plants. **Markets:** the chart card matches the watchlist.

## Round 4

- **Search (Command-K)** is a launcher near the top of the window, ranks titles that start with your words first, and closes with a click outside.
- **Jarvis:** commands are grouped with a filter, a missed request suggests close commands you can edit, and three quick questions sit under the ask bar. The spoken brief drops zero counts and mentions agents to check.
- **Dates** read Yesterday, Today and Tomorrow. Overdue tasks say so in words.
- **Dialogs:** opening one no longer highlights Close. Backup, Coding tools and Connections share one row style. A missing CLI says "Not found on this Mac". An unclear time offers a one-click am/pm switch.
- **Controls:** fields, menus and checkboxes match the buttons beside them. Text uses four sizes instead of about 40 near-duplicates.
- **Fixed:** "at 5" said just after midnight picked 5 am.

## Round 5

- **Finish by voice:** a spoken reminder shows a card and asks "Save it?". Only a plain "save" or "yes" saves. Anything else saves nothing. Edit, Cancel and Undo work by click. Typed reminders still open the form. Tested with simulated speech, not a microphone.
- Checked every app with data in it and at 800 x 500, the smallest window. Fixed stretched menus in Creator analytics, curled row dividers, a stray dash in Health, and a hint covering desks in short windows.
- The floor's speech bubble sits on the monitor, so it no longer covers the workspace name.
- Performance: the Jarvis orb already stops when hidden, and nothing else animates off screen. No change needed.

## Round 6

- **Independent code review** of the whole branch. Every bug it found was fixed. The ones that run in the page were reproduced and retested in Chromium or Node. The three Swift ones were fixed by reading.
- **Most serious:** holding Return on Press Return sent it again and again, which could have answered an approval question. Now one press sends one Return.
- **Alerts:** an agent that crashes just after starting is always flagged, one agent is never counted as two, and clearing one agent keeps the grouped alert for the others.
- **Jarvis:** "next Friday" opens the form so you pick the date. "In the morning at 7" means 7 am. Trips that span days show in day answers. Save, Edit and Cancel stay after you leave the page. A workspace called "Codex Plugins" no longer takes over "open Codex".
- **Short windows:** desks spread sideways so labels fit at 800 x 500.
- **Phone-setup.md:** steps to reach the Mac from your phone.
- **Typing never reaches a terminal you can't see.** Opening a tool, zooming, minimizing, switching apps or showing the wallpaper now moves the keyboard out of a covered terminal. Before, "y" and Return could approve something behind another window.
- **Keyboard:** Command-L prompt bar, Command-N new task, Command-1 to 5 apps, Shift-Command-[ and ] workspaces, Command-Return confirms a dialog. Dialogs that start an agent or a paid review, or delete something, still need their own press. Menus take Home, End and typed letters.
- **Focus** stays put when a view redraws. In a sweep of up to 32 buttons in each of seven views, none lost it.
- **Contrast:** darker avatar, chips and Jarvis footer, clearer field borders. In the day theme, windows keep at least 60% tint behind small text.
- **Tab on the Mac:** a WebKit setting now lets Tab reach buttons. This needs a check on the real app.

## Round 7

- **"Am I free tomorrow at 3 pm?"** Jarvis checks your calendar and timed tasks, names what's in the way or what comes next, and lists all-day events separately. It also takes a day, "morning", "afternoon" or "tonight". If the calendar is off, or holds more events than Jarv reads, it says it can't be sure.
- **Trips** already under way read "Until Jan 7" in day answers.
- **Pull requests:** failed checks and requested changes come first, and each one takes about half the height. Shorter setup text.
- **Crowded floor:** with five or more workspaces, desks show a short name and state that fit. The time is still in the panel.
- **Contrast** measured again in 14 views, day and night, plus menus and dialogs. Everything measured passes 4.5:1, or 3:1 for large text, except a disabled menu item.
- **Cleanup:** removed about 90 overridden style rules from floor.css. Computed styles of every floor element are identical before and after.

## Round 8

- **PR #80 or #81:** compared side by side in `Compare-80-81.md`. Recommendation: merge #80.
- **Ideas from #81**, written separately here: an alert when text was pasted and Return never pressed, no held Return carried into a terminal, handing one agent's output to the other from its desk, live status in each terminal window, agents to check first in All sessions, and "What did I miss?".
- **Notices wait for you.** An in-app card that appears while you're away stays until twelve seconds after you're back.
- **Fixed on the floor:** the speech bubble was half hidden behind its monitor, and selecting a desk could leave the row behind it as an empty rug. The camera now keeps that row in view, or fades it out whole.
- **Fixed:** closing a sidebar menu after the sidebar redrew lost keyboard focus.

## Round 9

- **Start the day in one step:** the floor button, the brief, Command-K and "start my agents" offer the agents that were open when Jarv last closed. One dialog lists them with their folders. Each starts a new session in review mode with no prompt. Nothing starts without that dialog.
- **By name:** "start Codex in Jarv", "open Claude in AINA" and "stop Codex in Jarv" work in Jarvis. Starting and stopping still ask first.
- **Second independent review** of rounds 6 to 8. It found no way for Jarv to send Return by itself. Its 11 findings are fixed. The most serious:
  - A terminal that finished starting could take the keyboard from the prompt bar while you typed.
  - Selecting a desk in a short window could hide that desk.
  - "Am I free tomorrow evening at 8?" checked 8 am, and "Do I have anything tomorrow?" skipped events before 8 am.
  - A paste you never sent could silence that agent's later alerts.
  - Three backup files had been committed by mistake in round 6. They are gone and ignored.
- **Markets:** the empty watchlist shows company and fund names.

## Round 10

Walked one full day on sample data, 14 screenshots in `round-10/day-*`, and fixed what got in the way.

- **Evening wrap-up:** "wrap up my day" says what you finished, what's still open, habits left, tomorrow's first event and which agents are still running. "Move to tomorrow" lists the open tasks so you choose which ones move. After 6 pm it replaces "Brief me" under the ask bar.
- **Continue where Claude left off:** a checkbox in "Start last time's agents", off by default. It adds `--continue` and still passes `--permission-mode plan`, which the Claude Code docs say overrides a restored mode. Not offered for Codex, because I couldn't confirm that its sandbox setting overrides a resumed session when its background server is running. Type /resume in Codex instead.
- **Checked against the current tools:** Claude Code 2.1.358 and Codex 0.180.0 accept every option Jarv passes to start a session. Claude Code now calls its default mode "manual", and still accepts "default".
- **Fixed:** the morning answer cut off its last line, long sessions read "780:09" instead of "13h 0m", and the alert card stayed up after you jumped to the agent.
- **The lost-focus report** on the sidebar was a mistake in the test, which kept pressing buttons after folding the sidebar. Fixed the test. Three runs are clean.

## Round 11

- **Third independent review**, of rounds 9 and 10. Ten findings, all fixed. The most serious: "Move to tomorrow" could pull back a task you had since rescheduled, "next Friday evening at 8" was set for today, and restarting several agents didn't recheck each folder after you confirmed.
- **Say it to save it:** "I slept 7 and a half hours", "log 8,000 steps" or "log a 45 minute workout yesterday" opens the health form already filled in. You check it and save. The numbers stay out of speech and out of the reply.
- **Post ideas by voice:** "reel idea: sunrise over Koh Tao" saves a draft project in Creator Studio. Nothing is planned or posted.
- **Call sheet:** dates read "Mar 27, 2025 → Mar 28, 2025" and appear once at the top, not on every line. A line shows its own date only when it differs.
- **Health:** target rings no longer show the day of the month inside, which looked like a score.
- **Creator:** more room between the labels, tabs and buttons in the editor.

## Round 12

- **One interface font:** window titles, status, counts and timers used the code font, whose curled "f" made "Agent floor" look like a typo. Code font is now only for code, terminals, folder paths and keys.
- **Follow-ups:** after a calendar, free-time or agent answer, "and Friday?", "and at 5 pm?", "and Claude?" or "what about AINA?" reuse the last question. "Open it" presses the Open button on the answer. If the words don't fit, Jarvis treats them as a new question.
- **"Show" in the prompt bar** was called "Focus", the same word as the timer beside it.
- **Floor hint** goes away once you've opened a desk.

## Round 13

- **Focus time is remembered.** Each finished focus session adds to the day. See it in the weekly planner, the weekly review and "wrap up my day", or ask "how long did I focus this week?". Sessions you stop early don't count.
- **Fourth independent review**, of rounds 11 and 12. Nine findings, all fixed. The most serious: after "am I free tomorrow at 3 pm", "and at 10?" checked 10 pm instead of 10 am. Logging a health total now shows the old one it would replace.
- **Speed:** with 12 agents running and nothing printing, every screen but one uses 2% or less of the page's processor time. The exception was the Jarvis orb. At rest it now uses about a fifth less, and about 60% less when Jarv is behind other apps or untouched for a minute. Measured in Chromium without a graphics chip, so the Mac's own numbers will be lower. With all 12 printing 120 lines a second each, screens other than Jarvis stayed under half of one core.

## Round 14

- **Large displays:** checked every app at 1920 x 1080 and 2560 x 1440. Windows, pages and the floor stopped growing at laptop size, so a big screen was mostly wallpaper. They now fill it, text grows slightly, and desk labels grow with the desks. Windows you moved or resized yourself keep their place. Nothing changes below 1880 x 950, except that an agent window or the floor can use a little more of a tall window.
- **Recent output** shows more lines in tall windows.
- **Checked round 13:** typing in the journal survives a focus session ending, and a session counts on the day it ended.

## Round 15

- **Safety fix: Command-Return could submit a prompt.** Pressing it in a focused terminal sent Return, so pressing it twice to confirm a dialog could also submit whatever was waiting in the terminal behind it. Reproduced, then fixed. Only plain Return reaches a terminal now. PR #81 found this first.
- **Study plan:** "make a study plan for CFA Level I", or New in the planner. Enter the exam date, hours a week, review weeks and your topics. It shows the schedule, then adds one task per topic each week under one goal. Making a new plan for the same goal replaces its open tasks that are still to come and keeps finished and overdue ones. It doesn't subtract hours you've already done this week.
- **Fifth independent review**, of rounds 13 and 14. Seven findings, all fixed: a focus timer ending moved your cursor while you wrote in the journal, pausing in the last second lost the session, typing in the journal changed the Focus time figure, and a corrected health total went back when you changed the date. In the web preview, backups from the main version were refused, and timers in two tabs could pause saving or lose minutes.
- **Compared with #81 again.** It has changed a lot. Its Creator editor is now better than this one. See `Compare-80-81.md`.

## Round 16

- **Phone preview in the Creator editor:** the cover, your name and the caption as someone scrolling would first see them, beside the caption as you type. "Show all" opens the rest. It follows photo edits, the first clip and its framing. It's a plain phone, marked approximate.
- **Instagram limits:** a note appears when a caption goes over 2,200 characters or uses more than 5 hashtags. Instagram cut the limit from 30 to 5 in December 2025.
- **Sixth independent review**, of round 15. Ten findings, all reproduced and fixed. The most serious: a study plan with an exam name over 200 characters saved a goal that Jarv then refused to load, so everything opened read-only. Changing only a plan's date also lost its topics. Now the dialog opens with the current plan filled in.
- **Keys and terminals:** holding Escape to close a dialog no longer carries on into the terminal, where it can interrupt an agent. Opening the sidebar over a terminal in a narrow window takes the keyboard off it.
- **More ways to ask:** "study plan for CFA" and "make a CFA study plan".

## Round 17

- **Charts you can read:** market and health charts had grid lines with no values. They now show round values on the right. Steps, Move and Exercise show your target as a line.
- **Yield curve:** every maturity is labeled, and a dashed line shows the earlier curve you're comparing with. It appears only when all maturities share one earlier date.
- **Watchlist:** rows show the company or fund name instead of the same date on every line. A row shows its date only when its reading is older than the newest one. Price charts give the change over the whole period.
- **Seventh independent review**, of round 16. Ten findings, all fixed. The most serious: "create a task to finish my study plan" opened the study planner instead of adding the task, changing the exam name could put one exam's topics in another's plan, and a plan with two weeks left dropped back to 10 hours a week.
- **TikTok:** it also allows 5 hashtags, so the caption note covers both apps.

## Round 18

Two creative-director critiques, one of the floor and one of Coding Station, then an eighth independent review.

- **The floor:** each workspace name sits on its own rug, where before it looked like the title of the rug behind. Each agent is counted once in the header. Choosing a desk on a small floor keeps every other desk and alert in view. Output gets more room in the panel, and a failed agent has one start button, not two. Rugs are quieter, so color says what an agent is doing.
- **One state per agent:** terminals, sidebar, All sessions and the floor now use the same words. Before, a terminal could say "Running" in green while the floor called the same agent quiet. Dots turn gray when an agent is quiet and amber when it needs you.
- **Pasting:** the prompt bar says what it does ("Paste into both agents, then press Return in each"). After a paste, each terminal says "Pasted · press Return" until you do, and the button reads "Paste again" so the same text doesn't go in twice by accident.
- **Which terminal has the keyboard:** it gets a colored outline, and windows behind go gray. Title bars show the agent's own icon and name.
- **Alerts** no longer cover the layout buttons.
- **Fixed from the review:** nine findings. The most serious: reopening a study plan late in the week could fill in 35 or 70 hours instead of 10, and a chart with a single level could label $0.50 as "$1".

## Round 19

A critique of Jarvis, the brief and the planner, and a ninth independent review.

- **One list of priorities.** The Jarvis home screen, the brief and the spoken brief used to rank things differently. They now share one order, so a failed agent or check shows on the home screen too.
- **"Brief me" leads with the point:** "Good morning, Mateo. Start with Merge the calendar fix, overdue since yesterday." Then the next event, then counts. The button opens that task or agent. Exercise readings are still never spoken.
- **Finish from the brief:** "Mark done" is one click. An ordinary event takes at most one of the three places.
- **Planner:** tasks, habits and goals come first, totals below. In a small window your tasks show without scrolling.
- **Ask bar:** Up brings back your last question to edit. Escape clears the draft, then closes the answer.
- **Calendar answers** offer "Find a time" or "Open planner" where they used to offer the connection settings.
- **Small window:** the whole answer and the ask bar fit at 800 x 500. Notices no longer cover the ask bar.
- **Fixed from the review:** ten findings. The most serious: closing a failed agent's window could leave the sidebar half drawn and skip saving the window layout. Selecting the same desk twice could also show two different views.

## Round 20

- **Command-K opens on what matters:** agents to check, running agents, where you've just been, tasks due, then actions. Return on a stopped agent opens its terminal.
- **It finds more:** running agents by name in any workspace, initials ("nt" for New task), and other words ("dark", "voice", "back up"). It can start Claude Code or Codex, and still asks first. Finished tasks are gone from it.
- **Settings in one place:** agent alerts, briefing alerts, voice, coding tools, connections and backup. Command-comma opens it. Menus show their shortcuts.
- **Starting with a prompt written:** "Run this prompt at launch" is now at the top, where it used to be below the fold in a small window. Still off until you check it.
- **First run:** each empty agent window asks for the project folder first.
- **Small windows:** dialogs use the space for fields. In the workspace menu, "Change folder…" replaces the bare path, which looked like a link.
- **Fixed from the tenth review:** ten findings. The Mac test still expected the old brief wording and would have failed the next build. One Escape while Jarvis was speaking also deleted the answer. "Brief me" could say the same kind of event twice, or say nothing needs you right before counting an overdue task.
- **New tests** lock in the paste wording, the header counts, Command-K results, and a rule against the slow style rules found in round 18.

## Round 21

The windows used beside agents, and an eleventh independent review.

- **Tasks** understands dates as you type: "Ship the build Friday at 3 pm" becomes a task due then. If the words aren't clear, it saves them as typed. Finished tasks fold under "Done".
- **Notes:** "Make task" turns the line with your cursor into a task. With text selected, the buttons say "Use selection" and "Copy selection".
- **Prompts:** choose the agent from each row's menu. Type, then Return, to draft the first match. More prompts fit.
- **Pull requests:** a card says what's wrong first, such as "Changes requested" or which check failed. "Needs action" is a filter.
- **Pair agents:** Back keeps the goal and both edited prompts.
- **Handoff** says where the text goes and that you still paste it and press Return.
- **Keys:** Option-6 to Option-9 open Notes, Tasks, Prompts and Pull requests. Inside a text field they still type symbols such as •.
- **Safety fix: a held Return.** Choosing a saved prompt in Command-K and holding Return could paste it into running agents. It never pressed Return for them. Now one held Return acts once, everywhere in the app. Command-Return in Command-K could also confirm the dialog it opened. Fixed.

## Round 22

Opening this build for the first time, an accessibility check, and a twelfth independent review.

- **New page:** [Try this build](Try-this-build.md). Back up, open it, what to check first on a real Mac, and how to go back. The README names and shortcuts are up to date.
- **Your data:** main's saved data loaded here with nothing lost. Going back, main drops only the few things this build added. Tested with both versions in a browser.
- **Dates in Tasks:** last round's date reading could drop words or pick the wrong day, as in "Submit the day after tomorrow". It now takes a date only when it's plain. Otherwise it keeps every word and sets no date.
- **Easier to read:** the prompt bar and desk labels are less dim when a desk is chosen. Text fields show a clear ring when they have the keyboard.
- **New settings:** app text from 100 to 120%. The Mac's Increase Contrast setting now works in Jarv.
- **Screen readers and Tab:** All sessions tiles are named by agent, state and workspace. Tab skips desks that are out of view.
- **Bigger click area** on task checkboxes. They look the same.
- **Also fixed:** the Return that confirms Chinese, Japanese or Korean typing could paste the prompt. Finishing a task lost your place on the keyboard.

## Round 23

- **Agent floor in a small window:** choosing a desk used to hide both the desk and the instruction box. The agent now takes the whole space, with output on the left and your instruction on the right. Escape or "Whole floor" brings the room back.
- **Tasks** says the date back when it reads one from your words, so a wrong one is easy to catch. Questions never set a date.
- **Keyboards with symbols on Option:** Option-2 types @ in a terminal on a Spanish keyboard, where it used to jump to Codex. US keyboards work as before.
- **Thirteenth independent review.** Four findings, all fixed. The reviewer also ran the Mac smoke test's whole script in a browser with fake terminals, and it passed.
- **First push since round 17.** Rounds 18 to 23 share one Mac build.

## Round 24

- **Press Return is safer:** after a paste, Jarv moved you to Press Return even if the agent was asking for approval and had ignored the text. That Return would have answered its question. Jarv now waits until your text shows in the terminal. If it doesn't, Jarv says so and leaves the keyboard where it was.
- **Jarvis understands casual wording:** "yo what now", "remind me to call mom at like 6", "lock in for 45 minutes", "hows codex doing in jarv", "whats nvidia at". Before, 3 of 134 test phrases worked. Now all 134 do, though the code was tuned on them, so expect some misses in real use. Starting, stopping, moving and finishing still need your click.
- **New commands:** "Move send the invoice to Monday", "What am I posting this week?", "nvda vs amd" and "Open settings".
- **Typing could reach a hidden terminal** in a small window after Option-4. Fixed. Messages no longer cover the agent's buttons there.
- **Quick add** keeps the date in "Check in tomorrow" and "Turn it in tomorrow". "Rake leaves tomorrow" still needs a date picked by hand.
- **CodeRabbit's comments on this pull request:** about 30 were still open. 22 were real and are fixed, including a stop that failed hiding a later crash, a spoken reminder lost when saving failed, and handing off text selected on the floor. The rest were already fixed, by design or too small to matter.
- **Phone guides:** replace Tailscale's allow-all rule instead of adding to it, and check the router before you rely on it.
- **Fourteenth independent review.** Seven findings, all fixed.

## Round 25

Mateo chose #80 and my recommendation on every open question. PR #81 is closed, not merged. Its branch is kept.

- **Notes, Tasks, Prompts and Pull requests take turns** in one spot instead of piling up over the agents. A window you moved stays. Text in them is kept.
- **Logging a workout adds** to the day's exercise. The form shows the sum and its source, in case a synced total already counts it. A run or walk in miles or kilometers adds too. Steps and sleep still replace.
- **Focus time skips sleep.** If the Mac sleeps during a session, the timer picks up where it was. Checked in a browser with a faked clock, not on a Mac.
- **From #81, rebuilt in this design:** trend lines on the top market cards, key numbers on the call sheet, a clip area for new reels, and each post's status under its title.

## Round 26

- **Approval questions and Return:** two gaps left from round 24 are closed. If an approval question replaces your pasted text, Jarv steps back from Press Return at once. A short word such as "yes" no longer counts as shown because it appears inside "1. Yes, proceed". Approval menus are recognized by their wording, so one worded differently could be missed. Read the output first.
- **Fewer false warnings** that your text isn't in the terminal: slow terminals, tall pastes, images and repeats.
- **Coding Station:** the alert card sits beside the layout buttons instead of over an agent's title. Messages stay above a long prompt. Tool windows open in the middle. All sessions shows three clean lines for each agent. Agent windows keep their height when a session starts.
- **Jarvis:** questions such as "have codex changes been merged" stay questions. The evening wrap-up includes an event that runs past midnight. Canceling a spoken reminder closes the microphone.
- **Back up and restore** in Try-this-build.md never reuse an old or half-finished copy.
- **CodeRabbit:** nine more comments, all fixed. **Fifteenth independent review:** eight findings, all fixed.

## Round 27

- **Planner:** tasks due after Sunday no longer disappear without a word. The list says how many are later and when the next one is, and opens that week. Each habit shows its streak.
- **Health:** the small cards show your last seven days (average sleep, distance and workouts) instead of repeating "Apple Health". The source is in the tooltip. The target label no longer runs into the chart's numbers.
- **Setup:** if an agent isn't installed, Jarv names it, says nothing started and your draft is kept, and tells you what to do next. Pasting before sign-in names the agent that isn't ready. No more "bracketed paste".
- **Approval menus:** more wordings are recognized, including menus without numbers. Codex's questions were checked against its public source. Claude Code's were not, since its source isn't public.
- **Alert card** no longer covers the workspaces or Restore buttons in small windows.
- **Backup command** can't put a good copy inside a half-finished one.
- **Sixteenth independent review.** Six findings, all fixed.
- **Large text:** a label in the weekly totals was cut off at 120%.

## Round 28

- **Alert card** covered the buttons at the top of Brief and Memory. It now waits at the bottom right on most pages. On the Command page it stays above the Agents card.
- **Large text in a small window:** Jarvis's side cards no longer run under the ask bar, and the morning answer shows all its lines.
- **Streaks** in a past week show the streak that week ended with. **Seventeenth independent review:** five findings, all fixed, including two rare approval menus.
- **Small wording:** "1 event left". Call prep doesn't count tickers before there is any data.
- Creator, Markets, Memory and Settings needed nothing else. The remaining findings are getting small.

## Round 29

Ran the real Claude Code 2.1.358 and Codex 0.180.0 for the first time, on Linux, signed out, in an empty folder. A stand-in model on the same machine made them show real approval menus. No account or key was used.

- **Alerts would have missed approvals.** While they wait for you, Claude Code blinks a dot and Codex blinks its window title. Jarv took that for output, so the agent read "Working" and never counted as one to check. Jarv now counts output only when something readable on the screen changes. Replayed from the recordings: before, "Working" forever. After, an alert in about ten seconds.
- **The last line** in All sessions, on the floor and from Jarvis was often the app's own hints ("? for shortcuts"). It is now what the agent said, or its question.
- **Codex's folder question** says "enter continue", which Jarv didn't recognize as a menu. It does now.
- **If a menu is open when you paste,** Jarv says Return would answer the menu, instead of saying it can't see your text.
- The recorded screens are in `tests/agent-screens.json`. Renew them when these apps change how they draw.
- **Eighteenth independent review** of round 28: six small layout and wording findings, all fixed.
- **Still untested:** signed-in sessions, edits, and both apps inside Jarv on a Mac.

## Round 30

More of the real Claude Code and Codex, this time at the width of a Jarv window and replayed at the speed they ran.

- **Round 29's fix was half right.** While Claude Code thinks, only its turning mark moves, so Jarv called it quiet and would have alerted early. It now reads Working for a whole slow answer, and alerts about 12 seconds after the answer. Waiting for approval still alerts. Codex was right both times.
- **Press Return:** after it sends, the keyboard goes back to the instruction box. A second Return, or Space, used to send another Return, which could have answered a new question.
- **A failed agent** shows its error, not its last good answer.
- **File-edit approval, slow commands, prompts at launch, Ctrl-C** and menus that wrap were recorded and read correctly. Claude Code's plan approval wasn't reached.
- **The recordings are now in the repo.** Git was ignoring the file, which would have failed the next Mac build.
- **Backup and restore** in Try-this-build.md finish the copy before anything moves.
- **CodeRabbit:** eight more comments, all fixed. **Nineteenth independent review:** four findings, all fixed.

## Round 31

Walked through a whole day with the keyboard, using the recordings: brief, start two agents, Markets, alert, answer, floor, hand over, log a workout, wrap up. It needed very little.

- **Return saves** in any dialog with a one-line field, as in other Mac apps. "I did a 45 minute workout" then Return is now all it takes. Starting, stopping and deleting still need their own press.
- **Recent output** on the floor leaves out the picture Codex draws when it opens.
- **Claude Code's plan approval** was recorded and is recognized. This is what Jarv's review mode shows when a plan is ready. Its first choice is "Yes, and use auto mode", so look before pressing Return.
- **Twentieth independent review:** two findings, both fixed ("and tmrw?" used the wrong day, and "two and a half minutes" lost its time).

## Round 32, the last

- **A second approval right after the first now alerts.** Answering with one key, such as "y", didn't count as a new turn, so a question a few seconds later raised nothing.
- **Alert path read end to end,** Swift included. Replayed with Jarv behind another app, the alert leaves about 17 seconds after the question. Each agent gets at most one Mac alert a minute. Mac alerts are off until you turn them on with the bell on the floor.
- **Twenty-first independent review:** that one finding, fixed.

## Builds

Each push to this pull request runs one Mac build. The repo is public, so these are free, but rounds are now pushed in batches.

## For Mateo to decide

- When to merge PR #80.

## Next

1. Mateo tries this build with [Try-this-build.md](Try-this-build.md), then merges PR #80.

## Needs a real Mac

Alert timing with live Claude Code and Codex sessions, the first notification permission prompt, clicking a notification, the Dock count, and answering a reminder by voice.

Also: "Continue Claude Code's last conversation" in a folder with history and in one without.
