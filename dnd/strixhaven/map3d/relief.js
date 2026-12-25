import * as T from 'three';

// Small static mouldings on a landmark share a buffer by finish. Retain
// indexed vertices and correct normals even on very thin, non-uniform trims.
const box = new T.BoxGeometry(), gem = new T.OctahedronGeometry(1);
const cylinder = new Map(), up = new T.Vector3(0, 1, 0);
const vector = new T.Vector3(), origin = new T.Vector3(), rotation = new T.Quaternion();
const euler = new T.Euler(), matrix = new T.Matrix4(), normal = new T.Matrix3(), tint = new T.Color();
const pi = Math.PI;
export class Relief {
  constructor(group, name, surface = '', options = {}, shadow = true) {
    this.name = name;
    this.group = group;
    this.shadow = shadow;
    this.material = new T.MeshStandardMaterial({vertexColors:true, roughness:.7, ...options});
    this.material.name = name;
    if (surface) this.material.userData.tex = surface;
    this.positions=[];this.normals=[];this.colors=[];this.uv=[];this.idx=[];
  }
  put(geo, color, x, y, z, w=1, h=1, d=1, rx=0, ry=0, rz=0) {
    const q = rx && rx.isQuaternion ? rx : rotation.setFromEuler(euler.set(rx,ry,rz));
    matrix.compose(origin.set(x,y,z),q,vector.set(w,h,d));
    normal.getNormalMatrix(matrix);
    const offset = this.positions.length/3, a = geo.attributes, index = geo.index;
    tint.set(color);
    for(let i=0;i<a.position.count;i++) {
      vector.fromBufferAttribute(a.position,i).applyMatrix4(matrix);
      this.positions.push(vector.x,vector.y,vector.z);
      vector.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal);
      this.normals.push(vector.x,vector.y,vector.z);
      this.colors.push(tint.r,tint.g,tint.b);
      this.uv.push(a.uv?.getX(i)||0,a.uv?.getY(i)||0);
    }
    for(let i=0,n=index?index.count:a.position.count;i<n;i++)this.idx.push(offset+(index?index.getX(i):i));
  }
  block(c,x,y,z,w,h,d,rx=0,ry=0,rz=0) { this.put(box,c,x,y,z,w,h,d,rx,ry,rz); }
  gem(c,x,y,z,w,h=w,d=w,ry=0) { this.put(gem,c,x,y,z,w,h,d,0,ry); }
  drum(c,x,y,z,r,h,n=12,rx=0,ry=0,rz=0) {
    if(!cylinder.has(n))cylinder.set(n,new T.CylinderGeometry(1,1,1,n));
    this.put(cylinder.get(n),c,x,y,z,r,h,r,rx,ry,rz);
  }
  rod(c,a,b,r,n=6) {
    const dir=vector.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]), h=dir.length();
    if(h<1e-5)return;
    rotation.setFromUnitVectors(up,dir.normalize());
    this.drum(c,(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2,r,h,n,rotation);
  }
  ring(c,x,y,z,r,t,axis='y',sides=24,arc=2*pi) {
    const torus=new T.TorusGeometry(r,t,5,sides,arc);
    this.put(torus,c,x,y,z,1,1,1,axis==='y'?pi/2:0,axis==='x'?pi/2:0);
  }
  mount() {
    if(!this.positions.length)return;
    const geo=new T.BufferGeometry();
    for(const [name,data,n] of [['position',this.positions,3],['normal',this.normals,3],['color',this.colors,3],['uv',this.uv,2]])
      geo.setAttribute(name,new T.Float32BufferAttribute(data,n));
    geo.setIndex(this.idx);
    const mesh=new T.Mesh(geo,this.material);
    mesh.name=this.name;
    mesh.userData.keepSep=true;
    mesh.userData.noShadow=!this.shadow;
    this.group.add(mesh);
    // the working lists are many times the size of the finished shape, and whoever built it often lives on: they go as soon as the building is done
    const n=this.positions.length;setTimeout(()=>{if(this.positions.length===n)for(const k of ['positions','normals','colors','uv','idx'])this[k]=[];});
    return mesh;
  }
}
