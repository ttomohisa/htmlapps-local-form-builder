'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(process.env.REVIEW_APP_SOURCE||process.env.FORM_BUILDER_HTML||process.env.APP_HTML||path.join(__dirname,'../src/index.template.html'),'utf8');
test('hide only the informational page footer at the existing phone breakpoint',()=>{assert.ok(html.includes('@media (max-width: 600px) { body > footer { display: none; } }'));assert.match(html,/localBadge\s*:\s*'Fully local processing'/);});
test('shared About disclosure is last in Help and contains the version, license and build time',()=>{
  const help=html.match(/<dialog id="helpDialog"[^]*?<\/dialog>/)[0];
  assert.match(help,/<details data-bk-about class="build-details">[^]*?<\/details>\s*(?:<!--\s*APP:HELP:END\s*-->\s*)?<\/div>\s*<\/dialog>$/);
  for(const id of ['buildVersion','builtAt']){
    assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
    assert.ok(help.includes('id="'+id+'"'));
  }
  assert.match(help,/<time id="builtAt"/);
  assert.match(help,/class="license-details"/);
  assert.match(help,/MIT License/);
  assert.doesNotMatch(html,/id="(?:versionBadge|dependencyCount)"/);
});
test('keyboard activation inside Help is not mistaken for backdrop click',()=>{assert.match(html,/helpDialog\.addEventListener\('click',\s*event\s*=>\s*\{\s*if\s*\(event\.target\s*!==\s*helpDialog\)\s*return;/);});
