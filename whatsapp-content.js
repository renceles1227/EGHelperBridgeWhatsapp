(() => {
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
      const lines = text.split('\n');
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
