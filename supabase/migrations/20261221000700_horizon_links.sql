  BEGIN;
  -- Existing study records retain their original recurrence format. Owner checks
  -- also protect links during imports from the standalone planning screen.
  CREATE OR REPLACE FUNCTION public.check_planner_links() RETURNS trigger
  LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
  DECLARE linked boolean := true;
  BEGIN
  CASE TG_TABLE_NAME
  WHEN 'horizon_focus_blocks' THEN
    linked := EXISTS(SELECT FROM horizon_tasks WHERE id=NEW.task_id AND user_id=NEW.user_id);
  WHEN 'horizon_tasks' THEN
    linked := NEW.parent_objective_id IS NULL OR EXISTS(SELECT FROM horizon_objectives WHERE id=NEW.parent_objective_id AND user_id=NEW.user_id AND persona=NEW.persona);
  WHEN 'horizon_objectives' THEN
    linked := NEW.parent_id IS NULL OR EXISTS(SELECT FROM horizon_objectives WHERE id=NEW.parent_id AND user_id=NEW.user_id AND persona=NEW.persona AND id<>NEW.id);
  WHEN 'long_term_goals' THEN
    linked := NEW.parent_goal_id IS NULL OR EXISTS(SELECT FROM long_term_goals WHERE id=NEW.parent_goal_id AND user_id=NEW.user_id AND id<>NEW.id AND (category='professional')=(NEW.category='professional'));
  WHEN 'study_plan_tasks' THEN
    linked := NEW.goal_id IS NULL OR EXISTS(SELECT FROM long_term_goals WHERE id=NEW.goal_id AND user_id=NEW.user_id AND category<>'professional');
    IF TG_OP='UPDATE' AND OLD.recurrence_rule LIKE 'hz1:%' AND NEW.recurrence_rule IS DISTINCT FROM OLD.recurrence_rule AND NEW.updated_at<=OLD.updated_at THEN
      RAISE EXCEPTION 'Schedule changed. Refresh before editing.';
    END IF;
  END CASE;
  IF NOT linked THEN RAISE EXCEPTION 'Plan link unavailable'; END IF;
  RETURN NEW;
  END $$;
  DO $$
  DECLARE tbl text;
  BEGIN
  FOREACH tbl IN ARRAY ARRAY['horizon_focus_blocks','horizon_tasks','horizon_objectives','long_term_goals','study_plan_tasks'] LOOP
  EXECUTE format('CREATE OR REPLACE TRIGGER check_planner_links BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.check_planner_links()',tbl);
  END LOOP;
  END $$;
  CREATE INDEX IF NOT EXISTS planner_parent_lookup ON public.long_term_goals(user_id,parent_goal_id);
  COMMIT;
