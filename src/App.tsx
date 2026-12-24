import {FolderArchive, Menu} from 'lucide-react';
import {useCallback, useEffect, useState} from 'react';
import {ActivityLog} from './components/ActivityLog';
import {AutomationSetup} from './components/AutomationSetup';
import {OverviewQueue} from './components/OverviewQueue';
import {RulesFormatting} from './components/RulesFormatting';
import {Sidebar} from './components/Sidebar';
import {AutomationConfig, NavSection, RelayMessage} from './types/automation';
import {generateChromeExtensionFiles} from './utils/extensionGenerator';
import {
  formatOrderForWhatsApp,
  getDefaultConfig,
  parseSupervisorOrders,
} from './utils/parser';
import {buildZipBlob} from './utils/zipBuilder';

const CONFIG_STORAGE_KEY = 'eg_wa_bridge_config_v1';

const VIEW_LABELS: Record<NavSection, string> = {
  overview: 'Overview & Queue',
  setup: 'Automation Setup',
  rules: 'Rules & Formatting',
  logs: 'Relay Activity Log',
};

function loadInitialConfig(): AutomationConfig {
  const defaults = getDefaultConfig();
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AutomationConfig>;
    const savedUrl = parsed.bridgeBaseUrl || '';
    const isPrivatePreviewUrl =
      savedUrl.includes('ais-dev-') || savedUrl.includes('ais-pre-');
    return {
      ...defaults,
      ...parsed,
      transportMode: parsed.transportMode || defaults.transportMode,
      localRelayPort: parsed.localRelayPort || defaults.localRelayPort,
      monitoredCategories: {
        ...defaults.monitoredCategories,
        ...(parsed.monitoredCategories || {}),
      },
      bridgeBaseUrl:
        !savedUrl || isPrivatePreviewUrl ? defaults.bridgeBaseUrl : savedUrl,
    };
  } catch {
    return defaults;
  }
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [config, setConfig] = useState<AutomationConfig>(loadInitialConfig);
  const [messages, setMessages] = useState<RelayMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    setTimeout(() => {
      setNotice((current) => (current === text ? null : current));
    }, 3200);
  }, []);

  const handleUpdateConfig = useCallback((next: AutomationConfig) => {
    setConfig(next);
    try {
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable
    }
  }, []);

  const fetchMessages = useCallback(async () => {
    try {
      const res = await fetch('/api/relay/messages', {
        headers: {'X-Bridge-Token': config.bridgeToken},
      });
      if (!res.ok) return;
      const data = (await res.json()) as {messages?: RelayMessage[]};
      if (Array.isArray(data.messages)) {
        setMessages(data.messages);
      }
    } catch {
      // Network transient error
    } finally {
      setLoading(false);
    }
  }, [config.bridgeToken]);

  useEffect(() => {
    fetchMessages();
    const timer = setInterval(fetchMessages, 2500);
    return () => clearInterval(timer);
  }, [fetchMessages]);

  const handleSimulateEnqueue = async (rawText: string) => {
    const orders = parseSupervisorOrders(rawText);
    if (orders.length === 0) {
      showNotice('No supervisor order found in input');
      return;
    }

    const targetChat =
      config.recipientMode === 'phone_number' && config.targetPhoneNumber
        ? config.targetPhoneNumber
        : config.targetChatName;

    let queuedCount = 0;
    let duplicateCount = 0;

    for (const order of orders) {
      const formattedText = formatOrderForWhatsApp(order, config, orders.length);
      const res = await fetch('/api/relay/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Bridge-Token': config.bridgeToken,
        },
        body: JSON.stringify({
          orderId: order.orderId,
          playerName: order.playerName,
          amount: order.amount,
          category: order.category,
          rawText,
          formattedText,
          targetChat,
          deduplicate: config.deduplicateByOrderId,
          source: 'simulator',
        }),
      });
      if (res.ok) {
        const result = (await res.json()) as {duplicate?: boolean};
        if (result.duplicate) {
          duplicateCount++;
        } else {
          queuedCount++;
        }
      }
    }

    await fetchMessages();
    if (queuedCount > 0) {
      showNotice(`Queued ${queuedCount} supervisor message${queuedCount > 1 ? 's' : ''} for WhatsApp`);
    } else if (duplicateCount > 0) {
      showNotice('Duplicate Order # skipped by deduplication rule');
    }
  };

  const handleMarkDelivered = async (id: string) => {
    await fetch(`/api/relay/messages/${encodeURIComponent(id)}/ack`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Token': config.bridgeToken,
      },
      body: JSON.stringify({status: 'delivered'}),
    });
    await fetchMessages();
    showNotice('Marked order as delivered to WhatsApp');
  };

  const handleRetryMessage = async (id: string) => {
    await fetch(`/api/relay/messages/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
      headers: {'X-Bridge-Token': config.bridgeToken},
    });
    await fetchMessages();
    showNotice('Order re-queued for WhatsApp Web delivery');
  };

  const handleDeleteMessage = async (id: string) => {
    await fetch(`/api/relay/messages/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: {'X-Bridge-Token': config.bridgeToken},
    });
    await fetchMessages();
  };

  const handleClearAll = async () => {
    await fetch('/api/relay/messages', {
      method: 'DELETE',
      headers: {'X-Bridge-Token': config.bridgeToken},
    });
    await fetchMessages();
    showNotice('Cleared relay queue and deduplication history');
  };

  const handleDownloadExtensionZip = () => {
    const files = generateChromeExtensionFiles(config);
    const zipBlob = buildZipBlob(
      files.map((f) => ({name: f.filename, content: f.content}))
    );
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'eg-whatsapp-bridge-extension.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showNotice('Downloaded Chrome extension ZIP');
  };

  const pendingCount = messages.filter((m) => m.status === 'pending').length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      <Sidebar
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        bridgeToken={config.bridgeToken}
        pendingCount={pendingCount}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-medium text-slate-700 whitespace-nowrap">
                EG Helper Automation
              </span>
              <span aria-hidden="true">/</span>
              <h1 className="font-display text-sm font-semibold text-slate-900 truncate">
                {VIEW_LABELS[activeNav]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {notice && (
              <span className="hidden sm:inline-block text-xs font-medium text-emerald-700 whitespace-nowrap">
                {notice}
              </span>
            )}
            <button
              type="button"
              onClick={handleDownloadExtensionZip}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderArchive className="h-3.5 w-3.5" />
              Download Extension (.zip)
            </button>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 px-6 py-7 max-w-[1280px] w-full mx-auto">
          {activeNav === 'overview' && (
            <OverviewQueue
              config={config}
              messages={messages}
              loading={loading}
              onSimulateEnqueue={handleSimulateEnqueue}
              onMarkDelivered={handleMarkDelivered}
              onRetryMessage={handleRetryMessage}
              onDeleteMessage={handleDeleteMessage}
              onNavigate={setActiveNav}
            />
          )}

          {activeNav === 'setup' && (
            <AutomationSetup
              config={config}
              onChangeConfig={handleUpdateConfig}
            />
          )}

          {activeNav === 'rules' && (
            <RulesFormatting
              config={config}
              onChangeConfig={handleUpdateConfig}
            />
          )}

          {activeNav === 'logs' && (
            <ActivityLog
              messages={messages}
              onRetryMessage={handleRetryMessage}
              onDeleteMessage={handleDeleteMessage}
              onClearAll={handleClearAll}
            />
          )}
        </main>
      </div>
    </div>
  );
}
