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
    ...(car.photos ?? [
      car.leftImage,
      car.rightImage,
      car.rearImage,
      car.interiorImage
    ].filter((photo): photo is string => Boolean(photo)))
      .map((src, index) => ({ label: `Photo ${index + 1}`, src }))
  ];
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
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="More vehicle photos">
          {photos.map((photo, index) => (
            <button
              key={photo.label}
              type="button"
              onClick={() => setActivePhotoIndex(index)}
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
      <p className="text-[10px] font-semibold text-gray-500" aria-live="polite">
        {activePhoto.label}
      </p>
    </div>
  );
}
