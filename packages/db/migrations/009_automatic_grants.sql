-- The test CKB is sent as soon as someone signs in, before we know which node they'll use.
alter table payment_setups alter column node_id drop not null;
alter table payment_setups add check (kind = 'receive' or node_id is not null);
alter table payment_setups drop constraint payment_setups_channel_attempts_check;
alter table payment_setups add constraint payment_setups_channel_attempts_check check (channel_attempts <= 5);
