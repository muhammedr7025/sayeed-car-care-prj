import { describe, it, expect } from "vitest";
import en from "../i18n/en.json";
import kn from "../i18n/kn.json";
import hi from "../i18n/hi.json";
import { translate, getTranslations, LOCALES } from "../i18n";

const enKeys = Object.keys(en).sort();

describe("worker i18n", () => {
  it("ships English + Kannada + Hindi (PRD §13)", () => {
    expect([...LOCALES]).toEqual(["en", "kn", "hi"]);
  });

  it("kn and hi define exactly the same keys as en", () => {
    expect(Object.keys(kn).sort()).toEqual(enKeys);
    expect(Object.keys(hi).sort()).toEqual(enKeys);
  });

  it("no kn/hi message is left as an untranslated copy of English", () => {
    const enMap = en as Record<string, string>;
    for (const key of enKeys) {
      expect((kn as Record<string, string>)[key]).not.toBe(enMap[key]);
      expect((hi as Record<string, string>)[key]).not.toBe(enMap[key]);
    }
  });

  it("translate() returns the locale string, falling back to en then the key", () => {
    expect(translate("appTitle", "hi")).toBe(hi.appTitle);
    expect(translate("appTitle", "en")).toBe(en.appTitle);
    expect(translate("nope.missing" as never, "en")).toBe("nope.missing");
  });

  it("getTranslations() binds a locale", () => {
    expect(getTranslations("kn")("job.arrived")).toBe(kn["job.arrived"]);
  });
});
