import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

function model(id){
  const data=readFileSync(new URL('../models/halls/'+id+'.glb',import.meta.url));
  assert.equal(data.readUInt32LE(0),0x46546c67);
  assert.equal(data.readUInt32LE(4),2);
  assert.equal(data.readUInt32LE(8),data.length);
  const doc=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
  assert.ok(doc.extensionsRequired.includes('EXT_meshopt_compression'));
  for(const n of doc.nodes)assert.deepEqual(n.scale,Array(3).fill(32767/64));
  return doc;
}

test('Kollema keeps the same gate, globe and beacon lights at both distances',()=>{
  const near=model('kollema-citadel'),far=model('kollema-citadel-lo');
  const lights=near.scenes[0].extras.lamps;
  assert.deepEqual(far.scenes[0].extras.lamps,lights);
  for(const sign of [-1,1]){
    assert.ok(lights.some(([x,y,z,r])=>Math.abs(x-37.6*sign)<.1&&y>39&&y<42&&z>29&&r>0));
  }
  assert.ok(lights.some(([,y,,r])=>y>375&&r<0));
  for(const doc of [near,far]){
    const names=doc.meshes[0].primitives.map(p=>doc.materials[p.material].name);
    assert.ok(names.includes('BlueGlass')&&names.includes('Lamplight'));
  }
});

test('The two Effigy Row models have matching poses and sit on the plinth',()=>{
  const near=model('effigy-row'),far=model('effigy-row-lo');
  function shapes(doc){
    return Object.fromEntries(doc.nodes.map(n=>{
      const [p]=doc.meshes[n.mesh].primitives;
      const {min,max}=doc.accessors[p.attributes.POSITION];
      return [n.name,{min:min.map(v=>v/64),max:max.map(v=>v/64),count:doc.accessors[p.indices].count}];
    }));
  }
  const a=shapes(near),b=shapes(far);
  const names=['Sentinel','Reader','Herald','Keeper','Scribe','Warden','Plinth'];
  for(const models of [a,b]){
    assert.deepEqual(Object.keys(models),names);
    assert.equal(models.Plinth.min[1],0);
    for(const name of names.slice(0,-1)){
      const overlap=models.Plinth.max[1]-models[name].min[1];
      assert.ok(overlap>=0&&overlap<1,name+' foot contact');
    }
  }
  for(const name of names){
    assert.ok(b[name].count<a[name].count/3,name+' has a smaller distant mesh');
    for(const edge of ['min','max']) for(let i=0;i<3;i++)
      assert.ok(Math.abs(a[name][edge][i]-b[name][edge][i])<1,name+' silhouette');
  }
});
