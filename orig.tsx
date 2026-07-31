import { useState, useEffect } from "react";

const STORAGE_KEY = "wine-cellar-inventory";
const THEME_KEY = "wine-cellar-theme";

const initialWines = [
  { id: 10, name: "Kirkland Signature Asolo Prosecco Superiore", producer: "Kirkland Signature", varietal: "Glera", region: "Asolo, Italy", vintage: null, quantity: 1, fancy: false },
  { id: 11, name: "Fess Parker Chardonnay", producer: "Fess Parker", varietal: "Chardonnay", region: "Santa Barbara County", vintage: 2024, quantity: 1, fancy: false },
  { id: 12, name: "Lafage Miraflors Rosé", producer: "Domaine Lafage", varietal: "Grenache/Roussanne", region: "Roussillon, France", vintage: null, quantity: 1, fancy: false },
  { id: 13, name: "Comté de la Chevallière Sancerre Rosé", producer: "Comté de la Chevallière", varietal: "Pinot Noir", region: "Sancerre, Loire Valley", vintage: null, quantity: 1, fancy: false },

  { id: 1, name: "Justice Pinot Noir", producer: "Justice", varietal: "Pinot Noir", region: "Sonoma Coast", vintage: null, quantity: 1, fancy: false },
  { id: 2, name: "Castillo de Logroño Rioja", producer: "Luis Gurpegui Muga", varietal: "Tempranillo", region: "Rioja, Spain", vintage: 2019, quantity: 1, fancy: false },
  { id: 3, name: "F. Stephen Millier Black Label Cab", producer: "F. Stephen Millier", varietal: "Cabernet Sauvignon", region: "California", vintage: 2023, quantity: 1, fancy: false },
  { id: 4, name: "F. Stephen Millier Black Label Cab", producer: "F. Stephen Millier", varietal: "Cabernet Sauvignon", region: "California", vintage: 2024, quantity: 6, fancy: false },
  { id: 5, name: "Method Cabernet Sauvignon", producer: "Method", varietal: "Cabernet Sauvignon", region: "California", vintage: 2022, quantity: 1, fancy: false },
];

const DARK = {
  bg: "#1a0a0a", headerBg: "linear-gradient(180deg, #2d0a0a 0%, #1a0a0a 100%)",
  border: "#5a2020", navBg: "#200c0c", navBorder: "#3a1515",
  cardBg: "linear-gradient(135deg, #2a1010 0%, #1e0d0d 100%)", cardBorder: "#3a1515",
  text: "#e8d5b0", subtext: "#8b5050", accent: "#c0703a", muted: "#6b3a3a",
  label: "#8b4040", inputBg: "#2a1010", inputBorder: "#3a1515",
  qBtnBg: "#2d1010", qBtnBorder: "#5a2020", resultBg: "linear-gradient(135deg, #2a1010 0%, #1e0d0d 100%)",
  resultBorder: "#5a2020", resultText: "#d4b896", btnBg: "#8b2020", btnDisabled: "#3a1010",
  btnDisabledText: "#5a3030", scanBg: "linear-gradient(135deg, #2a1010 0%, #1e0d0d 100%)",
  scanBorder: "#5a2020", scanOverlay: "rgba(26,10,10,0.6)", scanText: "#6b3a3a",
  fancyOn: "#c0703a", fancyOff: "#3a1515", toggleKnob: "#e8d5b0",
};

const LIGHT = {
  bg: "#fdf8f2", headerBg: "linear-gradient(180deg, #fff5ec 0%, #fdf8f2 100%)",
  border: "#e8c9a0", navBg: "#fff9f3", navBorder: "#f0dcc0",
  cardBg: "linear-gradient(135deg, #fff9f3 0%, #fef4ea 100%)", cardBorder: "#edd9b8",
  text: "#3a1a08", subtext: "#9a6040", accent: "#b05820", muted: "#c08060",
  label: "#a06040", inputBg: "#fff9f3", inputBorder: "#e0c8a8",
  qBtnBg: "#fff0e0", qBtnBorder: "#e0b880", resultBg: "linear-gradient(135deg, #fff9f3 0%, #fef4ea 100%)",
  resultBorder: "#e8c9a0", resultText: "#5a2a10", btnBg: "#a03020", btnDisabled: "#e8d8c8",
  btnDisabledText: "#b89878", scanBg: "linear-gradient(135deg, #fff9f3 0%, #fef4ea 100%)",
  scanBorder: "#e0c8a8", scanOverlay: "rgba(253,248,242,0.75)", scanText: "#b08060",
  fancyOn: "#b05820", fancyOff: "#e0cdb0", toggleKnob: "#ffffff",
};

function Toggle({ on, onChange, theme: t }) {
  return (
    <div onClick={() => onChange(!on)} style={{
      width: 44, height: 24, borderRadius: 12, cursor: "pointer",
      background: on ? t.fancyOn : t.fancyOff,
      position: "relative", transition: "background 0.25s", flexShrink: 0,
    }}>
      <div style={{
        position: "absolute", top: 3, left: on ? 23 : 3,
        width: 18, height: 18, borderRadius: 9,
        background: t.toggleKnob,
        transition: "left 0.25s",
        boxShadow: "0 1px 3px rgba(0,0,0,0.3)",
      }} />
    </div>
  );
}

function WineCellar() {
  const [wines, setWines] = useState(initialWines);
  const [darkMode, setDarkMode] = useState(true);
  const [view, setView] = useState("cellar");
  const [form, setForm] = useState({ name: "", producer: "", varietal: "", region: "", vintage: "", quantity: 1, fancy: false });
  const [meal, setMeal] = useState("");
  const [everydayOnly, setEverydayOnly] = useState(false);
  const [pairingResult, setPairingResult] = useState("");
  const [loading, setLoading] = useState(false);
  const [nextId, setNextId] = useState(100);
  const [scanning, setScanning] = useState(false);
  const [scanPreview, setScanPreview] = useState(null);
  const [scanText, setScanText] = useState("");

  const t = darkMode ? DARK : LIGHT;

  // Load from persistent storage on mount
  useEffect(() => {
    if (window.storage) {
      window.storage.get("wine-cellar-v2").then(r => {
        if (r?.value) {
          const d = JSON.parse(r.value);
          if (d.wines) setWines(d.wines);
          if (typeof d.darkMode === "boolean") setDarkMode(d.darkMode);
        }
      }).catch(() => {});
    }
  }, []);

  // Save to persistent storage on change
  useEffect(() => {
    if (window.storage) {
      window.storage.set("wine-cellar-v2", JSON.stringify({ wines, darkMode })).catch(() => {});
    }
  }, [wines, darkMode]);

  const addWine = () => {
    if (!form.name.trim()) return;
    setWines(prev => [...prev, {
      id: nextId, name: form.name, producer: form.producer,
      varietal: form.varietal, region: form.region,
      vintage: form.vintage ? parseInt(form.vintage) : null,
      quantity: parseInt(form.quantity) || 1,
      fancy: form.fancy,
    }]);
    setNextId(n => n + 1);
    setForm({ name: "", producer: "", varietal: "", region: "", vintage: "", quantity: 1, fancy: false });
    setScanPreview(null);
    setView("cellar");
  };

  const updateQty = (id, delta) => setWines(prev =>
    prev.map(w => w.id === id ? { ...w, quantity: Math.max(0, w.quantity + delta) } : w).filter(w => w.quantity > 0)
  );
  const toggleFancy = (id) => setWines(prev => prev.map(w => w.id === id ? { ...w, fancy: !w.fancy } : w));
  const removeWine = (id) => setWines(prev => prev.filter(w => w.id !== id));

  const scanLabel = async (file) => {
    if (!file) return;
    setScanning(true);
    setScanText("");
    setForm({ name: "", producer: "", varietal: "", region: "", vintage: "", quantity: 1, fancy: false });
    const reader = new FileReader();
    reader.onload = async (e) => {
      setScanPreview(e.target.result);
      const base64 = e.target.result.split(",")[1];
      try {
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "claude-sonnet-4-6", max_tokens: 1000,
            messages: [{ role: "user", content: [
              { type: "image", source: { type: "base64", media_type: file.type || "image/jpeg", data: base64 } },
              { type: "text", text: `You are a wine label reader. The photo may contain one or more wine bottles. For each bottle, output one line in this exact format (no bullets, no markdown):
Name | Producer | Varietal | Region | Vintage
If vintage is unknown, write "NV". Example:
Opus One | Opus One Winery | Cabernet Sauvignon blend | Napa Valley, California | 2019
Only output the lines, nothing else.` }
            ]}]
          })
        });
        const data = await res.json();
        const text = data.content?.find(b => b.type === "text")?.text?.trim() || "";
        setScanText(text);
      } catch {
        alert("Couldn't read the label. Please fill in details manually.");
      }
      setScanning(false);
    };
    reader.readAsDataURL(file);
  };

  const addFromScanText = () => {
    const lines = scanText.split("\n").map(l => l.trim()).filter(Boolean);
    const newWines = lines.map((line, i) => {
      const [name, producer, varietal, region, vintageStr] = line.split("|").map(s => s?.trim());
      const vintage = vintageStr && vintageStr !== "NV" ? parseInt(vintageStr) : null;
      return { id: Date.now() + i, name: name || "Unknown", producer: producer || "", varietal: varietal || "", region: region || "", vintage, quantity: 1, fancy: form.fancy };
    });
    setWines(prev => [...prev, ...newWines]);
    setScanPreview(null);
    setScanText("");
    setForm(f => ({ ...f, fancy: false }));
    setView("cellar");
  };

  const getPairing = async () => {
    if (!meal.trim() || loading) return;
    setLoading(true); setPairingResult("");
    const eligible = everydayOnly ? wines.filter(w => !w.fancy) : wines;
    const inventory = eligible.map(w =>
      `${w.name}${w.vintage ? ` (${w.vintage})` : ""} — ${w.varietal}, ${w.region} — ${w.quantity} bottle${w.quantity !== 1 ? "s" : ""}${w.fancy ? " [special occasion]" : ""}`
    ).join("\n");
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-6", max_tokens: 1000,
          messages: [{ role: "user", content: `You are a sommelier. The user's wine cellar contains:\n\n${inventory}\n\nThey are having: ${meal}\n\nRecommend the best 1-2 wines from their cellar for this meal. Explain why briefly and practically. Be specific about which bottle(s) to open. If none are ideal, say so honestly.` }]
        })
      });
      const data = await res.json();
      setPairingResult(data.content?.find(b => b.type === "text")?.text || "No suggestion returned.");
    } catch { setPairingResult("Error reaching the AI. Please try again."); }
    setLoading(false);
  };

  const totalBottles = wines.reduce((s, w) => s + w.quantity, 0);

  const inp = {
    background: t.inputBg, border: `1px solid ${t.inputBorder}`, borderRadius: 4,
    padding: "10px 14px", color: t.text, fontSize: 14, fontFamily: "Georgia, serif",
    width: "100%", outline: "none", boxSizing: "border-box",
  };

  const qBtnStyle = {
    width: 28, height: 28, background: t.qBtnBg, border: `1px solid ${t.qBtnBorder}`,
    color: t.accent, cursor: "pointer", borderRadius: 4, fontSize: 16,
    display: "flex", alignItems: "center", justifyContent: "center",
  };

  const lbl = { display: "block", fontSize: 11, letterSpacing: 2, color: t.label, textTransform: "uppercase", marginBottom: 6 };

  return (
    <div style={{ minHeight: "100vh", background: t.bg, fontFamily: "'Georgia', 'Times New Roman', serif", color: t.text }}>

      {/* Header */}
      <div style={{ background: t.headerBg, borderBottom: `1px solid ${t.border}`, padding: "20px 24px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: 11, letterSpacing: 4, color: t.label, textTransform: "uppercase", marginBottom: 4 }}>Personal</div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: "normal", color: t.text, letterSpacing: 1 }}>🍷 Wine Cellar</h1>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 22, color: t.accent, fontWeight: "bold" }}>{totalBottles}</div>
            <div style={{ fontSize: 11, letterSpacing: 2, color: t.label, textTransform: "uppercase" }}>Bottles</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
            <div style={{ fontSize: 14 }}>{darkMode ? "🌙" : "☀️"}</div>
            <Toggle on={darkMode} onChange={setDarkMode} theme={t} />
          </div>
        </div>
      </div>

      {/* Nav */}
      <div style={{ display: "flex", borderBottom: `1px solid ${t.navBorder}`, background: t.navBg }}>
        {[["cellar", "My Cellar"], ["add", "+ Add Wine"], ["pairing", "🍽 Pairing"]].map(([v, label]) => (
          <button key={v} onClick={() => { setView(v); setPairingResult(""); }}
            style={{
              padding: "12px 20px", background: "none", border: "none",
              borderBottom: view === v ? `2px solid ${t.accent}` : "2px solid transparent",
              color: view === v ? t.text : t.muted,
              cursor: "pointer", fontSize: 13, letterSpacing: 1, fontFamily: "inherit",
            }}>
            {label}
          </button>
        ))}
      </div>

      <div style={{ padding: "20px 24px", maxWidth: 680, margin: "0 auto" }}>

        {/* CELLAR */}
        {view === "cellar" && (
          <div>
            {wines.length === 0 && (
              <div style={{ textAlign: "center", color: t.muted, padding: "60px 0", fontSize: 15 }}>Your cellar is empty. Add some bottles!</div>
            )}
            {wines.map(wine => (
              <div key={wine.id} style={{
                background: t.cardBg, border: `1px solid ${t.cardBorder}`,
                borderRadius: 6, padding: "14px 16px", marginBottom: 8,
                display: "flex", alignItems: "center", gap: 12,
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, color: t.text, marginBottom: 3, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {wine.name}
                    {wine.vintage && <span style={{ color: t.accent, fontSize: 12 }}>{wine.vintage}</span>}
                    {wine.fancy && (
                      <span style={{ fontSize: 10, background: t.fancyOn, color: "#fff", borderRadius: 10, padding: "1px 7px", letterSpacing: 0.5 }}>✦ Fancy</span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: t.subtext }}>{[wine.varietal, wine.region].filter(Boolean).join(" · ")}</div>
                </div>
                <Toggle on={!!wine.fancy} onChange={() => toggleFancy(wine.id)} theme={t} />
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button onClick={() => updateQty(wine.id, -1)} style={qBtnStyle}>−</button>
                  <span style={{ minWidth: 22, textAlign: "center", fontSize: 15 }}>{wine.quantity}</span>
                  <button onClick={() => updateQty(wine.id, 1)} style={qBtnStyle}>+</button>
                </div>
                <button onClick={() => removeWine(wine.id)} style={{ background: "none", border: "none", color: t.muted, cursor: "pointer", fontSize: 15, padding: "0 2px" }}>✕</button>
              </div>
            ))}
            {wines.some(w => w.fancy) && (
              <div style={{ marginTop: 10, fontSize: 12, color: t.subtext, textAlign: "center" }}>
                ✦ Toggle to mark bottles as fancy — they'll be excluded from everyday pairing
              </div>
            )}
          </div>
        )}

        {/* ADD WINE */}
        {view === "add" && (
          <div style={{ maxWidth: 460 }}>
            <h2 style={{ fontSize: 17, fontWeight: "normal", color: t.accent, marginTop: 0, marginBottom: 18, letterSpacing: 1 }}>Add a Bottle</h2>

            {/* Camera / upload */}
            <label style={{
              display: "block", cursor: "pointer", background: t.scanBg,
              border: `2px dashed ${t.scanBorder}`, borderRadius: 8,
              padding: scanPreview ? "0" : "24px 20px",
              textAlign: "center", marginBottom: 14, overflow: "hidden", position: "relative",
            }}>
              <input type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={e => scanLabel(e.target.files[0])} />
              {scanPreview ? (
                <div style={{ position: "relative" }}>
                  <img src={scanPreview} alt="Wine label" style={{ width: "100%", maxHeight: 160, objectFit: "cover", display: "block" }} />
                  <div style={{ position: "absolute", inset: 0, background: t.scanOverlay, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, color: t.text, letterSpacing: 1 }}>
                    {scanning ? "📷 Reading labels..." : "📷 Tap to scan again"}
                  </div>
                </div>
              ) : (
                <>
                  <div style={{ fontSize: 28, marginBottom: 6 }}>📷</div>
                  <div style={{ fontSize: 13, color: t.accent, marginBottom: 3 }}>{scanning ? "Reading labels..." : "Scan Labels with Camera"}</div>
                  <div style={{ fontSize: 12, color: t.scanText }}>One bottle or many — AI detects them all</div>
                </>
              )}
            </label>

            {scanning && <div style={{ textAlign: "center", color: t.label, fontSize: 13, marginBottom: 14, letterSpacing: 1 }}>✦ Identifying wines...</div>}

            {/* Editable scan result */}
            {scanText !== "" && !scanning && (
              <div style={{ marginBottom: 18 }}>
                <label style={lbl}>Detected wines — edit if needed</label>
                <div style={{ fontSize: 11, color: t.subtext, marginBottom: 6 }}>One wine per line: Name | Producer | Varietal | Region | Vintage</div>
                <textarea
                  value={scanText}
                  onChange={e => setScanText(e.target.value)}
                  rows={Math.max(3, scanText.split("\n").length + 1)}
                  style={{ ...inp, resize: "vertical", lineHeight: 1.8, fontFamily: "monospace", fontSize: 12 }}
                />
              </div>
            )}

            {/* Manual entry — shown when no scan yet */}
            {!scanText && !scanning && (
              <>
                <div style={{ textAlign: "center", color: t.muted, fontSize: 12, margin: "4px 0 14px", letterSpacing: 1 }}>— or enter manually —</div>
                {[["name", "Wine Name *", "e.g. Opus One"], ["producer", "Producer", "e.g. Mondavi"], ["varietal", "Varietal", "e.g. Cabernet Sauvignon"], ["region", "Region", "e.g. Napa Valley"]].map(([field, label, placeholder]) => (
                  <div key={field} style={{ marginBottom: 14 }}>
                    <label style={lbl}>{label}</label>
                    <input value={form[field]} onChange={e => setForm(f => ({ ...f, [field]: e.target.value }))} placeholder={placeholder} style={inp} />
                  </div>
                ))}
                <div style={{ display: "flex", gap: 14, marginBottom: 18 }}>
                  <div style={{ flex: 1 }}>
                    <label style={lbl}>Vintage</label>
                    <input type="number" value={form.vintage} onChange={e => setForm(f => ({ ...f, vintage: e.target.value }))} placeholder="2022" style={inp} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={lbl}>Quantity</label>
                    <input type="number" min="1" value={form.quantity} onChange={e => setForm(f => ({ ...f, quantity: e.target.value }))} style={inp} />
                  </div>
                </div>
              </>
            )}

            {/* Fancy toggle — always visible */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: t.cardBg, border: `1px solid ${t.cardBorder}`, borderRadius: 6, padding: "12px 16px", marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 13, color: t.text, marginBottom: 2 }}>✦ Mark as Fancy</div>
                <div style={{ fontSize: 11, color: t.subtext }}>Exclude from everyday dinner suggestions</div>
              </div>
              <Toggle on={form.fancy} onChange={v => setForm(f => ({ ...f, fancy: v }))} theme={t} />
            </div>

            <button
              onClick={scanText ? addFromScanText : addWine}
              disabled={scanText ? !scanText.trim() : !form.name.trim()}
              style={{
                background: (scanText ? scanText.trim() : form.name.trim()) ? t.btnBg : t.btnDisabled,
                border: "none", color: (scanText ? scanText.trim() : form.name.trim()) ? "#fff" : t.btnDisabledText,
                padding: "11px 28px", fontSize: 12, letterSpacing: 2,
                textTransform: "uppercase", cursor: (scanText ? scanText.trim() : form.name.trim()) ? "pointer" : "default",
                borderRadius: 4, fontFamily: "inherit",
              }}>
              {scanText ? `Add ${scanText.trim().split("\n").filter(Boolean).length} Wine${scanText.trim().split("\n").filter(Boolean).length !== 1 ? "s" : ""} to Cellar` : "Add to Cellar"}
            </button>
          </div>
        )}

        {/* PAIRING */}
        {view === "pairing" && (
          <div>
            <h2 style={{ fontSize: 17, fontWeight: "normal", color: t.accent, marginTop: 0, marginBottom: 8, letterSpacing: 1 }}>What's for dinner?</h2>
            <p style={{ fontSize: 13, color: t.muted, marginBottom: 16, lineHeight: 1.6 }}>
              Describe your meal and I'll recommend the best bottle from your cellar.
            </p>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: t.cardBg, border: `1px solid ${t.cardBorder}`, borderRadius: 6, padding: "12px 16px", marginBottom: 16 }}>
              <div>
                <div style={{ fontSize: 13, color: t.text, marginBottom: 2 }}>Everyday dinner</div>
                <div style={{ fontSize: 11, color: t.subtext }}>Skip fancy bottles for tonight</div>
              </div>
              <Toggle on={everydayOnly} onChange={setEverydayOnly} theme={t} />
            </div>

            <textarea value={meal} onChange={e => setMeal(e.target.value)}
              placeholder="e.g. Spaghetti and turkey meatballs in tomato sauce..."
              rows={3} style={{ ...inp, resize: "vertical", lineHeight: 1.6 }}
            />
            <button onClick={getPairing} disabled={loading || !meal.trim()} style={{
              background: loading || !meal.trim() ? t.btnDisabled : t.btnBg,
              border: "none", color: loading || !meal.trim() ? t.btnDisabledText : "#fff",
              padding: "11px 28px", fontSize: 12, letterSpacing: 2,
              textTransform: "uppercase", cursor: loading || !meal.trim() ? "default" : "pointer",
              borderRadius: 4, fontFamily: "inherit", marginTop: 10,
            }}>
              {loading ? "Consulting the sommelier..." : "Get Pairing"}
            </button>

            {pairingResult && (
              <div style={{ marginTop: 24, background: t.resultBg, border: `1px solid ${t.resultBorder}`, borderRadius: 6, padding: "18px 20px" }}>
                <div style={{ fontSize: 11, letterSpacing: 3, color: t.label, textTransform: "uppercase", marginBottom: 10 }}>🍷 Sommelier's Recommendation</div>
                <div style={{ fontSize: 14, lineHeight: 1.8, color: t.resultText, whiteSpace: "pre-wrap" }}>{pairingResult}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default WineCellar;
