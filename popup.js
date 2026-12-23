'use strict';
const box = document.getElementById('enabled');
const last = document.getElementById('last');

chrome.storage.local.get({ enabled: true, lastAction: null }, (v) => {
  box.checked = v.enabled !== false;
  if (v.lastAction) {
    const when = new Date(v.lastAction.at).toLocaleString();
    const reasons = {
      'request-not-pending': 'কারণ: profile-এ pending request খুঁজে পাওয়া যায়নি। ',
      'no-more-button': 'কারণ: profile-এর ... menu খুঁজে পাওয়া যায়নি। ',
      'menu-no-unfollow': 'কারণ: ... menu-তে Unfollow অপশন পাওয়া যায়নি। ',
      'still-following': 'কারণ: Unfollow চাপার পরও following থেকে গেছে। ',
      'timeout': 'কারণ: সময় শেষ হয়ে গেছে। ',
      'tab-closed': 'কারণ: background tab বন্ধ হয়ে গেছে। ',
      'error': 'কারণ: অজানা error। '
    };
    last.textContent = (v.lastAction.ok
      ? 'শেষবার: request গেছে, follow হয়নি। '
      : 'শেষবার: unfollow করা যায়নি। ' +
        (reasons[v.lastAction.reason] || '')) + '(' + when + ')';
  }
});

box.addEventListener('change', () => {
  chrome.storage.local.set({ enabled: box.checked });
});
