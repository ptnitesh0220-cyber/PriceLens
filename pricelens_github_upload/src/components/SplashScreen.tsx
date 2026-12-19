import React, { useEffect, useState } from "react";
import { PriceLensLogo } from "./PriceLensLogo";
import { Cpu } from "lucide-react";

interface SplashScreenProps {
  onComplete: () => void;
}


export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const [progress, setProgress] = useState(30);
  const [fadeOut, setFadeOut] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setProgress(100));
    const fadeTimer = setTimeout(() => setFadeOut(true), 300);
    const doneTimer = setTimeout(onComplete, 450);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <div
      className="pl-splash fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden select-none"
      style={{
        background: "var(--pl-splash-background, linear-gradient(135deg, #080612 0%, #0d0a1f 50%, #060d1a 100%))",
        opacity: fadeOut ? 0 : 1,
        transition: "opacity 0.15s ease-out",
      }}
    >
      {/* Background grid */}
      <div className="absolute inset-0 pointer-events-none" style={{
        backgroundImage: "linear-gradient(rgba(var(--pl-accent-rgb,168,85,247),0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(var(--pl-accent-rgb,168,85,247),0.04) 1px, transparent 1px)",
        backgroundSize: "48px 48px",
      }} />

      {/* Floating orbs */}
      <div className="absolute top-1/4 left-1/4 w-80 h-80 rounded-full pointer-events-none"
        style={{ background: "radial-gradient(circle, rgba(var(--pl-accent-rgb,168,85,247),0.18), transparent 70%)", }} />
      <div className="absolute bottom-1/4 right-1/4 w-64 h-64 rounded-full pointer-events-none"
        style={{ background: "radial-gradient(circle, rgba(var(--pl-accent-rgb,6,182,212),0.12), transparent 70%)", }} />

      {/* Center content */}
      <div className="relative z-10 flex flex-col items-center gap-6" >
        {/* Logo with glow ring */}
        <div className="relative">
          <div className="absolute -inset-8 rounded-full pointer-events-none"
            style={{ background: "radial-gradient(circle, rgba(var(--pl-accent-rgb,168,85,247),0.35), transparent 70%)", }} />
          <PriceLensLogo size="xl" showText={true} showTagline={true} className="flex-col text-center" />
        </div>

        {/* Tagline */}
        <div className="flex items-center gap-2 text-purple-400/70 text-sm font-semibold">
          <Cpu className="w-4 h-4" />
          <span>AI Visual Price Engine</span>
        </div>

        {/* Progress bar */}
        <div className="w-56 space-y-2">
          <div className="w-full h-1 rounded-full overflow-hidden" style={{ background: "rgba(var(--pl-accent-rgb,168,85,247),0.15)" }}>
            <div className="h-full rounded-full transition-all duration-200 ease-out"
              style={{
                width: `${progress}%`,
                background: "linear-gradient(90deg, var(--pl-brand-dark,#7c3aed), var(--pl-brand,#a855f7), var(--pl-brand-bright,#d946ef))",
                boxShadow: "0 0 12px rgba(var(--pl-accent-rgb,168,85,247),0.6)",
              }}
            />
          </div>
          <p className="text-center text-[11px] text-slate-500 font-medium">Initializing AI Lens...</p>
        </div>
      </div>
    </div>
  );
};
