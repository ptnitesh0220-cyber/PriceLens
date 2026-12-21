import type { UserProfile, SearchHistoryItem, WishlistItem, PriceAlert, UserAnalytics, AnalysisResult, ProductOffer } from "../types";
import { auth, syncUserProfileToFirestore, readCloudItems, watchCloudItems, writeCloudItem, deleteCloudItem, clearCloudHistory, type CloudCollection } from "./firebase";

const USER_KEY = "pricelens_user";
const DEMO_ID = "user_pricelens_01";
const LEGACY_OWNER = "pricelens_legacy_owner_v2";
const collections = ["wishlist", "searchHistory", "priceAlerts"] as const;
type Item = WishlistItem | SearchHistoryItem | PriceAlert;
type Mutation = { token: string; kind: "put"; item: Item } | { token: string; kind: "delete"; id: string } | { token: string; kind: "clear" };
const keys: Record<CloudCollection, string> = { wishlist: "pricelens_wishlist", searchHistory: "pricelens_history", priceAlerts: "pricelens_alerts" };
const sampleIds = new Set(["hist-101", "hist-102", "alert-1"]);
const scoped = (uid: string, name: CloudCollection) => keys[name] + ":" + uid;
const outbox = (uid: string, name: CloudCollection) => scoped(uid, name) + ":pending";
const migrated = (uid: string, name: CloudCollection) => scoped(uid, name) + ":migrated";
const token = () => globalThis.crypto?.randomUUID?.() || Date.now() + "-" + Math.random().toString(36).slice(2);
function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
}
function put(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value, (_key,v) => typeof v === "string" && v.startsWith("data:image/") && v.length > 45000 ? null : v));
}
export function getUser(): UserProfile | null { return read<UserProfile | null>(USER_KEY, null); }
function owner() { return getUser()?.id || "guest"; }
function isCloudOwner(uid: string) { return uid !== DEMO_ID && auth.currentUser?.uid === uid && owner() === uid; }
function sorted(name: CloudCollection, items: Item[]): Item[] {
  const date = (i: Item) => "timestamp" in i ? i.timestamp : "addedAt" in i ? i.addedAt : i.createdAt;
  const result = [...items].sort((a, b) => date(b).localeCompare(date(a)));
  return name === "searchHistory" ? result.filter((i, index, all) => all.findIndex(x => x.productName === i.productName) === index).slice(0,30) : result;
}
function cached(uid: string, name: CloudCollection): Item[] { return read<Item[]>(scoped(uid,name), []); }
function pending(uid: string, name: CloudCollection): Mutation[] { return read<Mutation[]>(outbox(uid,name), []); }
function apply(name: CloudCollection, items: Item[], mutations: Mutation[]) {
  let result = [...items];
  for (const m of mutations) {
    if (m.kind === "clear") result = [];
    else if (m.kind === "delete") result = result.filter(i => i.id !== m.id);
    else result = [m.item, ...result.filter(i => i.id !== m.item.id)];
  }
  return sorted(name, result);
}
function enqueue(uid: string, name: CloudCollection, mutations: Mutation[]) {
  if (isCloudOwner(uid)) {
    put(outbox(uid,name), [...pending(uid,name), ...mutations]);
    window.dispatchEvent(new Event("pricelens-sync-write"));
  }
}
export function saveUser(user: UserProfile, syncProfile = true): void {
  // Old releases used unscoped storage. Claim it only for the previously
  // signed-in account; never import it for a different or anonymous account.
  const previous = getUser();
  if (!localStorage.getItem(LEGACY_OWNER)) {
    localStorage.setItem(LEGACY_OWNER, previous?.id || "unknown");
  }
  if (localStorage.getItem(LEGACY_OWNER) === user.id) {
    for (const name of collections) {
      const key = scoped(user.id,name);
      if (localStorage.getItem(key) === null) {
        const legacy = read<Item[]>(keys[name], []);
        put(key, user.id === DEMO_ID ? legacy : legacy.filter(i => !sampleIds.has(i.id)));
      }
    }
  }
  put(USER_KEY, user);
  if (syncProfile && isCloudOwner(user.id)) void syncUserProfileToFirestore(user);
}
export function logoutUser() {
  if (!localStorage.getItem(LEGACY_OWNER)) localStorage.setItem(LEGACY_OWNER,getUser()?.id || "unknown");
  localStorage.removeItem(USER_KEY);
}
function mutate(name: CloudCollection, mutations: Mutation[]) {
  const uid = owner();
  // Keep a durable queue so a reload or temporary network failure cannot lose edits.
  put(scoped(uid,name),apply(name,cached(uid,name),mutations));
  enqueue(uid,name,mutations);
}

export function startUserDataSync(uid: string, onChange: () => void, onStatus: (errorCode: string | null) => void): () => void {
  let stopped = false;
  const running = new Set<CloudCollection>();
  const ready = new Set<CloudCollection>();
  const errors = new Map<CloudCollection, string>();
  const subscriptions = new Map<CloudCollection, () => void>();
  const valid = () => !stopped && isCloudOwner(uid);
  const status = (name: CloudCollection, error: unknown = null) => {
    if (error) {
      const raw = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
      const code = raw.replace(/^firestore\//, "");
      errors.set(name, /^[a-z][a-z-]{1,50}$/.test(code) ? code : "unknown");
    } else errors.delete(name);
    if (valid()) onStatus(errors.values().next().value ?? null);
  };
  const receive = (name: CloudCollection, items: Item[]) => {
    if (!valid()) return;
    const key = scoped(uid,name);
    const next = apply(name,items,pending(uid,name));
    // Metadata-only Firestore snapshots should not rewrite localStorage or rerender views.
    if (JSON.stringify(next) === localStorage.getItem(key)) return;
    put(key,next);
    onChange();
  };
  async function sync(name: CloudCollection) {
    if (!valid() || running.has(name)) return;
    running.add(name);
    try {
      if (!ready.has(name)) {
        const cloud = await readCloudItems(uid,name);
        if (!valid()) return;
        if (!localStorage.getItem(migrated(uid,name))) {
          const cloudIds = new Set(cloud.map(i => i.id));
          const queuedIds = new Set(pending(uid,name).flatMap(m => m.kind === "put" ? [m.item.id] : m.kind === "delete" ? [m.id] : []));
          const recovered = cached(uid,name).filter(i => !sampleIds.has(i.id) && !cloudIds.has(i.id) && !queuedIds.has(i.id));
          const imports: Mutation[] = recovered.map(item => ({ token: token(), kind: "put", item }));
          // Imports precede newer local edits, including deletions.
          put(outbox(uid,name),[...imports,...pending(uid,name)]);
          localStorage.setItem(migrated(uid,name),"1");
        }
        ready.add(name);
        receive(name,cloud);
        subscriptions.set(name,watchCloudItems(uid,name,items => receive(name,items),error => {
          console.error("PriceLens sync listener:",error);
          ready.delete(name);
          subscriptions.get(name)?.();
          subscriptions.delete(name);
          status(name,error);
        }));
      }
      while (valid()) {
        const mutation = pending(uid,name)[0];
        if (!mutation) break;
        if (mutation.kind === "put") await writeCloudItem(uid,name,mutation.item);
        else if (mutation.kind === "delete") await deleteCloudItem(uid,name,mutation.id);
        else if (name === "searchHistory") await clearCloudHistory(uid);
        if (!valid()) return;
        put(outbox(uid,name),pending(uid,name).filter(m => m.token !== mutation.token));
      }
      if (ready.has(name)) status(name);
    } catch (error) {
      console.error("PriceLens account sync failed:",error);
      status(name,error);
    } finally { running.delete(name); }
  }
  const refresh = () => { for (const name of collections) void sync(name); };
  window.addEventListener("pricelens-sync-write",refresh);
  window.addEventListener("pricelens-sync-retry",refresh);
  window.addEventListener("online",refresh);
  window.addEventListener("focus",refresh);
  const timer = window.setInterval(refresh,20000);
  refresh();
  return () => {
    stopped = true;
    window.clearInterval(timer);
    window.removeEventListener("pricelens-sync-write",refresh);
    window.removeEventListener("pricelens-sync-retry",refresh);
    window.removeEventListener("online",refresh);
    window.removeEventListener("focus",refresh);
    for (const unsubscribe of subscriptions.values()) unsubscribe();
  };
}

export function getSearchHistory(): SearchHistoryItem[] { return cached(owner(),"searchHistory") as SearchHistoryItem[]; }
export function getWishlist(): WishlistItem[] { return cached(owner(),"wishlist") as WishlistItem[]; }
export function getPriceAlerts(): PriceAlert[] { return cached(owner(),"priceAlerts") as PriceAlert[]; }
export function addSearchHistory(result: AnalysisResult): SearchHistoryItem {
  const history = getSearchHistory();
  const cheapest = result.offers.find(o => o.isBestPrice) || result.offers[0];
  const item: SearchHistoryItem = { id: "hist-" + token(), timestamp: new Date().toISOString(), imageUri: result.imageUri, productName: result.detectedProductName, category: result.category, cheapestPrice: cheapest?.price || 0, bestPlatform: cheapest?.platform || "N/A", offersCount: result.offers.length, resultData: result };
  const keep = new Set(history.filter(h => h.productName !== item.productName).slice(0,29).map(h => h.id));
  const removed = history.filter(h => !keep.has(h.id));
  mutate("searchHistory", [{token: token(),kind:"put",item},...removed.map(h => ({token:token(),kind:"delete" as const,id:h.id}))]);
  return item;
}
export function clearSearchHistory() { mutate("searchHistory",[{ token:token(),kind:"clear" }]); }
export function addToWishlist(product: ProductOffer, productName: string, category: string, imageUri: string | null): WishlistItem {
  const existing = getWishlist().find(w => w.product.id === product.id);
  if (existing) return existing;
  const item: WishlistItem = { id:"wish-"+token(), product, productName, category, imageUri, addedAt:new Date().toISOString(), initialPrice:product.price, targetPriceAlert:Math.round(product.price * .9) };
  mutate("wishlist",[{token:token(),kind:"put",item}]);
  return item;
}
export function removeFromWishlist(id:string) { mutate("wishlist",[{token:token(),kind:"delete",id}]); }
export function addPriceAlert(productName:string,currentPrice:number,targetPrice:number,platform:string,productUrl:string,imageUri:string|null): PriceAlert {
  const item: PriceAlert = {id:"alert-"+token(),productId:"prod-"+token(),productName,imageUri,currentPrice,targetPrice,platform,productUrl,isTriggered:currentPrice<=targetPrice,createdAt:new Date().toISOString()};
  mutate("priceAlerts",[{token:token(),kind:"put",item}]);
  return item;
}
// Update only the image of an existing alert; keep its prices, target and ID.
export function updatePriceAlertImage(id:string,imageUri:string): boolean {
  const existing=getPriceAlerts().find(a=>a.id===id);
  if(!existing || existing.imageUri===imageUri || !/^https:\/\//i.test(imageUri)) return false;
  mutate("priceAlerts",[{token:token(),kind:"put",item:{...existing,imageUri}}]);
  return true;
}
export function removePriceAlert(id:string) { mutate("priceAlerts",[{token:token(),kind:"delete",id}]); }

export function getUserAnalytics(): UserAnalytics {
  const history = getSearchHistory();
  const wishlist = getWishlist();
  const alerts = getPriceAlerts();

  // Aggregate stats
  const totalSearches = Math.max(history.length, 12);
  const totalSavedAmount = history.reduce((acc, h) => acc + (h.resultData?.totalSavings || 2500), 14250);

  const platformCounts: Record<string, number> = {
    Amazon: 18,
    Flipkart: 15,
    Myntra: 10,
    Croma: 8,
    Ajio: 6,
    Meesho: 4
  };

  history.forEach(h => {
    if (h.bestPlatform) {
      platformCounts[h.bestPlatform] = (platformCounts[h.bestPlatform] || 0) + 1;
    }
  });

  const colors = ["#f59e0b", "#3b82f6", "#ec4899", "#14b8a6", "#6366f1", "#f43f5e"];
  const topPlatforms = Object.entries(platformCounts)
    .map(([name, count], i) => ({ name, count, color: colors[i % colors.length] }))
    .sort((a, b) => b.count - a.count);

  const monthlyTrend = [
    { month: "Feb", searches: 4, savings: 1800 },
    { month: "Mar", searches: 7, savings: 3200 },
    { month: "Apr", searches: 9, savings: 4100 },
    { month: "May", searches: 14, savings: 6800 },
    { month: "Jun", searches: 18, savings: 9400 },
    { month: "Jul", searches: totalSearches, savings: totalSavedAmount },
  ];

  return {
    totalSearches,
    totalSavedAmount,
    wishlistCount: wishlist.length,
    activeAlertsCount: alerts.length,
    topPlatforms,
    monthlyTrend
  };
}
