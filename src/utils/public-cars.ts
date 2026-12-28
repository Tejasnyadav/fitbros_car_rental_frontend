import { cache } from 'react';
import type { Car, PublicCarReviews } from '../types';

const isCar = (value: unknown): value is Car => {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const car = value as Record<string, unknown>;
  return typeof car.id === 'string'
    && typeof car.name === 'string'
    && typeof car.type === 'string'
    && typeof car.transmission === 'string'
    && typeof car.pricePerDay === 'number'
    && typeof car.image === 'string'
    && (car.photos === undefined
      || (Array.isArray(car.photos) && car.photos.every((photo) => typeof photo === 'string')))
    && ['leftImage', 'rightImage', 'rearImage', 'interiorImage'].every((field) =>
      car[field] === undefined || car[field] === null || typeof car[field] === 'string'
    )
    && car.status === 'AVAILABLE';
};

const getApiEndpoint = (path: string) => {
  const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
  const apiUrl = new URL(configuredApiUrl);
  const apiPath = apiUrl.pathname.replace(/\/+$/, '').replace(/\/api$/, '');
  apiUrl.pathname = `${apiPath}/api/${path}`;
  apiUrl.search = '';
  apiUrl.hash = '';
  return apiUrl;
};

export const getPublicCars = cache(async (): Promise<Car[]> => {
  const response = await fetch(getApiEndpoint('cars'), {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`Failed to load public car listings (HTTP ${response.status}).`);
  }

  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('cars' in payload) || !Array.isArray(payload.cars)) {
    throw new Error('The public car listings response has an invalid format.');
  }

  if (!payload.cars.every(isCar)) {
    throw new Error('The public car listings response contains an invalid vehicle.');
  }

  return payload.cars;
});

export const getPublicCarReviews = async (id: string): Promise<PublicCarReviews> => {
  const response = await fetch(getApiEndpoint(`cars/${encodeURIComponent(id)}/reviews`), {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`Failed to load vehicle reviews (HTTP ${response.status}).`);
  }

  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || !('reviews' in payload) || !Array.isArray(payload.reviews)) {
    throw new Error('The vehicle reviews response has an invalid format.');
  }

  const reviewData = payload as Record<string, unknown>;
  const reviews = reviewData.reviews;
  const isPublicReview = (review: unknown): review is PublicCarReviews['reviews'][number] =>
    typeof review === 'object'
    && review !== null
    && 'id' in review
    && typeof review.id === 'string'
    && 'rating' in review
    && typeof review.rating === 'number'
    && 'comment' in review
    && typeof review.comment === 'string'
    && 'createdAt' in review
    && typeof review.createdAt === 'string'
    && 'user' in review
    && typeof review.user === 'object'
    && review.user !== null
    && 'name' in review.user
    && typeof review.user.name === 'string';
  const averageRating = reviewData.averageRating;
  const reviewCount = reviewData.reviewCount;
  if (!Array.isArray(reviews)) {
    throw new Error('The vehicle reviews response has an invalid format.');
  }
  const publicReviews = reviews.filter(isPublicReview);
  if (publicReviews.length !== reviews.length
    || typeof reviewCount !== 'number'
    || !Number.isInteger(reviewCount)
    || reviewCount < 0
    || (averageRating !== null && (typeof averageRating !== 'number' || !Number.isFinite(averageRating)))) {
    throw new Error('The vehicle reviews response contains invalid review data.');
  }

  return {
    reviews: publicReviews,
    averageRating,
    reviewCount
  };
};

export const getPublicCar = async (id: string) => {
  const cars = await getPublicCars();
  return cars.find((car) => car.id === id) ?? null;
};
