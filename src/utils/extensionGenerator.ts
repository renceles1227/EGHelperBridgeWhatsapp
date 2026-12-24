import {AutomationConfig, GeneratedFile} from '../types/automation';

function escapeForJsSingleQuote(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n');
}

function getEffectiveRelayUrl(config: AutomationConfig): string {
  if (config.transportMode === 'local_relay') {
    return `http://127.0.0.1:${config.localRelayPort || 3847}`;
  }
  return (config.bridgeBaseUrl || 'http://127.0.0.1:3847').replace(/\/+$/, '');
}

/**
 * Generates the EG Helper watcher script for:
 * chrome-extension://lmmgjbnabmkgccdmlgjkkobbpbojhndc/decide.html
 */
export function generateEgHelperWatcherScript(config: AutomationConfig): string {
  const baseUrl = getEffectiveRelayUrl(config);
  const targetChat =
    config.recipientMode === 'phone_number' && config.targetPhoneNumber
      ? config.targetPhoneNumber
      : config.targetChatName;
  const extId = config.bridgeExtensionId.trim();

  return `// EG Helper -> WhatsApp Bridge Watcher
// Runs inside: chrome-extension://lmmgjbnabmkgccdmlgjkkobbpbojhndc/decide.html
// Watches for "Send to supervisors now", forwards to WhatsApp, and clicks "Copy and mark sent".

(() => {
  if (window.__egWaBridgeStop) {
    window.__egWaBridgeStop();
  }

  const CONFIG = {
    transportMode: '${config.transportMode}',
    bridgeExtensionId: '${escapeForJsSingleQuote(extId)}',
    bridgeUrl: '${escapeForJsSingleQuote(baseUrl)}/api/relay/messages',
    bridgeToken: '${escapeForJsSingleQuote(config.bridgeToken)}',
    targetChat: '${escapeForJsSingleQuote(targetChat)}',
    autoSend: ${config.autoSendInWhatsApp},
    autoClickMarkSent: ${config.autoClickMarkSent},
    deduplicateByOrderId: ${config.deduplicateByOrderId},
    requireSupervisorCheckbox: ${config.requireSupervisorCheckbox},
    templateMode: '${config.templateMode}',
    customTemplate: '${escapeForJsSingleQuote(config.customTemplate)}',
    scanIntervalMs: ${Math.max(1000, config.pollIntervalMs)},
    storageKey: 'eg_wa_bridge_sent_orders_v1',
  };

  let sentSet = new Set();
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG.storageKey) || '[]');
    if (Array.isArray(saved)) sentSet = new Set(saved);
  } catch (_) {}

  function saveSentSet() {
    try {
      const trimmed = Array.from(sentSet).slice(-400);
      localStorage.setItem(CONFIG.storageKey, JSON.stringify(trimmed));
    } catch (_) {}
  }

  let waTabRef = null;
  let paused = false;
  const inFlightKeys = new Set();
  const pendingDirectAcks = new Map();
  const useExtensionMessaging =
    CONFIG.transportMode === 'direct' && Boolean(CONFIG.bridgeExtensionId) && typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function';

  // Floating status bar on decide.html
  const existingBar = document.getElementById('eg-wa-bridge-bar');
  if (existingBar) existingBar.remove();

  const bar = document.createElement('div');
  bar.id = 'eg-wa-bridge-bar';
  bar.style.cssText =
    'position:fixed;right:16px;bottom:16px;z-index:99999;background:#0f172a;color:#f8fafc;' +
    'border:1px solid #334155;border-radius:10px;padding:10px 14px;font-family:system-ui,sans-serif;' +
    'font-size:12px;display:flex;align-items:center;gap:10px;box-shadow:0 8px 24px rgba(0,0,0,0.18);';

  const statusSpan = document.createElement('span');
  statusSpan.style.cssText = 'color:#cbd5e1;max-width:260px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
  statusSpan.textContent = useExtensionMessaging
    ? 'Connected to WhatsApp Extension'
    : CONFIG.transportMode === 'direct'
    ? 'WhatsApp tab not linked'
    : 'Relay ready (' + CONFIG.bridgeUrl.replace('/api/relay/messages', '') + ')';

  const linkBtn = document.createElement('button');
  linkBtn.type = 'button';
  linkBtn.textContent = 'Connect WhatsApp Tab';
  linkBtn.style.cssText =
    'background:#15803d;color:#fff;border:none;border-radius:6px;padding:6px 10px;' +
    'font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;';
  if (CONFIG.transportMode !== 'direct' || useExtensionMessaging) {
    linkBtn.style.display = 'none';
  }

  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.textContent = 'Pause';
  pauseBtn.style.cssText =
    'background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:6px 9px;' +
    'font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;';

  bar.appendChild(statusSpan);
  bar.appendChild(linkBtn);
  bar.appendChild(pauseBtn);
  document.body.appendChild(bar);

  function setStatus(msg) {
    statusSpan.textContent = msg;
  }

  function clickGreenMarkSentButton(box) {
    if (!CONFIG.autoClickMarkSent || !box) return;
    const markBtn = Array.from(box.querySelectorAll('button')).find((b) =>
      /copy and mark sent/i.test(b.textContent || '')
    );
    if (markBtn && !markBtn.disabled) {
      setTimeout(() => {
        markBtn.click();
      }, 280);
    }
  }

  linkBtn.addEventListener('click', () => {
    waTabRef = window.open('https://web.whatsapp.com/', 'eg_wa_bridge_tab');
    if (waTabRef) {
      linkBtn.textContent = 'Re-link WhatsApp';
      setStatus('WhatsApp tab linked (ready)');
      setTimeout(() => scanAndForward(), 1500);
    } else {
      setStatus('Popup blocked: allow popups for EG Helper');
    }
  });

  pauseBtn.addEventListener('click', () => {
    paused = !paused;
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    setStatus(paused ? 'Bridge paused' : 'Bridge watching');
    if (!paused) scanAndForward();
  });

  function onWindowMessage(event) {
    if (event.origin !== 'https://web.whatsapp.com') return;
    const data = event.data;
    if (!data || data.type !== 'EG_WA_DELIVER_ACK') return;

    const pending = pendingDirectAcks.get(data.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    pendingDirectAcks.delete(data.id);
    inFlightKeys.delete(pending.dedupeKey);

    if (data.ok) {
      sentSet.add(pending.dedupeKey);
      saveSentSet();
      setStatus((CONFIG.autoSend ? 'Sent' : 'Staged') + ' Order #' + pending.orderId);
      clickGreenMarkSentButton(pending.box);
    } else {
      setStatus('WhatsApp error: ' + (data.error || 'Failed'));
    }
  }
  window.addEventListener('message', onWindowMessage);

  function isSupervisorCheckboxEnabled() {
    if (!CONFIG.requireSupervisorCheckbox) return true;
    const labels = Array.from(document.querySelectorAll('label, div, span'));
    for (const el of labels) {
      if (el.textContent && el.textContent.includes('Leave over-$60 orders to the supervisors')) {
        const container = el.closest('label, div') || el.parentElement;
        const checkbox = container ? container.querySelector('input[type="checkbox"]') : null;
        if (checkbox) return checkbox.checked;
      }
    }
    return true;
  }

  function findSupervisorBoxes() {
    const matches = [];
    const allElements = Array.from(document.querySelectorAll('div, section, article'));
    for (const el of allElements) {
      if (el.id === 'eg-wa-bridge-bar' || el.closest('#eg-wa-bridge-bar')) continue;
      const text = el.innerText || '';
      if (!/Send to supervisors now\\s*\\(\\d+\\)/i.test(text)) continue;
      if (!/Order\\s*#:/i.test(text)) continue;
      const hasChildMatch = Array.from(el.children).some((child) => {
        const childText = child.innerText || '';
        return /Send to supervisors now\\s*\\(\\d+\\)/i.test(childText) && /Order\\s*#:/i.test(childText);
      });
      if (!hasChildMatch) {
        matches.push(el);
      }
    }
    return matches;
  }

  function cleanBoxText(rawText) {
    return rawText
      .replace(/\\r\\n/g, '\\n')
      .split('\\n')
      .filter((line) => {
        const t = line.trim();
        if (/^Send to supervisors now\\s*\\(\\d+\\)/i.test(t)) return false;
        if (/^Copy and mark sent$/i.test(t)) return false;
        return true;
      })
      .join('\\n')
      .trim();
  }

  function extractOrders(cleanedText) {
    const firstLine = (cleanedText.split('\\n')[0] || '').trim();
    const category = /^(Load over \\$\\d+|Cashout(?:s)? (?:over )?\\$?\\d+\\+?)/i.test(firstLine)
      ? firstLine
      : 'Load over $60';

    const regex = /Name:\\s*([^\\n]+)\\n\\s*Amount:\\s*([^\\n]+)\\n\\s*Order\\s*#:\\s*([A-Za-z0-9_-]+)/gi;
    const orders = [];
    let match;
    while ((match = regex.exec(cleanedText)) !== null) {
      orders.push({
        playerName: match[1].trim(),
        amount: match[2].trim(),
        orderId: match[3].trim(),
        category,
        rawBlock: cleanedText,
      });
    }
    return orders;
  }

  function formatOrder(order, totalInBlock) {
    if (CONFIG.templateMode === 'exact') {
      if (totalInBlock === 1) return order.rawBlock;
      return (
        order.category +
        '\\n\\nName: ' +
        order.playerName +
        '\\nAmount: ' +
        order.amount +
        '\\nOrder #: ' +
        order.orderId +
        '\\n\\nThank you!'
      );
    }
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return CONFIG.customTemplate
      .replace(/\\{\\{category\\}\\}/g, order.category)
      .replace(/\\{\\{name\\}\\}/g, order.playerName)
      .replace(/\\{\\{amount\\}\\}/g, order.amount)
      .replace(/\\{\\{orderId\\}\\}/g, order.orderId)
      .replace(/\\{\\{capturedAt\\}\\}/g, now);
  }

  function sendViaExtensionBridge(order, formattedText, dedupeKey, box) {
    if (inFlightKeys.has(dedupeKey)) return;
    inFlightKeys.add(dedupeKey);
    setStatus('Sending Order #' + order.orderId + '...');

    chrome.runtime.sendMessage(
      CONFIG.bridgeExtensionId,
      {
        type: 'SEND_SUPERVISOR_ORDER',
        payload: {
          orderId: order.orderId,
          playerName: order.playerName,
          amount: order.amount,
          category: order.category,
          targetChat: CONFIG.targetChat,
          text: formattedText,
          autoSend: CONFIG.autoSend,
        },
      },
      (response) => {
        inFlightKeys.delete(dedupeKey);
        if (chrome.runtime.lastError) {
          setStatus('Extension error: ' + chrome.runtime.lastError.message);
          return;
        }
        if (response && response.ok) {
          sentSet.add(dedupeKey);
          saveSentSet();
          setStatus((CONFIG.autoSend ? 'Sent' : 'Staged') + ' Order #' + order.orderId);
          clickGreenMarkSentButton(box);
        } else {
          setStatus('WhatsApp: ' + ((response && response.error) || 'Failed'));
        }
      }
    );
  }

  function sendDirectToWhatsAppTab(order, formattedText, dedupeKey, box) {
    if (!waTabRef || waTabRef.closed) {
      setStatus('Click "Connect WhatsApp Tab" to send #' + order.orderId);
      return;
    }
    if (inFlightKeys.has(dedupeKey)) return;
    inFlightKeys.add(dedupeKey);

    const msgId = 'direct_' + order.orderId + '_' + Date.now();
    const timer = setTimeout(() => {
      pendingDirectAcks.delete(msgId);
      inFlightKeys.delete(dedupeKey);
      setStatus('No ACK from WhatsApp tab (check extension on web.whatsapp.com)');
    }, 9000);

    pendingDirectAcks.set(msgId, {
      orderId: order.orderId,
      dedupeKey,
      box,
      timer,
    });

    waTabRef.postMessage(
      {
        type: 'EG_WA_DIRECT_DELIVER',
        payload: {
          id: msgId,
          orderId: order.orderId,
          targetChat: CONFIG.targetChat,
          text: formattedText,
          autoSend: CONFIG.autoSend,
        },
      },
      'https://web.whatsapp.com'
    );
    setStatus('Sending Order #' + order.orderId + '...');
  }

  let scanning = false;

  async function scanAndForward() {
    if (scanning || paused) return;
    if (!isSupervisorCheckboxEnabled()) return;
    scanning = true;

    try {
      const boxes = findSupervisorBoxes();
      for (const box of boxes) {
        const cleaned = cleanBoxText(box.innerText || '');
        const orders = extractOrders(cleaned);
        if (orders.length === 0) continue;

        let forwardedFromBox = 0;

        for (const order of orders) {
          const dedupeKey = order.orderId + '::' + order.category;
          if (CONFIG.deduplicateByOrderId && sentSet.has(dedupeKey)) {
            continue;
          }

          const formattedText = formatOrder(order, orders.length);

          if (useExtensionMessaging) {
            sendViaExtensionBridge(order, formattedText, dedupeKey, box);
            continue;
          }

          if (CONFIG.transportMode === 'direct') {
            sendDirectToWhatsAppTab(order, formattedText, dedupeKey, box);
            continue;
          }

          const res = await fetch(CONFIG.bridgeUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Bridge-Token': CONFIG.bridgeToken,
            },
            body: JSON.stringify({
              orderId: order.orderId,
              playerName: order.playerName,
              amount: order.amount,
              category: order.category,
              rawText: cleaned,
              formattedText,
              targetChat: CONFIG.targetChat,
              deduplicate: CONFIG.deduplicateByOrderId,
              source: 'extension',
            }),
          });

          if (res.ok) {
            sentSet.add(dedupeKey);
            saveSentSet();
            forwardedFromBox++;
            setStatus('Queued Order #' + order.orderId);
          } else {
            setStatus('Relay HTTP ' + res.status);
          }
        }

        if (CONFIG.transportMode !== 'direct' && forwardedFromBox > 0) {
          clickGreenMarkSentButton(box);
        }
      }
    } catch (err) {
      setStatus('Bridge error: ' + String(err && err.message || err));
    } finally {
      scanning = false;
    }
  }

  const observer = new MutationObserver(() => {
    scanAndForward();
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });

  const intervalId = setInterval(scanAndForward, CONFIG.scanIntervalMs);
  scanAndForward();

  window.__egWaBridgeStop = () => {
    observer.disconnect();
    clearInterval(intervalId);
    window.removeEventListener('message', onWindowMessage);
    if (bar && bar.parentNode) bar.remove();
    console.log('[EG->WA Bridge] Watcher stopped.');
  };
})();
`;
}

/**
 * Generates a zero-dependency Node.js local relay script (eg-local-relay.mjs)
 */
export function generateLocalRelayScript(config: AutomationConfig): string {
  const port = config.localRelayPort || 3847;
  return `// Standalone Zero-Dependency Local Relay for EG Helper -> WhatsApp Bridge
// Run with: node eg-local-relay.mjs
// Listens on http://127.0.0.1:${port}

import http from 'node:http';

const PORT = ${port};
const stores = new Map();

function getStore(token) {
  const key = token || 'default';
  if (!stores.has(key)) {
    stores.set(key, { messages: [], seen: new Set() });
  }
  return stores.get(key);
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Bridge-Token',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 262144) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Bridge-Token',
    });
    res.end();
    return;
  }

  const url = new URL(req.url || '/', 'http://127.0.0.1:' + PORT);
  const token = String(req.headers['x-bridge-token'] || url.searchParams.get('token') || '').trim();
  if (!token) {
    sendJson(res, 401, { error: 'Missing X-Bridge-Token header' });
    return;
  }

  const store = getStore(token);

  if (req.method === 'GET' && url.pathname === '/api/relay/messages') {
    const status = url.searchParams.get('status');
    const messages = status ? store.messages.filter((m) => m.status === status) : store.messages;
    sendJson(res, 200, { messages });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/relay/messages') {
    try {
      const body = await readBody(req);
      const orderId = String(body.orderId || '').trim();
      const category = String(body.category || 'Load over $60').trim();
      const dedupeKey = orderId ? orderId + '::' + category : String(body.formattedText || '');
      if (body.deduplicate !== false && store.seen.has(dedupeKey)) {
        sendJson(res, 200, { duplicate: true });
        return;
      }
      store.seen.add(dedupeKey);
      const entry = {
        id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        orderId: orderId || 'N/A',
        playerName: String(body.playerName || 'Unknown'),
        amount: String(body.amount || '$0'),
        category,
        formattedText: String(body.formattedText || body.rawText || ''),
        targetChat: String(body.targetChat || 'Supervisors'),
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      store.messages.unshift(entry);
      if (store.messages.length > 250) store.messages.length = 250;
      console.log('[Queued]', '#' + entry.orderId, entry.playerName, entry.amount);
      sendJson(res, 201, { duplicate: false, message: entry });
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON' });
    }
    return;
  }

  const ackMatch = url.pathname.match(/^\\/api\\/relay\\/messages\\/([^/]+)\\/ack$/);
  if (req.method === 'POST' && ackMatch) {
    const id = decodeURIComponent(ackMatch[1]);
    const target = store.messages.find((m) => m.id === id);
    if (!target) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    const body = await readBody(req).catch(() => ({}));
    target.status = body.status === 'failed' ? 'failed' : 'delivered';
    target.deliveredAt = new Date().toISOString();
    console.log('[Ack]', '#' + target.orderId, '->', target.status);
    sendJson(res, 200, { message: target });
    return;
  }

  sendJson(res, 404, { error: 'Route not found' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('EG -> WhatsApp Local Relay listening on http://127.0.0.1:' + PORT);
});
`;
}

/**
 * Generates the complete Manifest V3 Chrome Extension files:
 * - Connects directly to EG Helper (lmmgjbnabmkgccdmlgjkkobbpbojhndc) via externally_connectable
 * - Watches clipboard via offscreen document so clicking "Copy and mark sent" auto-sends to WhatsApp
 * - Automates web.whatsapp.com chat lookup, paste, and send
 */
export function generateChromeExtensionFiles(config: AutomationConfig): GeneratedFile[] {
  const baseUrl = getEffectiveRelayUrl(config);
  const targetChat =
    config.recipientMode === 'phone_number' && config.targetPhoneNumber
      ? config.targetPhoneNumber
      : config.targetChatName;

  const hostPermissions = ['https://web.whatsapp.com/*'];
  if (config.transportMode === 'local_relay') {
    hostPermissions.push(
      `http://127.0.0.1:${config.localRelayPort || 3847}/*`,
      `http://localhost:${config.localRelayPort || 3847}/*`
    );
  } else if (config.transportMode === 'custom_url' && baseUrl.startsWith('http')) {
    hostPermissions.push(`${baseUrl}/*`);
  }

  const manifestJson = JSON.stringify(
    {
      manifest_version: 3,
      name: 'EG Helper to WhatsApp Auto-Sender',
      version: '1.2.0',
      description:
        'Connects EG Helper supervisor load alerts directly to WhatsApp Web and auto-sends them.',
      permissions: ['storage', 'alarms', 'offscreen', 'clipboardRead'],
      host_permissions: hostPermissions,
      externally_connectable: {
        ids: ['lmmgjbnabmkgccdmlgjkkobbpbojhndc'],
      },
      background: {
        service_worker: 'background.js',
      },
      content_scripts: [
        {
          matches: ['https://web.whatsapp.com/*'],
          js: ['whatsapp-content.js'],
          run_at: 'document_idle',
        },
      ],
      action: {
        default_popup: 'popup.html',
        default_title: 'EG -> WhatsApp Bridge',
      },
    },
    null,
    2
  );

  const backgroundJs = `const DEFAULT_SETTINGS = {
  enabled: true,
  clipboardWatch: ${config.clipboardWatch},
  transportMode: '${config.transportMode}',
  bridgeBaseUrl: '${escapeForJsSingleQuote(baseUrl)}',
  bridgeToken: '${escapeForJsSingleQuote(config.bridgeToken)}',
  targetChat: '${escapeForJsSingleQuote(targetChat)}',
  autoSend: ${config.autoSendInWhatsApp},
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
  const text = raw.replace(/\\r\\n/g, '\\n').trim();
  const hasOrder = /Order\\s*#:\\s*([A-Za-z0-9_-]+)/i.exec(text);
  const hasName = /Name:\\s*([^\\n]+)/i.exec(text);
  const hasAmount = /Amount:\\s*([^\\n]+)/i.exec(text);
  if (!hasOrder || !hasName || !hasAmount) return null;

  const firstLine = (text.split('\\n')[0] || '').trim();
  const category = /^(Load over \\$\\d+|Cashout(?:s)? (?:over )?\\$?\\d+\\+?)/i.test(firstLine)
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
    const base = settings.bridgeBaseUrl.replace(/\\/+$/, '');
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
}, ${Math.max(1500, config.pollIntervalMs)});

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
`;

  const whatsappContentJs = `(() => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function getOpenChatTitle() {
    const headerTitle = document.querySelector('#main header span[title], #main header div[role="button"] span[dir="auto"]');
    return headerTitle ? (headerTitle.getAttribute('title') || headerTitle.textContent || '').trim() : '';
  }

  function findSearchInput() {
    return (
      document.querySelector('[data-testid="chat-list-search"]') ||
      document.querySelector('div[contenteditable="true"][data-tab="3"]') ||
      document.querySelector('#side div[contenteditable="true"]')
    );
  }

  function findComposeBox() {
    return (
      document.querySelector('#main [data-testid="conversation-compose-box-input"]') ||
      document.querySelector('#main footer div[contenteditable="true"][data-tab="10"]') ||
      document.querySelector('#main footer div[contenteditable="true"]')
    );
  }

  function findSendButton() {
    return (
      document.querySelector('#main button[data-testid="compose-btn-send"]') ||
      document.querySelector('#main button[aria-label="Send"]') ||
      (document.querySelector('#main span[data-icon="send"]')?.closest('button') || null)
    );
  }

  async function pasteIntoLexical(element, text) {
    element.focus();
    await sleep(60);

    document.execCommand('selectAll', false, null);
    document.execCommand('delete', false, null);

    try {
      const dataTransfer = new DataTransfer();
      dataTransfer.setData('text/plain', text);
      const pasteEvent = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dataTransfer
      });
      element.dispatchEvent(pasteEvent);
    } catch (_) {}

    await sleep(160);

    let currentText = (element.innerText || '').trim();
    if (!currentText) {
      const lines = text.split('\\n');
      for (let i = 0; i < lines.length; i++) {
        if (lines[i]) {
          document.execCommand('insertText', false, lines[i]);
        }
        if (i < lines.length - 1) {
          element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true }));
        }
      }
      await sleep(100);
      currentText = (element.innerText || '').trim();
    }

    return Boolean(currentText);
  }

  async function openTargetChat(targetChat) {
    if (!targetChat) return true;
    const currentTitle = getOpenChatTitle().toLowerCase();
    if (currentTitle && (currentTitle === targetChat.toLowerCase() || currentTitle.includes(targetChat.toLowerCase()))) {
      return true;
    }

    const searchBox = findSearchInput();
    if (!searchBox) return false;

    const ok = await pasteIntoLexical(searchBox, targetChat);
    if (!ok) return 'needsFocus';
    await sleep(550);

    const spans = Array.from(document.querySelectorAll('#pane-side span[title]'));
    const lowerTarget = targetChat.toLowerCase();
    const exactMatch = spans.find((s) => (s.getAttribute('title') || '').trim().toLowerCase() === lowerTarget);
    const partialMatch = spans.find((s) => (s.getAttribute('title') || '').trim().toLowerCase().includes(lowerTarget));
    const chosen = exactMatch || partialMatch;

    if (!chosen) return false;

    const clickableRow = chosen.closest('div[role="listitem"], div[role="row"], div[tabindex]') || chosen;
    clickableRow.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    clickableRow.click();
    await sleep(450);

    return true;
  }

  let deliveryLock = Promise.resolve();

  function enqueueDelivery(fn) {
    const next = deliveryLock.then(fn, fn);
    deliveryLock = next.catch(() => {});
    return next;
  }

  async function deliverMessage(payload) {
    const stored = await chrome.storage.local.get(['enabled', 'targetChat', 'autoSend']);
    if (stored.enabled === false) {
      return { ok: false, error: 'Bridge paused in extension popup' };
    }

    const targetChat = (stored.targetChat || payload.targetChat || '').trim();
    const autoSend = typeof stored.autoSend === 'boolean' ? stored.autoSend : payload.autoSend !== false;

    const chatOpened = await openTargetChat(targetChat);
    if (chatOpened === 'needsFocus') {
      return { ok: false, needsFocus: true };
    }
    if (!chatOpened) {
      return { ok: false, error: 'Chat "' + targetChat + '" not found in WhatsApp sidebar' };
    }

    const composeBox = findComposeBox();
    if (!composeBox) {
      return { ok: false, error: 'WhatsApp compose input not found (wait for chat to finish loading)' };
    }

    const pasted = await pasteIntoLexical(composeBox, payload.text);
    if (!pasted) {
      return { ok: false, needsFocus: true };
    }

    await sleep(200);

    if (autoSend) {
      const sendBtn = findSendButton();
      if (!sendBtn) {
        return { ok: false, error: 'Send button not ready (message pasted in draft)' };
      }
      sendBtn.click();
      await sleep(200);
    }

    return { ok: true, autoSend };
  }

  window.addEventListener('message', (event) => {
    if (!event.data || event.data.type !== 'EG_WA_DIRECT_DELIVER') return;
    if (!event.origin || !event.origin.startsWith('chrome-extension://')) return;

    const payload = event.data.payload;
    enqueueDelivery(async () => {
      try {
        const res = await deliverMessage(payload);
        if (event.source && typeof event.source.postMessage === 'function') {
          event.source.postMessage(
            {
              type: 'EG_WA_DELIVER_ACK',
              id: payload.id,
              orderId: payload.orderId,
              ok: res.ok,
              error: res.error || null
            },
            event.origin
          );
        }
        chrome.runtime.sendMessage({
          type: 'RECORD_DELIVERY',
          ok: res.ok,
          orderId: payload.orderId,
          statusText: res.ok
            ? (res.autoSend ? 'Sent' : 'Staged') + ' Order #' + payload.orderId
            : 'Error: ' + (res.error || 'Delivery failed')
        });
      } catch (err) {
        if (event.source && typeof event.source.postMessage === 'function') {
          event.source.postMessage(
            {
              type: 'EG_WA_DELIVER_ACK',
              id: payload.id,
              orderId: payload.orderId,
              ok: false,
              error: String(err && err.message || err)
            },
            event.origin
          );
        }
      }
    });
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === 'DELIVER_WHATSAPP_MESSAGE') {
      enqueueDelivery(() => deliverMessage(message.payload))
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: String(err && err.message || err) }));
      return true;
    }
  });
})();
`;

  const offscreenHtml = `<!doctype html>
<html>
<head><meta charset="UTF-8" /></head>
<body>
  <textarea id="clip"></textarea>
  <script src="offscreen.js"></script>
</body>
</html>
`;

  const offscreenJs = `chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.type === 'OFFSCREEN_READ_CLIPBOARD') {
    const el = document.getElementById('clip');
    el.value = '';
    el.focus();
    try {
      document.execCommand('paste');
    } catch (_) {}
    sendResponse({ text: el.value || '' });
    return true;
  }
});
`;

  const popupHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>EG to WhatsApp Bridge</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      width: 325px;
      margin: 0;
      padding: 14px;
      background: #f8fafc;
      color: #0f172a;
      font-size: 13px;
    }
    h1 { font-size: 14px; margin: 0 0 4px; font-weight: 700; }
    .ext-id {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 8px;
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      margin: 8px 0 10px;
      font-family: ui-monospace, monospace;
      font-size: 11px;
      color: #334155;
    }
    .ext-id button {
      flex: 0 0 auto;
      padding: 3px 7px;
      font-size: 11px;
    }
    label { display: block; font-size: 11px; font-weight: 600; color: #475569; margin: 8px 0 4px; }
    input[type="text"] {
      width: 100%;
      box-sizing: border-box;
      padding: 7px 9px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      font-size: 12px;
      background: #fff;
    }
    .checks { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; }
    .btn-row { display: flex; gap: 8px; margin-top: 12px; }
    button {
      flex: 1;
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid #cbd5e1;
      background: #fff;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    button.primary {
      background: #15803d;
      color: #fff;
      border-color: #15803d;
    }
    .status {
      margin-top: 12px;
      padding: 8px 10px;
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      font-size: 12px;
      color: #334155;
    }
  </style>
</head>
<body>
  <h1>EG Helper -&gt; WhatsApp</h1>
  <div class="ext-id">
    <span id="extIdText" style="overflow:hidden;text-overflow:ellipsis;">ID: ...</span>
    <button id="copyExtId" type="button">Copy ID</button>
  </div>

  <label for="targetChat">Target WhatsApp Chat / Group</label>
  <input id="targetChat" type="text" placeholder="EG Supervisors" />

  <div class="checks">
    <label style="margin:0; display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:500;">
      <input id="enabled" type="checkbox" /> Bridge active
    </label>
    <label style="margin:0; display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:500;">
      <input id="autoSend" type="checkbox" /> Auto-click Send in WhatsApp
    </label>
    <label style="margin:0; display:flex; align-items:center; gap:6px; cursor:pointer; font-weight:500;">
      <input id="clipboardWatch" type="checkbox" /> Auto-send when "Copy and mark sent" is copied
    </label>
  </div>

  <div class="btn-row">
    <button id="saveBtn" class="primary">Save Settings</button>
    <button id="pollBtn">Sync Now</button>
  </div>

  <div id="statusBox" class="status">Loading status...</div>
  <script src="popup.js"></script>
</body>
</html>
`;

  const popupJs = `const extId = chrome.runtime.id;
document.getElementById('extIdText').textContent = 'ID: ' + extId;
document.getElementById('copyExtId').addEventListener('click', () => {
  navigator.clipboard.writeText(extId);
  document.getElementById('copyExtId').textContent = 'Copied';
  setTimeout(() => {
    document.getElementById('copyExtId').textContent = 'Copy ID';
  }, 1400);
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
`;

  return [
    {
      filename: 'manifest.json',
      language: 'json',
      description: 'Manifest V3 extension config allowing direct messaging from EG Helper and clipboard forwarding',
      content: manifestJson,
    },
    {
      filename: 'background.js',
      language: 'javascript',
      description: 'Receives orders directly from EG Helper or copied clipboard and dispatches to WhatsApp Web',
      content: backgroundJs,
    },
    {
      filename: 'whatsapp-content.js',
      language: 'javascript',
      description: 'Injected into web.whatsapp.com to open your supervisor chat, paste the message, and click Send',
      content: whatsappContentJs,
    },
    {
      filename: 'offscreen.html',
      language: 'html',
      description: 'Offscreen clipboard reader shell for zero-click forwarding after Copy and mark sent',
      content: offscreenHtml,
    },
    {
      filename: 'offscreen.js',
      language: 'javascript',
      description: 'Reads copied EG Helper load blocks in the background',
      content: offscreenJs,
    },
    {
      filename: 'popup.html',
      language: 'html',
      description: 'Toolbar popup displaying your Extension ID, target chat, and toggles',
      content: popupHtml,
    },
    {
      filename: 'popup.js',
      language: 'javascript',
      description: 'Popup settings controller synced with chrome.storage.local',
      content: popupJs,
    },
  ];
}
