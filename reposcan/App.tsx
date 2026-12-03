import React, { useState, useEffect, useCallback } from "react";

type Repo = {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  updated_at: string;
  html_url: string;
  private: boolean;
  fork: boolean;
};

type Finding = {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  type: string;
  title: string;
  file: string;
};

const FINDING_POOL: Omit<Finding, "id">[] = [
  { severity: "critical", type: "Secrets", title: "Hardcoded AWS access key", file: "src/config/prod.js" },
  { severity: "critical", type: "SCA", title: "log4j-core 2.14.1 — RCE (CVE-2021-44228)", file: "pom.xml" },
  { severity: "high", type: "SAST", title: "SQL injection via unsanitized query param", file: "api/users.py:42" },
  { severity: "high", type: "SAST", title: "Path traversal in file upload handler", file: "server/upload.ts:88" },
  { severity: "high", type: "SCA", title: "lodash 4.17.20 — prototype pollution", file: "package-lock.json" },
  { severity: "medium", type: "IaC", title: "S3 bucket publicly readable", file: "infra/main.tf:15" },
  { severity: "medium", type: "SAST", title: "Use of weak hash function (MD5)", file: "lib/auth.go:31" },
  { severity: "medium", type: "Secrets", title: "Generic API key in committed .env", file: ".env.example" },
  { severity: "low", type: "Licenses", title: "Dependency under GPL-3.0 (copyleft risk)", file: "LICENSE-report.json" },
  { severity: "low", type: "SAST", title: "Verbose error message leaks stack trace", file: "app/middleware.py:60" },
  { severity: "low", type: "IaC", title: "Security group allows 0.0.0.0/0 on port 22", file: "infra/network.tf:44" },
];

const LANG_COLORS: Record<string, string> = {
  JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572A5", Go: "#00ADD8",
  Rust: "#dea584", Java: "#b07219", Ruby: "#701516", HTML: "#e34c26",
  CSS: "#563d7c", C: "#555555", "C++": "#f34b7d", Shell: "#89e051", PHP: "#4F5D95",
};

const SEV_STYLE: Record<Finding["severity"], { bg: string; text: string; order: number }> = {
  critical: { bg: "bg-red-500/15", text: "text-red-400", order: 0 },
  high: { bg: "bg-orange-500/15", text: "text-orange-400", order: 1 },
  medium: { bg: "bg-yellow-500/15", text: "text-yellow-400", order: 2 },
  low: { bg: "bg-sky-500/15", text: "text-sky-400", order: 3 },
};

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
}

function findingsFor(repo: Repo): Finding[] {
  const h = hashStr(repo.full_name);
  const count = 2 + (h % 6);
  const picks: Finding[] = [];
  for (let i = 0; i < count; i++) {
    const p = FINDING_POOL[(h + i * 7 + i * i) % FINDING_POOL.length];
    picks.push({ ...p, id: `${repo.name}-${i}` });
  }
  return picks.sort((a, b) => SEV_STYLE[a.severity].order - SEV_STYLE[b.severity].order);
}

function Header() {
  return (
    <div className="flex items-center gap-3 px-6 py-4 border-b border-zinc-800">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
        <path d="M12 2L4 6v6c0 5 3.4 8.6 8 10 4.6-1.4 8-5 8-10V6l-8-4z" stroke="#e4e4e7" strokeWidth="1.6" />
        <circle cx="12" cy="12" r="3" fill="#e4e4e7" />
      </svg>
      <div>
        <div className="text-zinc-100 font-semibold text-lg leading-tight">Reposcan</div>
        <div className="text-zinc-500 text-xs">Select repositories to scan</div>
      </div>
    </div>
  );
}

function RepoRow({ repo, checked, onToggle }: { repo: Repo; checked: boolean; onToggle: () => void }) {
  return (
    <label className={`flex items-center gap-3 px-4 py-3 border-b border-zinc-800/60 cursor-pointer transition-colors ${checked ? "bg-indigo-500/10" : "hover:bg-zinc-800/40"}`}>
      <input type="checkbox" checked={checked} onChange={onToggle} className="h-4 w-4 accent-indigo-500" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <a href={repo.html_url} target="_blank" rel="noreferrer" className="text-zinc-100 text-sm font-medium truncate hover:underline">{repo.name}</a>
          {repo.private && <span className="text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/15 text-yellow-400">private</span>}
          {repo.fork && <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-700 text-zinc-300">fork</span>}
        </div>
        <div className="text-zinc-500 text-xs truncate">{repo.description || "No description"}</div>
      </div>
      <div className="hidden sm:flex items-center gap-1 text-xs text-zinc-400 shrink-0">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: LANG_COLORS[repo.language || ""] || "#8b8b8b" }} />
        {repo.language || "—"}
      </div>
      <span className="text-xs text-zinc-500 shrink-0">★ {repo.stargazers_count}</span>
    </label>
  );
}

function ScanProgress({ repos, onDone }: { repos: Repo[]; onDone: (map: Record<string, Finding[]>) => void }) {
  const [progress, setProgress] = useState(0);
  const [current, setCurrent] = useState(0);
  const scanners = ["SCA", "SAST", "Secrets", "Licenses", "IaC", "Malware"];

  useEffect(() => {
    const t = setInterval(() => {
      setProgress((p) => {
        const next = Math.min(100, p + 2 + Math.random() * 4);
        setCurrent(Math.min(repos.length, Math.floor((next / 100) * repos.length)));
        if (next >= 100) {
          clearInterval(t);
          const map: Record<string, Finding[]> = {};
          repos.forEach((r) => { map[r.name] = findingsFor(r); });
          setTimeout(() => onDone(map), 400);
        }
        return next;
      });
    }, 90);
    return () => clearInterval(t);
  }, [repos, onDone]);

  return (
    <div className="px-6 py-16 max-w-xl mx-auto text-center">
      <div className="text-zinc-100 text-lg font-medium mb-1">Scanning {repos.length} repositor{repos.length === 1 ? "y" : "ies"}</div>
      <div className="text-zinc-500 text-sm mb-8">{repos[current]?.name ?? ""}</div>
      <div className="h-2 rounded-full bg-zinc-800 overflow-hidden mb-3">
        <div className="h-full bg-indigo-500 rounded-full transition-all duration-150" style={{ width: `${progress}%` }} />
      </div>
      <div className="text-zinc-400 text-xs mb-10">{Math.round(progress)}%</div>
      <div className="flex flex-wrap justify-center gap-2">
        {scanners.map((s, i) => {
          const active = progress > (i / scanners.length) * 100;
          return (
            <span key={s} className={`text-xs px-3 py-1.5 rounded-full border ${active ? "border-indigo-500/50 text-indigo-300 bg-indigo-500/10" : "border-zinc-700 text-zinc-500"}`}>
              {active ? "✓ " : ""}{s}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Results({ map }: { map: Record<string, Finding[]> }) {
  const all = Object.entries(map).flatMap(([repo, fs]) => fs.map((f) => ({ ...f, repo })));
  const [sevFilter, setSevFilter] = useState<string>("all");
  const counts: Record<string, number> = { all: all.length, critical: 0, high: 0, medium: 0, low: 0 };
  all.forEach((f) => { counts[f.severity]++; });
  const shown = sevFilter === "all" ? all : all.filter((f) => f.severity === sevFilter);

  return (
    <div className="px-6 py-6 max-w-3xl mx-auto">
      <h2 className="text-zinc-100 text-lg font-semibold mb-4">Scan results</h2>
      <div className="flex flex-wrap gap-2 mb-6">
        {["all", "critical", "high", "medium", "low"].map((s) => (
          <button key={s} onClick={() => setSevFilter(s)}
            className={`text-xs px-3 py-1.5 rounded-full border capitalize transition-colors ${sevFilter === s ? "border-zinc-400 text-zinc-100 bg-zinc-800" : "border-zinc-700 text-zinc-400 hover:bg-zinc-800/50"}`}>
            {s} · {counts[s]}
          </button>
        ))}
      </div>
      {shown.length === 0 && <div className="text-zinc-500 text-sm py-8 text-center">No findings at this severity. 🎉</div>}
      <div className="space-y-2">
        {shown.map((f) => (
          <div key={f.id + f.repo} className="flex items-start gap-3 p-3 rounded-lg bg-zinc-900 border border-zinc-800">
            <span className={`text-[10px] uppercase px-2 py-0.5 rounded ${SEV_STYLE[f.severity].bg} ${SEV_STYLE[f.severity].text} mt-0.5 shrink-0`}>{f.severity}</span>
            <div className="min-w-0">
              <div className="text-zinc-100 text-sm">{f.title}</div>
              <div className="text-zinc-500 text-xs mt-0.5">
                <span className="text-zinc-400">{f.repo}</span> · {f.file} · {f.type}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  const [username, setUsername] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [repos, setRepos] = useState<Repo[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [phase, setPhase] = useState<"pick" | "scanning" | "results">("pick");
  const [resultMap, setResultMap] = useState<Record<string, Finding[]>>({});

  const loadRepos = useCallback(async (user: string) => {
    setLoading(true); setError(""); setRepos([]); setSelected(new Set()); setPhase("pick");
    try {
      const res = await fetch(`https://api.github.com/users/${encodeURIComponent(user)}/repos?per_page=100&sort=updated`);
      if (res.status === 404) throw new Error(`GitHub user "${user}" not found.`);
      if (res.status === 403) throw new Error("GitHub API rate limit reached (60/hour unauthenticated). Try again later.");
      if (!res.ok) throw new Error(`GitHub API error (${res.status}).`);
      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) throw new Error(`No public repositories found for "${user}".`);
      setRepos(data as Repo[]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally { setLoading(false); }
  }, []);

  const toggle = (name: string) => setSelected((s) => { const n = new Set(s); n.has(name) ? n.delete(name) : n.add(name); return n; });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-200 font-sans">
      <Header />
      {phase === "pick" && (
        <div className="max-w-2xl mx-auto px-6 py-10">
          <h1 className="text-2xl font-semibold text-zinc-50 mb-2">Connect your repositories</h1>
          <p className="text-zinc-500 text-sm mb-8">
            Enter a GitHub username to list public repositories, pick the ones to scan, and start.
            <span className="block mt-1 text-zinc-600">Uses GitHub's public API, read-only, no sign-in. A simulated scan engine produces demo findings.</span>
          </p>
          <form className="flex gap-2 mb-8" onSubmit={(e) => { e.preventDefault(); if (username.trim()) { setSubmitted(username.trim()); loadRepos(username.trim()); } }}>
            <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="GitHub username (e.g. torvalds)"
              className="flex-1 bg-zinc-900 border border-zinc-700 rounded-lg px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-indigo-500" />
            <button type="submit" disabled={loading || !username.trim()}
              className="px-5 py-2.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 text-white text-sm font-medium">
              {loading ? "Loading…" : "Load repos"}
            </button>
          </form>
          {error && <div className="mb-6 text-sm text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3">{error}</div>}
          {repos.length > 0 && (
            <>
              <div className="flex items-center justify-between mb-2 px-1">
                <div className="text-xs text-zinc-500">{repos.length} repositories · {selected.size} selected</div>
                <div className="flex gap-3 text-xs">
                  <button className="text-indigo-400 hover:text-indigo-300" onClick={() => setSelected(new Set(repos.map((r) => r.name)))}>Select all</button>
                  <button className="text-zinc-500 hover:text-zinc-300" onClick={() => setSelected(new Set())}>Clear</button>
                </div>
              </div>
              <div className="rounded-xl border border-zinc-800 overflow-hidden mb-6 bg-zinc-900/50">
                {repos.map((r) => <RepoRow key={r.id} repo={r} checked={selected.has(r.name)} onToggle={() => toggle(r.name)} />)}
              </div>
              <div className="flex items-center justify-between">
                <div className="text-xs text-zinc-600">Loaded for <span className="text-zinc-400">{submitted}</span></div>
                <button disabled={selected.size === 0}
                  onClick={() => setPhase("scanning")}
                  className="px-6 py-2.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 disabled:opacity-40 disabled:hover:bg-indigo-500 text-white text-sm font-medium">
                  Scan {selected.size || ""} repo{selected.size === 1 ? "" : "s"}
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {phase === "scanning" && (
        <ScanProgress repos={repos.filter((r) => selected.has(r.name))}
          onDone={(m) => { setResultMap(m); setPhase("results"); }} />
      )}
      {phase === "results" && <Results map={resultMap} />}
    </div>
  );
}
