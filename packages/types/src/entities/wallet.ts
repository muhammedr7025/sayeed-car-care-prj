import { z } from "zod";
import { IdSchema, IsoDateTimeSchema } from "../primitives";
import { WalletReasonSchema } from "../schemas/enums";

/** One append-only wallet ledger row (WAL-1, Phase 2). `amountPaise` is
 *  signed: positive is a credit, negative is a debit. There is no balance
 *  field anywhere — see `WalletRepo.balance`. */
export const WalletLedgerEntrySchema = z.object({
  id: IdSchema,
  customerId: IdSchema,
  amountPaise: z.number().int(),
  reason: WalletReasonSchema,
  refId: z.string().min(1).optional(),
  createdAt: IsoDateTimeSchema,
});
export type WalletLedgerEntry = z.infer<typeof WalletLedgerEntrySchema>;
