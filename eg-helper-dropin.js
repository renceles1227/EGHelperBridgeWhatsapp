// EG Helper -> WhatsApp Bridge Watcher
// Runs inside: chrome-extension://lmmgjbnabmkgccdmlgjkkobbpbojhndc/decide.html
// Watches for "Send to supervisors now", forwards to WhatsApp, and clicks "Copy and mark sent".

(() => {
  if (window.__egWaBridgeStop) {
    window.__egWaBridgeStop();
  }

  const CONFIG = {
    transportMode: 'direct',
    bridgeExtensionId: '',
    dashboardUrl: 'https://ais-dev-uv4tp5pkhxz74ozuz6ppsj-462822361644.us-east1.run.app',
    bridgeUrl: 'http://127.0.0.1:3847/api/relay/messages',
    bridgeToken: 'egb_e2847ea9e048485fb224c0d1',
    targetChat: 'EG Supervisors',
    autoSend: true,
    autoClickMarkSent: true,
    deduplicateByOrderId: true,
    requireSupervisorCheckbox: true,
    templateMode: 'exact',
    customTemplate: '{{category}}\n\nName: {{name}}\nAmount: {{amount}}\nOrder #: {{orderId}}\n\nThank you!',
    scanIntervalMs: 2500,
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
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'EG Bridge WhatsApp automation controls');
  bar.style.cssText =
    'position:fixed;right:16px;bottom:16px;z-index:99999;background:#0f172a;color:#f8fafc;' +
    'border:1px solid #334155;border-radius:10px;padding:10px 14px;font-family:system-ui,sans-serif;' +
    'font-size:12px;display:flex;align-items:center;gap:8px;box-shadow:0 8px 24px rgba(0,0,0,0.18);';

  const statusSpan = document.createElement('span');
  statusSpan.setAttribute('aria-live', 'polite');
  statusSpan.style.cssText = 'color:#cbd5e1;max-width:240px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-right:2px;';
  statusSpan.textContent = useExtensionMessaging
    ? 'Connected to WhatsApp Extension'
    : CONFIG.transportMode === 'direct'
    ? 'WhatsApp tab not linked'
    : 'Relay ready (' + CONFIG.bridgeUrl.replace('/api/relay/messages', '') + ')';

  const linkBtn = document.createElement('button');
  linkBtn.type = 'button';
  linkBtn.textContent = 'Connect WhatsApp Tab';
  linkBtn.setAttribute('aria-label', 'Connect WhatsApp Web tab');
  linkBtn.style.cssText =
    'background:#15803d;color:#fff;border:none;border-radius:6px;padding:6px 10px;' +
    'font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;';
  if (CONFIG.transportMode !== 'direct' || useExtensionMessaging) {
    linkBtn.style.display = 'none';
  }

  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.textContent = 'Pause';
  pauseBtn.setAttribute('aria-label', 'Pause or resume WhatsApp forwarding');
  pauseBtn.style.cssText =
    'background:#1e293b;color:#e2e8f0;border:1px solid #475569;border-radius:6px;padding:6px 9px;' +
    'font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;';

  const openBridgeBtn = document.createElement('button');
  openBridgeBtn.type = 'button';
  openBridgeBtn.textContent = 'EG Bridge';
  openBridgeBtn.setAttribute('aria-label', 'Open EG Bridge dashboard');
  openBridgeBtn.style.cssText =
    'background:#1e293b;color:#86efac;border:1px solid #334155;border-radius:6px;padding:6px 9px;' +
    'font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap;';
  openBridgeBtn.addEventListener('click', () => {
    window.open(CONFIG.dashboardUrl, 'eg_bridge_dashboard');
  });

  bar.appendChild(statusSpan);
  bar.appendChild(linkBtn);
  bar.appendChild(pauseBtn);
  bar.appendChild(openBridgeBtn);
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
      if (!/Send to supervisors now\s*\(\d+\)/i.test(text)) continue;
      if (!/Order\s*#:/i.test(text)) continue;
      const hasChildMatch = Array.from(el.children).some((child) => {
        const childText = child.innerText || '';
        return /Send to supervisors now\s*\(\d+\)/i.test(childText) && /Order\s*#:/i.test(childText);
      });
      if (!hasChildMatch) {
        matches.push(el);
      }
    }
    return matches;
  }

  function cleanBoxText(rawText) {
    return rawText
      .replace(/\r\n/g, '\n')
      .split('\n')
      .filter((line) => {
        const t = line.trim();
        if (/^Send to supervisors now\s*\(\d+\)/i.test(t)) return false;
        if (/^Copy and mark sent$/i.test(t)) return false;
        return true;
      })
      .join('\n')
      .trim();
  }

  function extractOrders(cleanedText) {
    const firstLine = (cleanedText.split('\n')[0] || '').trim();
    const category = /^(Load over \$\d+|Cashout(?:s)? (?:over )?\$?\d+\+?)/i.test(firstLine)
      ? firstLine
      : 'Load over $60';

    const regex = /Name:\s*([^\n]+)\n\s*Amount:\s*([^\n]+)\n\s*Order\s*#:\s*([A-Za-z0-9_-]+)/gi;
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
        '\n\nName: ' +
        order.playerName +
        '\nAmount: ' +
        order.amount +
        '\nOrder #: ' +
        order.orderId +
        '\n\nThank you!'
      );
    }
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return CONFIG.customTemplate
      .replace(/\{\{category\}\}/g, order.category)
      .replace(/\{\{name\}\}/g, order.playerName)
      .replace(/\{\{amount\}\}/g, order.amount)
      .replace(/\{\{orderId\}\}/g, order.orderId)
      .replace(/\{\{capturedAt\}\}/g, now);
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
