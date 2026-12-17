-- The posting form collects contact details, so units need a column for them.
alter table units add column if not exists contact varchar(100) not null default '';
