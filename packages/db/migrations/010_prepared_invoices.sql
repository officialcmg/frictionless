-- A tester's wallet is open when they submit, so it makes the payment request then. It becomes the reward's
-- invoice at the moment the researcher accepts, and the tester never has to come back to get ready.
create table prepared_invoices (
  attempt_id uuid unique references attempts (id) on delete cascade,
  follow_up_id uuid unique references follow_ups (id) on delete cascade,
  payment_hash text not null unique check (payment_hash ~ '^0x[0-9a-f]{64}$'),
  invoice text not null check (length(invoice) between 1 and 4096),
  expires_at timestamptz not null,
  via_node text check (via_node ~ '^0x0[23][0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  check (num_nonnulls(attempt_id, follow_up_id) = 1)
);
