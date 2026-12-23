
import React, { useRef, useState, useEffect } from "react";
import {
  ArrowRight,
  Bell,
  Camera,
  ChevronRight,
  ExternalLink,
  Gamepad2,
  Heart,
  Headphones,
  Laptop,
  Search,
  ShieldCheck,
  Shirt,
  Smartphone,
  Tag,
  Upload,
  Watch,
  Zap,
  Sparkles,
} from "lucide-react";

import { apiUrl } from "../lib/api-url";
import {
  UserProfile,
  AnalysisResult,
  SearchHistoryItem,
  TrendingItem,
} from "../types";

interface HomeViewProps {
  user: UserProfile | null;
  trending: TrendingItem[];
  analysisResult: AnalysisResult | null;
  searchHistory: SearchHistoryItem[];
  onSearch: (query: string) => void;
  onImageSelected: (img: string) => void;
  onOpenCamera: () => void;
  onViewResults: () => void;
  onSetAlert: () => void;
  onNavigateTab: (tab: string) => void;
}

const QUICK_CATEGORIES = [
  { label: "Mobiles", query: "Smartphones", icon: Smartphone },
  { label: "Laptops", query: "Laptops", icon: Laptop },
  { label: "Electronics", query: "Electronics", icon: Headphones },
  { label: "Fashion", query: "Fashion", icon: Shirt },
  { label: "Footwear", query: "Sneakers", icon: Tag },
  { label: "Watches", query: "Smartwatches", icon: Watch },
  { label: "Gaming", query: "Gaming", icon: Gamepad2 },
];

const formatPrice = (price: number) =>
  `₹${price.toLocaleString("en-IN")}`;

// Catalog offers include the destination URL. Fall back to the named store's
// own product search when older cached API responses don't have the field yet.
function getTrendingStoreUrl(item: TrendingItem): string | null {
  if (item.productUrl) {
    try {
      const url = new URL(item.productUrl);
      if (url.protocol === "https:") return url.href;
    } catch {}
  }
  const query = encodeURIComponent(item.name);
  switch (item.bestPlatform.trim().toLowerCase()) {
    case "amazon": return `https://www.amazon.in/s?k=${query}`;
    case "flipkart": return `https://www.flipkart.com/search?q=${query}`;
    case "croma": return `https://www.croma.com/search?q=${query}`;
    case "myntra": return `https://www.myntra.com/${item.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
    case "ajio": return `https://www.ajio.com/search/?text=${query}`;
    case "tata cliq": return `https://www.tatacliq.com/search?searchTerm=${query}`;
    default: return null;
  }
}

const heroImage = new URL(
  "../assets/images/premium-hero.webp",
  import.meta.url
).href;

export const HomeView: React.FC<HomeViewProps> = ({
  trending,
  analysisResult,
  searchHistory,
  onSearch,
  onImageSelected,
  onOpenCamera,
  onViewResults,
  onSetAlert,
  onNavigateTab,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const searchFormRef = useRef<HTMLFormElement | null>(null);
  const suggestionTap = useRef<{ id: number; name: string; x: number; y: number } | null>(null);
  const lastTouchSelection = useRef<{ name: string; at: number } | null>(null);

  // Mobile input blur can fire before a suggestion receives its tap. Close only
  // when the user actually interacts or moves keyboard focus outside the form.
  useEffect(() => {
    if (!suggestionsOpen) return;
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && event.target !== document.body &&
          !searchFormRef.current?.contains(event.target)) {
        suggestionTap.current = null;
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [suggestionsOpen]);
  const popularQueries = ["Apple iPhone 16 128GB","Apple iPhone 15 128GB","Apple iPhone 17","Samsung Galaxy S24 Ultra","Samsung Galaxy S25","OnePlus 13","Redmi Note 14","Google Pixel 9","Apple MacBook Air M3","Apple MacBook Air M4","HP Pavilion laptop","Dell Inspiron laptop","Lenovo ThinkPad","ASUS Vivobook","Sony WH-1000XM5","Apple AirPods Pro","boAt headphones","JBL Bluetooth speaker","Canon EOS R50","Nikon Z30","DJI Osmo Pocket 3","Samsung Smart TV","LG washing machine","Nike sneakers","Adidas shoes","Apple Watch","Samsung Galaxy Watch","PlayStation 5","Keyboard","Mouse","Kingston SSD","Gold Earrings","22K Gold Earrings","18K Gold Earrings","Gold Stud Earrings","Gold Hoop Earrings","Gold Jhumka Earrings","Gold Necklace","Gold Ring","Gold Chain","Gold Bracelet","Silver Earrings","Diamond Earrings","Water Bottle","Steel Water Bottle","School Bag","Backpack","Sunglasses","Perfume","Face Wash","Lipstick","Mixer Grinder","Air Fryer","Refrigerator","Dining Table","Office Chair","Cricket Bat","Football","Yoga Mat","Running Shoes","Cotton Shirt","Jeans","Saree","Kurti","Baby Stroller","Toys","Books"];
  const term = searchQuery.trim().toLowerCase();
  const [remote, setRemote] = useState<{term:string;values:string[]}>({term:"",values:[]});
  useEffect(()=>{
    if(term.length<3 || !suggestionsOpen) return;
    const controller=new AbortController();
    const timer=window.setTimeout(async()=>{
      try {
        const response=await fetch(apiUrl("/api/products/suggestions?q="+encodeURIComponent(term)),{signal:controller.signal});
        if(!response.ok) return;
        const values=await response.json();
        if(!controller.signal.aborted && Array.isArray(values)) {setRemote({term,values:values.filter((v:unknown):v is string=>typeof v==="string")});setActiveSuggestion(-1);}
      } catch {}
    },450);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[term,suggestionsOpen]);
  const candidates = [...searchHistory.filter(item => item.resultData?.offers?.length > 0).map(item => item.productName), ...trending.map(item => item.name), ...popularQueries];
  const seen = new Set<string>();
  const localSuggestions = term ? candidates.filter(name => {
    if (!name || seen.has(name.toLowerCase().replace(/[^a-z0-9]/g, ""))) return false;
    seen.add(name.toLowerCase().replace(/[^a-z0-9]/g, ""));
    return term.split(/\s+/).every(token => name.toLowerCase().split(/\s+/).some(word => word.startsWith(token)));
  }).sort((a,b) => Number(b.toLowerCase().startsWith(term))-Number(a.toLowerCase().startsWith(term))).slice(0,7) : [];
  const suggestions = [...new Map([...localSuggestions,...(remote.term===term ? remote.values : [])].map(name=>[name.toLowerCase().trim(),name])).values()].slice(0,7);
  const showSuggestions = suggestionsOpen && suggestions.length > 0;
  const chooseSuggestion = (name: string) => {
    setSuggestionsOpen(false);
    setActiveSuggestion(-1);
    setSearchQuery("");
    onSearch(name);
  };
  const [showAllTrending, setShowAllTrending] = useState(false);
  const featuredTrending = showAllTrending ? trending : trending.slice(0, 4);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const trendingRef = useRef<HTMLElement | null>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();

    const query = showSuggestions && activeSuggestion >= 0 ? suggestions[activeSuggestion] || searchQuery.trim() : searchQuery.trim();

    if (query) {
      chooseSuggestion(query);
    }
  };

  const handleImageUpload = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      window.alert("Please choose an image file.");
      event.target.value = "";
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") {
        onImageSelected(reader.result);
      }
    };

    reader.onerror = () => {
      window.alert("Unable to read the image. Please try again.");
    };

    reader.readAsDataURL(file);
    event.target.value = "";
  };

  const exploreDeals = () => {
    if (trending.length > 0 && trendingRef.current) {
      trendingRef.current.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    } else {
      searchInputRef.current?.focus();
    }
  };

  const shortcuts = [
    {
      title: "Upload Image",
      description: "Find products by photo",
      icon: Upload,
      action: () => fileInputRef.current?.click(),
      color: "text-violet-400",
      background: "bg-violet-500/15",
    },
    {
      title: "Price Compare",
      description: "Find the best price",
      icon: Zap,
      action: () => searchInputRef.current?.focus(),
      color: "text-cyan-400",
      background: "bg-cyan-500/15",
    },
    {
      title: "Price Alerts",
      description: "Track price drops",
      icon: Bell,
      action: onSetAlert,
      color: "text-amber-400",
      background: "bg-amber-500/15",
    },
    {
      title: "Wishlist",
      description: "Your saved products",
      icon: Heart,
      action: () => onNavigateTab("wishlist"),
      color: "text-pink-400",
      background: "bg-pink-500/15",
    },
  ];

  return (
    <div className="pl-home-view min-h-screen w-full bg-[#080711] pb-8 text-white">
      <div className="pl-home-content mx-auto max-w-7xl space-y-7 px-4 py-5 sm:px-6 lg:px-8">

        {/* HERO SECTION */}

        <section className="pl-home-hero relative isolate overflow-hidden rounded-[28px] border border-violet-500/20 bg-[#110c26] shadow-2xl shadow-violet-950/40">

          <div className="pl-home-hero-art absolute inset-0">
            <img
              decoding="async" src={heroImage}
              alt=""
              fetchPriority="high"
              className="h-full w-full object-contain object-right opacity-100"
            />
          </div>

          <div className="absolute inset-0 bg-gradient-to-r from-[#100a23] via-[#100a23]/80 to-transparent" />

          <div className="absolute inset-0 bg-gradient-to-t from-[#100a23]/60 to-transparent" />

          <div className="pl-home-hero-copy relative z-10 flex min-h-[360px] max-w-xl flex-col justify-center px-6 py-10 sm:px-10 lg:min-h-[400px] lg:px-12">

            <div className="pl-hero-badge mb-5 flex w-fit items-center gap-2 rounded-full border border-violet-400/30 bg-violet-500/15 px-3 py-2 text-xs font-semibold text-violet-300">
              <Sparkles className="h-4 w-4" />
              AI-Powered Shopping Assistant
            </div>

            <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl">
              <span className="pl-hero-desktop-title">Compare Prices<br />Smarter with{" "}<span className="bg-gradient-to-r from-violet-400 to-fuchsia-400 bg-clip-text text-transparent">AI.</span></span>
              <span className="pl-hero-mobile-title">Compare prices.<br />Shop smarter.</span>
            </h1>

            <p className="pl-hero-description mt-5 max-w-md text-sm leading-relaxed text-slate-300 sm:text-base">
              <span className="pl-hero-desktop-title">Scan any product, compare prices across stores, and discover better deals with PriceLens AI.</span>
              <span className="pl-hero-mobile-title">Find the best deal across stores.</span>
            </p>

            <div className="pl-hero-buttons mt-7 flex flex-wrap gap-3">

              <button
                type="button"
                onClick={onOpenCamera}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-violet-600/25 transition hover:-translate-y-1 hover:brightness-110"
              >
                <Camera className="h-5 w-5" />
                Scan Product
              </button>

              <button
                type="button"
                onClick={exploreDeals}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md transition hover:bg-white/20"
              >
                Explore Deals
                <ArrowRight className="h-4 w-4" />
              </button>

            </div>
          </div>
        </section>

        {/* SEARCH BAR */}

        <form ref={searchFormRef} className="pl-home-search relative z-30" onSubmit={handleSubmit} role="search">

          <div className="pl-home-search-box flex flex-wrap items-center gap-3 rounded-2xl border border-violet-500/20 bg-[#151222] p-3 shadow-lg transition focus-within:border-violet-500 sm:flex-nowrap">

            <Search className="ml-2 h-5 w-5 shrink-0 text-violet-400" />

            <input
              ref={searchInputRef}
              aria-label="Search products"
              type="search"
              enterKeyHint="search"
              value={searchQuery}
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showSuggestions}
              aria-controls="pl-search-suggestions"
              aria-activedescendant={showSuggestions && activeSuggestion >= 0 ? "pl-suggestion-"+activeSuggestion : undefined}
              onFocus={() => setSuggestionsOpen(true)}
              onChange={(event) => { setSearchQuery(event.target.value); setSuggestionsOpen(true); setActiveSuggestion(-1); }}
              onKeyDown={(event) => {
                if (event.key === "Escape") { setSuggestionsOpen(false); setActiveSuggestion(-1); }
                if (event.key === "ArrowDown" && suggestions.length) { event.preventDefault(); setSuggestionsOpen(true); setActiveSuggestion(i => (i+1)%suggestions.length); }
                if (event.key === "ArrowUp" && suggestions.length) { event.preventDefault(); setActiveSuggestion(i => i <= 0 ? suggestions.length-1 : i-1); }
              }}
              placeholder="Search for any product..."
              className="min-w-0 flex-1 bg-transparent py-3 text-sm text-white outline-none placeholder:text-slate-500"
            />

            <button
              type="button"
              onClick={onOpenCamera}
              aria-label="Scan product"
              className="pl-home-search-camera rounded-xl bg-violet-500/10 p-3 text-violet-400 transition hover:bg-violet-500/25"
            >
              <Camera className="h-5 w-5" />
            </button>

            <button
              type="submit"
              disabled={!searchQuery.trim()}
              aria-label="Compare Prices"
              className="pl-home-search-submit w-full rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 px-5 py-3 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
            >
              <span className="pl-search-submit-label">Compare Prices</span><ArrowRight aria-hidden="true" className="pl-search-submit-icon h-5 w-5" />
            </button>

          </div>
          {showSuggestions && (
            <div id="pl-search-suggestions" role="listbox" aria-label="Product suggestions" className="pl-home-search-box absolute left-0 right-0 top-full mt-2 flex max-h-[50dvh] min-w-0 flex-col overflow-x-hidden overflow-y-auto rounded-2xl border border-violet-500/20 bg-[#151222] p-2 shadow-xl">
              {suggestions.map((name, i) => (
                <button type="button" tabIndex={-1} key={name} id={"pl-suggestion-"+i} role="option" aria-selected={activeSuggestion === i}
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
                  className={"flex w-full min-w-0 shrink-0 cursor-pointer touch-manipulation items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-white hover:bg-violet-500/10 "+(activeSuggestion === i ? "bg-violet-500/15" : "")}>
                  <Search className="h-4 w-4 shrink-0 text-violet-400" />
                  <span className="min-w-0 flex-1 break-words whitespace-normal sm:truncate">{name}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-violet-400" />
                </button>
              ))}
            </div>
          )}
        </form>

        {/* QUICK ACTIONS */}

        <section className="pl-home-shortcuts" aria-label="Shopping shortcuts">

          <div className="pl-home-shortcut-grid grid grid-cols-2 gap-3 lg:grid-cols-4">

            {shortcuts.map(
              ({
                title,
                description,
                icon: Icon,
                action,
                color,
                background,
              }) => (
                <button
                  key={title}
                  type="button"
                  onClick={action}
                  className="pl-home-shortcut group rounded-2xl border border-white/10 bg-[#151222] p-4 text-left transition duration-300 hover:-translate-y-1 hover:border-violet-500/50 hover:shadow-xl hover:shadow-violet-950/30 sm:p-5"
                >

                  <div
                    className={`mb-4 flex h-12 w-12 items-center justify-center rounded-xl ${background} ${color}`}
                  >
                    <Icon className="h-6 w-6" />
                  </div>

                  <h3 className="text-sm font-bold text-white">
                    {title}
                  </h3>

                  <p className="mt-1 text-xs text-slate-400">
                    {description}
                  </p>

                  <ArrowRight className="mt-3 h-4 w-4 text-violet-400 transition group-hover:translate-x-1" />

                </button>
              )
            )}

          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            className="hidden"
          />

        </section>

        {/* LATEST COMPARISON */}

        {analysisResult && (
          <section className="pl-home-latest flex flex-col gap-4 rounded-2xl border border-violet-500/25 bg-[#151222] p-5 sm:flex-row sm:items-center sm:justify-between">

            <div className="min-w-0">

              <p className="text-xs font-bold uppercase tracking-wider text-violet-400">
                Your latest comparison
              </p>

              <h3 className="mt-2 truncate text-lg font-bold text-white">
                {analysisResult.detectedProductName}
              </h3>

              <p className="mt-1 text-sm text-slate-400">
                Best price{" "}
                <span className="font-bold text-emerald-400">
                  {formatPrice(analysisResult.priceRange.min)}
                </span>
                {" · "}
                {analysisResult.offers.length} stores
              </p>

            </div>

            <button
              type="button"
              onClick={onViewResults}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-violet-500"
            >
              See Comparison
              <ArrowRight className="h-4 w-4" />
            </button>

          </section>
        )}

        {/* TRENDING DEALS */}

        {trending.length > 0 && (
          <section
            ref={trendingRef}
            aria-labelledby="trending-heading"
            className="pl-home-trending scroll-mt-6"
          >

            <div className="mb-5 flex items-center justify-between">

              <div>
                <h2
                  id="trending-heading"
                  className="text-xl font-bold text-white sm:text-2xl"
                >
                  Trending Deals 🔥
                </h2>

                <p className="mt-1 text-xs text-slate-400">
                  Discover popular products and compare prices.
                </p>
              </div>

              {trending.length > 4 && (
                <button
                  type="button"
                  aria-expanded={showAllTrending}
                  aria-controls="trending-products"
                  onClick={() => setShowAllTrending((expanded) => !expanded)}
                  className="inline-flex items-center gap-1 text-sm font-semibold text-violet-400 hover:text-violet-300"
                >
                  {showAllTrending ? "Show Less" : "View All"}
                  <ChevronRight className={`h-4 w-4 transition-transform ${showAllTrending ? "-rotate-90" : ""}`} />
                </button>
              )}

            </div>

            <div id="trending-products" className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">

              {featuredTrending.map((item) => {
                const storeUrl = getTrendingStoreUrl(item);
                const savings = Math.max(
                  0,
                  item.originalPrice - item.lowestPrice
                );

                return (
                  <article
                    key={item.id}
                    className="pl-trending-card group overflow-hidden rounded-2xl border border-white/10 bg-[#151222] transition duration-300 hover:-translate-y-1 hover:border-violet-500/40"
                  >

                    <div className="pl-trending-summary block w-full text-left">

                      <div className="relative m-3 flex h-32 items-center justify-center overflow-hidden rounded-xl bg-white p-4 sm:h-44">

                        <img
                          decoding="async" src={item.image}
                          alt={item.name}
                          loading="lazy"
                          className="h-full w-full object-contain transition duration-300 group-hover:scale-105"
                        />

                        {item.discountPct > 0 && (
                          <span className="absolute left-2 top-2 rounded-lg bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white">
                            -{item.discountPct}%
                          </span>
                        )}

                      </div>

                      <div className="px-4 pb-3">

                        <h3 className="line-clamp-2 min-h-10 text-sm font-semibold text-white">
                          {item.name}
                        </h3>

                        <div className="mt-2 flex flex-wrap items-baseline gap-2">

                          <span className="text-lg font-extrabold text-violet-400">
                            {formatPrice(item.lowestPrice)}
                          </span>

                          {item.originalPrice >
                            item.lowestPrice && (
                            <span className="text-xs text-slate-500 line-through">
                              {formatPrice(item.originalPrice)}
                            </span>
                          )}

                        </div>

                        {savings > 0 && (
                          <p className="mt-1 text-xs font-medium text-emerald-400">
                            Save {formatPrice(savings)}
                          </p>
                        )}

                      </div>

                    </div>

                    <div className="px-3 pb-3">

                      {storeUrl ? (
                        <a
                          href={storeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`View ${item.name} on ${item.bestPlatform} (opens in new tab)`}
                          className="pl-trending-store flex w-full items-center justify-center gap-2 rounded-xl border border-violet-500/25 bg-violet-500/10 px-2 py-3 text-xs font-bold text-violet-300 transition hover:bg-violet-600 hover:text-white"
                        >
                          <span className="min-w-0 text-center">View on {item.bestPlatform}</span>
                          <ExternalLink className="h-4 w-4 shrink-0" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="pl-trending-store w-full rounded-xl border border-violet-500/25 bg-violet-500/10 px-2 py-3 text-xs font-bold text-violet-300 opacity-50 cursor-not-allowed"
                        >
                          Store unavailable
                        </button>
                      )}

                    </div>

                  </article>
                );
              })}

            </div>
          </section>
        )}

        {/* PRICE ALERT BANNER */}

        <section className="pl-home-watch flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-violet-500/25 bg-gradient-to-r from-[#241344] to-[#141124] p-5 sm:p-6">

          <div className="flex items-center gap-4">

            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-violet-600/30 text-violet-300">
              <ShieldCheck className="h-6 w-6" />
            </div>

            <div>

              <h3 className="font-bold text-white">
                PriceLens Price Watch
              </h3>

              <p className="mt-1 text-xs text-slate-400">
                Keep an eye on prices that matter to you.
              </p>

            </div>

          </div>

          <button
            type="button"
            onClick={onSetAlert}
            className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-xs font-bold text-white transition hover:bg-violet-500"
          >
            Set an Alert
            <Bell className="h-4 w-4" />
          </button>

        </section>

        {/* POPULAR CATEGORIES */}

        <section className="pl-home-category-section" aria-labelledby="categories-heading">

          <div className="mb-4 flex items-center justify-between">

            <h2
              id="categories-heading"
              className="text-xl font-bold text-white"
            >
              Popular Categories
            </h2>

            <button
              type="button"
              onClick={() => onSearch("Popular products")}
              className="flex items-center gap-1 text-sm font-semibold text-violet-400"
            >
              Explore
              <ChevronRight className="h-4 w-4" />
            </button>

          </div>

          <div className="pl-home-categories grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-7">

            {QUICK_CATEGORIES.map(
              ({ label, query, icon: Icon }) => (

                <button
                  key={label}
                  type="button"
                  onClick={() => onSearch(query)}
                  className="group flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-[#151222] p-4 transition hover:-translate-y-1 hover:border-violet-500/50"
                >

                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-violet-500/10 text-violet-400 transition group-hover:bg-violet-500/25">
                    <Icon className="h-6 w-6" />
                  </span>

                  <span className="text-xs font-semibold text-slate-200">
                    {label}
                  </span>

                </button>

              )
            )}

          </div>
        </section>

        {/* SEARCH HISTORY */}

        {searchHistory.length > 0 && (
          <section className="pl-home-history" aria-labelledby="recent-heading">

            <div className="mb-4 flex items-center justify-between">

              <h2
                id="recent-heading"
                className="text-xl font-bold text-white"
              >
                Recently Compared
              </h2>

              <button
                type="button"
                onClick={() => onNavigateTab("history")}
                className="flex items-center gap-1 text-sm font-semibold text-violet-400"
              >
                History
                <ChevronRight className="h-4 w-4" />
              </button>

            </div>

            <div className="space-y-3">

              {searchHistory.slice(0, 3).map((item) => (

                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    onSearch(
                      item.resultData?.detectedProductName ||
                        item.productName
                    )
                  }
                  className="flex w-full items-center gap-4 rounded-2xl border border-white/10 bg-[#151222] p-4 text-left transition hover:border-violet-500/40"
                >

                  <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-violet-500/10">

                    {item.imageUri ? (
                      <img
                        decoding="async" src={item.imageUri}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Zap className="h-5 w-5 text-violet-400" />
                    )}

                  </span>

                  <span className="min-w-0 flex-1">

                    <span className="block truncate text-sm font-bold text-white">
                      {item.productName}
                    </span>

                    <span className="mt-1 block text-xs text-slate-400">
                      From {formatPrice(item.cheapestPrice)} at{" "}
                      {item.bestPlatform}
                    </span>

                  </span>

                  <ChevronRight className="h-5 w-5 shrink-0 text-violet-400" />

                </button>

              ))}

            </div>

          </section>
        )}

      </div>
    </div>
  );
};
