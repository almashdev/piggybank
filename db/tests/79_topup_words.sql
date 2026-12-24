-- 0079: the "Top-up seen" notice reads as a sentence with each coin's own words for its usual time (REQ-084).
select test.suite('top-up words');
select test.eq('the notice never doubles "about"', (select string_agg(a.id, ', ') from pb.funding_asset a, pb.notice_kind k
  where k.code = 'fund_detected' and (replace(k.body, '{eta}', a.eta) ~* 'about about' or replace(k.tg_body, '{eta}', a.eta) ~* 'about about')), null);
select test.ok('it still says how many confirmations and the usual time', (select body like '%{confirmations} of {needed}%' and body like '%{eta}%' and tg_body like '%{eta}%' from pb.notice_kind where code = 'fund_detected'));
