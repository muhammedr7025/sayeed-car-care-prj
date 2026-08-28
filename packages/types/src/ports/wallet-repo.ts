import type { WalletReason } from "../domain";
import type { WalletLedgerEntry } from "../entities/wallet";

export interface WalletLedgerInput {
  customerId: string;
  /** Always positive — `credit`/`debit` apply the sign. */
  amountPaise: number;
  reason: WalletReason;
  refId?: string;
}

/** A debit that would take the balance negative (WAL-2/3, Phase 2). The
 *  balance-check and the write happen inside one repo call so there is no
 *  window between "read balance" and "write debit" for a caller to race. */
export class InsufficientWalletBalanceError extends Error {
  constructor(
    public readonly customerId: string,
    public readonly available: number,
    public readonly requested: number,
  ) {
    super(`insufficient wallet balance for ${customerId}: requested ${requested}, available ${available}`);
    this.name = "InsufficientWalletBalanceError";
  }
}

/** Wallet ledger persistence (WAL-1..3, Phase 2). `balance` is always
 *  `SUM(entries)` computed on read — there is no mutable balance field to
 *  drift from its own history. */
export interface WalletRepo {
  balance(customerId: string): Promise<number>;
  history(customerId: string): Promise<WalletLedgerEntry[]>;
  credit(input: WalletLedgerInput): Promise<WalletLedgerEntry>;
  /** Throws `InsufficientWalletBalanceError` if `amountPaise` exceeds the
   *  current balance. */
  debit(input: WalletLedgerInput): Promise<WalletLedgerEntry>;
}
