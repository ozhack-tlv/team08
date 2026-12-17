-- Users table: every row is one user.
create table if not exists users (
  username varchar(20) primary key,
  password varchar(25) not null,
  phone varchar(10) not null,
  email varchar(255) not null,
  admin boolean not null default false
);

-- Bootstrap account.
insert into users (username, password, phone, email, admin)
values ('root', 'toor', '0500000000', 'a@a.a', true)
on conflict (username) do nothing;
