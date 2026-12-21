import test from 'node:test';
import assert from 'node:assert/strict';
import {createAI} from '../lib/ai.js';
import {modelCatalog,textModels} from '../lib/models.js';
import {shortlist,modelControls} from '../public/models.js';

test('catalog keeps text models, distinguishes no status and degrades safely',async()=>{
  const data = [{id:'demo/one',status:'operational'},{id:'demo/two',available:false},
    {id:'demo/three',status:'degraded'},{id:'demo/four'}, {id:'demo/image'}, {id:'bad id'}];
  const models = textModels({data});
  assert.deepEqual(models.map(m=>m.status),['up','down','degraded','unknown']);
  let count=0;
  const catalog = modelCatalog(()=>({apiKey:'test'}),async (url,options)=>{
    assert.equal(url,'https://api.rout.my/v1/models');
    assert.equal(options.redirect,'error');
    if (count++) throw Error();
    return Response.json({data});
  });
  const first = await catalog();
  assert.deepEqual(first.models,models);
  assert.equal(await catalog(),first);
  assert.equal(count,1);
  const offline = await catalog(true);
  assert.equal(offline.failed,true);
  assert.deepEqual(offline.models,models);
  assert.ok(!JSON.stringify(offline).includes('test'));
});

test('three shortlists respect live models and keep the existing selection',()=>{
  const roles = ['gmModel','memoryModel','universalModel'];
  const catalog = {checkedAt:1,models:textModels(roles.flatMap(r=>shortlist(r).map(id=>({id}))))};
  for (const role of roles) {
    const ids = shortlist(role,catalog);
    assert.equal(ids.length,6);
    assert.equal(new Set(ids).size,6);
    assert.ok(ids.every(id=>catalog.models.some(m=>m.id===id)));
  }
  const html = modelControls({gmModel:'test/custom',memoryModel:'demo/old',sameModel:true});
  assert.match(html,/value="test\/custom" selected/);
  assert.match(html,/data-role="memoryModel" hidden disabled/);
  assert.match(html,/data-role="universalModel">/);
  assert.equal(shortlist('gmModel').length,6);
  assert.ok(!shortlist('gmModel').includes('test/custom'));
});

test('explicit probe uses selected ID, no game data, records quota and network errors separately',async()=>{
  let requests = 0;
  const cfg = {apiKey:'fixture',sameModel:true,universalModel:'test/shared'};
  const ai = createAI({getSettings:()=>cfg,fetchImpl:async(url,opts)=>{
    const body = JSON.parse(opts.body);
    assert.equal(body.model,'test/probe');
    assert.equal(body.messages.length,1);
    assert.ok(body.max_completion_tokens<=256);
    requests++;
    if (requests===2) return Response.json({error:{code:'insufficient_quota'}},{status:429});
    if (requests===3) throw Error();
    return Response.json({choices:[{finish_reason:'stop',message:{content:'{"ok":true}'}}]});
  }});
  assert.equal((await ai.checkModel('test/probe')).status,'success');
  await assert.rejects(ai.checkModel('test/probe'),{code:'provider_quota'});
  assert.equal(ai.observations()['test/probe'].status,'provider_quota');
  await assert.rejects(ai.checkModel('test/probe'),{code:'provider_network'});
  assert.equal(ai.observations()['test/probe'].status,'provider_network');
  cfg.apiKey='changed';
  assert.deepEqual(ai.observations(),{});
});
