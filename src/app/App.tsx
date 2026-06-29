import { useState, useRef } from "react";
import { Loader2, Video, AlertCircle, Copy, Check, ExternalLink } from "lucide-react";

type AppState = "idle" | "detecting" | "no-video" | "transcribing" | "done" | "error";

interface TranscriptSegment {
  timestamp: string;
  text: string;
}

// ── URL helpers ──────────────────────────────────────────────────────────────

function extractVideoId(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace("www.", "");
    if (host === "youtu.be") return parsed.pathname.slice(1).split("?")[0];
    if (host === "youtube.com") {
      if (parsed.searchParams.has("v")) return parsed.searchParams.get("v");
      const parts = parsed.pathname.split("/");
      if (parts[1] === "shorts" || parts[1] === "embed") return parts[2];
    }
    return null;
  } catch {
    return null;
  }
}

function detectVideoUrl(url: string): { isVideo: boolean; platform: string | null } {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace("www.", "");
    const platforms: Record<string, string> = {
      "youtube.com": "YouTube",
      "youtu.be": "YouTube",
      "vimeo.com": "Vimeo",
      "dailymotion.com": "Dailymotion",
      "twitch.tv": "Twitch",
      "loom.com": "Loom",
      "tiktok.com": "TikTok",
      "instagram.com": "Instagram",
      "facebook.com": "Facebook",
      "fb.watch": "Facebook",
      "x.com": "X / Twitter",
      "twitter.com": "X / Twitter",
    };
    for (const [domain, platform] of Object.entries(platforms)) {
      if (host === domain || host.endsWith("." + domain)) {
        if (domain === "youtube.com") {
          const ok =
            parsed.searchParams.has("v") ||
            parsed.pathname.startsWith("/shorts/") ||
            parsed.pathname.startsWith("/embed/");
          return { isVideo: ok, platform: ok ? platform : null };
        }
        return { isVideo: true, platform };
      }
    }
    const exts = [".mp4", ".webm", ".mov", ".avi", ".mkv", ".m3u8"];
    if (exts.some((e) => parsed.pathname.toLowerCase().endsWith(e))) {
      return { isVideo: true, platform: "Direct Video" };
    }
    return { isVideo: false, platform: null };
  } catch {
    return { isVideo: false, platform: null };
  }
}

// ── YouTube transcript fetcher ────────────────────────────────────────────────

async function fetchYouTubeTranscript(videoId: string): Promise<TranscriptSegment[]> {
  const res = await fetch(`/api/transcript?videoId=${encodeURIComponent(videoId)}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Transcription failed.");
  return data.segments;
}

// ── Ad zone component ─────────────────────────────────────────────────────────

function AdZone({ width, height, className = "" }: { width: string; height: string; className?: string }) {
  return (
    <div className={`border border-dashed border-border flex flex-col items-center justify-center gap-1.5 bg-muted/20 ${className}`}>
      <span className="text-[9px] tracking-[0.25em] uppercase text-muted-foreground/50 font-mono">Advertisement</span>
      <span className="text-[9px] text-muted-foreground/30 font-mono">{width} × {height}</span>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function App() {
  const [url, setUrl] = useState("");
  const [state, setState] = useState<AppState>("idle");
  const [platform, setPlatform] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) return;

    setErrorMsg("");
    setState("detecting");
    await new Promise((r) => setTimeout(r, 500));

    const { isVideo, platform: detected } = detectVideoUrl(trimmed);
    if (!isVideo) {
      setState("no-video");
      return;
    }

    setPlatform(detected);
    setState("transcribing");

    try {
      const videoId = extractVideoId(trimmed);
      if (!videoId) throw new Error("Could not extract a YouTube video ID from this URL.");
      const result = await fetchYouTubeTranscript(videoId);
      setTranscript(result);
      setState("done");
    } catch (err: any) {
      setErrorMsg(err?.message ?? "An unknown error occurred.");
      setState("error");
    }
  };

  const handleReset = () => {
    setUrl("");
    setState("idle");
    setPlatform(null);
    setTranscript([]);
    setErrorMsg("");
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const copyTranscript = () => {
    const text = transcript.map((s) => `[${s.timestamp}]  ${s.text}`).join("\n\n");
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isProcessing = state === "detecting" || state === "transcribing";

  return (
    <div className="min-h-screen bg-background text-foreground" style={{ fontFamily: "'JetBrains Mono', 'Courier New', monospace" }}>

      {/* Header */}
      <header className="border-b border-border">
        <div className="max-w-[1120px] mx-auto px-6 h-12 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="text-xs tracking-[0.3em] uppercase font-medium">TRANSCR</span>
            <span className="w-px h-3.5 bg-border" />
            <span className="text-[10px] tracking-[0.15em] uppercase text-muted-foreground hidden sm:block">Video Transcription</span>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="text-[10px] tracking-[0.15em] uppercase text-muted-foreground">Beta</span>
            <span className="w-1.5 h-1.5 rounded-full bg-accent inline-block" />
          </div>
        </div>
      </header>

      {/* Top leaderboard ad */}
      <div className="border-b border-border bg-muted/30">
        <div className="max-w-[1120px] mx-auto px-6 py-2.5 flex justify-center">
          <AdZone width="728" height="90" className="w-full max-w-[728px] h-[90px]" />
        </div>
      </div>

      {/* Main grid */}
      <div className="max-w-[1120px] mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-[1fr_168px] gap-8 items-start">

        {/* Primary column */}
        <main className="min-w-0 space-y-8">

          {/* Hero */}
          <div>
            <h1 className="text-[1.6rem] font-medium tracking-tight leading-tight">Transcribe any video</h1>
            <p className="mt-2 text-sm text-muted-foreground leading-relaxed max-w-[520px]" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
              Paste a YouTube link. We fetch the official captions and display a clean, timestamped transcript — no account required.
            </p>
          </div>

          {/* URL input */}
          <form onSubmit={handleSubmit}>
            <div className="flex border border-border overflow-hidden bg-card">
              <input
                ref={inputRef}
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=..."
                disabled={isProcessing}
                className="flex-1 px-4 py-3 text-sm bg-transparent text-foreground placeholder:text-muted-foreground/40 outline-none disabled:opacity-50"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
              />
              <button
                type="submit"
                disabled={!url.trim() || isProcessing}
                className="px-6 py-3 text-[11px] tracking-[0.2em] uppercase font-medium bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed border-l border-border shrink-0 flex items-center gap-2"
              >
                {isProcessing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Transcribe"}
              </button>
            </div>
          </form>

          {/* Detecting */}
          {state === "detecting" && (
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span className="tracking-wider">Detecting video source…</span>
            </div>
          )}

          {/* Transcribing */}
          {state === "transcribing" && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 text-xs text-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-accent" />
                <span className="tracking-wider">Fetching {platform} captions…</span>
              </div>
              <div className="h-px w-full max-w-xs bg-muted overflow-hidden">
                <div className="h-full bg-accent w-2/3" style={{ animation: "pulse 1.4s ease-in-out infinite" }} />
              </div>
            </div>
          )}

          {/* Not a video */}
          {state === "no-video" && (
            <div className="border border-border p-5 flex items-start gap-4 bg-card">
              <AlertCircle className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium tracking-wide">No video detected</p>
                <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
                  This URL does not appear to point to a video. Paste a YouTube link like{" "}
                  <code className="text-[11px] bg-muted px-1 py-0.5">youtube.com/watch?v=...</code> or a YouTube Shorts link.
                </p>
                <button onClick={handleReset} className="mt-3 text-[11px] tracking-[0.15em] uppercase text-accent hover:underline">
                  Try another URL
                </button>
              </div>
            </div>
          )}

          {/* Error */}
          {state === "error" && (
            <div className="border border-border p-5 flex items-start gap-4 bg-card">
              <AlertCircle className="w-4 h-4 text-accent mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium tracking-wide">Transcription failed</p>
                <p className="text-xs text-muted-foreground mt-1.5 leading-relaxed" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
                  {errorMsg}
                </p>
                <button onClick={handleReset} className="mt-3 text-[11px] tracking-[0.15em] uppercase text-accent hover:underline">
                  Try another URL
                </button>
              </div>
            </div>
          )}

          {/* Transcript */}
          {state === "done" && transcript.length > 0 && (
            <div>
              {/* Toolbar */}
              <div className="flex items-center justify-between py-2.5 border-b border-border">
                <div className="flex items-center gap-3">
                  <Video className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="text-[10px] tracking-[0.2em] uppercase text-muted-foreground">
                    {platform} · {transcript.length} segments
                  </span>
                </div>
                <div className="flex items-center gap-4">
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden sm:flex items-center gap-1.5 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span className="truncate max-w-[160px]">{url.length > 32 ? url.slice(0, 32) + "…" : url}</span>
                  </a>
                  <button
                    onClick={copyTranscript}
                    className="flex items-center gap-1.5 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span className="tracking-wider uppercase">{copied ? "Copied" : "Copy all"}</span>
                  </button>
                  <button
                    onClick={handleReset}
                    className="text-[10px] tracking-wider uppercase text-muted-foreground hover:text-foreground transition-colors"
                  >
                    New
                  </button>
                </div>
              </div>

              {/* Segments */}
              <div className="divide-y divide-border/40">
                {transcript.map((seg, i) => (
                  <div
                    key={i}
                    className="grid gap-x-5 py-4 hover:bg-muted/25 transition-colors px-1 -mx-1"
                    style={{ gridTemplateColumns: "60px 1fr" }}
                  >
                    <span className="text-[11px] text-accent tabular-nums pt-0.5 tracking-wider font-medium">{seg.timestamp}</span>
                    <p className="text-sm text-foreground leading-relaxed" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
                      {seg.text}
                    </p>
                  </div>
                ))}
              </div>

              {/* Word count + actions */}
              <div className="mt-6 flex items-center gap-4">
                <button
                  onClick={copyTranscript}
                  className="flex items-center gap-2 text-[11px] tracking-[0.15em] uppercase border border-border px-4 py-2.5 hover:bg-muted/40 transition-colors text-muted-foreground hover:text-foreground"
                >
                  <Copy className="w-3 h-3" />
                  Copy as text
                </button>
                <span className="text-[10px] text-muted-foreground/60">
                  ~{Math.round(transcript.reduce((a, s) => a + s.text.split(" ").length, 0)).toLocaleString()} words
                </span>
              </div>

              {/* In-content ad */}
              <div className="mt-8 pt-6 border-t border-border">
                <AdZone width="728" height="90" className="w-full h-[90px]" />
              </div>
            </div>
          )}

          {/* Idle: steps + platforms */}
          {state === "idle" && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-2">
                {[
                  { n: "01", title: "Paste a URL", body: "Any public YouTube link — videos, Shorts, or embedded URLs." },
                  { n: "02", title: "Auto-detect", body: "We verify the link is a video before fetching captions." },
                  { n: "03", title: "Read the transcript", body: "Clean, timestamped output from the official caption track." },
                ].map((s) => (
                  <div key={s.n} className="space-y-2">
                    <span className="text-[10px] text-accent tracking-[0.2em] uppercase">{s.n}</span>
                    <p className="text-sm font-medium tracking-wide">{s.title}</p>
                    <p className="text-xs text-muted-foreground leading-relaxed" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>{s.body}</p>
                  </div>
                ))}
              </div>

              <div className="pt-2">
                <p className="text-[9px] tracking-[0.3em] uppercase text-muted-foreground/60 mb-3">Supported sources</p>
                <div className="flex flex-wrap gap-2">
                  {["YouTube", "YouTube Shorts", "YouTube Embed"].map((p) => (
                    <span key={p} className="text-[11px] px-3 py-1.5 border border-border text-muted-foreground bg-muted/30 tracking-wider">{p}</span>
                  ))}
                  <span className="text-[11px] px-3 py-1.5 border border-dashed border-border/60 text-muted-foreground/50 bg-muted/10 tracking-wider">More coming soon</span>
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Sidebar ads */}
        <aside className="hidden lg:flex flex-col gap-4 sticky top-6">
          <AdZone width="160" height="600" className="w-[160px] h-[600px]" />
          <AdZone width="160" height="160" className="w-[160px] h-[160px]" />
        </aside>
      </div>

      {/* Footer */}
      <footer className="border-t border-border mt-8">
        <div className="max-w-[1120px] mx-auto px-6 py-4 flex items-center justify-between">
          <span className="text-[10px] tracking-[0.2em] uppercase text-muted-foreground">TRANSCR © 2026</span>
          <nav className="flex items-center gap-6">
            {["Privacy", "Terms", "API", "Status"].map((link) => (
              <a key={link} href="#" className="text-[10px] tracking-[0.15em] uppercase text-muted-foreground hover:text-foreground transition-colors">{link}</a>
            ))}
          </nav>
        </div>
        <div className="border-t border-border bg-muted/20">
          <div className="max-w-[1120px] mx-auto px-6 py-3 flex justify-center">
            <AdZone width="728" height="90" className="w-full max-w-[728px] h-[90px]" />
          </div>
        </div>
      </footer>
    </div>
  );
}
