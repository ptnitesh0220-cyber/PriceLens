// Shared matching for saved product thumbnails and shopping results.
const words = (value: string) => value.toLowerCase().replace(/(\d)([a-z])/g,"$1 $2").replace(/([a-z])(\d)/g,"$1 $2").match(/[a-z0-9]+/g) || [];
const stop = new Set(["the","a","an","with","and","for","of","in","new","verified","deal"]);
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
