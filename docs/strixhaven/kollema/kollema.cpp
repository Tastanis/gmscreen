// Kollema Hall | offsets from the western end of Effigy Row in map units.
// +Z faces out of the mountain. Y=0 is the top surface of the bridge.
// Build with c++ -O2 -std=c++17 -o kollema kollema.cpp
// Run ./kollema and then node pack.cjs (meshoptimizer 0.23).
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <fstream>
#include <map>
#include <string>
#include <vector>
using namespace std;

namespace {
constexpr double pi = 3.141592653589793, tau = 2*pi;
bool detail;
double tauStep(int i,int n) { return tau*i/n; }
double saturate(double x) {return clamp(x,0.,1.);}
struct V {
    double x,y,z;
    V operator+(V v) const {return {x+v.x,y+v.y,z+v.z};}
    V operator-(V v) const {return {x-v.x,y-v.y,z-v.z};}
    V operator*(double s) const {return {x*s,y*s,z*s};}
    double dot(V v) const {return x*v.x+y*v.y+z*v.z;}
    V cross(V v) const {return {y*v.z-z*v.y,z*v.x-x*v.z,x*v.y-y*v.x};}
    double sq() const {return dot(*this);}
    V unit() const {return *this*(1./sqrt(max(1.e-20,sq())));}
    double axis(int i) const {return i==0?x:(i==1?y:z);}
};
constexpr V X{1,0,0},Y{0,1,0},Z{0,0,1};
V ring(double a) { return {sin(a),0,cos(a)}; }
V dial(double a) { return {cos(a),sin(a),0}; }
V mix(V a,V b,double t) {return a+(b-a)*t;}
struct Frame {
    V org={};
    double a=0, scale=1;
    V rot(V p) const {return {p.x*cos(a)+p.z*sin(a),p.y,p.z*cos(a)-p.x*sin(a)};}
    V at(V p) const {return org+rot(p)*scale;}
};
Frame world;
struct Local {
    Frame parent;
    Local(V org,double angle=0,double scale=1):parent(world) {
        world={parent.at(org),parent.a+angle,parent.scale*scale};
    }
    ~Local() {world=parent;}
};
struct Random {
    uint32_t state;
    double operator()(){state=state*1664525u+1013904223u;return double(state>>8)/16777216.;}
};
enum Finish {ashlar, carved, bronze, sapphire, fire, crag};
struct Paint {uint32_t color; Finish type;};
constexpr Paint stone{0xcd9f71,ashlar}, base{0x98603d,ashlar}, warm{0xbc8150,ashlar},
    pale{0xf1d7a3,carved}, buff{0xe0b782,carved}, ochre{0xae7044,carved},
    deep{0x4a2825,carved},
    brass{0xe2a032,bronze}, gold{0xffcf69,bronze}, gilt{0xb67433,bronze},
    slate{0x365264,bronze}, patina{0x548687,bronze}, oxblood{0x8b2022,carved},
    blue{0x236dff,sapphire}, ice{0x87eaff,sapphire}, azure{0x1236c6,sapphire},
    amber{0xffac32,fire}, sun{0xffdc75,fire}, rock{0xbc8254,crag};
Paint tint(Paint c,double k) {
    uint32_t val=0;
    for(int i:{0,8,16})val|=uint32_t(clamp(round(((c.color>>i)&255)*k),0.,255.))<<i;
    return {val,c.type};
}

struct Face {V a,b,c,n; Paint mat; int pane; int curve=-1;};
vector<array<V,3>> sculptNormals;
struct Pane {V p,right;double height;};
vector<Pane> panels;
int currentPane=-1;
vector<Face> faces;
struct Glow {V p;double r;bool warm;};
vector<Glow> sources,stars;
void lamp(V p,double r,bool hot=false,bool halo=true) {
    Glow g{world.at(p),world.scale*r,hot};
    sources.push_back(g);if(halo)stars.push_back(g);
}
void tri(V a,V b,V c,Paint m) {
    V n=(b-a).cross(c-a); if(n.sq()<1.e-12)return;
    faces.push_back({world.at(a),world.at(b),world.at(c),world.rot(n.unit()),m,(m.type==sapphire||m.type==fire)?currentPane:-1});
}
void quad(V a,V b,V c,V d,Paint m) {tri(a,b,c,m);tri(a,c,d,m);}
void panel(V center,V w,V h,Paint m) {
    V x=w*.5,y=h*.5;
    quad(center-x-y,center+x-y,center+x+y,center-x+y,m);
}
void block(V p,V x,V y,V z,Paint m) {
    panel(p+z*.5,x,y,m); panel(p-z*.5,y,x,m);
    panel(p+x*.5,y,z,m); panel(p-x*.5,z,y,m);
    panel(p+y*.5,z,x,m); panel(p-y*.5,x,z,m);
}
void box(double x,double y,double z,double w,double h,double d,Paint m) {
    block({x,y,z},X*w,Y*h,Z*d,m);
}
// A lintel following a slope in elevation.
void bar(V a,V b,double w,double depth,Paint m) {
    V u=b-a;
    block((a+b)*.5,u,Z.cross(u).unit()*w,Z*depth,m);
}
void shaft(V a,V b,double r,double end,Paint m,int n=8,bool caps=true) {
    V t=(b-a).unit(),v=t.cross(abs(t.z)<.96?Z:X).unit(),u=v.cross(t);
    auto offset=[&](int i){double a=tauStep(i,n);return v*cos(a)+u*sin(a);};
    for(int i=0;i<n;i++) {
        V lo=a+offset(i)*r,hi=b+offset(i)*end,pl=a+offset(i+1)*r,ph=b+offset(i+1)*end;
        quad(lo,hi,ph,pl,m);
        if(caps){tri(a,lo,pl,m);tri(b,ph,hi,m);}
    }
}
void drum(double x,double y,double z,double r,double h,Paint m,int n=12,double top=-1) {
    shaft({x,y,z},{x,y+h,z},r,top<0?r:top,m,n);
}
void orb(V p,V r,Paint m,int n=12,int ny=8) {
    auto at=[&](int i,int j){
        double a=tauStep(i,n),b=pi*(double(j)/ny-.5);
        return p+V{r.x*sin(a)*cos(b),r.y*sin(b),r.z*cos(a)*cos(b)};
    };
    for(int j=0;j<ny;j++)for(int i=0;i<n;i++)
        quad(at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1),m);
}
void jewel(V p,double r,Paint m){
    int n=detail?6:4;
    shaft(p-Y*(1.47*r),p,0,r,m,n,false);shaft(p,p+Y*(1.47*r),r,0,m,n,false);
}
void band(V p,double r,double s,double a,double b,Paint m,int n) {
    for(int i=0;i<n;i++) {
        V u=dial(a+(b-a)*i/n),v=dial(a+(b-a)*(i+1)/n);
        quad(p+u*r,p+u*s,p+v*s,p+v*r,m);
    }
}
void sunburst(V p,double r,Paint stoneColor) {
    // Eight compass points set in a double chased ring.
    int n=detail?32:12;
    band(p,r*.85,r,-pi,pi,brass,n);
    band(p+Z*.02,0,r*.85,-pi,pi,stoneColor,n);
    for(int i=0;i<8;i++){
        double a=tauStep(i,8);V t=p+Z*.07,mid=t+dial(a)*r*.11,end=t+dial(a)*r*(i%2?.56:.82);
        tri(mid+dial(a-.5*pi)*r*.13,end,mid,gilt);
        tri(mid,end,mid+dial(a+.5*pi)*r*.13,gold);
    }
    jewel(p+Z*.15,r*.18,ice);
}
// True curved reveals. The void above the spring line is spanned by
// wedge-shaped blocks, so the gate is open all the way through the wall.
void arch(V p,double r,double rim,double depth,Paint m,int n) {
    for(int i=0;i<n;i++) {
        V a=dial(pi*i/n),b=dial(pi*(i+1)/n);
        double ro=r+rim*(i==n/2?1.25:1),d=depth*(i==n/2?1.14:1);
        V u=p+a*r,v=p+b*r,l=p+a*ro,h=p+b*ro,t=Z*d;
        quad(u+t,l+t,h+t,v+t,tint(m,(i%3==0?.91:(i%3==1?1.04:1))));
        quad(u,u+t,v+t,v,ochre);quad(h,h+t,l+t,l,m);
        if(i==n/2){quad(l,l+t,u+t,u,buff);quad(v,v+t,h+t,h,buff);}
    }
}
void window(double x,double y,double z,double w,double h,bool hot=false,bool grand=false) {
    double r=w*.5,s=h-r,rim=min(w*.14,2.2);
    V p{x,y+s,z+.145};int n=detail?(grand?13:9):5;
    currentPane=int(panels.size());
    panels.push_back({world.at({x,y,z}),world.rot(X)*(1./(w*world.scale)),h*world.scale});
    Paint pane=hot?amber:blue;
    panel(p-Y*(s*.5),X*w,Y*s,pane);
    band(p,0,r,0,pi,pane,n);
    currentPane=-1;
    if(!detail)return;
    arch(p,r,rim,grand?2.25:1,buff,n);
    band(p+Z*.08,r*.86,r,0,pi,deep,n);
    for(double sign:{-1.,1.}){
        box(x+sign*(r+rim*.5),y+s*.5,z+.7,rim,s,1.65,buff);
        box(x+sign*(r-rim*.23),y+s*.5,z+.31,rim*.52,s,.55,deep);
        box(x+sign*(r+rim*.55),y+s,z+1,rim*1.6,rim*.68,2.2,gold);
    }
    box(x,y-.18,z+1,w+rim*3,rim*.75,2.45,pale);
    if(grand) {
        for(double sign:{-1.,1.}){
            double d=r*.53;
            box(x+sign*d,y+s*.5,z+.62,.43,s,.52,brass);
            bar({x+sign*d,y+s,z+.62},{x,y+s+r*.77,z+.62},.49,.55,brass);
            bar({x+sign*d,y+s*.71,z+.62},{x,y+s*.87,z+.62},.4,.55,gold);
            bar({x+sign*d,y+s*.08,z+.62},{x,y+s*.25,z+.62},.43,.61,gold);
            bar({x+sign*d,y+s*.41,z+.62},{x,y+s*.25,z+.62},.43,.61,brass);
            bar({x+sign*d,y+s*.55,z+.62},{x,y+s*.71,z+.62},.37,.58,brass);
        }
        jewel({x,y+s*.8,z+1},w*.082,gold);
    }
}
void litBay(double x,double y,double z,double w,double h,bool hot=false) {
    window(x,y,z,w,h,hot,true);
    lamp({x,y+h*.38,z+4},w*1.87,hot);
    lamp({x,y+h*.82,z+3},w*1.1,hot,false);
}
void col(double x,double y,double z,double r,double h,bool chief=false) {
    double top=y+h;
    int n=detail?(chief?14:9):5;
    if(!detail) {
        shaft({x,y,z},{x,top,z},r*1.11,r*.92,pale,n,false);
        return;
    }
    box(x,y+r*.27,z,r*2.91,r*.54,r*2.91,buff);
    drum(x,y+r*.51,z,r*1.36,r*.46,ochre,n,r*1.16);
    drum(x,y+r*.96,z,r*1.24,r*.23,gold,n);
    shaft({x,y+r,z},{x,top-r*1.04,z},r,r*.82,pale,n,false);
    drum(x,top-r*1.34,z,r*.97,r*.28,brass,n);
    drum(x,top-r*1.06,z,r*.91,r*.65,buff,n,r*1.42);
    box(x,top-r*.25,z,r*2.83,r*.5,r*2.83,pale);
    if(chief)for(int i=0;i<n;i++) {
        V v=ring(tauStep(i,n)+pi/n);
        shaft(V{x,y+r*1.9,z}+v*r*.96,V{x,top-r*1.98,z}+v*r*.80,r*.062,r*.055,buff,4,false);
    }
}
// A stepped entablature terminating exactly at y.
void eaves(double x,double y,double z,double w,double d,double k=1) {
    box(x,y-k*2.25,z,w+1.8*k,k*4.5,d+1.8*k,buff);
    box(x,y-k*.72,z,w+5.6*k,k*1.44,d+5.6*k,pale);
    if(!detail)return;
    box(x,y-k*1.68,z,w+4.3*k,k*.58,d+4.3*k,brass);
    box(x,y-k*3.64,z,w+2.56*k,k*.85,d+2.56*k,ochre);
    int n=int(w/(3.45*k));
    for(int i=0;i<n;i++)
        box(x-w*.5+w*(i+.5)/n,y-2.42*k,z+d/2+1.18*k,k*1.26,k*1.18,.85*k,pale);
}
void temple(double x,double y,double z,double w,double d,double h) {
    double r=w*.5;V left{x-r,y,z},right{x+r,y,z},peak{x,y+h,z},back=Z*(-d);
    for(int side:{-1,1}) {
        V l=side>0?right:left;
        if(side>0)quad(peak,l,l+back,peak+back,slate);
        else quad(l,peak,peak+back,l+back,slate);
        bar(l+Z*.68,peak+Z*.68,2.33,2.8,pale);
        if(detail) {
            bar(l+Y*1.32+Z*.65,peak+Y*1.32+Z*.65,.57,3,gold);
            bar(l+Y*1.38+back,peak+Y*1.38+back,.67,1.73,brass);
            for(int j=1;j<d/4;j++)
                bar(l+Y*.2-Z*(j*4.),peak+Y*.2-Z*(j*4.),.64,.61,patina);
        }
    }
    tri(left,right,peak,warm);tri(right+back,left+back,peak+back,warm);
    box(x,y+h+.95,z-d*.5,2.2,1.8,d+3,gold);
    if(detail) {
        V o{x,y+1.35,z+.17};
        tri(o-X*(r*.78),o+X*(r*.78),V{x,y+h-2.3,z+.17},deep);
        sunburst({x,y+h*.405,z+.24},h*.325,slate);
        for(int i=1;i<=5;i++)for(double sd:{-1.,1.}) {
            double l=r*(.14+i*.092);
            bar({x+sd*l,y+h*.2,z+.6},{x+sd*(l-.045*r),y+h*(.74-.093*i),z+.6},.68,.75,brass);
        }
    }
}

#include "effigies.inc"
void brazier(double x,double y,double z,double scale,bool hot=false) {
    Local place({x,y,z},0,scale);
    if(detail) {
        box(0,1,0,5,2,5,buff);
        drum(0,2,0,2,4.75,gilt,8,1.33);
        drum(0,6.72,0,1.73,1.61,gold,8,3.41);
        drum(0,8.17,0,3.52,.5,deep);
        for(int i=0;i<4;i++) {
            V p=ring(i*pi/2);
            shaft(p*3.27+Y*8.33,p*2.31+Y*12.11,.36,.13,gold,4,false);
        }
    } else box(0,4,0,3,8,3,gilt);
    jewel({0,10.6,0},2.16,hot?sun:ice);lamp({0,10.4,0},13,hot);
}
void scroll(double x,double y,double z,double width,double h) {
    // Manuscripts unfurl over the mezzanines, weighted by brass rollers.
    Local paper({x,y,z}); double r=width/2;
    if(!detail){panel({0,-h*.5,1.82},X*width,Y*h,pale);return;}
    auto curve=[&](double a){return V{0,-a*h,1.96+.56*sin(7*a+.2)+.27*sin(a*15)};};
    for(int i=0;i<16;i++){
        V top=curve(i/16.),bottom=curve((i+1)/16.);
        quad(bottom-X*r,bottom+X*r,top+X*r,top-X*r,pale);
        for(double s:{-1.,1.}) {
            V d=X*(r*.82*s)+Z*.08;
            quad(bottom+d-X*.32,bottom+d+X*.32,top+d+X*.32,top+d-X*.32,oxblood);
        }
    }
    for(int i=0;i<2;i++) {
        V p=curve(i);shaft(p-X*(r+1.2),p+X*(r+1.2),1.21,1.21,brass);
        for(double s:{-1.,1.})jewel(p+X*((r+1.56)*s),1,gold);
    }
    sunburst(curve(.21)+Z*.25,width*.22,oxblood);
    Random rng{316};
    for(int i=0;i<16;i++){
        V p=curve(.35+i*.033)+Z*.16;
        for(double side:{-1.,1.})panel(p+X*(r*.34*side),X*(r*(.25+rng()*.32)),Y*.45,i%4?ochre:oxblood);
    }
}
// Broad stairs, an arched undercroft and sloped stone parapets.
void flight(double x,double y,double z,double to,double high,double depth) {
    double w=abs(to-x),dy=high-y,dir=to>x?1:-1;
    int n=detail?int(dy/1.9):7;
    for(int i=0;i<n;i++) {
        double h=dy*(i+1)/n;
        box(x+(to-x)*(i+.5)/n,y+h/2-.53,z,w/n+.02,h+1.06,depth,i%3?stone:buff);
        if(detail)box(x+(to-x)*(i+.5)/n,y+h-.22,z,w/n+.11,.46,depth,pale);
    }
    for(double sd:{-1.,1.}) {
        double a=z+sd*(depth/2+.74);
        V p{x,y+2,a},q{to,high+2,a};
        bar(p,q,5.67,2.53,buff);bar(p+Y*2.8,q+Y*2.8,1.18,3.39,pale);
        if(detail){
            bar(p+Y*.86+Z*(1.34*sd),q+Y*.86+Z*(1.34*sd),.77,.33,gold);
            for(int i=0;i<=4;i++){
                V b=mix(p,q,i*.25);
                block(b,X*3.8,Y*8,Z*3.8,pale);jewel(b+Y*4.3,1.26,brass);
            }
        }
    }
    if(detail) {
        double dz=z+depth/2+.08;
        for(int i=0;i<3;i++) window(x+dir*w*(.39+i*.207),y+2,dz,w*.102,dy*(.19+i*.186),i!=1);
    }
}
void dome(double x,double y,double z,double r,bool major) {
    Local place({x,y,z},0,r/32.);
    int n=detail?32:16,m=detail?10:5;
    drum(0,-2,0,33,5,gilt,n);drum(0,3,0,34,1.5,pale,n);
    drum(0,4.49,0,31.1,2.1,blue,n);
    auto at=[&](int i,int j){
        double a=pi*.5*j/m;
        return ring(tauStep(i,n))*(30.5*cos(a))+Y*(7+26*sin(a));
    };
    for(int j=0;j<m;j++)for(int i=0;i<n;i++){
        V a=at(i,j),b=at(i+1,j);
        quad(a,b,at(i+1,j+1),at(i,j+1),major?(i/2%2?patina:slate):brass);
        if(detail && i%2==0)shaft(a,at(i,j+1),.73,.72,gold,5,false);
        if(detail && j%3==0 && j<9)shaft(a,b,.37,.36,brass,4,false);
    }
    drum(0,6.5,0,32,1,gold,n);drum(0,32,0,5.8,2.76,gold,12,3.35);
    drum(0,34.7,0,1.35,9,gilt,8,.54);
    jewel({0,43,0},5.05,brass);jewel({0,49.5,0},2.9,ice);
    if(major){
        for(int i=0;i<8;i++){
            V p=ring(tauStep(i,8));
            lamp(p*32+Y*5.52,18,false,i%2==0);
            if(detail){
                V a=p*23+Y*24.4;
                jewel(a,2.2,gold);
            }
        }
        lamp({0,49.5,0},18);
    }
}
void rotunda(double x,double y,double z,double r,double h,bool major) {
    int n=major?14:10;
    drum(x,y-h*1.28,z,r+1,h*1.28,base,n*2);
    drum(x,y-3.3,z,r+3,4.2,pale,n*2);
    drum(x,y+1,z,r*.74,h,deep,n*2);
    for(int i=0;i<n;i++){
        Local place({x,y,z},tauStep(i,n));
        col(0,0,r*.92,r*.071,h,major);
        Local half({},pi/n);
        double w=r*tau/n;
        window(0,3,r*.74,w*.54,h*.795,false,true);
        if(i%2==0)lamp({0,h*.42,r*.85},w*1.68,false,major);
    }
    drum(x,y+h-2,z,r+1,3.8,buff,n*2);
    drum(x,y+h+1,z,r+4,2.12,gold,n*2);
    dome(x,y+h+4,z,r,major);
}

// The quarried face is interrupted by natural buttresses. Irregular ledges
// and splitting fins tie the smaller sanctuaries into the red sandstone.
void spur(double x,double floor,double z,double w,double d,double top,uint32_t seed) {
    Random rand{seed};
    int n=detail?15:8;
    double lean=copysign(w*(.19+rand()*.12),x);
    vector<V> prev(n);
    vector<double> radius(n),k(n);
    for(int i=0;i<n;i++){radius[i]=.65+rand()*.53;k[i]=.86+rand()*.26;}
    for(double t:{0.,.33,.49,.54,.77,.84,.981,1.}) {
        double r=(1.08-.55*t-.35*pow(t,9))*(t==.54||t==.84?.77:1);
        vector<V> curr(n);
        for(int i=0;i<n;i++){
            double a=tauStep(i,n)+.17*t;
            double b=r*radius[i]*(.9+rand()*.18);
            curr[i]={x+lean*t+sin(a)*b*w,floor+(top-floor)*(t+(rand()-.5)*.057)+3*cos(a),z+d*cos(a)*b};
        }
        if(t>0)for(int i=0;i<n;i++){
            int j=(i+1)%n;
            Paint m=tint(rock,k[i]*(.71+.34*t));
            quad(prev[i],prev[j],curr[j],curr[i],m);
            if(t==1)tri(curr[i],curr[j],{x+lean,top+2,z},m);
        }
        prev=curr;
    }
}
void shrine(double x,double y,double z,double w,double h,int windows=3) {
    Local place({x,y,z});
    double r=w/2;
    box(0,h/2,-r,w,h,w,stone);
    eaves(0,h,-r,w,w,.73);
    temple(0,h,r*.08,w+3,w+2,w*.235);
    for(int i=0;i<windows;i++) {
        double a=(i-(windows-1)*.5)*w*.71/windows;
        window(a,2,.03,w*.44/windows,h-8,false,true);
    }
    for(double d:{-1.,1.})col(w*.424*d,0,1.51,w*.041,h-3.25);
    lamp({0,h*.38,4},w*.56);
}
void gate() {
    // The paving stops just beyond the final pair of statues on the bridge.
    box(0,-13,9,203,26.32,39,base);
    box(0,-1.1,11,201,2.78,36,buff);
    for(int i=0;i<6;i++){
        double h=(i+1)*1.05,z=26.-i*2.36;
        box(0,h*.5,z,38-i*.94,h,2.43,stone);
        if(detail)box(0,h-.14,z+.95,38-i*.94,.37,.67,pale);
    }
    box(0,3.17,4.35,63,6.3,17.3,buff);
    box(0,-45,6,195,85,40,base);
    // The tunnel runs right up to the cliff. Recessed double doors.
    box(0,32,-2.8,43,60,3,deep);
    for(double s:{-1.,1.}){
        box(s*7.4,23.5,-1,14.75,34.7,1.4,oxblood);
        box(s*13.42,22,.1,.76,31,.65,brass);
        if(detail) {
            for(int i=0;i<3;i++){
                box(s*6.96,12+i*10.46,.08,10.7,9,.29,gilt);
                box(s*6.96,12+i*10.46,.24,9.36,7.77,.23,deep);
                jewel({s*6.96,12+i*10.46,.56},1.85,brass);
            }
        }
    }
    box(0,23,.51,.47,33,.31,amber);lamp({0,13,5},22,true);
    band({0,40,0},0,15,0,pi,azure,15);
    sunburst({0,45,.4},4.85,deep);
    for(int i=0;i<18;i++){
        V p=V{0,39,11}+dial(i*pi/18)*17,q=V{0,39,11}+dial((i+1)*pi/18)*17;
        quad(p,p+Y*(64-p.y),q+Y*(64-q.y),q,stone);
        quad(p,q,q-Z*13,p-Z*13,ochre);
    }
    box(0,67.6,-25,165,9.33,71.96,stone);
    arch({0,39,10.94},17,4.42,3.55,pale,detail?19:9);
    if(detail) {
        arch({0,39,2.47},15,1.9,2.01,brass,15);
        band({0,39,14.61},17.32,17.95,0,pi,brass,26);
        sunburst({0,61,15.68},4.5,oxblood);
    }
    for(double s:{-1.,1.}) {
        box(s*49.53,31.5,-25,65.06,63.5,72,stone);
        box(s*50,3.2,11,65.5,6.35,2.9,warm);
        box(s*39,34,11.08,18,50,.64,deep);
        box(s*19,22.57,12.86,4.3,33.15,3.39,pale);
        box(s*19,39,13,6,1.88,4,gold);
        litBay(s*62.5,10,11.04,12.4,44);
        for(double u:{25.1,49.66,76.24})col(s*u,.3,13.21,2.88,64,true);
        // Sentry plinths align to the gate piers, clear of the bridge rail.
        box(37.6*s,4.93,21,20,9.67,16.4,stone);
        box(37.6*s,9.72,21,21.7,1.46,17.5,gold);
        figure(37.6*s,10.43,20,.916,false);
        brazier(24.6*s,.28,24,1.18,true);
        box(93*s,27,-34,25,63,77,warm);
        eaves(93*s,59,-34,26,77,.77);
        litBay(93*s,8,4.51,10,40);
        { Local side({105.51*s,0,-35},s*pi*.5);
          for(int j=-1;j<=1;j++)window(j*22,10,0,10,36,j==0,true); }
        for(double yy:{1.16,5.9,58.5})box(62.4*s,yy,12,24,1.7,2.44,buff);
    }
    eaves(0,74,-27,165,78,1.42);
    box(0,65.4,11.45,165,3.3,1.7,ochre);
    if(detail)for(int i=-18;i<=18;i++) {
        double x=i*4.43;
        box(x,65.42,12.52,1.1,3.1,.7,pale);box(x+1.11,65.42,12.5,.33,3.07,.67,brass);
    }
    box(0,73.37,-29,161,1.56,77,stone);
}
void landing(double x,double y,double z,double w,double d,double start) {
    box(x,(start+y)/2-1.2,z,w,y-start+1.6,d,stone);
    eaves(x,y,z,w,d,.89);
}
void balustrade(double x,double y,double z,double w) {
    box(x,y+1,z,w,2,2.6,warm);
    if(!detail)return;
    box(x,y+4.84,z,w,1.16,2.44,pale);
    int n=int(w/4);
    for(int i=0;i<=n;i++) {
        double a=x+(double(i)/n-.5)*w;
        box(a,y+2.85,z,1.15,3.4,1.17,buff);
        if(i==0||i==n||i%5==0){
            box(a,y+3,z,2,6,2,stone);box(a,y+5.74,z,2.63,.79,2.63,gold);
        }
    }
}
void galleries() {
    // Through the three flights there is always a landing before the next
    // turn. Each plinth continues below the measured terrain shelf.
    constexpr double A=74,B=132,C=191,D=254;
    landing(-3,B,-92,182,86,51);
    for(int i=-6;i<=6;i++) {
        window(i*12.7,A+6,-48.97,6.59,30,i%3==0);
        if(i%2==0)lamp({i*12.7,92,-45},20,i%3==0,false);
    }
    box(-3,119,-48.85,180,10.4,2.64,deep);
    for(int i=-13;i<=12;i++) col(i*6.74,113,-47.71,.99,11.74);
    box(-3,113,-47.54,181,1.6,3.5,pale);
    box(-3,125,-47.54,181,2,3.5,buff);
    // East registry. A broad flight climbs at the west end.
    shrine(49,A,-7,34,32);
    shrine(79,59,-9,19,38,1);
    flight(13,A,-27,-66,B,19);
    landing(-77,B,-40,23,54,48);
    window(-77,81,-12.97,9.5,36,true,true);
    lamp({-77,97,-11},14,true);
    for(double x:{-70.,-29.,12.,64.})brazier(x,A,.1,.88,true);
    balustrade(0,A,8,160);
    balustrade(-3,B,-44.31,106);
    scroll(28,B+4,-43.3,9,36);
    scroll(41,B+4,-43.3,9,31);
    landing(-3,C,-159,163,98,111);
    for(int i=-4;i<=4;i++) {
        double x=i*16.6;
        if(i<=0||i==4)litBay(x,B+4,-109.96,9.82,40);
        else window(x,B+5,-109.96,8.31,37,true);
    }
    balustrade(-41,B,-54,94);
    for(double x:{-71.,-55.,-38.,-22.,-5.})col(x,B,-106.7,2.33,C-B-4);
    rotunda(-65,B,-91,24.4,58,false);
    flight(-10,B,-81,62,C,19);
    landing(73.5,C,-91,23.4,46,84);
    litBay(73.5,B+5,-67.94,10.25,40);
    brazier(73.5,C,-74,1.46);
    balustrade(0,C,-106,112);
    for(double x:{-51.,-6.,49.})brazier(x,C,-108,.91,true);
    // The great lecture portico.
    landing(2,D,-220,131,91,154);
    box(-4,217,-164,102,52,25,warm);
    for(int i=-3;i<=3;i++)litBay(-4+13.*i,196,-151.47,8.8,39);
    for(int i=0;i<8;i++)col(-49.5+13*i,C,-133,2.64,49.1,true);
    for(double x:{-49.5,41.5})col(x,C,-144,2.64,49.1);
    eaves(-4,245,-151,102,42,1.18);
    temple(-4,245,-127.64,110,50,17.4);
    // Lantern sanctuary above the Scriptorium.
    landing(-104,165,-93,32,50,12);
    window(-104,88,-67.92,11,57,false,true);
    shrine(-104,165,-74,27,26,1);
    for(double x:{-115.,-93.})brazier(x,165,-69,.82);
    // Last flight runs alongside the lecture portico up to the rotunda.
    { Local sideways({-69,C,-122},pi/2);
      flight(0,0,0,93,D-C,17); }
    landing(-69,D,-225,22,22,162);
    rotunda(-30,D,-241,36.2,47,true);
    // High covered arcade links the rotunda to the tower.
    box(23,269,-226,55,31,26,stone);
    for(int s:{-1,1}){
        Local f({23,266,-226.+s*13.04},s==1?0:pi);
        for(int i=-2;i<=2;i++)window(i*9,2,0,5.73,15);
        for(int i=-3;i<=2;i++)col(i*9.+4.5,.1,1.3,1.22,19);
    }
    eaves(23,287,-226,55,28,.81);
    box(23,287.45,-226,54,.96,27,slate);
    // Back of the mountain, visible when orbiting overhead.
    { Local reverse({0,0,-265.54},pi);
      for(int i=-2;i<=2;i++)window(i*24,218,0,10,27,true);
    }
}
void crown() {
    Local town({65,0,-194});
    // Lighthouse-like tower visible from both sides of the mountain.
    drum(0,117,0,34,101,base,16,27);
    drum(0,214,0,32,6,buff,16,30);
    drum(0,220,0,30,3,brass,16);
    int n=8;
    double r=24;
    for(int i=0;i<n;i++) {
        Local side({},tauStep(i,n));
        double w=2*r*tan(pi/n);
        box(0,266,r-5,w+.3,89,10,stone);
        box(0,247,r+.35,w+.28,4,2,ochre);
        litBay(0,253,r+.02,10.55,45);
        window(0,226,r+.02,7.7,16,true);
        col(w*.5,221,r,2.26,87,true);
        if(detail) {
            box(0,303,r+.64,w,2.7,2.03,buff);
            sunburst({0,303,r+1.92},2.93,slate);
        }
    }
    drum(0,305,0,27,4,ochre,24,33);
    drum(0,309,0,33,3,pale,24);
    drum(0,312,0,31,2,brass,24);
    drum(0,314,0,28,5,azure,24);
    if(detail)for(int i=0;i<24;i++){
        Local facet({},tauStep(i,24));
        box(0,316.5,28,.75,5,1.13,gold);
        jewel({3.61,316.5,27.8},1.13,gold);
    }
    drum(0,319,0,30,2,gold,24);
    drum(0,321,0,29,4,buff,24,22);
    for(int i=0;i<8;i++) {
        V p=ring(tauStep(i,8))*25;
        brazier(p.x,323,p.z,.74);
    }
    figure(0,325,0,1.02,true);
}

// Below the gate the dressed stone meets fractured bedrock on either side
// of the bridge. Watch rooms flank the landings, following the cliff.
void outworks() {
    for(double sd:{-1.,1.}){
        for(int i=0;i<3;i++) {
            double x=(32+i*19)*sd;
            window(x,-50,26.02,9,33,i==1,true);
            lamp({x,-37,29.6},15,i==1);
            box(x+9*sd,-44,27,5.4,81,6,stone);
            if(detail)box(x+9*sd,-11,27,7,4,8,buff);
        }
        box(sd*50,-6,26.8,54,4.6,5,stone);
        box(sd*50,-8.6,26.8,56,1.38,6.4,gold);
        {Local side({sd*91.07-3,0,-76},sd*pi/2);
         // Facades wrap the ends of the tier instead of terminating
         // in blank backing walls.
         for(int i=-1;i<=1;i++){
            double x=16.*i;
            window(x,73,0,7,40,i==0,true);
            col(x+7.53,71,1.6,1.59,50);
            lamp({x,84,3.7},13,i==0,false);
         }
        }
        {Local side({sd*51.07-4,0,-160},sd*pi/2);
         for(int i=-1;i<=1;i++) {
            window(i*9,197,0,4.9,33,false);
            col(i*9+4.34,196,1.2,1.27,44);
         }
        }
    }
    // Bronze rails and inset floor patterns on the upper courts.
    for(double d:{-1.,1.}){
        for(double a:{-1.,1.}){
            double x=63*d;
            box(x,74.206,3.5+a*.74,29,.15,.43,brass);
        }
    }
    if(detail) {
        for(int i=-4;i<=4;i++) {
            box(i*10.,191.14,-118,9.74,.29,9.97,buff);
            V p{10.*i,191.30,-118};
            for(int j=0;j<4;j++) {
                V u=ring(j*pi/2)*3.92,v=ring((j+1)*pi/2)*3.92;
                tri(p,p+u,p+v,j%2==0?ochre:brass);
            }
        }
        for(double sign:{-1.,1.}) {
            box(55*sign,191.11,-119,4,.26,14,slate);
            for(double x:{57.,53.})box(x*sign,191.14,-119,.35,.31,14,brass);
        }
    }
}
void brasswork() {
    if(!detail)return;
    // The fanlight of the great entrance, quadrant bosses and riveted straps.
    band({0,40,.38},13.65,14.99,0,pi,gilt,32);
    for(int j=1;j<16;j++) {
        double a=j*pi/16;
        V o{0,40,.61};
        bar(o+dial(a)*(6.+3.8*sin(a)),o+dial(a)*14.6,.36,.61,gold);
    }
    for(double d:{-1.,1.}){
        for(int i=0;i<3;i++){
            double h=12+i*10.46;
            V p{d*6.96,h,.58};
            for(int j=0;j<4;j++){
                V a=dial(pi*j*.5)*3.68,b=dial(pi*(j+1)*.5)*3.68;
                bar(p+a,p+b,.29,.27,gold);
            }
            for(double s:{-1.,1.}){
                for(int k=0;k<4;k++)
                    orb({d*(3.+k*2.61),h+4.49*s,.35},{.24,.24,.19},gold,5,3);
            }
        }
        for(double h:{7.,17.,27.,37.}){
            box(7.47*d,h,.12,14.38,.56,.46,brass);
            jewel({13*d,h,.46},.96,gold);
        }
        orb({2.14*d,20.5,.49},{.79,.79,.65},gold,7,4);
        band({2.14*d,19.48,.96},.93,1.34,0,tau,brass,13);
        for(int i=0;i<12;i++) {
            double x=d*(30.4+1.3*i);
            box(x,5.04,29.3,.37,6,.35,ochre);
        }
        box(d*37.6,2.55,29.41,18,.59,.46,gold);
        box(d*37.6,7.59,29.41,18,.59,.46,gold);
    }
}
void citadel(){
    gate();galleries();crown();brasswork();outworks();
    // Broken ledges between the side terraces. The southern face is open
    // from the guard plinths to the axis of Effigy Row.
    spur(-135,-31,16,53,56,79,94);
    spur(-106,-36,46,36,48,43,95);
    spur(-128,-26,-46,38,65,156,96);
    spur(-147,19,-107,29,47,142,98);
    spur(-136,76,-198,24,37,182,99);
    spur(-101,55,-140,27,34,217,100);
    spur(-123,86,-163,21,42,189,101);
    spur(-91,139,-201,20,49,250,103);
    spur(-97,120,-255,27,58,232,104);
    spur(-67,142,-278,23,46,282,106);
    spur(-62,-83,37,34,36,-4,107);
    spur(-124,-34,59,17,53,40,108);
    spur(-88,-24,32,23,19,38,109);
    spur(52,-89,34,36,36,-13,110);
    spur(119,-30,5,45,63,141,438);
    spur(154,-39,22,32,60,88,439);
    spur(103,-25,57,39,28,61,440);
    spur(80,-21,45,19,34,23,441);
    spur(131,8,-63,55,59,144,442);
    spur(109,28,-103,29,58,162,443);
    spur(121,72,-137,36,40,214,444);
    spur(105,100,-181,34,57,236,445);
    spur(96,129,-255,34,49,275,446);
    spur(44,146,-275,47,43,308,448);
    spur(62,154,-298,46,47,272,449);
    spur(20,172,-297,27,48,287,451);
    // Small talus and spurs are deliberately kept off the terraces.
    Random rand{2935};
    for(double d:{-1.,1.})for(int i=0;i<10;i++){
        double x=(111+rand()*45)*d,z=-73+rand()*144;
        double b=-43+max(0.,-z);
        spur(x,b,z,14+rand()*14,16+rand()*15,b+42+rand()*55,351+i*53+(d<0?37:0));
    }

}

// Offline shading. Cast short hemisphere rays through a BVH to bring out
// recessed mouldings, then bake two independent local-light channels. Night
// intensity and the colour of the glass remain adjustable at runtime.
struct Bounds {
    V lo{1.e6,1.e6,1.e6},hi{-1.e6,-1.e6,-1.e6};
    void include(V p){
        lo={min(p.x,lo.x),min(p.y,lo.y),min(p.z,lo.z)};
        hi={max(p.x,hi.x),max(p.y,hi.y),max(p.z,hi.z)};
    }
    bool test(V o,V inv,double far) const {
        double near=0.;
        for(int j=0;j<3;j++){
            double a=(lo.axis(j)-o.axis(j))*inv.axis(j),b=(hi.axis(j)-o.axis(j))*inv.axis(j);
            near=max(near,min(a,b));far=min(far,max(a,b));
            if(near>far)return false;
        }
        return true;
    }
};
struct Branch {Bounds bounds;int begin,end,left=-1,right=-1;};
vector<Branch> tree;
vector<int> order;
int build(int a,int b) {
    Bounds bounds;
    for(int i=a;i<b;i++){
        auto& f=faces[order[i]];
        bounds.include(f.a);bounds.include(f.b);bounds.include(f.c);
    }
    int root=int(tree.size());tree.push_back({bounds,a,b});
    if(b-a>8){
        V d=bounds.hi-bounds.lo;
        int axis=d.x>d.y?(d.x>d.z?0:2):(d.y>d.z?1:2);
        auto key=[&](int i){auto& f=faces[i];return (f.a+f.b+f.c).axis(axis);};
        int mid=(a+b)/2;
        nth_element(order.begin()+a,order.begin()+mid,order.begin()+b,[&](int u,int v){
            return key(u)<key(v);
        });
        int l=build(a,mid),r=build(mid,b);
        tree[root].left=l;tree[root].right=r;
    }
    return root;
}
bool hit(int id,V o,V d,V inv,double reach){
    const Branch& node=tree[id];
    if(!node.bounds.test(o,inv,reach))return false;
    if(node.left!=-1)return hit(node.left,o,d,inv,reach)||hit(node.right,o,d,inv,reach);
    for(int i=node.begin;i<node.end;i++){
        const auto& f=faces[order[i]];
        V e=f.b-f.a,g=f.c-f.a,l=o-f.a,p=d.cross(g);
        double k=e.dot(p);
        if(abs(k)<.00000001)continue;
        double u=l.dot(p)/k;if(u<0||u>1)continue;
        V q=l.cross(e);
        double v=d.dot(q)/k;if(v<0||u+v>1)continue;
        double dist=g.dot(q)/k;if(dist>.012&&dist<reach)return true;
    }
    return false;
}
V reciprocal(V d) {
    auto inv=[](double x){return abs(x)<1.e-8?1.e9:1./x;};
    return {inv(d.x),inv(d.y),inv(d.z)};
}
double cavity(V p,V n) {
    V u=n.cross(abs(n.y)>.95?Z:Y).unit(),v=n.cross(u);
    int k=detail?16:8,occluded=0;
    for(int i=0;i<k;i++){
        double a=i*2.399963,r=(i+.5)/k;
        V dir=(u*cos(a)+v*sin(a))*sqrt(r)+n*sqrt(1.-r);
        occluded+=hit(0,p+n*.115,dir,reciprocal(dir),7.+(i%5)*2.61);
    }
    return 1.-.62*occluded/k;
}
struct Output {
    int16_t x,y,z,pad;
    int8_t nx,ny,nz,pad2;
    uint8_t red,green,blue,alpha;
    uint16_t blueLight,goldLight;
};
static_assert(sizeof(Output)==20);
Output shade(V p,V n,Paint m) {
    double a=0,b=0,ao=1;
    if(currentPane>=0) {
        const Pane& pane=panels[currentPane];
        a=.5+.98*(p-pane.p).dot(pane.right);
        b=.01+.98*(p.y-pane.p.y)/pane.height;
    } else if(m.type!=sapphire&&m.type!=fire) {
        ao=cavity(p,n);
        for(const Glow& g:sources){
            V delta=g.p-p;double sq=delta.sq(),r2=g.r*g.r;
            if(sq>r2*2.56)continue;
            double dist=sqrt(max(.001,sq)),cosine=n.dot(delta)/dist;
            if(cosine<-.13)continue;
            double falloff=1.-dist/(g.r*1.6);
            double power=falloff*falloff*(.32+.91*max(0.,cosine));
            if(power>.035&&hit(0,p+n*.09,delta*(1./dist),reciprocal(delta*(1./dist)),dist-.19))
                power*=.16;
            (g.warm?b:a)+=power;
        }
    }
    auto lum=[](double v){return uint16_t(65535*saturate(v));};
    auto rgb=[&](int shift){
        double c=double((m.color>>shift)&255)/255;
        return uint8_t(clamp(round(pow(c,2.16)*ao*255),0.,255.));
    };
    auto pos=[](double v){return int16_t(round(v*64));};
    auto norm=[](double v){return int8_t(round(v*127));};
    return {pos(p.x),pos(p.y),pos(p.z),0,norm(n.x),norm(n.y),norm(n.z),0,
            rgb(16),rgb(8),rgb(0),255,lum(a),lum(b)};
}
struct Batch {
    using Key=array<int,7>;
    map<Key,uint32_t> ids;
    vector<Output> vertices;
    vector<uint32_t> indices;
    void corner(V p,V n,Paint m){
        auto k=[](double x){return int(round(x*64));};
        auto f=[](double x){return int(round(x*127));};
        Key key{k(p.x),k(p.y),k(p.z),f(n.x),f(n.y),f(n.z),int(m.color)};
        auto pair=ids.emplace(key,uint32_t(vertices.size()));
        if(pair.second)vertices.push_back(shade(p,n,m));
        indices.push_back(pair.first->second);
    }
    void add(V a,V b,V c,V normal,Paint m){
        // Only subdivide broad faces that can show variations in incident
        // light. Cornice edges and thin rails already have enough samples.
        double limit=m.type==ashlar?(detail?13.:29.):(detail?32.:81.);
        if(m.type!=sapphire && m.type!=fire) {
            double ab=(a-b).sq(),ac=(a-c).sq(),bc=(b-c).sq(),maxedge=max({ab,ac,bc});
            if(maxedge>limit*limit && (b-a).cross(c-a).sq()>(detail?96.:336.)){
                // Put the longest edge first without reversing the winding.
                if(maxedge==ac){V t=c;c=b;b=a;a=t;}
                else if(maxedge==bc){V t=a;a=b;b=c;c=t;}
                V mid=(a+b)*.5;
                add(a,mid,c,normal,m);add(mid,b,c,normal,m);
                return;
            }
        }
        corner(a,normal,m);corner(b,normal,m);corner(c,normal,m);
    }
};
// Vertices of the carved patches share analytic surface normals. A sharp
// profile on the architecture remains sharp across a change of material.
void bake(array<Batch,6>* hall, Batch* portrait) {
    for(int i=0;i<int(faces.size());i++)order.push_back(i);
    build(0,int(order.size()));
    for(auto& f:faces) {
        currentPane=f.pane;
        Batch& b=portrait?*portrait:(*hall)[f.mat.type];
        if(f.curve<0)b.add(f.a,f.b,f.c,f.n,f.mat);
        else {
            auto& n=sculptNormals[f.curve];
            b.corner(f.a,n[0],f.mat);b.corner(f.b,n[1],f.mat);b.corner(f.c,n[2],f.mat);
        }
    }
    currentPane=-1;panels.clear();faces.clear();tree.clear();order.clear();
    sculptNormals.clear();sources.clear();
}
template<size_t N>
void save(const char* name,array<Batch,N>& batches) {
    ofstream out(name,ios::binary);
    out.exceptions(ios::badbit|ios::failbit);
    auto write=[&](auto v){out.write(reinterpret_cast<const char*>(&v),sizeof(v));};
    write(uint32_t(stars.size()));
    for(Glow g:stars){
        write(float(g.p.x));write(float(g.p.y));write(float(g.p.z));
        write(float(g.warm?-g.r:g.r));
    }
    size_t count=0,triangles=0;
    for(auto& b:batches) {
        write(uint32_t(b.vertices.size()));write(uint32_t(b.indices.size()));
        for(auto& v:b.vertices)write(v);
        for(auto i:b.indices)write(i);
        count+=b.vertices.size();triangles+=b.indices.size()/3;
    }
    printf("%s: %zu triangles, %zu vertices, %zu glow centres\n",name,triangles,count,stars.size());
}
void exportHall(bool high) {
    detail=high;stars.clear();
    citadel();
    array<Batch,6> batches;
    bake(&batches,nullptr);
    save(high?"kollema-citadel.raw":"kollema-citadel-lo.raw",batches);
}
void exportBridge(bool high) {
    detail=high;stars.clear();
    array<Batch,7> batches;
    for(int j=0;j<6;j++){
        effigy::monument(effigy::Pose(j));
        bake(nullptr,&batches[j]);
    }
    effigy::pedestal();
    bake(nullptr,&batches[6]);
    save(high?"effigy-row.raw":"effigy-row-lo.raw",batches);
}
}
int main() {
    exportBridge(false);exportBridge(true);
    exportHall(false);exportHall(true);
}
