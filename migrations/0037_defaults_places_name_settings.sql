-- NotoNawa: default people, where people are based as City, State and
-- Country, a location's street, and how names show.
--
-- people.is_default: added to the People of new ties and workshops. NULL
-- is "not chosen": "Me" counts as a default until it's unticked (0), anyone
-- else doesn't. At most one person other than "Me" is a default
-- (src/resources/db.js clears the other when one is saved as it).
--
-- people.city, state_province, country: where they're based, in place of
-- based_in, which stays for what's already saved: the page splits it into
-- these when it next saves the person (public/js/places.js). Encrypted in
-- the browser, like based_in. country is a two-letter code (ISO 3166-1
-- alpha-2), checked on the page.
--
-- locations.street: plain, like the rest of a location's address; not shown
-- on its card.
--
-- users.scene_names ("first", "last" or "only"; NULL: last) and
-- users.location_cards ("name" or "nickname"; NULL: name): how people's
-- scene names and locations' nicknames show (Settings).
--
-- Only new columns: no table is rebuilt.

ALTER TABLE people ADD COLUMN is_default INTEGER CHECK (is_default IN (0, 1));
ALTER TABLE people ADD COLUMN city TEXT;
ALTER TABLE people ADD COLUMN state_province TEXT;
ALTER TABLE people ADD COLUMN country TEXT;
ALTER TABLE locations ADD COLUMN street TEXT;
ALTER TABLE users ADD COLUMN scene_names TEXT CHECK (scene_names IN ('first', 'last', 'only'));
ALTER TABLE users ADD COLUMN location_cards TEXT CHECK (location_cards IN ('name', 'nickname'));
