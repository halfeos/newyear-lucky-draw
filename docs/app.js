'use strict'
const $=s=>document.querySelector(s), ic=n=>icons[n], esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
document.querySelectorAll('[data-i]').forEach(e=>e.innerHTML=ic(e.dataset.i))
const {url,key}=CONFIG, demo=!url&&!key, modal=$('dialog'), article=$('article'), panel=$('#panel'),disc=$('canvas'),ctx=disc.getContext('2d')
let organizer=null
let personal=!demo, state={}, tab=0, busy=false, muted=false, picked, timer, audio, token='', sequence=0
const colors=['#ee3862','#ffcc56','#16b9ac','#8260db','#ff7046','#3c88e9']
function decorate(){
 let sky=$('#sky'),seed=17,rand=()=> (seed=seed*16807%2147483647)/2147483647
 for(let i=0;i<165;i++){
 let el=document.createElement('div'),s=rand()*4+2
 el.style.cssText='top:'+rand()*100+'%;left:'+rand()*100+'%;opacity:'+(rand()*.6+.2)+';transform:rotate('+rand()*180+'deg);color:'+colors[i%6]
 if(i%6===0)el.textContent='✦'
 else el.style.cssText+=';background:'+(i%4?'#fff':colors[i%6])+';width:'+s+'px;height:'+(i%4?s:13)+'px;border-radius:'+(i%4?'100%':'1px')
 sky.append(el)
 }
 for(let [x,y,c] of [[9,24,'#ffa961'],[48,20,'#ec76cf'],[94,78,'#ac85ff']]){
 for(let i=0;i<32;i++){let e=document.createElement('div')
 e.style.cssText='width:2px;left:'+x+'%;top:'+y+'%;height:100px;transform-origin:top;transform:rotate('+11.25*i+'deg);background:linear-gradient(transparent 20%,'+c+'77 '+(i%2?45:72)+'%,transparent '+(i%2?51:79)+'%)'
 sky.append(e)}
 }
}
decorate()
function wheel(labels=[],target=0){
 const c=ctx,u=Math.PI*2,n=labels.length||12,step=u/n
 c.clearRect(0,0,1440,1440);c.save();c.translate(720,720)
 function circle(r,color,x=0,y=0){c.beginPath();c.arc(x,y,r,0,u);c.fillStyle=color;c.fill()}
 circle(714,'#ffdd7c');circle(701,'#b64d1c');circle(690,'#ffad27');circle(643,'#fff1aa');circle(630,'#8e2638')
 for(let i=0;i<48;i++){c.rotate(u/48);c.shadowColor='#fff';c.shadowBlur=16;circle(14,'#fffbdc',666);c.shadowBlur=0}
 c.rotate(-Math.PI/2-target*step)
 for(let i=0;i<n;i++){
 let k=i%6
 c.beginPath();c.moveTo(0,0);c.arc(0,0,622,-step/2,step/2);c.closePath();c.fillStyle=colors[k];c.fill();c.strokeStyle='#fff2d2';c.lineWidth=5;c.stroke()
 c.fillStyle=k===1?'#542747':'white';c.font='700 49px Arial,Thai';c.textAlign='center';c.textBaseline='middle'
 c.fillText(labels[i]||'✦',389,2,385);c.rotate(step)
 }
 c.restore()
}
function notify(msg){if(modal.open){let e=$('.err');if(!e){e=document.createElement('p');e.className='err';article.append(e)}e.textContent=msg;e.scrollIntoView({block:'nearest'});return}
 clearTimeout(timer);$('#toast').hidden=false;$('#toast').textContent=msg;timer=setTimeout(()=>$('#toast').hidden=true,4500)}
function show(html){article.innerHTML=html;modal.showModal();modal.scrollTop=0}
$('#close').onclick=()=>modal.close()
const guard=f=>async e=>{const btn=e?.currentTarget;if(btn)btn.disabled=true;try{await f(e)}catch(err){notify(err.message)}finally{if(btn)btn.disabled=false}}
const bind=(s,f)=>$(s).onclick=guard(f)
const sample='มะลิ ภูมิ ใบเฟิร์น ต้นกล้า ข้าวปั้น นับดาว แม็ก แก้ม ออมสิน ตะวัน แพรวา นาวา ฟ้าใส ชมพู โชคดี ปลายฝน ต้นน้ำ พิมพ์ แบงค์ เมฆ พลอย กานต์ บัว รุ้ง'.split(' ')
const random=a=>a[Math.floor(Math.random()*a.length)]
function local(op,p){
 const data=JSON.parse(localStorage.luckyDemo||'null')||{rows:sample.map((name,i)=>({id:i+1,name,team:'ทีม '+(i%4+1),pin:'1234'})),seconds:6,opened:true,prizes:[1,2,3,4,5,6,7,8],messages:['วืดไปนิดเดียว! รับเสียงปรบมือแทนนะ 😆','โชคเข้าข้าง… คนถัดไปจ้า!']}
 let rows=data.rows,available=data.prizes.filter(x=>!rows.some(r=>r.prize===x)),save=()=>localStorage.luckyDemo=JSON.stringify(data)
 if(op==='info')return {...data,total:rows.length,leftCount:available.length}
 if(op==='find')return rows.filter(r=>r.name.includes(p.q)).slice(0,12)
 if(op==='host'){let r=random(rows.filter(t=>!t.hosted));if(!r)throw Error('ครบทุกคนแล้ว');r.hosted=new Date();save();return r}
 if(op==='play'){let r=rows.find(x=>x.id===p.id&&x.pin===p.pin);if(!r)throw Error('รหัสไม่ตรงกับรายชื่อ')
 if(!r.played){if(!data.opened)throw Error('ยังไม่เปิดให้หมุน');if(Math.random()*rows.filter(x=>!x.played).length<available.length)r.prize=random(available);else r.msg=random(data.messages);r.played=new Date();save()}return r}
 if(op==='import')data.rows=p.rows.map((x,i)=>({...x,id:i+1,pin:'1234'}))
 if(op==='save')Object.assign(data,p)
 save();return data
}
async function api(op,p={}){
 if(demo)return local(op,p)
 const login=op==='login',admin=!['info','find','play','login'].includes(op)
 const res=await fetch(url+(login?'/auth/v1/token?grant_type=password':'/rest/v1/rpc/lucky_draw'),{method:'POST',headers:{apikey:key,'Content-Type':'application/json',...(admin&&token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(login?p:{op,p}),signal:AbortSignal.timeout(20000)})
 const data=await res.json()
 if(data.error && res.ok)throw Error(data.error)
 if(!res.ok){if(res.status===401&&admin){token='';throw Error('กรุณาเข้าสู่ระบบอีกครั้งที่เมนูพิธีกร')}throw Error(data.msg||data.message||'เชื่อมต่อไม่ได้')}
 return data
}
const left=()=>state.rows.filter(r=>!r.hosted)
const shorten=s=>s.length>15?s.slice(0,14)+'…':s
const label=r=>personal?(r.prize?'# '+r.prize:'ลองใหม่ปีหน้า'):shorten(r.name.split(' ')[0])
function labels(){
 let a=personal?state.prizes.map(prize=>({prize})):left()
 if(personal&&state.total>state.prizes.length){a=a.slice(0,10);a.splice(1,0,{});if(a.length>5)a.splice(5,0,{})}
 return a.slice(0,12).map(label)
}
function render(){
 document.body.classList.toggle('personal',personal)
 $('#demo').hidden=!demo;$('#host').className=personal?'':'active';$('#self').className=personal?'active':''
 $('#title').innerHTML=personal?'หมุน<span>ลุ้นรางวัล</span>':'วงล้อ<span>ลุ้นโชค</span>'
 $('#duration span').textContent='เวลาหมุน '+state.seconds+' วินาที'
 const stats=personal?[['ผู้เข้าร่วม',state.total],['รางวัลทั้งหมด',state.prizes.length],['รางวัลคงเหลือ',state.leftCount]]:[['ทั้งหมด',state.rows.length],['ยังมีสิทธิ์',left().length],['สุ่มแล้ว',state.rows.length-left().length]]
 $('#stats').innerHTML=stats.map(([k,v])=>'<div>'+k+'<b>'+v+'</b></div>').join('')
 wheel(labels())
 $('#spin').disabled=personal?!picked:!left().length
 $('#spin b').textContent=personal&&!state.opened?'ตรวจผลเดิม':'หมุนวงล้อ'
 panel.innerHTML='<div class="row"><h2>'+(personal?'ค้นหาชื่อของคุณ':'ทะเบียนรายชื่อ')+'</h2><button id="reload" class="ghost" title="โหลดข้อมูลใหม่">'+ic('refresh-cw')+'</button></div>'
 +(personal?'<p>'+(state.opened?'เลือกชื่อและกรอกรหัสเพื่อหมุนคนละ 1 ครั้ง':'ปิดการหมุนอยู่ • ตรวจผลเดิมได้')+(demo?' • ลองค้นหา มะลิ รหัส 1234':'')+'</p>':'<div class="tabs"><button id="remain">'+ic('users')+' รอสุ่ม</button><button id="past">'+ic('trophy')+' สุ่มแล้ว</button></div>')
 +'<div class="search"><i>'+ic('search')+'</i><input id="q" autocomplete="off" placeholder="ค้นหาชื่อ'+(personal?' อย่างน้อย 2 ตัวอักษร':'หรือหน่วยงาน')+'"></div><div id="list"></div>'
 bind('#reload',()=>load(personal))
 if(!personal&&state.rows.length>12)panel.insertAdjacentHTML('beforeend','<small class="muted">วงล้อแสดงตัวอย่าง 12 ชื่อ • สุ่มจากทุกคนที่ยังมีสิทธิ์</small>')
 if(!personal){$('#remain').onclick=()=>{tab=0;list()};$('#past').onclick=()=>{tab=1;list()}}
 $('#q').oninput=()=>{picked=null;sequence++;if(personal){$('#spin').disabled=true;clearTimeout(window.delay);window.delay=setTimeout(()=>guard(list)(),300)}else list()}
 list()
}
async function list(){
 let q=$('#q').value.trim().toLowerCase(),id=++sequence,l=$('#list'),rows
 if(personal){
 l.style.height='auto';l.style.maxHeight='300px'
 if(q.length<2){l.innerHTML='';return}
 rows=await api('find',{q});if(sequence!==id)return
 }else{
 $('#remain').className=tab?'':'selected';$('#past').className=tab?'selected':''
 rows=(tab?state.rows.filter(r=>r.hosted).sort((a,b)=>new Date(b.hosted)-new Date(a.hosted)):left()).filter(r=>(r.name+' '+r.team).toLowerCase().includes(q))
 }
 l.innerHTML=rows.map(r=>'<'+(personal?'button':'div')+' class="person"><span class="avatar">'+esc(r.name[0])+'</span><div>'+esc(r.name)+'<small>#'+String(r.id).padStart(3,'0')+' · '+esc(r.team||'ผู้เข้าร่วม')+'</small></div>'+(personal?ic('chevron-right'):tab?ic('trophy'):'<span class="dot"></span>')+'</'+(personal?'button':'div')+'>').join('')||'<p>ไม่พบรายชื่อ</p>'
 if(personal)Array.from(l.children).forEach((b,i)=>{if(rows[i])b.onclick=()=>{picked=rows[i];l.innerHTML='<label>รหัสส่วนตัวของ '+esc(picked.name)+' (#'+picked.id+')<input type="password" autocomplete="off" id="pin" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" placeholder="รหัส 4 หลัก"></label>';$('#pin').focus();$('#pin').onkeydown=e=>{if(e.key==='Enter')$('#spin').click()};$('#spin').disabled=false}})
}
async function load(mode){
 if(busy)return
 clearTimeout(window.delay)
 const id=++sequence, data=await api(mode?'info':'dashboard')
 if(id!==sequence||busy)return
 state=data;personal=mode;picked=null;render()
}
function activate(address){
 if(typeof address!=="string")address=""
 show('<h2>สร้างบัญชีผู้จัดงานครั้งแรก</h2><p>สำหรับอีเมลที่ผู้จัดงานกำหนดไว้เท่านั้น ผู้เข้าร่วมใช้รหัสประจำตัวได้เลย</p><form><label>อีเมลผู้จัดงาน<input type="email" required autocomplete="username" id="email"></label><label>รหัสผ่านใหม่ อย่างน้อย 12 ตัวอักษร<input type="password" minlength="12" autocomplete="new-password" required id="pw"></label><label>ยืนยันรหัสผ่าน<input type="password" autocomplete="new-password" required id="again"></label><button class="primary wide">ส่งอีเมลยืนยัน</button></form><button id="backLogin" class="wide">กลับไปเข้าสู่ระบบ</button>')
 $('#email').value=address
 $('#backLogin').onclick=()=>{const email=$('#email').value;login(true);$('#email').value=email}
 const form=$('form')
 form.onsubmit=async e=>{
  e.preventDefault()
  const email=$('#email').value.trim().toLowerCase(),password=$('#pw').value,send=form.querySelector('button')
  if(password!==$('#again').value)return notify('รหัสผ่านทั้งสองช่องไม่ตรงกัน')
  if(new TextEncoder().encode(password).length>72)return notify('รหัสผ่านยาวเกิน 72 ไบต์')
  send.disabled=true
  try{
   const response=await fetch(url+'/auth/v1/signup?redirect_to='+encodeURIComponent(location.origin+location.pathname),{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email,password}),signal:AbortSignal.timeout(20000)})
   const result=await response.json()
   if(!form.isConnected)return
   if(!response.ok)throw Error(response.status===429?'ส่งคำขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่':result.msg||result.message||'ส่งอีเมลไม่ได้')
   show('<h2>ตรวจสอบอีเมล</h2><p>เปิดอีเมลจาก Supabase แล้วกดยืนยันเฉพาะคำขอที่คุณเพิ่งทำ จากนั้นกลับมาที่หน้านี้เพื่อเข้าสู่ระบบ หากมีบัญชีที่ยืนยันแล้ว ให้ใช้รหัสผ่านเดิม</p><button id="continueLogin" class="primary wide">เข้าสู่ระบบ</button>')
   $('#continueLogin').onclick=()=>{login(true);$('#email').value=email}
  }catch(err){if(form.isConnected)notify(err.message)}finally{send.disabled=false}
 }
}
function login(settings){
 show('<h2>เข้าสู่ระบบผู้จัดงาน</h2><p>เข้าใช้ครั้งแรก ให้สร้างบัญชีและยืนยันอีเมลก่อน</p><button class="ghost wide" id="firstTime">สร้างบัญชีครั้งแรก</button><hr><form><label>อีเมล<input type="email" required id="email"></label><label>รหัสผ่าน<input type="password" required id="pw"></label><button class="primary wide">เข้าสู่ระบบ</button></form>')
 $('#firstTime').onclick=()=>activate($('#email').value.trim())
 $('form').onsubmit=async e=>{e.preventDefault();try{const session=await api('login',{email:$('#email').value.trim(),password:$('#pw').value});organizer={id:session.user.id,email:session.user.email};token=session.access_token;await load(false);modal.close();if(settings==='roster')roster();else if(settings)manage()}catch(e){token='';if(/invalid login credentials/i.test(e.message)){notify('เข้าสู่ระบบไม่ได้ หากยังไม่มีบัญชีให้กด “สร้างบัญชีครั้งแรก” หากยืนยันอีเมลแล้ว ให้ตรวจอีเมลและรหัสผ่านอีกครั้ง');$('#firstTime').focus()}else notify(/email not confirmed/i.test(e.message)?'โปรดกดลิงก์ยืนยันในอีเมลก่อนเข้าสู่ระบบ':e.message)}}
}
async function admin(settings=false){
 if(busy)return
 if(!demo&&!token)return login(settings)
 await load(false);if(!personal&&settings==='roster')roster();else if(settings&&!personal)manage()
}
$('#roster').hidden=demo
bind('#roster',()=>{rosterQuery='';return admin('roster')})
bind('#host',()=>admin());bind('#settings',()=>admin(true));bind('#self',()=>load(true))
bind('#duration',()=>personal?notify('ผู้จัดงานตั้งเวลาหมุนได้ในเมนูตั้งค่า'):admin(true))
bind('#full',()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen())
$('#sound').innerHTML=ic('volume-2')
$('#sound').onclick=()=>{$('#sound').innerHTML=ic((muted=!muted)?'volume-x':'volume-2')}
function tone(freq,d=.055){if(muted||!audio)return;let o=audio.createOscillator(),g=audio.createGain();o.frequency.value=freq;g.gain.setValueAtTime(.065,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+d);o.connect(g).connect(audio.destination);o.start();o.stop(audio.currentTime+d)}
$('#spin').onclick=async()=>{
 if(busy)return
 if(personal&&!/^[0-9]{4}$/.test($('#pin')?.value))return notify('กรุณากรอกรหัสตัวเลข 4 หลัก')
 if(personal&&innerWidth<851)$('section').scrollIntoView({behavior:'smooth'});busy=true;sequence++;$('header').inert=true;$('aside').inert=true;$('#spin').disabled=true
 try{
 if(window.AudioContext&&!muted){audio??=new AudioContext();audio.resume()}
 let args=personal?{id:picked.id,pin:$('#pin').value.trim()}:{request:sessionStorage.pending||crypto.randomUUID()}
 if(!personal)sessionStorage.pending=args.request
 $('#spin b').textContent='กำลังสุ่ม…'
 let res=await api(personal?'play':'host',args)
 let arr=labels(),i=arr.indexOf(label(res));if(i<0){i=Math.floor(Math.random()*Math.max(arr.length,1));arr[i]=label(res)}
 wheel(arr,i)
 const duration=(res.seconds||state.seconds)*1000,turns=Math.ceil(duration/1200)+3
 const anim=disc.animate([{transform:'rotate(0deg)'},{transform:'rotate('+turns*360+'deg)'}],{duration,easing:'cubic-bezier(.15,.48,.16,1)'})
 const tick=setInterval(()=>{tone(670);$('#ticker').textContent=personal?'ลุ้นไปด้วยกัน…':shorten(random(left())?.name||res.name)},145)
 await anim.finished;clearInterval(tick);await new Promise(done=>setTimeout(done,550));$('#ticker').textContent=''
 if(!personal)sessionStorage.removeItem('pending')
 let won=!personal||res.prize
 show('<div class="result">'+ic(won?'trophy':'party-popper')+'<h3>'+(won?'ยินดีด้วย!':'เกือบได้แล้ว!')+'</h3><h2>'+esc(personal?(res.prize?'รางวัลหมายเลข '+res.prize:res.msg):res.name)+'</h2><p>#'+res.id+' · '+esc(personal?res.name:res.team||'ผู้โชคดี')+'</p><button class="primary wide" id="done">ตกลง</button></div>')
 $('#done').onclick=()=>modal.close()
 ;(won?[523,659,784,1047]:[440,330,220]).forEach((f,j)=>setTimeout(()=>tone(f,.38),145*j))
 busy=false;$('#spin').disabled=true;await load(personal)
 }catch(e){notify(e.message);$('#spin b').textContent='ลองอีกครั้ง';$('#spin').disabled=false}
 finally{busy=false;$('header').inert=false;$('aside').inert=false}
}
async function excel(type){
 let book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Lucky Spin')
 const template=type==='template',pins=type==='pins'
 sheet.addRow(template?['ชื่อ-นามสกุล','หน่วยงาน']:['เลขทะเบียน','ชื่อ-นามสกุล','หน่วยงาน',...(pins?['รหัสส่วนตัว']:['พิธีกรสุ่มเมื่อ','หมุนเองเมื่อ','หมายเลขรางวัล','ข้อความ'])])
 const time=v=>v?new Date(v).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}):''
 if(template)sheet.addRow(['สมใจ ตัวอย่าง','ฝ่ายบริการ'])
 else state.rows.forEach(r=>sheet.addRow([r.id,r.name,r.team,...(pins?[r.pin]:[time(r.hosted),time(r.played),r.prize,r.msg])]))
 sheet.columns.forEach(c=>c.width=30);sheet.getRow(1).eachCell(c=>{c.font={bold:true,color:{argb:'FFFFFFFF'}};c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF42267C'}}})
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));a.download=type+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
let rosterQuery=''
function roster(){
 show('<h2>จัดการรายชื่อ</h2><div class="row"><b id="found"></b><button id="addPerson" class="primary">+ เพิ่มรายชื่อ</button></div><label class="search"><i>'+ic('search')+'</i><input type="search" id="filterPeople" placeholder="เลขทะเบียน ชื่อ หรือหน่วยงาน"></label><div id="members"></div><div class="row"><button id="pinFile" class="ghost">'+ic('download')+' รหัส 4 หลัก</button><button class="ghost" id="refreshPeople">'+ic('refresh-cw')+' โหลดใหม่</button></div>')
 $('#filterPeople').value=rosterQuery
 $('#addPerson').disabled=state.rows.length>=600
 $('#addPerson').onclick=()=>personForm()
 bind('#pinFile',()=>excel('pins'))
 bind('#refreshPeople',async()=>{await load(false);roster()})
 const draw=()=>{
   rosterQuery=$('#filterPeople').value
   const q=rosterQuery.trim().toLowerCase()
   const filtered=state.rows.filter(r=>(r.name+' '+r.team+' #'+String(r.id).padStart(3,'0')).toLowerCase().includes(q)||String(r.id)===q)
   $('#found').textContent=filtered.length+' / '+state.rows.length+' คน'
   $('#members').innerHTML=filtered.map(r=>{
    const status=[r.hosted?'พิธีกรสุ่มแล้ว':'',r.played?(r.prize?'รางวัล '+r.prize:'ไม่ได้รางวัล'):''].filter(Boolean).join(' · ')
    return '<div class="member"><div><small>#'+String(r.id).padStart(3,'0')+' · '+esc(r.team||'ไม่ระบุหน่วยงาน')+'</small><b>'+esc(r.name)+'</b><small class="gold">'+(status||'ยังไม่ถูกสุ่ม')+'</small></div><button class="ghost edit" data-id="'+r.id+'">แก้ไข</button><button class="danger remove" data-id="'+r.id+'" '+(status?'disabled title="มีผลจับฉลากแล้ว"':'')+'>ลบ</button></div>'
   }).join('')||'<p>ไม่พบรายชื่อ</p>'
 }
 $('#members').onclick=e=>{
   let btn=e.target.closest('button[data-id]')
   if(!btn||btn.disabled)return
   const r=state.rows.find(t=>t.id===Number(btn.dataset.id))
   personForm(r,btn.classList.contains('remove'))
 }
 $('#filterPeople').oninput=draw
 draw()
}
function personForm(r,remove=false){
 const title=remove?'ยืนยันลบรายชื่อ':r?'แก้ไขรายชื่อ':'เพิ่มรายชื่อ'
 const identity=r?{id:r.id,oldName:r.name,oldTeam:r.team}:{}
 show('<h2>'+title+'</h2>'+(r?'<p>เลขทะเบียน #'+r.id+'</p>':'')+
 (remove?'<h3>'+esc(r.name)+'</h3><p>'+esc(r.team)+'</p><p>รหัสของคนนี้จะใช้ไม่ได้อีก เมื่อลบแล้วจะย้อนกลับไม่ได้</p>':
 '<label>ชื่อ-นามสกุล<input id="newName" required maxlength="100" value="'+esc(r?.name)+'"></label><label>หน่วยงาน (ถ้ามี)<input id="newTeam" maxlength="80" value="'+esc(r?.team)+'"></label><p>'+(r?'เลขทะเบียน รหัส และผลเดิมจะคงอยู่':'ระบบจะออกรหัส 4 หลักให้โดยอัตโนมัติ')+'</p>')+
 '<div class="row"><button class="ghost" id="cancelEdit">ยกเลิก</button><button class="'+(remove?'danger':'primary')+'" id="savePerson">'+(remove?'ยืนยันลบ':'บันทึก')+'</button></div>')
 $('#cancelEdit').onclick=roster
 bind('#savePerson',async()=>{
   const name=$('#newName')?.value.trim(),team=$('#newTeam')?.value.trim()
   if(!remove&&!name)throw Error('กรุณาใส่ชื่อ')
   if(!remove&&state.rows.some(t=>t.id!==r?.id&&t.name===name&&t.team===team)&&!confirm('พบชื่อและหน่วยงานซ้ำ ต้องการบันทึกต่อหรือไม่?'))return
   await commitAdmin(remove?'remove':r?'edit':'add',{...identity,name,team})
   if(!r)rosterQuery=String(state.rows.at(-1).id)
   else if(!remove)rosterQuery=''
   roster()
 })
}
async function commitAdmin(op,p){
 const result=await api(op,p)
 if(!Array.isArray(result.rows))throw Error('ยังบันทึกไม่ได้ โปรดโหลดใหม่')
 state=result
 if(op==='reset_results'){tab=0;sessionStorage.removeItem('pending')}
 render()
}
function resetDialog(){
 const hosted=state.rows.filter(r=>r.hosted).length,played=state.rows.filter(r=>r.played).length
 show('<h2>รีเซ็ตผลทั้งหมด</h2><p>พิธีกรสุ่มแล้ว '+hosted+' คน · หมุนเองแล้ว '+played+' คน</p><p>จะล้างผลทั้งสองโหมด คืนสิทธิ์และรางวัลทั้งหมด แล้วปิดการหมุนเองจนกว่าจะเปิดใหม่ รายชื่อ รหัส 4 หลัก และการตั้งค่ารางวัลยังอยู่ครบ</p><button class="ghost wide" id="archive">'+ic('download')+' เก็บผลเดิมเป็น Excel</button><hr><label>รหัสผ่านผู้จัดงานที่เข้าสู่ระบบอยู่<input id="resetPassword" type="password" autocomplete="current-password"></label><label class="check"><input type="checkbox" id="agreeReset">ยืนยันล้างผลทั้งสองโหมด ย้อนกลับไม่ได้</label><div class="row"><button class="ghost" id="cancelReset">ยกเลิก</button><button class="danger" id="confirmReset">รีเซ็ตผลทั้งหมด</button></div>')
 $('#cancelReset').onclick=manage
 bind('#archive',()=>excel('report'))
 bind('#confirmReset',async()=>{
   const field=$('#resetPassword'),password=field.value
   if(!password||!$('#agreeReset').checked)throw Error('กรอกรหัสผ่านและเลือกช่องยืนยันก่อน')
   field.value=''
   const button=$('#confirmReset')
   button.textContent='กำลังยืนยัน…'
   const cancel=e=>e.preventDefault()
   modal.addEventListener('cancel',cancel)
   $('#close').disabled=$('#cancelReset').disabled=true
   try{
     const proof=await api('reset_check',{hosted,played})
     const session=await api('login',{email:organizer.email,password})
     if(session.user.id!==organizer.id)throw Error('บัญชีผู้จัดงานไม่ตรงกัน')
     token=session.access_token
     await commitAdmin('reset_results',proof)
     modal.close()
     notify('รีเซ็ตผลแล้ว • ปิดการหมุนเองไว้ชั่วคราว')
   }catch(err){
     if(/invalid login credentials/i.test(err.message))throw Error('รหัสผ่านผู้จัดงานไม่ถูกต้อง ยังไม่ได้ล้างผล')
     throw err
   }finally{
     modal.removeEventListener('cancel',cancel)
     $('#close').disabled=false
     if($('#cancelReset'))$('#cancelReset').disabled=false
     button.textContent='รีเซ็ตผลทั้งหมด'
   }
 })
}

function manage(){
 const locked=state.rows.some(r=>r.played),started=locked||state.rows.some(r=>r.hosted)
 show('<h2>จัดการงานจับฉลาก</h2><p>'+(demo?'โหมดทดลอง • บันทึกเฉพาะเครื่องนี้ รหัส 1234':'ผู้จัดงาน')+' · '+state.rows.length+' / 600 คน</p>'+
 '<div class="row"><button class="ghost" id="template">'+ic('download')+' ไฟล์ตัวอย่าง</button><button class="ghost" id="upload" '+(started||(!demo&&state.opened)?'disabled':'')+'>'+ic('upload')+' นำเข้า Excel</button></div><input type="file" hidden id="file" accept=".xlsx"><div id="preview"></div>'+
 '<p>'+(started?'เปลี่ยนทั้งไฟล์ไม่ได้หลังเริ่มจับฉลาก • แก้รายคนที่ปุ่มรายชื่อ':!demo&&state.opened?'ปิดการหมุนและบันทึกก่อนนำเข้า':'ไฟล์ .xlsx ชีตแรก คอลัมน์ A ชื่อ-นามสกุล และ B หน่วยงาน (ถ้ามี) แถวแรกเป็นหัวตาราง')+'</p>'+
 '<div class="row"><button id="pins" class="ghost">ดาวน์โหลดรหัส</button><button id="report" class="ghost">ส่งออกผล Excel</button></div><hr>'+
 '<label>เวลาหมุนทั้งสองโหมด (1–60 วินาที)<input type="number" id="sec" min="1" max="60" value="'+state.seconds+'"></label>'+
 '<label>จำนวนรางวัล • สร้างหมายเลข 1 ถึง N<div class="row"><input type="number" id="count" min="1" max="600" value="'+state.prizes.length+'"><button class="ghost" id="make">สร้าง</button></div></label>'+
 '<label>หมายเลขรางวัลสำหรับหมุนเอง (คั่นด้วยจุลภาค)<textarea id="nums">'+state.prizes.join(', ')+'</textarea></label>'+
 '<label>ข้อความแซวเมื่อไม่ได้รางวัล (สุ่มทีละบรรทัด)<textarea id="messages">'+esc(state.messages.join('\n'))+'</textarea></label>'+
 '<label class="check"><input id="opened" type="checkbox" '+(state.opened?'checked':'')+'>เปิดให้ผู้ร่วมงานหมุนเอง</label><button class="primary wide" id="save">บันทึกการตั้งค่า</button>'+(demo?'':'<hr><button class="danger wide" id="resetResults">รีเซ็ตผลทั้งหมด</button>')+'<button id="logout"  class="wide">'+(demo?'เริ่มทดลองใหม่':'ออกจากระบบ')+'</button>')
 if(!demo)$('#resetResults').onclick=resetDialog
 for(let t of ['pins','report','template'])bind('#'+t,()=>excel(t))
 $('#count').onchange=()=>$('#make').click()
 $('#make').disabled=$('#count').disabled=$('#nums').disabled=locked
 $('#make').onclick=()=>{let n=+$('#count').value;if(Number.isInteger(n)&&n>0&&n<=600)$('#nums').value=Array.from({length:n},(_,i)=>i+1).join(', ');else notify('กำหนด 1–600 รางวัล')}
 $('#nums').oninput=()=>$('#count').value=$('#nums').value.trim().split(/[,\s]+/).filter(Boolean).length
 $('#upload').onclick=()=>$('#file').click()
 $('#file').onchange=guard(async()=>{
 let f=$('#file').files[0];if(!f)return
 $('#preview').innerHTML='';if(f.size>5000000)throw Error('ไฟล์ต้องไม่เกิน 5 MB')
 let book=new ExcelJS.Workbook();await book.xlsx.load(await f.arrayBuffer())
 let rows=[],sheet=book.worksheets[0],names=new Set(),dup=0
 if(!sheet.getCell('A1').text.includes('ชื่อ')&&!/name/i.test(sheet.getCell('A1').text))throw Error('กรุณาใส่หัวตาราง ชื่อ-นามสกุล ใน A1')
 sheet.eachRow((r,i)=>{if(i===1)return;let name=r.getCell(1).text.trim(),team=r.getCell(2).text.trim()
 if(!name&&!team)return
 if(!name||name.length>100||team.length>80)throw Error('ตรวจข้อมูลแถว '+i)
 if(names.has(name))dup++;names.add(name);rows.push({name,team})})
 if(!rows.length||rows.length>600)throw Error('ต้องมี 1–600 คน')
 $('#preview').innerHTML='<p class="gold">พบ '+rows.length+' คน • ชื่อซ้ำ '+dup+' รายการ (เก็บแยกตามเลขทะเบียน)</p><div style="max-height:120px;overflow:auto">'+rows.map((r,i)=>'<div>'+ (i+1)+' '+esc(r.name)+' '+esc(r.team)+'</div>').join('')+'</div><button id="apply" class="primary wide">ยืนยันแทนที่ทะเบียนและออกรหัสใหม่</button>'
 bind('#apply',async()=>{state=await api('import',{rows});render();manage();notify('นำเข้าแล้ว ดาวน์โหลดรหัสใหม่เพื่อแจกเป็นรายคน')})
 })
 bind('#save',async()=>{
 let seconds=+$('#sec').value,prizes=$('#nums').value.trim().split(/[,\s]+/).filter(Boolean).map(Number),messages=$('#messages').value.split('\n').map(x=>x.trim()).filter(Boolean),opened=$('#opened').checked
 if(!Number.isInteger(seconds)||seconds<1||seconds>60)throw Error('เวลา 1–60 วินาที')
 if(!prizes.length||prizes.length>600||prizes.some(x=>!Number.isInteger(x)||x<1||x>999999)||new Set(prizes).size!==prizes.length)throw Error('ใช้เลข 1–999999 ไม่ซ้ำกัน สูงสุด 600 รางวัล')
 if(opened&&prizes.length>state.rows.length)throw Error('จำนวนรางวัลมากกว่าจำนวนคน')
 if(!messages.length||messages.length>50||messages.some(x=>x.length>200))throw Error('ใส่ข้อความ 1–50 บรรทัด บรรทัดละไม่เกิน 200 ตัวอักษร')
 state=await api('save',{seconds,prizes,messages,opened});render();modal.close();notify('บันทึกแล้ว')})
 $('#logout').onclick=()=>{if(demo){if(confirm('ล้างข้อมูลทดลองทั้งหมดในเครื่องนี้?')){localStorage.removeItem('luckyDemo');location.reload()}}else{token='';location.reload()}}
}
document.fonts.load('700 49px Thai','ไทย').then(()=>{if(state.prizes&&!busy)wheel(labels())})
if(!demo&&location.hash.startsWith('#access_token=')){
 history.replaceState(null,'',location.pathname)
 login(true)
 notify('กรุณาเข้าสู่ระบบด้วยรหัสผ่านที่ตั้งไว้')
}
if(!demo&&location.hash==='#activate'){
 history.replaceState(null,'',location.pathname+location.search)
 activate()
}
load(personal).catch(e=>notify(e.message))

