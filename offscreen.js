chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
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
