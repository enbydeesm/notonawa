import { describe, it, expect, afterEach } from "vitest";
import { setNameSettings, rememberNames, cardPersonName, cardLocationName, cardParticipant, currentSceneMode } from "../../public/js/name-display.js";

const people = [{ id: "sam", aliases: JSON.stringify([{ platform: "scene", alias: "knotsam" }, { platform: "x", alias: "sam" }]) }, { id: "jo" }];
const locations = [{ id: "fs", aliases: JSON.stringify([{ platform: "scene", alias: "F&S" }]) }, { id: "hk" }];

describe("names on cards", () => {
  afterEach(() => setNameSettings({}));

  it("shows a person by the setting, and without a scene name, by their name", () => {
    rememberNames(people, locations);
    expect(currentSceneMode()).toBe("last");
    expect([cardPersonName("sam", "Sam Rivera"), cardPersonName("jo", "Jo")]).toEqual(["Sam Rivera", "Jo"]);
    setNameSettings({ scene_names: "first" });
    expect([cardPersonName("sam", "Sam Rivera"), cardPersonName("jo", "Jo"), cardPersonName(null, "Gone")]).toEqual(["knotsam", "Jo", "Gone"]);
    setNameSettings({ scene_names: "only" });
    expect(cardParticipant({ person_id: "sam", person_name: "Sam Rivera", role: "bottom" }))
      .toEqual({ name: { text: "knotsam", deleted: false }, role: "bottom" });
    expect(cardParticipant({ person_id: null, person_name: null, role: "top" }).name.deleted).toBe(true);
  });

  it("shows a location by its name, or its nickname if the setting says so and it has one", () => {
    rememberNames(people, locations);
    expect(cardLocationName("fs", "Flower & Snake")).toBe("Flower & Snake");
    setNameSettings({ location_cards: "nickname" });
    expect([cardLocationName("fs", "Flower & Snake"), cardLocationName("hk", "House of Knotty")]).toEqual(["F&S", "House of Knotty"]);
  });
});
