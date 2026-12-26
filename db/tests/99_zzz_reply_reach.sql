-- 0122 (REQ-090): a support reply reaches a person without a working email by Telegram; Facebook captions open with search words.
select test.suite('reply reach');
insert into pb.staff (id, email, name, role, status, password_hash) values (test.id('rr:s'), 'rr-s@example.test', 'Reach Sup', 'support', 'active', 'x');
insert into pb.cardholder (id, email, telegram_user_id, terms_accepted) values (test.id('rr:mail'), 'rr-mail@example.test', 771091001, '1'), (test.id('rr:tg'), null, 771091002, '1'),
  (test.id('rr:bounce'), 'rr-bounce@example.test', 771091003, '1'), (test.id('rr:gone'), null, 771091004, '1'), (test.id('rr:off'), null, 771091005, '1');
insert into pb.tg_chat (chat_id, status) values (771091004, 'blocked');
insert into pb.notify_pref (cardholder_id, topic, channel, enabled) values (test.id('rr:off'), 'support', 'telegram', false);
select app.email_suppress('rr-bounce@example.test', 'bounce');
create function pg_temp.reach(p text) returns text language sql as $$ select app._cardholder_get(test.id('rr:s'), jsonb_build_object('id', test.id(p))) #>> '{cardholder,reach}' $$;
select test.eq('email first, then Telegram, else nothing', pg_temp.reach('rr:mail') || ' ' || pg_temp.reach('rr:tg') || ' ' || pg_temp.reach('rr:bounce') || ' ' || pg_temp.reach('rr:gone') || ' ' || pg_temp.reach('rr:off'), 'email telegram telegram none off');
select app._cardholder_reply(test.id('rr:s'), jsonb_build_object('id', test.id(x), 'body', 'Your card is on its way.')) from unnest(array['rr:mail', 'rr:tg', 'rr:bounce', 'rr:gone', 'rr:off']) x;
select test.eq('the answer goes by Telegram to the two whom no email reaches, once each', (select string_agg(chat_id::text, ' ' order by chat_id) from pb.tg_message where notice_code = 'cardholder_support_reply' and body like '%Your card is on its way.' and send_status = 'queued'), '771091002 771091003');
select test.eq('and it stands in their updates', (select count(*) from pb.holder_notice where code = 'cardholder_support_reply' and cardholder_id in (test.id('rr:tg'), test.id('rr:bounce'))), 2::bigint);

insert into pb.social_calendar (id, month) values (test.id('rr:cal'), '2031-01-01');
insert into pb.social_post (id, calendar_id, pillar, format, title, scheduled_at) values (test.id('rr:p'), test.id('rr:cal'), 'trust', 'image', 'The only fee', '2031-01-05');
insert into pb.social_variant (post_id, channel_id, caption, scheduled_at) select test.id('rr:p'), c, i.caption, '2031-01-05' from unnest(array['facebook', 'instagram']) c, pb.social_idea i where i.title = 'The only fee';
select test.eq('Facebook opens with what people search for, Instagram does not', (select string_agg((caption like 'Crypto card fees, all of them. One fee:%')::text, ' ' order by channel_id) from pb.social_variant where post_id = test.id('rr:p')), 'true false');
select test.ok('the text to approve holds the opening', (select final_text like '%Crypto card fees, all of them.%' from pb.social_variant where post_id = test.id('rr:p') and channel_id = 'facebook'));
select test.eq('every idea has an opening, and the opening adds no fault to the text', (select count(*) from pb.social_idea where search_open is null) || ' ' || (select count(distinct lint -> 'errors') from pb.social_variant where post_id = test.id('rr:p')), '0 1');
