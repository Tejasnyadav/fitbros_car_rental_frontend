import type { PublicCarReviews } from '../types';

type CarReviewsSectionProps = {
  carName: string;
  reviewData: PublicCarReviews;
};

export default function CarReviewsSection({ carName, reviewData }: CarReviewsSectionProps) {
  return (
    <section className="mt-12 border-t border-white/10 pt-8" aria-labelledby="car-reviews-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="car-reviews-heading" className="font-luxury text-2xl font-bold text-white">
            Guest reviews
          </h2>
          <p className="mt-1 text-sm text-gray-400">Verified reviews from completed {carName} rentals</p>
        </div>
        {reviewData.reviewCount > 0 && (
          <p className="text-sm font-semibold text-yellow-400">
            {reviewData.averageRating?.toFixed(1)} / 5 · {reviewData.reviewCount}{' '}
            {reviewData.reviewCount === 1 ? 'review' : 'reviews'}
          </p>
        )}
      </div>

      {reviewData.reviews.length === 0 ? (
        <p className="mt-5 rounded-xl border border-white/5 bg-white/[0.02] p-5 text-sm text-gray-400">
          No approved reviews yet. Be the first to share your experience after a completed trip.
        </p>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {reviewData.reviews.map((review) => (
            <article key={review.id} className="rounded-xl border border-white/5 bg-white/[0.02] p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-white">{review.user.name}</h3>
                <span className="text-sm font-bold text-yellow-400" aria-label={`${review.rating} out of 5 stars`}>
                  {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
                </span>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-gray-300">{review.comment}</p>
              <time className="mt-4 block text-xs text-gray-500" dateTime={review.createdAt}>
                {new Date(review.createdAt).toLocaleDateString()}
              </time>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
