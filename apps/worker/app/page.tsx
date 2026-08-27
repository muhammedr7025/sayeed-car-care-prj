import { Button } from "@sayyed/ui";
import { getTranslations } from "@/i18n";

/**
 * Worker Portal ("Detailer App") — mobile-only, offline-tolerant PWA (PRD §7.3, §9).
 * Customer contact details reach this app masked only (non-negotiable #5).
 * Every user-facing string goes through the i18n layer (en/kn/hi, PRD §13) —
 * `react/jsx-no-literals` fails CI on any hardcoded string here.
 */
export default function Page() {
  const t = getTranslations();
  return (
    <main className="portal">
      <h1>{t("appTitle")}</h1>
      <p>{t("home.subtitle")}</p>
      <Button>{t("home.startNextJob")}</Button>
    </main>
  );
}
