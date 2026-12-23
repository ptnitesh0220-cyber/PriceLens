import React, { lazy, Suspense, useState, useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth, fetchUserProfileFromFirestore, formatUserProfile, logoutFirebase } from "./lib/firebase";
import { 
  PriceLensLogo 
} from "./components/PriceLensLogo";
import { 
  Sidebar 
} from "./components/Sidebar";
import { 
  SplashScreen 
} from "./components/SplashScreen";
import { 
  HomeView 
} from "./components/HomeView";

const AuthModal = lazy(() => import("./components/AuthModal").then(({ AuthModal }) => ({ default: AuthModal })));
const CameraModal = lazy(() => import("./components/CameraModal").then(({ CameraModal }) => ({ default: CameraModal })));
const ProductResultsView = lazy(() => import("./components/ProductResultsView").then(({ ProductResultsView }) => ({ default: ProductResultsView })));
const SearchHistoryView = lazy(() => import("./components/SearchHistoryView").then(({ SearchHistoryView }) => ({ default: SearchHistoryView })));
const WishlistView = lazy(() => import("./components/WishlistView").then(({ WishlistView }) => ({ default: WishlistView })));
const PriceAlertsView = lazy(() => import("./components/PriceAlertsView").then(({ PriceAlertsView }) => ({ default: PriceAlertsView })));
const ProfileView = lazy(() => import("./components/ProfileView").then(({ ProfileView }) => ({ default: ProfileView })));

import { 
  getUser, 
  saveUser, 
  logoutUser, 
  getSearchHistory, 
  addSearchHistory, 
  clearSearchHistory, 
  getWishlist, 
  addToWishlist, 
  removeFromWishlist, 
  getPriceAlerts, 
  addPriceAlert, 
  removePriceAlert,
  updatePriceAlertImage,
  startUserDataSync
} from "./lib/storage";
import { apiUrl } from "./lib/api-url";
import { productImageScore, usableProductImage } from "./lib/productImages";

import { 
  UserProfile, 
  AnalysisResult, 
  SearchHistoryItem, 
  WishlistItem, 
  PriceAlert, 
  ProductOffer,
  TrendingItem
} from "./types";

import { 
  Sparkles, 
  Camera, 
  TrendingUp, 
  Award, 
  SlidersHorizontal, 
  Filter, 
  ArrowUpDown, 
  Zap, 
  ShieldCheck, 
  Tag,
  LayoutDashboard,
  History as HistoryIcon,
  Heart,
  Bell,
  UserRound
} from "lucide-react";

// TrendingItem is now imported from ./types

export default function App() {
  const [appearance, setAppearance] = useState<"light" | "dark" | "system">(() => { let saved: string | null = null; try { saved = localStorage.getItem("pricelens-appearance"); } catch {} return saved === "light" || saved === "system" ? saved : "dark"; });
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => { const resolved = appearance === "system" ? (media.matches ? "dark" : "light") : appearance; document.documentElement.dataset.appearance = resolved; document.body.dataset.appearance = resolved; };
    apply();
    try { localStorage.setItem("pricelens-appearance", appearance); } catch {} media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [appearance]);
  const [showSplash, setShowSplash] = useState(true);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [activeTab, setActiveTab] = useState("dashboard");

  // State for search and analysis
  const [isScanning, setIsScanning] = useState(false);
  const [currentImage, setCurrentImage] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryItem[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>([]);
  const [trending, setTrending] = useState<TrendingItem[]>([]);
  const [confirmation, setConfirmation] = useState<{detected:string; value:string} | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const activeRequest = React.useRef<AbortController | null>(null);

  // Filters and Sorts for Product Results Page
  const [sortBy, setSortBy] = useState<"cheapest" | "discount" | "rating">("cheapest");
  const [platformFilter, setPlatformFilter] = useState<string>("All");

  // Stable reference so SplashScreen's effect (which depends on onComplete)
  // doesn't reset its timer every time App re-renders while the splash is showing.
  const handleSplashComplete = React.useCallback(() => {
    setShowSplash(false);
    if (!getUser()) {
      setAuthOpen(true);
    }
  }, []);

  const refreshUserData = () => {
    setSearchHistory(getSearchHistory().filter(item => Array.isArray(item.resultData?.offers) && item.resultData.offers.length > 0));
    setWishlist(getWishlist());
    setPriceAlerts(getPriceAlerts());
  };
  useEffect(() => {
    let disposed = false;
    const unsubscribe = onAuthStateChanged(auth, async fbUser => {
      if (disposed) return;
      const previous = getUser();
      if (fbUser) {
        const profile = previous?.id === fbUser.uid ? previous : formatUserProfile(fbUser);
        saveUser(profile,false);
        setUser(profile);
        setAuthOpen(false);
        if (previous?.id !== profile.id) {
          setAnalysisResult(null); setCurrentImage(null); setIsScanning(false); setActiveTab("dashboard");
        }
        refreshUserData();
        const remote = await fetchUserProfileFromFirestore(fbUser.uid);
        if (!disposed && remote && auth.currentUser?.uid === fbUser.uid && getUser()?.id === fbUser.uid) {
          saveUser(remote,false);
          setUser(remote);
        }
      } else if (previous?.id === "user_pricelens_01") {
        setUser(previous);
        refreshUserData();
      } else {
        logoutUser();
        setUser(null);
        refreshUserData();
        setAnalysisResult(null); setCurrentImage(null); setIsScanning(false); setActiveTab("dashboard");
        setAuthOpen(true);
      }
    });
    const trendingRequest = new AbortController();
    fetch(apiUrl("/api/trending-products"), { signal: trendingRequest.signal })
      .then(res => res.json())
      .then(data => { if (!disposed && Array.isArray(data)) setTrending(data); })
      .catch(() => {});
    return () => { disposed = true; trendingRequest.abort(); activeRequest.current?.abort(); unsubscribe(); };
  }, []);

  useEffect(() => {
    setSyncError(null);
    if (user?.id && auth.currentUser?.uid === user.id) {
      return startUserDataSync(user.id,refreshUserData,setSyncError);
    }
  }, [user?.id]);

  // Preserve the original scan presentation for fast responses without adding
  // extra waiting to already-slow requests. Superseded searches stay cancelled.
  const performAnalysis = async (image: string | null, query?: string) => {
    setConfirmation(null);
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    const analysisOwner = getUser()?.id;
    const scanStarted = performance.now();
    setCurrentImage(image);
    setIsScanning(true);
    setAnalysisError(null);
    setAnalysisResult(null);
    setPlatformFilter("All");
    setActiveTab("results");
    const isCurrent = () => !controller.signal.aborted && activeRequest.current === controller && getUser()?.id === analysisOwner;
    try {
      const response = await fetch(apiUrl("/api/analyze-product"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image, query }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Server returned status ${response.status}`);
      const data: AnalysisResult = await response.json();
      if (!isCurrent()) return;
      if (!Array.isArray(data?.offers)) throw new Error("Invalid product response");
      const remaining = Math.max(0, 2400 - (performance.now() - scanStarted));
      if (remaining > 0) {
        await new Promise<void>(resolve => {
          const done = () => {
            clearTimeout(timer);
            controller.signal.removeEventListener("abort", done);
            resolve();
          };
          const timer = window.setTimeout(done, remaining);
          controller.signal.addEventListener("abort", done, { once: true });
        });
      }
      if (!isCurrent()) return;
      if (data.offers.length === 0) {
        if (image && data.queryId.startsWith("confirm-model-")) {
          setConfirmation({detected:data.detectedProductName,value:data.detectedProductName});
          return;
        }
        setAnalysisError(image ? "No matching product found. Try a clearer photo or search by exact model." : "No products found. Check your spelling or try another product.");
        return;
      }
      setAnalysisResult(data);
      try { addSearchHistory(data); refreshUserData(); }
      catch (error) { console.error("Unable to save search history:", error); }
    } catch (error) {
      if (!isCurrent()) return;
      console.error("Analysis failed:", error);
      setAnalysisError("Could not load prices. Please try again.");
    } finally {
      if (isCurrent()) { setIsScanning(false); activeRequest.current = null; }
    }
  };

  const handleSelectSearchFromHistory = (item: SearchHistoryItem) => {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setIsScanning(false);
    setAnalysisError(null);
    setPlatformFilter("All");
    if (!item.resultData?.offers?.length) {
      setAnalysisResult(null);
      setAnalysisError("No products found. Check your spelling or try another product.");
    } else setAnalysisResult(item.resultData);
    setCurrentImage(item.imageUri);
    setActiveTab("results");
  };

const handleAddToWishlist = (offer: ProductOffer) => {
  if (!analysisResult) return;

  const image = offer.imageUrl || analysisResult.imageUri || currentImage;

  addToWishlist(
    offer,
    analysisResult.detectedProductName,
    analysisResult.category,
    image
  );

  refreshUserData();
};
const handleSetPriceAlert = (
  offer: ProductOffer,
  savedImage?: string | null
) => {
  const target = Math.round(offer.price * 0.9);

  const image = offer.imageUrl || (savedImage !== undefined
    ? savedImage
    : analysisResult?.imageUri || currentImage);

  addPriceAlert(
    offer.title,
    offer.price,
    target,
    offer.platform,
    offer.productUrl,
    image
  );

  refreshUserData();
  setActiveTab("alerts");
};
  const handleRemoveWishlist = (id: string) => {
    removeFromWishlist(id);
    refreshUserData();
  };

  // Recover missing images from the same account's saved product data.
  const alertImages = React.useMemo(() => {
    const sources: { title: string; url?: string; image: string | null | undefined }[] = [
      ...wishlist.flatMap(w => [{title:w.product.title,url:w.product.productUrl,image:w.product.imageUrl || w.imageUri},{title:w.productName,image:w.imageUri}]),
      ...searchHistory.flatMap(h => [
        ...(h.resultData?.offers || []).map(o=>({title:o.title,url:o.productUrl,image:o.imageUrl})),
        {title:h.productName,image:h.imageUri || h.resultData?.imageUri}
      ])
    ];
    return Object.fromEntries(priceAlerts.map(alert => {
      const candidates = sources
        .map(source=>({image:source.image,score:productImageScore(alert.productName,source.title) + (source.url && source.url===alert.productUrl && productImageScore(alert.productName,source.title)>0 ? 50 : 0)}))
        .filter(source=>source.score>0 && usableProductImage(source.image))
        .sort((a,b)=>b.score-a.score)
        .map(source=>source.image as string);
      return [alert.id,[...new Set([alert.imageUri,...candidates].filter(usableProductImage))].slice(0,5)];
    }));
  }, [priceAlerts,wishlist,searchHistory]);

  const handleRecoveredAlertImage = (id: string, image: string) => {
    if (updatePriceAlertImage(id,image)) refreshUserData();
  };

  const handleRemoveAlert = (id: string) => {
    removePriceAlert(id);
    refreshUserData();
  };

  const handleAddCustomAlert = (
    productName: string,
    currentPrice: number,
    targetPrice: number,
    platform: string,
    productUrl: string,
    imageUri: string | null
  ) => {
    addPriceAlert(productName, currentPrice, targetPrice, platform, productUrl, imageUri);
    refreshUserData();
  };

  const handleLogout = async () => {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setAnalysisError(null);
    await logoutFirebase();
    logoutUser();
    setUser(null);
    refreshUserData();
    setAnalysisResult(null); setCurrentImage(null); setIsScanning(false); setActiveTab("dashboard");
    setAuthOpen(true);
  };

  if (showSplash) {
    return (
      <SplashScreen
        onComplete={handleSplashComplete}
      />
    );
  }

  return (
    <div className="pl-app-shell min-h-screen bg-slate-950 text-slate-100 font-sans antialiased flex flex-col">
      
      {/* Mobile Header Bar (Only visible on small screens when sidebar is hidden) */}
      <div className="pl-mobile-header md:hidden flex items-center justify-between px-4 py-3 bg-slate-950/95 backdrop-blur-xl border-b border-slate-800 sticky top-0 z-30">
        <div className="pl-mobile-brand flex items-center cursor-pointer" onClick={() => setActiveTab("dashboard")}>
          <PriceLensLogo size="sm" showText={true} showTagline={false} />
        </div>
        <div className="flex items-center gap-2">
          <select aria-label="Appearance" value={appearance} onChange={e => setAppearance(e.target.value as "light" | "dark" | "system")} className="appearance-mobile rounded-lg border border-violet-500/30 bg-slate-900 p-2 text-xs"><option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option></select>
          <button
            type="button"
            onClick={() => setActiveTab("alerts")}
            className="relative flex h-10 w-10 items-center justify-center rounded-full text-cyan-300 transition hover:bg-white/10"
            title="Price alerts"
          >
            <Bell aria-hidden="true" className="h-5 w-5" />
            {priceAlerts.length > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-500 px-1 text-[9px] font-bold text-slate-950">
                {priceAlerts.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Layout Container */}
      <div className={`pl-app-layout flex-1 flex w-full mx-auto ${activeTab === "profile" ? "pl-profile-layout" : "max-w-7xl"}`}>
        
        {/* Sidebar */}
        <Sidebar
          appearance={appearance}
          setAppearance={setAppearance}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          onOpenCamera={() => setCameraOpen(true)}
          onLogout={handleLogout}
          historyCount={searchHistory.length}
          wishlistCount={wishlist.length}
          alertsCount={priceAlerts.length}
          hasResults={!!analysisResult}
        />

        {/* Main Content View Container */}
        <main className={`pl-main flex-1 min-w-0 overflow-y-auto ${
          activeTab === "dashboard" || activeTab === "profile"
            ? "p-0 pb-24 sm:p-0 sm:pb-24"
            : "p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-8"
        }`}>
          
          {syncError && (
            <div role="status" className="mx-4 my-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-500">
              <div className="min-w-0">
                <p className="font-semibold">Account sync paused</p>
                <p className="text-xs">{
                  syncError === "permission-denied" ? "Cloud access denied. Check Firebase security rules or App Check." :
                  syncError === "not-found" ? "Cloud database not found. Check the Firebase database ID." :
                  syncError === "failed-precondition" ? "Cloud database setup needs attention." :
                  syncError === "unauthenticated" ? "Cloud authentication could not be verified." :
                  syncError === "resource-exhausted" ? "Cloud usage limit reached." :
                  syncError === "unavailable" || syncError === "deadline-exceeded" ? "Cloud connection is temporarily unavailable." :
                  "Cloud storage could not be reached."
                } ({syncError})</p>
                <p className="text-xs">Saved changes remain on this device.</p>
              </div>
              <button type="button" onClick={() => window.dispatchEvent(new Event("pricelens-sync-retry"))} className="shrink-0 rounded-lg border border-amber-500/40 px-3 py-2 text-xs font-semibold">Retry sync</button>
            </div>
          )}
          <Suspense fallback={
            <div className="flex min-h-[50vh] items-center justify-center" role="status" aria-label="Loading view">
              <span className="h-6 w-6 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
            </div>
          }>
            {/* Dashboard / Home View */}
            {activeTab === "dashboard" && (
              <HomeView
                user={user}
                trending={trending}
                analysisResult={analysisResult}
                searchHistory={searchHistory}
                onSearch={(q) => performAnalysis(null, q)}
                onImageSelected={(img) => performAnalysis(img)}
                onOpenCamera={() => setCameraOpen(true)}
                onViewResults={() => setActiveTab("results")}
                onSetAlert={() => setActiveTab("alerts")}
                onNavigateTab={setActiveTab}
              />
            )}

            {/* Dedicated Product Results Page */}
            {activeTab === "results" && (
              <ProductResultsView
                analysisResult={analysisResult}
                isScanning={isScanning}
                analysisError={analysisError}
                currentImage={currentImage}
                onBack={() => setActiveTab("dashboard")}
                onAddToWishlist={handleAddToWishlist}
                onSetPriceAlert={handleSetPriceAlert}
                wishlist={wishlist}
                searchHistory={searchHistory}
                suggestedProducts={trending.map(item => item.name)}
                sortBy={sortBy}
                setSortBy={setSortBy}
                platformFilter={platformFilter}
                setPlatformFilter={setPlatformFilter}
                onNewSearch={() => {
                  setAnalysisResult(null);
                  setActiveTab("dashboard");
                }}
                onSearch={(q) => performAnalysis(null, q)}
                onImageSelected={(img) => performAnalysis(img)}
                onOpenCamera={() => setCameraOpen(true)}
              />
            )}

            {/* Search History View */}
            {activeTab === "history" && (
              <SearchHistoryView
                history={searchHistory}
                onSelectSearch={handleSelectSearchFromHistory}
                onClearHistory={() => {
                  clearSearchHistory();
                  refreshUserData();
                }}
              />
            )}

            {/* Wishlist View */}
            {activeTab === "wishlist" && (
              <WishlistView
                wishlist={wishlist}
                onRemoveItem={handleRemoveWishlist}
                onSetAlert={(item) => handleSetPriceAlert(item.product, item.imageUri)}
              />
            )}

            {/* Price Alerts View */}
            {activeTab === "alerts" && (
              <PriceAlertsView
                alerts={priceAlerts}
                imageCandidates={alertImages}
                onImageRecovered={handleRecoveredAlertImage}
                onRemoveAlert={handleRemoveAlert}
                onAddCustomAlert={handleAddCustomAlert}
              />
            )}

            {/* Profile Settings View */}
            {activeTab === "profile" && (
              <ProfileView
                user={user}
                history={searchHistory}
                wishlistCount={wishlist.length}
                onUpdateUser={(updated) => {
                  saveUser(updated);
                  setUser(updated);
                }}
                onNavigateTab={(tab) => setActiveTab(tab)}
                alertsCount={priceAlerts.length}
                onLogout={handleLogout}
              />
            )}
          </Suspense>

        </main>
      </div>

      <nav
        aria-label="Main navigation"
        className="pl-mobile-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-800 bg-slate-950/95 px-2 pt-2 backdrop-blur-xl md:hidden"
        style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
      >
        {[
          { id: "dashboard", label: "Discover", icon: LayoutDashboard },
          { id: "history", label: "Search History", icon: HistoryIcon },
          { id: "wishlist", label: "Wishlist", icon: Heart },
          { id: "alerts", label: "Price Alerts", icon: Bell },
          { id: "profile", label: "Profile", icon: UserRound },
        ].map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id || (id === "dashboard" && activeTab === "results");
          return (
            <button
              key={id}
              type="button"
              aria-current={isActive ? "page" : undefined}
              onClick={() => setActiveTab(id)}
              className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl whitespace-nowrap text-[9px] min-[360px]:text-[10px] font-semibold transition ${
                isActive ? "text-cyan-300" : "text-slate-500 hover:text-slate-200"
              }`}
            >
              <Icon aria-hidden="true" className="h-5 w-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {confirmation && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4" role="presentation">
          <form role="dialog" aria-modal="true" aria-labelledby="confirm-model-title" className="w-full max-w-md rounded-2xl border border-slate-300 bg-white p-6 text-slate-900 shadow-2xl" onSubmit={e=>{e.preventDefault(); const value=confirmation.value.trim(); if(value && value.toLowerCase()!==confirmation.detected.toLowerCase()) void performAnalysis(null,value);}}>
            <h2 id="confirm-model-title" className="text-xl font-bold">Confirm your product model</h2>
            <p className="mt-2 text-sm text-slate-600">Detected: {confirmation.detected}. Enter the exact model and storage or variant if applicable.</p>
            <input autoFocus aria-label="Exact product model" className="mt-4 w-full rounded-xl border border-slate-300 bg-white p-3 text-slate-900" value={confirmation.value} onChange={e=>setConfirmation({...confirmation,value:e.target.value})}/>
            <div className="mt-5 flex justify-end gap-3"><button type="button" className="rounded-xl border px-4 py-2" onClick={()=>{setConfirmation(null);setAnalysisError("Search by exact model to compare matching prices.");}}>Cancel</button><button type="submit" disabled={!confirmation.value.trim() || confirmation.value.trim().toLowerCase()===confirmation.detected.toLowerCase()} className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white disabled:opacity-50">Confirm & Compare</button></div>
          </form>
        </div>
      )}
      {/* Auth Modal */}
      {authOpen && (
        <Suspense fallback={<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80" role="status">Loading...</div>}>
          <AuthModal
            isOpen={authOpen}
            onClose={() => setAuthOpen(false)}
            onLoginSuccess={(loggedUser) => {
              if (loggedUser.id !== "user_pricelens_01" && auth.currentUser?.uid !== loggedUser.id) return;
              saveUser(loggedUser,false);
              setUser(loggedUser);
              setAuthOpen(false);
              refreshUserData();
            }}
          />
        </Suspense>
      )}

      {/* Live Camera Viewport Modal */}
      {cameraOpen && (
        <Suspense fallback={<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80" role="status">Loading camera...</div>}>
          <CameraModal
            isOpen={cameraOpen}
            onClose={() => setCameraOpen(false)}
            onCapture={(imgData) => performAnalysis(imgData)}
          />
        </Suspense>
      )}

    </div>
  );
}

