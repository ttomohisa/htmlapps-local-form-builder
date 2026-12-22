'use strict';
// A real offline browser path from editing the Builder to using its downloaded form.
// All values and files are synthetic; this suite never contacts a service.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

const mainInput='Preview only specimen';
const other='Blue box, shelf 2';
const title={ja:'備品貸出記録（サンプル）',en:'Equipment checkout (sample)'};
const field={ja:'備品名',en:'Item name'};
const second={ja:'保管場所',en:'Storage location'};
const fixture=(name,bytes,mimeType)=>({name,buffer:Buffer.from(bytes),mimeType});
const generatedSchema=html=>JSON.parse(html.match(/<script id="local-form-schema" type="application\/json">([\s\S]*?)<\/script>/)[1]);
const schemaFor=async page=>JSON.parse(await page.locator('#schemaPreview').textContent());
const isMobile=page=>page.viewportSize().width<=600;
const nav=async(page,section)=>{
  if(isMobile(page)) await page.locator('[data-mobile-key="'+section+'"]').click();
};
const verifyCount=(page,expected)=>page.waitForFunction(n=>document.querySelectorAll('#historyList [data-response-id]').length===n,expected);
function watch(page) {
  const events={errors:[],requests:[]};
  page.on('pageerror',e=>events.errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')events.errors.push(m.text());});
  page.on('request',r=>{if(/^https?:/.test(r.url()))events.requests.push(r.url());});
  return events;
}
async function downloaded(page,selector) {
  const promise=page.waitForEvent('download');
  await page.locator(selector).click();
  const item=await promise;
  assert.equal(await item.failure(),null);
  return {name:item.suggestedFilename(),bytes:await fs.readFile(await item.path())};
}
async function editQuestion(page,type,label,required=false) {
  await nav(page,'form');
  await page.locator('#addFirstFieldButton').click();
  const option=page.locator('[data-quick-add-type="'+type+'"]');
  if(isMobile(page))await option.tap();else await option.click();
  const active=page.locator('#fieldList [data-inline-control="label"]');
  await active.fill(label);
  if(required)await page.locator('#fieldList [data-inline-control="required"]').check();
  assert.equal((await schemaFor(page)).fields.find(f=>f.label===label)?.required,required);
}
async function author(page,language,snapshotDir) {
  const el=id=>page.locator('#'+id);
  await nav(page,'settings');
  await el('formTitleInput').fill(title[language]);
  await el('formDescriptionInput').fill(language==='ja'?'貸出前に品名と保管場所を記録します。':'Record the item and where it belongs before checkout.');
  assert.ok(await el('exportFormButton').isDisabled());
  await editQuestion(page,'text',field[language],true);
  await editQuestion(page,'textarea',second[language]);
  // The selected field exposes a keyboard reorder; check both directions and ID stability.
  const first=(await schemaFor(page)).fields.map(f=>f.id);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const up=page.locator('#fieldList [data-inline-control="label"]').locator('xpath=ancestor::*[@data-field-id][1]').locator('[data-tool="up"]');
  assert.ok(await up.isEnabled());
  await up.scrollIntoViewIfNeeded(); await up.focus();
  assert.ok(await up.evaluate(e=>e===document.activeElement),'reorder control reachable by keyboard');
  await page.keyboard.press('Enter');
  assert.deepEqual((await schemaFor(page)).fields.map(f=>f.id),[first[1],first[0]]);
  if(!isMobile(page)){
    const moving=page.locator('#fieldList [data-field-id]').first();
    const target=page.locator('#fieldList [data-field-id]').last();
    const box=await target.boundingBox();
    await moving.locator('[data-tool="drag"]').dragTo(target,{targetPosition:{x:Math.floor(box.width/2),y:Math.floor(box.height-12)}});
    assert.deepEqual((await schemaFor(page)).fields.map(f=>f.id),first);
  }else{
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const down=page.locator('#fieldList [data-inline-control="label"]').locator('xpath=ancestor::*[@data-field-id][1]').locator('[data-tool="down"]');
    await down.focus(); await page.keyboard.press('Enter');
    assert.deepEqual((await schemaFor(page)).fields.map(f=>f.id),first);
  }
  // Duplicate gets its own ID. Deleting can be reversed via the real Undo control.
  const selected=page.locator('#fieldList [data-inline-control="label"]').locator('xpath=ancestor::*[@data-field-id][1]');
  await selected.locator('[data-tool="duplicate"]').click();
  const dupe=(await schemaFor(page)).fields.find(f=>!first.includes(f.id));
  assert.ok(dupe);
  await page.locator('#fieldList [data-inline-control="label"]').locator('xpath=ancestor::*[@data-field-id][1]').locator('[data-tool="delete"]').click();
  assert.deepEqual((await schemaFor(page)).fields.map(f=>f.id),first);
  await el('appToastAction').click();
  assert.equal((await schemaFor(page)).fields.filter(f=>f.id===dupe.id).length,1);
  const restored=page.locator('#fieldList [data-field-id]').filter({has:page.locator('[data-inline-control="label"]')});
  await restored.locator('[data-tool="delete"]').click();
  assert.deepEqual((await schemaFor(page)).fields.map(f=>f.id),first);
  // Preview uses the real controls but must not carry sample answers into the export.
  await el('previewModeButton').click();
  await el('validatePreviewButton').click();
  const preview=page.locator('#fieldList [data-preview-control][data-field-id="'+first[0]+'"]');
  assert.equal(await preview.getAttribute('aria-invalid'),'true');
  await page.waitForFunction(id=>document.activeElement?.dataset.fieldId===id,first[0]);
  await preview.fill(mainInput);
  await el('validatePreviewButton').click();
  assert.notEqual(await preview.getAttribute('aria-invalid'),'true');
  await nav(page,'settings');
  await el('outputFilename').fill('equipment-sample');
  await el('outputFilename').press('Tab');
  await nav(page,'form'); await el('editModeButton').click();
  await el('appToast').waitFor({state:'hidden'});
  await page.evaluate(()=>scrollTo(0,0)); await page.screenshot({path:path.join(snapshotDir,'builder-'+language+'.png')});
  await nav(page,'settings');
  const file=await downloaded(page,'#exportFormButton');
  assert.equal(file.name,'equipment-sample.html');
  const html=file.bytes.toString('utf8');
  assert.ok(!html.includes(mainInput),'preview values must not leak into a recipient form');
  const pkg=generatedSchema(html);
  assert.equal(pkg.language,language);
  assert.equal(pkg.form.title,title[language]);
  assert.deepEqual(pkg.form.fields.map(f=>f.id),first);
  return {file,pkg};
}
async function reimport(page,pkg,file) {
  const el=id=>page.locator('#'+id);
  await page.waitForFunction(()=>document.querySelector('#draftStatus').dataset.state==='saved');
  await page.reload();
  await el('draftDialog').waitFor();
  await page.keyboard.press('Escape'); assert.ok(await el('draftDialog').isVisible(),'mandatory draft choice must not disappear on Esc');
  await el('draftContinueButton').click();
  assert.equal((await schemaFor(page)).formId,pkg.form.formId);
  await nav(page,'settings');
  assert.equal(await el('outputFilename').inputValue(),'equipment-sample');
  await el('newFormButton').click();
  await el('appConfirmDialog').waitFor(); await page.keyboard.press('Escape');
  assert.equal((await schemaFor(page)).formId,pkg.form.formId);
  await el('importHtmlInput').setInputFiles(fixture('broken.html','<!doctype html><title>Plain sample</title><p>No form data.</p>','text/html'));
  await page.waitForFunction(()=>document.querySelector('#appToast')?.getAttribute('data-tone')==='warning' || document.querySelector('#appToastMessage')?.textContent.match(/valid|load|read|読み込/i));
  assert.equal((await schemaFor(page)).formVersion,pkg.form.formVersion);
  await el('importHtmlInput').setInputFiles(fixture(file.name,file.bytes,'text/html'));
  await el('appConfirmDialog').waitFor(); await el('appConfirmCancel').click();
  assert.equal((await schemaFor(page)).formVersion,pkg.form.formVersion);
  await el('importHtmlInput').setInputFiles(fixture(file.name,file.bytes,'text/html'));
  await el('appConfirmDialog').waitFor(); await el('appConfirmOk').click();
  const next=await schemaFor(page);
  assert.equal(next.formId,pkg.form.formId);assert.equal(next.formVersion,pkg.form.formVersion+1);
  assert.deepEqual(next.fields.map(f=>[f.id,f.label,f.required]),pkg.form.fields.map(f=>[f.id,f.label,f.required]));
}
async function receive(page,language,pkg,location,snapshotDir) {
  const el=id=>page.locator('#'+id);
  const realId=pkg.form.fields[0].id;
  await page.goto(pathToFileURL(location).href);
  const control=page.locator('#fields [data-field-id="'+realId+'"]');
  await control.waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'),language);
  assert.equal(await el('formTitle').innerText(),title[language]);
  assert.equal(await el('formTitleInput').count(),0,'recipient file contains no Builder controls');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await control.inputValue(),'');
  await page.screenshot({path:path.join(snapshotDir,'recipient-'+language+'.png'),fullPage:true});
  await el('checkButton').click();
  assert.equal(await control.getAttribute('aria-invalid'),'true');
  await page.waitForFunction(id=>document.activeElement?.dataset.fieldId===id,realId);
  await control.fill('Clamp kit');
  await page.locator('#fields [data-field-id="'+pkg.form.fields[1].id+'"]').fill(other);
  await el('checkButton').press('Enter');
  await el('completionView').waitFor();
  await el('completionHistoryButton').click();
  await verifyCount(page,1);
  await el('historySearchInput').fill('no match expected');
  await verifyCount(page,0);
  await el('historySearchInput').fill('shelf 2');
  await verifyCount(page,1);
  await el('historySearchInput').fill('');
  const backup=await downloaded(page,'#backupJsonButton'), data=JSON.parse(backup.bytes);
  assert.equal(data.form.formId,pkg.form.formId);
  assert.equal(data.responses.length,1);
  assert.equal(data.responses[0].values[realId],'Clamp kit');
  assert.ok(!backup.bytes.toString().includes(mainInput),'builder preview never becomes a recipient submission');
  const csv=await downloaded(page,'#exportCsvButton');
  assert.deepEqual(csv.bytes.subarray(0,3),Buffer.from([0xef,0xbb,0xbf]));
  assert.match(csv.bytes.toString(),/\r\n/);
  assert.ok(csv.bytes.toString().includes('"Blue box, shelf 2"'));
  const importBackup=async bytes=>el('restoreFileInput').setInputFiles(fixture('local-backup.json',bytes,'application/json'));
  await importBackup('not-json');
  await el('historyNotice').waitFor();
  assert.ok(await el('restoreDialog').isHidden()); await verifyCount(page,1);
  // Re-import the actual backup; a cancel and an Add of the same response both keep exactly one record.
  await importBackup(backup.bytes); await el('restoreDialog').waitFor(); await el('restoreCancel').click();
  await verifyCount(page,1);
  await importBackup(backup.bytes); await el('restoreDialog').waitFor(); await el('restoreAddButton').click();
  await el('restoreDialog').waitFor({state:'hidden'}); await verifyCount(page,1);
  await importBackup(JSON.stringify({...data,form:{...data.form,formId:'unrelated-synthetic-form'}}));
  await page.waitForFunction(()=>document.querySelector('#historyNotice')?.className.includes('error'));
  assert.ok(await el('restoreDialog').isHidden()); await verifyCount(page,1);
  await el('deleteAllButton').click(); await el('confirmCancel').click(); await verifyCount(page,1);
  await el('deleteAllButton').click(); await el('confirmOk').click(); await verifyCount(page,0);
  await importBackup(backup.bytes); await el('restoreDialog').waitFor(); await el('restoreReplaceButton').click();
  await el('restoreDialog').waitFor({state:'hidden'}); await verifyCount(page,1);
  const roundTrip=JSON.parse((await downloaded(page,'#backupJsonButton')).bytes);
  assert.deepEqual(roundTrip.responses,data.responses);
  await page.reload();await control.waitFor();await el('historyButton').click();await verifyCount(page,1);
  assert.ok(await el('historyList').innerText().then(s=>s.includes('Clamp kit')||s.includes(other)));
  return {backup,response:data.responses[0]};
}
async function exerciseContinuous(page,receiver,directory,formId){
  await nav(page,'settings');
  await page.locator('input[name="inputMode"][value="continuous"]').check();
  await page.locator('#outputFilename').fill('equipment-continuous');
  await page.locator('#outputFilename').press('Tab');
  const output=await downloaded(page,'#exportFormButton');
  const pkg=generatedSchema(output.bytes.toString());
  assert.equal(pkg.form.formId,formId);
  assert.equal(pkg.form.inputMode,'continuous');
  const file=path.join(directory,output.name);await fs.writeFile(file,output.bytes);
  await receiver.goto(pathToFileURL(file).href);
  const value=receiver.locator('#fields [data-field-id="'+pkg.form.fields[0].id+'"]');
  for(const label of ['Small flashlight','Tape measure']){
    await value.fill(label);
    await receiver.locator('#checkButton').click();
    await receiver.locator('#completionView').waitFor();
    await value.waitFor();
    assert.equal(await value.inputValue(),'');
  }
  await receiver.locator('#historyButton').click();
  const backup=JSON.parse((await downloaded(receiver,'#backupJsonButton')).bytes);
  const values=backup.responses.map(r=>r.values[pkg.form.fields[0].id]);
  for(const label of ['Small flashlight','Tape measure'])assert.equal(values.filter(v=>v===label).length,1);
}
async function contextFor(browser,vp,language) {
  return browser.newContext({locale:language,viewport:vp,hasTouch:vp.width<=600,isMobile:vp.width<=600,
    colorScheme:'light',offline:true,reducedMotion:'reduce',acceptDownloads:true});
}
async function run(browser,file,width,language) {
  const height=width===320?568:(width===390?844:900);
  const vp={width,height};
  const variant=file.includes('self-extract')?'self-extract':'readable';
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'local-form-browser-'));
  // Screens are the only retained data; fixture HTML/downloads are temporary.
  const snapshotDir=path.resolve(process.env.FORM_QA_DIR||'test-results/mobile-layout/workflow',variant,language+'-'+width);
  await fs.mkdir(snapshotDir,{recursive:true});
  const ctx=await contextFor(browser,vp,language);
  const separate=await contextFor(browser,vp,language);
  try{
    const page=await ctx.newPage(), events=watch(page);
    await page.goto(pathToFileURL(path.resolve(file)).href);await page.locator('#addFirstFieldButton').waitFor();
    if(await page.locator('html').getAttribute('lang')!==language)await page.locator('#languageButton').click();
    assert.ok(await page.locator('#draftDialog').isHidden(),'no draft in a fresh profile');
    await page.screenshot({path:path.join(snapshotDir,'initial.png')});
    const {file:output,pkg}=await author(page,language,snapshotDir);
    const location=path.join(directory,output.name);await fs.writeFile(location,output.bytes);
    const recipient=await separate.newPage(), recEvents=watch(recipient);
    const response=await receive(recipient,language,pkg,location,snapshotDir);
    if(process.env.FORM_QA_LEGACY_DIR) {
      await fs.mkdir(process.env.FORM_QA_LEGACY_DIR,{recursive:true});
      await fs.writeFile(path.join(process.env.FORM_QA_LEGACY_DIR,'legacy-form.html'),output.bytes);
      await fs.writeFile(path.join(process.env.FORM_QA_LEGACY_DIR,'legacy-backup.json'),response.backup.bytes);
    }
    await reimport(page,pkg,output);
    if(width===390) await exerciseContinuous(page,recipient,directory,pkg.form.formId);
    assert.deepEqual(events,{errors:[],requests:[]});
    assert.deepEqual(recEvents,{errors:[],requests:[]});
    console.log('PASS',file,language,width+'x'+height,'author, picker/drag/keyboard, preview isolation, offline response/CSV/JSON, resume, import');
  } finally {
    await separate.close(); await ctx.close(); await fs.rm(directory,{recursive:true,force:true});
  }
}
(async()=>{
  const browser=await chromium.launch(process.env.LOCAL_FORM_CHROMIUM?{executablePath:process.env.LOCAL_FORM_CHROMIUM}:{});
  try{
    const file=process.argv[2]||'dist/index.html';
    const profiles=process.env.FORM_QA_PROFILE?JSON.parse(process.env.FORM_QA_PROFILE):[[1360,'en'],[320,'ja'],[390,'en']];
    for(const [width,language] of profiles)await run(browser,file,width,language);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
