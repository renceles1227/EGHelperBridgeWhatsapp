const extId = chrome.runtime.id;
document.getElementById('extIdText').textContent = 'ID: ' + extId;
document.getElementById('copyExtId').addEventListener('click', () => {
  navigator.clipboard.writeText(extId);
  document.getElementById('copyExtId').textContent = 'Copied';
  setTimeout(() => {
    document.getElementById('copyExtId').textContent = 'Copy ID';
  }, 1400);
});

async function openOrFocusTab(targetUrl, matchPrefix) {
  const tabs = await chrome.tabs.query({});
  const existing = tabs.find((t) => t.url && t.url.startsWith(matchPrefix));
  if (existing && existing.id) {
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId) {
      await chrome.windows.update(existing.windowId, { focused: true });
    }
    return;
  }
  await chrome.tabs.create({ url: targetUrl, active: true });
}

document.getElementById('openBridgeBtn').addEventListener('click', async () => {
  const { dashboardUrl } = await chrome.storage.local.get(['dashboardUrl']);
  const url = (dashboardUrl || 'https://ais-dev-uv4tp5pkhxz74ozuz6ppsj-462822361644.us-east1.run.app').replace(/\/+$/, '');
  openOrFocusTab(url, url);
});

document.getElementById('openEgHelperBtn').addEventListener('click', () => {
  openOrFocusTab(
    'chrome-extension://lmmgjbnabmkgccdmlgjkkobbpbojhndc/decide.html',
    'chrome-extension://lmmgjbnabmkgccdmlgjkkobbpbojhndc/'
  );
});

document.getElementById('openWaBtn').addEventListener('click', () => {
  openOrFocusTab('https://web.whatsapp.com/', 'https://web.whatsapp.com/');
});

async function load() {
  const keys = ['enabled', 'clipboardWatch', 'targetChat', 'autoSend', 'lastStatus', 'sentCount'];
  const data = await chrome.storage.local.get(keys);
  document.getElementById('enabled').checked = data.enabled !== false;
  document.getElementById('clipboardWatch').checked = data.clipboardWatch !== false;
  document.getElementById('autoSend').checked = data.autoSend !== false;
  document.getElementById('targetChat').value = data.targetChat || '';
  document.getElementById('statusBox').textContent =
    (data.lastStatus || 'Ready') + ' (Sent: ' + (data.sentCount || 0) + ')';
}

document.getElementById('saveBtn').addEventListener('click', async () => {
  await chrome.storage.local.set({
    enabled: document.getElementById('enabled').checked,
    clipboardWatch: document.getElementById('clipboardWatch').checked,
    autoSend: document.getElementById('autoSend').checked,
    targetChat: document.getElementById('targetChat').value.trim(),
    lastStatus: 'Settings saved'
  });
  chrome.runtime.sendMessage({ type: 'POLL_NOW' });
  load();
});

document.getElementById('pollBtn').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'POLL_NOW' }, () => {
    setTimeout(load, 400);
  });
});

load();
