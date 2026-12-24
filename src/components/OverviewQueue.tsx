import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Play,
  RotateCcw,
  Send,
  Trash2,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import {AutomationConfig, NavSection, RelayMessage} from '../types/automation';
import {
  buildWhatsAppDirectUrl,
  formatOrderForWhatsApp,
  parseSupervisorOrders,
  SAMPLE_EG_HELPER_TEXT,
} from '../utils/parser';

interface OverviewQueueProps {
  config: AutomationConfig;
  messages: RelayMessage[];
  loading: boolean;
  onSimulateEnqueue: (rawText: string) => Promise<void>;
  onMarkDelivered: (id: string) => Promise<void>;
  onRetryMessage: (id: string) => Promise<void>;
  onDeleteMessage: (id: string) => Promise<void>;
  onNavigate: (nav: NavSection) => void;
}

const SAMPLE_PRESETS = [
  {
    label: 'Sample Load ($100)',
    text: SAMPLE_EG_HELPER_TEXT,
  },
  {
    label: 'High Load ($250)',
    text: `Send to supervisors now (1). Do not complete these: they audit and complete loads over $60.
Load over $60

Name: Marcus Vance
Amount: $250
Order #: 2997489

Thank you!`,
  },
  {
    label: 'Cashout $500+',
    text: `Send to supervisors now (1). Do not complete these: they audit and complete cashouts $500+.
Cashout over $500

Name: Elena Rostova
Amount: $640
Order #: 2997512

Thank you!`,
  },
];

function StatusLabel({status}: {status: RelayMessage['status']}) {
  if (status === 'delivered') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
        <span aria-hidden="true">✓</span>
        Delivered
      </span>
    );
  }
  if (status === 'pending') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
        Pending WhatsApp
      </span>
    );
  }
  if (status === 'skipped') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
        Skipped (Duplicate)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
      Failed
    </span>
  );
}

export function OverviewQueue({
  config,
  messages,
  loading,
  onSimulateEnqueue,
  onMarkDelivered,
  onRetryMessage,
  onDeleteMessage,
  onNavigate,
}: OverviewQueueProps) {
  const [rawInput, setRawInput] = useState(SAMPLE_EG_HELPER_TEXT);
  const [submitting, setSubmitting] = useState(false);
  const [copiedPreview, setCopiedPreview] = useState(false);

  const parsedPreview = useMemo(() => parseSupervisorOrders(rawInput), [rawInput]);
  const primaryOrder = parsedPreview[0];
  const formattedPreview = useMemo(() => {
    if (!primaryOrder) return '';
    return formatOrderForWhatsApp(primaryOrder, config, parsedPreview.length);
  }, [primaryOrder, config, parsedPreview.length]);

  const metrics = useMemo(() => {
    const pending = messages.filter((m) => m.status === 'pending').length;
    const delivered = messages.filter((m) => m.status === 'delivered').length;
    const skipped = messages.filter((m) => m.status === 'skipped').length;
    return {pending, delivered, skipped};
  }, [messages]);

  const targetDisplay =
    config.recipientMode === 'phone_number' && config.targetPhoneNumber
      ? config.targetPhoneNumber
      : config.targetChatName || 'Unconfigured';

  const handleEnqueueTest = async () => {
    if (!rawInput.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSimulateEnqueue(rawInput);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyFormatted = async () => {
    if (!formattedPreview) return;
    try {
      await navigator.clipboard.writeText(formattedPreview);
      setCopiedPreview(true);
      setTimeout(() => setCopiedPreview(false), 1600);
    } catch {
      // Clipboard unsupported
    }
  };

  const waDirectUrl = buildWhatsAppDirectUrl(
    config.recipientMode === 'phone_number' ? config.targetPhoneNumber : '',
    formattedPreview
  );

  return (
    <div className="space-y-8">
      {/* Mechanism chain */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 md:gap-0 md:divide-x md:divide-slate-200">
          <div className="md:pr-6">
            <p className="text-xs font-medium text-slate-500">01. Observe EG Helper</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              Watch decide.html supervisor box
            </p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Detects new &ldquo;Send to supervisors now&rdquo; cards via MutationObserver and extracts Name, Amount, and Order #.
            </p>
          </div>
          <div className="md:px-6">
            <p className="text-xs font-medium text-slate-500">02. Deduplicate &amp; Mark Sent</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              Prevent double-posting
            </p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Tracks every Order # so refreshes never re-send, and optionally clicks &ldquo;Copy and mark sent&rdquo; automatically.
            </p>
          </div>
          <div className="md:pl-6 flex flex-col justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-slate-500">03. Deliver to WhatsApp</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                Auto-paste into {targetDisplay}
              </p>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Companion Chrome extension opens your WhatsApp Web target chat and sends or stages the message.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4-Column Metric Strip */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Pending Queue</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.pending}
          </p>
          <p className="mt-1 text-xs text-slate-500">Awaiting WhatsApp Web pickup</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Delivered</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {metrics.delivered}
          </p>
          <p className="mt-1 text-xs text-slate-500">Forwarded to WhatsApp</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Duplicates Blocked</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {metrics.skipped}
          </p>
          <p className="mt-1 text-xs text-slate-500">Matched existing Order #</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Target Chat</p>
          <p className="mt-1.5 truncate text-base font-semibold text-slate-900">
            {targetDisplay}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {config.autoSendInWhatsApp ? 'Auto-send enabled' : 'Stage draft only'}
          </p>
        </div>
      </section>

      {/* Split Workspace: EG Helper Simulator & WhatsApp Preview */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Left 7 cols: EG Helper Box Replica & Parser Input */}
        <div className="lg:col-span-7 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  EG Helper Capture Simulator
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Test how &ldquo;Send to supervisors now&rdquo; text is parsed and queued before enabling live automation.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {SAMPLE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setRawInput(preset.text)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Authentic EG Helper Card Preview */}
            <div className="mt-5 rounded-lg border border-amber-600/70 bg-amber-50/30 p-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-900">
                    Send to supervisors now ({parsedPreview.length}). Do not complete these: they audit and complete loads over $60.
                  </p>
                  {primaryOrder ? (
                    <div className="pt-1 font-mono text-xs text-slate-800 space-y-0.5 tabular-nums">
                      <p>{primaryOrder.category}</p>
                      <p className="pt-1">Name: {primaryOrder.playerName}</p>
                      <p>Amount: {primaryOrder.amount}</p>
                      <p>Order #: {primaryOrder.orderId}</p>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">No supervisor order detected in input.</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleEnqueueTest}
                  disabled={submitting || parsedPreview.length === 0}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="h-3.5 w-3.5" />
                  {submitting ? 'Queueing...' : 'Simulate Capture & Queue'}
                </button>
              </div>
            </div>

            {/* Raw Text Editor */}
            <div className="mt-4">
              <label
                htmlFor="eg-raw-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Raw EG Helper Box Text (editable)
              </label>
              <textarea
                id="eg-raw-input"
                rows={7}
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 focus:border-emerald-700 focus:bg-white focus:outline-none"
                placeholder="Paste text from EG Helper's 'Send to supervisors now' box..."
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs text-slate-500">
            <span>
              Extracted {parsedPreview.length} order{parsedPreview.length === 1 ? '' : 's'}
              {primaryOrder ? ` · Order #${primaryOrder.orderId}` : ''}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('setup')}
              className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              Install live browser scripts
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Right 5 cols: WhatsApp Output Preview */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6">
          <div>
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  WhatsApp Output Preview
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Recipient: {targetDisplay}
                </p>
              </div>
              <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                {config.templateMode === 'exact' ? 'Exact format' : 'Custom template'}
              </span>
            </div>

            <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between text-xs text-slate-500 pb-2 mb-2 border-b border-slate-200">
                <span>Outgoing message</span>
                <span>
                  {config.autoSendInWhatsApp ? 'Auto-send' : 'Draft only'}
                </span>
              </div>
              <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-900">
                {formattedPreview || 'Enter an EG Helper supervisor block to preview.'}
              </pre>
            </div>

            <div className="mt-4 space-y-2 text-xs text-slate-600">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span>Auto-click &ldquo;Copy and mark sent&rdquo;</span>
                <span className="font-medium text-slate-900">
                  {config.autoClickMarkSent ? 'Enabled' : 'Disabled'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100">
                <span>Deduplicate by Order #</span>
                <span className="font-medium text-slate-900">
                  {config.deduplicateByOrderId ? 'Enabled' : 'Disabled'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span>Scan interval</span>
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {(config.pollIntervalMs / 1000).toFixed(1)}s
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={handleCopyFormatted}
              disabled={!formattedPreview}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {copiedPreview ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Text
                </>
              )}
            </button>
            <a
              href={waDirectUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in wa.me
            </a>
          </div>
        </div>
      </section>

      {/* Active Relay Queue Table */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Live Relay Queue
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Orders captured from EG Helper or the simulator waiting for or delivered to WhatsApp Web.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {messages.length} total record{messages.length === 1 ? '' : 's'}
          </span>
        </div>

        {loading && messages.length === 0 ? (
          <div className="p-6 space-y-3">
            <div className="h-9 rounded bg-slate-100 animate-pulse" />
            <div className="h-9 rounded bg-slate-100 animate-pulse" />
          </div>
        ) : messages.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              No supervisor orders queued yet
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              Click &ldquo;Simulate Capture &amp; Queue&rdquo; above to test your formatting, or install the watcher script in Automation Setup to stream live orders from EG Helper.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pl-6 pr-3">Order #</th>
                  <th className="py-2.5 px-3">Player</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Captured</th>
                  <th className="py-2.5 pl-3 pr-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {messages.slice(0, 12).map((msg) => (
                  <tr key={msg.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 pl-6 pr-3 font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      #{msg.orderId}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">
                      {msg.playerName}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                      {msg.amount}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {msg.category}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <StatusLabel status={msg.status} />
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 pl-3 pr-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {msg.status === 'pending' ? (
                          <button
                            type="button"
                            onClick={() => onMarkDelivered(msg.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 transition-colors"
                            title="Mark as sent manually"
                          >
                            <Send className="h-3 w-3" />
                            Mark Sent
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onRetryMessage(msg.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                            title="Re-queue for WhatsApp"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Re-queue
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteMessage(msg.id)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-700 transition-colors"
                          aria-label={`Delete order ${msg.orderId}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
