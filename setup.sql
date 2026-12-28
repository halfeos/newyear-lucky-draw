begin;
create schema lucky;
revoke all on schema lucky from public,anon,authenticated;
create table lucky.admins(id uuid primary key);
create table lucky.settings(id int primary key check(id=1),seconds int not null check(seconds between 1 and 60), prizes int[] not null, messages text[] not null, opened boolean not null);
insert into lucky.settings values(1,6,array[1,2,3],array['เกือบแล้ว! ปีหน้ามาเอาคืนกันนะ 😆'],false);
create table lucky.people(id int generated always as identity primary key,name text not null check(length(trim(name)) between 1 and 100), team text not null default '' check(length(team)<=80),pin text unique not null default upper(left(replace(gen_random_uuid()::text,'-',''),10)),hosted timestamptz, request uuid unique, played timestamptz, prize int unique, msg text);
alter table lucky.people enable row level security;
alter table lucky.settings enable row level security;
alter table lucky.admins enable row level security;

create function public.lucky_draw(op text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare
 s lucky.settings; r lucky.people; n int; a int[]; b text[]; win int; m text; q text:=trim(p->>'q');
begin
 if op not in ('info','find','play') and not exists(select from lucky.admins where id=auth.uid()) then raise exception 'เฉพาะผู้จัดงาน'; end if;
 if op in ('play','import','save','host') then
   select * into s from lucky.settings where id=1 for update;
 else select * into s from lucky.settings where id=1; end if;
 if op='find' then
   if length(q)<2 or q is null then return '[]'; end if;
   return coalesce((select jsonb_agg(t) from (select id,split_part(name,' ',1)||case when strpos(name,' ')>0 then ' '||left(split_part(name,' ',2),1)||'.' else '' end as name,team from lucky.people where strpos(lower(name),lower(q))>0 order by id limit 12)t),'[]');
 elsif op='play' then
   select * into r from lucky.people where id=(p->>'id')::int and pin=upper(trim(p->>'pin'));
   if not found then raise exception 'รหัสไม่ตรงกับรายชื่อ'; end if;
   if r.played is null then
     if not s.opened then raise exception 'ยังไม่เปิดให้หมุน'; end if;
     select count(*) into n from lucky.people where played is null;
     select array_agg(x) into a from unnest(s.prizes)x where not exists(select from lucky.people where prize=x);
     if random()*n < coalesce(cardinality(a),0) then
       win:=a[1+floor(random()*cardinality(a))::int];
     else m:=s.messages[1+floor(random()*cardinality(s.messages))::int]; end if;
     update lucky.people set played=clock_timestamp(), prize=win,msg=m where id=r.id returning * into r;
   end if;
   return jsonb_build_object('id',r.id,'name',r.name,'prize',r.prize,'msg',r.msg,'seconds',s.seconds);
 elsif op='host' then
   if p->>'request' is null then raise exception 'ขาดเลขคำขอ'; end if;
   select * into r from lucky.people where request=(p->>'request')::uuid;
   if not found then
     update lucky.people set hosted=clock_timestamp(),request=(p->>'request')::uuid where id=(select id from lucky.people where hosted is null order by random() limit 1) returning * into r;
     if not found then raise exception 'ครบทุกคนแล้ว'; end if;
   end if;
   return jsonb_build_object('id',r.id,'name',r.name,'team',r.team,'seconds',s.seconds);
 elsif op='import' then
   if exists(select from lucky.people where hosted is not null or played is not null) or s.opened then raise exception 'ปิดรับการเปลี่ยนทะเบียนแล้ว'; end if;
   if coalesce(jsonb_array_length(p->'rows'),0) not between 1 and 600 then raise exception 'ต้องมี 1–600 คน'; end if;
   delete from lucky.people where hosted is null and played is null;
   insert into lucky.people(name,team) select trim(x->>'name'),coalesce(x->>'team','') from jsonb_array_elements(p->'rows')x;
 elsif op='save' then
   a:=array(select jsonb_array_elements_text(p->'prizes')::int);
   b:=array(select trim(x) from jsonb_array_elements_text(p->'messages')x);
   if cardinality(a) not between 1 and 600 or cardinality(a)<>(select count(distinct x) from unnest(a)x where x between 1 and 999999)
   or cardinality(b) not between 1 and 50 or exists(select from unnest(b)x where x is null or length(x) not between 1 and 200) then raise exception 'ตรวจหมายเลขและข้อความอีกครั้ง'; end if;
   if (p->>'opened')::boolean and cardinality(a)>(select count(*) from lucky.people) then raise exception 'รางวัลมากกว่าจำนวนคน'; end if;
   if a<>s.prizes and exists(select from lucky.people where played is not null) then raise exception 'เริ่มหมุนแล้ว เปลี่ยนหมายเลขไม่ได้'; end if;
   update lucky.settings set seconds=(p->>'seconds')::int,prizes=a,messages=b,opened=(p->>'opened')::boolean where id=1 returning * into s;
 elsif op not in ('info','dashboard') or op is null then raise exception 'คำสั่งไม่ถูกต้อง';
 end if;
 if op='info' then return jsonb_build_object('seconds',s.seconds,'opened',s.opened,'total',(select count(*) from lucky.people),'leftCount',cardinality(s.prizes)-(select count(prize) from lucky.people),'prizes',s.prizes); end if;
 return to_jsonb(s)||jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(t)-'request' order by id) from lucky.people t),'[]'));
end $$;
revoke all on function public.lucky_draw(text,jsonb) from public,anon,authenticated;
grant execute on function public.lucky_draw(text,jsonb) to anon,authenticated;
commit;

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
