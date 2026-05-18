import { useState, useEffect, useRef, useCallback } from "react";
import { Image, Upload, X, Trash2, Search, ChevronDown, Check, Sliders, RotateCcw } from "lucide-react";
import { tournamentVisualApi, type TournamentVisual, type VisualSettings, DEFAULT_VISUAL_SETTINGS } from "@/lib/api";

// ─── constants ───────────────────────────────────────────────────────────────
const CATEGORIES: TournamentVisual["category"][] = ["BR", "CS", "Headshot", "LoneWolf", "Universal", "Custom"];
const CATEGORY_COLORS: Record<string, string> = {
  BR: "hsl(0 80% 65%)", CS: "hsl(200 100% 60%)", Headshot: "hsl(40 100% 60%)",
  LoneWolf: "hsl(120 60% 55%)", Universal: "hsl(270 100% 70%)", Custom: "hsl(290 80% 65%)",
};

const ic = "w-full px-3 py-2.5 rounded-xl font-body text-sm outline-none";
const icStyle = { background: "hsl(255 15% 14%)", border: "1px solid hsl(260 15% 18%)", color: "hsl(0 0% 95%)" };

// ─── Visual preview renderer (shared) ─────────────────────────────────────────
export function VisualPreview({
  url,
  settings,
  className = "",
  style = {},
}: {
  url: string;
  settings?: VisualSettings | null;
  className?: string;
  style?: React.CSSProperties;
}) {
  const s = settings ?? DEFAULT_VISUAL_SETTINGS;
  return (
    <div className={`relative overflow-hidden ${className}`} style={style}>
      <img
        src={url}
        alt=""
        className="absolute inset-0 w-full h-full"
        style={{
          objectFit: "cover",
          objectPosition: `${s.posX}% ${s.posY}%`,
          transform: `scale(${s.scale})`,
          transformOrigin: `${s.posX}% ${s.posY}%`,
          filter: `brightness(${s.brightness}) contrast(${s.contrast})`,
        }}
      />
      {s.overlay > 0 && (
        <div className="absolute inset-0" style={{ background: `rgba(10,8,22,${s.overlay})` }} />
      )}
      {s.sideFade > 0 && (
        <div className="absolute inset-0" style={{
          background: `linear-gradient(to right, rgba(10,8,22,${s.sideFade}) 0%, transparent 45%, transparent 55%, rgba(10,8,22,${s.sideFade * 0.6}) 100%)`,
        }} />
      )}
      {s.centerFocus > 0 && (
        <div className="absolute inset-0" style={{
          background: `radial-gradient(ellipse at center, transparent 30%, rgba(10,8,22,${s.centerFocus}) 100%)`,
        }} />
      )}
    </div>
  );
}

// ─── Image Editor Panel ───────────────────────────────────────────────────────
function SliderRow({
  label, value, min, max, step, onChange,
}: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] font-body" style={{ color: "hsl(250 10% 60%)" }}>{label}</span>
        <span className="text-[10px] font-display" style={{ color: "hsl(270 100% 75%)" }}>{value.toFixed(2)}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="w-full h-1.5 rounded-full outline-none cursor-pointer"
        style={{ accentColor: "hsl(270 100% 65%)" }}
      />
    </div>
  );
}

export function ImageEditorPanel({
  settings,
  onChange,
  previewUrl,
}: {
  settings: VisualSettings;
  onChange: (s: VisualSettings) => void;
  previewUrl: string;
}) {
  const set = (k: keyof VisualSettings, v: number) => onChange({ ...settings, [k]: v });
  return (
    <div className="rounded-xl overflow-hidden" style={{ border: "1px solid hsl(260 15% 18%)" }}>
      {/* Preview strip */}
      <div className="relative w-full h-24 overflow-hidden" style={{ background: "#0a0816" }}>
        <VisualPreview url={previewUrl} settings={settings} className="absolute inset-0" />
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="font-display text-[9px] tracking-widest px-2 py-1 rounded-md"
            style={{ background: "rgba(10,8,22,0.6)", color: "hsl(0 0% 70%)" }}>PREVIEW</span>
        </div>
      </div>
      {/* Controls */}
      <div className="p-3 space-y-2.5" style={{ background: "hsl(255 15% 10%)" }}>
        <div className="flex items-center justify-between">
          <p className="font-display text-[10px] font-bold tracking-wider flex items-center gap-1.5" style={{ color: "hsl(0 0% 85%)" }}>
            <Sliders className="w-3 h-3" style={{ color: "hsl(270 100% 65%)" }} /> IMAGE EDITOR
          </p>
          <button onClick={() => onChange({ ...DEFAULT_VISUAL_SETTINGS })}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[9px] font-display"
            style={{ background: "hsl(255 15% 18%)", color: "hsl(250 10% 55%)" }}>
            <RotateCcw className="w-2.5 h-2.5" /> RESET
          </button>
        </div>
        <SliderRow label="Brightness" value={settings.brightness} min={0.5} max={1.5} step={0.05} onChange={v => set("brightness", v)} />
        <SliderRow label="Contrast" value={settings.contrast} min={0.5} max={1.5} step={0.05} onChange={v => set("contrast", v)} />
        <SliderRow label="Zoom" value={settings.scale} min={1.0} max={2.0} step={0.05} onChange={v => set("scale", v)} />
        <SliderRow label="Pos X (%)" value={settings.posX} min={0} max={100} step={1} onChange={v => set("posX", v)} />
        <SliderRow label="Pos Y (%)" value={settings.posY} min={0} max={100} step={1} onChange={v => set("posY", v)} />
        <SliderRow label="Dark Overlay" value={settings.overlay} min={0} max={0.85} step={0.05} onChange={v => set("overlay", v)} />
        <SliderRow label="Side Fade" value={settings.sideFade} min={0} max={1} step={0.05} onChange={v => set("sideFade", v)} />
        <SliderRow label="Center Focus (vignette)" value={settings.centerFocus} min={0} max={1} step={0.05} onChange={v => set("centerFocus", v)} />
      </div>
    </div>
  );
}

// ─── Visual Picker (inline inside tournament form) ────────────────────────────
export function VisualPickerInline({
  selectedUrl,
  selectedSettings,
  onSelect,
  onClear,
  onSettingsChange,
  suggestedCategory,
}: {
  selectedUrl: string | null;
  selectedSettings: VisualSettings | null;
  onSelect: (url: string) => void;
  onClear: () => void;
  onSettingsChange: (s: VisualSettings) => void;
  suggestedCategory?: string;
}) {
  const [visuals, setVisuals] = useState<TournamentVisual[]>([]);
  const [loading, setLoading] = useState(false);
  const [category, setCategory] = useState<string>(suggestedCategory || "All");
  const [search, setSearch] = useState("");
  const [showPicker, setShowPicker] = useState(false);
  const [showEditor, setShowEditor] = useState(false);

  const fetchVisuals = useCallback(async () => {
    setLoading(true);
    try { setVisuals(await tournamentVisualApi.list(category === "All" ? undefined : category)); }
    catch { setVisuals([]); }
    finally { setLoading(false); }
  }, [category]);

  useEffect(() => { if (showPicker) fetchVisuals(); }, [showPicker, fetchVisuals]);

  const filtered = search.trim()
    ? visuals.filter(v => v.name.toLowerCase().includes(search.toLowerCase()))
    : visuals;

  const settings = selectedSettings ?? { ...DEFAULT_VISUAL_SETTINGS };

  return (
    <div className="rounded-xl overflow-hidden" style={{ border: "1px solid hsl(260 15% 20%)" }}>
      {/* Section header */}
      <button
        type="button"
        onClick={() => setShowPicker(p => !p)}
        className="w-full flex items-center justify-between px-3 py-2"
        style={{ background: "hsl(255 15% 14%)" }}
      >
        <div className="flex items-center gap-1.5">
          <Image className="w-3 h-3" style={{ color: "hsl(290 80% 65%)" }} />
          <span className="font-display text-[10px] font-bold tracking-wide" style={{ color: "hsl(0 0% 90%)" }}>
            TOURNAMENT VISUAL
          </span>
          {selectedUrl && (
            <span className="text-[9px] font-body px-1.5 py-0.5 rounded-full"
              style={{ background: "hsl(290 80% 65% / 0.15)", color: "hsl(290 80% 75%)" }}>SET</span>
          )}
        </div>
        <ChevronDown className="w-3.5 h-3.5" style={{ color: "hsl(250 10% 55%)", transform: showPicker ? "rotate(180deg)" : "none" }} />
      </button>

      {showPicker && (
        <div className="px-3 pb-3 pt-2 space-y-3" style={{ background: "hsl(255 15% 11%)" }}>
          {/* Selected visual preview + editor */}
          {selectedUrl && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-body" style={{ color: "hsl(120 60% 55%)" }}>✓ Visual selected</span>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => setShowEditor(p => !p)}
                    className="px-2 py-1 rounded-lg text-[9px] font-display flex items-center gap-1"
                    style={{ background: showEditor ? "hsl(270 100% 65% / 0.2)" : "hsl(255 15% 18%)", color: showEditor ? "hsl(270 100% 80%)" : "hsl(250 10% 55%)" }}>
                    <Sliders className="w-2.5 h-2.5" /> EDIT
                  </button>
                  <button onClick={onClear}
                    className="px-2 py-1 rounded-lg text-[9px] font-display flex items-center gap-1"
                    style={{ background: "hsl(0 80% 55% / 0.15)", color: "hsl(0 80% 70%)" }}>
                    <X className="w-2.5 h-2.5" /> CLEAR
                  </button>
                </div>
              </div>
              {showEditor && (
                <ImageEditorPanel
                  settings={settings}
                  onChange={onSettingsChange}
                  previewUrl={selectedUrl}
                />
              )}
            </div>
          )}

          {/* Category filters */}
          <div className="flex gap-1.5 flex-wrap">
            {["All", ...CATEGORIES].map(cat => (
              <button key={cat} onClick={() => setCategory(cat)}
                className="px-2 py-1 rounded-lg text-[9px] font-display"
                style={category === cat
                  ? { background: "hsl(270 100% 65%)", color: "white" }
                  : { background: "hsl(255 15% 18%)", color: "hsl(250 10% 55%)" }}>
                {cat}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3" style={{ color: "hsl(250 10% 45%)" }} />
            <input
              className="w-full pl-7 pr-3 py-2 rounded-xl font-body text-sm outline-none"
              style={icStyle}
              placeholder="Visual search karo..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          {/* Grid */}
          {loading ? (
            <div className="flex justify-center py-4">
              <div className="w-5 h-5 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
            </div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-6">
              <Image className="w-8 h-8 mx-auto mb-2" style={{ color: "hsl(250 10% 35%)" }} />
              <p className="text-[10px] font-body" style={{ color: "hsl(250 10% 50%)" }}>
                {visuals.length === 0 ? "Gallery khali hai. Admin Gallery mein upload karo pehle." : "Koi visual nahi mila."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {filtered.map(v => (
                <button
                  key={v.id}
                  onClick={() => { onSelect(v.url); if (!selectedSettings) onSettingsChange({ ...DEFAULT_VISUAL_SETTINGS }); }}
                  className="relative aspect-video rounded-xl overflow-hidden group"
                  style={{
                    border: selectedUrl === v.url ? "2px solid hsl(270 100% 65%)" : "2px solid transparent",
                    outline: "none",
                  }}
                >
                  <img src={v.thumbnail_url || v.url} alt={v.name} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 flex flex-col justify-between p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                    style={{ background: "rgba(10,8,22,0.7)" }}>
                    <span className="text-[8px] font-display px-1 py-0.5 rounded self-start"
                      style={{ background: CATEGORY_COLORS[v.category] + "33", color: CATEGORY_COLORS[v.category] }}>
                      {v.category}
                    </span>
                    <span className="text-[8px] font-body truncate" style={{ color: "hsl(0 0% 80%)" }}>{v.name}</span>
                  </div>
                  {selectedUrl === v.url && (
                    <div className="absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center"
                      style={{ background: "hsl(270 100% 65%)" }}>
                      <Check className="w-3 h-3 text-white" />
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Gallery Tab (full admin management) ──────────────────────────────────────
export function TournamentVisualGallery() {
  const [visuals, setVisuals] = useState<TournamentVisual[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [msgColor, setMsgColor] = useState("hsl(270 100% 75%)");
  const [category, setCategory] = useState<string>("All");
  const [search, setSearch] = useState("");
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [uploadName, setUploadName] = useState("");
  const [uploadCategory, setUploadCategory] = useState<TournamentVisual["category"]>("Universal");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreview, setUploadPreview] = useState("");
  const [showUploadForm, setShowUploadForm] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const showMsg = (m: string, ok = true) => {
    setMsgColor(ok ? "hsl(120 60% 55%)" : "hsl(0 80% 65%)");
    setMsg(m);
    setTimeout(() => setMsg(""), 3500);
  };

  const fetchVisuals = useCallback(async () => {
    setLoading(true);
    try { setVisuals(await tournamentVisualApi.list(category === "All" ? undefined : category)); }
    catch (e) { showMsg((e as Error).message, false); }
    finally { setLoading(false); }
  }, [category]);

  useEffect(() => { fetchVisuals(); }, [fetchVisuals]);

  const handleFileSelect = (file: File | null) => {
    if (!file) return;
    setUploadFile(file);
    if (!uploadName) setUploadName(file.name.replace(/\.[^.]+$/, "").replace(/[_-]/g, " ").substring(0, 40));
    const url = URL.createObjectURL(file);
    setUploadPreview(url);
  };

  const handleUpload = async () => {
    if (!uploadFile || !uploadName.trim()) { showMsg("File aur naam dono zaruri hain", false); return; }
    setUploading(true);
    try {
      await tournamentVisualApi.upload(uploadFile, uploadName.trim(), uploadCategory);
      showMsg("Visual upload ho gaya!");
      setUploadFile(null);
      setUploadName("");
      if (uploadPreview) URL.revokeObjectURL(uploadPreview);
      setUploadPreview("");
      setShowUploadForm(false);
      if (fileRef.current) fileRef.current.value = "";
      await fetchVisuals();
    } catch (e) {
      showMsg((e as Error).message, false);
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (v: TournamentVisual) => {
    if (!confirm(`"${v.name}" delete karna chahte ho?`)) return;
    setDeleting(v.id);
    try {
      await tournamentVisualApi.delete(v.id, v.storage_path);
      showMsg("Deleted!");
      setVisuals(prev => prev.filter(x => x.id !== v.id));
    } catch (e) {
      showMsg((e as Error).message, false);
    } finally {
      setDeleting(null);
    }
  };

  const filtered = search.trim()
    ? visuals.filter(v => v.name.toLowerCase().includes(search.toLowerCase()))
    : visuals;

  return (
    <div className="pt-2 space-y-3 pb-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <p className="font-display text-xs font-bold" style={{ color: "hsl(0 0% 90%)" }}>
          TOURNAMENT VISUAL GALLERY
        </p>
        <button
          onClick={() => setShowUploadForm(p => !p)}
          className="flex items-center gap-1.5 px-3 py-2 rounded-xl font-display text-[10px] tracking-wider"
          style={{ background: "hsl(290 80% 65%)", color: "white" }}>
          <Upload className="w-3 h-3" /> UPLOAD VISUAL
        </button>
      </div>

      {msg && (
        <div className="px-4 py-2.5 rounded-xl text-[11px] font-body text-center"
          style={{ background: `${msgColor}18`, border: `1px solid ${msgColor}44`, color: msgColor }}>
          {msg}
        </div>
      )}

      {/* Upload Form */}
      {showUploadForm && (
        <div className="glass-card p-4 space-y-3">
          <p className="font-display text-[10px] font-bold" style={{ color: "hsl(0 0% 90%)" }}>UPLOAD NEW VISUAL</p>
          <input
            className={ic}
            style={icStyle}
            placeholder="Visual naam (e.g. Bermuda Sunset, Squad Fight)"
            value={uploadName}
            onChange={e => setUploadName(e.target.value)}
            maxLength={50}
          />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Category</label>
              <select className={ic} style={{ ...icStyle, padding: "8px 12px" }}
                value={uploadCategory}
                onChange={e => setUploadCategory(e.target.value as TournamentVisual["category"])}>
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-body mb-1 block" style={{ color: "hsl(250 10% 55%)" }}>Image File</label>
              <label htmlFor="gallery-upload"
                className="flex items-center gap-2 h-[38px] px-3 rounded-xl cursor-pointer"
                style={{ background: "hsl(255 15% 14%)", border: "2px dashed hsl(290 80% 65% / 0.4)" }}>
                <Upload className="w-3.5 h-3.5 flex-shrink-0" style={{ color: "hsl(290 80% 65%)" }} />
                <span className="font-display text-[9px] truncate" style={{ color: "hsl(290 80% 75%)" }}>
                  {uploadFile ? uploadFile.name : "CHOOSE IMAGE"}
                </span>
                <input ref={fileRef} id="gallery-upload" type="file" accept="image/*" className="hidden"
                  onChange={e => handleFileSelect(e.target.files?.[0] ?? null)} />
              </label>
            </div>
          </div>
          {uploadPreview && (
            <div className="relative w-full h-32 rounded-xl overflow-hidden">
              <img src={uploadPreview} alt="preview" className="w-full h-full object-cover" />
              <div className="absolute top-1 right-1">
                <button onClick={() => { setUploadFile(null); URL.revokeObjectURL(uploadPreview); setUploadPreview(""); if (fileRef.current) fileRef.current.value = ""; }}
                  className="w-6 h-6 rounded-full flex items-center justify-center"
                  style={{ background: "hsl(0 80% 55% / 0.85)" }}>
                  <X className="w-3 h-3 text-white" />
                </button>
              </div>
              <div className="absolute bottom-1 left-1 px-2 py-0.5 rounded-md text-[9px] font-body"
                style={{ background: "rgba(10,8,22,0.7)", color: "hsl(250 10% 70%)" }}>
                {uploadFile ? `${Math.round(uploadFile.size / 1024)} KB` : ""}
              </div>
            </div>
          )}
          <div className="flex gap-2 pt-1">
            <button onClick={() => setShowUploadForm(false)}
              className="flex-1 py-2.5 rounded-xl font-display text-[10px]"
              style={{ background: "hsl(255 15% 15%)", color: "hsl(250 10% 65%)" }}>
              CANCEL
            </button>
            <button
              onClick={handleUpload}
              disabled={uploading || !uploadFile || !uploadName.trim()}
              className="flex-1 py-2.5 rounded-xl font-display text-[10px] disabled:opacity-50 flex items-center justify-center gap-1.5"
              style={{ background: "hsl(290 80% 60%)", color: "white" }}>
              {uploading ? <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              UPLOAD
            </button>
          </div>
        </div>
      )}

      {/* Category filters */}
      <div className="flex gap-1.5 flex-wrap">
        {["All", ...CATEGORIES].map(cat => (
          <button key={cat} onClick={() => setCategory(cat)}
            className="px-3 py-1.5 rounded-xl text-[10px] font-display"
            style={category === cat
              ? { background: "hsl(270 100% 65%)", color: "white" }
              : { background: "hsl(255 15% 15%)", color: "hsl(250 10% 55%)" }}>
            {cat}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: "hsl(250 10% 45%)" }} />
        <input className="w-full pl-9 pr-3 py-2.5 rounded-xl font-body text-sm outline-none"
          style={icStyle}
          placeholder="Search visuals..."
          value={search}
          onChange={e => setSearch(e.target.value)} />
      </div>

      {/* Gallery grid */}
      {loading ? (
        <div className="flex justify-center py-12">
          <div className="w-7 h-7 border-2 rounded-full animate-spin" style={{ borderColor: "hsl(270 100% 65%)", borderTopColor: "transparent" }} />
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card p-10 text-center">
          <Image className="w-12 h-12 mx-auto mb-3" style={{ color: "hsl(250 10% 35%)" }} />
          <p className="font-display text-xs" style={{ color: "hsl(250 10% 55%)" }}>
            {visuals.length === 0 ? "Gallery khali hai — pehle visual upload karo" : "Koi visual nahi mila"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {filtered.map(v => (
            <div key={v.id} className="glass-card overflow-hidden">
              {/* Image */}
              <div className="relative aspect-video overflow-hidden">
                <img src={v.thumbnail_url || v.url} alt={v.name} className="w-full h-full object-cover" />
                <div className="absolute top-1.5 left-1.5">
                  <span className="text-[8px] font-display px-1.5 py-0.5 rounded-md"
                    style={{ background: (CATEGORY_COLORS[v.category] || "#888") + "44", color: CATEGORY_COLORS[v.category] || "#888" }}>
                    {v.category}
                  </span>
                </div>
                {v.file_size_kb && (
                  <div className="absolute bottom-1.5 right-1.5 text-[8px] font-body px-1.5 py-0.5 rounded-md"
                    style={{ background: "rgba(10,8,22,0.75)", color: "hsl(250 10% 60%)" }}>
                    {v.file_size_kb}KB
                  </div>
                )}
              </div>
              {/* Info + actions */}
              <div className="p-2 flex items-center justify-between gap-2">
                <p className="text-[10px] font-body truncate" style={{ color: "hsl(0 0% 85%)" }}>{v.name}</p>
                <button
                  onClick={() => handleDelete(v)}
                  disabled={deleting === v.id}
                  className="w-6 h-6 rounded-lg flex items-center justify-center flex-shrink-0 disabled:opacity-50"
                  style={{ background: "hsl(0 80% 55% / 0.15)" }}>
                  {deleting === v.id
                    ? <div className="w-3 h-3 border border-red-400 border-t-transparent rounded-full animate-spin" />
                    : <Trash2 className="w-3 h-3" style={{ color: "hsl(0 80% 65%)" }} />
                  }
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
