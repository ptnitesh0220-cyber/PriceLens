// Keep the profile options and shopping-provider allowlist in sync.
const STORES = [
  { name: "Amazon", domains: ["amazon.in"], aliases: ["Amazon India", "Amazon.com", "Amazon.in Seller", "Amazon Marketplace", "Amazon.in Marketplace"] },
  { name: "Flipkart", domains: ["flipkart.com"], aliases: [] },
  { name: "Meesho", domains: ["meesho.com"], aliases: [] },
  { name: "Ajio", domains: ["ajio.com"], aliases: [] },
  { name: "Myntra", domains: ["myntra.com"], aliases: [] },
  { name: "Croma", domains: ["croma.com"], aliases: ["Croma India"] },
  { name: "Reliance Digital", domains: ["reliancedigital.in"], aliases: ["Reliance Digital India"] },
  { name: "Tata CLIQ", domains: ["tatacliq.com", "tatacliqfashion.com", "tatacliqluxury.com"], aliases: ["Tata CLIQ Fashion", "Tata CLIQ Luxury"] },
  { name: "Nykaa", domains: ["nykaa.com", "nykaafashion.com"], aliases: ["Nykaa Fashion"] },
  { name: "JioMart", domains: ["jiomart.com"], aliases: [] },
  { name: "Apple Store", domains: ["apple.com"], aliases: ["Apple", "Apple India", "Apple Online Store", "Apple Official Store", "Apple Store Online", "Apple India Store"] },
  { name: "Samsung Store", domains: ["samsung.com"], aliases: ["Samsung", "Samsung India", "Samsung Shop", "Samsung Official Store", "Samsung Online Store", "Samsung India Store"] },
];

export const STORE_OPTIONS = STORES.map(store => store.name);

function storeKey(value: string): string {
  return value.trim().toLowerCase().replace(/^www\./, "").replace(/[^a-z0-9]/g, "");
}

export function getStoreName(source: unknown): string | undefined {
  if (typeof source !== "string") return undefined;
  // Shopping providers sometimes append a seller/location qualifier to the retailer.
  // Only accept an exact known store name or a clearly separated qualifier.
  const base = source.trim().replace(/\s+(?:-|–|—|\||·)\s+(?:seller|marketplace|official store|online store|india)$/i, "").replace(/\s*\((?:seller|marketplace|official store|online store|india)\)\s*$/i, "");
  const keys = [storeKey(source), storeKey(base)];
  return STORES.find(store =>
    [store.name, ...store.aliases, ...store.domains].some(value =>
      keys.includes(storeKey(value)) || keys.includes(storeKey(value + " India"))
    )
  )?.name;
}

export function isStoreLink(storeName: string, link: string | undefined): boolean {
  if (!link) return false;
  const store = STORES.find(item => item.name === storeName);
  if (!store) return false;
  try {
    const url = new URL(link);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    return store.domains.some(domain => host === domain || host.endsWith("." + domain));
  } catch {
    return false;
  }
}

export function getStoreFromLink(link: string | undefined): string | undefined {
  return STORES.find(store => isStoreLink(store.name, link))?.name;
}

export function isOfficialBrandStore(storeName: string): boolean {
  return storeName === "Apple Store" || storeName === "Samsung Store";
}


// Store search is a fallback, never a guessed product-detail URL.
const storeSearch: Record<string, (q: string) => string> = {
  Amazon: q => "https://www.amazon.in/s?k=" + q,
  Flipkart: q => "https://www.flipkart.com/search?q=" + q,
  Meesho: q => "https://www.meesho.com/search?q=" + q + "&searchType=manual",
  Ajio: q => "https://www.ajio.com/search/?text=" + q,
  Myntra: q => "https://www.myntra.com/" + q.replace(/%20/g, "-") + "?rawQuery=" + q,
  Croma: q => "https://www.croma.com/searchB?q=" + q,
  "Reliance Digital": q => "https://www.reliancedigital.in/search?q=" + q,
  "Tata CLIQ": q => "https://www.tatacliq.com/search/?searchCategory=all&text=" + q,
  Nykaa: q => "https://www.nykaa.com/search/result/?q=" + q,
  JioMart: q => "https://www.jiomart.com/search/" + q,
  "Apple Store": q => "https://www.apple.com/in/search/" + q + "?src=globalnav",
  "Samsung Store": q => "https://www.samsung.com/in/search/?searchvalue=" + q,
};

export function isGoogleShoppingLink(link: string | undefined): boolean {
  try {
    const host = new URL(link || "").hostname;
    return /(^|\.)google\.(?:com|co\.in|co\.uk|[a-z]{2})$/i.test(host) ||
      /(^|\.)googleadservices\.com$/i.test(host);
  } catch { return false; }
}

function safeWebLink(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  let value = raw.trim().replace(/&amp;/g, "&");
  if (value.startsWith("//")) value = "https:" + value;
  else if (/^\/(?:url|shopping|aclk)(?:[/?]|$)/.test(value)) value = "https://www.google.com" + value;
  else if (/^[\w.-]+\.[a-z]{2,}(?:[/?]|$)/i.test(value)) value = "https://" + value;
  try {
    const u = new URL(value);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || u.port) return undefined;
    u.protocol = "https:";
    return u.href;
  } catch { return undefined; }
}

function storeListingKind(link: string): "product" | "search" | "store" {
  const url = new URL(link);
  if (/(?:^|\/)(?:search(?:b|result)?|s)(?:\/|$)/i.test(url.pathname) ||
      ["rawQuery", "searchvalue", "searchCategory", "searchType"].some(key => url.searchParams.has(key))) return "search";
  if (/^\/(?:in\/?)?(?:shop\/?)?$/i.test(url.pathname)) return "store";
  return "product";
}

// Only unwrap explicit destinations; never fetch arbitrary redirect URLs on the server.
export function merchantLink(platform: string, ...rawLinks: unknown[]): string | undefined {
  const store = getStoreName(platform);
  let fallback: string | undefined;
  for (const raw of rawLinks) {
    const link = safeWebLink(raw);
    if (!link) continue;
    const u = new URL(link);
    let candidate = link;
    if (isGoogleShoppingLink(link)) {
      const target = u.searchParams.get("adurl") || u.searchParams.get("url") ||
        (u.pathname === "/url" ? u.searchParams.get("q") : null);
      candidate = safeWebLink(target) || "";
    }
    if (!candidate || isGoogleShoppingLink(candidate)) continue;
    if (store && !isStoreLink(store, candidate)) continue;
    // Do not let a generic store search mask a later product URL.
    if (storeListingKind(candidate) === "product") return candidate;
    fallback ||= candidate;
  }
  return fallback;
}

export function getStoreDestination(platform: string, title: string, ...rawLinks: unknown[]): { url: string; kind: "product" | "search" | "store" | "shopping" } | undefined {
  const store = getStoreName(platform);
  const direct = merchantLink(platform, ...rawLinks);
  if (direct && storeListingKind(direct) === "product") return { url: direct, kind: "product" };
  if (store && title.trim()) return { url: storeSearch[store](encodeURIComponent(title.trim())), kind: "search" };
  if (direct) return { url: direct, kind: storeListingKind(direct) };
  // Keep non-preferred stores visible; label their Google fallback honestly.
  if (!store) {
    for (const raw of rawLinks) {
      const link = safeWebLink(raw);
      if (link && isGoogleShoppingLink(link)) return { url: link, kind: "shopping" };
    }
  }
  return undefined;
}

export function storeDestinationLabel(platform: string, kind: "product" | "search" | "store" | "shopping" | undefined): string {
  switch (kind) {
    case "product": return "View on " + platform;
    case "search": return "Search on " + platform;
    case "store": return "Visit " + platform;
    case "shopping": return "View on Google";
    default: return "Link unavailable";
  }
}
