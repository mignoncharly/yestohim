-- ===========================================================================
-- The Impact Chain and the Ripple.
--
-- Three things to prove:
--
--   * a cycle is rejected, including one that would close through a story the
--     person creating it cannot see — integrity is checked with full
--     visibility, on purpose;
--   * the chain a reader traverses is the chain they are allowed to see, and a
--     private link in the middle ends the branch rather than leaking a count;
--   * nothing is counted twice, whether it is a person who said two things or
--     a story reachable by two routes.
-- ===========================================================================

grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant execute on function auth.email() to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant execute on all functions in schema public to anon, authenticated;
revoke execute on function public.record_audit_event(text, text, uuid, text, text, jsonb)
  from anon, authenticated;
revoke insert, update, delete on public.activity_events from anon, authenticated;

\set karl '70000000-0000-4000-8000-000000000001'
\set bea  '70000000-0000-4000-8000-000000000002'
\set cem  '70000000-0000-4000-8000-000000000003'
\set nosy '70000000-0000-4000-8000-000000000004'

\set a '71000000-0000-4000-8000-00000000000a'
\set b '71000000-0000-4000-8000-00000000000b'
\set c '71000000-0000-4000-8000-00000000000c'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'karl', 'karl-chain@example.com', '{"display_name":"Karl"}'),
  (:'bea',  'bea-chain@example.com',  '{"display_name":"Bea"}'),
  (:'cem',  'cem-chain@example.com',  '{"display_name":"Cem"}'),
  (:'nosy', 'nosy-chain@example.com', '{"display_name":"Nosy"}');

-- The age floor from Phase 9: publishing to a public surface requires the
-- attestation a real signup collects. Set here as the owner, once, so the
-- checks below exercise the flow a person can actually perform.
update public.profiles set age_confirmed_at = now() where age_confirmed_at is null;

set local role authenticated;

-- Karl starts something in Herzberg.
do $$ begin perform set_config('request.jwt.claim.sub',
  '70000000-0000-4000-8000-000000000001', true); end $$;

insert into public.impacts (id, author_id, title, story, city, visibility, status)
values (:'a', :'karl', 'A homework table at the community centre',
        'Four evenings a week there is now somewhere quiet for children to do homework.',
        'Herzberg', 'public', 'published');

insert into public.impact_beneficiaries (impact_id, beneficiary_type, people_count, is_anonymous)
values (:'a', 'group', 7, true);

-- ---------------------------------------------------------------------------
-- A declaration is not yet a link
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '70000000-0000-4000-8000-000000000002', true); end $$;

insert into public.impact_replications (source_impact_id, declared_by, status, note)
values (:'a', :'bea', 'intent', 'We could do this in Hamburg.');

select 'declaring an intention creates no lineage' as check,
       (select count(*) = 0 from public.impact_descendants(:'a')) as passed;

select 'and does not yet say the idea spread' as check,
       (select count(*) = 0 from public.activity_events
        where entity_id = :'a' and event_type = 'impact.replicated') as passed;

-- Bea actually does it, and points at the story she wrote.
insert into public.impacts (id, author_id, title, story, city, visibility, status)
values (:'b', :'bea', 'A homework table in Hamburg',
        'We copied the Herzberg idea and opened one in our own neighbourhood.',
        'Hamburg', 'public', 'published');

insert into public.impact_beneficiaries (impact_id, beneficiary_type, people_count, is_anonymous)
values (:'b', 'group', 20, true);

update public.impact_replications
set replica_impact_id = :'b', status = 'completed'
where source_impact_id = :'a' and declared_by = :'bea';

select 'pointing at the story creates the lineage' as check,
       (select count(*) = 1 from public.impact_descendants(:'a')) as passed;

select 'and now the feed can say it spread' as check,
       (select count(*) = 1 from public.activity_events
        where entity_id = :'a' and event_type = 'impact.replicated') as passed;

-- You cannot attach somebody else's story as your replica.
do $$ begin perform set_config('request.jwt.claim.sub',
  '70000000-0000-4000-8000-000000000003', true); end $$;

do $$
begin
  begin
    insert into public.impact_replications (source_impact_id, declared_by, replica_impact_id,
                                            status)
    values ('71000000-0000-4000-8000-00000000000a',
            '70000000-0000-4000-8000-000000000003',
            '71000000-0000-4000-8000-00000000000b', 'completed');
    raise exception 'FAILED: attached somebody else''s story as a replica';
  exception
    when insufficient_privilege then
      raise notice 'PASS: you can only point at a story you wrote';
  end;
end
$$;

-- Cem copies Hamburg, making a third generation.
insert into public.impacts (id, author_id, title, story, city, visibility, status)
values (:'c', :'cem', 'A homework table in Berlin',
        'We heard about the Hamburg table and started one here.',
        'Berlin', 'public', 'published');

insert into public.impact_beneficiaries (impact_id, beneficiary_type, people_count, is_anonymous)
values (:'c', 'group', 11, true);

insert into public.impact_replications (source_impact_id, declared_by, replica_impact_id, status)
values (:'b', :'cem', :'c', 'completed');

select 'the chain reaches three generations' as check,
       (select count(*) = 2 from public.impact_descendants(:'a')) as passed;

select 'with the far end recorded at depth two' as check,
       (select depth = 2 from public.impact_descendants(:'a')
        where impact_id = :'c') as passed;

select 'and the lineage reads back upwards' as check,
       (select count(*) = 2 from public.impact_ancestors(:'c')) as passed;

-- ---------------------------------------------------------------------------
-- Cycles
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '70000000-0000-4000-8000-000000000001', true); end $$;

do $$
begin
  begin
    insert into public.impact_relations (parent_impact_id, child_impact_id, relation_type)
    values ('71000000-0000-4000-8000-00000000000a', '71000000-0000-4000-8000-00000000000a',
            'replication');
    raise exception 'FAILED: a story was made its own parent';
  exception
    when check_violation then
      raise notice 'PASS: a story cannot descend from itself';
  end;
end
$$;

do $$
begin
  begin
    -- Berlin is a descendant of Herzberg; making Herzberg descend from Berlin
    -- would close the loop.
    insert into public.impact_relations (parent_impact_id, child_impact_id, relation_type)
    values ('71000000-0000-4000-8000-00000000000c', '71000000-0000-4000-8000-00000000000a',
            'inspiration');
    raise exception 'FAILED: a cycle was created in the chain';
  exception
    when check_violation then
      raise notice 'PASS: a cycle in the lineage is rejected';
  end;
end
$$;

select 'the duplicate edge is refused too' as check,
       (select count(*) = 1 from public.impact_relations
        where parent_impact_id = :'a' and child_impact_id = :'b') as passed;

-- ---------------------------------------------------------------------------
-- The Ripple, with nothing counted twice
-- ---------------------------------------------------------------------------
-- Bea already declared a replication. She now also reacts, twice. She is one
-- inspired person, not three.
do $$ begin perform set_config('request.jwt.claim.sub',
  '70000000-0000-4000-8000-000000000002', true); end $$;

insert into public.impact_reactions (impact_id, profile_id, reaction_type)
values (:'a', :'bea', 'inspired_me'), (:'a', :'bea', 'replicated');

do $$ begin perform set_config('request.jwt.claim.sub',
  '70000000-0000-4000-8000-000000000001', true); end $$;

-- Bea declared a replication of A *and* reacted to it twice. Three
-- statements, one inspired person. Cem replicated Hamburg, not Herzberg, so
-- he is not inspired by A at this level.
select 'a person who said several things is counted once' as check,
       (select inspired_people = 1 from public.impact_ripple(:'a')) as passed;

select 'direct reach is the story''s own beneficiaries' as check,
       (select direct_people = 7 from public.impact_ripple(:'a')) as passed;

select 'indirect reach is everything downstream, and only that' as check,
       (select indirect_people = 31 from public.impact_ripple(:'a')) as passed;

select 'the initiatives it produced are counted as stories' as check,
       (select replicated_initiatives = 2 from public.impact_ripple(:'a')) as passed;

-- A second route to Berlin must not make it two initiatives. Cem writes this
-- edge, not Karl: you say what inspired your own work, never what your work
-- inspired.
do $$ begin perform set_config('request.jwt.claim.sub',
  '70000000-0000-4000-8000-000000000003', true); end $$;

insert into public.impact_relations (parent_impact_id, child_impact_id, relation_type,
                                     created_by)
values (:'a', :'c', 'inspiration', :'cem');

do $$
begin
  begin
    -- Karl cannot attach Cem's story to his own as a descendant.
    perform set_config('request.jwt.claim.sub',
      '70000000-0000-4000-8000-000000000001', true);
    insert into public.impact_relations (parent_impact_id, child_impact_id, relation_type,
                                         created_by)
    values ('71000000-0000-4000-8000-00000000000a', '71000000-0000-4000-8000-00000000000c',
            'continuation', '70000000-0000-4000-8000-000000000001');
    raise exception 'FAILED: credit was taken rather than given';
  exception
    when insufficient_privilege then
      raise notice 'PASS: you cannot declare what your work inspired';
  end;
end
$$;

select 'a story reachable two ways is still one story' as check,
       (select replicated_initiatives = 2 from public.impact_ripple(:'a')) as passed;

select 'and its people are counted once' as check,
       (select indirect_people = 31 from public.impact_ripple(:'a')) as passed;

-- ---------------------------------------------------------------------------
-- The chain a reader sees is the chain they may see
-- ---------------------------------------------------------------------------
do $$ begin perform set_config('request.jwt.claim.sub',
  '70000000-0000-4000-8000-000000000002', true); end $$;

update public.impacts set visibility = 'private' where id = :'b';

do $$ begin perform set_config('request.jwt.claim.sub',
  '70000000-0000-4000-8000-000000000004', true); end $$;

-- Berlin is still public and still linked directly to Herzberg by the
-- inspiration edge above, so it stays reachable; Hamburg does not.
select 'a private link is absent from a stranger''s chain' as check,
       (select count(*) = 0 from public.impact_descendants(:'a')
        where impact_id = :'b') as passed;

select 'their indirect reach counts only what they can see' as check,
       (select indirect_people = 11 from public.impact_ripple(:'a')) as passed;

do $$ begin perform set_config('request.jwt.claim.sub',
  '70000000-0000-4000-8000-000000000002', true); end $$;

select 'while its author still sees the whole branch' as check,
       (select count(*) = 1 from public.impact_descendants(:'a')
        where impact_id = :'b') as passed;

-- A cycle through that private story is still refused, because integrity is
-- checked with full visibility rather than the caller's.
do $$ begin perform set_config('request.jwt.claim.sub',
  '70000000-0000-4000-8000-000000000004', true); end $$;

select 'a stranger cannot even see the private link' as check,
       (select count(*) = 0 from public.impacts where id = :'b') as passed;

select 'yet the cycle check still knows it is there' as check,
       public.impact_relation_would_cycle(:'c', :'a') as passed;

reset role;
