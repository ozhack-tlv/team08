-- Optional profile picture for sign-up: a small resized image stored as a data URL.
alter table users add column if not exists avatar text;
