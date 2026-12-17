-- Passwords are no longer stored as text. The column now holds a salted scrypt hash
-- (see src/lib/password.ts). Length rules for the real password (8-64) are enforced in code.
alter table users rename column password to password_hash;
alter table users alter column password_hash type varchar(255);
-- Replace the plain-text bootstrap password of "root" with its hash.
update users set password_hash = 'scrypt$fa5508ae3880c541f2e3e55a0b9c1b59$5524035b6bec767c845b123f981ea64cbf67e4532066fa384ce3e958de74f749' where username = 'root';
