// Pack the generator's two pairs of meshes. No build dependency or AO pass in the browser.
// npm install --no-save meshoptimizer@0.23.0
// node pack.cjs [path to the map's models/halls directory]
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { MeshoptEncoder: encoder } = require('meshoptimizer');
const destination = process.argv[2] || '.';
const portraits=['Sentinel','Reader','Herald','Keeper','Scribe','Warden','Plinth'];
const finishes = ['Sandstone','Alabaster','Orichalcum','BlueGlass','Lamplight','RedRock'];
const extension = 'EXT_meshopt_compression';
const align = n => (n+3)&~3;
function pack(name,bridge=false) {
  const names=bridge?portraits:finishes;
  const input = fs.readFileSync(name+'.raw');
  let offset=0, stored=0, raw=0;
  const read = () => { const x=input.readUInt32LE(offset);offset+=4;return x };
  const lamps=Array.from({length:read()},()=>Array.from({length:4},()=>{
    const value=input.readFloatLE(offset);offset+=4;return +value.toFixed(3);
  }));
  const chunks=[], bufferViews=[], accessors=[], primitives=[];
  const materials=(bridge?['Ivory']:names).map((name,i)=>({
    name,pbrMetallicRoughness:{metallicFactor:i===2?.45:0,roughnessFactor:i===2?.34:.86},
    emissiveFactor:i===3?[.008,.07,.56]:i===4?[.54,.17,.02]:[0,0,0]
  }));
  const put=(data,stride,mode)=>{
    const count=data.length/stride;
    const packed=encoder.encodeGltfBuffer(data,count,stride,mode);
    const view={buffer:1,byteOffset:raw,byteLength:data.length,target:mode==='TRIANGLES'?34963:34962,
      extensions:{[extension]:{buffer:0,byteOffset:stored,byteLength:packed.length,byteStride:stride,count,mode}}};
    if(mode==='ATTRIBUTES')view.byteStride=stride;
    chunks.push(packed,Buffer.alloc(align(packed.length)-packed.length));
    stored+=align(packed.length);raw+=align(data.length);
    return bufferViews.push(view)-1;
  };
  for(let material=0;material<names.length;material++){
    const count=read(), ni=read(), stride=20;
    const data=input.subarray(offset,offset+count*stride);offset+=data.length;
    const indices=new Uint32Array(ni);
    for(let i=0;i<ni;i++)indices[i]=read();
    const [remap,vertices]=encoder.reorderMesh(indices,true,true);
    assert.equal(vertices,count);assert.equal(ni%3,0);
    const vb=Buffer.alloc(vertices*stride), min=[32767,32767,32767],max=[-32768,-32768,-32768];
    for(let i=0;i<vertices;i++){
      data.copy(vb,remap[i]*stride,i*stride,(i+1)*stride);
      for(let j=0;j<3;j++){
        const v=data.readInt16LE(i*stride+j*2);
        min[j]=Math.min(v,min[j]);max[j]=Math.max(v,max[j]);
      }
    }
    const bufferView=put(vb,stride,'ATTRIBUTES');
    const attribute=(byteOffset,componentType,type,extra)=>accessors.push({
      bufferView,byteOffset,componentType,type,count,normalized:true,...extra})-1;
    const attributes={POSITION:attribute(0,5122,'VEC3',{min,max}),NORMAL:attribute(8,5120,'VEC3'),
      COLOR_0:attribute(12,5121,'VEC4'),TEXCOORD_0:attribute(16,5123,'VEC2')};
    const short=count<65536;
    const iv=put(Buffer.from((short?Uint16Array.from(indices):indices).buffer),short?2:4,'TRIANGLES');
    primitives.push({attributes,material,indices:accessors.push({
      bufferView:iv,count:ni,componentType:short?5123:5125,type:'SCALAR'})-1});
  }
  assert.equal(offset,input.length);
  const required=['KHR_mesh_quantization',extension];
  const json={asset:{version:'2.0',generator:'Lorehold / Kollema Hall'},extensionsRequired:required,
    extensionsUsed:required,buffers:[{byteLength:stored},{byteLength:raw,extensions:{[extension]:{fallback:true}}}],
    bufferViews,accessors,materials,meshes:[{primitives}],nodes:[{mesh:0,name:'Kollema',scale:Array(3).fill(32767/64)}],
    scenes:[{nodes:[0],extras:{lamps}}],scene:0};
  if(bridge){
    assert.equal(lamps.length,0);
    json.nodes=portraits.map((name,mesh)=>({mesh,name,scale:Array(3).fill(32767/64)}));
    json.meshes=primitives.map(p=>({primitives:[{...p,material:0}]}));
    json.scenes[0]={nodes:portraits.map((_,i)=>i)};
  }
  const str=JSON.stringify(json), bytes=Buffer.from(str.padEnd(align(str.length),' '));
  const glb=Buffer.concat([Buffer.alloc(20),bytes,Buffer.alloc(8),...chunks]);
  [0x46546c67,2,glb.length,bytes.length,0x4e4f534a].forEach((x,i)=>glb.writeUInt32LE(x,i*4));
  glb.writeUInt32LE(stored,20+bytes.length);glb.writeUInt32LE(0x004e4942,24+bytes.length);
  fs.writeFileSync(path.join(destination,name+'.glb'),glb);
  console.log(name,glb.length,'bytes');return lamps;
}
encoder.ready.then(()=>{
  assert.deepEqual(pack('kollema-citadel-lo'),pack('kollema-citadel'));
  pack('effigy-row-lo',true);pack('effigy-row',true);
});
