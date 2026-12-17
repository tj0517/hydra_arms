"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { SHOP_PATH_PATTERN, isShopPath } from "@/lib/shop/shopPaths";

const ACCENT = "var(--color-accent)";

const BOOT_LINES = [
  { text: "> HYDRA ARMS SYSTEMS v2.1.4", color: "#ffffff" },
  { text: "> INICJALIZACJA MODUŁÓW...", color: "#888888" },
  { text: "> ŁADOWANIE PROTOKOŁÓW........ OK", color: ACCENT },
  { text: "> BEZPIECZNE POŁĄCZENIE....... OK", color: ACCENT },
  { text: "> SYSTEM GOTOWY", color: "#ffffff" },
];

/**
 * A company page opened from the shop in a new tab (e.g. Regulamin in checkout) is a full page
 * load, and its server HTML cannot know where the visitor came from. This runs before first
 * paint and hides the screen via CSS (html[data-skip-loading] .ls) when the referrer is the shop.
 */
const SKIP_ATTR = "data-skip-loading";
const SKIP_SCRIPT = `try{var r=document.referrer&&new URL(document.referrer);if(r&&r.origin===location.origin&&new RegExp(${JSON.stringify(SHOP_PATH_PATTERN)}).test(r.pathname))document.documentElement.setAttribute("${SKIP_ATTR}","1")}catch(e){}`;

/**
 * Company pages only (HA-3.11). The layout keeps this mounted across client navigation, so the
 * first path decides: entering through the shop means no loading screen for the whole visit.
 * Decided at render — the server HTML of a shop page never contains it.
 */
export default function LoadingScreen() {
  const inShop = isShopPath(usePathname());
  const [visibleLines, setVisibleLines] = useState(0);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<"loading" | "glitching" | "done">("loading");
  const [removed, setRemoved] = useState(inShop);
  const skip = useRef(inShop);

  useEffect(() => {
    if (skip.current) {
      window.dispatchEvent(new Event("loadingDone"));
      return;
    }
    // Skip on mobile, slow connections or arrival from the shop — immediately hand off to page
    const isMobile = window.innerWidth < 768;
    const conn = (navigator as { connection?: { effectiveType?: string } }).connection;
    const isSlow = conn && ["slow-2g", "2g", "3g"].includes(conn.effectiveType ?? "");
    const fromShop = document.documentElement.hasAttribute(SKIP_ATTR);
    if (isMobile || isSlow || fromShop) {
      skip.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pre-existing, fixed in HA-1.10
      setRemoved(true);
      window.dispatchEvent(new Event("loadingDone"));
      return;
    }
    document.documentElement.classList.add("loading-active");
    return () => document.documentElement.classList.remove("loading-active");
  }, []);

  useEffect(() => {
    if (skip.current) return;
    const timeouts: ReturnType<typeof setTimeout>[] = [];
    let t = 100;

    // Show lines one by one
    BOOT_LINES.forEach((_, i) => {
      timeouts.push(
        setTimeout(() => {
          setVisibleLines(i + 1);
          setProgress(Math.round(((i + 1) / BOOT_LINES.length) * 100));
        }, t)
      );
      t += 130;
    });

    // Glitch out
    timeouts.push(setTimeout(() => setPhase("glitching"), t + 80));

    // Remove
    timeouts.push(
      setTimeout(() => {
        setPhase("done");
        setRemoved(true);
        document.documentElement.classList.remove("loading-active");
        window.dispatchEvent(new Event("loadingDone"));
      }, t + 280)
    );

    return () => timeouts.forEach(clearTimeout);
  }, []);

  // Safety
  useEffect(() => {
    if (skip.current) return;
    const t = setTimeout(() => {
      setRemoved(true);
      document.documentElement.classList.remove("loading-active");
      window.dispatchEvent(new Event("loadingDone"));
    }, 1500);
    return () => clearTimeout(t);
  }, []);

  if (removed || inShop) return null;

  const filled = Math.round(progress / 5);

  return (
    <>
    <script dangerouslySetInnerHTML={{ __html: SKIP_SCRIPT }} />
    <div
      className={`ls ${phase === "glitching" ? "ls--glitch" : ""}`}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "#000",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "var(--font-mono), monospace",
      }}
    >
      <div className="ls-scanlines" />
      <div style={{ position: "relative", zIndex: 3 }}>
        {BOOT_LINES.slice(0, visibleLines).map((line, i) => (
          <div
            key={i}
            className="animate-fadeIn"
            style={{
              fontSize: 14,
              lineHeight: 1.9,
              whiteSpace: "pre",
              letterSpacing: "0.04em",
              color: line.color,
            }}
          >
            {line.text}
          </div>
        ))}
        <div
          style={{
            fontSize: 14,
            lineHeight: 1.9,
            whiteSpace: "pre",
            letterSpacing: "0.04em",
            color: "#888888",
            marginTop: 12,
          }}
        >
          [{"█".repeat(filled)}{"░".repeat(20 - filled)}] {progress}%
        </div>
      </div>
    </div>
    </>
  );
}
