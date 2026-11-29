-- Індекси для швидших запитів (безпечно запускати повторно)
create index if not exists events_ws_starts_idx   on public.events (workspace_id, starts_at desc);
create index if not exists events_ws_status_idx   on public.events (workspace_id, status);
create index if not exists event_topics_topic_idx on public.event_topics (topic_id);
create index if not exists event_topics_event_idx on public.event_topics (event_id);
create index if not exists event_files_event_idx  on public.event_files (event_id);
create index if not exists event_links_event_idx  on public.event_links (event_id);
create index if not exists event_updates_ev_idx   on public.event_updates (event_id, created_at desc);
create index if not exists ws_members_user_idx    on public.workspace_members (user_id);
create index if not exists topics_ws_idx          on public.topics (workspace_id);
