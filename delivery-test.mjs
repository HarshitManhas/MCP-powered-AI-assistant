import {studio} from './studio.mjs'
import http from 'node:http'
import assert from 'node:assert/strict'
process.env.SLACK_TOKEN='fake'
process.env.CHANNEL_ID='mock'
let calls=0
const local=fetch
globalThis.fetch=async(url,opts)=>{
 assert(url.endsWith('INSERT_ROWS'))
 assert.equal(JSON.parse(opts.body).values[3][1],'1')
 calls++
 return new Response('{}')
}
const handler=studio({source:'Test',sales:async()=>[{amount:32,product:'A',region:'West',channel:'Partner'}],api:async(url,t,b)=>{assert.equal(b.channel,'mock');assert(b.text.includes('$32.00'));calls++;return {ok:true}},sheets:{id:'mock',write:async()=>'fake'}})
const app=http.createServer(handler).listen(0,'127.0.0.1')
await new Promise(r=>app.once('listening',r))
const post=(path,body)=>local('http://127.0.0.1:'+app.address().port+'/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
try{
 for(const target of ['slack','sheets']){
 const count=calls
 const {id}=await(await post('prepare',{period:'2026-11',target})).json()
 assert.equal(calls,count)
 assert.equal((await post('confirm',{id})).status,200)
 assert.equal((await post('confirm',{id})).status,409)
 assert.equal(calls,count+1)
 }
 console.log('Mock Slack, Sheets and replay protection passed')
}finally{app.close()}
