-- NotoNawa: a location's socials and listings (its website, Instagram,
-- Shibari Study or Shibari Atlas page and the like).
--
-- locations.aliases: as people.aliases (migration 0016), one encrypted
-- field: a JSON list of { platform, alias } (public/js/aliases.js), sealed
-- whole in the browser, and searched on the device like people's.
--
-- Only a new column: no table is rebuilt.

ALTER TABLE locations ADD COLUMN aliases TEXT;
