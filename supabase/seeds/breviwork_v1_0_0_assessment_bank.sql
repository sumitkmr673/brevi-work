-- BreviWork — Assessment Bank Seed Package: breviwork-v1.0.0 (Draft Only)
-- Source of truth: docs/assessment_question_bank_v1.md (Phase B1.1 approved)
-- IMPORTANT:
--   - Creates breviwork-v1.0.0 in status='draft' (does NOT auto-publish).
--   - To publish, run separately as postgres:
--       SELECT public.publish_assessment_bank(id)
--       FROM public.assessment_bank_versions WHERE version_key = 'breviwork-v1.0.0';
--   - Scoring convention (provisional, unvalidated, not official MBTI):
--       * target_pole stores each item's own keyed pole (E/I, S/N, T/F, J/P, or PREF).
--       * reverse_scored = false for all 80 positively keyed items.
--       * Axis-relative contribution: x = value - 3; +x for {E,S,T,J}, -x for {I,N,F,P}.
--       * WORK_PREF items (PREF) are excluded from personality totals and override
--         personality-based scheduling heuristics.
--       * Provisional near-tie band: |D| <= 12.5 where D = 100 * R / (2n).

do $$
declare
  v_bank_id uuid;
  v_qid uuid;
begin
  if exists (select 1 from public.assessment_bank_versions where version_key = 'breviwork-v1.0.0') then
    raise exception 'Assessment bank breviwork-v1.0.0 already exists; refusing to overwrite' using errcode = '23505';
  end if;

  insert into public.assessment_bank_versions (version_key, status, is_active, standard_count, extended_count)
  values ('breviwork-v1.0.0', 'draft', false, 40, 80)
  returning id into v_bank_id;

  -- 1. ei_01 (EI / E / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_01', 'EI', true, true, 1, 'I often come away from a conversation with more energy than I had before it.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'E', false, 1.00);

  -- 2. ei_02 (EI / E / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_02', 'EI', false, true, 2, 'When I need a boost, spending time with someone is my first choice.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'E', false, 1.00);

  -- 3. ei_03 (EI / I / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_03', 'EI', true, true, 3, 'When my energy is low, I regain it better by myself than with other people.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'I', false, 1.00);

  -- 4. ei_04 (EI / I / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_04', 'EI', false, true, 4, 'Long periods in company use up my energy faster than long periods on my own.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'I', false, 1.00);

  -- 5. ei_05 (EI / E / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_05', 'EI', true, true, 5, 'Talking an idea through helps me work out what I think.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'E', false, 1.00);

  -- 6. ei_06 (EI / E / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_06', 'EI', false, true, 6, 'Describing an experience to someone helps me make sense of it.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'E', false, 1.00);

  -- 7. ei_07 (EI / E / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_07', 'EI', false, true, 7, 'Hearing myself explain the options helps me reach a decision.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'E', false, 1.00);

  -- 8. ei_08 (EI / E / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_08', 'EI', false, true, 8, 'When something puzzles me, discussing it moves my thinking forward.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'E', false, 1.00);

  -- 9. ei_09 (EI / I / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_09', 'EI', false, true, 9, 'I untangle a problem by going over it silently.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'I', false, 1.00);

  -- 10. ei_10 (EI / I / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_10', 'EI', true, true, 10, 'I make sense of how I feel by thinking it over privately.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'I', false, 1.00);

  -- 11. ei_11 (EI / I / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_11', 'EI', false, true, 11, 'By the time I talk about something, I have usually done most of the thinking.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'I', false, 1.00);

  -- 12. ei_12 (EI / I / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_12', 'EI', false, true, 12, 'My opinions take shape mainly while I am thinking by myself.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'I', false, 1.00);

  -- 13. ei_13 (EI / E / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_13', 'EI', true, true, 13, 'Ideally, my week would bring me into contact with a wide variety of people.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'E', false, 1.00);

  -- 14. ei_14 (EI / E / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_14', 'EI', false, true, 14, 'In my ideal week, most of my free time includes other people.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'E', false, 1.00);

  -- 15. ei_15 (EI / I / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_15', 'EI', false, true, 15, 'Ideally, my social time would centre on a handful of people.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'I', false, 1.00);

  -- 16. ei_16 (EI / I / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_16', 'EI', true, true, 16, 'A modest amount of social contact each week satisfies me.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'I', false, 1.00);

  -- 17. ei_17 (EI / E / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_17', 'EI', true, true, 17, 'In a spare moment, I like to take in what is going on around me.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'E', false, 1.00);

  -- 18. ei_18 (EI / I / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'ei_18', 'EI', true, true, 18, 'My attention naturally settles on my own thoughts.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'EI', 'I', false, 1.00);

  -- 19. sn_01 (SN / S / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_01', 'SN', true, true, 19, 'The specific features of a new place are what catch my eye first.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'S', false, 1.00);

  -- 20. sn_02 (SN / N / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_02', 'SN', true, true, 20, 'My attention goes to the pattern that connects separate pieces of information.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'N', false, 1.00);

  -- 21. sn_03 (SN / S / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_03', 'SN', false, true, 21, 'When I hear about an event, I am most interested in what exactly took place.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'S', false, 1.00);

  -- 22. sn_04 (SN / N / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_04', 'SN', false, true, 22, 'The general theme of a discussion holds my interest more than its individual points.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'N', false, 1.00);

  -- 23. sn_05 (SN / S / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_05', 'SN', false, true, 23, 'Exact particulars, such as times or amounts, make information clearer to me.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'S', false, 1.00);

  -- 24. sn_06 (SN / N / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_06', 'SN', false, true, 24, 'Topics that seem far apart often strike me as connected.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'N', false, 1.00);

  -- 25. sn_07 (SN / S / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_07', 'SN', true, true, 25, 'I usually take a statement at its most direct meaning.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'S', false, 1.00);

  -- 26. sn_08 (SN / N / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_08', 'SN', false, true, 26, 'I look for a meaning beyond the literal words of what I hear.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'N', false, 1.00);

  -- 27. sn_09 (SN / S / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_09', 'SN', false, true, 27, 'My understanding of a situation rests on what I can directly observe.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'S', false, 1.00);

  -- 28. sn_10 (SN / N / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_10', 'SN', true, true, 28, 'A single observation often sets me thinking about what it implies.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'N', false, 1.00);

  -- 29. sn_11 (SN / S / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_11', 'SN', false, true, 29, 'My interest in a topic centres on how things stand today.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'S', false, 1.00);

  -- 30. sn_12 (SN / N / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_12', 'SN', false, true, 30, 'Seeing how something is done sets me imagining other forms it could take.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'N', false, 1.00);

  -- 31. sn_13 (SN / S / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_13', 'SN', true, true, 31, 'When I discuss an idea, I like to tie it to something that already exists.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'S', false, 1.00);

  -- 32. sn_14 (SN / N / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_14', 'SN', true, true, 32, 'A new development sets me wondering where it could lead.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'N', false, 1.00);

  -- 33. sn_15 (SN / S / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_15', 'SN', false, true, 33, 'When something is new to me, I would rather begin with a real case than a general idea.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'S', false, 1.00);

  -- 34. sn_16 (SN / N / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_16', 'SN', true, true, 34, 'Grasping the principle behind something new is my way into it.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'N', false, 1.00);

  -- 35. sn_17 (SN / S / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_17', 'SN', true, true, 35, 'My own first-hand experience is my main guide to understanding a new situation.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'S', false, 1.00);

  -- 36. sn_18 (SN / N / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'sn_18', 'SN', false, true, 36, 'I give weight to a hunch about how things fit together.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'SN', 'N', false, 1.00);

  -- 37. tf_01 (TF / T / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_01', 'TF', true, true, 37, 'When choosing between work options, I rely first on objective criteria such as cost or accuracy.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'T', false, 1.00);

  -- 38. tf_02 (TF / F / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_02', 'TF', true, true, 38, 'When choosing between work options, I give early weight to how the decision will affect the people involved.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'F', false, 1.00);

  -- 39. tf_03 (TF / T / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_03', 'TF', false, true, 39, 'I find a recommendation more convincing when its reasoning is laid out step by step.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'T', false, 1.00);

  -- 40. tf_04 (TF / F / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_04', 'TF', false, true, 40, 'I find a recommendation more convincing when it reflects the values of the team.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'F', false, 1.00);

  -- 41. tf_05 (TF / T / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_05', 'TF', false, true, 41, 'In a tough choice, I try to step back from personal feelings to evaluate the facts evenly.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'T', false, 1.00);

  -- 42. tf_06 (TF / F / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_06', 'TF', false, true, 42, 'In a tough choice, I check whether the option feels right for my personal principles.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'F', false, 1.00);

  -- 43. tf_07 (TF / T / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_07', 'TF', true, true, 43, 'When evaluating a colleague''s work, I weigh it primarily against measurable errors and technical accuracy.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'T', false, 1.00);

  -- 44. tf_08 (TF / F / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_08', 'TF', false, true, 44, 'When giving feedback, I make sure to frame suggestions in a way that preserves the working relationship.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'F', false, 1.00);

  -- 45. tf_09 (TF / T / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_09', 'TF', false, true, 45, 'In a workplace disagreement, testing the strength of each argument matters most to me.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'T', false, 1.00);

  -- 46. tf_10 (TF / F / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_10', 'TF', true, true, 46, 'In a workplace disagreement, I prioritize an outcome that respects each person''s needs and personal values.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'F', false, 1.00);

  -- 47. tf_11 (TF / T / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_11', 'TF', true, true, 47, 'Applying the same rule consistently to everyone feels fairer than making exceptions.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'T', false, 1.00);

  -- 48. tf_12 (TF / F / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_12', 'TF', true, true, 48, 'Adjusting a standard for someone''s specific circumstances often feels fairer than strict uniformity.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'F', false, 1.00);

  -- 49. tf_13 (TF / T / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_13', 'TF', false, true, 49, 'Clear written policies help a team run smoothly because expectations stay predictable.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'T', false, 1.00);

  -- 50. tf_14 (TF / F / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_14', 'TF', false, true, 50, 'Informal understanding between colleagues often works better than relying strictly on written rules.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'F', false, 1.00);

  -- 51. tf_15 (TF / T / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_15', 'TF', false, true, 51, 'I judge a completed project primarily by whether it met its stated targets.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'T', false, 1.00);

  -- 52. tf_16 (TF / F / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_16', 'TF', true, true, 52, 'I judge a completed project largely by its positive impact on the people affected by it.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'F', false, 1.00);

  -- 53. tf_17 (TF / T / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_17', 'TF', true, true, 53, 'In a review, I weigh whether the decision is logically sound above whether people feel comfortable with it.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'T', false, 1.00);

  -- 54. tf_18 (TF / F / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'tf_18', 'TF', false, true, 54, 'In a review, keeping morale steady matters enough to choose my timing carefully before raising criticism.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'TF', 'F', false, 1.00);

  -- 55. jp_01 (JP / J / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_01', 'JP', true, true, 55, 'I feel most comfortable starting a workday when I have a clear plan of what I will tackle first.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'J', false, 1.00);

  -- 56. jp_02 (JP / P / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_02', 'JP', true, true, 56, 'I prefer to start a workday with room to pick the task that fits the moment best.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'P', false, 1.00);

  -- 57. jp_03 (JP / J / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_03', 'JP', false, true, 57, 'Having a written checklist helps me feel settled about my workload.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'J', false, 1.00);

  -- 58. jp_04 (JP / P / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_04', 'JP', false, true, 58, 'Keeping my task plan loose lets me spot better opportunities as the day unfolds.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'P', false, 1.00);

  -- 59. jp_05 (JP / J / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_05', 'JP', false, true, 59, 'I like to map out milestones before I begin a multi-day task.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'J', false, 1.00);

  -- 60. jp_06 (JP / P / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_06', 'JP', false, true, 60, 'I prefer to figure out the next step of a multi-day task after completing the current one.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'P', false, 1.00);

  -- 61. jp_07 (JP / J / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_07', 'JP', true, true, 61, 'Once a workable option appears, I prefer to decide quickly and move on.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'J', false, 1.00);

  -- 62. jp_08 (JP / P / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_08', 'JP', true, true, 62, 'I like to keep a decision open for as long as new information might improve it.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'P', false, 1.00);

  -- 63. jp_09 (JP / J / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_09', 'JP', false, true, 63, 'Having an open, undecided issue on my list feels distracting until it is settled.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'J', false, 1.00);

  -- 64. jp_10 (JP / P / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_10', 'JP', false, true, 64, 'Leaving several possibilities open at once feels energizing rather than stressful.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'P', false, 1.00);

  -- 65. jp_11 (JP / J / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_11', 'JP', true, true, 65, 'I prefer to keep my daily schedule settled as planned once I have laid it out.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'J', false, 1.00);

  -- 66. jp_12 (JP / P / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_12', 'JP', true, true, 66, 'Shifting gears when something unexpected arrives usually feels easy for me.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'P', false, 1.00);

  -- 67. jp_13 (JP / J / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_13', 'JP', false, true, 67, 'I prefer to close out my current commitment before opening a new line of work.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'J', false, 1.00);

  -- 68. jp_14 (JP / P / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_14', 'JP', false, true, 68, 'I prefer leaving room to pivot to a different activity when a fresh opportunity comes up.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'P', false, 1.00);

  -- 69. jp_15 (JP / J / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_15', 'JP', true, true, 69, 'I prefer settling my timeline and locking in milestones well before a deadline.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'J', false, 1.00);

  -- 70. jp_16 (JP / P / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_16', 'JP', true, true, 70, 'I prefer keeping my approach open and adjusting my work as the deadline nears.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'P', false, 1.00);

  -- 71. jp_17 (JP / J / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_17', 'JP', false, true, 71, 'I prefer following a consistent, structured routine throughout the workweek.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'J', false, 1.00);

  -- 72. jp_18 (JP / P / std=false)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'jp_18', 'JP', false, true, 72, 'I prefer a flexible workweek that adapts naturally to changing priorities.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'JP', 'P', false, 1.00);

  -- 73. wp_01 (WORK_PREF / PREF / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'wp_01', 'WORK_PREF', true, true, 73, 'I prefer scheduling my most demanding focus work in the morning rather than the afternoon.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'WORK_PREF', 'PREF', false, 1.00);

  -- 74. wp_02 (WORK_PREF / PREF / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'wp_02', 'WORK_PREF', true, true, 74, 'I prefer long, uninterrupted focus blocks of 90 minutes or more over shorter segments.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'WORK_PREF', 'PREF', false, 1.00);

  -- 75. wp_03 (WORK_PREF / PREF / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'wp_03', 'WORK_PREF', true, true, 75, 'I prefer to batch similar small tasks together in one dedicated session.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'WORK_PREF', 'PREF', false, 1.00);

  -- 76. wp_04 (WORK_PREF / PREF / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'wp_04', 'WORK_PREF', true, true, 76, 'I want buffer time built into my daily schedule for unexpected tasks or overruns.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'WORK_PREF', 'PREF', false, 1.00);

  -- 77. wp_05 (WORK_PREF / PREF / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'wp_05', 'WORK_PREF', true, true, 77, 'I prefer to cluster meetings together rather than spreading them throughout the day.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'WORK_PREF', 'PREF', false, 1.00);

  -- 78. wp_06 (WORK_PREF / PREF / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'wp_06', 'WORK_PREF', true, true, 78, 'For complex tasks, I prefer working independently rather than collaborating live with others.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'WORK_PREF', 'PREF', false, 1.00);

  -- 79. wp_07 (WORK_PREF / PREF / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'wp_07', 'WORK_PREF', true, true, 79, 'I work more steadily when I take short scheduled breaks between work blocks.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'WORK_PREF', 'PREF', false, 1.00);

  -- 80. wp_08 (WORK_PREF / PREF / std=true)
  insert into public.assessment_questions (bank_version_id, question_key, domain, in_standard, in_extended, display_order, prompt_text, wording_version, scoring_version)
  values (v_bank_id, 'wp_08', 'WORK_PREF', true, true, 80, 'I prefer finishing higher-priority tasks early in the day before moving to routine work.', 1, 1)
  returning id into v_qid;
  insert into assessment_private.assessment_question_scoring (question_id, scoring_version, domain, target_pole, reverse_scored, weight)
  values (v_qid, 1, 'WORK_PREF', 'PREF', false, 1.00);

  raise notice 'SEEDED_DRAFT_BANK breviwork-v1.0.0 id=% (80 questions, 80 scoring rows)', v_bank_id;
end;
$$;
