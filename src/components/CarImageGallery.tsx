'use client';

import { useState } from 'react';
import Image from 'next/image';
import type { Car } from '../types';

type CarImageGalleryProps = {
  car: Car;
};

export default function CarImageGallery({ car }: CarImageGalleryProps) {
  const photos = [
    { label: 'Cover', src: car.image },
    { label: 'Left side', src: car.leftImage },
    { label: 'Right side', src: car.rightImage },
    { label: 'Rear', src: car.rearImage },
    { label: 'Interior', src: car.interiorImage }
  ].filter((photo): photo is { label: string; src: string } => Boolean(photo.src));
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const activePhoto = photos[activePhotoIndex] ?? photos[0];

  return (
    <div className="flex flex-col gap-3">
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-white/10 bg-neutral-900">
        <Image
          src={activePhoto.src}
          alt={`${car.name} ${activePhoto.label.toLowerCase()} photo`}
          fill
          sizes="(max-width: 768px) 100vw, 50vw"
          unoptimized
          fetchPriority="high"
          className="object-cover"
        />
      </div>
      {photos.length > 1 && (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5" aria-label="More vehicle photos">
          {photos.map((photo, index) => (
            <button
              key={photo.label}
              type="button"
              onClick={() => setActivePhotoIndex(index)}
              aria-label={`Show ${photo.label.toLowerCase()} photo`}
              aria-pressed={activePhotoIndex === index}
              className={`relative aspect-[4/3] overflow-hidden rounded-lg border transition-colors ${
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
      <p className="text-[10px] font-semibold text-gray-500" aria-live="polite">
        {activePhoto.label}
      </p>
    </div>
  );
}
