'use strict';
// Focused native layout test. Only synthetic data; no clipboard/camera/permission use.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const cfg={"slug": "local-form-builder", "bp": 600, "nav": "#appMobileBottomBar"};
const evidence=path.resolve(process.env.FORM_QA_LAYOUT_DIR||'test-results/mobile-layout');
const config=require(path.resolve('app.config.json'));
async function bounds(locator,width,height,label,vertical=true){const r=await locator.boundingBox();assert.ok(r&&r.x>=-1&&r.x+r.width<=width+1&&(!vertical||(r.y>=-1&&r.y+r.height<=height+1)),label+': bounds '+JSON.stringify(r));}
async function desktopSidePanels(page,label){
 const fields=page.locator('#fieldsPage'),form=page.locator('#formPage'),settings=page.locator('#settingsPage');
 const compare=settings.locator('#compareFormDetails > summary');
 const snapshot=async phase=>{
  const [left,center,right]=await Promise.all([fields.boundingBox(),form.boundingBox(),settings.boundingBox()]);
  assert.ok(left&&center&&right&&left.x+left.width<=center.x+1&&center.x+center.width<=right.x+1,
   label+': side panels still flank the form ('+phase+')');
  assert.ok(Math.abs(left.y-right.y)<=1&&Math.abs(left.y+left.height-right.y-right.height)<=1,
   label+': desktop side panel top and bottom edges align ('+phase+'): '+JSON.stringify({left,right}));
  return right.height;
 };
 await page.waitForFunction(()=>document.querySelector('#draftStatus').dataset.state!=='idle');
 const initialHeight=await snapshot('closed comparison');
 if(page.viewportSize().height<=568){
  const palette=fields.locator('.panel-body'),box=await palette.boundingBox();
  await palette.evaluate(el=>{el.scrollTop=el.scrollHeight;});
  await page.mouse.move(box.x+box.width/2,Math.min(box.y+box.height/2,page.viewportSize().height-10));
  await page.mouse.wheel(0,180);
  await page.waitForFunction(()=>scrollY>0);
  await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
 }
 await compare.click();
 await settings.locator('#compareHtmlButton').waitFor();
 assert.ok(await snapshot('open comparison')>initialHeight,label+': expanded comparison is not clipped inside a fixed desktop height');
 for(const action of [settings.locator('#importHtmlButton'),fields.locator('.palette-group > summary').last()]){
  await action.scrollIntoViewIfNeeded();
  assert.ok(await action.evaluate(element=>{
   const box=element.getBoundingClientRect();
   return element.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
  }),label+': existing Settings or Add Fields action remains reachable');
 }
 await compare.click();
 assert.ok(Math.abs(await snapshot('closed comparison again')-initialHeight)<=1,label+': side panels return to their starting height');
 await page.evaluate(()=>{scrollTo({top:0,behavior:'instant'});document.querySelector('#fieldsPage .panel-body').scrollTop=0;});
}
async function phoneHelpVisibility(page,dialog,language,width,height,label){
 const heading=dialog.locator('[data-i18n="helpMobileTitle"]'),copy=dialog.locator('[data-i18n="helpMobileBody"]');
 const localizedHeading=language==='ja'?'スマートフォン':'Smartphones';
 const accessible=dialog.getByRole('heading',{name:localizedHeading,exact:true});
 const verify=async w=>{
  const mobile=w<=cfg.bp, marker=label+': phone Help at '+w+'px';
  assert.equal(await heading.isVisible(),mobile,marker+' heading');
  assert.equal(await copy.isVisible(),mobile,marker+' body');
  assert.equal(await accessible.count(),Number(mobile),marker+' accessible heading');
  assert.ok(await dialog.isVisible(),marker+' dialog remains open');
  if(mobile){
   assert.equal((await heading.textContent()).trim(),localizedHeading);
   const navLabels=await page.locator(cfg.nav+' [data-mobile-key] span').allTextContents();
   assert.equal(navLabels.length,3);
   const text=await copy.innerText();
   navLabels.forEach(navLabel=>assert.ok(text.includes(navLabel),marker+' identifies '+navLabel));
  }
 };
 await verify(width);
 for(const w of [821,820,cfg.bp+1,cfg.bp,width]){
  await page.setViewportSize({width:w,height});
  await verify(w);
 }
}
async function main(){fs.mkdirSync(evidence,{recursive:true});const browser=await chromium.launch(process.env.LOCAL_FORM_CHROMIUM?{executablePath:process.env.LOCAL_FORM_CHROMIUM}:{});
try{const cases=[];for(const language of ['ja','en'])for(const [width,height]of [[1360,900],[cfg.bp+1,568],[cfg.bp,568],[320,568],[393,252]])cases.push({file:'dist/index.html',language,width,height});cases.push({file:'dist/index.html',language:'en',width:981,height:568},{file:'dist/index.html',language:'ja',width:980,height:568},{file:'dist/index.self-extract.html',language:'en',width:360,height:640},{file:cfg.slug+'.html',language:'ja',width:1360,height:900});
for(const {file,language,width,height}of cases){const context=await browser.newContext({viewport:{width,height},locale:language,reducedMotion:'reduce'}),page=await context.newPage(),errors=[],requests=[],label=`${file} ${language} ${width}x${height}`;
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
try{await page.goto(pathToFileURL(path.resolve(file)).href);await page.locator('#helpButton').waitFor();
await page.waitForFunction(()=>/^\d+\.\d+\.\d+$/.test(document.querySelector('#buildVersion').textContent));
if(await page.locator('html').getAttribute('lang')!==language)await page.locator('#languageButton').click();
assert.equal((await page.locator('[data-i18n="localBadge"]').textContent()).trim(),language==='ja'?'完全ローカル処理':'Fully local processing');if(width>820)await bounds(page.locator('.local-badge'),width,height,label,false);
assert.equal(await page.locator('body > footer').isVisible(),page.viewportSize().width > 820,label+': informational footer');
assert.equal(await page.locator('.app-header #versionBadge,.app-header #footerVersion').count(),0,label+': no version in the header');
assert.equal(await page.locator('#footerVersion').textContent(),'v'+config.version);
const brandMetrics=await page.locator('#brandName').evaluate(e=>({family:getComputedStyle(e).fontFamily,size:getComputedStyle(e).fontSize,clipped:e.scrollWidth>e.clientWidth+1}));
assert.ok(!brandMetrics.clipped,label+': app name is not clipped');
assert.equal(await page.locator('main > .hero,main .app-hero,main > .app-intro,main > .task-intro,.intro h1,.intro h2,.intro h3').count(),0,label+': no separate hero');
const lead=page.locator('.intro [data-i18n="lead"]');
assert.equal(await page.locator('.intro p').count(),1,label+': one plain purpose paragraph');
assert.match(await lead.innerText(),/HTML/);
assert.match(await lead.innerText(),language==='ja'?/オフライン/:/offline/i);
assert.ok(await page.locator('#draftDialog').isHidden(),label+': clean launch need not decide about a draft');
if(height>=568&&width<=cfg.bp) {
 const c=await page.locator('#addFirstFieldButton').boundingBox();
 assert.ok(c&&c.y>=0&&c.y+c.height<=height,label+': first Add field action above the fold');
}
if(width>980){
 await desktopSidePanels(page,label);
 if(file==='dist/index.html'&&width===1360){
  await page.mouse.move(0,0);
  await page.screenshot({path:path.join(evidence,`${language}-desktop-panels.png`),fullPage:true});
 }
}else if(width>cfg.bp){
 const [fields,form,settings]=await Promise.all(['#fieldsPage','#formPage','#settingsPage'].map(selector=>page.locator(selector).boundingBox()));
 assert.ok(fields&&form&&settings&&settings.y>=Math.max(fields.y+fields.height,form.y+form.height)-1,label+': tablet Settings still appears below the pair');
}
const quick=page.locator('#quickAddPanel');
const firstAdd=page.locator('#addFirstFieldButton');
await firstAdd.focus(); await page.keyboard.press('Enter');await quick.waitFor();
assert.equal(await quick.locator('[data-quick-add-type]').count(),14);
await page.keyboard.press('Escape');await quick.waitFor({state:'hidden'});
assert.ok(await firstAdd.evaluate(e=>e===document.activeElement),label+': Escape restores Quick Add focus');
await firstAdd.click();await quick.waitFor();await page.locator('#closeQuickAddButton').click();
await quick.waitFor({state:'hidden'});assert.ok(await firstAdd.evaluate(e=>e===document.activeElement),label+': × restores Quick Add focus');
await firstAdd.click();await page.locator('[data-quick-add-type="text"]').click();
await page.waitForFunction(()=>document.querySelector('#fieldCount').textContent==='1');
assert.equal(await page.locator('#quickAddPanel').isVisible(),false);
if(file==='dist/index.html'&&language==='en'&&width===1360){
 const heights=()=>page.evaluate(()=>['#fieldsPage','#formPage','#settingsPage'].map(id=>document.querySelector(id).getBoundingClientRect().height));
 const [initial,initialCanvas]=await heights();
 for(let count=1;count<15;count++)await page.locator('#fieldPalette [data-add-type="text"]').click();
 assert.equal(await page.locator('#fieldCount').textContent(),'15');
 const [fields,canvas,settings]=await heights();
 assert.ok(canvas>initialCanvas&&canvas>fields,label+': a long form still grows independently');
 assert.ok(Math.abs(fields-initial)<=1&&Math.abs(settings-initial)<=1,label+': a long form does not stretch either side panel');
}
if(cfg.nav){assert.equal(await page.locator(cfg.nav).isVisible(),width<=cfg.bp,label+': functional navigation');if(width<=cfg.bp)await bounds(page.locator(cfg.nav),width,height,label);}
for(const w of [821,820,cfg.bp+1,cfg.bp,width]){await page.setViewportSize({width:w,height});assert.equal(await page.locator('body > footer').isVisible(),page.viewportSize().width > 820,label+': footer resize');}
await page.evaluate(()=>scrollTo({left:0,top:0,behavior:'instant'}));await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+': page width');if(cfg.nav&&width<=cfg.bp)await bounds(page.locator(cfg.nav),width,height,label);
await page.locator('#helpButton').click();
const dialog=page.locator('#helpDialog'),body=dialog.locator('.dialog-body'),details=body.locator(':scope > details.build-details');
await phoneHelpVisibility(page,dialog,language,width,height,label);
if(file==='dist/index.html'&&width===320){
 await dialog.locator('[data-i18n="helpMobileBody"]').scrollIntoViewIfNeeded();
 await page.mouse.move(0,0);
 await page.screenshot({path:path.join(evidence,`${language}-320-phone-help.png`)});
}
assert.ok(await details.evaluate(e=>e===e.parentElement.lastElementChild&&!e.open),label+': Help-tail About, initially collapsed');
const summary=details.locator(':scope > summary');
assert.equal((await summary.innerText()).trim(),language==='ja'?'アプリ情報':'About this app');
await summary.scrollIntoViewIfNeeded();await summary.focus();await page.keyboard.press('Enter');
assert.ok(await dialog.isVisible(),label+': keyboard-generated click does not dismiss Help');
assert.ok(await details.evaluate(e=>e.open),label+': About opens with Enter');
assert.equal((await page.locator('#buildVersion').textContent()).trim(),config.version);
const actual=await page.evaluate(()=>window.StandaloneAssets.manifest.generatedAtUtc);
assert.equal(await page.locator('#builtAt').getAttribute('datetime'),actual);
assert.equal((await page.locator('#builtAt').textContent()).trim(),actual.slice(0,16).replace('T',' ')+' UTC');
assert.match(await details.locator(':scope > dl').innerText(),/MIT License/);
assert.equal(await summary.locator('.about-chevron').count(),1);
const license=details.locator('details.license-details');
const licenseSummary=license.locator('summary');
await licenseSummary.scrollIntoViewIfNeeded();await licenseSummary.focus();await page.keyboard.press('Enter');
assert.ok(await dialog.isVisible());assert.ok(await license.evaluate(e=>e.open));
const licenseText=license.locator('pre');
assert.equal((await licenseText.textContent()).trim(),fs.readFileSync('LICENSE','utf8').replace(/\r\n/g,'\n').trim());
await body.evaluate(e=>{e.scrollTop=e.scrollHeight;});
const last=await licenseText.evaluate(el=>{
 el.scrollIntoView({block:'end'});
 const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let node,last;
 while(node=walker.nextNode())if(node.textContent.trim())last=node;
 const end=last.textContent.trimEnd().length,rng=document.createRange();
 rng.setStart(last,end-1);rng.setEnd(last,end);const r=rng.getBoundingClientRect();
 let top=0,bottom=innerHeight;for(let p=el.parentElement;p;p=p.parentElement)if(/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowY)){const q=p.getBoundingClientRect();top=Math.max(top,q.top);bottom=Math.min(bottom,q.bottom);}
 return {top:r.top,bottom:r.bottom,clipTop:top,clipBottom:bottom};
});
assert.ok(last.top>=last.clipTop-1&&last.bottom<=last.clipBottom+1,label+': final license text reachable '+JSON.stringify(last));
assert.ok(await body.evaluate(e=>e.scrollWidth<=e.clientWidth+1),label+': Help width');
await bounds(page.locator('#helpDialog .dialog-header'),width,height,label);
await licenseSummary.scrollIntoViewIfNeeded();await licenseSummary.focus();await page.keyboard.press('Space');
assert.ok(await dialog.isVisible());assert.ok(await license.evaluate(e=>!e.open));
await body.evaluate(e=>{e.scrollTop=e.scrollHeight;});
if(file==='dist/index.html'&&[1360,320].includes(width)) {
 await page.mouse.move(0,0);await page.screenshot({path:path.join(evidence,`${language}-${width}-about.png`)});
}
const box=await dialog.boundingBox(),point=[[1,1],[width-1,1],[1,height-1],[width-1,height-1]].find(([x,y])=>x<box.x||x>box.x+box.width||y<box.y||y>box.y+box.height);
assert.ok(point,label+': genuine backdrop');
const y=await page.evaluate(()=>scrollY);await page.mouse.move(...point);await page.mouse.wheel(0,400);await page.waitForTimeout(100);
assert.equal(await page.evaluate(()=>scrollY),y,label+': background locked');
await page.mouse.click(...point);await dialog.waitFor({state:'hidden'});
await page.locator('#languageButton').click();
assert.deepEqual(await page.locator('#brandName').evaluate(e=>({family:getComputedStyle(e).fontFamily,size:getComputedStyle(e).fontSize,clipped:e.scrollWidth>e.clientWidth+1})),brandMetrics,label+': same heading metrics across languages');
await page.locator('#languageButton').click();
await page.locator('#helpButton').focus(); await page.keyboard.press('Enter');await dialog.waitFor();
await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
assert.ok(await page.locator('#helpButton').evaluate(e=>e===document.activeElement));
await page.locator('#helpButton').click();await page.locator('#closeHelpButton').click();await dialog.waitFor({state:'hidden'});
assert.deepEqual(errors,[],label+': console errors');assert.deepEqual(requests,[],label+': runtime requests');console.log('PASS '+label);
}catch(e){await page.screenshot({path:path.join(evidence,'failure.png')}).catch(()=>{});throw new Error(label+': '+e.message,{cause:e});}finally{await context.close();}}
}finally{await browser.close();}}
main().catch(e=>{console.error(e);process.exitCode=1;});
