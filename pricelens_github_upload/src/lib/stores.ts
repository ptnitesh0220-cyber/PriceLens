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
