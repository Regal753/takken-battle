"use strict";
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), http = require("node:http");
const root = path.resolve(__dirname,"..");
const types={".css":"text/css",".js":"text/javascript",".json":"application/json",".html":"text/html",".webmanifest":"application/manifest+json",".webp":"image/webp"};
const server = http.createServer((req,res)=>{
 const u=new URL(req.url,"http://localhost").pathname;
 const file=path.join(root,"_site",u==="/"?"/index.html":u);
 if(!file.startsWith(path.join(root,"_site")+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
 res.writeHead(200,{"Content-Type":types[path.extname(file)]||"application/octet-stream"});
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(ok=>server.listen(0,"127.0.0.1",ok));
 const base="http://127.0.0.1:"+server.address().port+"/?review=checkmaterial";
 const browser=await chromium.launch(process.env.TAKKEN_CHROME_PATH ? {executablePath:process.env.TAKKEN_CHROME_PATH,headless:true} : {channel:"chrome",headless:true});
 const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"Asia/Tokyo"});
 const page=await ctx.newPage(),errors=[];
 page.setDefaultTimeout(20000);
 page.on("pageerror",e=>errors.push(String(e)));
 await ctx.route("**/*",r=>r.request().url().startsWith(base.split("?")[0])?r.continue():r.abort());
 const key="takken-battle-study-clean-v2-hard-review-checkmaterial";
 try{
  await page.goto(base);
  const initial=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  assert.deepEqual(initial.coreOrderLocks,[]);
  const order=await page.evaluate(()=>[...window.TAKKEN_EXAM_BLUEPRINT.curriculumOrder,...window.TAKKEN_EXAM_BLUEPRINT.supplementalOrder]);
  const positions=await page.evaluate(()=>Object.fromEntries(Object.entries(window.TAKKEN_EXAM_QUESTIONS).map(([k,v])=>[k,v.answer])));
  const old=await page.evaluate(()=>window.TAKKEN_EXAM_Q.studyQuestions(Object.keys(window.TAKKEN_EXAM_QUESTIONS)));
  assert.equal(order.length,124);
  assert.equal(Object.keys(positions).filter(k=>positions[k]!==old[k].answer).length,82);
  const write=async value=>{
   await page.evaluate(([k,v])=>localStorage.setItem(k,JSON.stringify(v)),[key,value]);
   await page.reload({waitUntil:"load"});
  };
  const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const qs=()=>page.evaluate(()=>window.TAKKEN_EXAM_QUESTIONS);
  const form=await page.evaluate(()=>window.TAKKEN_EXAM_BLUEPRINT.mockForms[0]);
  const mk=(canonical)=>({...initial,runMode:"mock",mock:{...initial.mock,formId:form.id,startedAt:new Date().toISOString(),position:8,
   results:form.ids.slice(0,8).map(id=>({id,selected:canonical?old[id].answer:positions[id],correct:true}))}});
  const fixture=mk(true);delete fixture.coreOrderLocks;
  await write(fixture);
  for(let i=0;i<2;i++){
   const got=await read(), live=await qs();
   assert.equal(got.mock.results.length,8);
   assert.ok(got.mock.results.every(x=>x.correct));
   for(const id of form.ids)assert.equal(live[id].answer,old[id].answer);
   if(!i)await page.reload({waitUntil:"load"});
  }
  await write(mk(false));
  assert.equal((await read()).mock.results.length,8);
  assert.ok((await read()).mock.results.every(x=>x.correct));
  const target="r005";
  assert.notEqual(positions[target], old[target].answer);
  const prev={...initial,index:order.indexOf(target),runMode:"first-pass",activeCutCheck:{id:target,answers:{"0":true}},
   questionStats:{b003:{attempts:1,correct:1,wrong:0,lastStep:1}}};
  delete prev.coreOrderLocks;
  await write(prev);
  const restored=await qs();assert.equal(restored.r005.answer,old.r005.answer);
  assert.equal(restored.b003.answer,old.b003.answer);assert.equal(restored.b004.answer,positions.b004);
  console.log("Old + new mocks 8/8 after reloading, mixed legacy/unused order OK");
  const seen=[];
  for(const id of ["b015","b104","r001","l004","r005","b037","o010","t004","r007","b040"]){
   await write({...initial,index:order.indexOf(id),runMode:"first-pass",studyScope:"all"});
   const loc=page.locator("#quizCard");
   const shown=await loc.getAttribute("data-question-id");
   assert.equal(shown,id,id+" got "+shown);
   const q=(await qs())[id];
   assert.equal(q.answer,positions[id]);
   const buttons=page.locator("#choices .choice-button");
   assert.equal(await buttons.count(),4);
   const rows=page.locator(".cut-check-row");
   for(let n=0,c=await rows.count();n<c;n++)await rows.nth(n).locator(".cut-check-button").nth(q.choiceTruths[n]?0:1).click();
   await buttons.nth(q.answer).click();
   const feedback=page.locator("#feedbackBox");
   await feedback.waitFor({state:"visible"});
   assert.ok((await read()).answered?.correct,id+" result");
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,id+" overflow");

   await page.reload({waitUntil:"load"});
   assert.equal((await read()).answered.selected,q.answer);
   assert.equal((await qs())[id].choices[q.answer],q.choices[q.answer]);
   seen.push(id);
  }
  assert.deepEqual(errors,[]);
  console.log("Mobile save / resume OK",seen);
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
