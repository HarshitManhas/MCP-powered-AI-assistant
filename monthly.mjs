// Run once on the first day of the month from a trusted scheduler.
const base=new URL(process.env.RELAY_URL)
if(base.protocol!=='https:'||!process.env.RELAY_PASSWORD)throw Error('Configure HTTPS URL and workspace password')
const period=new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth()-1,1)).toISOString().slice(0,7)
const login=await fetch(new URL('/login',base),{method:'POST',redirect:'manual',body:new URLSearchParams({password:process.env.RELAY_PASSWORD})})
if(login.status!==303)throw Error('Sign-in failed')
const cookie=login.headers.get('set-cookie').split(';')[0]
async function post(path,data={}){
 const r=await fetch(new URL('/'+path,base),{method:'POST',redirect:'error',headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(data)})
 if(!r.ok)throw Error(path+' failed '+r.status)
 return r.json()
}
try{
 const item=await post('prepare',{target:'slack',period})
 if(process.env.AUTO_SLACK_CHANNEL&&item.destination==='Slack channel '+process.env.AUTO_SLACK_CHANNEL){
 await post('confirm',{id:item.id})
 console.log('Delivered',period)
 }else console.log('Dry run only',period,item.destination)
}finally{await post('logout')}
