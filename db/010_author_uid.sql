-- Every post (posts and units) stores the UID of the user who wrote it.
alter table posts add column if not exists author_uid integer references users(uid) on delete set null;
alter table units add column if not exists author_uid integer references users(uid) on delete set null;

-- Existing rows: match the stored author name to a username in users.
update posts p set author_uid = u.uid from users u where lower(u.username) = lower(p.author) and p.author_uid is null;
update units p set author_uid = u.uid from users u where lower(u.username) = lower(p.author) and p.author_uid is null;
