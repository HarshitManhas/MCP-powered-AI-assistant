import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import fs from 'node:fs'
const remote=false, password="local-test-password", url="http://127.0.0.1:3244"
const app=remote?null:spawn(process.execPath,['server.mjs'],{env:{RELAY_TEST:'1',RELAY_PASSWORD:password,PORT:'3244'},stdio:'inherit'})
const browser=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/chromium',args:['--no-sandbox']})
try{
const page=await browser.newPage()
page.setDefaultTimeout(12000)
page.on('pageerror',e=>console.log(e.message))
for(let i=0;i<30;i++){try{await page.request.get(url+'/health');break}catch{await page.waitForTimeout(100)}}
assert.equal((await page.request.get(url+'/tools')).status(),401)
await page.goto(url)
await page.fill('input[name=password]',password)
await page.click('button')
await page.click('#dash')
await page.fill('#period','2026-11')
await page.dispatchEvent('#period','change')
await page.waitForSelector('#chart button')
console.log(await page.innerText('#stats'))
await page.selectOption('#dimension','product')
await page.click('#chart button')
assert((await page.innerText('#share')).includes('%'))
const event=page.waitForEvent('download')
await page.click('[data-action=pdf]')
await (await event).saveAs('review.pdf')
await page.setViewportSize({width:390,height:844})
await page.reload()
await page.click('#toggle')
await page.click('#dash')
await page.waitForSelector('#chart button')
assert(await page.evaluate(()=>document.querySelector('main').scrollWidth<=innerWidth))
await page.click('#toggle')
await page.click('#logout')
await page.waitForSelector('input[name=password]')
assert.equal((await page.request.get(url+'/tools')).status(),401)
console.log('Dashboard and authentication passed')
}finally{await browser.close();app?.kill()}
