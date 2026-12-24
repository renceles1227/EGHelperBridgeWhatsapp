import {Check, RefreshCw, RotateCcw} from 'lucide-react';
import {useState} from 'react';
import {AutomationConfig, TransportMode} from '../types/automation';
import {generateBridgeToken, getDefaultConfig} from '../utils/parser';

interface RulesFormattingProps {
  config: AutomationConfig;
  onChangeConfig: (next: AutomationConfig) => void;
}

const TRANSPORT_OPTIONS: {
  id: TransportMode;
  label: string;
  description: string;
}[] = [
  {
    id: 'direct',
    label: 'Direct Tab Bridge',
    description:
      'Connects decide.html directly to web.whatsapp.com inside Chrome. Zero local server, zero CORS, zero auth redirects.',
  },
  {
    id: 'local_relay',
    label: 'Localhost Relay',
    description:
      'Runs a lightweight 1-file Node relay on 127.0.0.1 so transfers survive EG Helper page refreshes automatically.',
  },
  {
    id: 'custom_url',
    label: 'Custom Public Relay',
    description:
      'Use your own publicly hosted relay server (do not use private ais-dev preview URLs, which require login cookies).',
  },
];

export function RulesFormatting({config, onChangeConfig}: RulesFormattingProps) {
  const [savedNotice, setSavedNotice] = useState(false);

  const update = (patch: Partial<AutomationConfig>) => {
    onChangeConfig({...config, ...patch});
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1400);
  };

  const handleResetDefaults = () => {
    const defaults = getDefaultConfig();
    onChangeConfig({
      ...defaults,
      bridgeToken: config.bridgeToken,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1400);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900">
            Automation Rules &amp; Message Formatting
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Changes update your generated watcher script and Chrome extension package automatically.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <Check className="h-3.5 w-3.5" />
              Saved locally
            </span>
          )}
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Transport Mode */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="pb-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            01. Bridge Transport Mode
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Choose how the EG Helper watcher passes orders to the WhatsApp Web Chrome extension.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {TRANSPORT_OPTIONS.map((opt) => {
            const active = config.transportMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => update({transportMode: opt.id})}
                className={`text-left rounded-lg border p-4 transition-colors ${
                  active
                    ? 'border-emerald-700 bg-emerald-50/40'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <p className="text-xs font-semibold text-slate-900">{opt.label}</p>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>

        {config.transportMode === 'local_relay' && (
          <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
            <div>
              <label
                htmlFor="local-relay-port"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Local Relay Port (127.0.0.1)
              </label>
              <input
                id="local-relay-port"
                type="number"
                value={config.localRelayPort}
                onChange={(e) =>
                  update({localRelayPort: Math.max(1024, Number(e.target.value) || 3847)})
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="bridge-token-local"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Private Bridge Token
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="bridge-token-local"
                  type="text"
                  value={config.bridgeToken}
                  onChange={(e) => update({bridgeToken: e.target.value})}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => update({bridgeToken: generateBridgeToken()})}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Rotate
                </button>
              </div>
            </div>
          </div>
        )}

        {config.transportMode === 'custom_url' && (
          <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
            <div>
              <label
                htmlFor="bridge-url"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Public Relay Base URL
              </label>
              <input
                id="bridge-url"
                type="text"
                value={config.bridgeBaseUrl}
                onChange={(e) => update({bridgeBaseUrl: e.target.value})}
                placeholder="https://your-relay.example.com"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="bridge-token-custom"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Private Bridge Token
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="bridge-token-custom"
                  type="text"
                  value={config.bridgeToken}
                  onChange={(e) => update({bridgeToken: e.target.value})}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => update({bridgeToken: generateBridgeToken()})}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Rotate
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* WhatsApp Target Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="pb-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            02. WhatsApp Destination &amp; Delivery Behavior
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Configure the exact WhatsApp Web group or contact where supervisor loads should go.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Recipient Mode
            </label>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => update({recipientMode: 'chat_name'})}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  config.recipientMode === 'chat_name'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Group / Chat Name
              </button>
              <button
                type="button"
                onClick={() => update({recipientMode: 'phone_number'})}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  config.recipientMode === 'phone_number'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Phone Number
              </button>
            </div>
          </div>

          {config.recipientMode === 'chat_name' ? (
            <div>
              <label
                htmlFor="target-chat-name"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Exact WhatsApp Chat or Group Name
              </label>
              <input
                id="target-chat-name"
                type="text"
                value={config.targetChatName}
                onChange={(e) => update({targetChatName: e.target.value})}
                placeholder="e.g. EG Supervisors"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          ) : (
            <div>
              <label
                htmlFor="target-phone"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Phone Number (with Country Code)
              </label>
              <input
                id="target-phone"
                type="text"
                value={config.targetPhoneNumber}
                onChange={(e) => update({targetPhoneNumber: e.target.value})}
                placeholder="e.g. +15551234567"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="space-y-3 pt-2">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={config.autoSendInWhatsApp}
              onChange={(e) => update({autoSendInWhatsApp: e.target.checked})}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
            />
            <span>
              <span className="block text-xs font-semibold text-slate-900">
                Automatically click Send in WhatsApp Web
              </span>
              <span className="block text-xs text-slate-500">
                When disabled, the extension pastes the formatted message into the chat box so you can review and press Enter manually.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={config.clipboardWatch}
              onChange={(e) => update({clipboardWatch: e.target.checked})}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
            />
            <span>
              <span className="block text-xs font-semibold text-slate-900">
                Auto-send when &ldquo;Copy and mark sent&rdquo; copies to clipboard
              </span>
              <span className="block text-xs text-slate-500">
                Detects EG Helper supervisor load messages in your clipboard and forwards them straight to WhatsApp Web automatically.
              </span>
            </span>
          </label>
        </div>
      </section>

      {/* EG Helper Watcher Rules */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="pb-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            03. EG Helper Capture Safeguards
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Controls how the watcher interacts with <span className="font-mono">decide.html</span>.
          </p>
        </div>

        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={config.autoClickMarkSent}
            onChange={(e) => update({autoClickMarkSent: e.target.checked})}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
          />
          <span>
            <span className="block text-xs font-semibold text-slate-900">
              Automatically click &ldquo;Copy and mark sent&rdquo; after WhatsApp confirms delivery
            </span>
            <span className="block text-xs text-slate-500">
              Clears the item from EG Helper&apos;s supervisor box only after WhatsApp Web accepts the message.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={config.deduplicateByOrderId}
            onChange={(e) => update({deduplicateByOrderId: e.target.checked})}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
          />
          <span>
            <span className="block text-xs font-semibold text-slate-900">
              Deduplicate by Order # (recommended)
            </span>
            <span className="block text-xs text-slate-500">
              Prevents duplicate WhatsApp messages if EG Helper refreshes or re-checks the queue while an order is still visible.
            </span>
          </span>
        </label>

        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={config.requireSupervisorCheckbox}
            onChange={(e) =>
              update({requireSupervisorCheckbox: e.target.checked})
            }
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
          />
          <span>
            <span className="block text-xs font-semibold text-slate-900">
              Only capture when &ldquo;Leave over-$60 orders to the supervisors&rdquo; is checked
            </span>
            <span className="block text-xs text-slate-500">
              Pauses forwarding automatically if you uncheck the supervisor routing box in EG Helper.
            </span>
          </span>
        </label>

        <div className="pt-2 max-w-xs">
          <label
            htmlFor="poll-interval"
            className="block text-xs font-medium text-slate-700 mb-1.5"
          >
            Scan &amp; Poll Interval (ms)
          </label>
          <select
            id="poll-interval"
            value={config.pollIntervalMs}
            onChange={(e) => update({pollIntervalMs: Number(e.target.value)})}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
          >
            <option value={1500}>1500 ms (1.5s)</option>
            <option value={2500}>2500 ms (2.5s)</option>
            <option value={4000}>4000 ms (4.0s)</option>
            <option value={6000}>6000 ms (6.0s)</option>
          </select>
        </div>
      </section>

      {/* Message Template */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="pb-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            04. Message Formatting
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Keep EG Helper&apos;s exact output or customize fields with template variables.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 max-w-sm">
          <button
            type="button"
            onClick={() => update({templateMode: 'exact'})}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              config.templateMode === 'exact'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Exact EG Helper Text
          </button>
          <button
            type="button"
            onClick={() => update({templateMode: 'custom'})}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              config.templateMode === 'custom'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Custom Template
          </button>
        </div>

        {config.templateMode === 'custom' && (
          <div>
            <label
              htmlFor="custom-template"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Template Variables: <span className="font-mono text-slate-500">{'{{category}} {{name}} {{amount}} {{orderId}} {{capturedAt}}'}</span>
            </label>
            <textarea
              id="custom-template"
              rows={6}
              value={config.customTemplate}
              onChange={(e) => update({customTemplate: e.target.value})}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none"
            />
          </div>
        )}
      </section>
    </div>
  );
}
