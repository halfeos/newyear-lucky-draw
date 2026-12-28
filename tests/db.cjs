const pool=new(require('pg').Pool)({host:'127.0.0.1',database:'postgres',max:25}),fs=require('fs'),assert=require('assert')
async function test(){
await pool.query("create role anon;create role authenticated;create schema auth; create function auth.uid() returns uuid language sql as $$select '11111111-1111-1111-1111-111111111111'::uuid$$;")
await pool.query(`create table auth.sessions(id uuid primary key,user_id uuid,created_at timestamptz,not_after timestamptz);
create table proof(sid uuid,method text);
insert into proof values(gen_random_uuid(),'password');
create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('session_id',sid,'amr',jsonb_build_array(jsonb_build_object('method',method))) from public.proof$$;`)
await pool.query(fs.readFileSync('setup.sql','utf8'))
async function api(op,p={}){return (await pool.query("select public.lucky_draw($1,$2) v",[op,p])).rows[0].v}
await assert.rejects(api('dashboard'))
await pool.query('insert into lucky.admins select auth.uid()')
let tmp=(await api('add',{name:'ทดสอบ',team:'A'})).rows[0]
let original={oldName:tmp.name,oldTeam:tmp.team,id:tmp.id}
let edited=(await api('edit',{...original,name:'แก้ชื่อ',team:'B'})).rows[0]
assert.equal(edited.pin,tmp.pin)
await assert.rejects(api('remove',original))
assert.equal((await api('remove',{id:tmp.id,oldName:'แก้ชื่อ',oldTeam:'B'})).rows.length,0)
let {rows}=await api('import',{rows:Array.from({length:600},(_,i)=>({name:'คน '+i}))})
assert.equal(new Set(rows.map(r=>r.pin)).size,600)
assert(rows.every(r=>/^[1-9][0-9]{3}$/.test(r.pin)))
await assert.rejects(api('add',{name:'เกิน'}))
assert.equal((await api('find',{q:'คน'})).length,12)
await api('save',{prizes:Array.from({length:150},(_,i)=>2*i+1),seconds:2,messages:['อุ๊ย'],opened:true})
for(let i=0;i<5;i++)assert((await api('play',{id:rows[0].id,pin:'bad'})).error)
assert((await api('play',rows[0])).error.includes('5 นาที'))
await pool.query("update lucky.pin_failures set since=now()-interval '6 minutes' where attempts>0")
let res=await Promise.all([...rows,...rows.slice(0,20)].map(p=>api('play',p)))
assert.deepEqual(res.slice(600),res.slice(0,20))
assert.equal(new Set(res.filter(x=>x.prize).map(x=>x.prize)).size,150)
assert.equal(res.slice(0,600).filter(x=>x.msg).length,450)
let requests=rows.map(()=>({request:crypto.randomUUID()}))
res=await Promise.all(requests.map(p=>api('host',p)))
assert.equal(new Set(res.map(x=>x.id)).size,600)
assert.deepEqual(await api('host',requests[0]),res[0])
await assert.rejects(api('host',{request:crypto.randomUUID()}))
assert.equal((await api('info')).leftCount,0)
await assert.rejects(api('remove',{id:rows[0].id,oldName:rows[0].name,oldTeam:''}))
await assert.rejects(api('reset_check',{hosted:0,played:0}))
let check=await api('reset_check',{hosted:600,played:600})
await assert.rejects(api('reset_results',check))
async function signIn(method){
 await pool.query('update proof set sid=gen_random_uuid(),method=$1',[method])
 await pool.query('insert into auth.sessions select sid,auth.uid(),clock_timestamp(),null from public.proof')
}
await signIn('otp')
await assert.rejects(api('reset_results',check))
await signIn('password')
await assert.rejects(api('reset_results',{challenge:crypto.randomUUID()}))
let reset=await api('reset_results',check)
assert.equal(reset.opened,false)
assert.equal(reset.rows.length,600)
assert(reset.rows.every((r,i)=>r.pin===rows[i].pin&&!r.hosted&&!r.played&&!r.msg&&!r.prize))
await assert.rejects(api('reset_results',check))
console.log('PASS: roster, 600 unique PINs, concurrency, lockout, password proof, reset and replay')
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>pool.end())

