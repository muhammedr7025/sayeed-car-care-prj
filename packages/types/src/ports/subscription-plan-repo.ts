import type { SubscriptionPlan, NewSubscriptionPlan } from "../entities/subscription";

export type SubscriptionPlanPatch = Partial<Omit<SubscriptionPlan, "id" | "createdAt">>;

/** Admin CRUD for subscription plans (SUB-1) — mirrors `UpsellRepo`'s shape. */
export interface SubscriptionPlanRepo {
  /** Active plans only — what a customer can subscribe to. */
  listActive(): Promise<SubscriptionPlan[]>;
  /** Every plan, active or retired — the admin catalog view. */
  listAll(): Promise<SubscriptionPlan[]>;
  getById(id: string): Promise<SubscriptionPlan | null>;
  create(plan: NewSubscriptionPlan): Promise<SubscriptionPlan>;
  update(id: string, patch: SubscriptionPlanPatch): Promise<SubscriptionPlan>;
}
