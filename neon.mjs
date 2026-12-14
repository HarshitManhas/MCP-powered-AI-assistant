export async function neon(body){
 const url=new URL(process.env.DATABASE_URL)
 if(!url.hostname.endsWith('.neon.tech'))throw Error('Expected Neon host')
 const res=await fetch('https://'+url.hostname+'/sql',{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json','Neon-Connection-String':url.href},body:JSON.stringify(body)})
 const data=await res.json()
 if(!res.ok)throw Error('Neon '+res.status+' '+data.code)
 return data
}
export const query=(query,params=[])=>neon({query,params})
