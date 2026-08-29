/** A marketing campaign — a segment filter (persisted as JSON; the shape is
 *  `@sayyed/api`'s `SegmentFilter`, owned there since it's a domain concern
 *  of the segment builder, not this repo) plus a message body (MKT-2). */
export interface Campaign {
  id: string;
  name: string;
  segmentFilter: Record<string, unknown>;
  messageBody: string;
  createdAt: string;
}

export type NewCampaign = Omit<Campaign, "id" | "createdAt">;

export interface CampaignRepo {
  create(input: NewCampaign): Promise<Campaign>;
  getById(id: string): Promise<Campaign | null>;
  listAll(): Promise<Campaign[]>;
  /** Records that `customerId` was sent this campaign. Returns `false` (and
   *  records nothing) if they were already sent to — the idempotency
   *  primitive `sendCampaign` relies on so re-triggering never double-sends. */
  recordSendIfNew(campaignId: string, customerId: string): Promise<boolean>;
}
