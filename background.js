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
      const timer = setTimeout(() => finish(tab.id, false), 45000);
      jobsByTab.set(tab.id, { url: job.url, openerTabId: job.openerTabId, timer });
    });
  }, 1500);
}

function notify(job, ok) {
  chrome.storage.local.set({
    lastAction: { ok, url: job.url, at: Date.now() }
  });
  if (job.openerTabId != null) {
    chrome.tabs.sendMessage(job.openerTabId, { type: 'unfollow-result', ok }, () => {
      void chrome.runtime.lastError; // opener tab may be closed; fine
    });
  }
}

function finish(tabId, ok) {
  const job = jobsByTab.get(tabId);
  if (!job) return;
  clearTimeout(job.timer);
  jobsByTab.delete(tabId);
  if (activeTabId === tabId) activeTabId = null;
  chrome.tabs.remove(tabId, () => void chrome.runtime.lastError);
  notify(job, ok);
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
    finish(sender.tab.id, !!msg.ok);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  const job = jobsByTab.get(tabId);
  if (!job) return;
  clearTimeout(job.timer);
  jobsByTab.delete(tabId);
  if (activeTabId === tabId) activeTabId = null;
  notify(job, false);
  setTimeout(processQueue, 1000);
});
