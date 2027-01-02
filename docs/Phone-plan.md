# Reaching Jarv from your iPhone

This is a plan. Nothing here has been built or turned on. For the steps alone, use [Phone-setup.md](Phone-setup.md).

## The short answer

Use **Tailscale** as a private network between your iPhone and your Mac, and build on it in stages.

1. **First, no code:** view the Mac's screen with Screen Sharing over Tailscale. For Claude Code, also use its own Remote Control.
2. **Next:** a small read-only status page in Jarv, reached only through Tailscale.
3. **Later, if you use it daily:** put that status in the iPhone app you already have.

Stop after any stage that is good enough.

## The risk, plainly

Jarv controls terminals. Anyone who can type into a terminal on your Mac can read your files, use your saved logins, push code and install software. That is **remote code execution**: running commands on your computer from somewhere else.

So a remote door into Jarv is a door into your whole Mac. Four rules follow:

- **Nothing goes on the public internet.** No router port forwarding, no Tailscale Funnel, no ngrok or similar tunnel, no public web address.
- **Two locks, not one.** Being on the private network is the first. A password or paired phone is the second.
- **Look before touch.** Start with reading. Add actions one at a time, if ever.
- **You can turn it off quickly.** Know the off switch before you turn it on.

A private network lowers the risk a lot. It does not remove it. A stolen unlocked phone, a taken-over Tailscale login or a bug in the software could still get someone in.

## How it fits together

```
 iPhone                    private, encrypted                  Your Mac
+-----------+            +--------------------+            +---------------------+
| Tailscale | <--------> |  your own tailnet  | <--------> | Tailscale           |
| + viewer  |            |  (only your        |            |   |                 |
| or Safari |            |   devices)         |            |   +- Screen Sharing |
+-----------+            +--------------------+            |   +- Jarv status    |
                                                           |      page (stage 2) |
      Public internet: no open door, no public address     +---------------------+
```

## Words to know

| Term | Meaning |
| --- | --- |
| Tailscale | An app that links your own devices over an encrypted private network |
| Tailnet | Your private group of devices in Tailscale |
| Tailscale **Serve** | Shares a page with your tailnet only. The safe one |
| Tailscale **Funnel** | Shares a page with the whole internet. Never use it for Jarv |
| VNC | The standard many phone apps use to view a computer's screen |
| `127.0.0.1` or localhost | An address only the Mac itself can reach |
| Port | A numbered door on a computer. Each service listens at one |
| Token | A long random password that one app stores for another |

## The options

| | A. Screen Sharing | B. Status page in Jarv | C. Extend the iPhone app | D. The agent's own phone app |
| --- | --- | --- | --- | --- |
| What you get | The whole Mac screen | A phone-sized page: who needs me, tasks, brief | The same, as an app | A chat view of one coding session |
| Code needed | None | Medium | Large | None |
| Comfort on a phone | Poor. Tiny text, fiddly typing | Good | Best | Good |
| If someone gets in | **Full control of the Mac** | Reads your status, if it stays read-only | Same as B | Control of that agent session |
| Public exposure | None, if set up as below | None, with Serve | None, same path as B | No open door. It goes through the provider's servers |
| Main drawback | All or nothing | Another thing to secure | Apple signing and upkeep | One provider each. No Jarv planner |

### A. Apple Screen Sharing over Tailscale

Screen Sharing is built into macOS. You need a VNC viewer app on the iPhone. Turn it on under [System Settings → General → Sharing](https://support.apple.com/guide/mac-help/mh11848), and limit it to your own user.

Be aware of three things:

- Some viewer apps need the setting **VNC viewers may control screen with password**. Apple describes this access as [nearly unrestricted and less secure than its own tools](https://support.apple.com/en-gb/guide/remote-desktop/apde0dd523e/mac), and warns that other viewers might not encrypt what you type. Tailscale encrypts the trip, which is why you should only connect through it. Prefer a viewer that signs in with your Mac account. If you need the VNC password, make it unique.
- Tailscale does not replace the normal network. While Screen Sharing is on, **other devices on the same Wi-Fi can also try to connect**. That matters most for a laptop on shared Wi-Fi. Turn Screen Sharing off before taking a laptop out.
- It shows everything on the Mac, not just Jarv.

### B. A small web page served by Jarv

Jarv would answer requests only at `127.0.0.1`. Tailscale Serve would pass requests from your devices to it. This would be Jarv's first listening service. The README says today that no web server listens for commands, so that line must change when this ships.

[Tailscale's own advice](https://tailscale.com/docs/features/tailscale-serve) is to keep such a service on localhost. Otherwise someone could reach it directly and fake the identity details that Serve adds.

Do not simply show the existing Jarv interface on the phone. That interface can start agents and type into terminals. Build a separate small page that has no such features in it.

### C. The iPhone companion app

`companions/JarvHealth` reads Apple Health and shares a file by AirDrop. It has no network code. Extending it gives you a proper app, Face ID and automatic health updates, but it still needs option B on the Mac to talk to.

There is also a signing catch. With a free Apple account, [apps you install yourself stop working after 7 days](https://developer.apple.com/support/compare-memberships/) until you rebuild them. Push notifications [need the paid Apple Developer Program](https://developer.apple.com/forums/thread/811929).

### D. The agent's own phone access

- **Claude Code:** type `/remote-control` in a Claude session inside Jarv, then open it in the Claude app. Claude keeps running on your Mac, [makes outbound connections only and opens no inbound ports](https://code.claude.com/docs/en/remote-control). It can send push notifications when it needs a decision. It needs a Claude subscription, and the transcript is stored on Anthropic's servers while connected.
- **Codex:** phone control works with the [ChatGPT desktop app, and setup cannot start from the Codex CLI](https://learn.chatgpt.com/docs/remote-connections). I found nothing saying it can reach a Codex terminal running inside Jarv. Use Screen Sharing for those.

This is still remote control of your Mac. Your provider account becomes the lock, so protect it well.

## Recommended path

### Stage 0. Get the Mac ready

Do this at the Mac.

- [ ] Use a strong Mac login password. Keep FileVault on.
- [ ] Use a six-digit or longer iPhone passcode and Face ID.
- [ ] Turn on two-step sign-in for the account you use with Tailscale, and for Claude and ChatGPT.
- [ ] Update macOS and iOS.
- [ ] Set the Mac not to sleep while plugged in. The display can turn off. A sleeping Mac cannot be reached.
- [ ] Check your router has no port forwarding to this Mac.

After a restart, a FileVault Mac may need someone to sign in at the keyboard first. Quitting Jarv ends its terminals, so leave it open or minimized.

### Stage 1. See the Mac from your phone, no code

1. Install Tailscale on the Mac and iPhone. Sign in to the same account. The [Personal plan is free for non-commercial use](https://tailscale.com/pricing).
2. In the Tailscale admin page, turn on [device approval](https://tailscale.com/docs/features/access-control/device-management/device-approval). New devices then wait for your OK.
3. A new tailnet [lets all its devices talk to each other](https://tailscale.com/docs/features/access-control/acls). If you will have more than these two devices, **replace** that default allow-all rule with one that lets only your iPhone reach the Mac, and only on the Screen Sharing port, 5900. Rules only add access, so a narrow rule next to the default one changes nothing.
4. Turn on Screen Sharing for **only your user**. Leave **Anyone may request permission to control screen** off.
5. In the iPhone viewer, connect to the Mac's Tailscale name. Turn on the viewer's Face ID lock if it has one.
6. For Claude sessions, try `/remote-control`. Turn on [Require trusted devices](https://code.claude.com/docs/en/remote-control) in your Claude settings.

**Check it is private.** Each test should behave as shown:

| Test | Expected |
| --- | --- |
| iPhone on cellular, Tailscale **on** | Connects |
| iPhone on cellular, Tailscale **off** | Fails |
| `tailscale funnel status` on the Mac | Nothing shared publicly |

**Done when** you can open Jarv's Agent floor from cellular and read what an agent is doing.

Use this for a couple of weeks. Write down what you reach for. If it is mostly "is anyone waiting on me?", go to stage 2. If you hardly use it, stop here.

### Stage 2. A read-only status page

**What it shows:** who needs a look, agent states, today's tasks, next event and the brief. Agent states come from the same function Jarvis uses for "who needs me", so both always agree.

**What it leaves out:** terminal output, launch prompts, folder paths, journal, memories and health. Terminal output is the biggest temptation and the likeliest place for a leaked key.

**What it cannot do:** type, paste, press Return, start, stop, approve or edit.

Security requirements for whoever builds it, all of them required:

- [ ] Off by default. A clear switch and a visible "Phone access on" label in Jarv.
- [ ] Listens on `127.0.0.1` only. Never `0.0.0.0`, which means every network.
- [ ] Shared with `tailscale serve`, never `funnel`.
- [ ] **Its own pairing.** Jarv shows a one-time code on the Mac. The phone swaps it for a random token. Jarv stores only a hash of it and can revoke it. Tailscale's identity details are not enough alone, because any program on the Mac, including an agent, can call localhost and fake them.
- [ ] A fixed list of read-only addresses. Everything else is refused.
- [ ] Checks the `Host` and `Origin` of each request, so another website cannot trick your browser into reading it.
- [ ] No route from this server to `Sessions.input`, `start` or `stop`. Keep it in a separate Swift file that receives a finished summary and never the terminal objects.
- [ ] All names shown as plain text, never as HTML.
- [ ] Limits on request size, speed and failed pairing attempts.
- [ ] `no-store` on every response, and a log of pairings and refusals with no private content.

Apple's built-in Network framework can do this without adding a dependency. Jarv's own window keeps its strict rules. Nothing about its `connect-src 'none'` setting needs to loosen.

Before turning on HTTPS in Tailscale, give the Mac a boring name. Certificates put the [machine name in a public list](https://tailscale.com/docs/how-to/set-up-https-certificates). That reveals the name only, not access.

**Tests:** wrong token, revoked token, no token, bad `Host`, other website's `Origin`, oversized request, unknown address, and a check that port access from Wi-Fi fails. Get a security-focused review before first use.

**Done when** you can answer "does anyone need me?" from your phone without opening a terminal.

### Stage 3. Put it in the iPhone app

Only if you open the page most days.

- Show the same status in the companion app.
- Keep the token in the iPhone Keychain and require Face ID.
- Send the 30-day health summary to Jarv on your tap, in place of AirDrop. Keep Jarv's review step before import. This adds the first way to send data in, so give it its own permission.
- Decide then whether the paid Apple account is worth it. Without it, expect to reinstall about once a week and have no push alerts.

Health and agent status should stay separate choices in the app.

### Stage 4. Actions, maybe never

If reading is not enough, add fixed actions one at a time, safest first:

1. Add a task.
2. Save a **draft** instruction for an agent. You send it later at the Mac.
3. Stop a session, with Face ID.

**Do not add** a text box that types into a terminal, or a button that approves an agent's request. For those moments, use Screen Sharing or Claude Remote Control, where you can read the full context first.

## If your phone is lost

Do these from any computer, in order:

1. [Remove the iPhone from your tailnet](https://tailscale.com/docs/features/access-control/device-management/how-to/remove).
2. Mark it lost in Find My.
3. Sign the phone out of Claude and ChatGPT.
4. At the Mac, revoke the phone in Jarv and change the VNC password if you set one.

If you think someone got in, turn off Screen Sharing and Tailscale on the Mac first. Then change passwords and replace any API keys stored there.

## Quick off switch

| To stop | Do this |
| --- | --- |
| Everything private | Quit Tailscale on the Mac and turn off Screen Sharing |
| Screen viewing | System Settings → General → Sharing → Screen Sharing off |
| The status page | Turn off Phone access in Jarv, then `tailscale serve reset` |
| A Claude session | Run `/remote-control` in it and choose disconnect |

Quitting Tailscale alone does not stop Screen Sharing on your local Wi-Fi.

## What I could not check

- I have not tested any of this on your Mac or iPhone, or with a specific viewer app.
- I do not know which plan your Claude account uses, or whether a work account blocks Remote Control.
- Settings and plan limits change. Recheck the linked pages when you start.
