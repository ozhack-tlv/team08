-- Every user gets a numeric UID, assigned in order of creation.
-- Existing users are numbered first (root, the bootstrap account, is #1; the rest follow in
-- the order their rows were stored). New users get the next number automatically.
alter table users add column if not exists uid integer;

create sequence if not exists users_uid_seq owned by users.uid;

update users u set uid = s.rn
from (select username, row_number() over (order by (username = 'root') desc, ctid) as rn from users) s
where u.username = s.username and u.uid is null;

select setval('users_uid_seq', (select coalesce(max(uid), 1) from users));

alter table users alter column uid set default nextval('users_uid_seq');
alter table users alter column uid set not null;
alter table users add constraint users_uid_key unique (uid);
