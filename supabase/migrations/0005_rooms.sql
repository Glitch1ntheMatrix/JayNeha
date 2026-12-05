-- The hotel's room inventory (100 rooms), loaded from the wedding tracker's rooms sheet.
-- The Hosts' view reads "Rooms assigned" from here.
create table if not exists rooms (
  number text primary key,
  floor int,
  status text not null,          -- 'Assigned' or 'Available'
  room_type text,
  guests_assigned int,
  notes text,
  twin_beds boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table rooms enable row level security;
