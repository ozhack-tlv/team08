-- Chats identify people by users.uid (usernames can repeat now). Existing rows are converted by matching usernames.
alter table chats add column if not exists seller_uid integer references users(uid) on delete cascade;
alter table chats add column if not exists buyer_uid integer references users(uid) on delete cascade;
update chats c set seller_uid = u.uid from users u where u.username = c.seller and c.seller_uid is null;
update chats c set buyer_uid = u.uid from users u where u.username = c.buyer and c.buyer_uid is null;
delete from chats where seller_uid is null or buyer_uid is null;
alter table chats alter column seller_uid set not null;
alter table chats alter column buyer_uid set not null;
alter table chats drop constraint if exists chats_unit_uid_buyer_key;
alter table chats drop column seller;
alter table chats drop column buyer;
alter table chats add constraint chats_unit_uid_buyer_uid_key unique (unit_uid, buyer_uid);

alter table messages add column if not exists sender_uid integer references users(uid) on delete cascade;
update messages m set sender_uid = u.uid from users u where u.username = m.sender and m.sender_uid is null;
delete from messages where sender_uid is null;
alter table messages alter column sender_uid set not null;
alter table messages drop column sender;
