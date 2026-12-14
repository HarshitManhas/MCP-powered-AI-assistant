import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
if(process.env.RELAY_TEST){
 globalThis.fetch=async(url,options)=>{
  assert.equal(url,'https://api.groq.com/openai/v1/chat/completions')
  assert.equal(options.headers.Authorization,'Bearer dummy')
  const body=JSON.parse(options.body)
  assert.equal(body.model,'openai/gpt-oss-20b')
  assert.match(body.messages[0].content,/revenue/)
  return Response.json({choices:[{message:{content:JSON.stringify({period:'2025-03',names:['revenue','create_report']})}}]})
 }
}else{
 const app=spawn(process.execPath,['--import','./groq-test.mjs','server.mjs'],{env:{RELAY_TEST:'1',PORT:'3220',GROQ_API_KEY:'dummy'},stdio:'inherit'})
 try{
 const url='http://127.0.0.1:3220'
 for(let i=0;i<50;i++){try{await fetch(url);break}catch{await new Promise(r=>setTimeout(r,100))}}
 const result=await (await fetch(url+'/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({q:'How did March 2025 go?'})})).json()
 assert.match(result.answer,/Sales report · 2025-03[\s\S]*REVENUE/)
 console.log('Mock Groq planner passed')
 }finally{app.kill()}
}
