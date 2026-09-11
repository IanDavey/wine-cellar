import { useCallback, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const THEME_KEY = "wine-cellar-theme";
const RECIPE_URL_PATTERN = /https?:\/\/[^\s<>"']+/i;

function mealHasRecipeUrl(text: string): boolean {
  return RECIPE_URL_PATTERN.test(text);
}

interface Wine {
  id: number;
  name: string;
  producer: string | null;
  varietal: string | null;
  region: string | null;
  vintage: number | null;
  quantity: number;
  fancy: boolean;
  pinned: boolean;
  created_at: string;
  enrichment_status: "pending" | "complete" | "failed";
  enrichment_summary?: string | null;
  enriched_at?: string | null;
  enrichment_error?: string | null;
  enrichment_sources?: { title: string; url: string }[] | null;
}

const DARK = {
  bg: "#1a0a0a",
  headerBg: "linear-gradient(180deg, #2d0a0a 0%, #1a0a0a 100%)",
  border: "#5a2020",
  navBg: "#200c0c",
  navBorder: "#3a1515",
  cardBg: "linear-gradient(135deg, #2a1010 0%, #1e0d0d 100%)",
  cardBorder: "#3a1515",
  text: "#e8d5b0",
  subtext: "#8b5050",
  accent: "#c0703a",
  muted: "#6b3a3a",
  label: "#8b4040",
  inputBg: "#2a1010",
  inputBorder: "#3a1515",
  qBtnBg: "#2d1010",
  qBtnBorder: "#5a2020",
  resultBg: "linear-gradient(135deg, #2a1010 0%, #1e0d0d 100%)",
  resultBorder: "#5a2020",
  resultText: "#d4b896",
  btnBg: "#8b2020",
  btnDisabled: "#3a1010",
  btnDisabledText: "#5a3030",
  scanBg: "linear-gradient(135deg, #2a1010 0%, #1e0d0d 100%)",
  scanBorder: "#5a2020",
  scanOverlay: "rgba(26,10,10,0.6)",
  scanText: "#6b3a3a",
  fancyOn: "#c0703a",
  fancyOff: "#3a1515",
  toggleKnob: "#e8d5b0",
};

const LIGHT = {
  bg: "#fdf8f2",
  headerBg: "linear-gradient(180deg, #fff5ec 0%, #fdf8f2 100%)",
  border: "#e8c9a0",
  navBg: "#fff9f3",
  navBorder: "#f0dcc0",
  cardBg: "linear-gradient(135deg, #fff9f3 0%, #fef4ea 100%)",
  cardBorder: "#edd9b8",
  text: "#3a1a08",
  subtext: "#9a6040",
  accent: "#b05820",
  muted: "#c08060",
  label: "#a06040",
  inputBg: "#fff9f3",
  inputBorder: "#e0c8a8",
  qBtnBg: "#fff0e0",
  qBtnBorder: "#e0b880",
  resultBg: "linear-gradient(135deg, #fff9f3 0%, #fef4ea 100%)",
  resultBorder: "#e8c9a0",
  resultText: "#5a2a10",
  btnBg: "#a03020",
  btnDisabled: "#e8d8c8",
  btnDisabledText: "#b89878",
  scanBg: "linear-gradient(135deg, #fff9f3 0%, #fef4ea 100%)",
  scanBorder: "#e0c8a8",
  scanOverlay: "rgba(253,248,242,0.75)",
  scanText: "#b08060",
  fancyOn: "#b05820",
  fancyOff: "#e0cdb0",
  toggleKnob: "#ffffff",
};

type Theme = typeof DARK;

function MarkdownContent({
  content,
  theme: t,
  fontSize = 14,
}: {
  content: string;
  theme: Theme;
  fontSize?: number;
}) {
  const base = {
    fontSize,
    lineHeight: 1.8,
    color: t.resultText,
  } as const;

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        p: ({ children }) => (
          <p style={{ ...base, margin: "0 0 0.75em" }}>{children}</p>
        ),
        strong: ({ children }) => (
          <strong style={{ color: t.text, fontWeight: 600 }}>{children}</strong>
        ),
        em: ({ children }) => <em>{children}</em>,
        ul: ({ children }) => (
          <ul style={{ ...base, margin: "0 0 0.75em", paddingLeft: "1.25em" }}>
            {children}
          </ul>
        ),
        ol: ({ children }) => (
          <ol style={{ ...base, margin: "0 0 0.75em", paddingLeft: "1.25em" }}>
            {children}
          </ol>
        ),
        li: ({ children }) => (
          <li style={{ marginBottom: "0.35em" }}>{children}</li>
        ),
        h1: ({ children }) => (
          <h1
            style={{
              ...base,
              fontSize: fontSize + 4,
              color: t.accent,
              fontWeight: "normal",
              margin: "0 0 0.5em",
            }}
          >
            {children}
          </h1>
        ),
        h2: ({ children }) => (
          <h2
            style={{
              ...base,
              fontSize: fontSize + 2,
              color: t.accent,
              fontWeight: "normal",
              margin: "0 0 0.5em",
            }}
          >
            {children}
          </h2>
        ),
        h3: ({ children }) => (
          <h3
            style={{
              ...base,
              fontSize: fontSize + 1,
              color: t.text,
              fontWeight: 600,
              margin: "0 0 0.4em",
            }}
          >
            {children}
          </h3>
        ),
        a: ({ href, children }) => (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: t.accent }}
          >
            {children}
          </a>
        ),
        blockquote: ({ children }) => (
          <blockquote
            style={{
              ...base,
              margin: "0 0 0.75em",
              paddingLeft: "1em",
              borderLeft: `3px solid ${t.resultBorder}`,
              color: t.subtext,
            }}
          >
            {children}
          </blockquote>
        ),
        code: ({ children }) => (
          <code
            style={{
              fontFamily: "monospace",
              fontSize: fontSize - 1,
              background: t.inputBg,
              padding: "0.1em 0.35em",
              borderRadius: 3,
            }}
          >
            {children}
          </code>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  );
}

function Toggle({
  on,
  onChange,
  theme: t,
  title,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  theme: Theme;
  title?: string;
}) {
  return (
    <div
      title={title}
      onClick={() => onChange(!on)}
      style={{
        width: 44,
        height: 24,
        borderRadius: 12,
        cursor: "pointer",
        background: on ? t.fancyOn : t.fancyOff,
        position: "relative",
        transition: "background 0.25s",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 3,
          left: on ? 23 : 3,
          width: 18,
          height: 18,
          borderRadius: 9,
          background: t.toggleKnob,
          transition: "left 0.25s",
          boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
        }}
      />
    </div>
  );
}

interface WineForm {
  name: string;
  producer: string;
  varietal: string;
  region: string;
  vintage: string;
  quantity: number;
  fancy: boolean;
}

const emptyForm: WineForm = {
  name: "",
  producer: "",
  varietal: "",
  region: "",
  vintage: "",
  quantity: 1,
  fancy: false,
};

function WineCellar() {
  const [wines, setWines] = useState<Wine[]>([]);
  const [darkMode, setDarkMode] = useState(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });
  const [view, setView] = useState("cellar");
  const [form, setForm] = useState<WineForm>({ ...emptyForm });
  const [meal, setMeal] = useState("");
  const [everydayOnly, setEverydayOnly] = useState(true);
  const [pairingResult, setPairingResult] = useState("");
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanPreview, setScanPreview] = useState<string | null>(null);
  const [scanText, setScanText] = useState("");
  const [expandedProfiles, setExpandedProfiles] = useState<Set<number>>(
    new Set()
  );
  const [enrichingAll, setEnrichingAll] = useState(false);

  const t = darkMode ? DARK : LIGHT;

  // Persist theme preference
  useEffect(() => {
    localStorage.setItem(THEME_KEY, JSON.stringify(darkMode));
  }, [darkMode]);

  // Fetch wines from API
  const fetchWines = useCallback(async () => {
    try {
      const res = await fetch("/api/wines");
      if (res.ok) setWines(await res.json());
    } catch {
      /* network error — keep stale list */
    }
  }, []);

  useEffect(() => {
    fetchWines();
  }, [fetchWines]);

  const hasPendingEnrichment = wines.some(
    (w) => w.enrichment_status === "pending"
  );

  useEffect(() => {
    if (!hasPendingEnrichment) return;
    const interval = setInterval(fetchWines, 3000);
    return () => clearInterval(interval);
  }, [hasPendingEnrichment, fetchWines]);

  // ---- CRUD helpers ----

  const updateQty = async (id: number, delta: number) => {
    const wine = wines.find((w) => w.id === id);
    if (!wine) return;
    const newQty = wine.quantity + delta;
    if (newQty < 0 || (newQty === 0 && wine.quantity === 0)) return;
    if (newQty <= 0) {
      if (wine.pinned) {
        await fetch(`/api/wines/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ quantity: 0 }),
        });
      } else {
        await fetch(`/api/wines/${id}`, { method: "DELETE" });
      }
    } else {
      await fetch(`/api/wines/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quantity: newQty }),
      });
    }
    fetchWines();
  };

  const toggleFancy = async (id: number) => {
    const wine = wines.find((w) => w.id === id);
    if (!wine) return;
    await fetch(`/api/wines/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fancy: !wine.fancy }),
    });
    fetchWines();
  };

  const togglePinned = async (id: number) => {
    const wine = wines.find((w) => w.id === id);
    if (!wine) return;
    await fetch(`/api/wines/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pinned: !wine.pinned }),
    });
    fetchWines();
  };

  const removeWine = async (id: number) => {
    const wine = wines.find((w) => w.id === id);
    if (!wine || wine.pinned) return;
    await fetch(`/api/wines/${id}`, { method: "DELETE" });
    fetchWines();
  };

  const retryEnrichment = async (id: number) => {
    await fetch(`/api/wines/${id}/enrich`, { method: "POST" });
    fetchWines();
  };

  const enrichAll = async () => {
    setEnrichingAll(true);
    try {
      await fetch("/api/wines/enrich-all", { method: "POST" });
      fetchWines();
    } finally {
      setEnrichingAll(false);
    }
  };

  const toggleProfile = (id: number) => {
    setExpandedProfiles((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // ---- Add wine (manual) ----

  const addWine = async () => {
    if (!form.name.trim()) return;
    await fetch("/api/wines", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        producer: form.producer || null,
        varietal: form.varietal || null,
        region: form.region || null,
        vintage: form.vintage ? parseInt(form.vintage) : null,
        quantity: parseInt(String(form.quantity)) || 1,
        fancy: form.fancy,
      }),
    });
    setForm({ ...emptyForm });
    setScanPreview(null);
    fetchWines();
    setView("cellar");
  };

  // ---- Scan label ----

  const scanLabel = async (file: File | undefined) => {
    if (!file) return;
    setScanning(true);
    setScanText("");
    setForm({ ...emptyForm });

    const reader = new FileReader();
    reader.onload = async (e) => {
      const dataUrl = e.target?.result as string;
      setScanPreview(dataUrl);
      const base64 = dataUrl.split(",")[1];
      try {
        const res = await fetch("/api/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            image_base64: base64,
            media_type: file.type || "image/jpeg",
          }),
        });
        const data = await res.json();
        setScanText(data.text || "");
      } catch {
        alert("Couldn't read the label. Please fill in details manually.");
      }
      setScanning(false);
    };
    reader.readAsDataURL(file);
  };

  // ---- Add from scan text ----

  const addFromScanText = async () => {
    const lines = scanText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const newWines = lines.map((line) => {
      const [name, producer, varietal, region, vintageStr] = line
        .split("|")
        .map((s) => s?.trim());
      const v =
        vintageStr && vintageStr !== "NV" ? parseInt(vintageStr) : null;
      return {
        name: name || "Unknown",
        producer: producer || null,
        varietal: varietal || null,
        region: region || null,
        vintage: isNaN(v as number) ? null : v,
        quantity: 1,
        fancy: form.fancy,
      };
    });
    await fetch("/api/wines", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newWines),
    });
    setScanPreview(null);
    setScanText("");
    setForm((f) => ({ ...f, fancy: false }));
    fetchWines();
    setView("cellar");
  };

  // ---- Pairing (SSE stream) ----

  const getPairing = async () => {
    if (!meal.trim() || loading) return;
    setLoading(true);
    setPairingResult("");
    try {
      const res = await fetch("/api/pairing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meal, everyday_only: everydayOnly }),
      });
      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      let result = "";
      if (reader) {
        let buffer = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() || "";
          for (const part of parts) {
            for (const line of part.split("\n")) {
              if (!line.startsWith("data: ")) continue;
              const data = line.slice(6);
              if (data === "[DONE]") break;
              try {
                result += JSON.parse(data);
              } catch {
                result += data;
              }
              setPairingResult(result);
            }
          }
        }
      }
    } catch {
      setPairingResult("Error reaching the sommelier. Please try again.");
    }
    setLoading(false);
  };

  // ---- Derived ----

  const totalBottles = wines.reduce((s, w) => s + w.quantity, 0);
  const needsEnrichment = wines.some(
    (w) =>
      w.enrichment_status === "pending" || w.enrichment_status === "failed"
  );

  // ---- Styles ----

  const inp: React.CSSProperties = {
    background: t.inputBg,
    border: `1px solid ${t.inputBorder}`,
    borderRadius: 4,
    padding: "10px 14px",
    color: t.text,
    fontSize: 14,
    fontFamily: "Georgia, serif",
    width: "100%",
    outline: "none",
    boxSizing: "border-box",
  };

  const qBtnStyle: React.CSSProperties = {
    width: 28,
    height: 28,
    background: t.qBtnBg,
    border: `1px solid ${t.qBtnBorder}`,
    color: t.accent,
    cursor: "pointer",
    borderRadius: 4,
    fontSize: 16,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };

  const lbl: React.CSSProperties = {
    display: "block",
    fontSize: 11,
    letterSpacing: 2,
    color: t.label,
    textTransform: "uppercase",
    marginBottom: 6,
  };

  const canSubmit = scanText ? scanText.trim() : form.name.trim();

  return (
    <div
      style={{
        minHeight: "100vh",
        background: t.bg,
        fontFamily: "'Georgia', 'Times New Roman', serif",
        color: t.text,
      }}
    >
      {/* Header */}
      <div
        style={{
          background: t.headerBg,
          borderBottom: `1px solid ${t.border}`,
          padding: "20px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div>
          <div
            style={{
              fontSize: 11,
              letterSpacing: 4,
              color: t.label,
              textTransform: "uppercase",
              marginBottom: 4,
            }}
          >
            Personal
          </div>
          <h1
            style={{
              margin: 0,
              fontSize: 26,
              fontWeight: "normal",
              color: t.text,
              letterSpacing: 1,
            }}
          >
            Wine Cellar
          </h1>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ textAlign: "right" }}>
            <div
              style={{ fontSize: 22, color: t.accent, fontWeight: "bold" }}
            >
              {totalBottles}
            </div>
            <div
              style={{
                fontSize: 11,
                letterSpacing: 2,
                color: t.label,
                textTransform: "uppercase",
              }}
            >
              Bottles
            </div>
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 3,
            }}
          >
            <div style={{ fontSize: 14 }}>{darkMode ? "\u{1F319}" : "\u2600\uFE0F"}</div>
            <Toggle on={darkMode} onChange={setDarkMode} theme={t} />
          </div>
        </div>
      </div>

      {/* Nav */}
      <div
        style={{
          display: "flex",
          borderBottom: `1px solid ${t.navBorder}`,
          background: t.navBg,
        }}
      >
        {(
          [
            ["cellar", "My Cellar"],
            ["add", "+ Add Wine"],
            ["pairing", "Pairing"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            onClick={() => {
              setView(v);
              setPairingResult("");
            }}
            style={{
              padding: "12px 20px",
              background: "none",
              border: "none",
              borderBottom:
                view === v
                  ? `2px solid ${t.accent}`
                  : "2px solid transparent",
              color: view === v ? t.text : t.muted,
              cursor: "pointer",
              fontSize: 13,
              letterSpacing: 1,
              fontFamily: "inherit",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div style={{ padding: "20px 24px", maxWidth: 680, margin: "0 auto" }}>
        {/* CELLAR */}
        {view === "cellar" && (
          <div>
            {wines.length > 0 && needsEnrichment && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  marginBottom: 12,
                }}
              >
                <button
                  onClick={enrichAll}
                  disabled={enrichingAll}
                  style={{
                    background: "none",
                    border: `1px solid ${t.border}`,
                    color: t.accent,
                    padding: "6px 14px",
                    fontSize: 11,
                    letterSpacing: 1,
                    textTransform: "uppercase",
                    cursor: enrichingAll ? "default" : "pointer",
                    borderRadius: 4,
                    fontFamily: "inherit",
                    opacity: enrichingAll ? 0.6 : 1,
                  }}
                >
                  {enrichingAll ? "Queuing…" : "Refresh all wine info"}
                </button>
              </div>
            )}
            {wines.length === 0 && (
              <div
                style={{
                  textAlign: "center",
                  color: t.muted,
                  padding: "60px 0",
                  fontSize: 15,
                }}
              >
                Your cellar is empty. Add some bottles!
              </div>
            )}
            {wines.map((wine) => (
              <div
                key={wine.id}
                style={{
                  background: t.cardBg,
                  border: `1px solid ${t.cardBorder}`,
                  borderRadius: 6,
                  padding: "14px 16px",
                  marginBottom: 8,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 14,
                      color: t.text,
                      marginBottom: 3,
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      flexWrap: "wrap",
                    }}
                  >
                    {wine.name}
                    {wine.vintage && (
                      <span style={{ color: t.accent, fontSize: 12 }}>
                        {wine.vintage}
                      </span>
                    )}
                    {wine.fancy && (
                      <span
                        style={{
                          fontSize: 10,
                          background: t.fancyOn,
                          color: "#fff",
                          borderRadius: 10,
                          padding: "1px 7px",
                          letterSpacing: 0.5,
                        }}
                      >
                        Fancy
                      </span>
                    )}
                    {wine.pinned && (
                      <span
                        style={{
                          fontSize: 10,
                          background: t.fancyOn,
                          color: "#fff",
                          borderRadius: 10,
                          padding: "1px 7px",
                          letterSpacing: 0.5,
                        }}
                      >
                        Pinned
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: t.subtext }}>
                    {[wine.varietal, wine.region].filter(Boolean).join(" · ")}
                  </div>
                  {wine.enrichment_status === "pending" && (
                    <div
                      style={{
                        fontSize: 11,
                        color: t.muted,
                        marginTop: 4,
                        fontStyle: "italic",
                      }}
                    >
                      Researching…
                    </div>
                  )}
                  {wine.enrichment_status === "failed" && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        marginTop: 4,
                      }}
                    >
                      <span style={{ fontSize: 11, color: t.muted }}>
                        Info unavailable
                      </span>
                      <button
                        onClick={() => retryEnrichment(wine.id)}
                        style={{
                          background: "none",
                          border: `1px solid ${t.border}`,
                          color: t.accent,
                          padding: "2px 8px",
                          fontSize: 10,
                          letterSpacing: 0.5,
                          cursor: "pointer",
                          borderRadius: 3,
                          fontFamily: "inherit",
                        }}
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {wine.enrichment_status === "complete" &&
                    wine.enrichment_summary && (
                      <div style={{ marginTop: 4 }}>
                        <button
                          onClick={() => toggleProfile(wine.id)}
                          style={{
                            background: "none",
                            border: "none",
                            color: t.accent,
                            padding: 0,
                            fontSize: 11,
                            cursor: "pointer",
                            fontFamily: "inherit",
                          }}
                        >
                          {expandedProfiles.has(wine.id)
                            ? "Hide profile"
                            : "Show profile"}
                        </button>
                        {expandedProfiles.has(wine.id) && (
                          <div
                            style={{
                              fontSize: 11,
                              color: t.subtext,
                              marginTop: 4,
                              lineHeight: 1.5,
                            }}
                          >
                            {wine.enrichment_summary}
                            {wine.enrichment_sources &&
                              wine.enrichment_sources.length > 0 && (
                                <div style={{ marginTop: 8 }}>
                                  <div
                                    style={{
                                      fontSize: 10,
                                      letterSpacing: 1,
                                      color: t.muted,
                                      textTransform: "uppercase",
                                      marginBottom: 4,
                                    }}
                                  >
                                    Sources
                                  </div>
                                  {wine.enrichment_sources.map((source) => (
                                    <div key={source.url}>
                                      <a
                                        href={source.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{ color: t.accent }}
                                      >
                                        {source.title}
                                      </a>
                                    </div>
                                  ))}
                                </div>
                              )}
                          </div>
                        )}
                      </div>
                    )}
                </div>
                <Toggle
                  on={!!wine.fancy}
                  onChange={() => toggleFancy(wine.id)}
                  theme={t}
                  title="Fancy"
                />
                <div
                  style={{ display: "flex", alignItems: "center", gap: 6 }}
                >
                  <button
                    onClick={() => updateQty(wine.id, -1)}
                    disabled={wine.quantity <= 0}
                    style={{
                      ...qBtnStyle,
                      opacity: wine.quantity <= 0 ? 0.4 : 1,
                      cursor: wine.quantity <= 0 ? "default" : "pointer",
                    }}
                  >
                    -
                  </button>
                  <span
                    style={{
                      minWidth: 22,
                      textAlign: "center",
                      fontSize: 15,
                    }}
                  >
                    {wine.quantity}
                  </span>
                  <button
                    onClick={() => updateQty(wine.id, 1)}
                    style={qBtnStyle}
                  >
                    +
                  </button>
                </div>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 2,
                  }}
                >
                  <button
                    onClick={() => togglePinned(wine.id)}
                    title={wine.pinned ? "Unpin" : "Pin"}
                    aria-label={wine.pinned ? "Unpin" : "Pin"}
                    aria-pressed={!!wine.pinned}
                    style={{
                      background: "none",
                      border: "none",
                      color: wine.pinned ? t.accent : t.muted,
                      cursor: "pointer",
                      padding: "0 2px",
                      display: "flex",
                      alignItems: "center",
                      opacity: wine.pinned ? 1 : 0.55,
                    }}
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill={wine.pinned ? "currentColor" : "none"}
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 17v5" />
                      <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
                    </svg>
                  </button>
                  <button
                    onClick={() => removeWine(wine.id)}
                    title={
                      wine.pinned ? "Unpin before deleting" : "Delete"
                    }
                    style={{
                      background: "none",
                      border: "none",
                      color: t.muted,
                      cursor: wine.pinned ? "default" : "pointer",
                      fontSize: 15,
                      padding: "0 2px",
                      opacity: wine.pinned ? 0.35 : 1,
                    }}
                  >
                    ✕
                  </button>
                </div>
              </div>
            ))}
            {(wines.some((w) => w.fancy) || wines.some((w) => w.pinned)) && (
              <div
                style={{
                  marginTop: 10,
                  fontSize: 12,
                  color: t.subtext,
                  textAlign: "center",
                }}
              >
                {wines.some((w) => w.fancy) && (
                  <div>
                    Toggle to mark bottles as fancy — they'll be excluded from
                    everyday pairing
                  </div>
                )}
                {wines.some((w) => w.pinned) && (
                  <div style={{ marginTop: wines.some((w) => w.fancy) ? 4 : 0 }}>
                    Pin keeps a wine at 0 when empty and blocks delete until
                    unpinned
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ADD WINE */}
        {view === "add" && (
          <div style={{ maxWidth: 460 }}>
            <h2
              style={{
                fontSize: 17,
                fontWeight: "normal",
                color: t.accent,
                marginTop: 0,
                marginBottom: 18,
                letterSpacing: 1,
              }}
            >
              Add a Bottle
            </h2>

            {/* Camera / upload */}
            <label
              style={{
                display: "block",
                cursor: "pointer",
                background: t.scanBg,
                border: `2px dashed ${t.scanBorder}`,
                borderRadius: 8,
                padding: scanPreview ? "0" : "24px 20px",
                textAlign: "center",
                marginBottom: 14,
                overflow: "hidden",
                position: "relative",
              }}
            >
              <input
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: "none" }}
                onChange={(e) => scanLabel(e.target.files?.[0])}
              />
              {scanPreview ? (
                <div style={{ position: "relative" }}>
                  <img
                    src={scanPreview}
                    alt="Wine label"
                    style={{
                      width: "100%",
                      maxHeight: 160,
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: t.scanOverlay,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 13,
                      color: t.text,
                      letterSpacing: 1,
                    }}
                  >
                    {scanning ? "Reading labels..." : "Tap to scan again"}
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ fontSize: 28, marginBottom: 6 }}>
                    &#128247;
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      color: t.accent,
                      marginBottom: 3,
                    }}
                  >
                    {scanning
                      ? "Reading labels..."
                      : "Scan Labels with Camera"}
                  </div>
                  <div style={{ fontSize: 12, color: t.scanText }}>
                    One bottle or many — AI detects them all
                  </div>
                </>
              )}
            </label>

            {scanning && (
              <div
                style={{
                  textAlign: "center",
                  color: t.label,
                  fontSize: 13,
                  marginBottom: 14,
                  letterSpacing: 1,
                }}
              >
                Identifying wines...
              </div>
            )}

            {/* Editable scan result */}
            {scanText !== "" && !scanning && (
              <div style={{ marginBottom: 18 }}>
                <label style={lbl}>Detected wines — edit if needed</label>
                <div
                  style={{
                    fontSize: 11,
                    color: t.subtext,
                    marginBottom: 6,
                  }}
                >
                  One wine per line: Name | Producer | Varietal | Region |
                  Vintage
                </div>
                <textarea
                  value={scanText}
                  onChange={(e) => setScanText(e.target.value)}
                  rows={Math.max(3, scanText.split("\n").length + 1)}
                  style={{
                    ...inp,
                    resize: "vertical",
                    lineHeight: 1.8,
                    fontFamily: "monospace",
                    fontSize: 12,
                  }}
                />
              </div>
            )}

            {/* Manual entry — shown when no scan yet */}
            {!scanText && !scanning && (
              <>
                <div
                  style={{
                    textAlign: "center",
                    color: t.muted,
                    fontSize: 12,
                    margin: "4px 0 14px",
                    letterSpacing: 1,
                  }}
                >
                  — or enter manually —
                </div>
                {(
                  [
                    ["name", "Wine Name *", "e.g. Opus One"],
                    ["producer", "Producer", "e.g. Mondavi"],
                    ["varietal", "Varietal", "e.g. Cabernet Sauvignon"],
                    ["region", "Region", "e.g. Napa Valley"],
                  ] as const
                ).map(([field, label, placeholder]) => (
                  <div key={field} style={{ marginBottom: 14 }}>
                    <label style={lbl}>{label}</label>
                    <input
                      value={form[field]}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, [field]: e.target.value }))
                      }
                      placeholder={placeholder}
                      style={inp}
                    />
                  </div>
                ))}
                <div
                  style={{ display: "flex", gap: 14, marginBottom: 18 }}
                >
                  <div style={{ flex: 1 }}>
                    <label style={lbl}>Vintage</label>
                    <input
                      type="number"
                      value={form.vintage}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, vintage: e.target.value }))
                      }
                      placeholder="2022"
                      style={inp}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={lbl}>Quantity</label>
                    <input
                      type="number"
                      min="1"
                      value={form.quantity}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          quantity: parseInt(e.target.value) || 1,
                        }))
                      }
                      style={inp}
                    />
                  </div>
                </div>
              </>
            )}

            {/* Fancy toggle — always visible */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: t.cardBg,
                border: `1px solid ${t.cardBorder}`,
                borderRadius: 6,
                padding: "12px 16px",
                marginBottom: 20,
              }}
            >
              <div>
                <div
                  style={{ fontSize: 13, color: t.text, marginBottom: 2 }}
                >
                  Mark as Fancy
                </div>
                <div style={{ fontSize: 11, color: t.subtext }}>
                  Exclude from everyday dinner suggestions
                </div>
              </div>
              <Toggle
                on={form.fancy}
                onChange={(v) => setForm((f) => ({ ...f, fancy: v }))}
                theme={t}
              />
            </div>

            <button
              onClick={scanText ? addFromScanText : addWine}
              disabled={!canSubmit}
              style={{
                background: canSubmit ? t.btnBg : t.btnDisabled,
                border: "none",
                color: canSubmit ? "#fff" : t.btnDisabledText,
                padding: "11px 28px",
                fontSize: 12,
                letterSpacing: 2,
                textTransform: "uppercase",
                cursor: canSubmit ? "pointer" : "default",
                borderRadius: 4,
                fontFamily: "inherit",
              }}
            >
              {scanText
                ? `Add ${scanText.trim().split("\n").filter(Boolean).length} Wine${scanText.trim().split("\n").filter(Boolean).length !== 1 ? "s" : ""} to Cellar`
                : "Add to Cellar"}
            </button>
          </div>
        )}

        {/* PAIRING */}
        {view === "pairing" && (
          <div>
            <h2
              style={{
                fontSize: 17,
                fontWeight: "normal",
                color: t.accent,
                marginTop: 0,
                marginBottom: 8,
                letterSpacing: 1,
              }}
            >
              What's for dinner?
            </h2>
            <p
              style={{
                fontSize: 13,
                color: t.muted,
                marginBottom: 16,
                lineHeight: 1.6,
              }}
            >
              Describe your meal or paste a recipe link — I'll read the recipe
              and recommend the best bottle from your cellar.
            </p>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                background: t.cardBg,
                border: `1px solid ${t.cardBorder}`,
                borderRadius: 6,
                padding: "12px 16px",
                marginBottom: 16,
              }}
            >
              <div>
                <div
                  style={{ fontSize: 13, color: t.text, marginBottom: 2 }}
                >
                  Everyday dinner
                </div>
                <div style={{ fontSize: 11, color: t.subtext }}>
                  Skip fancy bottles for tonight
                </div>
              </div>
              <Toggle
                on={everydayOnly}
                onChange={setEverydayOnly}
                theme={t}
              />
            </div>

            <textarea
              value={meal}
              onChange={(e) => setMeal(e.target.value)}
              placeholder="e.g. Spaghetti and turkey meatballs… or paste a recipe URL"
              rows={3}
              style={{ ...inp, resize: "vertical", lineHeight: 1.6 }}
            />
            {mealHasRecipeUrl(meal) && (
              <p
                style={{
                  fontSize: 11,
                  color: t.subtext,
                  marginTop: 6,
                  marginBottom: 0,
                  lineHeight: 1.5,
                }}
              >
                Recipe link detected — I'll read it before recommending.
              </p>
            )}
            <button
              onClick={getPairing}
              disabled={loading || !meal.trim()}
              style={{
                background:
                  loading || !meal.trim() ? t.btnDisabled : t.btnBg,
                border: "none",
                color:
                  loading || !meal.trim() ? t.btnDisabledText : "#fff",
                padding: "11px 28px",
                fontSize: 12,
                letterSpacing: 2,
                textTransform: "uppercase",
                cursor:
                  loading || !meal.trim() ? "default" : "pointer",
                borderRadius: 4,
                fontFamily: "inherit",
                marginTop: 10,
              }}
            >
              {loading ? "Consulting the sommelier..." : "Get Pairing"}
            </button>

            {pairingResult && (
              <div
                style={{
                  marginTop: 24,
                  background: t.resultBg,
                  border: `1px solid ${t.resultBorder}`,
                  borderRadius: 6,
                  padding: "18px 20px",
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    letterSpacing: 3,
                    color: t.label,
                    textTransform: "uppercase",
                    marginBottom: 10,
                  }}
                >
                  Sommelier's Recommendation
                </div>
                <MarkdownContent content={pairingResult} theme={t} />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default WineCellar;
