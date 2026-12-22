'use strict';
// This uses only ordinary, Builder-exported HTML and synthetic form data.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

const fixture=(name,bytes,mimeType='text/html')=>({name,buffer:Buffer.from(bytes),mimeType});
const schemaFor=async page=>JSON.parse(await page.locator('#schemaPreview').textContent());
const parsePackage=html=>JSON.parse(html.match(/<script id="local-form-schema" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const cap=10*1024*1024;
const words={
 en:{title:'Workshop checkout (sample)',old:'Item name',edit:'Equipment label',choice:'Return condition',option:'Needs inspection',type:'Reference number',removed:'Original location',added:'Shelf marker',helper:'Look at the cabinet label.',placeholder:'Example: box 41',defaultValue:'BOX-41'},
 ja:{title:'備品の貸出（サンプル）',old:'備品名',edit:'備品ラベル',choice:'返却時の状態',option:'点検が必要',type:'管理番号',removed:'元の保管場所',added:'棚番号',helper:'棚に貼ってある番号を確認します。',placeholder:'例：箱41',defaultValue:'箱41'}
};
const mobile=page=>page.viewportSize().width<=600;
const nav=async(page,key)=>{if(mobile(page)) await page.locator('[data-mobile-key="'+key+'"]').click();};
const id=(page,value)=>page.locator('#'+value);
const card=(page,fieldId)=>page.locator('#fieldList [data-field-id="'+fieldId+'"]');
const selected=page=>page.locator('#fieldList .inline-field-editor');
function watch(page){
 const events={requests:[],errors:[],frames:0,popups:0};
 page.on('request',r=>{if(/^https?:/.test(r.url()))events.requests.push(r.url());});
 page.on('pageerror',e=>events.errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')events.errors.push(m.text());});
 page.on('frameattached',()=>events.frames++);
 page.on('popup',()=>events.popups++);
 return events;
}
async function downloaded(page,selector='#exportFormButton'){
 const waiting=page.waitForEvent('download');await page.locator(selector).click();
 const item=await waiting;
 assert.equal(await item.failure(),null);
 return {name:item.suggestedFilename(),bytes:await fs.readFile(await item.path())};
}
async function addQuestion(page,type,label){
 await nav(page,'form');
 await id(page,'addFirstFieldButton').click();
 await page.locator('[data-quick-add-type="'+type+'"]').click();
 await selected(page).locator('[data-inline-control="label"]').fill(label);
 const form=await schemaFor(page);
 return form.fields.find(field=>field.label===label);
}
async function selectQuestion(page,fieldId){
 await nav(page,'form');
 if(!await card(page,fieldId).locator('.inline-field-editor').count()){
   await card(page,fieldId).scrollIntoViewIfNeeded();
   await card(page,fieldId).focus();await page.keyboard.press('Enter');
 }
 await card(page,fieldId).locator('.inline-field-editor').waitFor();
 return card(page,fieldId).locator('.inline-field-editor');
}
async function snapshot(page){
 return {
  schema:await schemaFor(page),
  filename:await id(page,'outputFilename').inputValue(),
  draft:await page.evaluate(()=>Object.entries(localStorage).filter(([key])=>/builder-draft:v1$/.test(key)).map(([key,raw])=>{
    const {savedAt,...contents}=JSON.parse(raw);return [key,contents];
  })),
 };
}
async function installDeferredReads(page){
 await page.addInitScript(()=>{
   const text=Blob.prototype.text;
   Blob.prototype.text=function(){
     if(this.name==='unreadable-form.html') return Promise.reject(new DOMException('Synthetic read failure','NotReadableError'));
     if(this.name==='pending-form.html'){
       const bytes=text.call(this);
       return new Promise((resolve,reject)=>{window.__finishOldFormRead=()=>bytes.then(resolve,reject);});
     }
     return text.call(this);
   };
 });
}
async function authorEarlier(page,w){
 await nav(page,'settings');await id(page,'formTitleInput').fill(w.title);
 const old=await addQuestion(page,'text',w.old);
 const choice=await addQuestion(page,'radio',w.choice);
 const type=await addQuestion(page,'number',w.type);
 const removed=await addQuestion(page,'textarea',w.removed);
 await nav(page,'settings');await id(page,'outputFilename').fill('workshop-v1');await id(page,'outputFilename').press('Tab');
 const output=await downloaded(page);
 const pkg=parsePackage(output.bytes.toString());
 assert.equal(output.name,'workshop-v1.html');
 assert.deepEqual(pkg.form,await schemaFor(page));
 return {output,pkg,old,choice,type,removed};
}
async function revise(page,w,f,verifyReimported){
 // Re-import normally so the local revision increments while field identities stay stable.
 await nav(page,'settings');
 await id(page,'importHtmlInput').setInputFiles(fixture(f.output.name,f.output.bytes));
 await id(page,'appConfirmDialog').waitFor();await id(page,'appConfirmOk').click();
 assert.equal((await schemaFor(page)).formId,f.pkg.form.formId);
 assert.equal((await schemaFor(page)).formVersion,f.pkg.form.formVersion+1);
 if(verifyReimported) await verifyReimported();
 let editor=await selectQuestion(page,f.old.id);
 await editor.locator('[data-inline-control="label"]').fill(w.edit);
 await editor.locator('[data-inline-control="required"]').check();
 await editor.locator('details.inline-advanced > summary').click();
 await editor.locator('[data-inline-control="helper"]').fill(w.helper);
 await editor.locator('[data-inline-control="placeholder"]').fill(w.placeholder);
 await editor.locator('[data-inline-control="default-text"]').fill(w.defaultValue);
 const length=editor.locator('[data-inline-validation="minLength"]');
 await length.fill('3');await length.press('Tab');
 editor=await selectQuestion(page,f.choice.id);
 const option=editor.locator('.inline-choice-row input').first();
 await option.fill(w.option);await option.press('Tab');
 editor=await selectQuestion(page,f.type.id);
 await editor.locator('[data-inline-control="type"]').selectOption('text');
 editor=await selectQuestion(page,f.type.id);
 await editor.locator('[data-tool="up"]').click();
 editor=await selectQuestion(page,f.removed.id);
 await editor.locator('[data-tool="delete"]').click();
 const addition=await addQuestion(page,'text',w.added);
 await nav(page,'settings');await id(page,'outputFilename').fill('workshop-next');await id(page,'outputFilename').press('Tab');
 const form=await schemaFor(page);
 const map=Object.fromEntries(form.fields.map(item=>[item.id,item]));
 assert.equal(form.formId,f.pkg.form.formId);
 assert.equal(map[f.old.id].label,w.edit);assert.ok(map[f.old.id].required);assert.equal(map[f.old.id].helper,w.helper);
 assert.equal(map[f.old.id].placeholder,w.placeholder);assert.equal(map[f.old.id].defaultValue,w.defaultValue);
 assert.equal(map[f.old.id].minLength,3);assert.equal(map[f.choice.id].options[0],w.option);
 assert.equal(map[f.type.id].type,'text');assert.ok(!map[f.removed.id]);assert.equal(map[addition.id].label,w.added);
 assert.deepEqual(form.fields.map(item=>item.id),[f.old.id,f.type.id,f.choice.id,addition.id]);
 return addition;
}

const state=(page,value)=>page.waitForFunction(v=>document.querySelector('#compareFormDetails')?.dataset.compareState===v,value);
const result=(page,group)=>page.locator('#compareResults [data-compare-group="'+group+'"]');
const compareFile=(page,name,bytes)=>id(page,'compareHtmlInput').setInputFiles(fixture(name,bytes));
const detailsSummary=page=>page.locator('#compareFormDetails > summary');
async function openComparison(page){
 await nav(page,'settings');
 const summary=detailsSummary(page);
 if(!await id(page,'compareFormDetails').evaluate(e=>e.open)){
   if(mobile(page))await summary.tap();
   else{await summary.scrollIntoViewIfNeeded();await summary.focus();await page.keyboard.press('Enter');}
 }
 await id(page,'compareHtmlButton').waitFor();
 const hit=await summary.boundingBox();
 assert.ok(hit&&hit.height>=44,'comparison disclosure keeps a mobile-sized hit target');
}
async function stableSnapshot(page){
 await nav(page,'settings');
 await page.locator('#draftStatus[data-state="saved"]').waitFor();
 await page.waitForFunction(()=>{
   const saved=Object.entries(localStorage).find(([key])=>/builder-draft:v1$/.test(key));
   if(!saved)return false;
   const state=JSON.parse(saved[1]);
   const form=JSON.parse(document.querySelector('#schemaPreview').textContent);
   return JSON.stringify(state.form)===JSON.stringify(form)&&state.outputFilename===document.querySelector('#outputFilename').value;
 });
 return snapshot(page);
}
function alterPackage(file,edit){
 const html=file.bytes.toString(),pattern=/(<script id="local-form-schema" type="application\/json">)([\s\S]*?)(<\/script>)/;
 assert.ok(pattern.test(html));
 return Buffer.from(html.replace(pattern,(_,prefix,json,suffix)=>prefix+JSON.stringify(edit(JSON.parse(json)))+suffix));
}
async function openEarlierRecipient(context,location,old){
 await fs.writeFile(location,old.output.bytes);
 const page=await context.newPage(),events=watch(page);
 await page.goto(pathToFileURL(location).href);
 await page.locator('#fields [data-field-id="'+old.old.id+'"]').fill('Sample lamp');
 await id(page,'checkButton').click();await id(page,'completionView').waitFor();
 await id(page,'completionHistoryButton').click();
 await page.waitForFunction(()=>document.querySelectorAll('#historyList [data-response-id]').length===1);
 const responses=JSON.parse((await downloaded(page,'#backupJsonButton')).bytes).responses;
 assert.equal(responses[0].values[old.old.id],'Sample lamp');
 return {page,events,responses};
}
async function exercise(page,language,dir,temporary){
 const w=words[language];
 const first=await authorEarlier(page,w);
 const recipient=mobile(page)?null:await openEarlierRecipient(page.context(),path.join(temporary,'older-form.html'),first);
 const before=await stableSnapshot(page);
 assert.ok(!await id(page,'compareFormDetails').evaluate(e=>e.open),'comparison is a secondary collapsed action');
 await openComparison(page);await state(page,'idle');
 // Actual native picker event: on a new Builder, select the literal earlier downloaded form.
 const waiting=page.waitForEvent('filechooser');
 if(mobile(page))await id(page,'compareHtmlButton').tap();
 else{await id(page,'compareHtmlButton').focus();await page.keyboard.press('Enter');}
 await (await waiting).setFiles(fixture(first.output.name,first.output.bytes));
 await state(page,'unchanged');
 assert.deepEqual(await stableSnapshot(page),before,'no-op comparison does not mutate form, chosen filename or draft');
 const metaOnly=alterPackage(first.output,old=>({...old,generator:{...old.generator,version:'1.0.2',generatedAt:'2026-11-01T00:00:00.000Z'},form:{...old.form,formVersion:old.form.formVersion+15}}));
 await compareFile(page,'old-version-metadata.html',metaOnly);await state(page,'unchanged');
 assert.ok(!await id(page,'compareResults').innerText());
 // Genuine user-facing import elsewhere increments revision; Compare does not write again.
 await revise(page,w,first, async()=>{
   const reverted=await stableSnapshot(page);
   await openComparison(page);await compareFile(page,first.output.name,first.output.bytes);await state(page,'unchanged');
   assert.deepEqual(await stableSnapshot(page),reverted,'the older exported form still matches after a normal import increments the revision');
 });
 let edited=await stableSnapshot(page);
 assert.equal(edited.schema.formVersion,before.schema.formVersion+1);
 await openComparison(page);await compareFile(page,first.output.name,first.output.bytes);await state(page,'changed');
 for(const group of ['added','removed','changed','form'])await result(page,group).waitFor();
 assert.match(await result(page,'added').innerText(),new RegExp(w.added));
 assert.match(await result(page,'removed').innerText(),new RegExp(w.removed));
 const changed=await result(page,'changed').innerText();
 for(const text of [w.old,w.edit,w.choice,w.type,w.option,w.helper,w.placeholder,w.defaultValue]){
   assert.ok(changed.includes(text),'shows changed field or prior/current value '+text);
 }
 assert.match(await result(page,'form').innerText(),language==='ja'?/順/:/order/i);
 assert.deepEqual(await stableSnapshot(page),edited,'comparison must not write changes back');
 // A user's intentional draft edit updates the diff without choosing the old HTML again.
 const titleInput=id(page,'formTitleInput'), newTitle=w.title+' / QA';
 await titleInput.fill(newTitle);
 await page.waitForFunction(t=>document.querySelector('#compareResults')?.textContent.includes(t),newTitle);
 await titleInput.fill(w.title);await titleInput.press('Tab');
 edited=await stableSnapshot(page);
 assert.ok(!(await id(page,'compareResults').innerText()).includes(newTitle));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await id(page,'appToast').waitFor({state:'hidden'});
 await page.mouse.move(1,1);
 if(mobile(page)){
   await detailsSummary(page).evaluate(e=>{e.scrollIntoView({block:'start'});scrollBy(0,-60);});
   await page.screenshot({path:path.join(dir,`comparison-${language}.png`)});
 }else{
   const original=page.viewportSize(), box=await id(page,'compareFormDetails').boundingBox();
   // Capture the real panel below the sticky app header, rather than clipping it.
   await page.setViewportSize({width:original.width,height:Math.max(original.height,Math.ceil(box.height)+130)});
   await detailsSummary(page).evaluate(e=>{e.scrollIntoView({block:'start'});scrollBy(0,-84);});
   await id(page,'compareFormDetails').screenshot({path:path.join(dir,`comparison-${language}.png`)});
   await page.setViewportSize(original);
 }
 // A reported change set survives language switch and picker cancellation.
 await id(page,'languageButton').click();await state(page,'changed');
 assert.ok((await result(page,'added').innerText()).includes(w.added));
 await id(page,'languageButton').click();
 const cancel=page.waitForEvent('filechooser');await id(page,'compareHtmlButton').click();await cancel;
 await id(page,'compareHtmlInput').dispatchEvent('cancel');await state(page,'changed');
 assert.deepEqual(await stableSnapshot(page),edited);
 const noOp=await downloaded(page);
 assert.equal(noOp.name,'workshop-next.html');
 assert.deepEqual(parsePackage(noOp.bytes.toString()).form,edited.schema,'the next generated payload stays identical to the current draft');
 // Invalid input is plain, unsupported schema/foreign/duplicate cases are ordinary data edits.
 for(const [wanted,name,bytes] of [
   ['invalid','not-a-form.html','<!doctype html><title>Plain sample</title><p>No form data.</p>'],
   ['unsupported','future-form-format.html',alterPackage(first.output,p=>({...p,formatVersion:2}))],
   ['different-form','unrelated-form.html',alterPackage(first.output,p=>({...p,form:{...p.form,formId:'another-synthetic-form'}}))],
   ['invalid','duplicate-field-id.html',alterPackage(first.output,p=>({...p,form:{...p.form,fields:[...p.form.fields,p.form.fields[0]]}}))],
   ['invalid','missing-field-id.html',alterPackage(first.output,p=>({...p,form:{...p.form,fields:p.form.fields.map((f,i)=>i?f:{...f,id:''})}}))],
   ['too-many-fields','many-questions.html',alterPackage(first.output,p=>({...p,form:{...p.form,fields:Array.from({length:501},(_,i)=>({...p.form.fields[0],id:'synthetic-field-'+i,label:'Sample question '+i}))}}))],
   ['too-large','oversized-form.html',Buffer.alloc(cap+1,32)],
   ['read-error','unreadable-form.html',first.output.bytes]
 ]){
   await compareFile(page,name,bytes);await state(page,wanted);
   assert.equal((await id(page,'compareResults').innerText()).trim(),'');
   assert.deepEqual(await stableSnapshot(page),edited);
 }
 // A late older read cannot replace the latest result or a closed disclosure.
 for(const invalidate of ['newer','close','clear']){
   await openComparison(page);
   await compareFile(page,'pending-form.html',first.output.bytes);await state(page,'loading');
   await page.waitForFunction(()=>typeof window.__finishOldFormRead==='function');
   if(invalidate==='newer') {
     await compareFile(page,'newer.html',noOp.bytes);await state(page,'unchanged');
   }else if(invalidate==='close'){
     await detailsSummary(page).focus();await page.keyboard.press('Space');
     assert.ok(!await id(page,'compareFormDetails').evaluate(e=>e.open),'Space closes the native comparison disclosure');
   }else{
     await id(page,'clearComparisonButton').click();
     assert.ok(await id(page,'compareHtmlButton').evaluate(e=>e===document.activeElement),'Clear returns focus to the file chooser');
   }
   await page.evaluate(async()=>{window.__finishOldFormRead();window.__finishOldFormRead=null;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
   if(invalidate==='close') await openComparison(page);
   await state(page,invalidate==='newer'?'unchanged':'idle');
   assert.deepEqual(await stableSnapshot(page),edited);
 }
 const second=await downloaded(page);
 assert.deepEqual(parsePackage(second.bytes.toString()).form,edited.schema);
 assert.equal(await id(page,'formView').count(),0,'recipient runtime was not inserted into the Builder');
 assert.equal(await page.locator('iframe').count(),0,'comparison creates no HTML iframe');
 if(recipient){
   await recipient.page.reload();await id(recipient.page,'historyButton').click();
   await recipient.page.waitForFunction(()=>document.querySelectorAll('#historyList [data-response-id]').length===1);
   const responses=JSON.parse((await downloaded(recipient.page,'#backupJsonButton')).bytes).responses;
   assert.deepEqual(responses,recipient.responses,'comparison did not touch actual responses in the distributed HTML');
   assert.deepEqual(recipient.events,{requests:[],errors:[],frames:0,popups:0});
   await recipient.page.close();
 }
}
(async()=>{
 const file=process.argv[2]||'dist/index.html';
 const browser=await chromium.launch(process.env.LOCAL_FORM_CHROMIUM?{executablePath:process.env.LOCAL_FORM_CHROMIUM}:{});
 try{
  const profiles=process.env.FORM_COMPARE_PROFILE?JSON.parse(process.env.FORM_COMPARE_PROFILE):[[1360,'en'],[320,'ja']];
  for(const [width,language] of profiles){
    const vp={width,height:width===320?568:900};
    const context=await browser.newContext({locale:language,viewport:vp,isMobile:width===320,hasTouch:width===320,offline:true,acceptDownloads:true,reducedMotion:'reduce'});
    const dir=path.resolve(process.env.FORM_COMPARE_QA_DIR||'test-results/mobile-layout/compare',file.includes('self-extract')?'self-extract':'readable',language+'-'+width);
    await fs.mkdir(dir,{recursive:true});
    const temporary=await fs.mkdtemp(path.join(os.tmpdir(),'form-compare-'));
    const page=await context.newPage();const events=watch(page);
    await installDeferredReads(page);
    try{
      await page.goto(pathToFileURL(path.resolve(file)).href);await id(page,'addFirstFieldButton').waitFor();
      await exercise(page,language,dir,temporary);
      assert.deepEqual(events,{requests:[],errors:[],frames:0,popups:0});
      console.log('PASS',file,language,width,'distributed HTML compared read-only; ordinary content changes, no-op metadata, invalid/isolation and stale-read cases');
    }catch(error){await page.screenshot({path:path.join(dir,'failure.png'),fullPage:true});throw error;}
    finally{await context.close();await fs.rm(temporary,{recursive:true,force:true});}
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
