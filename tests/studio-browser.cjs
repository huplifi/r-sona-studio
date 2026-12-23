/* Run from the repository root with playwright-core and Chromium available.
   The server and all mutable data are private to the test process. */
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const readline = require('node:readline');
const fs = require('node:fs/promises');
const { once } = require('node:events');
const { join } = require('node:path');
const service = spawn(process.env.PYTHON || '.venv/bin/python',['-u','-c',`
from service import app,studio
from pathlib import Path
from tempfile import TemporaryDirectory
import os
with TemporaryDirectory() as tmp:
    path=Path(tmp)
    if os.getenv("NO_ALBUM"): studio.ALBUM=path/'no-album'
    app.APP=app.Application(master_library_root=path/'tones', journal_path=path/'journal.json',
        channel_write_backup_root=path/'backups', effect_asset_root=path/'assets',
        effect_metadata_path=path/'effects.json')
    # No real adapter can be constructed by this test, even accidentally.
    from service.transaction import MockTransport
    import sys, types, copy
    class TestAmp(MockTransport):
        device_identity = "browser-fixture"
        def __init__(self, schema):
            patch = app.preset_tool.tone_to_param_set(app.APP.studio_clean_document(), schema)
            super().__init__(patch)
            self.selection = (0,1)
            self.memories = {i:copy.deepcopy(patch) for i in range(9)}
            # Simulate another preset with live physical knob readings and a
            # model-only delay block. Only A:CH1 has these differences.
            live = app.APP.studio_clean_document()
            live["parameters"]["PATCH%PATCH_KNOB_READONLY"]["PRMID_PATCH_PATCH_KNOB_READONLY_BOOSTER_KNOB"] = 17
            live["parameters"]["PATCH%SOLO_DELAY"]["PRMID_PATCH_SOLO_DELAY_EFFECT_LEVEL"] = 31
            self.param_set = app.preset_tool.tone_to_param_set(live, schema)
            self.memories[1] = copy.deepcopy(self.param_set)
        def write_current_patch(self, param_set, changed_blocks):
            assert all("READONLY" not in b and b != "PATCH%SOLO_DELAY" for b in changed_blocks)
            super().write_current_patch(param_set, changed_blocks)
        def open(self): pass
        def close(self): pass
        def read_current_patch_selection(self): return self.selection
        def select_patch_index(self, index):
            self.selection = (0,index)
            self.param_set = copy.deepcopy(self.memories[index])
            return self.selection
        def write_patch_memory(self,index):
            self.memories[index] = copy.deepcopy(self.param_set)
            return self.select_patch_index(index)
    sys.modules["service.rtmidi_transport"]=types.SimpleNamespace(RtMidiTransport=TestAmp)
    app.Handler.log_message=lambda *args: None
    with app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler) as httpd:
        print(str(httpd.server_port)+"-memory-only")
        try: httpd.serve_forever()
        except KeyboardInterrupt: pass
`],{stdio:['ignore','pipe','inherit']});
(async()=>{
 let browser,url,p;
 try {
 const lines=readline.createInterface({input:service.stdout});
 const [greeting]=await Promise.race([once(lines,'line'),once(service,'exit').then(()=>{throw Error('server failed')})]);
 assert.match(greeting,/^\d+-memory-only$/);const port=greeting.split('-')[0];
 url='http://127.0.0.1:'+port;
 browser=await chromium.launch();
 await require('./tuner-browser.cjs')(browser,url,process.env.SHOTS);
 p=await browser.newPage({viewport:{width:1440,height:940}});
 p.setDefaultTimeout(5000);
 const errors=[];let testingMemory=false;
 p.on('pageerror',err=>errors.push(err.message));
 p.on('response',resp=>{if(resp.status()>=400)errors.push(resp.url()+' '+resp.status())});
 await p.route('**/api/**',r=>{
   if(!testingMemory && r.request().method()==='POST' && /\/(device|preview|write|channel-write)\//.test(r.request().url())){
     errors.push('device access '+r.request().url());return r.abort()
   }
   return r.continue()
 });
 const get=async path=>(await p.request.get(url+'/api/v1/'+path)).json();
 const wait=async(fn,label)=>{for(let i=0;i<60;i++){if(await fn())return;await p.waitForTimeout(90)}throw Error(label||String(fn))};
 const shot=async label=>{if(process.env.SHOTS){await p.mouse.move(1,1);await p.waitForTimeout(250);await p.screenshot({path:join(process.env.SHOTS,label+'.png')})}};
 let frame=p;
 const el=s=>frame.locator(s).first(),click=async s=>el(s).click();
 const visit=async page=>click('.rail-button[data-page="'+page+'"]');
 const ready=async()=>el('#ampModels button:not([disabled])').waitFor();
 // Navigation must never change a tone or require a connected device.
 async function checkNarrowChain(embedded) {
   const before=(await get('workbench')).document;
   await p.setViewportSize({width:962,height:850});
   await visit('chain');
   const track=el('#chain');
   const selected=id=>el('#chain [data-stage="'+id+'"][aria-pressed=true]').waitFor();
   const fullyVisible=()=>track.evaluate(c=>{
     const node=c.querySelector('.is-selected').getBoundingClientRect(),rail=c.getBoundingClientRect();
     return node.left>=rail.left && node.right<=rail.right;
   });
   await selected('booster');
   await el('#chainNext:enabled').waitFor();
   await track.hover();await p.mouse.wheel(0,260);
   await wait(()=>track.evaluate(c=>c.scrollLeft>100),'wheel scrolls chain');
   assert.equal(await track.evaluate(()=>window.scrollY),0);
   await click('#chainNext');await el('#chainNext:disabled').waitFor();
   await click('#chain [data-stage=reverb]');await selected('reverb');assert(await fullyVisible());
   await click('#showActive');assert(!await el('#chainNext').isVisible());
   assert(await fullyVisible());await click('#showActive');assert(await fullyVisible());
   await p.goBack();await selected('booster');assert(await fullyVisible());
   await p.goForward();await selected('reverb');
   await el('#chain [data-stage=reverb]').press('Home');await p.keyboard.press('Enter');await selected('pedal');
   await el('#chain [data-stage=pedal]').press('ArrowRight');await p.keyboard.press('Enter');await selected('booster');
   await click('#algorithmToggle');await el('.algorithm-option.is-selected .option-check').waitFor();
   assert.equal(await frame.locator('#algorithmTray .algorithm-option-mark:empty').count(),0);
   await p.goBack();await el('#algorithmTray').waitFor({state:'hidden'});await selected('booster');
   await click('#viewInEffectsButton');await el('#appearanceDialog[open]').waitFor();
   assert(await el('#chain').isVisible());assert(!await el('#effectsPage').isVisible());
   await el('#effectCustomName').fill('Do not save');
   await p.goBack();await el('#appearanceDialog').waitFor({state:'hidden'});await selected('booster');
   await click('#viewInEffectsButton');assert.equal(await el('#effectCustomName').inputValue(),'');
   await el('#effectCustomName').fill('My boost');await click('[name=effectVisual][value=bolt]');
   await click('#appearanceDialog [data-effects-action=save]');
   await el('#chain [data-stage=booster] [data-effect-symbol=bolt]').waitFor();
   assert.match(await el('#chain [data-stage=booster]').innerText(),/My boost/);
   await click('#viewInEffectsButton');await click('#appearanceDialog [data-effects-action=reset]');
   await el('#appearanceDialog').waitFor({state:'hidden'});
   assert(!await el('#chain [data-stage=booster] [data-effect-symbol=bolt]').isVisible());
   await click('#catalogButton');await el('.effects-catalog-item').waitFor();
   const oldId=await el('.effects-catalog-item.is-selected').getAttribute('data-effect-identity');
   await click('.effects-catalog-item:not(.is-selected)');await p.goBack();
   await wait(async()=>await el('.effects-catalog-item.is-selected').getAttribute('data-effect-identity')===oldId);
   await p.goBack();await selected('booster');
   await p.setViewportSize({width:375,height:760});
   await click('#algorithmToggle');await el('#algorithmTray').waitFor();
   const item=await el('#algorithmTray .algorithm-option').boundingBox();
   assert(item.y>0 && item.y+item.height<710);
   if(embedded){
     await p.locator('[data-go=fretboard]').click();
     await p.locator('[data-go=katana]').click();
   }
   await p.keyboard.press('Escape');
   await el('#algorithmTray').waitFor({state:'hidden'});
   await selected('booster');
   if(embedded)assert.equal(await p.locator('nav [aria-current=page]').getAttribute('data-go'),'katana');
   assert.deepEqual((await get('workbench')).document,before);
   await p.setViewportSize({width:1440,height:940});await visit('work');await ready();
   console.log(embedded?'Studio':'Standalone','wheel, navigation, appearance, picker, mobile and unchanged draft OK');
 }
 const param=async name=>(await get('workbench')).document.parameters['PATCH%AMP']['PRMID_PATCH_AMP_'+name];
 const gain='#ampCoreControls [data-parameter="gain"]';
 await p.goto(url+'/workbench/');await ready();
 assert.equal(await p.locator('html').getAttribute('lang'),'en');
 assert.equal((await get('library/workspace')).count,0);
 assert.equal(await el('#ampModels [aria-pressed=true]').innerText(),'Clean');
 assert.equal(await p.locator('#ampCoreControls button').count(),7);
 assert(await el('[data-channel="CH2"]').isDisabled());
 assert.equal(await el('[data-channel="CH2"]').getAttribute('aria-pressed'),'false');
 await shot('Standalone');await checkNarrowChain(false);
 const lang=async code=>{await el('#soloLanguage').selectOption(code);await wait(async()=>await el('html').getAttribute('lang')===code)};
 await lang('fi');assert.match(await el('button[data-page=work]').innerText(),/Vahvistin/);
 await lang('en');assert.match(await el('button[data-page=work]').innerText(),/Amplifier/);
 for(const n of [0,5,4,3,1,2]){await click('[data-model="'+n+'"]');await wait(async()=>await param('TYPE')===n,'model '+n)}
 await click('#ampVariation');await wait(async()=>await param('PREAMP_VARIATION')===1);
 await click('[data-quick-power=booster]');await wait(async()=>await el('[data-quick-power=booster]').getAttribute('aria-pressed')==='true');

 let box=await el(gain+' svg').boundingBox();
 await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.down();await p.mouse.move(box.x+box.width/2,box.y+box.height/2-16,{steps:10});await p.mouse.up();
 await wait(async()=>await param('GAIN')===35,'dial drag');
 await click('#undoButton');await wait(async()=>await param('GAIN')===25);
 await click('#redoButton');await wait(async()=>await param('GAIN')===35);
 await click(gain);assert.equal(await el('#range-amp-gain').inputValue(),'35');
 await el('#value-amp-gain').fill('37');await el('#value-amp-gain').press('Enter');
 await wait(async()=>await param('GAIN')===37,'value input');
 await click('#fineTune');
 await click('#newTone');assert(!await el('#createDialog').isVisible());
 await p.reload();await ready();assert.equal(await param('GAIN'),37);
 await click('#draftSave');await el('#revisionName').fill('Studio test');await click('#confirmSaveRevision');
 await wait(async()=>await el('#toneName').innerText()==='Studio test','saved tone');
 await p.reload();await ready();assert.equal(await param('TYPE'),2);
 assert.equal(await param('GAIN'),37);assert.equal(await param('PREAMP_VARIATION'),1);
 assert.equal(await el('[data-quick-power=booster]').getAttribute('aria-pressed'),'true');
 console.log('Models, variation, bypass, dial, exact input, undo/redo, draft recovery, local save OK');
 await click('.quick-edit');await el('#chain').waitFor();
 assert.equal(await frame.locator('#chain .stage-node').count(),12);
 await click('[data-chain-power=booster]');await el('[data-chain-power=booster][aria-pressed=false]').waitFor();
 await click('[data-chain-power=booster]');await el('[data-chain-power=booster][aria-pressed=true]').waitFor();
 const stages=()=>frame.locator('#chain .stage-node').evaluateAll(nodes=>nodes.map(node=>node.dataset.stage));
 const stageOrder=await stages();
 const beforeAmp=stageOrder.indexOf('pedal')<stageOrder.indexOf('amp');
 await el('[data-stage=pedal].is-placeable').dragTo(el(beforeAmp?'[data-stage=reverb]':'[data-stage=booster]'));
 await wait(async()=>{const order=await stages();return (order.indexOf('pedal')<order.indexOf('amp'))!==beforeAmp},'move pedal');
 await click('#chain [data-stage=pedal]');
 await el('select[data-placement-key]').selectOption(beforeAmp?'0':'1');
 await wait(async()=>String(await stages())===String(stageOrder),'restore routing via selector');
 await click('#chain [data-stage=booster]');
 await click('#showActive');assert((await frame.locator('#chain .stage-node').count())<12);await click('#showActive');
 const soloRow='.boolean-control:has(input[aria-label="Solo"])';
 const soloFlag=async()=>(await get('workbench')).document.parameters['PATCH%BOOSTER(1)'].PRMID_PATCH_BOOSTER_SOLO_SW;
 const priorSolo=await soloFlag();
 const rowColor=()=>el(soloRow).evaluate(row=>getComputedStyle(row).backgroundColor);
 const previousColor=await rowColor();
 await click(soloRow);await wait(async()=>await soloFlag()!==priorSolo,'Solo click');
 await wait(async()=>await rowColor()!==previousColor,'Solo highlight');
 await el(soloRow+' input').press('Space');
 await wait(async()=>await soloFlag()===priorSolo,'Solo keyboard');
 await click('#showInspector');await el('#inspector').waitFor();await click('#showInspector');
 await click('[data-retained-slot="1"]');await click('#algorithmToggle');
 await click('.algorithm-option[data-algorithm="Muff Fuzz"]');
 await wait(async()=>/Muff Fuzz/.test(await el('#stageTitle').innerText()));
 await click('#stageSwitchWrap');await wait(async()=>await el('#chain [data-stage=booster].is-off').isVisible());
 await click('#undoButton');await wait(async()=>!await el('#chain [data-stage=booster].is-off').isVisible());
 await click('#catalogButton');await el('.effects-catalog-item').waitFor();
 await click('.effects-catalog-item');await el('#effectCustomName').fill('Test boost');
 await click('#effectAccentEnabled');
 await el('.effects-previews .color-swatch').first().waitFor();
 await click('[name=effectVisual][value=bolt]');await click('[data-effects-action=save]');
 await wait(async()=>await el('.effects-catalog-item.is-selected').innerText().then(x=>x.includes('Test boost')));
 assert.equal(await frame.locator('.effects-previews [data-effect-symbol=bolt]').count(),3);
 await shot('Icons');await click('[data-effects-action=reset]');
 await wait(async()=>!await el('.effects-catalog-item.is-selected').innerText().then(x=>x.includes('Test boost')));
 await click('#returnChain');
 await click('button[data-lens=parameters]');await el('#parameterSearch').fill('gain');
 assert((await frame.locator('#parameterTableBody tr').count())>0);
 await click('button[data-lens=tone]');
 await click('#draftSave');await el('#revisionName').fill('Revision 2');await click('#confirmSaveRevision');
 await wait(async()=> (await get('library/workspace')).tones[0].revisionCount>=2,'second version');
 await click('#historyToggle');await click('[data-audition-start]');await el('[data-audition-select=B]').waitFor();
 await click('[data-audition-select=B]');await wait(async()=>await el('[data-audition-select=B]').getAttribute('aria-pressed')==='true');
 await click('[data-audition-finish=discard-session]');await el('[data-audition-start]').waitFor();
 await click('button[data-revision]:not([data-revision=draft])');await click('#makeCopy');await el('#revisionCopy').waitFor({state:'hidden'});
 await wait(async()=>(await get('library/workspace')).count===2);
 console.log('Signal chain, drag & routing, retained slots, algorithm, inspector, effect icon & alias, parameter search, revision, A/B, copy OK');
 await visit('library');await click('#libraryNew');await el('#createName').fill('Sunset');await click('#createConfirm');
 await wait(async()=>await el('#toneName').innerText()==='Sunset','create from library');
 const exportTone=async s=>{const dl=p.waitForEvent('download');await click(s);const file=await dl;return JSON.parse(await fs.readFile(await file.path(),'utf8'))};
 const tsl=await exportTone('#draftExport');assert.equal(tsl.data[0].length,1);
 assert.equal(tsl.name,'Sunset');
 await visit('library');await el('.master-tone-item').waitFor();await el('#librarySearch').fill('Sunset');assert.equal(await frame.locator('.master-tone-item').count(),1);
 const json=await exportTone('[data-library-export=tone-json]');assert.equal(json.toneName,'Sunset');assert.equal(json.parameters['PATCH%AMP'].PRMID_PATCH_AMP_TYPE,1);
 await el('#presetFile').setInputFiles({name:'test.tsl',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(tsl))});
 await click('#presetSave');await el('#presetDialog').waitFor({state:'hidden'});
 await visit('device');await el('#startConnect').waitFor();await shot('Device');
 await click('#settingsButton');await p.keyboard.press('Escape');
 const album=(await get('studio')).albumAvailable;
 await visit('library');assert.equal(await el('#millLibraryTab').isVisible(),album);
 if(album){
   await click('#millLibraryTab');assert.equal(await frame.locator('#millPresets button').count(),5);
   if(process.env.SHOTS)await el('#toast.is-visible').waitFor({state:'hidden',timeout:6000});
   await shot('Mill');await click('[data-preset="Mill Thunder"]');await click('#presetConfirm');
   await wait(async()=>await el('#toneName').innerText()==='Mill Thunder','Mill import');
   assert.equal(await param('GAIN'),35);
   assert.equal((await get('workbench')).persistence,'memory-only');
   await click('#draftSave');await click('#confirmSaveRevision');
   await wait(async()=>(await get('workbench')).persistence==='sqlite','save selected tone explicitly');
 }
 console.log('Creation, filtering, TSL export/import, JSON export, device & display settings, album availability OK');
 await p.goto(url+'/studio/#katana');frame=p.frameLocator('#katana');await ready();await shot('Katana');await checkNarrowChain(true);
 for(const code of ['fi','en']){
  if(await p.locator('#language').isVisible())await p.locator('#language').selectOption(code);
  else {await p.locator('#settings').click();await p.locator('#prefLanguage').selectOption(code);await p.locator('#close').click()}
  await wait(async()=>await el('html').getAttribute('lang')===code);
  for(const [w,h] of [[1440,940],[1184,850],[820,820],[390,844],[320,760]]){
   await p.setViewportSize({width:w,height:h});
   for(const name of ['work','chain','library','device']){
    await visit(name);await p.waitForTimeout(85);
    for(const root of [p,frame])assert(await root.locator('html').evaluate(x=>x.scrollWidth<=x.clientWidth+1),name+' overflow '+w+' '+code);
    if(w===1440&&code==='en'&&name==='chain')await shot('Chain');
   }
  }
 }
 assert.deepEqual(errors,[]);
 console.log('Responsive layouts, EN/FI switching and no device writes OK');
 await p.setViewportSize({width:1440,height:940});
 await visit('work');
 await click('[data-model="4"]');await wait(async()=>await param('TYPE')===4);
 testingMemory=true;
 await click('#ampDeckConnect');
 await el('#appShell[data-online=true][data-view=amp]').waitFor();
 await shot('Live');
 const liveBefore=await get('device/amp-live'), localBefore=(await get('workbench')).document;
 const compare=async(from, viaTop=false)=>{
   const footer=el('#compareButton');
   assert.equal(await footer.getAttribute('aria-pressed'),'false');
   await click(viaTop?'button[data-view=compare]':'#compareButton');
   await el('#compareSources').waitFor();
   assert.equal(await footer.getAttribute('aria-pressed'),'true');
   assert.equal(await el('button[data-view=compare]').getAttribute('aria-pressed'),'true');
   if(process.env.SHOTS)await footer.screenshot({path:join(process.env.SHOTS,'Compare-'+from+'.png')});
   await footer.click();
   assert.equal(await footer.getAttribute('aria-pressed'),'false');
   assert.equal(await el('#appShell').getAttribute('data-view'),from);
   assert.equal(await el('#compareSources').isVisible(),false);
 };
 await compare('amp');
 await click('button[data-view=draft]');
 await compare('draft');
 await compare('draft',true);
 await p.setViewportSize({width:390,height:790});await compare('draft');
 await p.setViewportSize({width:1440,height:940});
 assert.deepEqual((await get('workbench')).document,localBefore);
 assert.equal((await get('device/amp-live')).toneHash,liveBefore.toneHash);
 const verifyPreview=async type=>{
   await wait(async()=> (await get('device/amp-live')).tone.parameters['PATCH%AMP'].PRMID_PATCH_AMP_TYPE===type,'live amp model');
   const live=await get('device/amp-live');
   for(const block of ['PATCH%PATCH_KNOB_READONLY','PATCH%SOLO_DELAY']){
     assert.notDeepEqual(localBefore.parameters[block],liveBefore.tone.parameters[block]);
     assert.deepEqual(live.tone.parameters[block],liveBefore.tone.parameters[block]);
     assert(!live.transaction.changedBlocks.includes(block));
     assert.deepEqual((await get('workbench')).document.parameters[block],localBefore.parameters[block]);
   }
 };
 await click('#previewButton');await el('#restorePreviewButton').waitFor();
 await verifyPreview(4);
 await click('[data-model="3"]');await verifyPreview(3);
 await click('#undoButton');await verifyPreview(4);
 await click('#restorePreviewButton');await wait(async()=>await el('#previewButton').isEnabled());
 assert.equal((await get('device/amp-live')).toneHash,liveBefore.toneHash);
 assert.deepEqual((await get('workbench')).document,localBefore);
 console.log('Footer Compare toggle + return, excluded blocks in Preview + update + undo + restore OK');
 // Trials stay in RAM. The only durable actions here are explicit saves.
 if (album) {
   const offer = async name => {
     if (!await el('#millLibraryTab').isVisible()) await visit('library');
     await click('#millLibraryTab');await click('[data-preset="'+name+'"]');
     await el('#presetChoice:enabled').waitFor();
     assert.equal(await frame.locator('#presetChoice option').count(),5);
     assert.equal(await el('#presetChoice option:checked').innerText(),name);
   };
   const listen = async () => {
     const name=await el('#presetChoice option:checked').innerText();
     await click('#presetConfirm');
     await wait(async()=>await el('#presetPlaying').innerText()===name && await el('#presetChoice').isEnabled(),'listen in chooser');
     assert(await el('#presetDialog').isVisible());
     assert.equal(await el('#presetConfirm').innerText(),'Now playing');
     assert(await el('#presetConfirm').isDisabled());
   };
   const done = async () => {await click('#presetCancel');await el('#presetDialog').waitFor({state:'hidden'})};
   const count = async()=> (await get('library/workspace')).count;
   const before=await count();
   const baseHash=(await get('device/amp-live')).toneHash;
   await offer('Mill Melt');await listen();
   await el('#restorePreviewButton').waitFor();
   const first=(await get('device/session')).transaction;
   assert.equal(first.state,'active');
   assert.equal((await get('workbench')).persistence,'memory-only');
   await el('#presetChoice').selectOption({label:'Mill Thunder'});
   assert(await el('#presetLive').isVisible());
   assert.equal(await el('#presetPlaying').innerText(),'Mill Melt');
   assert.equal(await frame.locator('#presetVersion option').count(),2);
   assert.equal(await el('#presetVersion').inputValue(),'');
   assert.equal(await el('#presetConfirm').innerText(),'Switch preview');
   const sheet=async tag=>{if(process.env.SHOTS)await el('#presetDialog').screenshot({path:join(process.env.SHOTS,'Chooser-'+tag+'.png')})};
   await sheet('en');
   await p.setViewportSize({width:365,height:680});await sheet('narrow');
   assert(await el('#presetDialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
   await p.mouse.click(3,50);await el('#presetDialog').waitFor({state:'hidden'});
   assert.equal((await get('device/session')).transaction.transactionId,first.transactionId);
   assert.equal((await get('workbench')).document.toneName,'Mill Melt');
   await p.setViewportSize({width:1440,height:940});
   await p.locator('#language').selectOption('fi');
   await wait(async()=>await el('html').getAttribute('lang')==='fi');
   await offer('Mill Thunder');
   await wait(async()=>await el('#presetConfirm').innerText()==='Vaihda esikuuntelua');
   assert.equal(await el('#presetKeep').innerText(),'Jätä soimaan');
   assert.equal(await el('#presetVersion option:checked').innerText(),'Alkuperäinen soundi');
   await p.setViewportSize({width:320,height:680});await sheet('fi');
   assert(await el('#presetDialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
   await p.keyboard.press('Escape');await el('#presetDialog').waitFor({state:'hidden'});
   assert.equal((await get('device/session')).transaction.transactionId,first.transactionId);
   await p.setViewportSize({width:1440,height:940});
   await p.locator('#language').selectOption('en');
   await wait(async()=>await el('html').getAttribute('lang')==='en');
   await offer('Mill Thunder');await listen();
   await el('#presetChoice').selectOption({label:'Mill Oak'});await listen();
   assert.equal((await get('device/session')).transaction.transactionId,first.transactionId);
   assert.equal((await get('device/amp-live')).tone.toneName,'Mill Oak');
   assert.equal(await count(),before);
   await el('#presetChoice').selectOption({label:'Millstone'});await click('#presetRestore');await el('#presetLive').waitFor({state:'hidden'});
   assert.equal((await get('device/amp-live')).toneHash,baseHash);
   assert.equal(await el('#presetChoice option:checked').innerText(),'Millstone');
   await listen();await el('#restorePreviewButton').waitFor();
   const keepHash=(await get('device/amp-live')).toneHash;
   await el('#presetChoice').selectOption({label:'Mill Oak'});await click('#presetKeep');await el('#presetLive').waitFor({state:'hidden'});
   assert.equal((await get('device/amp-live')).toneHash,keepHash);
   assert.equal(await count(),before);
   await click('#presetOffline');await el('#presetDialog').waitFor({state:'hidden'});
   assert.equal((await get('device/amp-live')).toneHash,keepHash);
   await click('[data-model="4"]');await wait(async()=>await param('TYPE')===4);
   await offer('Mill Melt');assert(await el('#presetConfirm').isDisabled());
   await click('#presetDiscard');await listen();await done();await el('#restorePreviewButton').waitFor();
   await click('#draftSave');await el('#revisionName').fill('Saved trial');await click('#confirmSaveRevision');
   await wait(async()=>await count()===before+1,'save trial');
   assert.equal((await get('device/session')).transaction.state,'active');
   await click('#restorePreviewButton');await wait(async()=>await el('#previewButton').isEnabled());
   assert.equal((await get('device/amp-live')).toneHash,keepHash);
   await offer('Mill Thunder');await el('#presetVersion').selectOption({index:1});
   await listen();
   assert.equal((await get('workbench')).persistence,'memory-only');
   assert.deepEqual((await get('workbench')).document,localBefore);
   await click('#presetRestore');await el('#presetLive').waitFor({state:'hidden'});
   assert.equal((await get('device/amp-live')).toneHash,keepHash);
   await click('#presetOffline');await el('#presetDialog').waitFor({state:'hidden'});
   assert.equal((await get('workbench')).persistence,'sqlite');
   assert.equal((await get('workbench')).document.toneName,'Mill Thunder');
   assert.equal(await count(),before+1);
   console.log('Temporary trials, backdrop cancel, preview swap, restore, keep, offline, discard, explicit save, reopen saved version OK');
 }
 await click('button[data-bank=B]');await el('button[data-bank=B][aria-pressed=true]').waitFor();
 await click('button[data-channel=CH4]');await el('button[data-channel=CH4][aria-pressed=true]').waitFor();
 assert.equal(await el('#ampLocationLabel').textContent(),'B:CH4');
 await click('button[data-view=compare]');await el('#compareSources').waitFor();
 await click('button[data-view=draft]');
 await click('#previewButton');await el('#restorePreviewButton').waitFor();
 assert(await el('button[data-channel=CH2]').isDisabled());
 await click('#restorePreviewButton');await el('#previewButton').waitFor();
 await wait(async()=>await el('#previewButton').isEnabled());
 await click('#previewButton');await click('#usePreviewButton');
 await el('#writeButton').waitFor();await click('#writeButton');
 await el('#writeConfirmation').fill('WRITE A:CH1');assert(await el('#confirmWrite').isDisabled());
 await el('#writeConfirmation').fill('WRITE B:CH4');await click('#confirmWrite');
 await el('#writeDialog').waitFor({state:'hidden'});
 const history=await get('device/channel-write-history');
 assert.equal(history.entries.length,1);
 await visit('device');await el('#deviceDisconnect').waitFor();await shot('Memory');
 await click('#deviceDisconnect');await wait(async()=>!((await get('device/session')).transport.connected));
 assert.deepEqual(errors,[]);
 console.log('In-memory TestAmp only: live read, channel, compare, preview, restore, apply, write confirmation, backup, readback & disconnect OK');
 testingMemory=false;
 await p.goto(url+'/studio/');
 if(album){
   frame=p.frameLocator('#practice');
   await el('.tab').waitFor();
   await p.locator('#tuning').click();
   await el('#dialogTune').selectOption('1');await click('#done');
   await el('#practice').selectOption('2');
   await wait(async()=>Math.abs(Number(await el('#pos').inputValue())-15.85)<0.02,'bend start');
   await shot('Practice');
   await click('#neck');frame=p.frameLocator('#fretboard');
   await el('#practice-notes').waitFor();
   const notes=await el('#practice-notes').innerText();
   assert.match(notes,/16[.]82.*C4.*E♭4/);
   await shot('Next');
   await click('[data-mode=Chords]');await click('[data-voicing-size=power]');
   assert.match(await el('.voicing-token strong').innerText(),/^0 2 0/);
   await shot('Chords');
   await el('#theme-select').selectOption('light');await click('[data-mode=Intervals]');await shot('Intervals');
   await el('#theme-select').selectOption('dark');
   await p.locator('#language').selectOption('fi');
   await wait(async()=>await el('html').getAttribute('lang')==='fi');
   await p.locator('button[data-go=practice]').click();frame=p.frameLocator('#practice');
   assert.equal(await el('#practice').inputValue(),'2');
   assert(Math.abs(Number(await el('#pos').inputValue())-15.85)<0.02);
   await click('#amp');frame=p.frameLocator('#katana');
   await el('#presetDialog').waitFor();await click('#presetCancel');
   await p.reload();assert.equal(await p.locator('html').getAttribute('lang'),'fi');
   await p.locator('#language').selectOption('en');await ready();
   console.log('Practice → bend → Fretboard → C5 → Intervals → Practice → Katana, tuning, position and language retention OK');
   await p.waitForLoadState('networkidle');assert.deepEqual(errors,[]);
   // Narrow-screen practice, including the hand-off to a different instrument.
   const nav=async k=>{
     await p.locator('[data-go='+k+']').click();
     frame=p.frameLocator('#'+k);
     await p.locator('iframe#'+k+'[aria-hidden=false]').waitFor()
   };
   const fits=async label=>{
     for(const doc of [p,frame])assert(await doc.locator('html').evaluate(x=>x.scrollWidth<=x.clientWidth+1),label+' overflow');
   };
   await p.setViewportSize({width:375,height:760});
   await nav('practice');await el('.tab').waitFor();
   await click('#customise');
   await el('#tuning[open]').waitFor();
   await wait(()=>p.evaluate(()=>history.state?.tuner));
   await p.goBack();await el('#tuning').waitFor({state:'hidden'});
   await p.goForward();await el('#tuning[open]').waitFor();
   await p.keyboard.press('Escape');await wait(()=>p.evaluate(()=>!history.state?.tuner));
   await el('#tune').selectOption('1');await el('#mode').selectOption('all');
   const allRowsAt=expected=>frame.locator('.score').evaluateAll((rows,where)=>
     rows.length===3&&rows.every(row=>where==='start'?row.scrollLeft===0:row.scrollLeft>100&&Math.abs(rows[0].scrollLeft-row.scrollLeft)<2),expected);
   await click('.bars button:nth-child(2)');await wait(()=>allRowsAt('end'),'all parts pan together');
   await el('.score[data-pan]').press('Home');await wait(()=>allRowsAt('start'),'keyboard returns to first bar');
   await el('.score[data-pan]').hover();await p.mouse.wheel(0,200);await wait(()=>allRowsAt('end'),'wheel pans the score');
   await click('#compact');await click('#leaveFocus');await el('#compact[aria-pressed=false]').waitFor();
   await el('#practice').selectOption('2');
   await fits('practice');await shot('Bend-mobile');
   await click('#neck');frame=p.frameLocator('#fretboard');
   await el('#practice-notes').waitFor();
   await click('[data-mode=Chords]');await el('#chord-strip').waitFor();
   await click('[data-voicing-size=power]');await fits('chords');
   await el('#board-strip').hover();await p.mouse.wheel(0,220);
   await wait(()=>el('#board-strip').evaluate(e=>e.scrollLeft>80),'wheel pans the neck');
   await nav('practice');await p.locator('[data-practice=riff-lab]').click();
   frame=p.frameLocator('#fretboard');
   await el('#generated-tab [data-step="0"]').waitFor();
   assert.equal(await p.locator('[data-go=practice]').getAttribute('aria-current'),'page');
   assert.equal(await frame.locator('.score-strings span').count(),6);
   const phrase=()=>el('#generated-tab').evaluate(x=>Array.from(x.querySelectorAll('button'),b=>b.getAttribute('aria-label')));
   const starting=await phrase();
   await click('#new-riff');await click('#undo-riff');
   assert.deepEqual(await phrase(),starting);
   await el('#palm-slider').press('End');
   assert((await phrase()).filter(s=>s.includes('string')).every(s=>s.includes('palm mute')));
   await click('#undo-riff');assert.deepEqual(await phrase(),starting);
   await click('#make-uglier');await click('#undo-riff');
   assert.deepEqual(await phrase(),starting);
   await el('#instrument-select').selectOption('fuzz');
   await click('#save-riff');
   await el('#instrument-select').selectOption('bass');
   await el('#jump-saved:enabled').waitFor();await click('#jump-saved');await click('[data-load-riff]');
   assert.deepEqual(await phrase(),starting);
   assert.equal(await el('#instrument-select').inputValue(),'fuzz');
   await fits('riff lab');await shot('Riff-mobile');
   await click('#generated-tab [data-step="4"]');
   await el('[data-step="4"]').press('Shift+ArrowRight');
   assert.equal(await el('#loop-start').inputValue(),'5');
   assert.equal(await el('#loop-end').inputValue(),'6');
   assert.equal(await frame.locator('#generated-tab .in-loop').count(),2);
   await click('#loop-bar');assert.equal(await el('#loop-toggle').getAttribute('aria-pressed'),'false');
   await click('#loop-bar');assert.equal(await el('#loop-end').inputValue(),'16');
   assert.equal(await frame.locator('#generated-tab .in-loop').count(),16);
   await click('#play-riff');
   await el('#play-riff[aria-pressed=true]').waitFor();
   await wait(async()=>Number(await el('#generated-tab [aria-current=step]').getAttribute('data-step'))>1,'audio clock advances tab');
   await el('#practice-tempo').fill('116');
   await el('#instrument-select').selectOption('clean');
   await el('#play-riff[aria-pressed=true]').waitFor();
   await wait(()=>el('#generated-tab').evaluate(x=>x.scrollLeft>0),'score follows playback');
   await p.locator('[data-practice=translator]').click();await click('#translate-tab');
   assert.equal(await el('#play-riff').getAttribute('aria-pressed'),'false');
   assert((await el('#tab-output').inputValue()).includes('|'));
   await fits('converter');await shot('Converter-mobile');
   await p.goBack();await el('.app-shell[data-view=riff-lab]').waitFor();
   await p.goBack();await p.locator('#practice[aria-hidden=false]').waitFor();
   await p.goBack();await el('.app-shell[data-view=fretboard] [data-mode=Chords][aria-pressed=true]').waitFor();
   await p.goForward();await p.locator('#practice[aria-hidden=false]').waitFor();
   await p.goForward();await el('.app-shell[data-view=riff-lab]').waitFor();
   assert.deepEqual(await phrase(),starting);
   await p.goBack();await p.locator('#practice[aria-hidden=false]').waitFor();
   await p.goBack();await el('.app-shell[data-view=fretboard]').waitFor();
   await click('.tuning-summary');await el('#string-count-select').selectOption('4');
   await wait(async()=>await p.locator('#tuningNotes').textContent()==='E A D G','four strings');
   await nav('practice');assert.equal(await el('#practice').inputValue(),'2');
   assert.equal(await p.locator('#tuningNotes').textContent(),'C F C F A C');
   await el('#tune').selectOption('4');await nav('fretboard');
   assert.equal(await el('#string-count-select').inputValue(),'4');
   if(!await el('#tuning-select').isVisible())await click('.tuning-summary');
   await el('#tuning-select').selectOption('Drop C');
   await wait(async()=>await p.locator('#tuningNotes').textContent()==='C G C F A D','same six-string tuning shared again');
   await el('#tuning-select').selectOption('Csus4(add9)');
   await wait(async()=>await p.locator('#tuningNotes').textContent()==='C F C G C D','Csus4(add9) in Studio');
   await nav('practice');
   await wait(async()=>await el('#tune option:checked').innerText()==='C F C G C D','CFCGCD in Practice');
   await el('#tune').selectOption('1');await nav('fretboard');
   await wait(async()=>await el('#tuning-select').inputValue()==='Open F/C','practice retunes six strings');
   await p.setViewportSize({width:844,height:390});
   await p.locator('#settings').click();await p.locator('#prefLanguage').selectOption('fi');
   await p.locator('#stopService').click();await p.locator('#cancelStop').click();
   assert(await p.locator('#close').evaluate(b=>b.getBoundingClientRect().top>0));
   await p.goBack();await p.locator('#prefs').waitFor({state:'hidden'});
   await el('[data-mode=Chords][aria-pressed=true]').waitFor();
   await p.setViewportSize({width:320,height:710});
   await p.locator('#settings').click();await p.locator('#prefLanguage').selectOption('en');
   await p.keyboard.press('Escape');await p.locator('#prefs').waitFor({state:'hidden'});
   await wait(async()=>await el('html').getAttribute('lang')==='en');
   await fits('320px fretboard and shell');
   await p.locator('#settings').click();await p.locator('#goAmp').click();
   await p.frameLocator('#katana').locator('#devicePage').waitFor();
   await p.goBack();await p.locator('#fretboard[aria-hidden=false]').waitFor();
   await el('[data-mode=Chords][aria-pressed=true]').waitFor();
   assert(!await p.locator('#prefs').isVisible());
   // A paused WAV can keep a media range request open. Assert actual playback
   // readiness and position instead of waiting for that request to finish.
   const audio=p.frameLocator('#practice').locator('#audio');
   await wait(()=>audio.evaluate(a=>a.paused&&!a.error&&a.readyState>=2&&Math.abs(a.currentTime-15.85)<0.02),'bend remains ready after navigation');
   console.log('Narrow score sync, shortcuts, tuning isolation, saved riffs, conversion, Back/Forward, landscape settings OK');

 } else {
   frame=p.frameLocator('#fretboard');
   await el('[data-mode=Chords]').waitFor();assert.equal(await p.locator('nav [aria-current=page]').getAttribute('data-go'),'fretboard');
   await p.locator('[data-go=practice]').click();
   await el('#generated-tab [data-step="0"]').waitFor();
   assert.equal(await p.locator('[data-practice=practice]').isVisible(),false);
   await p.locator('[data-practice=translator]').click();await click('#translate-tab');
   assert((await el('#tab-output').inputValue()).includes('|'));
   await p.locator('[data-go=katana]').click();frame=p.frameLocator('#katana');await ready();
   await p.waitForLoadState('networkidle');
   console.log('Default Fretboard, Riff Lab, Converter and Katana without private media OK');
 }
 assert.deepEqual(errors,[]);
 } catch(e) {
  if(p){console.error(await p.evaluate(()=>document.querySelector('#toast')?.innerText));console.error((await p.locator('body').innerText()).slice(0,1100));if(process.env.SHOTS)await p.screenshot({path:join(process.env.SHOTS,'failure.png')})}
  throw e;
 } finally {
  await browser?.close();
  if (url) await fetch(url+'/api/v1/studio/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"confirm":"stop"}'}).catch(()=>{});
  if(service.exitCode===null){
    const killer=setTimeout(()=>service.kill('SIGINT'),1200);
    await once(service,'exit');clearTimeout(killer)
  }
 }
})().catch(err=>{console.error(err);process.exitCode=1});
