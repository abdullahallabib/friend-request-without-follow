'use strict';
const queue = []; const jobs = new Map(); let active = null;
function processQueue() {
  if (active !== null || !queue.length) return;
  const job = queue.shift();
  setTimeout(() => {
    chrome.tabs.create({ url: job.url, active: true }, (tab) => {
      if (chrome.runtime.lastError || !tab) { notify(job, false, 'tab-error'); processQueue(); return; }
      active = tab.id;
      jobs.set(tab.id, { ...job, sent: false,
        timer: setTimeout(() => finish(tab.id, false, 'timeout'), 60000) });
    });
  }, 1200);
}
function notify(job, ok, reason) {
  chrome.storage.local.set({ lastAction: { ok, reason, url: job.url, at: Date.now() } });
  if (job.openerTabId != null)
    chrome.tabs.sendMessage(job.openerTabId, { type: 'toast', ok,
      text: ok ? 'Request গেছে, follow হয়নি।'
        : reason === 'button-never-appeared'
          ? 'Following বোতাম আসেনি, follow রয়ে গেছে।'
          : 'Request গেছে, কিন্তু unfollow করা যায়নি।' },
      () => void chrome.runtime.lastError);
}
function finish(tabId, ok, reason) {
  const job = jobs.get(tabId); if (!job) return;
  clearTimeout(job.timer); jobs.delete(tabId);
  if (active === tabId) active = null;
  chrome.tabs.remove(tabId, () => void chrome.runtime.lastError);
  notify(job, ok, reason);
  setTimeout(processQueue, 800);
}
chrome.tabs.onUpdated.addListener((tabId, info) => {
  const job = jobs.get(tabId);
  if (info.status !== 'complete' || !job || job.sent) return;
  job.sent = true;
  chrome.tabs.sendMessage(tabId, { type: 'do-unfollow', url: job.url, name: job.name }, (r) => {
    if (chrome.runtime.lastError || !r || r.reason === 'reloading') return;
    finish(tabId, !!r.ok, r.reason);
  });
});
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'queue-unfollow' && msg.url) {
    queue.push({ url: msg.url, name: msg.name || '', openerTabId: sender.tab?.id ?? null });
    sendResponse({ queued: true }); processQueue();
  } else if (msg.type === 'job-result' && sender.tab) {
    finish(sender.tab.id, !!msg.result?.ok, msg.result?.reason);
  } else if (msg.type === 'record-result') {
    chrome.storage.local.set({ lastAction: {
      ok: !!msg.result?.ok, reason: msg.result?.reason, at: Date.now() } });
  }
});
chrome.tabs.onRemoved.addListener((tabId) => {
  const job = jobs.get(tabId); if (!job) return;
  clearTimeout(job.timer); jobs.delete(tabId);
  if (active === tabId) active = null;
  notify(job, false, 'tab-closed'); setTimeout(processQueue, 800);
});
