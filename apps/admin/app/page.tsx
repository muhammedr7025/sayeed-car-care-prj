import { Button } from "@sayyed/ui";

/**
 * Admin Portal — desktop-first control plane: catalog & Pricing Engine config,
 * zones, workforce, finance, marketing, analytics (PRD §7.3, §11).
 * Every customer-facing price traces back to the Pricing Engine (non-negotiable #3).
 * Scaffold placeholder only.
 */
export default function Page() {
  return (
    <main className="portal">
      <h1>Sayyed Car Care — Admin Portal</h1>
      <p>Configure the service catalog, pricing rules, zones and subscription plans.</p>
      <Button>Open pricing rules</Button>
    </main>
  );
}
