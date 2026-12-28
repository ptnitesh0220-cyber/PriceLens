import assert from "node:assert/strict";
import { test } from "node:test";
import { STORE_OPTIONS, getStoreDestination, isStoreLink, storeDestinationLabel } from "../src/lib/stores.ts";

test("all 12 preferred stores have same-store search fallback", () => {
  assert.equal(STORE_OPTIONS.length, 12);
  for (const store of STORE_OPTIONS) {
    const result = getStoreDestination(store, "iPhone 16 128GB", "https://www.google.com/shopping/product/123");
    assert.equal(result?.kind, "search", store);
    assert.ok(isStoreLink(store, result?.url), store);
    assert.equal(storeDestinationLabel(store, result?.kind), "Search on " + store);
  }
});

test("direct merchant URL wins over Google, wrong store and generic search", () => {
  const direct = "https://www.myntra.com/shoes/example/123/buy";
  assert.deepEqual(getStoreDestination("Myntra", "Shoes",
    "https://www.google.com/shopping/product/123", "https://www.amazon.in/dp/123",
    "https://www.myntra.com/search?rawQuery=Shoes", direct), { url: direct, kind: "product" });
});

test("explicit Google redirect targets are unwrapped without a network call", () => {
  const direct = "https://www.croma.com/example/p/123";
  assert.deepEqual(getStoreDestination("Croma", "Example", "/url?q=" + encodeURIComponent(direct)),
    { url: direct, kind: "product" });
});

test("reject unsafe, spoofed or wrong-store URLs for preferred stores", () => {
  for (const url of ["javascript:alert(1)", "https://croma.com.evil.example/p/123",
    "https://croma.com@evil.example/p/123", "https://www.ajio.com/p/123",
    "https://www.google.com/url?q=" + encodeURIComponent("https://evil.example/p/123")]) {
    const result = getStoreDestination("Croma", "Example", url);
    assert.equal(result?.kind, "search");
    assert.ok(isStoreLink("Croma", result?.url));
  }
});

test("unknown stores remain visible and Google-only destinations are labelled", () => {
  assert.equal(getStoreDestination("Another store", "Example", "https://another.example/p/123")?.kind, "product");
  const result = getStoreDestination("Another store", "Example", "https://www.google.com/shopping/product/123");
  assert.equal(result?.kind, "shopping");
  assert.equal(storeDestinationLabel("Another store", result?.kind), "View on Google");
  assert.equal(getStoreDestination("Another store", "Example", "javascript:alert(1)"), undefined);
});

test("saved fallback URLs keep a search label", () => {
  for (const store of STORE_OPTIONS) {
    const initial = getStoreDestination(store, "Example title")!;
    const saved = getStoreDestination(store, "Example title", initial.url);
    assert.equal(saved?.kind, "search", store);
  }
});
