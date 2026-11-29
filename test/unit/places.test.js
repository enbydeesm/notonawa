import { describe, it, expect } from "vitest";
import { countryCode, isCountryCode, splitBasedIn, personPlace, countryField, placeLabel, CountryError } from "../../public/js/places.js";
import { COUNTRIES } from "../../public/js/countries.js";

describe("countries", () => {
  it("are every two-letter code once, each with its three-letter code", () => {
    const codes = COUNTRIES.map(([a2]) => a2);
    expect(new Set(codes).size).toBe(codes.length);
    expect(COUNTRIES.every(([a2, a3]) => /^[A-Z]{2}$/.test(a2) && /^[A-Z]{3}$/.test(a3))).toBe(true);
    expect(codes).toContain("US");
  });

  it("turns a code, a three-letter code or a name into the two-letter code", () => {
    expect(["us", "USA", "United States", "U.S.A.", "united states of america"].map(countryCode)).toEqual(Array(5).fill("US"));
    expect([countryCode("CAN"), countryCode("Canada"), countryCode("UK"), countryCode("Côte d'Ivoire"), countryCode("Ivory Coast")])
      .toEqual(["CA", "CA", "GB", "CI", "CI"]);
    expect([countryCode("Narnia"), countryCode(""), countryCode(null)]).toEqual([null, null, null]);
    expect([isCountryCode("US"), isCountryCode("us"), isCountryCode("USA")]).toEqual([true, false, false]);
  });
});

describe("splitBasedIn", () => {
  it("is the city first, the state second, and with three or more, the last a country", () => {
    expect(splitBasedIn("Seattle")).toEqual({ city: "Seattle", state_province: null, country: null });
    expect(splitBasedIn(" Seattle , WA ")).toEqual({ city: "Seattle", state_province: "WA", country: null });
    expect(splitBasedIn("Toronto, ON, Canada")).toEqual({ city: "Toronto", state_province: "ON", country: "CA" });
    expect(splitBasedIn("Leeds, Yorkshire, England")).toEqual({ city: "Leeds", state_province: "Yorkshire", country: "GB" });
    // A last part that isn't a country is left out.
    expect(splitBasedIn("Seattle, WA, Cascadia")).toEqual({ city: "Seattle", state_province: "WA", country: null });
    // More than three: the first, the second to last and the last.
    expect(splitBasedIn("Brooklyn, New York, NY, USA")).toEqual({ city: "Brooklyn", state_province: "NY", country: "US" });
    expect(splitBasedIn("")).toEqual({ city: null, state_province: null, country: null });
    expect(splitBasedIn(null)).toEqual({ city: null, state_province: null, country: null });
  });
});

describe("personPlace", () => {
  it("is what was typed, or for someone saved before, their old Based in split", () => {
    expect(personPlace({ city: " Seattle ", state_province: "WA", country: "usa" })).toEqual({ city: "Seattle", state_province: "WA", country: "US" });
    expect(personPlace({ based_in: "Portland, OR" })).toEqual({ city: "Portland", state_province: "OR", country: null });
    // Once any of the three has something, the old line is ignored.
    expect(personPlace({ city: "Seattle", based_in: "Portland, OR" })).toEqual({ city: "Seattle", state_province: null, country: null });
  });

  it("drops a country that isn't one, unless it was typed in the form", () => {
    expect(countryField("Narnia", false)).toBeNull();
    expect(() => countryField("Narnia", true)).toThrow(CountryError);
    expect(() => personPlace({ country: "Narnia" }, { strict: true })).toThrow("isn't a country code");
    expect(countryField("  ", true)).toBeNull();
  });
});

describe("placeLabel", () => {
  it("joins what's there, or shows an old Based in as it was", () => {
    expect(placeLabel({ city: "Seattle", state_province: "WA", country: "US" })).toBe("Seattle, WA, US");
    expect(placeLabel({ city: "Seattle", country: "US" })).toBe("Seattle, US");
    expect(placeLabel({ based_in: "Seattle, Washington" })).toBe("Seattle, Washington");
    expect(placeLabel({})).toBe("");
  });
});
