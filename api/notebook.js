import {get,head,put,BlobPreconditionFailedError} from '@vercel/blob'
import {timingSafeEqual,randomUUID} from 'node:crypto'
const key='notebook/v1.json'
const equal=(a,b)=>!!b&&b.length>=24&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const fail=(status,message)=>{throw Object.assign(new Error(message),{http:status})}
const fields={subject:{type:'string',enum:['听力','阅读','写作','口语']},kind:{type:'string',enum:['练习','错题','笔记','计划']},date:{type:'string',description:'YYYY-MM-DD，计划用截止日期'},title:{type:'string'},notes:{type:'string'},score:{type:'number',minimum:0,maximum:9,multipleOf:0.5},source:{type:'string',enum:['自评','AI 估分','模考','实考']},id:{type:'string',description:'可选 UUID，重试时使用同一 ID'}}
const tools=[
 {name:'list_entries',description:'查询雅思记录，按日期倒序，可筛选科目、类别和起始日期。默认 20 条。',inputSchema:{type:'object',properties:{subject:fields.subject,kind:fields.kind,since:fields.date,offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1,maximum:50}}}},
 {name:'add_entry',description:'新增一条雅思记录，返回记录及 ID。分数为 Band，填写时须带来源。',inputSchema:{type:'object',properties:fields,required:['subject','kind','date','title']}},
 {name:'finish_plan',description:'按 ID 将一条学习计划标为完成',inputSchema:{type:'object',properties:{id:fields.id},required:['id']}}
]
function validate(x){
 for(const k of ['subject','kind'])if(!fields[k].enum.includes(x[k]))fail(400,'科目或类型无效')
 if(typeof x.date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(x.date)||!Number.isFinite(Date.parse(x.date))||new Date(x.date).toISOString().slice(0,10)!==x.date)fail(400,'日期无效')
 if(typeof x.title!=='string'||!x.title.trim()||x.title.length>140||typeof (x.notes??'')!=='string'||(x.notes||'').length>40000)fail(400,'请输入标题，正文不超过 40000 字')
 if(x.score!=null&&(!Number.isInteger(x.score*2)||typeof x.score!=='number'||x.score<0||x.score>9||!fields.source.enum.includes(x.source)))fail(400,'分数应为 0–9 的半分档并标注来源')
 if(x.id&&!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x.id))fail(400,'ID 无效')
 return {id:x.id||randomUUID(),subject:x.subject,kind:x.kind,date:x.date,title:x.title.trim(),notes:x.notes||'',score:x.score??null,source:x.score==null?'':x.source}
}
async function read(writing){
 const obj=await get(key,{access:'private',useCache:false})
 if(!obj)return {entries:[],etag:null}
 if(!obj.stream||!obj.blob?.etag)fail(503,'存储读取异常')
 const entries=await new Response(obj.stream).json()
 let etag=obj.blob.etag
 // Compressed GET responses can carry a weak tag. Only use the strong
 // store validator when its opaque value matches this exact snapshot.
 if(writing&&etag.startsWith('W/')){
  const meta=await head(key)
  if(!meta.etag || meta.etag!==etag.slice(2))fail(409,'其他设备已修改，请刷新')
  etag=meta.etag
 }
 return {entries,etag}
}
async function action(name,x,owner){
 const {entries,etag}=await read(!['all','list_entries'].includes(name))
 if(name==='all'&&owner)return entries
 if(name==='list_entries'){
 const rows=entries.filter(e=>(!x.subject||x.subject===e.subject)&&(!x.kind||e.kind===x.kind)&&(!x.since||e.date>=x.since)).sort((a,b)=>b.date.localeCompare(a.date))
 const start=Math.max(0,Number(x.offset)||0)
 return {total:rows.length,entries:rows.slice(start,start+Math.min(50,Math.max(1,Number(x.limit)||20)))}
 }
 const i=entries.findIndex(e=>e.id===x.id),old=entries[i]
 let result
 if(name==='add_entry'){
 const entry=validate(x)
 if(old){if(Object.keys(entry).every(k=>entry[k]===old[k]))return old;fail(409,'ID 已存在')}
 result={...entry,done:false,updated:Date.now()};entries.unshift(result)
 }else{
 if(!old)fail(404,'记录不存在')
 if(name==='finish_plan'&&old.kind==='计划'){
 if(old.done)return old
 result=entries[i]={...old,done:true,updated:Date.now()}
 }else if(owner&&['edit','delete'].includes(name)){
 if(old.updated!==x.updated)fail(409,'其他设备已修改，请刷新')
 if(name==='delete'){entries.splice(i,1);result={id:x.id}}
 else result=entries[i]={...validate(x),done:x.kind==='计划'&&x.done===true,updated:Date.now()}
 }else fail(403,'不允许该操作')
 }
 const data=JSON.stringify(entries)
 if(Buffer.byteLength(data)>3500000)fail(413,'容量已满，请先导出备份')
 await put(key,data,{access:'private',addRandomSuffix:false,contentType:'application/json',allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{})})
 return result
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const token=(req.headers.authorization||'').replace(/^Bearer /,'')
 const owner=equal(token,process.env.NOTEBOOK_KEY)
 if(!owner&&!equal(token,process.env.COACH_KEY))return res.status(401).json({error:'请检查访问密钥'})
 if(req.method!=='POST')return res.status(405).end()
 if(req.headers.origin&&req.headers.origin!=='https://'+req.headers.host)return res.status(403).end()
 const b=req.body||{},rpc=b.jsonrpc==='2.0'
 const reply=result=>res.json({jsonrpc:'2.0',id:b.id,result})
 try{
 if(rpc){
 if(b.method==='initialize')return reply({protocolVersion:['2025-11-25','2025-06-18','2025-03-26'].includes(b.params?.protocolVersion)?b.params.protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'ielts-notebook',version:'1.0.0'}})
 if(b.id===undefined)return res.status(202).end()
 if(b.method==='ping')return reply({})
 if(b.method==='tools/list')return reply({tools})
 if(b.method!=='tools/call'||!tools.some(t=>t.name===b.params?.name))return res.json({jsonrpc:'2.0',id:b.id,error:{code:-32601,message:'Unknown method or tool'}})
 const result=await action(b.params.name,b.params.arguments||{},false)
 return reply({content:[{type:'text',text:JSON.stringify(result)}]})
 }
 if(!owner)fail(403,'Agent 仅可使用 MCP')
 return res.json(await action(b.action,b.entry||{},owner))
 }catch(e){
 const status=e.http||(e instanceof BlobPreconditionFailedError||/Precondition|AlreadyExists/.test(e.name)?409:503)
 const error=e.http?e.message:status===409?'写入冲突，请刷新重试':'存储暂不可用，请稍后重试'
 if(rpc)return reply({isError:true,content:[{type:'text',text:error}]})
 return res.status(status).json({error})
 }
}
