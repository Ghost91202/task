BEGIN;
ALTER TABLE public.adaptive_work_tasks
 ADD COLUMN IF NOT EXISTS depends_on text[] NOT NULL DEFAULT '{}',
 ADD COLUMN IF NOT EXISTS parent_task_id text,
 ADD COLUMN IF NOT EXISTS milestone_id text;
ALTER TABLE public.adaptive_time_entries ADD COLUMN IF NOT EXISTS work_task_id text;
-- Keep existing rows intact and check new links with the caller's normal RLS visibility.
CREATE FUNCTION public.validate_work_links() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE related text;
BEGIN
 IF NEW.project_id IS NOT NULL THEN
   PERFORM 1 FROM public.adaptive_projects WHERE id=NEW.project_id AND user_id=NEW.user_id FOR KEY SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Project unavailable'; END IF;
 END IF;
 IF TG_TABLE_NAME='adaptive_work_tasks' THEN
   FOREACH related IN ARRAY array_append(NEW.depends_on,NEW.parent_task_id) LOOP
     IF related IS NULL THEN CONTINUE; END IF;
     PERFORM 1 FROM public.adaptive_work_tasks WHERE id=related AND user_id=NEW.user_id
       AND id<>NEW.id AND project_id IS NOT DISTINCT FROM NEW.project_id FOR KEY SHARE;
     IF NOT FOUND THEN RAISE EXCEPTION 'Related task unavailable'; END IF;
   END LOOP;
 ELSE
   IF NEW.work_task_id IS NOT NULL THEN
     PERFORM 1 FROM public.adaptive_work_tasks WHERE id=NEW.work_task_id AND user_id=NEW.user_id
       AND project_id IS NOT DISTINCT FROM NEW.project_id FOR KEY SHARE;
     IF NOT FOUND THEN RAISE EXCEPTION 'Work task unavailable'; END IF;
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER check_work_links BEFORE INSERT OR UPDATE OF project_id,user_id,depends_on,parent_task_id ON public.adaptive_work_tasks
 FOR EACH ROW EXECUTE FUNCTION public.validate_work_links();
CREATE TRIGGER check_time_links BEFORE INSERT OR UPDATE OF user_id,work_task_id,project_id ON public.adaptive_time_entries
 FOR EACH ROW EXECUTE FUNCTION public.validate_work_links();
CREATE INDEX IF NOT EXISTS adaptive_time_history ON public.adaptive_time_entries(user_id,started_at DESC);
COMMIT;
