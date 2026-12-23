'use strict';
const box = document.getElementById('enabled');
const last = document.getElementById('last');

chrome.storage.local.get({ enabled: true, lastAction: null }, (v) => {
  box.checked = v.enabled !== false;
  if (v.lastAction) {
    const when = new Date(v.lastAction.at).toLocaleString();
    last.textContent = (v.lastAction.ok
      ? 'শেষবার: request গেছে, follow হয়নি। '
      : 'শেষবার: unfollow করা যায়নি। ') + '(' + when + ')' + (v.lastAction.reason ? ' [' + v.lastAction.reason + ']' : '') + (v.lastAction.url ? ' ' + v.lastAction.url : '');
  }
});

box.addEventListener('change', () => {
  chrome.storage.local.set({ enabled: box.checked });
});
