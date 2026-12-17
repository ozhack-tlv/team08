-- Contact details can be as long as an email in the users table (255 characters).
alter table units alter column contact type varchar(255);
