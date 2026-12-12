BEGIN;

CREATE OR REPLACE FUNCTION public.remove_subject(p_subject uuid, p_strategy text, p_target uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  owner_id uuid := auth.uid();
BEGIN
  IF owner_id IS NULL OR p_strategy IS NULL OR p_strategy NOT IN ('unlink', 'reassign', 'delete_tasks') THEN
    RAISE EXCEPTION 'Invalid subject operation';
  END IF;
  PERFORM 1 FROM public.subjects WHERE id = p_subject AND user_id = owner_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF p_strategy = 'reassign' THEN
    PERFORM 1 FROM public.subjects WHERE id = p_target AND id <> p_subject
      AND user_id = owner_id AND NOT is_archived FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active destination subject'; END IF;
  ELSIF p_target IS NOT NULL THEN
    RAISE EXCEPTION 'Unexpected destination subject';
  END IF;

  IF p_strategy = 'delete_tasks' THEN
    -- Keep descendants of removed tasks, including completed or unrelated subtasks.
    UPDATE public.study_plan_tasks SET parent_task_id = NULL WHERE user_id = owner_id
      AND parent_task_id IN (SELECT id FROM public.study_plan_tasks WHERE subject_id = p_subject
        AND user_id = owner_id AND completed_at IS NULL);
    DELETE FROM public.study_plan_tasks WHERE user_id = owner_id AND subject_id = p_subject AND completed_at IS NULL;
  END IF;
  UPDATE public.focus_sessions SET subject_id = p_target WHERE user_id = owner_id AND subject_id = p_subject;
  UPDATE public.study_plan_tasks SET subject_id = p_target WHERE user_id = owner_id AND subject_id = p_subject;
  UPDATE public.exams SET subject_id = p_target WHERE user_id = owner_id AND subject_id = p_subject;
  UPDATE public.flashcards SET subject_id = p_target WHERE user_id = owner_id AND subject_id = p_subject;
  UPDATE public.flashcard_decks SET subject_id = p_target WHERE user_id = owner_id AND subject_id = p_subject;
  UPDATE public.learning_notes SET subject_id = p_target WHERE user_id = owner_id AND subject_id = p_subject;
  UPDATE public.study_goals SET subject_id = p_target WHERE user_id = owner_id AND subject_id = p_subject;
  DELETE FROM public.subjects WHERE user_id = owner_id AND id = p_subject;
END;
$$;
REVOKE ALL ON FUNCTION public.remove_subject(uuid,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_subject(uuid,text,uuid) TO authenticated;

COMMIT;
