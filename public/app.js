const $=id=>document.getElementById(id),form=$('form'),f=form.elements
const subjects=['听力','阅读','写作','口语'],kinds=['练习','错题','笔记','计划']
const date=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10)
let token=sessionStorage.getItem('notebook')||'',rows=[],current,notice
const el=(tag,content,cls)=>{const n=document.createElement(tag);n.textContent=content;if(cls)n.className=cls;return n}
function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(notice);notice=setTimeout(()=>$('toast').hidden=true,3400)}
async function api(action,entry){
 const r=await fetch('/api/notebook',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({action,entry})})
 const result=await r.json()
 if(!r.ok)throw Error(result.error||'访问失败')
 return result
}
for(const [name,options] of [['subject',subjects],['kind',kinds]])for(const item of options){
 $(name).add(new Option(item,item));f[name].add(new Option(item,item))
}
function render(){
 $('today').textContent=date()+'　/　'+rows.length+' 条记录'
 const entries=$('entries'),plans=$('plans'),cards=$('cards')
 entries.replaceChildren();plans.replaceChildren();cards.replaceChildren()
 rows.sort((a,b)=>b.date.localeCompare(a.date)||b.updated-a.updated)
 subjects.forEach((s,i)=>{
 const part=rows.filter(x=>x.subject===s),last=part.find(x=>x.score!=null)
 const card=el('button','0'+(i+1)+'　'+s)
 card.append(el('b',last?last.score.toFixed(1):'—'),el('span',last?'最近 · '+last.source+' / '+last.date.slice(5):part.length+' 条记录 · 暂无分数'))
 card.onclick=()=>{$('subject').value=$('subject').value===s?'':s;render()}
 cards.append(card)
 })
 for(const x of rows){
 if(['subject','kind'].some(k=>$(k).value&&$(k).value!==x[k])||!(x.title+' '+x.notes).toLowerCase().includes($('query').value.trim().toLowerCase()))continue
 const b=el('button','','item')
 b.append(el('small',x.date+'　'+x.subject+' · '+x.kind+(x.done?' · 已完成':'')+(x.score!=null?'　'+x.source+' '+x.score.toFixed(1):'')),el('strong',x.title),el('p',x.notes.slice(0,130)))
 b.onclick=()=>openEditor(x);entries.append(b)
 }
 if(!entries.children.length)entries.append(el('p',rows.length?'没有匹配的记录':'还没有记录，从今天的练习开始吧。','empty'))
 for(const x of rows.filter(x=>x.kind==='计划'&&!x.done).reverse()){
 const l=el('label','','todo'),box=document.createElement('input');box.type='checkbox'
 l.append(box,el('span',x.date+' · '+x.subject+'　'+x.title));plans.append(l)
 box.onchange=async()=>{box.disabled=true;try{Object.assign(x,await api('finish_plan',{id:x.id}));render();toast('计划已完成')}catch(e){box.checked=false;box.disabled=false;toast(e.message)}}
 }
 if(!plans.children.length)plans.append(el('p','暂无待办计划','empty'))
}
async function load(){
 $('gate').querySelector('button').disabled=true;$('refresh').disabled=true
 try{
 rows=await api('all');sessionStorage.setItem('notebook',token)
 $('secret').value='';$('login').hidden=true;$('book').hidden=false;$('actions').hidden=false;render()
 }catch(e){$('authError').textContent=e.message;if(!$('book').hidden)toast(e.message)}
 finally{$('gate').querySelector('button').disabled=false;$('refresh').disabled=false}
}
function openEditor(x,kind){
 current=x||{id:crypto.randomUUID(),date:date(),kind:kind||$('kind').value||'练习',subject:$('subject').value||subjects[0]}
 form.reset()
 for(const k of ['subject','kind','date','title','notes','score','source'])if(current[k]!=null&&current[k]!=='')f[k].value=current[k]
 $('heading').textContent=x?'查看与编辑':'新建记录';$('remove').hidden=!x;$('err').textContent=''
 f.kind.onchange();$('editor').showModal()
}
f.kind.onchange=()=>$('datelabel').textContent=f.kind.value==='计划'?'截止日期':'记录日期'
async function commit(remove){
 const data={...current,...Object.fromEntries(new FormData(form))}
 data.score=data.score===''?null:Number(data.score)
 $('save').disabled=$('remove').disabled=$('close').disabled=true
 try{
 const result=await api(remove?'delete':current.updated?'edit':'add_entry',data)
 rows=rows.filter(x=>x.id!==result.id)
 if(!remove)rows.unshift(result)
 $('editor').close();$('query').value=$('kind').value=$('subject').value='';render();toast(remove?'记录已删除':'已保存到云端')
 }catch(e){$('err').textContent=e.message}
 finally{$('save').disabled=$('remove').disabled=$('close').disabled=false}
}
$('editor').oncancel=e=>{if($('save').disabled)e.preventDefault()}
form.onsubmit=e=>{e.preventDefault();commit(false)}
$('remove').onclick=()=>{if(confirm('永久删除这条记录？'))commit(true)}
$('close').onclick=()=>$('editor').close()
$('add').onclick=()=>openEditor()
$('plan').onclick=()=>openEditor(null,'计划')
$('refresh').onclick=load
$('gate').onsubmit=e=>{e.preventDefault();token=$('secret').value.trim();load()}
$('logout').onclick=()=>{sessionStorage.removeItem('notebook');location.reload()}
$('export').onclick=()=>{
 const a=el('a','');a.href=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:'application/json'}));a.download='IELTS-'+date()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
for(const id of ['query','subject','kind'])$(id).oninput=render
if(token)load()
