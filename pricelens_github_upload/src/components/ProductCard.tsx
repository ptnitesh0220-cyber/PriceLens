import React, { useState } from "react";
import { ExternalLink, Star, Award, Bookmark, Bell, Truck, TrendingDown, Copy, Check } from "lucide-react";
import { ProductOffer } from "../types";
import { getStoreDestination, storeDestinationLabel } from "../lib/stores";

interface ProductCardProps {
  offer: ProductOffer;
  productName: string;
  category: string;
  productImage: string | null;
  onAddToWishlist: (offer: ProductOffer) => void;
  onSetPriceAlert: (offer: ProductOffer) => void;
  isWishlisted?: boolean;
}

const PLATFORM_COLORS: Record<string, { accent: string; bg: string; border: string }> = {
  Amazon:     { accent: "#FF9900", bg: "rgba(255,153,0,0.08)",   border: "rgba(255,153,0,0.25)" },
  Flipkart:   { accent: "#2874F0", bg: "rgba(40,116,240,0.08)",  border: "rgba(40,116,240,0.25)" },
  Myntra:     { accent: "#FF3F6C", bg: "rgba(255,63,108,0.08)",  border: "rgba(255,63,108,0.25)" },
  Croma:      { accent: "#00A651", bg: "rgba(0,166,81,0.08)",    border: "rgba(0,166,81,0.25)" },
  Ajio:       { accent: "var(--pl-brand,#9B59B6)", bg: "rgba(var(--pl-accent-rgb,155,89,182),0.08)",  border: "rgba(var(--pl-accent-rgb,155,89,182),0.25)" },
  Meesho:     { accent: "#F43397", bg: "rgba(244,51,151,0.08)",  border: "rgba(244,51,151,0.25)" },
  "Tata CLIQ":{ accent: "var(--pl-brand,#A855F7)", bg: "rgba(var(--pl-accent-rgb,168,85,247),0.08)",  border: "rgba(var(--pl-accent-rgb,168,85,247),0.25)" },
};

function StarRow({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5">
      {[1,2,3,4,5].map((s) => (
        <Star
          key={s}
          className="w-3 h-3"
          style={{
            color: s <= Math.round(rating) ? "#f59e0b" : "#334155",
            fill:  s <= Math.round(rating) ? "#f59e0b" : "transparent",
          }}
        />
      ))}
    </div>
  );
}

export const ProductCard: React.FC<ProductCardProps> = ({
  offer,
  productName,
  category,
  productImage,
  onAddToWishlist,
  onSetPriceAlert,
  isWishlisted = false,
}) => {
  const [saved, setSaved] = useState(isWishlisted);
  const [copied, setCopied] = useState(false);

  const platform = PLATFORM_COLORS[offer.platform] || {
    accent: "var(--pl-brand,#a855f7)",
    bg: "rgba(var(--pl-accent-rgb,168,85,247),0.08)",
    border: "rgba(var(--pl-accent-rgb,168,85,247),0.2)",
  };

  const destination = getStoreDestination(offer.platform, offer.title || productName, offer.productUrl);
  const destinationLabel = storeDestinationLabel(offer.platform, destination?.kind);

  const handleWishlist = () => { setSaved(!saved); onAddToWishlist(offer); };

  const handleCopyPrice = () => {
    navigator.clipboard.writeText(`${offer.platform}: ₹${offer.price} — ${destination?.url || "Link unavailable"}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="pl-offer-card group relative flex flex-col overflow-hidden rounded-3xl transition-shadow duration-150 hover:shadow-lg"
      style={{
        background: offer.isBestPrice
          ? "linear-gradient(135deg, rgba(var(--pl-accent-rgb,168,85,247),0.06), rgba(var(--pl-surface-rgb,13,13,26),1))"
          : "rgba(var(--pl-line-rgb,255,255,255),0.025)",
        border: offer.isBestPrice
          ? `1px solid rgba(var(--pl-accent-rgb,168,85,247),0.45)`
          : "1px solid rgba(var(--pl-line-rgb,255,255,255),0.06)",
        boxShadow: offer.isBestPrice
          ? "0 0 30px rgba(var(--pl-accent-rgb,168,85,247),0.12)"
          : undefined,
        // Platform color left stripe
        borderLeft: `3px solid ${platform.accent}`,
      }}
    >
      {/* Best price shimmer banner */}
      {offer.isBestPrice && (
        <div
          className="pl-offer-best absolute top-3 left-4 z-10 flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wide text-white shadow-lg"
          style={{
            background: "linear-gradient(135deg, var(--pl-brand-dark,#7c3aed), var(--pl-brand,#a855f7), var(--pl-brand-bright,#d946ef))",
            backgroundSize: "200% 100%",
            boxShadow: "0 0 16px rgba(var(--pl-accent-rgb,168,85,247),0.5)",
          }}
        >
          <Award className="w-3 h-3" /> Best Price
        </div>
      )}

      {/* Action buttons */}
      <div className="pl-offer-actions absolute top-3 right-3 z-10 flex items-center gap-1.5">
        <button
          onClick={handleCopyPrice}
          title="Copy price link"
          className="p-1.5 rounded-xl transition-all"
          style={{
            background: "rgba(var(--pl-surface-rgb,13,13,26),0.8)",
            border: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.08)",
            color: copied ? "var(--pl-success,#34d399)" : "var(--pl-muted,#64748b)",
          }}
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
        <button
          onClick={handleWishlist}
          title={saved ? "Saved" : "Save to Wishlist"}
          className="p-1.5 rounded-xl transition-all"
          style={{
            background: saved ? "rgba(244,63,94,0.2)" : "rgba(var(--pl-surface-rgb,13,13,26),0.8)",
            border: saved ? "1px solid rgba(244,63,94,0.4)" : "1px solid rgba(var(--pl-line-rgb,255,255,255),0.08)",
            color: saved ? "var(--pl-danger,#fb7185)" : "var(--pl-muted,#64748b)",
          }}
        >
          <Bookmark className="w-3.5 h-3.5" style={{ fill: saved ? "currentColor" : "transparent" }} />
        </button>
        <button
          onClick={() => onSetPriceAlert(offer)}
          title="Set Price Alert"
          className="p-1.5 rounded-xl transition-all"
          style={{ background: "rgba(var(--pl-surface-rgb,13,13,26),0.8)", border: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.08)", color: "var(--pl-muted,#64748b)" }}
        >
          <Bell className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Image */}
      <div className="pl-product-photo relative aspect-video bg-slate-950/80 flex items-center justify-center p-4 overflow-hidden">
        <img
          loading="lazy" decoding="async" src={offer.imageUrl || productImage || "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=600&q=80"}
          alt={offer.title}
          onError={(e) => { (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=600&q=80"; }}
          className="max-h-full max-w-full object-contain transition-transform duration-500 group-hover:scale-105 drop-shadow-lg"
        />
        {/* Platform badge */}
        <div className="pl-product-platform absolute bottom-2 left-2">
          <span
            className="px-2.5 py-1 rounded-xl text-[11px] font-bold backdrop-blur-md"
            style={{ background: platform.bg, color: platform.accent, border: `1px solid ${platform.border}` }}
          >
            {offer.platform}
          </span>
        </div>
      </div>

      {/* Details */}
      <div className="pl-product-details p-5 flex-1 flex flex-col gap-3">
        <div>
          <p className="pl-offer-category text-[10px] font-bold uppercase tracking-wider mb-0.5" style={{ color: platform.accent }}>{category}</p>
          <h3 className="text-sm font-bold text-white line-clamp-2 leading-snug group-hover:text-purple-200 transition-colors">
            {offer.title}
          </h3>
        </div>

        {/* Stars + review count */}
        <div className="pl-offer-rating flex items-center gap-2">
          <StarRow rating={offer.rating} />
          <span className="text-[11px] font-bold" style={{ color: "var(--pl-rating,#f59e0b)" }}>{offer.rating}</span>
          <span className="text-[10px]" style={{ color: "var(--pl-muted,#475569)" }}>({offer.reviewCount.toLocaleString()})</span>
        </div>

        {/* Delivery & stock */}
        <div className="pl-offer-delivery py-2 space-y-1" style={{ borderTop: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.05)", borderBottom: "1px solid rgba(var(--pl-line-rgb,255,255,255),0.05)" }}>
          <div className="flex items-center gap-2">
            <Truck className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--pl-brand,#06b6d4)" }} />
            <span className="text-[11px] truncate" style={{ color: "var(--pl-muted,#94a3b8)" }}>{offer.deliveryInfo}</span>
          </div>
          <p className="text-[10px] font-semibold" style={{ color: "var(--pl-success,#34d399)" }}>✓ {offer.stockStatus}</p>
        </div>

        {/* Price row */}
        <div className="pl-offer-price flex items-baseline justify-between">
          <div className="flex items-baseline flex-wrap sm:flex-nowrap gap-2">
            <span className="text-xl font-black text-white">₹{offer.price.toLocaleString("en-IN")}</span>
            {offer.originalPrice > offer.price && (
              <span className="text-xs line-through" style={{ color: "var(--pl-muted,#475569)" }}>₹{offer.originalPrice.toLocaleString("en-IN")}</span>
            )}
          </div>
          {offer.discountPct > 0 && (
            <span
              className="flex items-center gap-0.5 px-2 py-0.5 rounded-lg text-xs font-black"
              style={{ background: "rgba(16,185,129,0.1)", color: "var(--pl-success,#34d399)", border: "1px solid rgba(16,185,129,0.2)" }}
            >
              <TrendingDown className="w-3 h-3" />{offer.discountPct}%
            </span>
          )}
        </div>

        {/* Open store button */}
        <a
          href={destination?.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={destinationLabel}
          aria-disabled={!destination}
          title={destinationLabel}
          className="pl-offer-store w-full py-2.5 px-4 rounded-xl font-black text-xs flex items-center justify-center gap-2 transition-all hover:opacity-90 active:scale-95"
          style={{
            background: offer.isBestPrice
              ? "linear-gradient(135deg, var(--pl-brand-dark,#7c3aed), var(--pl-brand,#a855f7))"
              : "rgba(var(--pl-line-rgb,255,255,255),0.05)",
            color: offer.isBestPrice ? "#fff" : "var(--pl-muted,#94a3b8)",
            border: offer.isBestPrice ? "none" : "1px solid rgba(var(--pl-line-rgb,255,255,255),0.08)",
            boxShadow: offer.isBestPrice ? "0 0 20px rgba(var(--pl-accent-rgb,168,85,247),0.25)" : undefined,
          }}
        >
          <span className="pl-offer-store-full">{destinationLabel}</span>
          <span className="pl-offer-store-short">{destination?.kind === "search" ? "Search store" : destination?.kind === "shopping" ? "View Google" : destination ? "View store" : "Unavailable"}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </div>
    </div>
  );
};
