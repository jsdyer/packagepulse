import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lookup, history, identify, amount, busiest, search, releaseFile, reader} from '../web/registries/model.mjs';
const now=()=> '2026-01-01T00:00:00Z';
const when='2024-11-01T04:31:09Z';
const previous='2022-10-11T10:32:29Z';

test('package IDs outside presets are accepted and names cannot become paths',()=>{
  assert.deepEqual(identify('php','Vendor/My_Project.v2'),{registry:'php',name:'vendor/my_project.v2'});
  assert.equal(identify('npm','@scope/a').name,'@scope/a');
  assert.equal(identify('nuget','Other.Thing').name,'Other.Thing');
  assert.equal(identify('hex','absinthe_plug').name,'absinthe_plug');
  for(const id of ['__proto__','php','nuget','hex','npm']) assert.throws(()=>identify(id,'../elsewhere'));
});

test('Packagist uses publication dates, retains source fallback explicitly and omits branch pointers',async()=>{
  const p=await lookup('php','test/package',async()=>({package:{name:'test/package',versions:{
    dev:{version:'dev-main',time:when},tag:{version:'v1.0','published-time':when,time:previous},
    pre:{version:'2.0RC1',version_normalized:'2.0.0.0-RC1',time:previous}
  }}}),now);
  assert.deepEqual(p.versions.map(v=>[v.version,v.basis,v.preview,v.publishedAt.slice(0,4)]),
    [['v1.0','publication',false,'2024'],['2.0RC1','source time',true,'2022']]);
  await assert.rejects(lookup('php','other/name',async()=>({package:{name:'test/package'}}),now));
});

test('NuGet follows same-package pages and excludes unlisted and placeholder records',async()=>{
  const links=[];
  const url='https://api.nuget.org/v3/registration5-gz-semver2/sample/page/0.1/3.0.json';
  const leaf=(version,listed=true,published=when)=>({catalogEntry:{id:'Sample',version,published,listed}});
  const root={count:2,items:[{count:1,items:[leaf('1.0')]},{count:3,'@id':url}]};
  const pack=await lookup('nuget','Sample',async path=>{
    links.push(path);
    return links.length===1?root:{items:[leaf('2.0',false),leaf('2.1',true,'1900-01-01T00:00:00Z'),leaf('3.0-beta')]};
  },now);
  assert.equal(links[1],url);
  assert.deepEqual(pack.versions.map(v=>v.version),['1.0','3.0-beta']);
  assert.equal(amount(pack.versions,'days'),1);
  await assert.rejects(lookup('nuget','sample',async()=>({count:2,items:[]})),/Incomplete/);
  root.items[1]['@id']='https://example.com/a.json';
  await assert.rejects(lookup('nuget','sample',async()=>root),/Unexpected/);
});

test('Hex retirements, coverage gaps, per-day counting, preview filters and UTC dates',async()=>{
  const p=await lookup('hex','custom',async()=>({name:'custom',retirements:{'1.2':{}},releases:[
    {version:'1.2',inserted_at:previous},{version:'2.0',inserted_at:when},
    {version:'2.1-rc',inserted_at:'2024-10-31T19:01:00-07:00'}
  ]}),now);
  const q=await lookup('npm','other',async()=>({name:'other',versions:{'1.0':{},'2.0':{}},time:{'1.0':previous,'2.0':when}}),now);
  const years=history([p,q],'all');
  assert.deepEqual(years.map(y=>y.values.map(v=>amount(v,'releases'))),[[null,1],[null,0],[2,1],[0,0],[0,0]]);
  assert.equal(amount(years[2].values[0],'days'),1);
  assert.equal(busiest(years,'days').year,2024);
  const preview=history([p,q],'preview');
  assert.equal(preview[2].values[0].length,1);
  assert.equal(preview[2].values[1].length,0);
  const file=releaseFile([p,q],preview);
  assert.equal(file.split('\r\n').length,2);
  assert.match(file,/2.1-rc/);
  assert.doesNotMatch(file,/retirements/);
});

test('search displays distinct valid identifiers only and honours configurable page size',async()=>{
  for(const [provider,response] of [
    ['hex',[{name:'a'},{name:'a'},{name:'b'}]],
    ['php',{results:[{name:'vendor/a'},{name:'vendor/b'}]}],
    ['nuget',{data:[{id:'a'},{id:'b'}]}],
    ['npm',{objects:[{package:{name:'a'}},{package:{name:'b'}}]}]
  ]) {
    const hits=await search(provider,'two words',4,async url=>{assert.match(url,/two%20words/);return response;});
    assert.equal(hits.length,2);
    assert.equal((await search(provider,'live',1,async()=>response)).length,1);
  }
});

test('multi-page reads enforce a single byte budget and produce no partial totals',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('{"n":2}'));
  const read=reader({maxResponseBytes:13});
  assert.deepEqual(await read('https://example.org'),{n:2});
  await assert.rejects(read('https://example.org'),/size limit/);
});
