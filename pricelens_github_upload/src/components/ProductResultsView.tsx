import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  ArrowLeft, ArrowRight, Sparkles, RefreshCw,
  CheckCircle2, SlidersHorizontal, TrendingDown,
  Search, Zap, Camera, Upload, X
} from "lucide-react";
import { AnalysisResult, ProductOffer, SearchHistoryItem, WishlistItem } from "../types";
import { apiUrl } from "../lib/api-url";
import { ProductCard } from "./ProductCard";
import { ScanningAnimation } from "./ScanningAnimation";

interface ProductResultsViewProps {
  analysisResult: AnalysisResult | null;
  isScanning: boolean;
  analysisError?: string | null;
  currentImage: string | null;
  onBack: () => void;
  onAddToWishlist: (offer: ProductOffer) => void;
  onSetPriceAlert: (offer: ProductOffer) => void;
  wishlist: WishlistItem[];
  searchHistory: SearchHistoryItem[];
  suggestedProducts?: string[];
  sortBy: "cheapest" | "discount" | "rating";
  setSortBy: (sort: "cheapest" | "discount" | "rating") => void;
  platformFilter: string;
  setPlatformFilter: (platform: string) => void;
  onNewSearch: () => void;
  onSearch: (query: string) => void;
  onImageSelected?: (img: string) => void;
  onOpenCamera?: () => void;
}

const PLATFORM_COLORS: Record<string, string> = {
  All: "var(--pl-brand,#a855f7)",
  Amazon: "#FF9900",
  Flipkart: "#2874F0",
  Myntra: "#FF3F6C",
  Croma: "#00A651",
  Ajio: "var(--pl-brand,#9B59B6)",
};

export const ProductResultsView: React.FC<ProductResultsViewProps> = ({
  analysisResult, isScanning, analysisError, currentImage, onBack, onAddToWishlist,
  onSetPriceAlert, wishlist, searchHistory = [], suggestedProducts = [], sortBy, setSortBy, platformFilter, setPlatformFilter, onNewSearch,
  onSearch, onImageSelected, onOpenCamera
}) => {
  const [searchQuery, setSearchQuery] = useState(
    analysisResult?.detectedProductName || ""
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchFormRef = useRef<HTMLFormElement | null>(null);
  const suggestionTap = useRef<{ id: number; name: string; x: number; y: number } | null>(null);
  const lastTouchSelection = useRef<{ name: string; at: number } | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [hasEdited, setHasEdited] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [remote, setRemote] = useState<{ term: string; values: string[] }>({ term: "", values: [] });

  useEffect(() => {
    if (analysisResult?.detectedProductName) {
      setSearchQuery(analysisResult.detectedProductName);
      setHasEdited(false);
      setSuggestionsOpen(false);
      setActiveSuggestion(-1);
    }
  }, [analysisResult?.detectedProductName]);

  // Keep the list mounted through mobile input blur; a real outside interaction
  // dismisses it without swallowing the suggestion tap.
  useEffect(() => {
    if (!suggestionsOpen) return;
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node &&
          !(event.type === "focusin" && event.target === document.body) &&
          !searchFormRef.current?.contains(event.target)) {
        suggestionTap.current = null;
        setSuggestionsOpen(false);
        setActiveSuggestion(-1);
      }
    };
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [suggestionsOpen]);

  const term = hasEdited ? searchQuery.trim().toLowerCase() : "";
  useEffect(() => {
    if (!suggestionsOpen || term.length < 3) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(apiUrl("/api/products/suggestions?q=" + encodeURIComponent(term)), { signal: controller.signal });
        if (!response.ok) return;
        const values = await response.json();
        if (!controller.signal.aborted && Array.isArray(values)) {
          setRemote({ term, values: values.filter((value: unknown): value is string => typeof value === "string") });
        }
      } catch { /* Local history remains available if suggestions are unavailable. */ }
    }, 450);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [suggestionsOpen, term]);

  const recentNames = searchHistory.filter(item => item.resultData?.offers?.length > 0).map(item => item.productName);
  const candidates = term ? [...recentNames, ...suggestedProducts] : (recentNames.length ? recentNames : suggestedProducts);
  const local = candidates.filter(name => name && (!term || term.split(/\s+/).every(token =>
    name.toLowerCase().split(/\s+/).some(word => word.startsWith(token))
  )));
  const seenNames = new Set<string>();
  const suggestions = [...local, ...(term && remote.term === term ? remote.values : [])].filter(name => {
    const key = name.toLowerCase().trim().replace(/[^a-z0-9]/g, "");
    if (!key || seenNames.has(key)) return false;
    seenNames.add(key);
    return true;
  }).slice(0, 7);
  const showSuggestions = suggestionsOpen && suggestions.length > 0;

  const chooseSuggestion = (name: string) => {
    const query = name.trim();
    if (!query) return;
    setSuggestionsOpen(false);
    setActiveSuggestion(-1);
    setHasEdited(false);
    setSearchQuery(query);
    onSearch(query);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    chooseSuggestion(showSuggestions && activeSuggestion >= 0 ? suggestions[activeSuggestion] || searchQuery : searchQuery);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0] && onImageSelected) {
      const file = e.target.files[0];
      if (!file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") onImageSelected(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const displayImage = currentImage || analysisResult?.imageUri ||
    "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=600&q=80";

  const filteredOffers = useMemo(() => analysisResult?.offers ? [...analysisResult.offers]
    .filter((o) => platformFilter === "All" || o.platform === platformFilter)
    .sort((a, b) => {
      if (sortBy === "cheapest") return a.price - b.price;
      if (sortBy === "discount") return b.discountPct - a.discountPct;
      if (sortBy === "rating") return b.rating - a.rating;
      return 0;
    }) : [], [analysisResult?.offers, platformFilter, sortBy]);

  const priceMin = analysisResult?.priceRange.min || 0;
  const priceMax = analysisResult?.priceRange.max || 0;
  const priceAvg = analysisResult?.priceRange.avg || 0;
  const priceSpread = priceMax - priceMin || 1;
  const avgPct = Math.min(100, Math.max(0, ((priceAvg - priceMin) / priceSpread) * 100));

  return (
    <div className="space-y-6 animate-in fade-in duration-300">

      {analysisError && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-500">{analysisError}</div>}
      {/* Persistent Sticky Top Search Option Bar */}
      <div
        className="pl-results-search sticky top-0 z-20 p-3.5 sm:p-4 rounded-3xl space-y-3 transition-all"
        style={{
          background: "linear-gradient(135deg, rgba(var(--pl-surface-rgb,18,11,36),0.96), rgba(var(--pl-surface-rgb,15,10,32),0.98))",
          border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.35)",
          boxShadow: "0 8px 32px rgba(0,0,0,0.6)"
        }}
      >
        <div className="flex flex-col md:flex-row items-center gap-3">
          {/* Back Button */}
          <button
            onClick={onBack}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl text-xs font-bold transition hover:bg-slate-800/80 shrink-0 self-start md:self-auto"
            style={{
              background: "rgba(var(--pl-line-rgb,255,255,255),0.05)",
              border: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.1)",
              color: "var(--pl-text,#cbd5e1)"
            }}
            title="Back to Home / Dashboard"
          >
            <ArrowLeft className="w-4 h-4 text-purple-400" />
            <span>Home</span>
          </button>

          {/* Top Search Input Bar */}
          <form ref={searchFormRef} onSubmit={handleSearchSubmit} role="search" className="flex-1 min-w-0 w-full relative flex items-center gap-2">
            <div
              className={`relative flex-1 min-w-0 flex items-center rounded-full p-1.5 pl-4 transition-all focus-within:ring-2 focus-within:ring-purple-500/50 ${
                isScanning ? "ring-1 ring-purple-500/60" : ""
              }`}
              style={{
                background: "var(--pl-surface,#080612)",
                border: isScanning ? "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.7)" : "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.45)",
                boxShadow: isScanning ? "0 0 25px rgba(var(--pl-accent-rgb,168,85,247),0.35)" : "0 0 20px rgba(var(--pl-accent-rgb,168,85,247),0.2)"
              }}
            >
              <Search className={`w-4.5 h-4.5 shrink-0 mr-2 ${isScanning ? "text-purple-300 animate-pulse" : "text-purple-400"}`} />
              <input
                type="search"
                aria-label="Search another product"
                role="combobox"
                autoComplete="off"
                enterKeyHint="search"
                aria-autocomplete="list"
                aria-expanded={showSuggestions}
                aria-controls="pl-results-search-suggestions"
                aria-activedescendant={showSuggestions && activeSuggestion >= 0 ? "pl-results-option-" + activeSuggestion : undefined}
                value={searchQuery}
                onFocus={() => setSuggestionsOpen(true)}
                onChange={(e) => { setSearchQuery(e.target.value); setHasEdited(true); setSuggestionsOpen(true); setActiveSuggestion(-1); }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") { setSuggestionsOpen(false); setActiveSuggestion(-1); }
                  if (event.key === "ArrowDown" && suggestions.length) {
                    event.preventDefault(); setSuggestionsOpen(true); setActiveSuggestion(i => (i + 1) % suggestions.length);
                  }
                  if (event.key === "ArrowUp" && suggestions.length) {
                    event.preventDefault(); setSuggestionsOpen(true); setActiveSuggestion(i => i <= 0 ? suggestions.length - 1 : i - 1);
                  }
                }}
                placeholder="Search another product to compare prices across stores..."
                className="min-w-0 w-0 flex-1 bg-transparent text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none"
              />
              {isScanning && (
                <span className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold mr-1 shrink-0"
                  style={{ background: "rgba(var(--pl-accent-rgb,168,85,247),0.2)", color: "var(--pl-accent-text,#e9d5ff)", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.4)" }}>
                  <Sparkles className="w-3 h-3 animate-spin text-purple-300" />
                  Scanning...
                </span>
              )}
              {searchQuery && !isScanning && (
                <button
                  type="button"
                  onClick={() => { setSearchQuery(""); setHasEdited(true); setSuggestionsOpen(true); setActiveSuggestion(-1); }}
                  className="p-1 rounded-full text-slate-500 hover:text-slate-300 mr-1"
                  title="Clear text"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                className="pl-results-compare px-5 py-2 rounded-full text-xs font-black text-white shrink-0 transition hover:opacity-90 active:scale-95 flex items-center gap-1.5 shadow-lg"
                style={{
                  background: "linear-gradient(135deg, var(--pl-brand,#a855f7), var(--pl-brand-dark,#7c3aed))",
                  boxShadow: "0 0 15px rgba(var(--pl-accent-rgb,168,85,247),0.5)"
                }}
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                Compare
              </button>
            </div>
            {showSuggestions && (
              <div id="pl-results-search-suggestions" role="listbox" aria-label={!term && recentNames.length ? "Recent searches" : "Product suggestions"}
                className="absolute inset-x-0 top-full z-50 mt-2 flex max-h-[50dvh] min-w-0 flex-col overflow-x-hidden overflow-y-auto rounded-2xl border border-violet-500/20 bg-[#151222] p-2 shadow-xl">
                {!term && recentNames.length > 0 && (
                  <div className="px-3 pb-1 pt-2 text-xs font-semibold text-slate-400" aria-hidden="true">Recent searches</div>
                )}
                {suggestions.map((name, i) => (
                  <button type="button" tabIndex={-1} key={name} id={"pl-results-option-" + i} role="option" aria-selected={activeSuggestion === i}
                    onPointerDown={event => {
                      if (event.pointerType === "touch" || event.pointerType === "pen") {
                        suggestionTap.current = { id: event.pointerId, name, x: event.clientX, y: event.clientY };
                      }
                    }}
                    onPointerCancel={() => { suggestionTap.current = null; }}
                    onPointerUp={event => {
                      const tap = suggestionTap.current;
                      suggestionTap.current = null;
                      if (tap?.id === event.pointerId && tap.name === name &&
                          Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= 10) {
                        lastTouchSelection.current = { name, at: Date.now() };
                        chooseSuggestion(name);
                      }
                    }}
                    onClick={() => {
                      const last = lastTouchSelection.current;
                      if (last?.name === name && Date.now() - last.at < 750) return;
                      chooseSuggestion(name);
                    }}
                    className={"flex w-full min-w-0 shrink-0 cursor-pointer touch-manipulation items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-white hover:bg-violet-500/10 " + (activeSuggestion === i ? "bg-violet-500/15" : "")}>
                    <Search className="h-4 w-4 shrink-0 text-violet-400" />
                    <span className="min-w-0 flex-1 break-words whitespace-normal sm:truncate">{name}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-violet-400" />
                  </button>
                ))}
              </div>
            )}
          </form>

          {/* Camera & Image Upload Buttons */}
          <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
            {onOpenCamera && (
              <button
                onClick={onOpenCamera}
                className="p-2.5 rounded-2xl text-xs font-bold text-white transition hover:scale-105 flex items-center gap-1.5 shadow-md"
                style={{
                  background: "linear-gradient(135deg, var(--pl-brand,#00c6ff), var(--pl-brand-dark,#0072ff))",
                }}
                title="Scan product via camera"
              >
                <Camera className="w-4 h-4" />
                <span className="hidden sm:inline">Camera</span>
              </button>
            )}

            {onImageSelected && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2.5 rounded-2xl text-xs font-bold text-purple-300 transition hover:scale-105 flex items-center gap-1.5"
                  style={{
                    background: "rgba(var(--pl-accent-rgb,168,85,247),0.15)",
                    border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.3)"
                  }}
                  title="Upload product image"
                >
                  <Upload className="w-4 h-4" />
                  <span className="hidden sm:inline">Image</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area based on scanning / results state */}
      {isScanning ? (
        <div className="space-y-6 animate-in fade-in duration-300">
          <div className="flex items-center justify-between px-2">
            <span className="text-xs font-bold text-purple-300 animate-pulse">Scanning prices across stores...</span>
          </div>
          <ScanningAnimation imageUri={currentImage} />
        </div>
      ) : !analysisResult ? (
        <div className="flex flex-col items-center justify-center min-h-[350px] gap-6 text-center animate-in fade-in duration-300">
          <div className="w-20 h-20 rounded-3xl flex items-center justify-center" style={{ background: "rgba(var(--pl-accent-rgb,168,85,247),0.08)", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.2)" }}>
            <Sparkles className="w-10 h-10" style={{ color: "var(--pl-brand,#a855f7)" }} />
          </div>
          <div>
            <h2 className="text-lg font-black text-white mb-2">No Results Yet</h2>
            <p className="text-xs max-w-sm" style={{ color: "var(--pl-muted,#64748b)" }}>Use the search option at the top to search any product or upload an image.</p>
          </div>
          <button onClick={onBack}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-black text-white transition hover:opacity-90"
            style={{ background: "linear-gradient(135deg, var(--pl-brand-dark,#7c3aed), var(--pl-brand,#a855f7))" }}>
            <ArrowLeft className="w-4 h-4" /> Go to Dashboard
          </button>
        </div>
      ) : (
        <>
          {/* Product overview */}
          <div className="pl-results-overview p-6 rounded-3xl relative overflow-hidden"
            style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.03)", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.15)" }}>
            <div className="absolute top-0 right-0 w-64 h-64 pointer-events-none"
              style={{ background: "radial-gradient(circle, rgba(var(--pl-accent-rgb,168,85,247),0.08), transparent 70%)" }} />

            <div className="flex flex-col md:flex-row md:items-start gap-6 relative z-10">
              <div className="pl-results-product flex items-start gap-5 flex-1 min-w-0">
                <div className="w-24 h-24 rounded-2xl bg-slate-950 overflow-hidden shrink-0 p-1.5"
                  style={{ border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.2)" }}>
                  <img decoding="async" src={displayImage} alt={analysisResult.detectedProductName}
                    className="w-full h-full object-cover rounded-xl" />
                </div>
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                      style={{ background: "rgba(var(--pl-accent-rgb,168,85,247),0.12)", color: "var(--pl-accent-text,#c084fc)", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.25)" }}>
                      {analysisResult.category}
                    </span>
                    <span className="text-[11px] font-bold flex items-center gap-1" style={{ color: "var(--pl-success,#34d399)" }}>
                      <CheckCircle2 className="w-3.5 h-3.5" /> {analysisResult.confidenceScore}% Match
                    </span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-black text-white">{analysisResult.detectedProductName}</h1>
                  <p className="text-xs" style={{ color: "var(--pl-muted,#64748b)" }}>
                    Brand: <span className="text-white font-semibold">{analysisResult.detectedBrand}</span>
                    {" • "}<span style={{ color: "var(--pl-accent-text,#c084fc)", fontWeight: 700 }}>{analysisResult.offers.length} stores found</span>
                  </p>
                  {analysisResult.keyFeatures?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {analysisResult.keyFeatures.map((f, i) => (
                        <span key={i} className="px-2 py-0.5 rounded-md text-[10px] font-medium"
                          style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.05)", color: "var(--pl-muted,#94a3b8)", border: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.07)" }}>
                          ✓ {f}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Price widget */}
              <div className="pl-results-price shrink-0 p-4 rounded-2xl space-y-3" style={{ background: "rgba(var(--pl-surface-rgb,13,13,26),0.8)", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.2)", minWidth: 200 }}>
                <p className="text-[10px] uppercase font-bold tracking-wider" style={{ color: "var(--pl-muted,#64748b)" }}>Lowest Deal</p>
                <p className="text-3xl font-black" style={{ color: "var(--pl-accent-text,#c084fc)" }}>₹{priceMin.toLocaleString("en-IN")}</p>
                <div className="flex items-center gap-1 text-[11px] font-bold" style={{ color: "var(--pl-success,#34d399)" }}>
                  <TrendingDown className="w-3.5 h-3.5" /> Save ₹{analysisResult.totalSavings.toLocaleString("en-IN")}
                </div>

                {/* Price range bar */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[10px]" style={{ color: "var(--pl-muted,#475569)" }}>
                    <span>₹{priceMin.toLocaleString("en-IN")}</span>
                    <span>₹{priceMax.toLocaleString("en-IN")}</span>
                  </div>
                  <div className="h-1.5 rounded-full relative overflow-hidden" style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.06)" }}>
                    <div className="absolute inset-y-0 left-0 rounded-full" style={{ background: "linear-gradient(90deg, var(--pl-brand-dark,#7c3aed), var(--pl-brand,#a855f7), var(--pl-brand-bright,#d946ef))", width: `${avgPct}%` }} />
                  </div>
                  <p className="text-[10px] text-center" style={{ color: "var(--pl-muted,#64748b)" }}>Avg ₹{priceAvg.toLocaleString("en-IN")}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Filter & Sort toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl"
            style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.02)", border: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.05)" }}>
            {/* Platform pills */}
            <div className="flex items-center gap-2 flex-wrap">
              <SlidersHorizontal className="w-4 h-4 shrink-0" style={{ color: "var(--pl-muted,#64748b)" }} />
              {(["All", ...Array.from(new Set((analysisResult?.offers || []).map((o) => o.platform)))] as string[]).map((p) => {
                const isActive = platformFilter === p;
                const color = PLATFORM_COLORS[p] || "var(--pl-brand,#a855f7)";
                return (
                  <button key={p} onClick={() => setPlatformFilter(p)}
                    className="px-3 py-1 rounded-full text-[11px] font-bold transition-all"
                    style={{
                      background: isActive ? `color-mix(in srgb, ${color} 13.333%, transparent)` : "rgba(var(--pl-line-rgb,255,255,255),0.04)",
                      color: isActive ? color : "var(--pl-muted,#64748b)",
                      border: isActive ? `1px solid color-mix(in srgb, ${color} 33.333%, transparent)` : "1px solid rgba(var(--pl-line-rgb,255,255,255),0.07)",
                    }}>
                    {p}
                  </button>
                );
              })}
            </div>

            {/* Sort buttons */}
            <div className="pl-results-sort flex items-center gap-1 p-1 rounded-xl" style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.04)", border: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.07)" }}>
              {(["cheapest", "discount", "rating"] as const).map((s) => (
                <button key={s} onClick={() => setSortBy(s)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold transition-all"
                  style={{
                    background: sortBy === s ? "rgba(var(--pl-accent-rgb,168,85,247),0.2)" : "transparent",
                    color: sortBy === s ? "var(--pl-accent-text,#c084fc)" : "var(--pl-muted,#64748b)",
                    border: sortBy === s ? "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.35)" : "1px solid transparent",
                  }}>
                  {s === "cheapest" ? "Lowest Price" : s === "discount" ? "Best Discount" : "Top Rated"}
                </button>
              ))}
            </div>
          </div>

          {/* Cards grid */}
          <div className="pl-product-grid grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredOffers.map((offer) => (
              <ProductCard
                key={offer.id}
                offer={offer}
                productName={analysisResult.detectedProductName}
                category={analysisResult.category}
                productImage={displayImage}
                onAddToWishlist={onAddToWishlist}
                onSetPriceAlert={onSetPriceAlert}
                isWishlisted={wishlist.some((w) => w.product.id === offer.id)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
};

