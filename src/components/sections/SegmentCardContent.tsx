"use client";

import type { ReactNode } from "react";
import CornerCTA from "@/components/ui/CornerCTA";

interface SegmentCardContentProps {
  /** The drawing itself; fills the top of the card. */
  drawing?: ReactNode;
  drawingHeight?: string;
  tag?: string;
  title?: string;
  desc?: string;
  ctaLabel?: string;
  /** Without it the button is drawn as plain text — for a card that is a link as a whole. */
  ctaHref?: string;
}

/**
 * Inside of a client-segment card: drawing, green tag, title, description, corner button.
 * An empty field leaves no space: each margin belongs to a field that has something below it.
 * Shared by /o-nas, /uslugi, the home page (ClientSegmentsGrid) and the shop's "Rysunek" tiles (HA-3.20).
 */
export default function SegmentCardContent({
  drawing,
  drawingHeight = "h-[180px] md:h-[260px]",
  tag,
  title,
  desc,
  ctaLabel,
  ctaHref,
}: SegmentCardContentProps) {
  const hasText = Boolean(tag || title || desc || ctaLabel);
  return (
    <>
      {drawing && <div className={`${drawingHeight} ${hasText ? "mb-6 md:mb-8" : ""}`}>{drawing}</div>}
      <div className="flex flex-col flex-1">
        {tag && (
          <div className={`font-mono text-[12px] tracking-[0.25em] text-accent/70 border border-accent/20 px-2.5 py-1 inline-block ${title || desc ? "mb-5" : ""} w-fit`}>
            {tag}
          </div>
        )}
        {title && (
          <h3 className={`text-[clamp(1.4rem,2vw,1.9rem)] font-normal text-text leading-[1.1] ${desc ? "mb-4" : ""}`}>
            {title}
          </h3>
        )}
        {desc && (
          <p className="font-mono text-[12px] tracking-[0.12em] uppercase text-text-dim leading-[1.9] text-justify">
            {desc}
          </p>
        )}
        {ctaLabel && (
          <div className="mt-auto pt-8">
            <CornerCTA href={ctaHref} label={ctaLabel} />
          </div>
        )}
      </div>
    </>
  );
}
