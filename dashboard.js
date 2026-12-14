const panel=$('#panel'), periodInput=$('#period'), stats=$('#stats'), chart=$('#chart')
const dollars=n=>n.toLocaleString('en-US',{style:'currency',currency:'USD'})
let snapshot,dimension='region',version=0
periodInput.value=new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth()-1,1)).toISOString().slice(0,7)
async function request(path,data={}){
 const res=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({period:periodInput.value,...data})})
 if(res.status===401){location.reload();throw Error('Session ended')}
 if(res.ok&&path==='pdf')return res.blob()
 const json=await res.json()
 if(!res.ok)throw Error(json.error||'Please retry')
 return json
}
function draw(){
 chart.replaceChildren()
 const entries=snapshot[dimension]
 if(!entries.length){chart.textContent='No sales recorded for this month.';return}
 for(const [label,value] of entries){
 const row=button(chart,'',()=>{$('#share').textContent=label+' accounted for '+(snapshot.total?100*value/snapshot.total:0).toFixed(1)+'% of revenue.'})
 const name=el('span'),bar=el('div'),fill=el('i'),amt=el('strong')
 name.textContent=label;amt.textContent=dollars(value);fill.style.width=Math.max(0,100*value/Math.max(1,entries[0][1]))+'%'
 bar.append(fill);row.append(name,bar,amt)
 }
 $('#share').textContent='Select a bar to see its share of revenue.'
}
async function reload(){
 const v=++version
 $('#results').hidden=true;$('#note').textContent='Loading sales…';$('#advice').textContent=''
 try{
 const d=await request('snapshot')
 if(v!==version)return
 snapshot=d;$('#results').hidden=false;$('#note').textContent=d.source+' · USD'
 stats.replaceChildren()
 for(const [label,value] of [['Revenue',dollars(d.total)],['Month over month',d.growth],['Orders',d.orders],['Average order',dollars(d.average)]]){
 const box=el('div'),small=el('small'),strong=el('strong')
 small.textContent=label;strong.textContent=value;box.append(small,strong);stats.append(box)
 }
 draw()
 }catch(e){if(v===version)$('#note').textContent=e.message}
}
function view(on){
 hide();panel.hidden=!on;$('#chat').hidden=on
 $('#dash').classList.toggle('active',on);$('#home').classList.toggle('active',!on)
 $('#heading').textContent=on?'Dashboard':'Assistant'
 $('main').scrollTop=0
 if(on)reload()
}
$('#dash').onclick=()=>view(true)
for(const sel of ['#fresh','#home','#recent','#tools','#status'])$(sel).addEventListener('click',()=>view(false))
periodInput.onchange=reload
$('#dimension').onchange=e=>{dimension=e.target.value;draw()}
for(const b of document.querySelectorAll('[data-action]'))b.onclick=async()=>{
 const action=b.dataset.action,v=version,period=periodInput.value
 b.disabled=true
 try{
 if(action==='insight'){
 $('#advice').textContent='Reviewing monthly totals with Groq…'
 const data=await request(action)
 if(version===v)$('#advice').textContent=data.text
 }else if(action==='pdf'){
 const url=URL.createObjectURL(await request(action)),a=el('a')
 a.href=url;a.download='Relay-'+period+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
 }else{
 const data=await request('prepare',{target:action})
 if(version!==v)return
 show(action==='slack'?'Send to Slack?':'Append to Google Sheets?')
 const list=$('#list'),pre=el('p')
 pre.style.whiteSpace='pre-wrap';pre.style.lineHeight='1.8'
 pre.textContent=data.destination+'\n\n'+data.lines.map(a=>a.join('   ')).join('\n')
 list.append(pre)
 const confirm=button(list,action==='slack'?'Confirm and send':'Confirm and append',async()=>{
 confirm.disabled=true
 try{await request('confirm',{id:data.id});confirm.textContent=action==='slack'?'Sent to Slack':'Added to sheet'}
 catch(e){confirm.textContent=e.message}
 })
 confirm.className='primary'
 button(list,'Cancel',()=>modal.close())
 }
 }catch(e){$('#advice').textContent=e.message}finally{b.disabled=false}
}
$('#logout').onclick=async()=>{await request('logout');localStorage.removeItem('relay');location.replace('/')}
