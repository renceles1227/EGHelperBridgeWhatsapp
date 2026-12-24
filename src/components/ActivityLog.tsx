import {Download, RotateCcw, Search, Trash2} from 'lucide-react';
import {useMemo, useState} from 'react';
import {MessageStatus, RelayMessage} from '../types/automation';

interface ActivityLogProps {
  messages: RelayMessage[];
  onRetryMessage: (id: string) => Promise<void>;
  onDeleteMessage: (id: string) => Promise<void>;
  onClearAll: () => Promise<void>;
}

const FILTER_OPTIONS: {id: 'all' | MessageStatus; label: string}[] = [
  {id: 'all', label: 'All'},
  {id: 'pending', label: 'Pending'},
  {id: 'delivered', label: 'Delivered'},
  {id: 'skipped', label: 'Skipped'},
  {id: 'failed', label: 'Failed'},
];

export function ActivityLog({
  messages,
  onRetryMessage,
  onDeleteMessage,
  onClearAll,
}: ActivityLogProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | MessageStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.orderId.toLowerCase().includes(q) ||
        m.playerName.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q) ||
        m.targetChat.toLowerCase().includes(q)
      );
    });
  }, [messages, statusFilter, searchQuery]);

  const handleExportCsv = () => {
    const header = [
      'OrderId',
      'Player',
      'Amount',
      'Category',
      'TargetChat',
      'Status',
      'Source',
      'CreatedAt',
      'DeliveredAt',
    ];
    const rows = filtered.map((m) => [
      m.orderId,
      `"${m.playerName.replace(/"/g, '""')}"`,
      `"${m.amount.replace(/"/g, '""')}"`,
      `"${m.category.replace(/"/g, '""')}"`,
      `"${m.targetChat.replace(/"/g, '""')}"`,
      m.status,
      m.source,
      m.createdAt,
      m.deliveredAt || '',
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eg-whatsapp-relay-log-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  statusFilter === opt.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter Order # or player..."
              className="w-56 rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onClearAll}
            disabled={messages.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear Log
          </button>
        </div>
      </div>

      {/* Log Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">
              No matching relay records
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Adjust your filter or simulate a supervisor load from Overview &amp; Queue.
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
                  <th className="py-2.5 px-3">Target Chat</th>
                  <th className="py-2.5 px-3">Source</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Time</th>
                  <th className="py-2.5 pl-3 pr-6 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filtered.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 pl-6 pr-3 font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      #{m.orderId}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">
                      {m.playerName}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-900 tabular-nums whitespace-nowrap">
                      {m.amount}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                      {m.targetChat}
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                      {m.source === 'extension' ? 'EG Helper Tab' : 'Simulator'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          m.status === 'delivered'
                            ? 'text-emerald-700'
                            : m.status === 'pending'
                            ? 'text-amber-700'
                            : m.status === 'failed'
                            ? 'text-red-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {m.status === 'delivered'
                          ? '✓ Delivered'
                          : m.status === 'pending'
                          ? 'Pending'
                          : m.status === 'failed'
                          ? 'Failed'
                          : 'Skipped'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {new Date(m.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-2.5 pl-3 pr-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onRetryMessage(m.id)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Re-queue
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMessage(m.id)}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-red-700 transition-colors"
                          aria-label={`Delete order ${m.orderId}`}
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
