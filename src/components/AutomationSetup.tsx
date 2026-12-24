import {Check, Copy, Download, FolderArchive, Terminal} from 'lucide-react';
import {useMemo, useState} from 'react';
import {AutomationConfig} from '../types/automation';
import {
  generateChromeExtensionFiles,
  generateEgHelperWatcherScript,
  generateLocalRelayScript,
} from '../utils/extensionGenerator';
import {buildZipBlob} from '../utils/zipBuilder';

interface AutomationSetupProps {
  config: AutomationConfig;
  onChangeConfig: (next: AutomationConfig) => void;
}

export function AutomationSetup({config, onChangeConfig}: AutomationSetupProps) {
  const [copiedWatcher, setCopiedWatcher] = useState(false);
  const [copiedRelay, setCopiedRelay] = useState(false);
  const [copiedExtFile, setCopiedExtFile] = useState(false);
  const [activeFileIndex, setActiveFileIndex] = useState(0);

  const watcherScript = useMemo(
    () => generateEgHelperWatcherScript(config),
    [config]
  );

  const localRelayScript = useMemo(
    () => generateLocalRelayScript(config),
    [config]
  );

  const extensionFiles = useMemo(
    () => generateChromeExtensionFiles(config),
    [config]
  );

  const activeFile = extensionFiles[activeFileIndex] || extensionFiles[0];

  const handleCopyWatcher = async () => {
    try {
      await navigator.clipboard.writeText(watcherScript);
      setCopiedWatcher(true);
      setTimeout(() => setCopiedWatcher(false), 1800);
    } catch {
      // Clipboard fallback
    }
  };

  const handleDownloadWatcher = () => {
    const blob = new Blob([watcherScript], {type: 'application/javascript'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'eg-helper-watcher.js';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyRelay = async () => {
    try {
      await navigator.clipboard.writeText(localRelayScript);
      setCopiedRelay(true);
      setTimeout(() => setCopiedRelay(false), 1800);
    } catch {
      // Clipboard fallback
    }
  };

  const handleDownloadRelay = () => {
    const blob = new Blob([localRelayScript], {type: 'application/javascript'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'eg-local-relay.mjs';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadExtensionZip = () => {
    const zipBlob = buildZipBlob(
      extensionFiles.map((f) => ({name: f.filename, content: f.content}))
    );
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'eg-whatsapp-bridge-extension.zip';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyExtFile = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopiedExtFile(true);
      setTimeout(() => setCopiedExtFile(false), 1800);
    } catch {
      // Clipboard fallback
    }
  };

  return (
    <div className="space-y-8">
      {/* Architecture Note */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="font-display text-base font-semibold text-slate-900">
          How EG Helper Connects to Your New WhatsApp Extension
        </h2>
        <p className="mt-1.5 text-sm text-slate-600 leading-relaxed max-w-3xl">
          Chrome prevents any new extension from directly clicking buttons inside another extension (<code className="font-mono text-xs text-slate-800">lmmgjbnabmkgccdmlgjkkobbpbojhndc</code>). To automate both clicking the green <strong>Copy and mark sent</strong> button and sending to WhatsApp, install the new extension below—it supports <strong>instant Clipboard Auto-Send</strong> out of the box (click the green button and WhatsApp sends automatically) plus an optional <strong>EG Helper Watcher</strong> that clicks the green button for you automatically.
        </p>
      </section>

      {/* Part 1: WhatsApp Web Companion Extension */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <p className="text-xs font-medium text-slate-500">Step 1 · New Chrome Extension</p>
            <h3 className="mt-0.5 font-display text-lg font-semibold text-slate-900">
              EG Helper to WhatsApp Auto-Sender Extension
            </h3>
            <p className="mt-1 text-xs text-slate-600 max-w-2xl leading-relaxed">
              Connects to <span className="font-mono text-slate-800">web.whatsapp.com</span>, watches for copied supervisor messages or direct EG Helper signals, opens <span className="font-medium text-slate-800">{config.targetChatName || 'your supervisor chat'}</span>, and sends automatically.
            </p>
          </div>

          <button
            type="button"
            onClick={handleDownloadExtensionZip}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderArchive className="h-4 w-4" />
            Download Chrome Extension (.zip)
          </button>
        </div>

        {/* 4-Step Chrome Extension Install Instructions */}
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-semibold text-slate-900">1. Download &amp; Unzip</p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Extract <span className="font-mono text-slate-800">eg-whatsapp-bridge-extension.zip</span> into a folder on your PC.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-semibold text-slate-900">2. Load Unpacked</p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Open <span className="font-mono text-slate-800">chrome://extensions</span>, turn on <strong className="font-semibold text-slate-800">Developer mode</strong>, and load the folder.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-semibold text-slate-900">3. Keep WhatsApp Open</p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Keep <span className="font-mono text-slate-800">web.whatsapp.com</span> open and signed in on Chrome.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-semibold text-slate-900">4. Copy Extension ID</p>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Click the extension&apos;s toolbar icon, click <strong className="font-semibold text-slate-800">Copy ID</strong>, and paste it into Step 2 below.
            </p>
          </div>
        </div>

        {/* File Inspector */}
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
              {extensionFiles.map((file, idx) => (
                <button
                  key={file.filename}
                  type="button"
                  onClick={() => setActiveFileIndex(idx)}
                  className={`rounded-md px-3 py-1.5 font-mono text-xs font-medium transition-colors whitespace-nowrap ${
                    activeFileIndex === idx
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {file.filename}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCopyExtFile}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              {copiedExtFile ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                  Copied {activeFile.filename}
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy File
                </>
              )}
            </button>
          </div>

          <p className="mb-2 text-xs text-slate-500">{activeFile.description}</p>
          <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
            <code>{activeFile.content}</code>
          </pre>
        </div>
      </section>

      {/* Part 2: EG Helper Watcher (Auto-Clicks Green Button) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <p className="text-xs font-medium text-slate-500">Step 2 · Auto-Click Green Button in EG Helper</p>
            <h3 className="mt-0.5 font-display text-lg font-semibold text-slate-900">
              EG Helper Watcher Script (<span className="font-mono text-base">eg-helper-watcher.js</span>)
            </h3>
            <p className="mt-1 text-xs text-slate-600 max-w-2xl leading-relaxed">
              Automatically watches <span className="font-mono text-slate-800">decide.html</span> for &ldquo;Send to supervisors now&rdquo;, sends the order directly to your new WhatsApp extension, and clicks the green <strong>Copy and mark sent</strong> button for you.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadWatcher}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download .js
            </button>
            <button
              type="button"
              onClick={handleCopyWatcher}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {copiedWatcher ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Copied Script
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Script
                </>
              )}
            </button>
          </div>
        </div>

        {/* Extension ID Binder */}
        <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <label
            htmlFor="new-ext-id"
            className="block text-xs font-semibold text-slate-900"
          >
            New Extension ID (from Step 1 popup or <span className="font-mono">chrome://extensions</span>)
          </label>
          <p className="mt-0.5 text-xs text-slate-600">
            Pasting your extension ID here lets EG Helper talk directly to your WhatsApp extension in the background with zero extra tabs.
          </p>
          <input
            id="new-ext-id"
            type="text"
            value={config.bridgeExtensionId}
            onChange={(e) =>
              onChangeConfig({
                ...config,
                bridgeExtensionId: e.target.value.trim(),
              })
            }
            placeholder="e.g. pijclniagmpccjgciiohpfhajcfhbhaj"
            className="mt-2.5 w-full max-w-md rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
          />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-900">
              Option A: Permanent (If you have EG Helper&apos;s folder)
            </p>
            <ol className="mt-2 space-y-1.5 text-xs text-slate-600 list-decimal list-inside leading-relaxed">
              <li>Save the downloaded <span className="font-mono text-slate-800">eg-helper-watcher.js</span> inside EG Helper&apos;s folder.</li>
              <li>Add <span className="font-mono text-slate-800">&lt;script src=&quot;eg-helper-watcher.js&quot;&gt;&lt;/script&gt;</span> before <span className="font-mono text-slate-800">&lt;/body&gt;</span> in <span className="font-mono text-slate-800">decide.html</span>.</li>
              <li>Reload EG Helper once in <span className="font-mono text-slate-800">chrome://extensions</span>—it runs permanently with zero console steps.</li>
            </ol>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-900">
              Option B: DevTools Snippet (If EG Helper is locked)
            </p>
            <ol className="mt-2 space-y-1.5 text-xs text-slate-600 list-decimal list-inside leading-relaxed">
              <li>On EG Helper&apos;s <span className="font-mono text-slate-800">decide.html</span> tab, press <span className="font-mono text-slate-800">F12</span> and open <strong className="font-semibold text-slate-800">Sources &rarr; Snippets &rarr; + New snippet</strong>.</li>
              <li>Paste this script once, then press <span className="font-mono text-slate-800">Ctrl+Enter</span> to start watching and auto-clicking.</li>
              <li>Or skip this step completely: clicking the green button manually still auto-sends via Clipboard Watch.</li>
            </ol>
          </div>
        </div>

        <div className="mt-5">
          <div className="flex items-center justify-between rounded-t-lg border border-b-0 border-slate-200 bg-slate-100 px-4 py-2">
            <span className="inline-flex items-center gap-2 font-mono text-xs text-slate-700">
              <Terminal className="h-3.5 w-3.5 text-slate-500" />
              eg-helper-watcher.js
            </span>
            <span className="text-xs text-slate-500">
              {config.bridgeExtensionId
                ? `Bound to Extension ${config.bridgeExtensionId}`
                : 'Using tab link fallback (paste Extension ID above for silent background mode)'}
            </span>
          </div>
          <pre className="max-h-72 overflow-auto rounded-b-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
            <code>{watcherScript}</code>
          </pre>
        </div>
      </section>

      {/* Optional Part 3: Localhost Relay Script */}
      {config.transportMode === 'local_relay' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <p className="text-xs font-medium text-slate-500">Step 3 · Local Relay Server</p>
              <h3 className="mt-0.5 font-display text-lg font-semibold text-slate-900">
                Standalone Localhost Relay (<span className="font-mono">eg-local-relay.mjs</span>)
              </h3>
              <p className="mt-1 text-xs text-slate-600 max-w-2xl leading-relaxed">
                Run <code className="font-mono text-slate-800">node eg-local-relay.mjs</code> on your machine to handle queuing on <code className="font-mono text-slate-800">http://127.0.0.1:{config.localRelayPort}</code>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadRelay}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download .mjs
              </button>
              <button
                type="button"
                onClick={handleCopyRelay}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                {copiedRelay ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied Relay
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Relay
                  </>
                )}
              </button>
            </div>
          </div>

          <pre className="mt-5 max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
            <code>{localRelayScript}</code>
          </pre>
        </section>
      )}
    </div>
  );
}
