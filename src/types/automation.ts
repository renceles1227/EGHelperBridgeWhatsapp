export type NavSection = 'overview' | 'setup' | 'rules' | 'logs';

export type MessageStatus = 'pending' | 'delivered' | 'skipped' | 'failed';

export type RecipientMode = 'chat_name' | 'phone_number';

export type TransportMode = 'direct' | 'local_relay' | 'custom_url';

export interface AutomationConfig {
  transportMode: TransportMode;
  bridgeExtensionId: string;
  clipboardWatch: boolean;
  localRelayPort: number;
  targetChatName: string;
  targetPhoneNumber: string;
  recipientMode: RecipientMode;
  autoSendInWhatsApp: boolean;
  autoClickMarkSent: boolean;
  deduplicateByOrderId: boolean;
  requireSupervisorCheckbox: boolean;
  pollIntervalMs: number;
  templateMode: 'exact' | 'custom';
  customTemplate: string;
  bridgeToken: string;
  bridgeBaseUrl: string;
  monitoredCategories: {
    loadOver60: boolean;
    cashoutOver500: boolean;
  };
}

export interface ParsedSupervisorOrder {
  orderId: string;
  playerName: string;
  amount: string;
  category: string;
  rawBlock: string;
}

export interface RelayMessage {
  id: string;
  orderId: string;
  playerName: string;
  amount: string;
  category: string;
  rawText: string;
  formattedText: string;
  targetChat: string;
  status: MessageStatus;
  source: 'extension' | 'simulator';
  createdAt: string;
  deliveredAt?: string;
  error?: string;
}

export interface GeneratedFile {
  filename: string;
  language: 'javascript' | 'json' | 'html';
  description: string;
  content: string;
}
