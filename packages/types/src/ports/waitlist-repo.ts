/** "Notify me when live" lead for an unserviceable address (PRD §8.2). */
export interface NewWaitlistLead {
  customerId: string;
  pincode: string;
  lat: number;
  lng: number;
}

export interface WaitlistRepo {
  addLead(lead: NewWaitlistLead): Promise<void>;
}
