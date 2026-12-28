'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import { isAxiosError } from 'axios';
import { Check, Star, X } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { reviewService } from '../../../services/api';
import type { CarReview } from '../../../types';

type ReviewFilter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'ALL';

const formatDate = (value?: string) => value
  ? new Date(value).toLocaleDateString([], { dateStyle: 'medium' })
  : 'Date unavailable';

export default function AdminReviewsPage() {
  const { admin, loading: authLoading } = useAuth();
  const [filter, setFilter] = useState<ReviewFilter>('PENDING');
  const [reviews, setReviews] = useState<CarReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [workingReviewId, setWorkingReviewId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setReviews(await reviewService.adminList(filter));
    } catch (requestError: unknown) {
      const message = isAxiosError<{ message?: string }>(requestError)
        ? requestError.response?.data?.message
        : undefined;
      setError(message || 'Failed to load reviews.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    if (admin) {
      void Promise.resolve().then(loadReviews);
    }
  }, [admin, loadReviews]);

  const moderateReview = async (review: CarReview, status: 'APPROVED' | 'REJECTED') => {
    setWorkingReviewId(review.id);
    setError(null);
    try {
      await reviewService.adminModerate(review.id, status);
      await loadReviews();
    } catch (requestError: unknown) {
      const message = isAxiosError<{ message?: string }>(requestError)
        ? requestError.response?.data?.message
        : undefined;
      setError(message || 'Failed to update the review.');
    } finally {
      setWorkingReviewId(null);
    }
  };

  if (authLoading) {
    return <div className="flex-1 flex items-center justify-center bg-[#0A0A0A] text-white">Loading review console...</div>;
  }
  if (!admin) {
    return null;
  }

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 bg-[#0A0A0A] px-4 py-8 text-white sm:px-6 md:px-12">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/5 pb-4">
        <div>
          <h1 className="flex items-center gap-2 font-luxury text-xl font-bold">
            <Star className="h-5 w-5 text-yellow-400" /> Customer reviews
          </h1>
          <p className="mt-1 text-xs text-gray-400">Approve reviews from completed bookings before they appear publicly.</p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter reviews">
          {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              aria-pressed={filter === value}
              className={`rounded-lg border px-3 py-2 text-[10px] font-bold uppercase tracking-wider ${
                filter === value
                  ? 'border-yellow-400 bg-yellow-400 text-black'
                  : 'border-white/10 bg-white/5 text-gray-300 hover:border-white/30'
              }`}
            >
              {value}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-400">
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-12 text-center text-sm text-gray-400">Loading reviews...</p>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-10 text-center text-sm text-gray-400">
          No {filter === 'ALL' ? '' : `${filter.toLowerCase()} `}reviews found.
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {reviews.map((review) => (
            <article key={review.id} className="overflow-hidden rounded-2xl border border-white/5 bg-white/[0.02]">
              <div className="flex items-center gap-4 border-b border-white/5 p-4">
                {review.car?.image && (
                  <Image
                    src={review.car.image}
                    alt=""
                    width={96}
                    height={64}
                    unoptimized
                    className="h-16 w-24 rounded-lg bg-neutral-900 object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-bold">{review.car?.name || 'Vehicle'}</h2>
                  <p className="mt-1 text-xs text-gray-400">
                    {review.user?.name || 'Customer'} · {review.user?.email || 'No email'}
                  </p>
                  <p className="mt-1 text-[10px] text-gray-500">
                    Completed booking · {formatDate(review.booking?.fromDate)} – {formatDate(review.booking?.toDate)}
                  </p>
                </div>
                <span className={`rounded px-2 py-1 text-[9px] font-extrabold ${
                  review.status === 'APPROVED'
                    ? 'bg-green-500/10 text-green-400'
                    : review.status === 'REJECTED'
                      ? 'bg-red-500/10 text-red-400'
                      : 'bg-yellow-500/10 text-yellow-400'
                }`}>
                  {review.status}
                </span>
              </div>
              <div className="p-4">
                <p className="text-sm tracking-wider text-yellow-400" aria-label={`${review.rating} out of 5 stars`}>
                  {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
                </p>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-gray-200">{review.comment}</p>
                <p className="mt-3 text-[10px] text-gray-500">Submitted {formatDate(review.createdAt)}</p>
                {review.status === 'PENDING' && (
                  <div className="mt-4 flex gap-2 border-t border-white/5 pt-4">
                    <button
                      type="button"
                      onClick={() => moderateReview(review, 'APPROVED')}
                      disabled={workingReviewId !== null}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-green-500 px-3 py-2 text-xs font-bold text-black hover:bg-green-400 disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => moderateReview(review, 'REJECTED')}
                      disabled={workingReviewId !== null}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-400 hover:bg-red-500/20 disabled:opacity-50"
                    >
                      <X className="h-4 w-4" /> Reject
                    </button>
                    {workingReviewId === review.id && <span className="self-center text-xs text-gray-400">Saving...</span>}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
