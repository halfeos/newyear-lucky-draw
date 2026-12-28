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
