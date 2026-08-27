/**
 * A curated make/model catalog for the garage's search-as-you-type suggestions
 * (VEH-1). Not exhaustive and not validated against on submit — `make`/`model`
 * stay free text (a customer with an uncommon car must still be able to add
 * it) — this only powers the browser's native `<datalist>` suggestions.
 */
export const MODELS_BY_MAKE: Record<string, string[]> = {
  Maruti_Suzuki: ["Swift", "Baleno", "Dzire", "Wagon R", "Ertiga", "Brezza", "Fronx"],
  Hyundai: ["i10", "i20", "Venue", "Creta", "Verna", "Alcazar", "Exter"],
  Tata: ["Tiago", "Altroz", "Nexon", "Punch", "Harrier", "Safari"],
  Mahindra: ["XUV300", "XUV700", "Scorpio-N", "Thar", "Bolero"],
  Honda: ["Amaze", "City", "Elevate"],
  Toyota: ["Glanza", "Urban Cruiser", "Innova Crysta", "Fortuner", "Camry"],
  Kia: ["Sonet", "Seltos", "Carens"],
  Volkswagen: ["Virtus", "Taigun"],
  Skoda: ["Slavia", "Kushaq"],
  BMW: ["3 Series", "5 Series", "X1", "X3", "X5"],
  "Mercedes-Benz": ["C-Class", "E-Class", "GLA", "GLC"],
  Audi: ["A4", "A6", "Q3", "Q5"],
  Volvo: ["XC40", "XC60", "XC90"],
  "Jaguar Land Rover": ["Range Rover Evoque", "Range Rover Sport", "Defender"],
};

export const VEHICLE_MAKES: string[] = Object.keys(MODELS_BY_MAKE).map((key) => key.replace(/_/g, " "));

const NORMALIZED_MAKES = new Map(Object.keys(MODELS_BY_MAKE).map((key) => [key.replace(/_/g, " "), key]));

/** Suggested models for `make`, or every model in the catalog if `make` isn't
 *  a recognised one yet (still just suggestions, not a hard constraint). */
export function modelsForMake(make: string): string[] {
  const key = NORMALIZED_MAKES.get(make.trim());
  if (key) return MODELS_BY_MAKE[key] ?? [];
  return Object.values(MODELS_BY_MAKE).flat();
}
