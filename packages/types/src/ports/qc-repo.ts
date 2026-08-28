import type { JobStatus } from "../domain";

export type QcFlagReason = "RANDOM_SAMPLE" | "LOW_RATING" | "COMPLAINT" | "MANUAL";

/** A flagged job as it appears in the manager's QC review queue (MGR-3). */
export interface QcQueueCard {
  jobId: string;
  bookingId: string;
  workerId: string | null;
  status: JobStatus;
  flagReason: QcFlagReason;
  beforePhotoUrls: string[];
  afterPhotoUrls: string[];
  checklistComplete: boolean;
  reviewedAt: string | null;
}

export interface CoachingNote {
  id: string;
  workerId: string;
  jobId: string;
  managerId: string;
  note: string;
  createdAt: string;
}

export interface QcRepo {
  /** Flagged, not-yet-reviewed jobs whose booking is in `zoneId`. */
  listFlaggedForZone(zoneId: string): Promise<QcQueueCard[]>;
  flag(jobId: string, reason: QcFlagReason): Promise<void>;
  markReviewed(jobId: string, atIso: string): Promise<void>;
  addCoachingNote(input: Omit<CoachingNote, "id" | "createdAt">): Promise<CoachingNote>;
  listCoachingNotes(workerId: string): Promise<CoachingNote[]>;
}
