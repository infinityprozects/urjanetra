-- Only the API may append technician history to the captured context of a run event.
grant update (meter_context) on public.account_site_load_events to service_role;
