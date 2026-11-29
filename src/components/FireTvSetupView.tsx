import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Globe, Terminal, Tv } from 'lucide-react';
import { FireTvAndroidFile } from '../types/media';

interface FireTvSetupViewProps {
  detectedLanIp?: string;
}

type HostOs = 'mac' | 'windows' | 'linux';
type SetupMode = 'instant' | 'apk';

export const FireTvSetupView: React.FC<FireTvSetupViewProps> = ({ detectedLanIp }) => {
  const [setupMode, setSetupMode] = useState<SetupMode>('instant');
  const [fireTvIp, setFireTvIp] = useState('192.168.1.42');
  const [serverUrl, setServerUrl] = useState(
    detectedLanIp && detectedLanIp !== '127.0.0.1'
      ? `http://${detectedLanIp}:3000`
      : 'http://192.168.1.50:3000',
  );
  const [hostOs, setHostOs] = useState<HostOs>('mac');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [androidFiles, setAndroidFiles] = useState<FireTvAndroidFile[]>([]);
  const [activeFileIndex, setActiveFileIndex] = useState(0);

  useEffect(() => {
    fetch(
      `/api/firetv/project?serverUrl=${encodeURIComponent(serverUrl)}&fireTvIp=${encodeURIComponent(fireTvIp)}`,
    )
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.files)) setAndroidFiles(data.files);
      })
      .catch(() => {});
  }, [serverUrl, fireTvIp]);

  const copyCommand = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const downloadProjectBundle = () => {
    const a = document.createElement('a');
    a.href = `/api/firetv/download-project?serverUrl=${encodeURIComponent(serverUrl)}&fireTvIp=${encodeURIComponent(fireTvIp)}`;
    a.download = 'cinenas-firetv-android-project.zip';
    a.click();
  };

  const installAdbCmd =
    hostOs === 'mac'
      ? 'brew install android-platform-tools'
      : hostOs === 'windows'
        ? 'winget install Google.PlatformTools'
        : 'sudo apt update && sudo apt install -y adb';

  const connectCmd = `adb connect ${fireTvIp}:5555`;
  const launchBrowserCmd = `adb shell am start -a android.intent.action.VIEW -d "${serverUrl}"`;
  const installApkCmd = 'adb install -r app/build/outputs/apk/debug/app-debug.apk';
  const launchApkCmd =
    'adb shell monkey -p com.cinenas.firetv -c android.intent.category.LEANBACK_LAUNCHER 1';

  const renderCommandBlock = (id: string, command: string) => (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-[#0A0A0C] border border-white/10 px-4 py-3 font-mono text-xs md:text-sm text-zinc-100 overflow-x-auto">
      <code className="whitespace-nowrap">{command}</code>
      <button
        type="button"
        onClick={() => copyCommand(id, command)}
        aria-label={`Copy ${command}`}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-xs font-sans font-medium text-white shrink-0 cursor-pointer"
      >
        {copiedId === id ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
        <span>{copiedId === id ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto px-6 md:px-12 py-10 space-y-8">
      {/* Header */}
      <div className="pb-6 border-b border-white/10">
        <p className="text-xs font-medium text-zinc-400 mb-2">
          Amazon Fire TV Stick Setup
        </p>
        <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-white">
          Run CineNAS on Your Fire TV Stick
        </h1>
        <p className="text-sm text-zinc-400 mt-2 max-w-2xl">
          Choose the instant 60-second method (no compiling needed) or build a dedicated Fire TV home-screen app icon via APK.
        </p>

        {/* Method Switcher */}
        <div className="inline-flex items-center gap-1 p-1 mt-6 rounded-lg bg-[#141418] border border-white/10">
          <button
            type="button"
            onClick={() => setSetupMode('instant')}
            className={`px-4 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              setupMode === 'instant'
                ? 'bg-[#E50914] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Easiest: Instant Launch (No APK)
          </button>
          <button
            type="button"
            onClick={() => setSetupMode('apk')}
            className={`px-4 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              setupMode === 'apk'
                ? 'bg-[#E50914] text-white'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            Build &amp; Sideload APK
          </button>
        </div>
      </div>

      {/* Live IP Configurator */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6 rounded-xl bg-[#141418] border border-white/10 p-6">
        <div>
          <label className="block text-xs font-medium text-zinc-300 mb-1.5">
            Fire TV Stick IP Address
          </label>
          <input
            type="text"
            value={fireTvIp}
            onChange={(e) => setFireTvIp(e.target.value.trim())}
            placeholder="192.168.1.42"
            className="w-full rounded-md bg-[#0A0A0C] border border-white/15 px-3.5 py-2.5 text-sm font-mono tabular-nums text-white focus:outline-none focus:ring-2 focus:ring-white"
          />
          <p className="text-xs text-zinc-500 mt-1.5">
            On Fire TV: Settings &rarr; My Fire TV &rarr; About &rarr; Network
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-300 mb-1.5">
            CineNAS Address
          </label>
          <input
            type="text"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            placeholder="http://192.168.1.50:3000"
            className="w-full rounded-md bg-[#0A0A0C] border border-white/15 px-3.5 py-2.5 text-sm font-mono text-white focus:outline-none focus:ring-2 focus:ring-white"
          />
          <p className="text-xs text-zinc-500 mt-1.5">
            Your computer&apos;s local IP + :3000 (or your live app URL)
          </p>
        </div>
      </section>

      {setupMode === 'instant' ? (
        <section className="space-y-6">
          <div className="rounded-xl bg-[#141418] border border-white/10 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <Globe className="w-5 h-5 text-[#E50914] shrink-0" />
              <h2 className="text-lg font-bold text-white">
                Option A: Open Directly on Fire TV (30 Seconds, No Computer Commands)
              </h2>
            </div>
            <ol className="list-decimal list-inside space-y-2 text-sm text-zinc-300 leading-relaxed">
              <li>
                On your Fire TV Stick, open the free <span className="text-white font-semibold">Internet (Amazon Silk)</span> app from the Fire TV Appstore.
              </li>
              <li>
                Type this address into the address bar and press Go:
              </li>
            </ol>
            {renderCommandBlock('silk-url', serverUrl)}
            <p className="text-xs text-zinc-400">
              Press the Menu button on your Fire TV remote and select <span className="text-white font-medium">Add Bookmark</span> so CineNAS opens in one click next time. Your Fire TV remote D-pad arrows, OK, and Back buttons work automatically.
            </p>
          </div>

          <div className="rounded-xl bg-[#141418] border border-white/10 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <Terminal className="w-5 h-5 text-[#E50914] shrink-0" />
              <h2 className="text-lg font-bold text-white">
                Option B: Launch It Onto Your TV Screen via ADB Over Wi-Fi
              </h2>
            </div>
            <p className="text-sm text-zinc-400">
              Skip typing on the TV remote—turn on <span className="text-white font-medium">ADB Debugging</span> under Fire TV <span className="text-white font-medium">Settings &rarr; My Fire TV &rarr; Developer Options</span>, then run these two commands from your computer:
            </p>
            <div className="space-y-3">
              {renderCommandBlock('instant-connect', connectCmd)}
              {renderCommandBlock('instant-open', launchBrowserCmd)}
            </div>
          </div>
        </section>
      ) : (
        <section className="space-y-6">
          {/* Download Banner */}
          <div className="rounded-xl bg-[#141418] border border-white/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white">
                Step 1: Download the Pre-Configured Android Project
              </h2>
              <p className="text-sm text-zinc-400 mt-1">
                Includes Gradle wrapper, Leanback TV manifest, and a GitHub Actions workflow so you can build the APK locally or in the cloud.
              </p>
            </div>
            <button
              type="button"
              onClick={downloadProjectBundle}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#E50914] hover:bg-[#f6121d] text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Download Project (.zip)</span>
            </button>
          </div>

          {/* Foolproof Cloud or Studio build */}
          <div className="rounded-xl bg-[#141418] border border-white/10 p-6 space-y-4">
            <h2 className="text-lg font-bold text-white">
              Step 2: Turn the ZIP Into an APK (Pick Either Way)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-white">
                    Way 1: Free Cloud Build via GitHub (No Android Studio)
                  </p>
                  {androidFiles.find((f) => f.path.includes('build-apk.yml')) && (
                    <button
                      type="button"
                      onClick={() =>
                        copyCommand(
                          'workflow-yaml',
                          androidFiles.find((f) => f.path.includes('build-apk.yml'))?.content || '',
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-xs font-medium text-white shrink-0 cursor-pointer"
                    >
                      {copiedId === 'workflow-yaml' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedId === 'workflow-yaml' ? 'Copied YAML' : 'Copy Workflow YAML'}</span>
                    </button>
                  )}
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  <li>Unzip the downloaded file and upload the visible files to your GitHub repo.</li>
                  <li>
                    Because Mac/Windows hides the <span className="font-mono text-white">.github</span> folder when uploading, open your repo&apos;s <span className="text-white font-medium">Actions</span> tab and click <span className="text-white font-medium">set up a workflow yourself</span>.
                  </li>
                  <li>
                    Name the file <span className="font-mono text-white">build-apk.yml</span>, replace all text inside with the <span className="text-white font-medium">Copy Workflow YAML</span> button above, and click <span className="text-white font-medium">Commit changes</span>.
                  </li>
                  <li>Open <span className="text-white font-medium">Actions &rarr; Build Fire TV APK &rarr; Run workflow</span>, wait ~90s, and download <span className="font-mono text-white">cinenas-firetv-apk</span> under Artifacts.</li>
                </ol>
              </div>

              <div className="space-y-2.5">
                <p className="text-sm font-bold text-white">
                  Way 2: Build in Android Studio
                </p>
                <ol className="list-decimal list-inside space-y-1.5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  <li>Unzip the file, open Android Studio, and click <span className="text-white font-medium">Open</span>.</li>
                  <li>Select the folder that directly contains <span className="font-mono text-white">build.gradle.kts</span>.</li>
                  <li>Wait 1–2 minutes for the bottom-right progress bar to finish syncing.</li>
                  <li>Click <span className="text-white font-medium">Build &rarr; Build Bundle(s) / APK(s) &rarr; Build APK(s)</span> (if missing, click <span className="text-white font-medium">File &rarr; Sync Project with Gradle Files</span> first).</li>
                </ol>
              </div>
            </div>
          </div>

          {/* Step 3: Enable ADB on Fire TV */}
          <div className="rounded-xl bg-[#141418] border border-white/10 p-6 space-y-3">
            <div className="flex items-center gap-3">
              <Tv className="w-5 h-5 text-[#E50914] shrink-0" />
              <h2 className="text-lg font-bold text-white">
                Step 3: Turn On ADB Debugging on Your Fire TV Stick
              </h2>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 text-sm text-zinc-300 leading-relaxed">
              <li>
                Go to <span className="text-white font-semibold">Settings &rarr; My Fire TV</span>.
              </li>
              <li>
                If <span className="text-white font-semibold">Developer Options</span> is missing, open <span className="text-white font-semibold">About</span>, highlight <span className="text-white font-semibold">Fire TV Stick</span>, and press <span className="text-white font-semibold">Select</span> 7 times.
              </li>
              <li>
                Open <span className="text-white font-semibold">Developer Options</span> and set <span className="text-white font-semibold">ADB Debugging</span> to <span className="text-white font-semibold">ON</span>.
              </li>
            </ol>
          </div>

          {/* Step 4: ADB Commands */}
          <div className="rounded-xl bg-[#141418] border border-white/10 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Terminal className="w-5 h-5 text-[#E50914] shrink-0" />
                <h2 className="text-lg font-bold text-white">
                  Step 4: Install the APK Over Wi-Fi
                </h2>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0A0A0C] border border-white/10">
                {(['mac', 'windows', 'linux'] as HostOs[]).map((osKey) => (
                  <button
                    key={osKey}
                    type="button"
                    onClick={() => setHostOs(osKey)}
                    className={`px-3 py-1 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      hostOs === osKey
                        ? 'bg-white text-[#0A0A0C] font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {osKey === 'mac' ? 'macOS' : osKey === 'windows' ? 'Windows' : 'Linux'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {renderCommandBlock('install-adb', installAdbCmd)}
              {renderCommandBlock('adb-connect', connectCmd)}
              {renderCommandBlock('adb-install', installApkCmd)}
              {renderCommandBlock('adb-launch', launchApkCmd)}
            </div>
          </div>

          {/* Source Viewer */}
          {androidFiles.length > 0 && (
            <div className="rounded-xl bg-[#141418] border border-white/10 overflow-hidden">
              <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-white/10">
                <h2 className="text-base font-bold text-white">Included Project Files</h2>
                <button
                  type="button"
                  onClick={() =>
                    copyCommand('android-file', androidFiles[activeFileIndex]?.content || '')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-xs font-medium text-white cursor-pointer"
                >
                  {copiedId === 'android-file' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === 'android-file' ? 'Copied File' : 'Copy File'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2 px-6 pt-3 border-b border-white/10 overflow-x-auto">
                {androidFiles.map((file, idx) => (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => setActiveFileIndex(idx)}
                    className={`px-3 py-2 text-xs font-mono border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activeFileIndex === idx
                        ? 'border-[#E50914] text-white font-semibold'
                        : 'border-transparent text-zinc-400 hover:text-white'
                    }`}
                  >
                    {file.path.split('/').pop()}
                  </button>
                ))}
              </div>

              <pre className="p-6 text-xs font-mono text-zinc-200 overflow-x-auto max-h-[340px] leading-relaxed bg-[#0A0A0C]">
                <code>{androidFiles[activeFileIndex]?.content}</code>
              </pre>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
