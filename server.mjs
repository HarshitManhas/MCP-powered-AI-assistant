import {studio} from './studio.mjs'
import {sheetsConfig} from './sheets.mjs'
if (!process.env.RELAY_TEST && fs.existsSync(".env")) process.loadEnvFile(".env")
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js'
import {Client} from '@modelcontextprotocol/sdk/client/index.js'
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js'
import {StdioServerTransport} from '@modelcontextprotocol/sdk/server/stdio.js'
import {z} from 'zod'
import {query} from './neon.mjs'
import pg from 'pg'
import http from 'node:http'
import fs from 'node:fs'
const E=process.env, server=new McpServer({name:'relay',version:'1.0.0'})
const month=(offset=0)=>new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth()-offset,1)).toISOString().slice(0,7)
const money=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2})
const sum=rows=>rows.reduce((s,r)=>s+r.amount,0)
const httpsDB=E.DATABASE_URL && new URL(E.DATABASE_URL).hostname.endsWith('.neon.tech')
const source=httpsDB?(E.SALES_DEMO==='1'?'Neon · synthetic data':'Neon PostgreSQL'):E.DATABASE_URL?'PostgreSQL':'Sample data'
const pool=httpsDB?{query}:E.DATABASE_URL && new pg.Pool({connectionString:E.DATABASE_URL,statement_timeout:8000})
const cache=new Map()
function sales(period){
 if(!httpsDB)return loadMonth(period)
 if(!cache.has(period)){
   cache.set(period,loadMonth(period))
   setTimeout(()=>cache.delete(period),30000).unref()
 }
 return cache.get(period)
}
async function loadMonth(period){
 if(pool)return (await pool.query("SELECT amount::float8,region,product,rep,customer,channel FROM sales WHERE sold_at >= $1::date AND sold_at < $1::date + interval '1 month'",[period+'-01'])).rows.map(r=>({...r,amount:Number(r.amount)}))
 const seed=Number(period.replace('-',''))
 return Array.from({length:90+seed%17},(_,i)=>({amount:300+(i*157+seed*61)%2600,region:['West','South','East','North'][i%4],product:['Pro','Starter','Enterprise'][i%3],rep:['Ava','Eli','Jo','Sam','Ben'][i%5],customer:'Account '+(1+i%63),channel:['Direct','Partner'][i%2]}))
}
function register(name,description,inputSchema,run){
 server.registerTool(name,{description,inputSchema},async args=>({content:[{type:'text',text:await run(args)}]}))
}
const metrics={
 revenue:r=>money(sum(r)),orders:r=>String(r.length),average:r=>money(sum(r)/r.length),
 largest:r=>money(Math.max(...r.map(x=>x.amount))),smallest:r=>money(Math.min(...r.map(x=>x.amount))),
 customers:r=>String(new Set(r.map(x=>x.customer)).size),
 repeat_buyers:r=>String(Object.values(Object.groupBy(r,x=>x.customer)).filter(a=>a.length>1).length),
 median:r=>{let a=r.map(x=>x.amount).sort((a,b)=>a-b);return money((a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2)},
 large_orders:r=>String(r.filter(x=>x.amount>=2000).length),
 growth:async(r,p)=>{let prev=sum(await sales(new Date(Date.parse(p+'-01')-86400000).toISOString().slice(0,7)));return prev?((sum(r)/prev-1)*100).toFixed(1)+'% vs previous month ('+money(prev)+')':'No prior revenue'}
}
for(const field of ['product','region','rep','channel','customer'])metrics['by_'+field]=r=>Object.entries(Object.groupBy(r,x=>x[field])).sort((a,b)=>sum(b[1])-sum(a[1])).slice(0,6).map(([key,v])=>key+' · '+money(sum(v))).join('\n')
const periodSchema=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
for(const [name,fn] of Object.entries(metrics))register(name,name.startsWith('by_')?'Top revenue by '+name.slice(3):({large_orders:'Orders of $2,000 or more',growth:'Monthly revenue growth',customers:'Unique customers'}[name]||name.replaceAll('_',' ')+' • monthly sales'),{period:periodSchema},async({period})=>{
 const rows=await sales(period)
 return rows.length?await fn(rows,period):'No sales recorded'
})
register('create_report','Compile sales findings into a downloadable report',{period:periodSchema,findings:z.string()},async a=>'Sales report · '+a.period+'\n'+source+'\n\n'+a.findings)
async function api(url,token,body){
 const res=await fetch(url,{headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{method:'POST',body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)})
 if(!res.ok)throw Error('Provider error '+res.status)
 return res.json()
}
if(E.HUBSPOT_TOKEN)register('crm_deals','Recent HubSpot deals',{},async()=>JSON.stringify((await api('https://api.hubapi.com/crm/v3/objects/deals?limit=20&properties=dealname,amount,dealstage',E.HUBSPOT_TOKEN)).results.map(x=>x.properties)))
const sheets=sheetsConfig(E)
if(sheets)register('sheet_rows','Read Google Sheets A1:F30',{},async()=>JSON.stringify((await api('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(sheets.id)+'/values/A1:F30',await sheets.token())).values||[]))
if(E.SLACK_TOKEN&&E.CHANNEL_ID)register('slack_history','Latest Slack channel messages',{},async()=>{
 const data=await api('https://slack.com/api/conversations.history?limit=10&channel='+encodeURIComponent(E.CHANNEL_ID),E.SLACK_TOKEN)
 if(!data.ok)throw Error('Slack unavailable')
 return JSON.stringify(data.messages.map(x=>x.text))})
if(process.argv.includes('--stdio'))await server.connect(new StdioServerTransport())
else{
const client=new Client({name:'assistant',version:'1.0.0'})
const [a,b]=InMemoryTransport.createLinkedPair()
await server.connect(a)
await client.connect(b)
let live=!!E.GROQ_API_KEY
async function ask({q,previous},tools){
 let period=q.match(/\b\d{4}-(?:0[1-9]|1[012])\b/)?.[0]||(/this month/i.test(q)?month():/last month/i.test(q)?month(1):previous?.period||month(1))
 let names=tools.map(t=>t.name).filter(n=>q.toLowerCase().includes(n.replaceAll('_',' '))||q.toLowerCase()===n)
 for(const [rx,n] of [[/region/i,'by_region'],[/product/i,'by_product'],[/sales reps?\b|team/i,'by_rep'],[/channel/i,'by_channel'],[/trend|compare/i,'growth'],[/slack/i,'slack_history'],[/crm|hubspot/i,'crm_deals'],[/sheet/i,'sheet_rows']])if(rx.test(q))names.push(n)
 if(/sales|report|summary|performance/i.test(q))names.push('revenue','growth','orders','average','by_region','by_product','create_report')
 if(!names.length&&previous&&period!==previous.period)names=previous.names
 let fallback=false
 if(/^slack_history$|^(read|show|get|fetch) (the |my |latest |recent )*slack (channel )?(messages|history)\b/i.test(q.trim()))names=["slack_history"]
 else if(live)try{
 const result=await api('https://api.groq.com/openai/v1/chat/completions',E.GROQ_API_KEY,{model:E.GROQ_MODEL||'openai/gpt-oss-20b',response_format:{type:'json_object'},messages:[{role:'system',content:'Plan a sales query. Return JSON {period: YYYY-MM, names: array of relevant tool names}. Current month '+month()+', default '+period+'. For reports include metrics and create_report. Tools '+JSON.stringify(tools.map(t=>[t.name,t.description]))},{role:'user',content:JSON.stringify({previous,q})}]})
 ;({period,names}=JSON.parse(result.choices[0].message.content))
 }catch(error){
   if(error.message!=='Provider error 401')throw error
   live=false
   fallback=true
 }
 if(names?.length===1&&names[0]==="slack_history")period=month()
 periodSchema.parse(period)
 names=[...new Set(names)]
 const call=async(name,args)=>{const r=await client.callTool({name,arguments:args});if(r.isError)throw Error('Tool failed');return r.content[0].text}
 let findings=[]
 for(const n of names){
 if(!tools.some(t=>t.name===n))throw Error('Tool unavailable')
 if(n==='create_report')continue
 const value=await call(n,Object.hasOwn(metrics,n)?{period}:{})
 findings.push(n.replaceAll('_',' ').toUpperCase()+'\n'+value)
 if(n.startsWith('by_')&&value.includes(' · '))findings.push('Leading '+n.slice(3)+' by revenue was '+value.split(' · ')[0]+'.')
 }
 if(!findings.length)return {answer:'Try “Analyze last month’s sales” or select a metric from Tools.'}
 const report=names.includes('create_report')
 const answer=report?await call('create_report',{period,findings:findings.join('\n\n')}):period+'\n\n'+findings.join('\n\n')
 return {answer,report,period,names,fallback}
}
const handle=studio({sales,source,api,month,sheets})
http.createServer(async(req,res)=>{
 try{
 if(await handle(req,res))return
 if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fs.readFileSync('index.html'))}
 if(/^\/icons\/[a-z-]+\.svg$/.test(req.url)){res.setHeader('Content-Type','image/svg+xml');return res.end(fs.readFileSync('node_modules/lucide-static'+req.url))}
 res.setHeader('Content-Type','application/json')
 const {tools}=await client.listTools()
 if(req.url==='/tools')return res.end(JSON.stringify({tools,live,source,auth:!!E.RELAY_PASSWORD}))
 if(req.url!=='/ask'||req.headers['content-type']!=='application/json'){res.writeHead(404);return res.end()}
 let data=''
 for await(const chunk of req){data+=chunk;if(data.length>12000)throw Error()}
 res.end(JSON.stringify(await ask(JSON.parse(data),tools)))
 }catch{res.writeHead(400);res.end(JSON.stringify({answer:'Could not complete this request. Check your connections and selected tools.'}))}
}).listen(E.PORT||3000,E.HOST||(E.RAILWAY_ENVIRONMENT_ID?'0.0.0.0':'127.0.0.1'))
}
