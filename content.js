// Friend Request Without Follow v3
// You click Add Friend himself. Extension opens ONLY that exact
// profile in a background tab, verifies it is the same profile, waits
// and refreshes for up to ~60s for the Following button, unfollows,
// and reports honestly if it never appears (e.g. locked profile).
(() => {
  'use strict';
  if (!chrome.runtime || !chrome.runtime.id) return;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const RESERVED = new Set(['friends','groups','watch','marketplace','gaming',
    'events','pages','search','notifications','messages','settings','help',
    'login','photo','photos','videos','reels','stories','bookmarks',
    'memories','saved','people','hashtag','sharer','dialog']);

  function profileUrl(href) {
    try {
      const u = new URL(href, location.origin);
      if (!/(^|\.)facebook\.com$/.test(u.hostname)) return null;
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length !== 1) return null;
      if (parts[0] === 'profile.php') {
        const id = u.searchParams.get('id');
        return id ? `https://www.facebook.com/profile.php?id=${id}` : null;
      }
      if (RESERVED.has(parts[0].toLowerCase())) return null;
      return `https://www.facebook.com/${parts[0]}`;
    } catch { return null; }
  }
  function label(el) {
    return norm(el.getAttribute && el.getAttribute('aria-label')) ||
           norm(el.innerText || el.textContent);
  }
  function clickables(root) {
    return [...root.querySelectorAll('[role="button"],[role="menuitem"],button')]
      .filter((el) => el.getClientRects().length);
  }
  function findByLabel(root, labels, maxTop) {
    return clickables(root).find((el) => {
      if (maxTop && el.getBoundingClientRect().top > maxTop) return false;
      const l = label(el);
      return labels.some((x) => l === x || l.startsWith(x + ' '));
    }) || null;
  }
  function realClick(el) {
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, view: window,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    for (const t of ['pointerdown','mousedown','pointerup','mouseup','click'])
      el.dispatchEvent(new (t.startsWith('pointer') ? PointerEvent : MouseEvent)(t, opts));
  }
  async function waitFor(fn, timeout, step = 400) {
    const end = Date.now() + timeout;
    while (Date.now() < end) { const v = fn(); if (v) return v; await sleep(step); }
    return fn();
  }
  function toast(msg, ok) {
    document.getElementById('frwf-toast')?.remove();
    const d = document.createElement('div');
    d.id = 'frwf-toast'; d.textContent = msg;
    d.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);' +
      'z-index:2147483647;padding:12px 18px;border-radius:10px;color:#fff;' +
      'font:600 15px system-ui;box-shadow:0 4px 18px rgba(0,0,0,.35);background:' +
      (ok ? '#1a7f37' : '#b3261e');
    document.body.appendChild(d);
    setTimeout(() => d.remove(), 8000);
  }

  // Exact card owner: name link whose visible text matches the name in
  // the Add Friend button's aria-label ("Add Friend <name>").
  function cardTarget(addBtn) {
    const name = label(addBtn).replace(/^add friend\s*/, '');
    let node = addBtn;
    for (let i = 0; i < 12 && node; i++) {
      node = node.parentElement;
      if (!node) break;
      const adds = clickables(node).filter((el) => label(el).startsWith('add friend'));
      if (adds.length > 1) break;
      const links = [...node.querySelectorAll('a[href]')]
        .map((a) => ({ url: profileUrl(a.href) ? a.href.split('#')[0] : null, text: norm(a.innerText || a.textContent) }))
        .filter((x) => x.url && x.text.length > 1);
      const exact = links.find((x) => name &&
        (x.text === name || name.startsWith(x.text) || x.text.startsWith(name)));
      if (exact) return { url: exact.url, card: node, name };
    }
    return null; // never guess a random link
  }

  async function clickUnfollow(following) {
    realClick(following);
    const item = await waitFor(() => {
      const menu = document.querySelector(
        '[role="menu"],[aria-label="Following options and controls"]');
      return menu && findByLabel(menu, ['unfollow']);
    }, 4000, 300);
    if (!item) return { ok: false, reason: 'menu-no-unfollow' };
    realClick(item);
    await sleep(3000);
    return findByLabel(document, ['following'], 700)
      ? { ok: false, reason: 'still-following' }
      : { ok: true, reason: 'unfollowed' };
  }

  // Background job tab: verify exact profile, then wait/refresh loop.
  async function jobRun(expectedUrl, expectedName) {
    if (expectedName) {
      const h1 = await waitFor(() => document.querySelector('h1'), 6000);
      const shown = norm(h1 && h1.innerText);
      if (!shown || !(shown === expectedName || shown.startsWith(expectedName) || expectedName.startsWith(shown))) {
        const tries = Number(sessionStorage.getItem('frwf-tries') || 0);
        if (tries < 3) {
          sessionStorage.setItem('frwf-tries', String(tries + 1));
          sessionStorage.setItem('frwf-job', expectedUrl);
          location.href = expectedUrl;
          return { ok: false, reason: 'reloading' };
        }
        return { ok: false, reason: 'wrong-profile-name' };
      }
    }
    if (profileUrl(location.href) !== profileUrl(expectedUrl)) {
      const tries = Number(sessionStorage.getItem('frwf-tries') || 0);
      if (tries < 3) {
        sessionStorage.setItem('frwf-tries', String(tries + 1));
        sessionStorage.setItem('frwf-job', expectedUrl);
        location.href = expectedUrl;
        return { ok: false, reason: 'reloading' };
      }
      return { ok: false, reason: 'wrong-page' };
    }
    const start = Number(sessionStorage.getItem('frwf-start') || Date.now());
    sessionStorage.setItem('frwf-start', String(start));
    const deadline = start + 30000;
    while (Date.now() < deadline) {
      const following = await waitFor(
        () => findByLabel(document, ['following'], 700),
        Math.min(8000, Math.max(0, deadline - Date.now())));
      if (following) return clickUnfollow(following);
      if (findByLabel(document, ['follow'], 700))
        return { ok: true, reason: 'already-not-following' };
      if (Date.now() >= deadline) break;
      sessionStorage.setItem('frwf-job', expectedUrl);
      location.reload();
      return { ok: false, reason: 'reloading' };
    }
    return { ok: false, reason: 'button-never-appeared' };
  }


  function confirmBox(name, url) {
    return new Promise((resolve) => {
      document.getElementById('frwf-confirm')?.remove();
      const d = document.createElement('div');
      d.id = 'frwf-confirm';
      d.style.cssText = 'position:fixed;left:50%;top:24px;transform:translateX(-50%);' +
        'z-index:2147483647;background:#fff;color:#111;padding:16px 18px;border-radius:12px;' +
        'font:500 15px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.35);max-width:420px';
      const p = document.createElement('div');
      p.textContent = 'এই profile-টাই তো? ' + (name || '') + ' — ' + url;
      const yes = document.createElement('button'); yes.textContent = 'হ্যাঁ, unfollow করো';
      const no = document.createElement('button'); no.textContent = 'না';
      yes.style.cssText = 'margin:12px 8px 0 0;padding:8px 14px;border:0;border-radius:8px;background:#1a7f37;color:#fff;font-weight:600;cursor:pointer';
      no.style.cssText = 'margin-top:12px;padding:8px 14px;border:0;border-radius:8px;background:#ddd;font-weight:600;cursor:pointer';
      yes.onclick = () => { d.remove(); resolve(true); };
      no.onclick = () => { d.remove(); resolve(false); };
      d.append(p, yes, no);
      document.body.appendChild(d);
    });
  }

  const recent = new Map();
  async function onAddClick(addBtn) {
    if (!chrome.runtime || !chrome.runtime.id || !chrome.storage) return;
    const { enabled = true } = await chrome.storage.local.get('enabled');
    if (!enabled) return;
    const current = profileUrl(location.href);
    const card = cardTarget(addBtn);
    const target = card ? card.url : (addBtn.getBoundingClientRect().top < 700 ? location.href.split('#')[0] : null);
    if (!target) { toast('Profile link নিশ্চিত হতে পারিনি, থামলাম।', false); return; }
    if (Date.now() - (recent.get(target) || 0) < 60000) return;
    recent.set(target, Date.now());
    const scope = card ? card.card : document;
    if (findByLabel(scope, ['following'])) return;
    const confirmed = await waitFor(() =>
      !addBtn.isConnected || findByLabel(scope, ['cancel request']) ||
      !label(addBtn).startsWith('add friend'), 12000, 300);
    if (!confirmed) { toast('Request নিশ্চিত হয়নি, unfollow করিনি।', false); return; }
    await sleep(700);
    const okConfirm = await confirmBox(card ? card.name : '', target);
    if (!okConfirm) { toast('ঠিক আছে, unfollow করলাম না।', false); return; }
    chrome.runtime.sendMessage({ type: 'queue-unfollow', url: target, name: card ? card.name : '' }, (ack) => {
      toast(!chrome.runtime.lastError && ack
        ? 'Request গেছে, নতুন tab-এ unfollow করা হচ্ছে…'
        : 'Background সাড়া দেয়নি।', !!ack);
    });
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[role="button"],button');
    if (btn && label(btn).startsWith('add friend')) onAddClick(btn);
  }, true);

  chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (msg.type === 'do-unfollow') { sessionStorage.setItem('frwf-name', msg.name || ''); jobRun(msg.url, msg.name).then(sendResponse); return true; }
    if (msg.type === 'toast') toast(msg.text, msg.ok);
  });

  const jobUrl = sessionStorage.getItem('frwf-job');
  if (jobUrl) {
    sessionStorage.removeItem('frwf-job');
    jobRun(jobUrl, sessionStorage.getItem('frwf-name') || '').then((r) => {
      if (r.reason !== 'reloading')
        try { chrome.runtime.sendMessage({ type: 'job-result', result: r }); } catch {}
    });
  }
})();
