-- 0122 (REQ-090): a support reply reaches a person who has no email that works, by Telegram; the reply box says where a reply goes;
-- a Facebook caption opens with the words people search for. See docs/changes/2026-12-26-0122_reply_reach.md.
-- Test: db/tests/99_zzz_reply_reach.sql
create function pg_temp.patch_fn(p_sig regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig);
begin
  if position(p_old in d) = 0 then
    raise exception 'the text to change was not found in %: %', p_sig, left(p_old, 120);
  end if;
  execute replace(d, p_old, p_new);
end $$;

-- ------------------------------------------------------------------------------------------------ 1. where a reply arrives
-- email first; Telegram only when no email arrives (none on the account, or the address bounced or complained)
create function app._reply_reach(p_holder uuid) returns text language sql stable security definer set search_path = pg_catalog, public, pg_temp as $$
  select case when c.email is not null and app.email_may_send(c.email::text, 'transactional') then case when app._notify_allows(c.id, 'support', 'email', false) then 'email' else 'off' end
              when c.telegram_user_id is not null and not exists (select 1 from pb.tg_chat t where t.chat_id = c.telegram_user_id and t.status <> 'open')
                   then case when exists (select 1 from pb.notify_pref n where n.cardholder_id = c.id and n.topic = 'support' and n.channel = 'telegram' and not n.enabled) then 'off' else 'telegram' end
              else 'none' end
    from pb.cardholder c where c.id = p_holder;
$$;
revoke execute on function app._reply_reach(uuid) from public, anon, authenticated;

select pg_temp.patch_fn('app._cardholder_reply(uuid, jsonb)'::regprocedure, 'declare c pb.cardholder;', 'declare c pb.cardholder; v_msg bigint;');
select pg_temp.patch_fn('app._cardholder_reply(uuid, jsonb)'::regprocedure,
  $a$  perform app._bump('support');
  return jsonb_build_object('email', c.email, 'body', v_body);$a$,
  $a$  if app._reply_reach(c.id) = 'telegram' then
    insert into pb.holder_notice (cardholder_id, code, title, body, link, urgent)
      select c.id, k.code, k.title, k.body, k.link, k.urgent from pb.notice_kind k where k.code = 'cardholder_support_reply';
    insert into pb.tg_chat (chat_id) values (c.telegram_user_id) on conflict (chat_id) do nothing;
    v_msg := app._tg_queue(c.telegram_user_id, 'PiggyBank support answered your message:' || E'\n\n' || v_body, null, true);
    update pb.tg_message set notice_code = 'cardholder_support_reply' where id = v_msg;
  end if;
  perform app._bump('support');
  return jsonb_build_object('email', c.email, 'body', v_body);$a$);

select pg_temp.patch_fn('app._cardholder_get(uuid, jsonb)'::regprocedure, $a$'person_only', c.person_only,$a$, $a$'person_only', c.person_only, 'reach', app._reply_reach(c.id),$a$);

-- ------------------------------------------------------------------------------------------------ 2. Facebook captions
-- the opening of an idea on Facebook: what somebody types when they look for it. A person still approves the exact text.
alter table pb.social_idea add column search_open text check (search_open is null or length(search_open) between 5 and 80);
-- locks-ok: twelve rows of a small table
update pb.social_idea i set search_open = v.o
  from (values ('Top up with USDT in 60 seconds', 'Crypto card top-up with USDT.'), ('Freeze in one tap', 'Lost crypto card: how to freeze it.'),
               ('The numberless card', 'Virtual crypto card with no number on it.'), ('Poll: what next', 'Which coins can top up a crypto card?'),
               ('How points work', 'Crypto card rewards, explained.'), ('Concierge savings', 'Pay for travel and tickets with crypto.'),
               ('This month in numbers', 'Is this crypto card reliable? The figures.'), ('The only fee', 'Crypto card fees, all of them.'),
               ('The pig reacts', 'Pay for coffee with crypto.'), ('Pig meme of the week', 'Crypto card with instant payment alerts.'),
               ('AMA in the group', 'Crypto card questions, answered live.'), ('Leaderboard shout-out', 'Crypto card referral program.')) v(t, o)
 where i.title = v.t;
create function app._facebook_open() returns trigger language plpgsql security definer set search_path = pg_catalog, public, pg_temp as $$
begin
  new.caption := coalesce((select i.search_open || ' ' || new.caption from pb.social_idea i where i.search_open is not null and i.caption = new.caption order by i.id limit 1), new.caption);
  return new;
end $$;
revoke execute on function app._facebook_open() from public, anon, authenticated;
-- runs before social_variant_lint (triggers go by name), so the checks and the approval see the text that is posted
create trigger facebook_open before insert on pb.social_variant for each row when (new.channel_id = 'facebook') execute function app._facebook_open();
-- the monthly plan shows the same words as the queue
select pg_temp.patch_fn('app._social_plan_bridge(uuid)'::regprocedure, 'update app.social_plan_post set variant_id = v_var where id = s.id;',
  'update app.social_plan_post set variant_id = v_var, caption = left((select v.caption from pb.social_variant v where v.id = v_var), 2200) where id = s.id;');

update app.schema_marker set version = 122, applied_at = now();
