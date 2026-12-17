-- One like per user per post. kind says which table the post is in ('unit' = units, 'post' = posts).
create table if not exists likes (
  username varchar(20) not null,
  kind varchar(10) not null check (kind in ('unit', 'post')),
  post_uid integer not null,
  created_at timestamptz not null default now(),
  primary key (username, kind, post_uid)
);
