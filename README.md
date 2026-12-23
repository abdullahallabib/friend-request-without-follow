# Friend Request Without Follow

A small Chrome extension (Manifest V3). You click **Add Friend** yourself —
from a profile, or from People You May Know / search. Facebook normally
makes you follow the person as soon as the request is sent. This extension
unfollows them right after the request is confirmed, so the request stays
pending but you are not following them.

## How it works

- **Profile page:** after your Add Friend click, it waits for Facebook to
  confirm the request, then clicks Following → Unfollow in the profile
  header and shows a small message.
- **People You May Know / search card:** after your click, it opens the
  person's profile in one inactive background tab, unfollows there, and
  closes the tab. Multiple clicks are queued and handled one at a time.
- If you were **already following** the person before clicking, it does
  nothing — an intentional follow is never removed.
- It never sends a friend request by itself, never cancels a request,
  and never unfriends anyone.
- Toggle it on/off from the extension popup.

## Install (Chrome, free, no Web Store)

1. Keep this folder somewhere permanent, e.g. `~/Documents/`.
   Chrome runs the extension from this folder — do not move or delete it.
2. Open `chrome://extensions`, turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. Refresh any open Facebook tab.

## Privacy and limits

- Only permission: access to facebook.com pages, plus local storage for
  the on/off toggle and the last result. No password, no server, nothing
  leaves your browser.
- Facebook has no "request without follow" option, so there is a brief
  moment (a few seconds) where you are following the person before the
  unfollow happens.
- If Facebook changes its button labels or layout, the unfollow may fail;
  the extension then tells you instead of clicking anything random.
- Automated clicks always carry a small account risk, never zero. This
  extension only acts after your own manual Add Friend click, one person
  at a time, which keeps that risk low.

## Firefox version

This package is the Firefox build (same code, Firefox manifest:
`background.scripts` instead of a service worker, plus a Gecko add-on ID).

Temporary test install: open `about:debugging#/runtime/this-firefox`,
click **Load Temporary Add-on**, and select `manifest.json` in this folder.
A temporary add-on is removed when Firefox restarts. For a permanent
install, the add-on must be signed through addons.mozilla.org (free),
or loaded in Firefox Developer Edition / Nightly / ESR with unsigned
add-ons allowed. After installing, if Facebook access is not granted
automatically, allow it in the add-on's Permissions tab.
