// Shared matching for saved product thumbnails and shopping results.
const words = (value: string) => value.toLowerCase().replace(/(\d)([a-z])/g,"$1 $2").replace(/([a-z])(\d)/g,"$1 $2").match(/[a-z0-9]+/g) || [];
const stop = new Set(["the","a","an","with","and","for","of","in","new","verified","deal"]);
// Apple order numbers identify the physical model even when listing specs differ.
function macBookAirModel(value:string):string | undefined {
  if (!/\bmacbook\s+air\b/i.test(value) || /\b(?:case|cover|protector|skin|holder|charger|cable|strap|replacement|battery|adapter|keyboard|hinge)\b/i.test(value)) return;
  return value.match(/\b([a-z]{2}\d{3})(?:[a-z]{1,3})?(?:\/[a-z])?\b/i)?.[1].toLowerCase();
}
export function compactProductModelQuery(name:string):string | undefined {
  const model=macBookAirModel(name);
  return model ? "Apple MacBook Air "+model.toUpperCase() : undefined;
}
// Exact retailer listing photo, verified against HiLaptop's MD760LL/A product page.
// Try the known photo before making a remote shopping search; the normal error fallback remains.
export function knownProductImage(name:string):string | undefined {
  if (macBookAirModel(name)==="md760") return "https://hilaptop.com/rails/active_storage/representations/proxy/eyJfcmFpbHMiOnsiZGF0YSI6MTM5MzIxLCJwdXIiOiJibG9iX2lkIn19--b64cd60b5718c91e08faa7858597790b436e9b72/eyJfcmFpbHMiOnsiZGF0YSI6eyJmb3JtYXQiOiJ3ZWJwIiwic2F2ZXIiOnsic3RyaXAiOnRydWUsInF1YWxpdHkiOjc1LCJsb3NzbGVzcyI6ZmFsc2UsImFscGhhX3EiOjg1LCJyZWR1Y3Rpb25fZWZmb3J0Ijo2LCJzbWFydF9zdWJzYW1wbGUiOnRydWV9LCJyZXNpemVfdG9fbGltaXQiOls4MDAsbnVsbF19LCJwdXIiOiJ2YXJpYXRpb24ifX0%3D--7d024b6de4df95d40b714d3107eafbec6e10fd39/7200u_20171231023112_1756062736.jpg";
}
export function productImageScore(query: string, title: string): number {
  const q = words(query).filter(w=>!stop.has(w)), t=words(title).filter(w=>!stop.has(w));
  if (!q.length || !t.length) return 0;
  const qs=new Set(q), ts=new Set(t);
  if(q.join(" ")===t.join(" ")) return 100;
  // Do not turn a phone into a case or a different model/variant.
  const accessories=["case","cover","protector","skin","holder","charger","cable","strap","replacement"];
  if (accessories.some(w=>ts.has(w)&&!qs.has(w))) return 0;
  const variants=["pro","max","plus","ultra","mini","lite","se"];
  if (qs.has("iphone") && variants.some(w=>qs.has(w)!==ts.has(w))) return 0;
  const macModel=macBookAirModel(query);
  if(macModel) return macBookAirModel(title)===macModel ? 95 : 0;
  if (q.some(w=>/^\d+$/.test(w)&&!ts.has(w))) return 0;
  const matched=q.filter(w=>ts.has(w)).length;
  if (matched<Math.min(2,q.length) || matched/q.length<0.8) return 0;
  return 60+Math.round(30*matched/q.length)-Math.min(10,Math.abs(t.length-q.length));
}
export function usableProductImage(value: unknown): value is string {
  if(typeof value!=="string" || !value.trim()) return false;
  if(/^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(value)) return value.length<=45000;
  try { const url=new URL(value);return url.protocol==="https:" && !url.username && !url.password; } catch {return false;}
}
