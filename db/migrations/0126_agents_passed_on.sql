-- 0126 "We have passed your question on" leaves it to a person too, so that person gets a To do (REQ-050). The kit's sql/agents-always-answer.sql.tmpl.
-- Test: 99_zzzz_agents_always.sql, at its end.

create or replace function app._agent_says_person(p_text text) returns boolean language sql immutable set search_path = pg_catalog, pg_temp as $$
  select exists (select 1 from regexp_split_to_table(translate(lower(coalesce(p_text, '')), chr(8217), ''''), '[.!?\n]+') s
    where s !~ '\m(once|after|when|if|as soon as) (you|your)\M' and s !~ '^\s*(please |just )?(reply|write|message|send|any questions)\M' and s !~ '\m(will|shall) (never|not)\M' and (
      s ~ '\m((a|another|one of our) (real |live )?(person|human|colleagues?|team member|member of (our|the) team|specialist|manager|people)|(someone|somebody)(?! at your)|our (team|staff|people|(support|sales) team)|the team|my colleagues?)\M.{0,60}(\m(will|shall|(is|are) going to)|''ll)\M.{0,25}\m(reply|respond|answer|(get|come|be) back|contact|reach out|follow up|(be|get) in touch|look|check|confirm|review|let you know|write|call|email|text|message|help|take (it|this|over))\M'
      or s ~ '\m(i|we|let me)\M' and s ~ '(\m(will|shall|going to|let me|checking)|''ll)\M.{0,70}\m(update you|(get|come|be) back to you|(be|get) in touch|follow up|look into|check with)\M'
      or s ~ '\m(i|we)\M.{0,15}\m(passed|passing|handed|handing|forwarded|forwarding|escalated|sent|given|raised|flagged) (this|that|it|them|(all )?(of )?your (\w+ )?(message|question|request|note|case|details)s?)\M.{0,20}\m(to|for|with) (a|our|the|my)\M'
      or s ~ '\m(i|we)\M.{0,15}\m(pass|passed|passing|forwarded|forwarding) (this|that|it|them|(all )?(of )?your (\w+ )?(message|question|request|note|case|details)s?) (on|along)\M(?! to (you|the next))'
      or s ~ '\m(i|we)\M.{0,15}\m(pass|passed|passing) (on|along) (this|that|your)\M' or s ~ '\myour (\w+ )?(message|question|request|note|case|details)s? (has|have) been (passed|forwarded|handed|sent|flagged)\M'
      or s ~ '\m(i|we)\M.{0,15}\m(asked|asking|told|alerted|notified|messaged|checked with|checking with) (a|our|the|my) (team|staff|colleagues?|person|manager|owner|team member|(support|sales) team)\M(?! to (always|never|wear|lock|use|bring|leave))' or s ~ '\m(i|we)\M.{0,15}\mlet (our|the|my) (team|staff|colleagues?|person|manager|owner|team member|(support|sales) team) know\M'
      or s ~ '\myou(''ll| will) hear (back )?from\M')) $$;

update app.schema_marker set version = 126, applied_at = now();
