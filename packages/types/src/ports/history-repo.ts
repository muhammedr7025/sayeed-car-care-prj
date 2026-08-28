export interface ServiceHistoryEntry {
  bookingId: string;
  serviceItemId: string;
  serviceName: string;
  totalPaise: number;
  completedAtIso: string;
  invoiceNumber: string | null;
}

/** Read port for a vehicle's service-history timeline (HIST-1). */
export interface HistoryRepo {
  /** Completed services for a vehicle, newest first. */
  forVehicle(vehicleId: string): Promise<ServiceHistoryEntry[]>;
}
