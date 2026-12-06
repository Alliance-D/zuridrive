"use client";

// =============================================================================
// ZuriDrive — Car Photo Gallery
// Car detail gallery: a rounded mosaic (one large photo, two beside it on
// wider screens) that opens a full-screen viewer with arrows and keys.
// =============================================================================

import { useState, useCallback } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Camera, X } from "lucide-react";
import type { CarPhoto } from "@prisma/client";

interface CarGalleryProps {
  photos: CarPhoto[];
  carName: string;
}

export default function CarGallery({ photos, carName }: CarGalleryProps) {
  const t = useTranslations("carDetail");
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const prev = useCallback(() => {
    setActiveIndex((i) => (i === 0 ? photos.length - 1 : i - 1));
  }, [photos.length]);

  const next = useCallback(() => {
    setActiveIndex((i) => (i === photos.length - 1 ? 0 : i + 1));
  }, [photos.length]);

  // Keyboard navigation
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") prev();
    if (e.key === "ArrowRight") next();
    if (e.key === "Escape") setLightboxOpen(false);
  }, [prev, next]);

  if (photos.length === 0) {
    return (
      <div className="flex h-[clamp(240px,36vw,440px)] items-center justify-center rounded-[1.5rem] bg-sand">
        <svg width="80" height="80" viewBox="0 0 80 80" fill="none" aria-hidden>
          <rect width="80" height="80" rx="16" fill="var(--color-surface-2)" />
          <path d="M20 52l8-18h24l8 18" stroke="var(--color-border)" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="18" y="50" width="44" height="14" rx="5" fill="none" stroke="var(--color-border)" strokeWidth="2.5" />
        </svg>
      </div>
    );
  }

  const open = (i: number) => {
    setActiveIndex(i);
    setLightboxOpen(true);
  };
  const side = photos.slice(1, 3);

  return (
    <>
      {/* Mosaic: one large photo, and up to two beside it on wider screens.
          Every photo opens the full-screen viewer at that photo. */}
      <div
        className={`relative grid h-[clamp(240px,36vw,440px)] gap-2 overflow-hidden rounded-[1.5rem] ${
          side.length > 0 ? "md:grid-cols-[2fr_1fr]" : ""
        }`}
        onKeyDown={handleKeyDown}
      >
        <button
          type="button"
          onClick={() => open(0)}
          aria-label={t("galleryShowPhoto", { n: 1, total: photos.length })}
          className="relative h-full w-full cursor-zoom-in overflow-hidden bg-sand"
        >
          <Image
            src={photos[0].url}
            alt={`${carName} — photo 1`}
            fill
            priority
            className="object-cover"
            sizes="(max-width: 768px) 100vw, 66vw"
          />
        </button>

        {side.length > 0 && (
          <div className={`hidden gap-2 md:grid ${side.length === 2 ? "grid-rows-2" : ""}`}>
            {side.map((photo, i) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => open(i + 1)}
                aria-label={t("galleryShowPhoto", { n: i + 2, total: photos.length })}
                className="relative h-full w-full cursor-zoom-in overflow-hidden bg-sand"
              >
                <Image src={photo.url} alt="" fill className="object-cover" sizes="33vw" />
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => open(0)}
          className="absolute bottom-4 right-4 flex items-center gap-1.5 rounded-full bg-white px-3.5 py-2 text-sm font-semibold text-ink shadow-[var(--shadow-md)] hover:bg-bone"
        >
          <Camera size={15} aria-hidden />
          {t("galleryCount", { count: photos.length })}
        </button>
      </div>

      {/* Lightbox */}
      {lightboxOpen && (
        <div
          className="fixed inset-0 flex animate-[fadeIn_0.2s_ease] items-center justify-center bg-black/[0.96]"
          style={{ zIndex: "var(--z-modal)" }}
          onClick={() => setLightboxOpen(false)}
          onKeyDown={handleKeyDown}
          tabIndex={0}
        >
          {/* Close */}
          <button
            type="button"
            aria-label={t("galleryClose")}
            onClick={() => setLightboxOpen(false)}
            className="absolute right-5 top-5 z-[1] cursor-pointer rounded-2xl border-none bg-white/10 p-2 text-white"
          >
            <X size={20} />
          </button>

          {/* Image */}
          <div
            className="relative h-[85vh] w-[90vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <Image
              src={photos[activeIndex].url}
              alt={`${carName} — photo ${activeIndex + 1}`}
              fill
              className="object-contain"
              sizes="90vw"
            />
          </div>

          {/* Arrows */}
          {photos.length > 1 && (
            <>
              <GalleryArrow direction="left" onClick={(e) => { e.stopPropagation(); prev(); }} large />
              <GalleryArrow direction="right" onClick={(e) => { e.stopPropagation(); next(); }} large />
            </>
          )}

          {/* Counter */}
          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 text-sm text-white/70">
            {activeIndex + 1} / {photos.length}
          </div>
        </div>
      )}
    </>
  );
}

function GalleryArrow({
  direction, onClick, large = false,
}: { direction: "left" | "right"; onClick: (e: React.MouseEvent) => void; large?: boolean }) {
  const t = useTranslations("carDetail");
  const isLeft = direction === "left";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={isLeft ? t("galleryPrevious") : t("galleryNext")}
      // Hover was two handlers writing to element.style; hover: does it in CSS.
      className={`absolute top-1/2 z-[2] flex -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border-none bg-black/50 text-white backdrop-blur-[8px] transition-colors hover:bg-black/75 ${
        isLeft ? "left-4" : "right-4"
      } ${large ? "h-12 w-12" : "h-9 w-9"}`}
    >
      {isLeft ? <ChevronLeft size={large ? 22 : 18} /> : <ChevronRight size={large ? 22 : 18} />}
    </button>
  );
}
