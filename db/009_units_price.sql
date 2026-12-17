-- Price per lesson (in shekels) for private-lesson units. Empty for other kinds of units.
alter table units add column if not exists price integer check (price is null or (price >= 0 and price <= 9999));
