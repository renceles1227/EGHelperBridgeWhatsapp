import {AutomationConfig, ParsedSupervisorOrder} from '../types/automation';

export const SAMPLE_EG_HELPER_TEXT = `Send to supervisors now (1). Do not complete these: they audit and complete loads over $60.
Load over $60

Name: Marybel Albarran
Amount: $100
Order #: 2997455

Thank you!`;

export function generateBridgeToken(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `egb_${hex}`;
}

export function getDefaultConfig(): AutomationConfig {
  return {
    transportMode: 'direct',
    bridgeExtensionId: '',
    clipboardWatch: true,
    localRelayPort: 3847,
    targetChatName: 'EG Supervisors',
    targetPhoneNumber: '',
    recipientMode: 'chat_name',
    autoSendInWhatsApp: true,
    autoClickMarkSent: true,
    deduplicateByOrderId: true,
    requireSupervisorCheckbox: true,
    pollIntervalMs: 2500,
    templateMode: 'exact',
    customTemplate: `{{category}}\n\nName: {{name}}\nAmount: {{amount}}\nOrder #: {{orderId}}\n\nThank you!`,
    bridgeToken: generateBridgeToken(),
    bridgeBaseUrl: 'http://127.0.0.1:3847',
    monitoredCategories: {
      loadOver60: true,
      cashoutOver500: true,
    },
  };
}

/**
 * Strips the EG Helper instructional banner and button label from raw copied/DOM text,
 * returning the clean supervisor message body.
 */
export function cleanSupervisorMessageBody(rawText: string): string {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd());

  const filtered = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed && lines.length <= 1) return false;
    if (/^Send to supervisors now\s*\(\d+\)/i.test(trimmed)) return false;
    if (/^Copy and mark sent$/i.test(trimmed)) return false;
    return true;
  });

  // Collapse excessive leading/trailing blank lines
  return filtered.join('\n').trim();
}

/**
 * Parses one or more supervisor order blocks from an EG Helper "Send to supervisors now" card.
 */
export function parseSupervisorOrders(rawText: string): ParsedSupervisorOrder[] {
  const cleaned = cleanSupervisorMessageBody(rawText);
  if (!cleaned) return [];

  // Detect category header if present (e.g. "Load over $60" or "Cashout over $500")
  const firstLine = cleaned.split('\n')[0]?.trim() || '';
  const hasKnownCategory =
    /^(Load over \$\d+|Cashout(?:s)? (?:over )?\$?\d+\+?)/i.test(firstLine);
  const defaultCategory = hasKnownCategory ? firstLine : 'Load over $60';

  // Match all Name / Amount / Order # blocks
  const blockRegex =
    /Name:\s*([^\n]+)\n\s*Amount:\s*([^\n]+)\n\s*Order\s*#:\s*([A-Za-z0-9_-]+)/gi;

  const orders: ParsedSupervisorOrder[] = [];
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(cleaned)) !== null) {
    const playerName = match[1].trim();
    const amount = match[2].trim();
    const orderId = match[3].trim();

    orders.push({
      orderId,
      playerName,
      amount,
      category: defaultCategory,
      rawBlock: cleaned,
    });
  }

  // Fallback if user pasted partial/custom supervisor message without all 3 labels
  if (orders.length === 0) {
    const orderMatch = cleaned.match(/Order\s*#?:?\s*(\d{4,})/i);
    const amountMatch = cleaned.match(/\$[\d,]+(?:\.\d{2})?/);
    const nameMatch = cleaned.match(/Name:\s*([^\n]+)/i);

    orders.push({
      orderId: orderMatch ? orderMatch[1] : `MSG-${Date.now().toString().slice(-5)}`,
      playerName: nameMatch ? nameMatch[1].trim() : 'Supervisor Alert',
      amount: amountMatch ? amountMatch[0] : '-',
      category: defaultCategory,
      rawBlock: cleaned,
    });
  }

  return orders;
}

export function formatOrderForWhatsApp(
  order: ParsedSupervisorOrder,
  config: AutomationConfig,
  totalOrdersInBlock = 1
): string {
  if (config.templateMode === 'exact') {
    // If single order in block and rawBlock looks complete, preserve exact EG Helper formatting
    if (totalOrdersInBlock === 1 && order.rawBlock) {
      return order.rawBlock;
    }
    return `${order.category}\n\nName: ${order.playerName}\nAmount: ${order.amount}\nOrder #: ${order.orderId}\n\nThank you!`;
  }

  const now = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return config.customTemplate
    .replace(/\{\{category\}\}/g, order.category)
    .replace(/\{\{name\}\}/g, order.playerName)
    .replace(/\{\{amount\}\}/g, order.amount)
    .replace(/\{\{orderId\}\}/g, order.orderId)
    .replace(/\{\{capturedAt\}\}/g, now);
}

export function buildWhatsAppDirectUrl(phone: string, text: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  const encoded = encodeURIComponent(text);
  if (digits.length >= 7) {
    return `https://wa.me/${digits}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}
