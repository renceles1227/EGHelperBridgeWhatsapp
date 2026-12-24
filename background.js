const DEFAULT_SETTINGS = {
  enabled: true,
  clipboardWatch: true,
  transportMode: 'direct',
  dashboardUrl: 'https://ais-dev-uv4tp5pkhxz74ozuz6ppsj-462822361644.us-east1.run.app',
  bridgeBaseUrl: 'http://127.0.0.1:3847',
  bridgeToken: 'egb_e2847ea9e048485fb224c0d1',
  targetChat: 'EG Supervisors',
  autoSend: true,
  lastStatus: 'Ready (open web.whatsapp.com)',
  lastOrderId: '',
  sentCount: 0,
  sentOrderKeys: [],
  lastClipboardHash: ''
};

let processing = false;
let clipboardBusy = false;

async function getSettings() {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  return { ...DEFAULT_SETTINGS, ...stored };
}

async function hasSentOrder(key) {
  const { sentOrderKeys } = await chrome.storage.local.get(['sentOrderKeys']);
  return Array.isArray(sentOrderKeys) && sentOrderKeys.includes(key);
}

async function markOrderSent(key) {
  const { sentOrderKeys } = await chrome.storage.local.get(['sentOrderKeys']);
  const arr = Array.isArray(sentOrderKeys) ? sentOrderKeys : [];
  if (!arr.includes(key)) {
    arr.push(key);
    await chrome.storage.local.set({ sentOrderKeys: arr.slice(-400) });
  }
}

async function ensureOffscreenDocument() {
  if (!chrome.offscreen) return false;
  try {
    const exists = await chrome.offscreen.hasDocument();
    if (!exists) {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: ['CLIPBOARD'],
        justification: 'Auto-forward copied EG Helper supervisor load messages to WhatsApp Web.'
      });
    }
    return true;
  } catch (_) {
    return false;
  }
}

function parseClipboardSupervisorText(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const text = raw.replace(/\r\n/g, '\n').trim();
  const hasOrder = /Order\s*#:\s*([A-Za-z0-9_-]+)/i.exec(text);
  const hasName = /Name:\s*([^\n]+)/i.exec(text);
  const hasAmount = /Amount:\s*([^\n]+)/i.exec(text);
  if (!hasOrder || !hasName || !hasAmount) return null;

  const firstLine = (text.split('\n')[0] || '').trim();
  const category = /^(Load over \$\d+|Cashout(?:s)? (?:over )?\$?\d+\+?)/i.test(firstLine)
    ? firstLine
    : 'Load over $60';

  return {
    orderId: hasOrder[1].trim(),
    playerName: hasName[1].trim(),
    amount: hasAmount[1].trim(),
    category,
    text
  };
}

async function deliverToWhatsAppTab(payload) {
  const settings = await getSettings();
  if (!settings.enabled) {
    return { ok: false, error: 'Extension paused in popup' };
  }

  const dedupeKey = (payload.orderId || payload.text) + '::' + (payload.category || 'Load');
  if (await hasSentOrder(dedupeKey)) {
    return { ok: true, duplicate: true };
  }

  const tabs = await chrome.tabs.query({ url: 'https://web.whatsapp.com/*' });
  let targetTab = tabs && tabs.length > 0 ? (tabs.find((t) => t.active) || tabs[0]) : null;

  if (!targetTab) {
    targetTab = await chrome.tabs.create({ url: 'https://web.whatsapp.com/', active: true });
    await new Promise((r) => setTimeout(r, 6000));
  }

  const msgPayload = {
    orderId: payload.orderId || 'N/A',
    targetChat: (settings.targetChat || payload.targetChat || '').trim(),
    text: payload.text,
    autoSend: typeof settings.autoSend === 'boolean' ? settings.autoSend : payload.autoSend !== false
  };

  let response = null;
  try {
    response = await chrome.tabs.sendMessage(targetTab.id, {
      type: 'DELIVER_WHATSAPP_MESSAGE',
      payload: msgPayload
    });
  } catch (_) {
    response = { ok: false, needsFocus: true };
  }

  // If background tab blocked Lexical paste/focus, briefly focus WhatsApp tab, send, and switch back
  if (response && response.needsFocus) {
    const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const previousTab = activeTabs && activeTabs[0] ? activeTabs[0] : null;

    await chrome.tabs.update(targetTab.id, { active: true });
    await new Promise((r) => setTimeout(r, 350));

    try {
      response = await chrome.tabs.sendMessage(targetTab.id, {
        type: 'DELIVER_WHATSAPP_MESSAGE',
        payload: msgPayload
      });
    } catch (err) {
      response = { ok: false, error: String(err && err.message || err) };
    }

    if (previousTab && previousTab.id !== targetTab.id) {
      setTimeout(() => {
        chrome.tabs.update(previousTab.id, { active: true }).catch(() => {});
      }, 450);
    }
  }

  if (response && response.ok) {
    await markOrderSent(dedupeKey);
    await chrome.storage.local.set({
      lastStatus: (msgPayload.autoSend ? 'Sent' : 'Staged') + ' Order #' + msgPayload.orderId,
      lastOrderId: msgPayload.orderId,
      sentCount: (settings.sentCount || 0) + 1
    });
    return { ok: true };
  }

  const errMsg = (response && response.error) || 'Could not deliver to WhatsApp Web';
  await chrome.storage.local.set({ lastStatus: 'Error: ' + errMsg });
  return { ok: false, error: errMsg };
}

async function checkClipboardForSupervisorOrder() {
  if (clipboardBusy) return;
  const settings = await getSettings();
  if (!settings.enabled || !settings.clipboardWatch) return;

  clipboardBusy = true;
  try {
    const ready = await ensureOffscreenDocument();
    if (!ready) return;

    const clipRes = await chrome.runtime.sendMessage({ type: 'OFFSCREEN_READ_CLIPBOARD' });
    const clipText = clipRes && typeof clipRes.text === 'string' ? clipRes.text.trim() : '';
    if (!clipText || clipText === settings.lastClipboardHash) return;

    const parsed = parseClipboardSupervisorText(clipText);
    if (!parsed) return;

    await chrome.storage.local.set({ lastClipboardHash: clipText });
    await deliverToWhatsAppTab(parsed);
  } catch (_) {
    // Ignore transient clipboard lock when window unfocused
  } finally {
    clipboardBusy = false;
  }
}

async function pollLocalRelay() {
  if (processing) return;
  const settings = await getSettings();
  if (!settings.enabled || settings.transportMode === 'direct' || !settings.bridgeToken) return;

  processing = true;
  try {
    const base = settings.bridgeBaseUrl.replace(/\/+$/, '');
    const res = await fetch(base + '/api/relay/messages?status=pending', {
      headers: { 'X-Bridge-Token': settings.bridgeToken }
    });
    if (!res.ok) return;

    const data = await res.json();
    const pending = Array.isArray(data.messages) ? data.messages : [];
    if (pending.length === 0) return;

    for (const msg of [...pending].reverse()) {
      const result = await deliverToWhatsAppTab({
        orderId: msg.orderId,
        category: msg.category,
        targetChat: msg.targetChat,
        text: msg.formattedText,
        autoSend: settings.autoSend
      });
      if (result.ok) {
        await fetch(base + '/api/relay/messages/' + encodeURIComponent(msg.id) + '/ack', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Bridge-Token': settings.bridgeToken
          },
          body: JSON.stringify({ status: 'delivered' })
        });
      } else {
        break;
      }
    }
  } catch (_) {
  } finally {
    processing = false;
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  await chrome.storage.local.set({ ...DEFAULT_SETTINGS, ...existing });
  chrome.alarms.create('eg_wa_poll', { periodInMinutes: 0.5 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'eg_wa_poll') {
    checkClipboardForSupervisorOrder();
    pollLocalRelay();
  }
});

setInterval(() => {
  checkClipboardForSupervisorOrder();
  pollLocalRelay();
}, 2500);

// Direct connection from EG Helper (chrome-extension://lmmgjbnabmkgccdmlgjkkobbpbojhndc)
chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  if (sender.id !== 'lmmgjbnabmkgccdmlgjkkobbpbojhndc') {
    sendResponse({ ok: false, error: 'Unauthorized extension' });
    return;
  }
  if (message && message.type === 'SEND_SUPERVISOR_ORDER' && message.payload) {
    deliverToWhatsAppTab(message.payload)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err && err.message || err) }));
    return true;
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.type === 'POLL_NOW') {
    Promise.all([checkClipboardForSupervisorOrder(), pollLocalRelay()]).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (message && message.type === 'RECORD_DELIVERY') {
    getSettings().then(async (settings) => {
      await chrome.storage.local.set({
        lastStatus: message.statusText || 'Delivered',
        lastOrderId: message.orderId || settings.lastOrderId,
        sentCount: message.ok ? (settings.sentCount || 0) + 1 : settings.sentCount
      });
      sendResponse({ ok: true });
    });
    return true;
  }
});
