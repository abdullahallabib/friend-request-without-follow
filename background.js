'use strict';
/*
 * Background queue for People You May Know / search cards.
 * After you click Add Friend on a card, the person's profile is opened
 * in one inactive tab at a time, the content script unfollows there,
 * then the tab is closed. Nothing runs on its own: every job starts
 * from your own Add Friend click.
 */

const queue = [];
const jobsByTab = new Map(); // tabId -> { url, openerTabId, timer }
let activeTabId = null;

function processQueue() {
  if (activeTabId !== null || !queue.length) return;
  const job = queue.shift();
  setTimeout(() => {
    chrome.tabs.create({ url: job.url, active: false }, (tab) => {
      if (chrome.runtime.lastError || !tab) {
        notify(job, false);
        processQueue();
        return;
      }
      activeTabId = tab.id;
      const timer = setTimeout(() => finish(tab.id, false, 'timeout'), 45000);
      jobsByTab.set(tab.id, { url: job.url, openerTabId: job.openerTabId, timer });
    });
  }, 1500);
}

function notify(job, ok, reason) {
  chrome.storage.local.set({
    lastAction: { ok, reason: reason || null, url: job.url, at: Date.now() }
  });
  if (job.openerTabId != null) {
    chrome.tabs.sendMessage(job.openerTabId, { type: 'unfollow-result', ok }, () => {
      void chrome.runtime.lastError; // opener tab may be closed; fine
    });
  }
}

function finish(tabId, ok, reason) {
  const job = jobsByTab.get(tabId);
  if (!job) return;
  clearTimeout(job.timer);
  jobsByTab.delete(tabId);
  if (activeTabId === tabId) activeTabId = null;
  chrome.tabs.remove(tabId, () => void chrome.runtime.lastError);
  notify(job, ok, reason);
  setTimeout(processQueue, 1000);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  if (msg.type === 'queue-unfollow' && msg.url) {
    queue.push({ url: msg.url, openerTabId: sender.tab ? sender.tab.id : null });
    processQueue();
  } else if (msg.type === 'am-i-queued') {
    const job = sender.tab ? jobsByTab.get(sender.tab.id) : null;
    sendResponse(job ? { url: job.url } : null);
  } else if (msg.type === 'unfollow-done' && sender.tab) {
    finish(sender.tab.id, !!msg.ok, msg.reason);
  } else if (msg.type === 'record-result') {
    chrome.storage.local.set({
      lastAction: { ok: !!msg.ok, reason: msg.reason || null,
                    url: msg.url || null, at: Date.now() }
    });
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  const job = jobsByTab.get(tabId);
  if (!job) return;
  clearTimeout(job.timer);
  jobsByTab.delete(tabId);
  if (activeTabId === tabId) activeTabId = null;
  notify(job, false, 'tab-closed');
  setTimeout(processQueue, 1000);
});
