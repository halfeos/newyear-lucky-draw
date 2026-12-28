begin;
-- Serialize this upgrade with draw and roster operations.
select id from lucky.settings where id=1 for update;
create table lucky.reset_checks(
 organizer uuid primary key, challenge uuid not null, requested timestamptz not null,
 original_session uuid not null, snapshot jsonb not null
);
alter table lucky.reset_checks enable row level security;
create table lucky.pin_failures(
 person int primary key references lucky.people(id) on delete cascade,
 attempts int not null, since timestamptz not null
);
alter table lucky.pin_failures enable row level security;
alter table lucky.people alter column pin drop default;
with old as (
 select id,row_number() over(order by id) as ix from lucky.people where pin !~ '^[1-9][0-9]{3}$'
), pool as (
 select v::text as pin,row_number() over(order by gen_random_uuid()) as ix
 from generate_series(1000,9999) as v where not exists(select 1 from lucky.people where pin=v::text)
)
update lucky.people t set pin=pool.pin from old join pool using(ix) where t.id=old.id;
alter table lucky.people add constraint lucky_pin_digits check(pin ~ '^[1-9][0-9]{3}$');
create function lucky.draw_snapshot() returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_array(id,hosted,played,prize) order by id),'[]'::jsonb)
 from lucky.people where hosted is not null or played is not null
$$;
revoke all on function lucky.draw_snapshot() from public,anon,authenticated;
-- Keep the existing authorization policy and other installation-specific settings.
do $upgrade$
declare
 original text:=pg_get_functiondef('public.lucky_draw(text,jsonb)'::regprocedure);
 src text:=original;
begin
 src:=replace(src,$a$if op in ('play','import','save','host')$a$,$a$if op in ('play','import','save','host','add','edit','remove','reset_check','reset_results')$a$);
 src:=replace(src,$a$if op='find' then$a$,$b$
 if op='reset_check' then
   if not exists(select 1 from lucky.people where played is not null or hosted is not null) then raise exception 'ยังไม่มีผลให้รีเซ็ต'; end if;
   if (p->>'hosted')::int is distinct from (select count(hosted) from lucky.people)
      or (p->>'played')::int is distinct from (select count(played) from lucky.people) then
     raise exception 'มีผลใหม่ กรุณาปิดหน้าต่างและเปิดการตั้งค่าอีกครั้ง';
   end if;
   insert into lucky.reset_checks(organizer,challenge,requested,original_session,snapshot)
   values(auth.uid(),gen_random_uuid(),clock_timestamp(),(auth.jwt()->>'session_id')::uuid,lucky.draw_snapshot())
   on conflict(organizer) do update set challenge=excluded.challenge, requested=excluded.requested,
      original_session=excluded.original_session,snapshot=excluded.snapshot;
   return (select jsonb_build_object('challenge',challenge) from lucky.reset_checks where organizer=auth.uid());
 elsif op='reset_results' then
   if not exists(
      select 1 from lucky.reset_checks c join auth.sessions ss on ss.user_id=c.organizer
      where c.organizer=auth.uid() and c.challenge=(p->>'challenge')::uuid
      and c.requested>clock_timestamp()-interval '2 minutes'
      and ss.id=(auth.jwt()->>'session_id')::uuid and ss.id<>c.original_session
      and ss.created_at>c.requested and (ss.not_after is null or ss.not_after>clock_timestamp())
      and auth.jwt()->'amr' @> '[{"method":"password"}]'::jsonb
      and c.snapshot=lucky.draw_snapshot()
   ) then raise exception 'ยืนยันรหัสผ่านใหม่อีกครั้ง หรือโหลดผลล่าสุดก่อนรีเซ็ต'; end if;
   delete from lucky.reset_checks where organizer=auth.uid();
   update lucky.people set hosted=null,played=null,request=null,prize=null,msg=null
     where hosted is not null or played is not null;
   update lucky.settings set opened=false where id=1 returning * into s;
 elsif op='add' then
   if (select count(*) from lucky.people)>=600 then raise exception 'ครบ 600 คนแล้ว'; end if;
   insert into lucky.people(name,team,pin)
   select trim(p->>'name'),trim(coalesce(p->>'team','')),v::text from generate_series(1000,9999) v
   where not exists(select 1 from lucky.people where pin=v::text) order by gen_random_uuid() limit 1;
 elsif op in ('edit','remove') then
   select * into r from lucky.people where id=(p->>'id')::int for update;
   if not found or r.name is distinct from p->>'oldName' or r.team is distinct from p->>'oldTeam' then
     raise exception 'ข้อมูลมีการเปลี่ยนแปลง กรุณาเปิดทะเบียนใหม่';
   end if;
   if op='edit' then
     update lucky.people set name=trim(p->>'name'),team=trim(coalesce(p->>'team','')) where id=r.id;
   else
     if r.played is not null or r.hosted is not null then raise exception 'ลบไม่ได้ เนื่องจากมีผลจับฉลากแล้ว'; end if;
     if (s.opened or exists(select 1 from lucky.people where played is not null)) and
        (select count(*) from lucky.people where played is null) <= cardinality(s.prizes)-(select count(prize) from lucky.people)
     then raise exception 'ลบแล้วจะเหลือผู้มีสิทธิ์น้อยกว่ารางวัลคงเหลือ'; end if;
     delete from lucky.people where id=r.id and hosted is null and played is null;
   end if;
 elsif op='find' then$b$);
 src:=replace(src,$a$select * into r from lucky.people where id=(p->>'id')::int and pin=upper(trim(p->>'pin'));
   if not found then raise exception 'รหัสไม่ตรงกับรายชื่อ'; end if;$a$,$b$select * into r from lucky.people where id=(p->>'id')::int;
   if not found then raise exception 'ไม่พบเลขทะเบียน'; end if;
   delete from lucky.pin_failures where person=r.id and since<=clock_timestamp()-interval '5 minutes';
   if exists(select 1 from lucky.pin_failures where person=r.id and attempts>=5) then
     return jsonb_build_object('error','กรอกรหัสผิดหลายครั้ง กรุณารอไม่เกิน 5 นาที');
   end if;
   if r.pin is distinct from trim(p->>'pin') then
     insert into lucky.pin_failures values(r.id,1,clock_timestamp()) on conflict(person)
       do update set attempts=lucky.pin_failures.attempts+1;
     return jsonb_build_object('error','รหัส 4 หลักไม่ตรงกับรายชื่อ');
   end if;
   delete from lucky.pin_failures where person=r.id;$b$);
 src:=replace(src,$a$insert into lucky.people(name,team) select trim(x->>'name'),coalesce(x->>'team','') from jsonb_array_elements(p->'rows')x;$a$,$b$with numbers as (
     select v::text as pin,row_number() over(order by gen_random_uuid()) as ix from generate_series(1000,9999) v
   )
   insert into lucky.people(name,team,pin)
   select trim(x->>'name'),coalesce(x->>'team',''),pin
   from jsonb_array_elements(p->'rows') with ordinality as q(x,ix) join numbers using(ix) order by ix;$b$);
 if strpos(src,'reset_check'',''reset_results')=0 or strpos(src,'lucky.pin_failures')=0 or strpos(src,'with ordinality')=0 or strpos(src,'c.snapshot=')=0 then
   raise exception 'Incompatible installed draw function';
 end if;
 execute src;
end $upgrade$;
commit;
