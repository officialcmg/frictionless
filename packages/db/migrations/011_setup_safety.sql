-- Claiming someone else's node must never lock them out, so a node can be named more than once.
-- Our payment node still allows each one only as many channels as it should have.
alter table payment_setups drop constraint payment_setups_node_id_kind_key;
create index payment_setups_node on payment_setups (node_id) where node_id is not null;
