import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {archive,plotRecord} from '../silver-archive.js';
const source=readFileSync(new URL('../index.php',import.meta.url),'utf8');
const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));
const parts=section('const DATA_HEX =','const panel =')+section('const filled =','const FIELDS =');
const env={archive,plotRecord,role:{gm:true},hexOwner:new Map(),hexKey:(q,r)=>q+','+r};
const {candidates,chooseRecord}=vm.runInNewContext(parts+'\n;({candidates,chooseRecord})',env);
const filter=(name,saved,gm=true)=>{
   const t={thing:{name,campus:'Silverquill',recordHexes:[]}};
   const list=candidates(t);
   const replies=list.map(h=>({success:true,data:{[gm?'gm':'player']:saved[String(h)]||{}}}));
   return String(list[chooseRecord(t,list,replies)]);
};
test('vacated ground edits do not write through to any older named record',()=>{
 for(const cell of ['27,20','28,13','33,15','34,16','23,20','25,17','25,16','34,6','29,11','29,18','30,19','31,19']){
   const [q,r]=cell.split(',').map(Number);
   const [to]=candidates({hex:{q,r}});
   assert.equal(String(to),(q+100)+','+r,cell);
 }
 assert.equal(String(candidates({hex:{q:59,r:59},label:'The Wanderer'})[0]),'59,59');
 assert.equal(String(candidates({hex:{q:26,r:8}})[0]),'26,8');
 assert.equal(String(candidates({hex:{q:3,r:4}})[0]),'3,4');
 assert.equal(archive({campus:'Quandrix',name:'Cold Anchor Stones'}),undefined);
});
test('the gate, its sentry, the newspaper and the two ink landmarks retain separate records',()=>{
 const saved={'27,19':{title:'Vellum Gargoyle Gate'},'26,19':{images:[{filename:'paper.webp'}]},'30,9':{title:'Inkling Hatchery Vats'},'30,10':{images:[{filename:'fountain.webp'}]}};
 for(const gm of [true,false]){
   assert.equal(filter('Vellum Gargoyle Gate',saved,gm),'27,19');
   assert.equal(filter('Vellum Gargoyle',saved,gm),'27,20');
   assert.equal(filter('Strixhaven Star',saved,gm),'26,19');
   assert.equal(filter('Inkling Hatchery Vats',saved,gm),'30,9');
   assert.equal(filter('Damatha Inkfountains',saved,gm),'30,10');
   assert.equal(filter('Damatha Inkfountains',{'30,9':saved['30,9']},gm),'30,10');
 }
});
test('an exact title match wins over another picture in a multi-cell parcel',()=>{
 const saved={'29,10':{notes:'overflow'},'29,11':{title:' Inkwell Lake '}};
 assert.equal(filter('Inkwell Lake',saved),'29,11');
 assert.equal(filter('Ray Promenade',{'30,17':{title:'Ray Promenade'}}),'30,17');
 assert.equal(filter('Dramatorium',{'23,20':{images:[{filename:'stage.webp'}]}}),'23,20');
});
test('location art is scoped to Silverquill and respects the audience of existing uploads',()=>{
 const gallery=section('const HALL_IMG =','function render()');
 function files(name,gm,data){
   const cur={t:{thing:{name,campus:'Silverquill'}},data};
   return Array.from(vm.runInNewContext(gallery+'\nimgList()', {archive,cur,role:{gm},archiveVisible:()=>gm}),x=>x.f);
 }
 const name='Whispertube Tenements',view='silver-whispertube-tenements.webp';
 const art=archive({name,campus:'Silverquill'}).images[0];
 const data={player:{images:[{filename:'public.webp'}]},gm:{images:[{filename:'private.webp'}]}};
 assert.deepEqual(files(name,true,{}),[art,view]);
 assert.deepEqual(files(name,false,{}),[]);
 assert.deepEqual(files(name,true,data),['private.webp','public.webp',view]);
 assert.deepEqual(files(name,false,data),['public.webp']);
 assert.equal(files('Vellum Gargoyle Gate',true,{})[0],'silver-vellum-gargoyle-gate.webp');
});
