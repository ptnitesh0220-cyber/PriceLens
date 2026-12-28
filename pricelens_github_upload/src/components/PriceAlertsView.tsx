import React, { useState, useEffect } from "react";
import { Bell, Plus, Trash2, ExternalLink, CheckCircle2, X, Target } from "lucide-react";
import { PriceAlert } from "../types";
import { getStoreDestination, storeDestinationLabel } from "../lib/stores";
import { apiUrl } from "../lib/api-url";
import { usableProductImage, knownProductImage } from "../lib/productImages";

interface PriceAlertsViewProps {
  alerts: PriceAlert[];
  imageCandidates: Record<string,string[]>;
  onImageRecovered: (id:string,image:string)=>void;
  onRemoveAlert: (id: string) => void;
  onAddCustomAlert: (productName: string, currentPrice: number, targetPrice: number, platform: string, productUrl: string, imageUri: string | null) => void;
}

function CircleProgress({ pct, size = 56 }: { pct: number; size?: number }) {
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const dash = circ * (pct / 100);
  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle cx={size/2} cy={size/2} r={r} fill="none" strokeWidth={4} stroke="rgba(var(--pl-accent-rgb,168,85,247),0.1)" />
      <circle cx={size/2} cy={size/2} r={r} fill="none" strokeWidth={4}
        stroke={pct >= 100 ? "var(--pl-success,#34d399)" : "var(--pl-brand,#a855f7)"}
        strokeDasharray={`${dash} ${circ}`}
        strokeLinecap="round"
        style={{ transition: "stroke-dasharray 0.5s ease" }}
      />
    </svg>
  );
}

// Share in-flight lookups so repeated alerts for the same product only make one call.
const thumbnailLookups = new Map<string,{at:number,promise:Promise<string[]>}>();
let activeLookups=0;
const waitingLookups: (()=>void)[]=[];
function queuedThumbnail(name:string):Promise<string[]> {
  return new Promise(resolve=>{
    const start=()=>{
      activeLookups++;
      fetch(apiUrl("/api/product-thumbnail?name="+encodeURIComponent(name)))
        .then(res=>res.ok?res.json():null)
        .then(data=>Array.isArray(data?.images)?data.images.filter(usableProductImage):[])
        .catch(()=>[])
        .then(resolve)
        .finally(()=>{activeLookups--;waitingLookups.shift()?.();});
    };
    if(activeLookups<2)start();else waitingLookups.push(start);
  });
}
function lookupThumbnail(name:string):Promise<string[]> {
  const key=name.trim().toLowerCase();
  const cached=thumbnailLookups.get(key);
  if(cached && Date.now()-cached.at<5*60*1000) return cached.promise;
  const promise=queuedThumbnail(name);
  thumbnailLookups.set(key,{at:Date.now(),promise});
  if(thumbnailLookups.size>100) thumbnailLookups.delete(thumbnailLookups.keys().next().value!);
  return promise;
}
function AlertImage({alert,candidates,onRecovered}:{alert:PriceAlert;candidates:string[];onRecovered:(id:string,image:string)=>void}) {
  const [failed,setFailed]=useState<string[]>([]);
  const [remote,setRemote]=useState<string[]>([]);
  const [lookedUp,setLookedUp]=useState(false);
  const known=knownProductImage(alert.productName);
  const source=[...candidates,...(known?[known]:[]),...remote].find(url=>!failed.includes(url));
  useEffect(()=>{
    if(source || lookedUp) return;
    let active=true;
    lookupThumbnail(alert.productName).then(images=>{
      if(active){setRemote(images);setLookedUp(true);}
    });
    return ()=>{active=false;};
  },[source,lookedUp,alert.productName]);
  if(!source) return <div className="w-9 h-9 rounded-lg bg-slate-800/30 flex items-center justify-center" title={lookedUp?"Product photo unavailable":"Finding product photo"}><Bell className="w-5 h-5" style={{color:"var(--pl-muted,#64748b)"}}/></div>;
  return <img key={source} src={source} alt={alert.productName} loading="lazy" decoding="async" referrerPolicy="no-referrer"
    onError={()=>setFailed(prev=>prev.includes(source)?prev:[...prev,source])}
    onLoad={()=>{if(source!==alert.imageUri && /^https:\/\//i.test(source))onRecovered(alert.id,source);}}
    className="w-9 h-9 rounded-lg bg-white object-contain" />;
}

export const PriceAlertsView: React.FC<PriceAlertsViewProps> = ({ alerts, imageCandidates, onImageRecovered, onRemoveAlert, onAddCustomAlert }) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [productName, setProductName] = useState("");
  const [currentPrice, setCurrentPrice] = useState(19990);
  const [targetPrice, setTargetPrice] = useState(16500);
  const [platform, setPlatform] = useState("Amazon");

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!productName) return;
    onAddCustomAlert(
      productName, Number(currentPrice), Number(targetPrice), platform,
      `https://www.${platform.toLowerCase().replace(/\s+/g, "")}.com/search?q=${encodeURIComponent(productName)}`,
      null
    );
    setModalOpen(false);
    setProductName("");
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">

      {/* Header */}
      <div className="relative overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-3xl"
        style={{ background: "linear-gradient(135deg, rgba(var(--pl-accent-rgb,168,85,247),0.08), rgba(var(--pl-surface-rgb,13,13,26),1))", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.2)" }}>
        <div className="absolute right-0 top-0 w-44 h-44 pointer-events-none"
          style={{ background: "radial-gradient(circle, rgba(var(--pl-accent-rgb,168,85,247),0.12), transparent 70%)" }} />
        <div>
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider mb-1" style={{ color: "var(--pl-brand,#a855f7)" }}>
            <Bell className="w-4 h-4" /> Smart Price Radar
          </div>
          <h2 className="text-xl font-black text-white">Target Price Alerts</h2>
          <p className="text-xs mt-0.5" style={{ color: "var(--pl-muted,#64748b)" }}>PriceLens notifies you the moment a product hits your target price.</p>
        </div>
        <button onClick={() => setModalOpen(true)}
          className="self-start sm:self-auto flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black text-white transition hover:opacity-90"
          style={{ background: "linear-gradient(135deg, var(--pl-brand-dark,#7c3aed), var(--pl-brand,#a855f7))", boxShadow: "0 0 20px rgba(var(--pl-accent-rgb,168,85,247),0.25)" }}>
          <Plus className="w-4 h-4" /> Create Alert
        </button>
      </div>

      {alerts.length === 0 ? (
        <div className="flex flex-col items-center justify-center min-h-[340px] gap-5 text-center rounded-3xl"
          style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.02)", border: "1px dashed rgba(var(--pl-accent-rgb,168,85,247),0.2)" }}>
          <div className="relative">
            <div className="absolute -inset-4 rounded-full" style={{ background: "radial-gradient(circle, rgba(var(--pl-accent-rgb,168,85,247),0.1), transparent 70%)", animation: "pulseGlow 2.5s ease-in-out infinite" }} />
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center relative"
              style={{ background: "rgba(var(--pl-accent-rgb,168,85,247),0.1)", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.25)" }}>
              <Bell className="w-8 h-8" style={{ color: "var(--pl-brand,#a855f7)" }} />
            </div>
          </div>
          <div>
            <h3 className="text-base font-black text-white mb-1">No Alerts Set</h3>
            <p className="text-xs max-w-xs" style={{ color: "var(--pl-muted,#475569)" }}>Set a target price for any product and get notified when it drops!</p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.map((alert) => {
            const destination = getStoreDestination(alert.platform, alert.productName, alert.productUrl);
            const dropNeeded = alert.currentPrice > 0
              ? Math.max(0, Math.round(((alert.currentPrice - alert.targetPrice) / alert.currentPrice) * 100))
              : 0;
            const progressPct = alert.isTriggered ? 100 : Math.min(100, Math.max(0, 100 - dropNeeded));

            return (
              <div key={alert.id}
                className="group flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-3xl transition-all"
                style={{
                  background: alert.isTriggered ? "rgba(52,211,153,0.05)" : "rgba(var(--pl-line-rgb,255,255,255),0.03)",
                  border: alert.isTriggered ? "1px solid rgba(52,211,153,0.25)" : "1px solid rgba(var(--pl-line-rgb,255,255,255),0.07)",
                }}>

                <div className="flex items-center gap-4 min-w-0">
                  {/* Progress ring + image */}
                  <div className="relative shrink-0">
                    <CircleProgress pct={progressPct} size={56} />
                    <div className="absolute inset-0 flex items-center justify-center">
                      <AlertImage alert={alert} candidates={imageCandidates[alert.id] || []} onRecovered={onImageRecovered} />
                    </div>
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold" style={{ background: "rgba(var(--pl-accent-rgb,168,85,247),0.1)", color: "var(--pl-accent-text,#c084fc)" }}>{alert.platform}</span>
                      {alert.isTriggered ? (
                        <span className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black" style={{ background: "rgba(52,211,153,0.1)", color: "var(--pl-success,#34d399)", border: "1px solid rgba(52,211,153,0.2)" }}>
                          <CheckCircle2 className="w-3 h-3" /> 🎉 Target Reached!
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold" style={{ background: "rgba(251,191,36,0.1)", color: "var(--pl-warning,#fbbf24)", border: "1px solid rgba(251,191,36,0.2)" }}>Monitoring</span>
                      )}
                    </div>
                    <h4 className="text-xs font-black text-white truncate">{alert.productName}</h4>
                    <p className="text-[10px]" style={{ color: "var(--pl-muted,#475569)" }}>Since {new Date(alert.createdAt).toLocaleDateString()}</p>
                  </div>
                </div>

                <div className="pl-alert-prices flex items-center justify-between md:justify-end gap-6 pt-3 md:pt-0" style={{ borderTop: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.04)", marginTop: 0, paddingTop: 0 }}>
                  <div className="text-right">
                    <p className="text-[10px] mb-0.5" style={{ color: "var(--pl-muted,#64748b)" }}>Current → Target</p>
                    <p className="text-xs font-black text-white">
                      ₹{alert.currentPrice.toLocaleString("en-IN")} → <span style={{ color: "var(--pl-accent-text,#c084fc)" }}>₹{alert.targetPrice.toLocaleString("en-IN")}</span>
                    </p>
                    <p className="text-[10px] font-bold mt-0.5" style={{ color: "var(--pl-success,#34d399)" }}>
                      {dropNeeded}% drop needed · {progressPct}% there
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a href={destination?.url} target="_blank" rel="noopener noreferrer" aria-disabled={!destination}
                      title={storeDestinationLabel(alert.platform, destination?.kind)} aria-label={storeDestinationLabel(alert.platform, destination?.kind)}
                      className="p-2.5 rounded-xl transition-all" style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.04)", border: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.07)", color: "var(--pl-muted,#94a3b8)" }}>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                    <button onClick={() => onRemoveAlert(alert.id)}
                      className="p-2.5 rounded-xl transition-all" style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.04)", border: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.07)", color: "var(--pl-muted,#64748b)" }}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="pl-mobile-modal fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(8,6,18,0.85)", backdropFilter: "blur(12px)" }}>
          <div className="pl-mobile-dialog w-full max-w-md rounded-3xl overflow-hidden shadow-2xl" style={{ background: "var(--pl-surface,#0d0d1a)", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.3)" }}>
            {/* Modal header */}
            <div className="relative p-6" style={{ background: "linear-gradient(135deg, rgba(var(--pl-accent-rgb,168,85,247),0.15), rgba(var(--pl-surface-rgb,13,13,26),1))", borderBottom: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.15)" }}>
              <div className="absolute top-0 right-0 w-32 h-32 pointer-events-none" style={{ background: "radial-gradient(circle, rgba(var(--pl-accent-rgb,168,85,247),0.15), transparent 70%)" }} />
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <div className="w-7 h-7 rounded-xl flex items-center justify-center" style={{ background: "rgba(var(--pl-accent-rgb,168,85,247),0.2)" }}>
                      <Target className="w-4 h-4" style={{ color: "var(--pl-brand,#a855f7)" }} />
                    </div>
                    <span className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--pl-brand,#a855f7)" }}>New Alert</span>
                  </div>
                  <h3 className="text-lg font-black text-white">Set Target Price Alert</h3>
                </div>
                <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-xl transition" style={{ color: "var(--pl-muted,#64748b)" }}>
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleCreate} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5" style={{ color: "var(--pl-muted,#94a3b8)" }}>Product Name</label>
                <input type="text" value={productName} onChange={(e) => setProductName(e.target.value)}
                  placeholder="e.g. Sony WH-1000XM5" required
                  className="w-full px-3 py-2.5 rounded-xl text-sm focus:outline-none transition"
                  style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.04)", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.2)", color: "var(--pl-text,#f8fafc)" }} />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1.5" style={{ color: "var(--pl-muted,#94a3b8)" }}>Platform</label>
                <select value={platform} onChange={(e) => setPlatform(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl text-sm focus:outline-none transition"
                  style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.04)", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.2)", color: "var(--pl-text,#f8fafc)" }}>
                  {["Amazon","Flipkart","Myntra","Croma","Ajio"].map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1.5" style={{ color: "var(--pl-muted,#94a3b8)" }}>Current Price (₹)</label>
                  <input type="number" value={currentPrice} onChange={(e) => setCurrentPrice(Number(e.target.value))} required
                    className="w-full px-3 py-2.5 rounded-xl text-sm focus:outline-none transition"
                    style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.04)", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.2)", color: "var(--pl-accent-text,#c084fc)", fontWeight: 700 }} />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1.5" style={{ color: "var(--pl-muted,#94a3b8)" }}>Target Price (₹)</label>
                  <input type="number" value={targetPrice} onChange={(e) => setTargetPrice(Number(e.target.value))} required
                    className="w-full px-3 py-2.5 rounded-xl text-sm focus:outline-none transition"
                    style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.04)", border: "1px solid rgba(var(--pl-accent-rgb,168,85,247),0.2)", color: "var(--pl-accent-text,#c084fc)", fontWeight: 700 }} />
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => setModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl text-xs font-bold transition"
                  style={{ background: "rgba(var(--pl-line-rgb,255,255,255),0.05)", color: "var(--pl-muted,#64748b)", border: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.07)" }}>Cancel</button>
                <button type="submit"
                  className="flex-1 py-2.5 rounded-xl text-xs font-black text-white transition hover:opacity-90"
                  style={{ background: "linear-gradient(135deg, var(--pl-brand-dark,#7c3aed), var(--pl-brand,#a855f7))", boxShadow: "0 0 20px rgba(var(--pl-accent-rgb,168,85,247),0.25)" }}>
                  Activate Alert 🔔
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
