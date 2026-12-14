import {generateKeyPairSync,verify} from 'node:crypto'
import assert from 'node:assert/strict'
import {tokenProvider} from './sheets.mjs'
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048})
let now=0,calls=0
const token=tokenProvider(()=>({client_email:'test@example.org',type:'service_account',private_key:privateKey}),async(url,opts)=>{
 const [a,b,c]=opts.body.get('assertion').split('.')
 assert(verify('sha256',Buffer.from(a+'.'+b),publicKey,Buffer.from(c,'base64url')))
 const claims=JSON.parse(Buffer.from(b,'base64url'))
 assert.equal(claims.aud,url)
 assert.equal(claims.scope,'https://www.googleapis.com/auth/spreadsheets.readonly')
 return Response.json({access_token:String(++calls),expires_in:3600})
},()=>now)
assert.equal(await token(),'1')
assert.equal(await token(),'1')
now=3550000
assert.equal(await token(),'2')
console.log('Google signing, cache and renewal passed')
