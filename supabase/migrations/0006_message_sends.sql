-- Which guests each Hosts' view message has been sent to (or skipped for),
-- so the ticks survive closing and reopening the send list.
create table if not exists message_sends (
  guest_id bigint not null references guests(id) on delete cascade,
  message_key text not null,            -- e.g. 'kirtanUpdate', 'room', 'event:haldi', 'custom:<hash>'
  status text not null check (status in ('sent', 'skipped')),
  sent_to text,                          -- the number or address it went to
  updated_at timestamptz not null default now(),
  primary key (guest_id, message_key)
);

alter table message_sends enable row level security;
