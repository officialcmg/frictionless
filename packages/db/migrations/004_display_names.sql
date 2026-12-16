-- How someone appears in studies. Optional: without one, researchers see a number.
alter table users add column display_name text check (length(display_name) between 1 and 32 and display_name = btrim(display_name));
