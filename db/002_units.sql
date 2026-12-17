-- Units table: every row is one "unit" (post).
create table if not exists units (
  uid integer generated always as identity primary key,
  author varchar(35) not null,
  date timestamptz not null default now(),
  title varchar(45) not null,
  body varchar(400) not null,
  hits integer not null default 0,
  photo_count integer not null default 0,
  tags text not null default ''
);
