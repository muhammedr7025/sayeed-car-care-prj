import type { AdditionalWorkRequest } from "../entities/booking";

export interface NewAdditionalWork {
  jobId: string;
  catalogItemId?: string;
  upsellItemId?: string;
  customDescription?: string;
  quotedPricePaise: number;
  photoIds?: string[];
  requiresManagerApproval: boolean;
  expiresAt: string;
}

export type AdditionalWorkStatus = AdditionalWorkRequest["status"];

/** Additional-work-request persistence (AWR-1; PRD §8.7, §9.3). */
export interface AdditionalWorkRepo {
  raise(input: NewAdditionalWork): Promise<AdditionalWorkRequest>;
  getById(id: string): Promise<AdditionalWorkRequest | null>;
  listForJob(jobId: string): Promise<AdditionalWorkRequest[]>;
  setStatus(
    id: string,
    status: AdditionalWorkStatus,
    patch?: { customerRespondedAt?: string }
  ): Promise<AdditionalWorkRequest>;
  setManagerApproved(id: string, managerId: string): Promise<AdditionalWorkRequest>;
  /** Flips every still-PENDING request past its `expiresAt` to EXPIRED
   *  (auto-decline). Returns how many were expired. */
  expireStale(nowIso: string): Promise<number>;
}
