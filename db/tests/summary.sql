select suite, count(*) filter (where passed) as passed, count(*) filter (where not passed) as failed from test.results group by suite order by suite;
select 'FAIL ' || suite || ': ' || name || ' ' || coalesce(detail, '') from test.results where not passed order by id;
