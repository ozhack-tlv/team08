-- Private chats: one chat per listing (unit) and per buyer; messages belong to a chat.
create table if not exists chats (
  id integer generated always as identity primary key,
  unit_uid integer not null references units(uid) on delete cascade,
  seller varchar(35) not null,        -- the listing's author
  buyer  varchar(35) not null,        -- the user who clicked "contact"
  created_at timestamptz not null default now(),
  unique (unit_uid, buyer)
);

create table if not exists messages (
  id integer generated always as identity primary key,
  chat_id integer not null references chats(id) on delete cascade,
  sender varchar(35) not null,
  body varchar(500) not null,
  sent_at timestamptz not null default now()
);

create index if not exists messages_chat_idx on messages (chat_id, id);
