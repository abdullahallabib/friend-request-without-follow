'use strict';
/*
 * Friend Request Without Follow
 * You click "Add Friend" yourself. Right after Facebook confirms the
 * request, this unfollows the person, so the request stays pending
 * but you are not following them.
 * It never sends a request by itself, never cancels a request and
 * never unfriends anyone.
 */

const LABELS = {
  add: ['add friend', 'add as friend', 'বন্ধু যোগ করুন', 'বন্ধু হিসেবে যোগ করুন'],
  following: ['following', 'ফলো করছেন', 'অনুসরণ করছেন'],
  follow: ['follow', 'ফলো করুন', 'অনুসরণ করুন'],
  unfollow: ['unfollow', 'আনফলো করুন', 'অনুসরণ বন্ধ করুন'],
  cancelRequest: [
    'cancel request', 'request sent', 'requested',
    'অনুরোধ বাতিল করুন', 'অনুরোধ পাঠানো হয়েছে', 'অনুরোধ করা হয়েছে'
  ]
};

const RESERVED = new Set([
  '', 'friends', 'watch', 'marketplace', 'groups', 'gaming', 'events',
  'messages', 'notifications', 'search', 'settings', 'help', 'pages',
  'people', 'photo', 'photos', 'video', 'videos', 'reels', 'stories',
  'bookmarks', 'memories', 'saved', 'jobs', 'dating', 'live', 'me',
  'login', 'recover', 'policies', 'privacy', 'terms', 'about', 'ads',
  'business', 'creators', 'fundraisers', 'offers', 'weather', 'news'
]);

function normText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function textMatches(text, labels) {
  const t = normText(text);
  if (!t) return false;
  return labels.some((label) => t === label || t.startsWith(label + ' '));
}

function normalizeProfileUrl(href) {
  try {
    const u = new URL(href, 'https://www.facebook.com');
    if (!/(^|\.)facebook\.com$/.test(u.hostname)) return null;
    if (u.pathname === '/profile.php') {
      const id = u.searchParams.get('id');
      return id ? 'https://www.facebook.com/profile.php?id=' + id : null;
    }
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length !== 1 || RESERVED.has(parts[0].toLowerCase())) return null;
    return 'https://www.facebook.com/' + parts[0];
  } catch (e) {
    return null;
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { normText, textMatches, normalizeProfileUrl, LABELS };
}

if (typeof document !== 'undefined' && typeof chrome !== 'undefined' && chrome.storage) {
  let enabled = true;
  const recent = new Map(); // profileUrl -> timestamp, dedupe double clicks

  chrome.storage.local.get({ enabled: true }, (v) => { enabled = v.enabled !== false; });
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.enabled) enabled = changes.enabled.newValue !== false;
  });

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function toast(message, ok) {
    const old = document.getElementById('frnf-toast');
    if (old) old.remove();
    const el = document.createElement('div');
    el.id = 'frnf-toast';
    el.textContent = message;
    el.style.cssText = [
      'position:fixed', 'left:50%', 'bottom:28px', 'transform:translateX(-50%)',
      'z-index:2147483647', 'max-width:88vw', 'padding:10px 16px',
      'border-radius:10px', 'font:600 14px/1.4 system-ui,sans-serif',
      'color:#fff', 'box-shadow:0 6px 24px rgba(0,0,0,.35)',
      'background:' + (ok === false ? '#b3261e' : '#1b5e20')
    ].join(';');
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 5500);
  }

  function visible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function clickables(root) {
    return Array.from((root || document).querySelectorAll(
      'button, [role="button"], [role="menuitem"], a[role="button"]'
    )).filter(visible);
  }

  function elText(el) {
    return normText(el.getAttribute('aria-label') || el.innerText || el.textContent);
  }

  // Find a visible button whose text matches one of the labels.
  // If anchor {x,y} is given, pick the one closest to it (profile header),
  // so suggestion cards elsewhere on the page are never touched.
  function findButton(labels, root, anchor) {
    const hits = clickables(root).filter((el) => textMatches(elText(el), labels));
    if (!hits.length) return null;
    if (!anchor) {
      hits.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      return hits[0];
    }
    hits.sort((a, b) => {
      const ra = a.getBoundingClientRect();
      const rb = b.getBoundingClientRect();
      const da = Math.hypot(ra.left + ra.width / 2 - anchor.x, ra.top + ra.height / 2 - anchor.y);
      const db = Math.hypot(rb.left + rb.width / 2 - anchor.x, rb.top + rb.height / 2 - anchor.y);
      return da - db;
    });
    return hits[0];
  }

  function centerOf(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  // Profile link inside the card that contains the Add button, if any.
  function cardProfileUrl(addBtn) {
    let node = addBtn;
    for (let i = 0; i < 10 && node; i++) {
      node = node.parentElement;
      if (!node) break;
      const links = node.querySelectorAll('a[href]');
      for (const a of links) {
        const url = normalizeProfileUrl(a.href);
        if (url && normText(a.innerText).length > 1) return { url, card: node };
      }
    }
    return null;
  }

  async function waitFor(fn, timeoutMs, stepMs) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const v = fn();
      if (v) return v;
      await sleep(stepMs || 400);
    }
    return fn() || null;
  }

  // Unfollow on the profile page we are currently on.
  // anchor = where the Add/Cancel button is, to stay in the profile header.
  async function unfollowHere(anchor) {
    const followingBtn = await waitFor(
      () => findButton(LABELS.following, document, anchor), 10000
    );
    if (!followingBtn) {
      // No Following button: either already not following, or UI changed.
      return !!findButton(LABELS.follow, document, anchor);
    }

    followingBtn.click();
    await sleep(900);

    let unfollowItem = await waitFor(
      () => findButton(LABELS.unfollow, document, null), 3000, 300
    );
    if (unfollowItem) {
      unfollowItem.click();
    } else if (!findButton(LABELS.following, document, anchor)) {
      return true; // Following button toggled straight to Follow.
    } else {
      // Fallback: the "..." more-options menu in the profile header.
      const more = clickables(document).find((el) => {
        const t = elText(el);
        const r = el.getBoundingClientRect();
        const near = !anchor || Math.abs(r.top - anchor.y) < 160;
        return near && (t.includes('more options') || t.includes('আরও অপশন') || t === 'more');
      });
      if (more) {
        more.click();
        unfollowItem = await waitFor(
          () => findButton(LABELS.unfollow, document, null), 3000, 300
        );
        if (unfollowItem) unfollowItem.click();
      }
    }

    // Verify: Following gone (Follow may appear instead).
    const done = await waitFor(
      () => !findButton(LABELS.following, document, anchor), 6000, 400
    );
    return !!done;
  }

  async function handleAddClick(addBtn) {
    const anchor = centerOf(addBtn);
    const currentProfile = normalizeProfileUrl(location.href);
    const card = cardProfileUrl(addBtn);
    const targetUrl = card ? card.url : currentProfile;
    if (!targetUrl) return;

    const now = Date.now();
    if (recent.get(targetUrl) && now - recent.get(targetUrl) < 60000) return;
    recent.set(targetUrl, now);

    const isMainProfile = currentProfile && targetUrl === currentProfile;

    // If he was already following this person on purpose, do not touch it.
    let wasFollowing = false;
    if (isMainProfile) {
      wasFollowing = !!findButton(LABELS.following, document, anchor);
    } else if (card) {
      wasFollowing = !!findButton(LABELS.following, card.card, null);
    }
    if (wasFollowing) return;

    // Wait until Facebook confirms the request was sent.
    const confirmed = await waitFor(() => {
      if (!addBtn.isConnected) return true;
      if (!textMatches(elText(addBtn), LABELS.add)) return true;
      if (findButton(LABELS.cancelRequest, isMainProfile ? document : card.card,
                     isMainProfile ? anchor : null)) return true;
      return false;
    }, 12000);
    if (!confirmed) {
      toast('Request পাঠানো নিশ্চিত হয়নি, তাই unfollow করা হয়নি।', false);
      return;
    }
    await sleep(700);

    if (isMainProfile) {
      const ok = await unfollowHere(anchor);
      toast(ok
        ? 'Request গেছে, follow করা হয়নি।'
        : 'Request গেছে, কিন্তু unfollow করা যায়নি — নিজে একবার দেখো।', ok);
    } else {
      // People You May Know / search card: unfollow from the profile
      // in a background tab, one at a time.
      chrome.runtime.sendMessage({ type: 'queue-unfollow', url: targetUrl }, () => {
        void chrome.runtime.lastError;
      });
      toast('Request গেছে, unfollow করা হচ্ছে…', true);
    }
  }

  document.addEventListener('click', (event) => {
    if (!enabled) return;
    const btn = event.target.closest && event.target.closest('button, [role="button"]');
    if (!btn || !textMatches(elText(btn), LABELS.add)) return;
    handleAddClick(btn).catch(() => {});
  }, true);

  // Result coming back from a background profile tab.
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'unfollow-result') {
      toast(msg.ok
        ? 'Request গেছে, follow করা হয়নি।'
        : 'Request গেছে, কিন্তু unfollow করা যায়নি — profile-এ গিয়ে নিজে unfollow করো।',
        msg.ok);
    }
  });

  // If this tab was opened by the extension to unfollow someone, do it
  // and report back. Only when the request is really pending.
  chrome.runtime.sendMessage({ type: 'am-i-queued' }, async (job) => {
    if (chrome.runtime.lastError || !job || !job.url) return;
    try {
      await sleep(1800);
      const pending = await waitFor(
        () => findButton(LABELS.cancelRequest, document, null), 12000
      );
      if (!pending) {
        chrome.runtime.sendMessage({ type: 'unfollow-done', ok: false });
        return;
      }
      const ok = await unfollowHere(centerOf(pending));
      chrome.runtime.sendMessage({ type: 'unfollow-done', ok });
    } catch (e) {
      chrome.runtime.sendMessage({ type: 'unfollow-done', ok: false });
    }
  });
}
