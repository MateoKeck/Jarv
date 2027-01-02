# Reach Jarv from your iPhone

Two ways, both private. Start with A. The reasons and the longer plan are in [Phone-plan.md](Phone-plan.md). Nobody has run these steps on your Mac yet, and app screens change, so follow the linked page if something looks different.

## A. Claude Code from the Claude app

Best for answering Claude and sending the next prompt. Works for Claude sessions only, not Codex.

1. Start Claude Code in Jarv as usual.
2. In that terminal, type `/remote-control` and press Return. A link and QR code appear.
3. On the iPhone, open the Claude app, tap **Code** and pick the session, or scan the code.
4. Send a short message and check it shows up in Jarv.
5. Turn on two-step sign-in for the account you use with Claude. Anyone who gets into it could reach these sessions.

You need a paid Claude plan and to be signed in to Claude Code with your claude.ai account. An API key won't work. [Official guide](https://code.claude.com/docs/en/remote-control)

## B. Your whole Mac screen

Best for seeing the Agent floor, Codex and everything else.

**On the Mac**

1. System Settings → General → Sharing → turn on **Screen Sharing**. Click the (i) and allow **only your user**. From now on, other devices on your own Wi-Fi can reach the sign-in screen too, so use a strong Mac password and turn this off on shared networks.
2. Install [Tailscale](https://tailscale.com/download) and sign in. Turn on two-step sign-in for the account you use.
3. System Settings → Energy → prevent automatic sleeping when the display is off. Leave Jarv open.
4. In Tailscale's menu, copy this Mac's name.

**On the iPhone**

5. Install Tailscale and sign in to the **same** account.
6. Install a screen viewer that supports Mac sign-in. Screens 5 is one, and [its maker has a Tailscale guide](https://help.edovia.com/en/screens-5/connecting-anywhere/tailscale). It is a paid app, so check the price first.
7. Add a computer, paste the Mac's Tailscale name and sign in with your Mac user.

**Test it**

8. Turn Wi-Fi off on the iPhone. With Tailscale on, it should connect. With Tailscale off, it should fail. If it still connects with Tailscale off, turn Screen Sharing off and check your router for port forwarding.

Before you rely on this, look in your router's settings and check that nothing is forwarded to this Mac.

## Never do these

- Don't open ports on your router for this.
- Don't use Tailscale **Funnel**. It puts things on the public internet.
- Don't turn on "VNC viewers may control screen with password" unless your viewer needs it. If it does, use a new, unique password.

Anyone who gets in this way controls your Mac, including every terminal. If you lose the phone, remove it at [login.tailscale.com](https://login.tailscale.com/admin/machines) from another device first.
