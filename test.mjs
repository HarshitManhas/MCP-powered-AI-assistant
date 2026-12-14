import {chromium} from 'playwright'
import {spawn} from 'node:child_process'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const app=spawn(process.execPath,['server.mjs'],{env:{RELAY_TEST:'1',PORT:'3219'},stdio:'inherit'})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
const url='http://127.0.0.1:3219'
for(let i=0;i<50;i++){try{await fetch(url);break}catch{await new Promise(r=>setTimeout(r,100))}}
const {tools}=await (await fetch(url+'/tools')).json()
assert.equal(tools.length,16)
for(const t of tools){
 const r=await (await fetch(url+'/ask',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({q:t.name==='create_report'?'sales report':t.name})})).json()
 assert(r.names?.includes(t.name),t.name)
}
for(const width of [1350,390]){
const page=await browser.newPage({viewport:{width,height:820}})
page.setDefaultTimeout(4000)
await page.goto(url)
await page.waitForSelector('#status:text("MCP connected")')
assert(await page.evaluate(()=>Array.from(document.images).every(i=>i.naturalWidth>0)))
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
await page.click('#cards button')
const download=page.waitForEvent('download')
await page.click('article a')
const data=fs.readFileSync(await(await download).path(),'utf8')
assert(data.includes('REVENUE')&&!data.includes('BY REP'))
assert((await page.innerText('article')).includes(data))
await page.fill('textarea','revenue 2025-04')
await page.press('textarea','Enter')
await page.waitForSelector('article:nth-child(2) small')
await page.fill('textarea','by region')
await page.press('textarea','Enter')
await page.waitForSelector('article:nth-child(3) small')
assert((await page.innerText('article:last-child')).includes('2025-04'))
await page.reload()
if(width<760)await page.click('#toggle')
await page.click('#reports')
await page.waitForSelector('dialog a')
console.log(width,'passed')
}
}finally{app.kill();await browser.close()}
