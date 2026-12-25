-- Files sent in the background (0100): a key stores once for one person, and one pick is one message and one notice.
select test.suite('uploads');
\set key 0f8fad5b-d9cb-469f-a165-70867728950e
select test.eq('the first try stores', app.upload_claim('person-a', 'dispute-evidence', :'key') ->> 'state', 'new');
select test.eq('a second try at the same time waits', app.upload_claim('person-a', 'dispute-evidence', :'key') ->> 'state', 'busy');
select app.upload_done('person-a', 'dispute-evidence', :'key', '{"ok":"one"}');
select test.eq('a retry gets the first answer', app.upload_claim('person-a', 'dispute-evidence', :'key') -> 'answer' ->> 'ok', 'one');
select test.eq('another person with the same key starts their own', app.upload_claim('person-b', 'dispute-evidence', :'key') ->> 'state', 'new');
