import {sign} from 'node:crypto'
import fs from 'node:fs'
const endpoint='https://oauth2.googleapis.com/token'
const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url')
export function tokenProvider(load,request=fetch,clock=Date.now,write=false){
 let token,expires=0
 return async()=>{
  const now=Math.floor(clock()/1000)
  if(now<expires-60)return token
  const {client_email,private_key,type}=load()
  if(type!=='service_account'||!client_email)throw Error('Expected Google service account')
  const payload=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:client_email,aud:endpoint,iat:now,exp:now+3600,scope:'https://www.googleapis.com/auth/spreadsheets'+(write?'':'.readonly')})
  const assertion=payload+'.'+sign('sha256',Buffer.from(payload),private_key).toString('base64url')
  const res=await request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})})
  if(!res.ok)throw Error('Google authentication failed')
  const data=await res.json()
  if(!data.access_token)throw Error('Missing token')
  expires=now+Number(data.expires_in)
  return token=data.access_token
 }
}
export function sheetsConfig(env){
 const path=env.GOOGLE_APPLICATION_CREDENTIALS||'secrets/google.json'
 const id=env.SHEET_ID?.trim()
 if(!id||!/^[-\w]+$/.test(id))return
 if(env.GOOGLE_SERVICE_B64||fs.existsSync(path)){
  const load=()=>JSON.parse(env.GOOGLE_SERVICE_B64?Buffer.from(env.GOOGLE_SERVICE_B64,'base64').toString():fs.readFileSync(path,'utf8'))
  return {id,token:tokenProvider(load),write:tokenProvider(load,fetch,Date.now,true)}
 }
 if(env.GOOGLE_TOKEN)return {id,token:async()=>env.GOOGLE_TOKEN}
}
