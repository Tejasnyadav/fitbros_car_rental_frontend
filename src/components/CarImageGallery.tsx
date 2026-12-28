'use client';

import { useRef, useState } from 'react';
import type { TouchEvent } from 'react';
import Image from 'next/image';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Car } from '../types';

type CarImageGalleryProps = {
  car: Car;
  compact?: boolean;
  priority?: boolean;
};

export default function CarImageGallery({ car, compact = false, priority = false }: CarImageGalleryProps) {
  const additionalPhotos = car.photos ?? [
    car.leftImage,
    car.rightImage,
    car.rearImage,
    car.interiorImage
  ].filter((photo): photo is string => Boolean(photo));
  const photos = [
    { label: 'Cover', src: car.image },
    ...[...new Set(additionalPhotos.filter((src) => src !== car.image))]
      .map((src, index) => ({ label: `Photo ${index + 1}`, src }))
  ];
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const activePhoto = photos[activePhotoIndex] ?? photos[0];
  const showPhoto = (index: number) => {
    setActivePhotoIndex((index + photos.length) % photos.length);
  };
  const showPreviousPhoto = () => showPhoto(activePhotoIndex - 1);
  const showNextPhoto = () => showPhoto(activePhotoIndex + 1);
  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    touchStartX.current = event.changedTouches[0]?.clientX ?? null;
  };
  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const startX = touchStartX.current;
    const endX = event.changedTouches[0]?.clientX;
    touchStartX.current = null;
    if (startX === null || endX === undefined || Math.abs(endX - startX) < 40) {
      return;
    }
    if (endX < startX) {
      showNextPhoto();
    } else {
      showPreviousPhoto();
    }
  };

  return (
    <div
      className={`flex w-full flex-col ${compact ? '' : 'gap-3'}`}
      onClick={(event) => event.stopPropagation()}
    >
      <div
        className={`group relative w-full touch-pan-y overflow-hidden bg-neutral-900 ${
          compact
            ? 'h-48 sm:h-56'
            : 'aspect-[4/3] rounded-2xl border border-white/10'
        }`}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <Image
          src={activePhoto.src}
          alt={`${car.name} ${activePhoto.label.toLowerCase()} photo`}
          fill
          sizes="(max-width: 768px) 100vw, 50vw"
          unoptimized
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : 'auto'}
          className="object-cover"
        />
        {photos.length > 1 && (
          <>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                showPreviousPhoto();
              }}
              aria-label={`Previous photo, ${activePhotoIndex + 1} of ${photos.length}`}
              className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/65 p-2 text-white opacity-100 transition hover:bg-black/85 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                showNextPhoto();
              }}
              aria-label={`Next photo, ${activePhotoIndex + 1} of ${photos.length}`}
              className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/65 p-2 text-white opacity-100 transition hover:bg-black/85 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
            <span
              className="absolute bottom-3 right-3 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-semibold text-white"
              aria-live="polite"
            >
              {activePhotoIndex + 1} / {photos.length}
            </span>
          </>
        )}
      </div>
      {!compact && photos.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="More vehicle photos">
          {photos.map((photo, index) => (
            <button
              key={photo.label}
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                showPhoto(index);
              }}
              aria-label={`Show ${photo.label.toLowerCase()} photo`}
              aria-pressed={activePhotoIndex === index}
              className={`relative aspect-[4/3] w-24 shrink-0 overflow-hidden rounded-lg border transition-colors ${
                activePhotoIndex === index
                  ? 'border-yellow-400'
                  : 'border-white/10 hover:border-white/40'
              }`}
            >
              <Image
                src={photo.src}
                alt=""
                fill
                sizes="120px"
                unoptimized
                className="object-cover"
              />
            </button>
          ))}
        </div>
      )}
      {!compact && (
        <p className="text-[10px] font-semibold text-gray-500" aria-live="polite">
          {activePhoto.label}
        </p>
      )}
    </div>
  );
}
