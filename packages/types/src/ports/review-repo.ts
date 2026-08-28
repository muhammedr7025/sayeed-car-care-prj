import type { Review, ReviewTag, WorkerRatingSummary } from "../entities/review";

export interface NewReview {
  bookingId: string;
  workerId: string | null;
  customerId: string;
  rating: number;
  tags: ReviewTag[];
  comment?: string;
}

/** Review persistence (RATE-1). One row per booking (`bookingId` unique). */
export interface ReviewRepo {
  getByBooking(bookingId: string): Promise<Review | null>;
  create(input: NewReview): Promise<Review>;
  workerSummary(workerId: string): Promise<WorkerRatingSummary>;
}
