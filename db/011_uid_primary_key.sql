-- uid becomes the primary identifier of users. Usernames are now just display names (they may repeat);
-- people log in with their email (kept unique, case-insensitive).
alter table users drop constraint users_pkey;
alter table users add constraint users_pkey primary key (uid);
create unique index if not exists users_email_key on users (lower(email));

-- likes: identify the user by uid instead of by username.
alter table likes add column if not exists user_uid integer;
update likes l set user_uid = u.uid from users u where u.username = l.username and l.user_uid is null;
delete from likes where user_uid is null;
alter table likes drop constraint likes_pkey;
alter table likes alter column username drop not null;
alter table likes alter column user_uid set not null;
alter table likes add constraint likes_pkey primary key (user_uid, kind, post_uid);
alter table likes add constraint likes_user_uid_fkey foreign key (user_uid) references users(uid) on delete cascade;

-- Transition helper: keeps likes.username and likes.user_uid in sync, so code that still writes
-- only the username (the version live before this change) keeps working. Drop it together with
-- likes.username in a later cleanup file once everyone runs the new code.
--;
create or replace function likes_fill_ids() returns trigger as $$
begin
  if new.user_uid is null then
    select uid into new.user_uid from users where username = new.username;
  end if;
  if new.username is null then
    select username into new.username from users where uid = new.user_uid;
  end if;
  return new;
end;
$$ language plpgsql;
--;
create trigger likes_fill_ids before insert on likes for each row execute function likes_fill_ids();
