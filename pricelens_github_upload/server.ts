import express from "express";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { getStoreName, getStoreFromLink, isStoreLink, isOfficialBrandStore } from "./src/lib/stores";
import { productImageScore, usableProductImage, compactProductModelQuery } from "./src/lib/productImages";
import { dbManager, UserRecord, WishlistRecord, SearchHistoryRecord, PriceAlertRecord } from "./src/lib/db";

dotenv.config();

const app = express();
// Set only when the deployment has a known trusted reverse proxy hop count.
if (/^[1-3]$/.test(process.env.TRUST_PROXY_HOPS || "")) app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "25mb" }));

const allowedOrigins = new Set([
  "https://localhost",
  ...(process.env.CORS_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean),
]);

app.use((req, res, next) => {
  const origin = req.get("Origin");
  res.vary("Origin");

  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }

  if (req.method === "OPTIONS") {
    res.sendStatus(!origin || allowedOrigins.has(origin) ? 204 : 403);
    return;
  }

  next();
});

// Helper to get GoogleGenAI client safely
function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === "") return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Category price scaling engine for realistic online market data
function estimateCategoryBasePrice(category: string, query?: string): number {
  const lower = (query || "").toLowerCase();
  
  if (lower.includes("iphone 15 pro") || lower.includes("s24 ultra") || lower.includes("macbook pro")) {
    return 134900;
  }
  if (lower.includes("iphone") || lower.includes("s24") || lower.includes("macbook") || lower.includes("galaxy s")) {
    return 65900;
  }
  if (lower.includes("laptop") || lower.includes("dell xps") || lower.includes("hp spectre")) {
    return 54990;
  }
  if (lower.includes("sony wh") || lower.includes("airpods pro") || lower.includes("bose")) {
    return 24900;
  }
  if (lower.includes("shoe") || lower.includes("sneaker") || lower.includes("jordan") || lower.includes("nike") || lower.includes("adidas")) {
    return 8995;
  }
  if (lower.includes("watch") || lower.includes("garmin") || lower.includes("fitbit")) {
    return 19990;
  }
  if (lower.includes("earbud") || lower.includes("headphone") || lower.includes("boat")) {
    return 2499;
  }

  switch (category) {
    case "Smartphones & Mobile": return 32990;
    case "Computers & Laptops": return 49990;
    case "Audio & Sound":
    case "Audio & Headphones": return 12990;
    case "Wearables & Smartwatches": return 14990;
    case "Footwear & Fashion": return 5990;
    case "Home Appliances": return 24990;
    default: return 14990;
  }
}

// Smart extraction fallback when AI service is offline or restricted
function extractSmartProductInfo(query?: string, image?: string) {
  let detectedProductName = "Smart Consumer Product";
  let detectedBrand = "Verified Brand";
  let category = "Electronics & Lifestyle";
  let keyFeatures = [
    "Authentic multi-store warranty",
    "Verified seller ratings",
    "Fast express shipping available"
  ];

  if (query && query.trim().length > 0) {
    const q = query.trim();
    detectedProductName = q.charAt(0).toUpperCase() + q.slice(1);

    const lower = q.toLowerCase();
    if (lower.includes("nike") || lower.includes("adidas") || lower.includes("puma") || lower.includes("shoe") || lower.includes("sneaker") || lower.includes("jordan")) {
      category = "Footwear & Fashion";
      detectedBrand = lower.includes("nike") ? "Nike" : lower.includes("adidas") ? "Adidas" : lower.includes("puma") ? "Puma" : "Sportswear";
      keyFeatures = ["Cushioned responsive midsole", "Breathable mesh upper", "High-traction rubber outsole"];
    } else if (lower.includes("sony") || lower.includes("airpod") || lower.includes("headphone") || lower.includes("earbud") || lower.includes("audio") || lower.includes("speaker") || lower.includes("bose")) {
      category = "Audio & Sound";
      detectedBrand = lower.includes("sony") ? "Sony" : lower.includes("apple") ? "Apple" : lower.includes("bose") ? "Bose" : "Premium Sound";
      keyFeatures = ["Active Noise Cancellation (ANC)", "High-resolution audio playback", "30-hour battery life"];
    } else if (lower.includes("iphone") || lower.includes("samsung") || lower.includes("pixel") || lower.includes("phone") || lower.includes("mobile") || lower.includes("oneplus")) {
      category = "Smartphones & Mobile";
      detectedBrand = lower.includes("iphone") || lower.includes("apple") ? "Apple" : lower.includes("samsung") ? "Samsung" : lower.includes("pixel") ? "Google" : "OnePlus";
      keyFeatures = ["Ultra HD OLED Display", "Pro-grade camera sensors", "All-day intelligent battery"];
    } else if (lower.includes("laptop") || lower.includes("macbook") || lower.includes("dell") || lower.includes("hp") || lower.includes("lenovo")) {
      category = "Computers & Laptops";
      detectedBrand = lower.includes("macbook") || lower.includes("apple") ? "Apple" : lower.includes("dell") ? "Dell" : lower.includes("hp") ? "HP" : "Lenovo";
      keyFeatures = ["Fast multi-core processor", "High-speed SSD storage", "Ultra-thin aluminum chassis"];
    } else if (lower.includes("watch") || lower.includes("garmin") || lower.includes("fitbit")) {
      category = "Wearables & Smartwatches";
      detectedBrand = lower.includes("apple") ? "Apple" : lower.includes("samsung") ? "Samsung" : lower.includes("garmin") ? "Garmin" : "Fitness Tech";
      keyFeatures = ["Heart rate & SpO2 monitoring", "Water resistance up to 50m", "Customizable watch faces"];
    }
  } else if (image) {
    detectedProductName = "Studio Wireless Headphones";
    detectedBrand = "Audio Pro";
    category = "Audio & Wearables";
    keyFeatures = [
      "Ergonomic acoustic fit",
      "USB-C fast charge support",
      "Dual noise-isolating microphones"
    ];
  }

  return { detectedProductName, detectedBrand, category, keyFeatures };
}

// Default realistic offers generator when exact catalog match is not triggered
function generateRealisticOffers(productName: string, category: string) {
  const basePrice = estimateCategoryBasePrice(category, productName);
  
  const platforms = [
    { name: "Amazon", logo: "amazon", domain: "amazon.in" },
    { name: "Flipkart", logo: "flipkart", domain: "flipkart.com" },
    { name: "Myntra", logo: "myntra", domain: "myntra.com" },
    { name: "Ajio", logo: "ajio", domain: "ajio.com" },
    { name: "Croma", logo: "croma", domain: "croma.com" },
    { name: "Tata CLIQ", logo: "tatacliq", domain: "tatacliq.com" }
  ];

  // Pick 4 to 5 platforms
  const selected = platforms.slice(0, 5);

  let offers = selected.map((p, idx) => {
    const priceVariance = (idx * 0.04) + ((idx % 2 === 0 ? -1 : 1) * 0.02);
    const price = Math.round(basePrice * (1 + priceVariance));
    const discountPct = 15 + (idx * 3);
    const originalPrice = Math.round(price / (1 - discountPct / 100));
    const rating = +(4.3 + (idx * 0.1)).toFixed(1);
    const reviewCount = 1200 + (idx * 850);
    
    const deliveries = [
      "Free Express Delivery by Tomorrow",
      "Standard Delivery in 2 Days",
      "Free Shipping - Delivery by Friday",
      "Same Day Store Delivery",
      "Standard Delivery in 3 Days"
    ];

    const encodedQuery = encodeURIComponent(productName);
    const productUrl = `https://www.${p.domain}/search?q=${encodedQuery}`;

    return {
      id: `offer-${p.name.toLowerCase()}-${Date.now()}-${idx}`,
      platform: p.name,
      platformLogo: p.logo,
      title: `${productName} (${p.name} Verified Deal)`,
      price,
      originalPrice,
      discountPct,
      rating,
      reviewCount,
      deliveryInfo: deliveries[idx % deliveries.length],
      productUrl,
      isBestPrice: false,
      stockStatus: idx === 3 ? "Only 3 left" : "In Stock",
    };
  });

  // Sort offers by price ascending
  offers.sort((a, b) => a.price - b.price);
  if (offers.length > 0) {
    offers[0].isBestPrice = true;
  }

  const min = offers[0]?.price || basePrice;
  const max = offers[offers.length - 1]?.price || basePrice;
  const avg = Math.round(offers.reduce((s, o) => s + o.price, 0) / (offers.length || 1));
  const highestOriginal = Math.max(...offers.map(o => o.originalPrice || basePrice));

  return {
    offers,
    priceRange: { min, max, avg },
    totalSavings: Math.max(0, max - min),
  };
}


// ----------------------------------------------------
// LIVE PRICES (Google Shopping via SerpApi). Needs SERPAPI_KEY env var.
// Falls back to the estimated offers below when the key is missing or the call fails.
// ----------------------------------------------------
const liveCache = new Map<string, { at: number; data: any }>();
const LIVE_CACHE_MS = 10 * 60 * 1000;
const LIVE_CACHE_LIMIT = 200;
const liveInFlight = new Map<string, Promise<any>>();

function cleanStoreName(source: unknown): string {
  return getStoreName(source) || "";
}

// Filter before selecting the cheapest listing per retailer.
function iphoneIdentity(value: string) {
  const v=value.toLowerCase().replace(/[-–]/g," ");
  const m=v.match(/\biphone\s*(\d{1,2}|se|xr|xs|x)(?:\s*(pro\s*max|pro|plus|mini|max|e))?\b/);
  if(!m)return null;
  const storage=v.match(/\b(\d+)\s*(gb|tb)\b/);
  return {model:m[1]+(m[2]||"").replace(/\s/g,""),storage:storage?Number(storage[1])*(storage[2]==="tb"?1024:1):null};
}
function normalizeMatch(v:string) {
  return v.toLowerCase().normalize("NFKC").replace(/(\d+)\s*(gb|tb|mah|w|hz|inch|inches|mm)\b/g,"$1$2").replace(/[^a-z0-9]+/g," ").trim();
}
function galaxyIdentity(v:string) {
  const m=normalizeMatch(v).match(/\b(?:galaxy\s*)?([sazmfg])\s*(\d{1,2})(?:\s*(ultra|plus|fe|edge|lite))?\b/);
  return m?m[1]+m[2]+(m[3]||""):null;
}
// Accept explicit storage evidence from structured product attributes, never from the search query.
function storageEvidence(item:any): number[] {
  const values:string[]=[String(item?.title||"")];
  for(const key of ["storage","storage_capacity","internal_storage","capacity"]){
    if(typeof item?.[key]==="string")values.push(item[key]);
  }
  for(const field of [item?.specifications,item?.attributes]){
    if(!field||typeof field!=="object")continue;
    if(Array.isArray(field)){
      for(const entry of field){
        if(entry&&/^(?:internal )?storage(?: capacity)?$|^rom$/i.test(String(entry.name||entry.label||entry.key||"").trim()))values.push(String(entry.value||""));
      }
    }else{
      for(const [key,value] of Object.entries(field)){
        if(/^(?:internal )?storage(?: capacity)?$|^rom$/i.test(key.replace(/_/g," ").trim())&&typeof value==="string")values.push(value);
      }
    }
  }
  return [...new Set(values.flatMap(v=>Array.from(v.normalize("NFKC").matchAll(/\b(\d+)\s*(gb|tb)\b/gi),m=>Number(m[1])*(m[2].toLowerCase()==="tb"?1024:1))))];
}
function matchingOffer(query:string,item:any):boolean {
  const title=String(item?.title||"");
  const q=normalizeMatch(query),t=normalizeMatch(title);
  if(!q||!t)return false;
  const accessory=/\b(case|cover|protector|skin|bumper|tempered glass|charger|cable|replacement|dummy|housing|screen guard|back glass|lens guard|sticker|wrap|display assembly|spare parts|adapter|remote control|mount|stand|strap|pouch|sleeve|ear pads|ear tips)\b/;
  const requestedAccessory=accessory.test(q);
  const jewelry=/\b(earrings?|jhumkas?|necklaces?|rings?|bracelets?|pendants?|bangles?|chains?)\b/;
  if(jewelry.test(q)&&/\bgold\b/.test(q)){
    const imitation=/\b(plated|gold tone|gold toned|gold colour|gold color|imitation|artificial|gold filled|vermeil|fashion jewellery)\b/;
    if(imitation.test(t)!==imitation.test(q))return false;
    const purity=(v:string)=>v.match(/\b(9|10|14|18|22|24)\s*(?:k|kt|karat|carat)\b/)?.[1] || v.match(/\b(375|417|585|750|916|999)\b/)?.[1];
    const p=purity(q), actual=purity(t);
    const equivalent:Record<string,string>={"375":"9","417":"10","585":"14","750":"18","916":"22","999":"24"};
    if(p&&(!actual||(equivalent[p]||p)!==(equivalent[actual]||actual)))return false;
  }
  if(!requestedAccessory&&(accessory.test(t)||/\bcompatible with\b/.test(t)))return false;
  const used=/\b(refurbished|renewed|pre owned|preowned|used|second hand|open box|unboxed|reconditioned|fair grade|certified pre owned)\b/;
  const evidence=normalizeMatch([title,item.condition,item.product_condition,item.productCondition,item.second_hand?"used":"",item.is_refurbished?"refurbished":"",item.snippet,item.description,item.source,...(Array.isArray(item.extensions)?item.extensions:[]),...(Array.isArray(item.badges)?item.badges:[])].map(v=>typeof v==="object"?JSON.stringify(v):String(v||"")).join(" "));
  if(used.test(evidence)!==used.test(q))return false;
  if(!used.test(q)&&/\b(circle hq)\b/.test(normalizeMatch(String(item.source||"")))&&!/\b(brand new|factory sealed)\b/.test(evidence))return false;
  const carrier=/\b(verizon|t mobile|at t|sprint|cricket wireless|carrier locked|sim locked|network locked)\b/;
  if(/\b(iphone|galaxy|pixel|phone|smartphone)\b/.test(q)&&!requestedAccessory&&carrier.test(evidence)&&!carrier.test(q))return false;
  const ip=iphoneIdentity(query);
  if(ip&&!requestedAccessory){
    const it=iphoneIdentity(title);
    if(!it||it.model!==ip.model||Number(item.extracted_price)<5000)return false;
    if(ip.storage!==null){const capacities=storageEvidence(item);if(capacities.length!==1||capacities[0]!==ip.storage)return false;}
  }
  if(/\b(samsung|galaxy)\b/.test(q)&&!requestedAccessory){
    const g=galaxyIdentity(q);
    if(g&&galaxyIdentity(t)!==g)return false;
  }
  // Require every meaningful query token, including model numbers and capacities.
  const ignored=new Set(["buy","online","price","best","deal","deals","in","india","the","a","an","with","for","and","of","new","original","compare","latest","rs","rupees","refurbished","renewed","used","pre","owned","open","box"]);
  const tokens=q.split(" ").filter(x=>!ignored.has(x));
  const compact=t.replace(/\s/g,"");
  const words=new Set(t.split(" "));
  for(const token of tokens){
    if(words.has(token))continue;
    if(ip&&!requestedAccessory&&token==="apple")continue; // iPhone already establishes the brand.
    // The exact parsed iPhone identity was checked above. Accept equivalent
    // compact spellings (iPhone16, ProMax) without relaxing other query tokens.
    if(ip&&!requestedAccessory&&(token==="iphone"||token===ip.model.match(/^\d{1,2}|^se|^xr|^xs|^x/)?.[0]||["pro","max","plus","mini","e"].includes(token)&&ip.model.includes(token)))continue;
    if(ip&&!requestedAccessory&&ip.storage!==null&&/^\d+(gb|tb)$/.test(token)&&storageEvidence(item).length===1&&storageEvidence(item)[0]===ip.storage)continue;
    if(/\d/.test(token)&&token.length>=3&&compact.includes(token)&&! /^\d+$/.test(token))continue;
    if(token.length>3&&words.has(token.endsWith("s")?token.slice(0,-1):token+"s"))continue;
    return false;
  }
  // Do not mix explicitly different variants of named models.
  const modelSpecific=/\b(?:iphone|galaxy|pixel|redmi|oneplus|macbook|ipad|airpods|watch|thinkpad|ideapad|vivobook|zenbook|elitebook|probook)\b/.test(q)||tokens.some(x=>/[a-z]\d|\d[a-z]/.test(x));
  if(modelSpecific&&!requestedAccessory){
    for(const variant of ["pro max","ultra","plus","mini","lite","fe","max","pro","edge"]){
      const re=new RegExp("\\b"+variant+"\\b");
      if(re.test(t)&&!re.test(q))return false;
    }
  }
  return tokens.length>0;
}

// Normalize provider links without inventing a merchant destination.
function shoppingLink(item:any):string|undefined {
  let googleFallback:string|undefined;
  let otherFallback:string|undefined;
  const expected=cleanStoreName(item?.source ?? item?.name);
  const acceptMerchant=(link:string)=>{
    const store=getStoreFromLink(link);
    return !!store && (!expected || store===expected);
  };
  for(const raw of [item.product_link,item.link,item.productLink,item.url,item.productUrl,item.product_url]){
    if(typeof raw!=="string"||!raw.trim())continue;
    let value=raw.trim().replace(/&amp;/g,"&");
    if(value.startsWith("//"))value="https:"+value;
    else if(/^\/(?:url|shopping|aclk)(?:[/?]|$)/.test(value))value="https://www.google.com"+value;
    else if(/^[\w.-]+\.[a-z]{2,}(?:[/?]|$)/i.test(value))value="https://"+value;
    try{
      const u=new URL(value);
      if(!["http:","https:"].includes(u.protocol)||u.username||u.password)continue;
      if(u.protocol==="http:")u.protocol="https:";
      if(/(^|\.)google\.(?:com|co\.in|co\.uk|[a-z]{2})$/i.test(u.hostname)){
        const target=u.searchParams.get("url")||u.searchParams.get("adurl")||(u.pathname==="/url"?u.searchParams.get("q"):null);
        if(target){try{const dest=new URL(target);if(dest.protocol==="https:"&&!dest.username&&!dest.password&&!/(^|\.)google\./i.test(dest.hostname)){if(acceptMerchant(dest.href))return dest.href;otherFallback ||= dest.href;continue;}}catch{}}
        googleFallback ||= u.href;continue;
      }
      if(acceptMerchant(u.href))return u.href;
      otherFallback ||= u.href;
    }catch{}
  }
  return otherFallback || googleFallback;
}
function isGoogleShoppingLink(link:string|undefined):boolean {
  if(!link)return false;
  try{return /(^|\.)google\.(?:com|co\.in|co\.uk|[a-z]{2})$/i.test(new URL(link).hostname);}catch{return false;}
}
// Only process listings attributed to an allowed retailer. Google shopping links
// can be enriched to a direct retailer URL before the final check.
function shoppingStore(item:any,link=shoppingLink(item)):string {
  const source=item?.source ?? item?.name;
  const store=cleanStoreName(source);
  if (store) return store;
  // Some provider results omit the merchant label. A verified direct domain is
  // sufficient in that case; never relabel a named, unsupported merchant.
  if (source==null || (typeof source==="string" && /^(?:\s*|google shopping|online store)$/i.test(source.trim()))) {
    return getStoreFromLink(link) || "";
  }
  return "";
}
function allowedShoppingItem(item:any):boolean {
  const link=shoppingLink(item);
  const store=shoppingStore(item,link);
  return !!store && (isStoreLink(store,link) || isGoogleShoppingLink(link));
}
async function enrichMerchantLinks(items:any[],query:string,key:string){
  // Resolve up to twelve displayed stores; each lookup may consume an API credit.
  const seen=new Set<string>();
  const candidates=items.slice().sort((a,b)=>Number(a.extracted_price)-Number(b.extracted_price)).filter(item=>{
    const store=shoppingStore(item);
    if(!store || seen.has(store))return false;
    seen.add(store);
    return isGoogleShoppingLink(shoppingLink(item))&&typeof item.immersive_product_page_token==="string";
  }).slice(0,12);
  await Promise.all(candidates.map(async item=>{
    try{
      const url=new URL("https://serpapi.com/search.json");
      url.searchParams.set("engine","google_immersive_product");
      url.searchParams.set("page_token",item.immersive_product_page_token);
      url.searchParams.set("api_key",key.trim());
      const response=await fetch(url,{signal:AbortSignal.timeout(8000)});
      if(response.status===429){serpCooldownUntil=Date.now()+30*60*1000;return;}
      if(!response.ok)return;
      const data=await response.json();
      const stores=Array.isArray(data.product_results?.stores)?data.product_results.stores:[];
      const match=stores.find((store:any)=>{
        const link=shoppingLink(store);
        return cleanStoreName(store.name).toLowerCase()===cleanStoreName(item.source).toLowerCase() &&
          Number(store.extracted_price)===Number(item.extracted_price) &&
          typeof store.title==="string" && matchingOffer(query,{...store,source:store.name}) &&
          isStoreLink(cleanStoreName(item.source),link);
      });
      if(match)item.product_link=shoppingLink(match);
    }catch{/* Keep the original shopping link when resolution fails. */}
  }));
}
function mapShoppingResults(results: any[]) {
  const cheapestPerStore = new Map<string, any>();
  for (const item of results || []) {
    const price = Number(item?.extracted_price);
    const link = shoppingLink(item);
    if (!Number.isFinite(price) || price <= 0 || typeof link !== "string") continue;
    try { if(new URL(link).protocol !== "https:") continue; } catch { continue; }
    const store = shoppingStore(item,link);
    if (!store || (!isStoreLink(store,link) &&
      (isOfficialBrandStore(store) || !isGoogleShoppingLink(link)))) continue;
    const prev = cheapestPerStore.get(store);
    if (!prev || price < prev.price) {
      const oldPrice = Number(item.extracted_old_price) || 0;
      const originalPrice = oldPrice > price ? oldPrice : price;
      cheapestPerStore.set(store, {
        id: `offer-${store.toLowerCase().replace(/\W+/g, "-")}-${Date.now()}`,
        platform: store,
        platformLogo: store.toLowerCase().replace(/\W+/g, ""),
        title: item.title || store,
        price,
        originalPrice,
        discountPct: originalPrice > price ? Math.round((1 - price / originalPrice) * 100) : 0,
        rating: Number(item.rating) || 0,
        reviewCount: Number(item.reviews) || 0,
        deliveryInfo: item.delivery || "Check store for delivery details",
        productUrl: link,
        imageUrl: item.thumbnail || undefined,
        isBestPrice: false,
        stockStatus: "Available",
      });
    }
  }
  const offers = Array.from(cheapestPerStore.values()).sort((a, b) => a.price - b.price).slice(0, 12);
  if (offers.length === 0) return null;
  offers[0].isBestPrice = true;
  const min = offers[0].price;
  const max = offers[offers.length - 1].price;
  const avg = Math.round(offers.reduce((sum, o) => sum + o.price, 0) / offers.length);
  const highestOriginal = Math.max(...offers.map((o) => o.originalPrice || o.price));
  return {
    offers,
    priceRange: { min, max, avg },
    totalSavings: Math.max(0, max - min),
    imageUri: offers.find((o) => o.imageUrl)?.imageUrl || null,
  };
}

async function fetchLiveOffers(productName: string, strict=false) {
  const cacheKey = productName.toLowerCase().trim();
  const cached = liveCache.get(cacheKey);
  if (cached && Date.now() - cached.at < LIVE_CACHE_MS) return cached.data;
  const existing = liveInFlight.get(cacheKey);
  if (existing) {try{return await existing;}catch(e){if(strict)throw e;return null;}}
  const pending = requestLiveOffers(productName,strict);
  liveInFlight.set(cacheKey, pending);
  try { return await pending; } catch(e){if(strict)throw e;return null;}
  finally { liveInFlight.delete(cacheKey); }
}

let serpCooldownUntil=0;
let serperCooldownUntil=0;
async function requestLiveOffers(productName:string, retryStores=false) {
  let completed=false;
  let fallbackProvider: ((productName:string, searchTerm?:string)=>Promise<any>) | undefined;
  for(const [enabled,request] of [
    [Boolean(process.env.SERPER_API_KEY?.trim()) && Date.now()>=serperCooldownUntil,requestSerperOffers],
    [Boolean(process.env.SERPAPI_KEY?.trim()) && Date.now()>=serpCooldownUntil,requestSerpOffers]
  ] as const){
    if(!enabled)continue;
    if(request===requestSerpOffers&&Date.now()<serpCooldownUntil)continue;
    try{
      const result=await request(productName);
      completed=true;
      if(result)return result;
      fallbackProvider ||= request;
    }catch{/* provider logged sanitized error */}
  }
  // A general Shopping search can be dominated by merchants we intentionally
  // exclude. Retry only real user searches, using the same original product
  // matching rules, and never invent a price or relax the retailer allowlist.
  if (retryStores && fallbackProvider && productName.trim().length <= 180) {
    const provider = fallbackProvider;
    const notCoolingDown=provider===requestSerperOffers ? Date.now()>=serperCooldownUntil : Date.now()>=serpCooldownUntil;
    if(notCoolingDown){
      for(const retailer of ["Amazon India", "Flipkart India"]){
        try {
          const result=await provider(productName,productName+" "+retailer);
          if(result)return result;
        }catch{break;}
      }
    }
  }
  if(!completed)throw new Error("SHOPPING_UNAVAILABLE");
  return null;
}
async function requestSerperOffers(productName:string, searchTerm?:string, alternate=false) {
  const key=process.env.SERPER_API_KEY?.trim();
  if(!key)return null;
  try {
    const response=await fetch("https://google.serper.dev/shopping",{
      method:"POST",headers:{"X-API-KEY":key,"Content-Type":"application/json"},
      body:JSON.stringify({q:searchTerm || (alternate?productName.replace(/\bapple\s+/i,"").replace(/(\d+)\s*(GB|TB)\b/gi,"$1$2"):productName.replace(/(\d+)\s*(GB|TB)\b/gi,"$1 $2")),gl:"in",hl:"en"}),signal:AbortSignal.timeout(15000)
    });
    if(!response.ok){console.warn("Serper shopping status:",response.status);if(response.status===429)serperCooldownUntil=Date.now()+60000;throw new Error("Shopping provider unavailable");}
    const json=await response.json();
    const results=(Array.isArray(json.shopping)?json.shopping:[]).filter((x:any)=>typeof x.price==="string" && /₹|\bINR\b|\bRs\.?\s/i.test(x.price)).map((x:any)=>({...x,extracted_price:Number((x.price.match(/\d[\d,]*(?:\.\d+)?/)?.[0]||"").replace(/,/g,"")),thumbnail:x.imageUrl,product_link:shoppingLink(x),reviews:x.ratingCount}));
    const filtered=results.filter((x:any)=>matchingOffer(productName,x)&&allowedShoppingItem(x));
    const mapped=mapShoppingResults(filtered);
    console.info('Shopping match counts', {provider:'Serper',query:productName.slice(0,120),alternate,received:json.shopping?.length||0,priced:results.length,productMatched:results.filter((x:any)=>matchingOffer(productName,x)).length,allowedMerchants:results.filter((x:any)=>allowedShoppingItem(x)).length,matched:filtered.length,offers:mapped?.offers.length||0,targeted:!!searchTerm,matchedTitles:filtered.slice(0,5).map((x:any)=>String(x.title||'').slice(0,160)),validLinks:filtered.filter((x:any)=>Boolean(shoppingLink(x))).length,linkDiagnostics:JSON.stringify(filtered.slice(0,2).map((x:any)=>({fields:Object.keys(x),linkTypes:Object.fromEntries(Object.entries(x).filter(([k])=>/link|url|id/i.test(k)).map(([k,v])=>[k,typeof v==='string'?v.startsWith('http')?'http-url':v.startsWith('/')?'relative':'other-string':typeof v]))})))});
    if(!mapped&&!searchTerm&&!alternate&&iphoneIdentity(productName)?.storage!=null)return requestSerperOffers(productName,undefined,true);
    if(mapped){
      Object.assign(mapped,{imageCandidates:filtered.filter((x:any)=>usableProductImage(x.thumbnail)).slice(0,40).map((x:any)=>({title:x.title,image:x.thumbnail}))});
      liveCache.set(productName.toLowerCase().trim(),{at:Date.now(),data:mapped});
      while(liveCache.size>LIVE_CACHE_LIMIT){const oldest=liveCache.keys().next().value;if(oldest===undefined)break;liveCache.delete(oldest);}
    }
    return mapped;
  }catch{console.warn("Serper shopping request failed");throw new Error("Shopping provider unavailable");}
}
async function requestSerpOffers(productName: string, searchTerm?:string) {
  const key = process.env.SERPAPI_KEY;
  if (!key || !key.trim()) return null;
  const cacheKey = productName.toLowerCase().trim();
  const cached = liveCache.get(cacheKey);
  if (cached && Date.now() - cached.at < LIVE_CACHE_MS) return cached.data;
  try {
    const url = new URL(process.env.SERPAPI_BASE_URL || "https://serpapi.com/search.json");
    url.searchParams.set("engine", "google_shopping");
    url.searchParams.set("q", searchTerm || productName.replace(/(\d+)\s*(GB|TB)\b/gi,"$1 $2"));
    url.searchParams.set("gl", "in");
    url.searchParams.set("hl", "en");
    url.searchParams.set("google_domain", "google.co.in");
    url.searchParams.set("api_key", key.trim());
    const resp = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!resp.ok) {
      console.error("SerpApi error status:", resp.status);
      if(resp.status===429)serpCooldownUntil=Date.now()+30*60*1000;
      throw new Error("Shopping provider unavailable");
    }
    const json: any = await resp.json();
    const results = Array.isArray(json.shopping_results) ? json.shopping_results : [];
    const filtered = results.filter((item:any)=>matchingOffer(productName,item)&&allowedShoppingItem(item));
    await enrichMerchantLinks(filtered,productName,key);
    console.info("Shopping match counts",{provider:"SerpAPI",received:results.length,productMatched:results.filter((item:any)=>matchingOffer(productName,item)).length,allowedMerchants:results.filter((item:any)=>allowedShoppingItem(item)).length,matched:filtered.length,targeted:!!searchTerm});
    const mapped = mapShoppingResults(filtered);
    if (mapped) Object.assign(mapped,{imageCandidates:filtered.filter((item:any)=>usableProductImage(item.thumbnail)&&typeof item.title==="string").slice(0,40).map((item:any)=>({title:item.title,image:item.thumbnail}))});
    if (mapped) {
      liveCache.delete(cacheKey);
      liveCache.set(cacheKey, { at: Date.now(), data: mapped });
      while (liveCache.size > LIVE_CACHE_LIMIT) {
        const oldest = liveCache.keys().next().value;
        if (oldest === undefined) break;
        liveCache.delete(oldest);
      }
    }
    return mapped;
  } catch (e) {
    console.warn("SerpApi request failed");
    throw new Error("Shopping provider unavailable");
  }
}

// ----------------------------------------------------
// API ROUTES
// ----------------------------------------------------

// 1. API: Product Lens Search & AI Analysis
async function retryGemini<T>(call:()=>Promise<T>):Promise<T>{
  try{return await call();}catch(e:any){
    if(Number(e?.status??e?.code)!==503)throw e;
    await new Promise(resolve=>setTimeout(resolve,1200));
    return call();
  }
}
async function analyzeProduct(image?: string, query?: string, userCategory?: string) {

    // First check if query matches real online product database catalog
    if (query && !process.env.SERPAPI_KEY && !process.env.SERPER_API_KEY) {
      const catalogMatch = dbManager.findCatalogProductByQuery(query);
      if (catalogMatch) {
        const sortedOffers = [...catalogMatch.offers].sort((a, b) => a.price - b.price);
        if (sortedOffers.length > 0) sortedOffers[0].isBestPrice = true;
        
        const min = sortedOffers[0]?.price || 0;
        const max = sortedOffers[sortedOffers.length - 1]?.price || min;
        const avg = Math.round(sortedOffers.reduce((s, o) => s + o.price, 0) / (sortedOffers.length || 1));
        const highestOriginal = Math.max(...sortedOffers.map(o => o.originalPrice || 0));

        return {
          queryId: `catalog-${catalogMatch.id}-${Date.now()}`,
          detectedProductName: catalogMatch.name,
          detectedBrand: catalogMatch.brand,
          category: catalogMatch.category,
          confidenceScore: catalogMatch.confidenceScore,
          imageUri: catalogMatch.imageUri,
          keyFeatures: catalogMatch.keyFeatures,
          offers: sortedOffers,
          priceRange: { min, max, avg },
          totalSavings: Math.max(0, max - min),
          timestamp: new Date().toISOString(),
        };
      }
    }

    const ai = getAiClient();
    const defaults = extractSmartProductInfo(query, image);
    let detectedProductName = defaults.detectedProductName;
    let detectedBrand = defaults.detectedBrand;
    let category = userCategory || defaults.category;
    let confidenceScore = image ? 0 : 98;
    let imageIdentified = false;
    let modelConfirmed = false;
    let keyFeatures = defaults.keyFeatures;

    if (ai) {
      try {
        if (image) {
          const base64Data = image.includes(",") ? image.split(",")[1] : image;
          const mimeType = image.includes(";base64") 
            ? image.split(";")[0].replace("data:", "") 
            : "image/jpeg";

          const response = await retryGemini(()=>ai.models.generateContent({
            model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
            contents: [
              {
                inlineData: {
                  data: base64Data,
                  mimeType,
                },
              },
              {
                text: `Identify the primary physical product the user is presenting, not attached accessories or background objects. A phone inside a protective case is a phone, not a case; a watch with a strap is a watch. Only identify an accessory when it is itself the primary standalone object. productName must be a concise shopping search title containing only the primary product type, visible brand and reliably identifiable model. Exclude attached cases, covers, straps, chargers, cosmetic descriptions and uncertain storage or model details from productName. If exact model is uncertain, use the known product family without guessing. Return modelConfirmed as true only when the exact model and variant are reliably identifiable from visible evidence, or when the product is genuinely generic and has no model. Otherwise return false. Never infer storage capacity from appearance. Put visible descriptive details in keyFeatures instead. Identify only the actual product visible in this image. Never substitute another product or invent a brand or model. If the product cannot be identified reliably, return an empty productName and confidenceScore 0. For generic objects such as water bottles, use the actual object category and visible attributes, not unrelated electronics. 
Respond in JSON with the following structure:
{
  "productName": "Detailed specific product title",
  "modelConfirmed": false,
  "brand": "Manufacturer or brand name",
  "category": "Category like Electronics, Footwear, Fashion, Home Appliances, Wearables",
  "confidenceScore": 95,
  "keyFeatures": ["Feature 1", "Feature 2", "Feature 3"]
}`,
              },
            ],
            config: {
              responseMimeType: "application/json",
            },
          }));

          const jsonText = response.text;
          if (jsonText) {
            const parsed = JSON.parse(jsonText);
            if (parsed.productName) detectedProductName = parsed.productName.trim().replace(/\b(?:with|inside|in|wearing|fitted with)\s+(?:a\s+)?[^,;]*(?:case|cover|protector|strap|skin|bumper)\b.*$/i, '').trim();
            if (parsed.brand) detectedBrand = parsed.brand;
            if (parsed.category) category = parsed.category;
            confidenceScore = typeof parsed.confidenceScore === 'number' ? Math.max(0, Math.min(100, parsed.confidenceScore)) : 0;
            modelConfirmed = parsed.modelConfirmed === true;
            imageIdentified = typeof parsed.productName === 'string' && parsed.productName.trim().length > 0 && confidenceScore >= 75;
            if (parsed.keyFeatures && Array.isArray(parsed.keyFeatures)) keyFeatures = parsed.keyFeatures;
          }
        } else if (query) {
          const response = await retryGemini(()=>ai.models.generateContent({
            model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
            contents: `The user wants to compare prices for: "${query}". Identify the refined product title, brand, and category in JSON:
{
  "productName": "Refined title",
  "brand": "Brand",
  "category": "Category",
  "confidenceScore": 98,
  "keyFeatures": ["Key highlight 1", "Key highlight 2"]
}`,
            config: {
              responseMimeType: "application/json",
            },
          }));

          const jsonText = response.text;
          if (jsonText) {
            const parsed = JSON.parse(jsonText);
            if (parsed.productName) detectedProductName = parsed.productName;
            if (parsed.brand) detectedBrand = parsed.brand;
            if (parsed.category) category = parsed.category;
            if (parsed.keyFeatures) keyFeatures = parsed.keyFeatures;
          }
        }
      } catch (geminiError: any) {
        console.warn("Gemini product recognition failed", { mode: image ? "image" : "text", status: geminiError?.status ?? geminiError?.code ?? "unknown", name: geminiError?.name ?? "Error" });
      }
    }

    if (image && !imageIdentified) {
      return { queryId: `image-unidentified-${Date.now()}`, detectedProductName: 'Unable to identify product — try a clearer photo or search by name', detectedBrand: '', category: 'Unknown', confidenceScore: 0, imageUri: image, priceSource: 'live', keyFeatures: [], offers: [], priceRange: {min:0,max:0,avg:0}, totalSavings: 0, timestamp: new Date().toISOString() };
    }
    if (image && imageIdentified && (!modelConfirmed || (/\biphone\b/i.test(detectedProductName) && !iphoneIdentity(detectedProductName) && !/\b(case|cover|charger|protector)\b/i.test(detectedProductName)))) {
      return { queryId: `confirm-model-${Date.now()}`, detectedProductName, detectedBrand, category, confidenceScore, imageUri: image, priceSource: "live", keyFeatures, offers: [], priceRange: {min:0,max:0,avg:0}, totalSavings:0, timestamp:new Date().toISOString() };
    }
    // Try live prices first; fall back to estimated offers
    const searchName = query?.trim() || detectedProductName;
    if(query?.trim()) detectedProductName=query.trim();
    const live = await fetchLiveOffers(searchName,true);
    const { offers, priceRange, totalSavings } = live
      ? live
      : {offers:[],priceRange:{min:0,max:0,avg:0},totalSavings:0};
    const priceSource = live || process.env.SERPAPI_KEY ? "live" : "estimated";
    const queryId = `search-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    return {
      queryId,
      detectedProductName,
      detectedBrand,
      category,
      confidenceScore,
      imageUri: image || (live ? live.imageUri : null),
      priceSource,
      keyFeatures,
      offers,
      priceRange,
      totalSavings,
      timestamp: new Date().toISOString(),
    };
}


const analysisCache = new Map<string, { at: number; data: Awaited<ReturnType<typeof analyzeProduct>> }>();
const analysisInFlight = new Map<string, Promise<Awaited<ReturnType<typeof analyzeProduct>>>>();
const ANALYSIS_CACHE_MS = 2 * 60 * 1000;
const analysisLimits = new Map<string, { count: number; until: number }>();
app.post("/api/analyze-product", async (req,res) => {
  const now = Date.now();
  for (const [key, entry] of analysisLimits) if (entry.until <= now) analysisLimits.delete(key);
  const ip = req.ip || "unknown";
  const entry = analysisLimits.get(ip) || {count:0, until:now+60000};
  if (entry.count >= 20 || (!analysisLimits.has(ip) && analysisLimits.size >= 10000)) { res.setHeader("Retry-After", "60"); return res.status(429).json({error:"Too many searches. Try again in a minute."}); }
  entry.count++; analysisLimits.set(ip,entry);
  try {
    const { image, query, category } = req.body || {};
    if ((!image && !query) || (image && typeof image !== "string") || (query && typeof query !== "string") || (category && typeof category !== "string")) {
      return res.status(400).json({error:"Please provide either an image or a search query."});
    }
    // Only public, text-based searches are shared. Never cache uploaded photos.
    const key = !image && query ? JSON.stringify([query.trim().toLowerCase(), category || ""]) : null;
    let data;
    if (key) {
      const cached = analysisCache.get(key);
      if (cached && Date.now() - cached.at < ANALYSIS_CACHE_MS) data = cached.data;
      else {
        let pending = analysisInFlight.get(key);
        if (!pending) {
          pending = analyzeProduct(undefined,query,category);
          analysisInFlight.set(key,pending);
        }
        try {
          data = await pending;
          // Do not cache estimated fallback prices when the live service fails.
          if (data.offers.length > 0) {
            analysisCache.delete(key);
            analysisCache.set(key,{at:Date.now(),data});
            while(analysisCache.size > 150) {
              const oldest = analysisCache.keys().next().value;
              if (oldest === undefined) break;
              analysisCache.delete(oldest);
            }
          }
        } finally {
          if (analysisInFlight.get(key) === pending) analysisInFlight.delete(key);
        }
      }
    } else data = await analyzeProduct(image,query,category);
    console.info("Analysis result",{mode:image?"image":"text",query:!image?String(query||"").slice(0,120):undefined,offers:data.offers.length});
    res.json({...data,queryId:data.queryId.startsWith("confirm-model-") ? data.queryId : `search-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,timestamp:new Date().toISOString()});
  } catch(error) {
    console.error("Product analysis error:",error);
    res.status(500).json({error:"Failed to analyze product. Please try again."});
  }
});

// 2. API: Trending Products
const trendingImageCache = new Map<string, string>();
let trendingRefreshAt = 0;
let trendingRefresh: Promise<void> | null = null;
function refreshTrendingImages(items: any[]) {
  if (trendingRefresh || Date.now() - trendingRefreshAt < 6 * 60 * 60 * 1000) return trendingRefresh;
  trendingRefreshAt = Date.now();
  trendingRefresh = Promise.all(items.map(async item => {
    try {
      const live = await fetchLiveOffers(item.name);
      const offer = live?.offers?.find((o:any) => usableProductImage(o.imageUrl) && productImageScore(item.name, o.title) >= 75);
      if (offer?.imageUrl) trendingImageCache.set(item.id, offer.imageUrl);
    } catch { /* keep last matched image */ }
  })).then(() => {}).finally(() => { trendingRefresh = null; });
  return trendingRefresh;
}
app.get("/api/trending-products", async (req, res) => {
  const trending = dbManager.getTrendingProducts();
  const pending = refreshTrendingImages(trending);
  if (!trendingImageCache.size && pending) {
    await Promise.race([pending, new Promise<void>(resolve => setTimeout(resolve, 2500))]);
  }
  res.set("Cache-Control", "public, max-age=30");
  res.json(trending.map(item => ({...item, image: trendingImageCache.get(item.id) || item.image})));
});

// Missing saved/hand-entered alert photos: recover a matching product image,
// without running AI analysis or changing saved prices. Bound requests and cache.
const thumbnailCache = new Map<string,{at:number,images:string[]}>();
const thumbnailPending = new Map<string,Promise<string[]>>();
app.get("/api/product-thumbnail", async (req,res)=>{
  const name=typeof req.query.name==="string"?req.query.name.trim():"";
  if(!name || name.length>240) return res.status(400).json({images:[]});
  const key=name.toLowerCase();
  const cached=thumbnailCache.get(key);
  if(cached && Date.now()-cached.at<5*60*1000) return res.json({images:cached.images});
  let pending=thumbnailPending.get(key);
  if(!pending){
    if(thumbnailPending.size>=3) return res.status(503).json({images:[]});
    pending=(async()=>{
      const matchingImages=(live:Awaited<ReturnType<typeof fetchLiveOffers>>)=>{
        const sources=[...(live?.imageCandidates || []),...(live?.offers || []).map((o:any)=>({title:o.title,image:o.imageUrl}))];
        return sources.filter((item:any)=>usableProductImage(item.image)&&typeof item.title==="string")
          .map((item:any)=>({...item,score:productImageScore(name,item.title)}))
          .filter((item:any)=>item.score>0).sort((a:any,b:any)=>b.score-a.score);
      };
      let matching=matchingImages(await fetchLiveOffers(name));
      const compact=compactProductModelQuery(name);
      if(!matching.length && compact && compact.toLowerCase()!==key){
        matching=matchingImages(await fetchLiveOffers(compact));
      }
      const images=[...new Set<string>(matching.map((item:any)=>item.image))].slice(0,3);
      // Catalog image is a final fallback only when its title actually matches.
      const catalog=dbManager.getTrendingProducts().filter(item=>usableProductImage(item.image)&&productImageScore(name,item.name)>0).sort((a,b)=>productImageScore(name,b.name)-productImageScore(name,a.name))[0];
      if(catalog && !images.includes(catalog.image)) images.push(catalog.image);
      thumbnailCache.set(key,{at:Date.now(),images});
      while(thumbnailCache.size>150) thumbnailCache.delete(thumbnailCache.keys().next().value!);
      return images;
    })();
    thumbnailPending.set(key,pending);
  }
  try {return res.json({images:await pending});}
  catch {return res.json({images:[]});}
  finally {if(thumbnailPending.get(key)===pending) thumbnailPending.delete(key);}
});

// 3. API: Search Catalog Products
const suggestionCache = new Map<string,{at:number; values:string[]}>();
const suggestionLimits = new Map<string,{until:number;count:number}>();
app.get("/api/products/suggestions", async (req,res)=>{
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
  if(q.length<3 || q.length>100 || !/[a-z0-9]/i.test(q)) return res.json([]);
  const now=Date.now();
  const cached=suggestionCache.get(q);
  if(cached && now-cached.at<600000) return res.json(cached.values);
  for(const [key,v] of suggestionLimits) if(v.until<=now) suggestionLimits.delete(key);
  const ip=req.ip || "unknown";
  const limit=suggestionLimits.get(ip)||{until:now+60000,count:0};
  if(limit.count>=30 || (!suggestionLimits.has(ip)&&suggestionLimits.size>=10000)) return res.status(429).json([]);
  limit.count++; suggestionLimits.set(ip,limit);
  try {
    const url=new URL("https://suggestqueries.google.com/complete/search");
    url.search=new URLSearchParams({client:"firefox",ds:"sh",hl:"en",gl:"in",q}).toString();
    const response=await fetch(url,{signal:AbortSignal.timeout(3500)});
    if(!response.ok) return res.json([]);
    const data=await response.json();
    const values:string[]=Array.isArray(data?.[1]) ? [...new Set<string>(data[1].filter((v:unknown):v is string=>typeof v==="string" && v.length<=120 && v.trim().length>0))].slice(0,7) : [];
    suggestionCache.set(q,{at:now,values});
    while(suggestionCache.size>500){const key=suggestionCache.keys().next().value;if(key===undefined)break;suggestionCache.delete(key);}
    res.json(values);
  } catch {res.json([]);}
});

app.get("/api/products/search", (req, res) => {
  const q = req.query.q as string;
  if (!q) {
    return res.json(dbManager.getTrendingProducts());
  }
  const match = dbManager.findCatalogProductByQuery(q);
  if (match) {
    return res.json([match]);
  }
  res.json([]);
});

// 4. API: User Authentication & Profile
// Authentication and private data are handled by Firebase Auth and owner-scoped Firestore rules.
// Disable obsolete unauthenticated local database endpoints.
app.use(["/api/auth", "/api/users", "/api/history", "/api/wishlist", "/api/alerts", "/api/analytics"], (_req, res) => {
  res.status(410).json({error:"Legacy endpoint disabled. Use authenticated Firebase data."});
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    service: "PriceLens Full-Stack API Engine",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    database: "active"
  });
});

// Vite middleware for development & static serving for production
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, {
      setHeaders(res, filePath) {
        // Vite assets have content-hashed filenames; HTML must stay revalidated.
        if (filePath.startsWith(path.join(distPath, "assets") + path.sep)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      }
    }));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`PriceLens Backend Server running on http://0.0.0.0:${PORT}`);
  });

  server.on("error", (err: any) => {
    if (err.code === "EADDRINUSE") {
      const altPort = PORT + 1;
      console.log(`Port ${PORT} is in use, starting PriceLens Server on http://0.0.0.0:${altPort}...`);
      app.listen(altPort, "0.0.0.0", () => {
        console.log(`PriceLens Backend Server running on http://0.0.0.0:${altPort}`);
      });
    } else {
      console.error("Server start error:", err);
    }
  });
}

startServer();
