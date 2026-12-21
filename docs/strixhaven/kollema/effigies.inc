// Effigy Row and the three colossal figures on Kollema Hall.
// The same anatomical scale is used for every portrait. +Z is the face,
// Y=0 the soles of the feet. Letters, crests, leaves and fingers are cut
// into the near copy only. The main drapes and poses carry at map scale.
namespace effigy {
constexpr Paint milk{0xfff3db,carved}, ivory{0xf3e0bf,carved}, linen{0xe5cea9,carved},
    sand{0xc4a782,carved}, recess{0x70503b,carved}, shadow{0x483532,carved},
    curl{0xd3b48a,carved}, lock{0xecd2a4,carved}, cloak{0xdcd1bf,carved},
    inlay{0x385875,bronze}, oldGold{0xc78a40,bronze}, edgeGold{0xf6c766,bronze};
enum Pose { Sentinel, Reader, Herald, Keeper, Scribe, Warden, Dawn, Vigil, Atlas };
int steps(int full,int far=5) {return detail?full:far;}

// Smooth just the sculpted patches. The neighboring hewn faces, chased
// hems and weapon edges keep their own hard normals, even at a shared lip.
template<class Position>
void skin(int n,int h,Position at,Paint m,bool closed=true,bool flip=false) {
    const int w=n+1;
    vector<V> v(w*(h+1)),normal(v.size());
    for(int j=0;j<=h;j++) for(int i=0;i<=n;i++)v[j*w+i]=at(double(i)/n,double(j)/h);
    for(int j=0;j<=h;j++) for(int i=0;i<=n;i++) {
        int k=j*w+i;
        V du=v[i<n?k+1:(closed?k-n+1:k)]-v[i?k-1:(closed?k+n-1:k)];
        V dv=v[j<h?k+w:k]-v[j?k-w:k];
        V dir=du.cross(dv).unit();
        normal[k]=world.rot(flip?dir*(-1):dir);
    }
    auto add=[&](int a,int b,int c){
        if(flip)swap(b,c);
        size_t first=faces.size();
        tri(v[a],v[b],v[c],m);
        if(faces.size()==first)return;
        auto norm=[&](int k){return normal[k].sq()<.01?faces.back().n:normal[k];};
        faces.back().curve=int(sculptNormals.size());
        sculptNormals.push_back({norm(a),norm(b),norm(c)});
    };
    for(int j=0;j<h;j++)for(int i=0;i<n;i++){
        int k=j*w+i;
        add(k,k+1,k+w+1);add(k,k+w+1,k+w);
    }
}
struct Knot {V p;double r,depth=1;};
// A sweep with a frame transported along the curve. The end rings can
// taper to a point. Consecutive ornaments share the same rim.
void sweep(const vector<Knot>& path,Paint m,int n=6,V ref=X,bool cap=true) {
    vector<V> a,b;
    for(int j=0;j<int(path.size());j++){
        V t=(path[min(j+1,int(path.size())-1)].p-path[max(0,j-1)].p).unit();
        if(abs(t.dot(ref))>.997)ref=abs(t.z)<.8?Z:Y;
        ref=(ref-t*t.dot(ref)).unit();
        a.push_back(ref);b.push_back(ref.cross(t));
    }
    int h=int(path.size())-1;
    auto at=[&](double u,double v){
        int j=int(round(v*h));const Knot& q=path[j];
        return q.p+(a[j]*sin(u*tau)+b[j]*(cos(u*tau)*q.depth))*q.r;
    };
    skin(n,h,at,m);
    if(cap)for(int i=0;i<n;i++){
        double l=double(i)/n,r=double(i+1)/n;
        tri(path.front().p,at(r,0),at(l,0),m);
        tri(path.back().p,at(l,1),at(r,1),m);
    }
}
void bead(V center,V radii,Paint m,int n=8,int h=6){
    skin(n,h,[&](double u,double v){
        double a=tau*u,t=pi*(v-.5);V s=ring(a)*cos(t);
        return center+V{s.x*radii.x,sin(t)*radii.y,s.z*radii.z};
    },m);
}
V bez(V l,V a,V b,V r,double t) {
    double s=1-t;
    return l*(s*s*s)+a*(3*s*s*t)+b*(3*t*t*s)+r*(t*t*t);
}
void cord(V l,V a,V b,V r,double start,double end,Paint m,int k=5,int n=5){
    vector<Knot> curve;
    for(int j=0;j<=k;j++){
        double t=double(j)/k;
        curve.push_back({bez(l,a,b,r,t),start+(end-start)*t});
    }
    sweep(curve,m,n,X,false);
}
void leaf(V a,V b,V out,double w,Paint m) {
    V p=mix(a,b,.47),v=out.cross(b-a).unit()*w,t=p+out*(w*.53);
    tri(a,p-v,t,m);tri(t,p-v,b,m);
    tri(a,t,p+v,tint(m,.84));tri(t,b,p+v,tint(m,.84));
}
void medal(V p,double r,Paint center,bool lit=false) {
    int n=steps(16,6);
    shaft(p-Z*(r*.34),p,r,r*.88,oldGold,n,false);
    band(p,r*.65,r*.9,0,tau,edgeGold,n);
    band(p,0,r*.65,0,tau,center,n);
    if(!detail)return;
    for(int i=0;i<8;i++)leaf(p+Z*.026,p+dial(i*pi*.25)*(i%2?.56*r:.8*r)+Z*.04,Z,r*.105,gold);
    jewel(p+Z*.11,r*.18,lit?ice:edgeGold);
}


// Features are carved from a continuous mask. Each section gives width,
// depth, the centre line and the change at the orbital ridge or cheek.
struct Section {double y,w,d,z,relief=0;};
void face(Pose pose) {
    bool elder=pose==Reader||pose==Warden||pose==Vigil||pose==Atlas;
    bool luminous=pose>=Dawn;
    const double width=elder?1.05:.985;
    const vector<Section> head=detail?vector<Section>{
      {-3.86,.48,.52,1.88},{-3.63,1.03,1.25,1.42},{-3.22,1.56,1.87,.91},
      {-2.68,2.05,2.33,.33},{-2.22,2.22,2.67,.11},{-1.7,2.37,2.88,-.06,-.06},
      {-1.14,2.62,3.04,-.14,.15},{-.71,2.77,3.17,-.19,.18},{-.38,2.79,3.17,-.25,-.05},
      {-.02,2.81,3.15,-.32,-.29},{.45,2.88,3.33,-.33,.05},{.86,2.93,3.34,-.31,.06},
      {1.56,2.97,3.39,-.38},{2.47,2.91,3.26,-.52},{3.43,2.46,2.81,-.59},
      {4.12,1.83,2.02,-.64},{4.48,.06,.08,-.69}}:vector<Section>{
      {-3.8,.42,.95,1.65},{-2.1,2.21,2.74,.03},{-.67,2.79,3.14,-.18},
      {.7,2.84,3.34,-.29},{2.51,2.81,3.16,-.39},{4.48,.04,.06,-.59}};
    skin(steps(28,8),int(head.size())-1,[&](double u,double v){
        const Section& f=head[size_t(round(v*(head.size()-1)))];
        double c=cos(u*tau),s=sin(u*tau);
        double hollow=f.relief*sin(min(1.,abs(s)*1.08)*pi)*max(0.,c);
        return V{width*f.w*s,f.y,f.z+f.d*c+hollow};
    },milk);
    // Straight bridge, a flared nostril, two lips and a crease beneath.
    const vector<Section> nose=detail?vector<Section>{
        {-1.82,.23,.31,2.73},{-1.56,.53,.62,3.08},{-1.28,.47,.74,3.17},
        {-.97,.35,.6,3.02},{-.11,.29,.44,2.89},{.61,.37,.34,2.78}}:
        vector<Section>{{-1.65,.5,.47,3.04},{-1.22,.4,.8,3.1},{.58,.33,.3,2.81}};
    skin(steps(10,4),int(nose.size())-1,[&](double u,double v){
        const auto& q=nose[size_t(round(v*(nose.size()-1)))];
        return V{sin(tau*u)*q.w,q.y,q.z+cos(tau*u)*q.d};
    },ivory);
    if(detail){
        // Keep each lip flush with the cheeks at its ends. The line of
        // the mouth remains in shadow even when the brow catches direct sun.
        auto lip=[](double u,double v){
            double x=u*2-1,k=1-x*x,full=pow(k,.68);
            double top=-2.4+.14*k+.059*cos(x*2*pi)*k;
            double y=top+(v-.5)*.53*full;
            double z=2.58+.29*k+.159*full*sin(v*pi)+.06*full*sin(v*3*pi);
            return V{x*1.09,y,z};
        };
        skin(16,6,lip,ivory,false);
        vector<Knot> line;
        for(int i=0;i<=12;i++){
            double u=i/12.;
            line.push_back({lip(u,.5)+Z*.021,.026+.024*sin(pi*u)});
        }
        sweep(line,recess,4,Y,false);
    }
    for(double s:{-1.,1.}) {
        if(detail){
            bead({s*.43,-1.47,3.13},{.27,.22,.35},ivory,7,4);
            bead({s*.371,-1.6,3.32},{.18,.075,.14},recess,6,3);
            bead({s*width*2.75,-.66,-.18},{.49,1.05,.59},ivory,7,5);
            bead({s*width*2.97,-.57,.15},{.22,.62,.32},sand,6,4);
        }
        // Carved lids, not round pupils pasted to the face.
        V inner{s*.49,-.13,2.84},outer{s*2.11,.08,1.94};
        auto lid=[&](double u,bool upper){
            return bez(inner,{s*.87,upper?.225:-.38,2.93},
                     {s*1.53,upper?.33:-.29,2.57},outer,u);
        };
        V iris{s*1.18,-.013,2.744};
        int k=steps(7,3);
        if(detail){
            sweep({{{s*.23,.38,3.03},.13},{{s*.94,.51,2.94},.24},
                   {{s*1.68,.67,2.56},.23},{{s*2.33,.46,1.85},.07}},ivory,6,Y);
            for(bool upper:{true,false}){
                vector<Knot> lash;
                for(int j=0;j<=k;j++){
                    double t=double(j)/k;
                    lash.push_back({lid(t,upper),(.026+.077*sin(pi*t))*(upper?1.:.77)});
                }
                sweep(lash,upper?sand:ivory,5,Y,false);
            }
        }
        for(int j=0;j<k;j++){
            double l=double(j)/k,r=double(j+1)/k;
            for(bool upper:{true,false}){
                V a=lid(l,upper),b=lid(r,upper);
                if((s>0)==upper)swap(a,b);
                tri(iris,a,b,luminous?ice:ivory);
            }
        }
        if(detail&&!luminous)
            bead(iris+V{-.12*s,-.013,.003},{.122,.13,.064},recess,6,3);
    }
}
void beard(bool longBeard) {
    if(!detail){
        sweep({{{0,-1.58,2.12},2.19,.51},{{0,-3.5,2.44},1.92,.64},
               {{.21,longBeard?-7.6:-5.6,3.84},.5}},linen,7);return;
    }
    for(double s:{-1.,1.}) {
        // Moustache swept down from the cheeks.
        sweep({{{0,-1.88,3.04},.169},{{s*.52,-2.01,3.11},.3,.69},
               {{s*1.17,-2.27,2.96},.3},{{s*1.67,-2.83,2.65},.15},
               {{s*1.55,-3.18,2.59},.018}},lock,6,Y);
    }
    for(int i=-4;i<=4;i++){
        double t=i*.25,k=abs(t),j=sin(i*1.83+.26),z=3.02-k*k*1.51;
        double y=(longBeard?-7.87:-5.81)+k*2.06+.39*j;
        sweep({{{2.36*t,-2.72+1.69*pow(k,3.),z-.56},.35},
               {{2.23*t,-3.24+k*.64,z+.04},.55},
               {{1.99*t+j*.15,-3.76,z+.52},.54},
               {{1.57*t-j*.17,y*.6-1.81,z+.85},.45},
               {{1.61*t+j*.18,y-.06,z+.97},.18},{{1.57*t+j*.37,y+.04,z+.88},.018}},
            i%2?lock:linen,6);
    }
}
void hair(Pose pose) {
    bool bound=pose==Herald||pose==Scribe;
    bead({0,1.57,-.87},{3.56,3.56,3.93},curl,steps(14,7),steps(9,4));
    if(!detail){
        bead({0,-1.08,-2.29},{3.58,4.48,2.94},curl,7,5);
        for(double d:{-1.,1.}){
            sweep({{{d*1.86,2.68,.34},1.7},{{d*2.89,.3,1.17},1.15},
                   {{d*3.07,-4.11,.25},.79}},curl,6);
        }
        return;
    }
    // Chiselled curling locks over a mass of hair, visible from the gorge.
    int n=bound?16:19;
    for(int i=0;i<n;i++){
        double a=.78+(tau-1.56)*i/(n-1),side=a<pi?-1:1;
        V r=ring(a),t=ring(a+pi*.5)*side;
        double end=(bound?-4.7:-3.16)-1.74*sin(a*.5)+.68*cos(1.82*i);
        V l=r*3.01+V{0,1.76,-.56},q=r*(bound?3.13:3.62)+V{0,end,-1.07};
        sweep({{l*.77+Y*1.22,.67},{l+r*.23+t*.29,.83},
               {l-Y*2.37+r*.59-t*.1,.83},{mix(l,q,.66)+r*.53-t*.34,.74},
               {q+r*.37+t*.11,.61},{q-t*.4-Y*.64,.37},{q-r*.24-t*.78-Y*.26,.04}},
              i%3==0?lock:curl,6);
    }
    for(double s:{-1.,1.})for(int j=0;j<4;j++){
        double b=j*.34;
        sweep({{{s*(.28+b),3.42+b,.51},.75},{{s*(.73+1.03*b),3.18+b,1.83},.83},
               {{s*(1.51+b),2.41+.77*b,2.42-b},.71},
               {{s*(2.61+b*.52),1.82-b*.33,1.77-.59*b},.59},
               {{s*(2.99+.4*b),.78-b*.68,1.17-.3*b},.28},
               {{s*2.76,.44-b*.62,1.02},.02}},j%2?curl:lock,6);
    }
    if(bound)bead({0,-1.4,-4.18},{2.58,2.87,1.62},ivory,9,6);
}


void hood(Pose pose) {
    // Open-front mantle with a folded lip. The lining returns under the
    // ridge at the forehead and under both edges all the way to the chest.
    const bool severe=pose==Vigil;
    struct Hood {double y,w,d,opening,z;};
    const vector<Hood> rows=detail?vector<Hood>{
        {-8.27,6.24,5.4,.53,.29},{-6.61,6.07,5.01,.66,.24},
        {-4.66,5.04,4.66,.82,.17},{-2.87,4.81,4.73,.85,.08},
        {-.73,4.43,5.12,.86,-.02},{.95,4.35,5.36,.79,-.06},
        {2.35,4.04,5.18,.64,-.1},{3.46,3.43,4.79,.5,-.24},
        {4.27,2.87,4.26,.29,-.42},{4.97,2.26,3.55,.03,-.56},
        {5.54,1.22,2.04,0,-.86},{5.76,.06,.09,0,-.92}}:vector<Hood>{
        {-8.27,6.24,5.4,.53,.29},{-3.33,4.97,4.77,.84,.11},
        {.94,4.36,5.36,.79,-.06},{4.57,2.84,4.19,0,-.38},{5.76,.08,.11,0,-.92}};
    const int h=int(rows.size())-1;
    auto at=[&](double u,double v){
        auto f=rows[size_t(round(v*h))];
        double a=f.opening+(tau-2*f.opening)*u;
        double w=1+.087*pow(1.-v,1.8)*cos(10*a+v*.9);
        double tail=.54*pow(max(0.,cos(a)),2.)*sin(pi*v);
        return V{sin(a)*f.w*w,f.y-tail,f.z+cos(a)*f.d*w};
    };
    int n=steps(36,10);
    skin(n,h,at,pose==Keeper?linen:ivory,false);
    if(detail){
        skin(n,h,[&](double u,double v){V p=at(u,v);return V{p.x*.93,p.y-.17,p.z*.91};},sand,false,true);
    }
    for(double u:{0.,1.}){
        vector<Knot> rim, border;
        for(int j=0;j<h;j++){
            V p=at(u,double(j)/h);
            rim.push_back({p,j==0?.18:.37});
            border.push_back({p+V{(u==0?1:-1)*.072,-.04,.329},.121});
        }
        sweep(rim,linen,steps(8,4));
        if(detail)sweep(border,edgeGold,5);
    }
    if(detail)for(double d:{-1.,1.}){
        V p{d*3.42,-1.65,2.89};
        cord(p,p+V{d*.2,-3,.62},{d*5.17,-6.56,3.56},{d*4.83,-8.88,3.13},.18,.73,milk);
        if(!severe)cord({d*2.89,2.8,1.39},{d*3.01,-.18,2.2},{d*2.7,-4.93,2.92},{d*3.76,-6.85,3.7},.53,.18,lock);
    }
}
void diadem(bool open) {
    for(double s:{-1.,1.}){
        V p{0,1.53,3.35},e{s*3.16,2.05,.45};
        sweep({{p,.2},{{s*1.69,1.94,2.86},.29},{{s*2.75,2.03,1.72},.24},{e,.16}},oldGold,steps(6,4),Y);
        if(detail)for(int j=0;j<4;j++){
            double a=.22+j*.28; V q=ring(a*s)*3.42+V{0,1.56+.3*sin(a),-.06};
            leaf(q,q+Y*(.73+.5*cos(a))+X*(s*.41),ring(a*s),.23,edgeGold);
        }
    }
    jewel({0,1.83,3.38},.62,edgeGold);
    if(detail)jewel({0,1.84,3.64},.46,open?ice:inlay);
}
void helmet() {
    int n=steps(22,8);
    skin(n,steps(6,3),[](double u,double v){
        double t=v*pi*.49, a=u*tau;
        return V{3.69*cos(t)*sin(a),1.3+4.51*sin(t)-pow(1.-v,2.)*(1.-cos(a)),
             4.12*cos(t)*cos(a)-.44};
    },ivory);
    for(double s:{-1.,1.}){
        V temple{s*3.21,.18,1.31};
        sweep({{{0,1.34,3.69},.3},{{s*2.08,1.24,3.26},.31},{temple+Y*.38,.46},
               {{s*3.3,-1.37,1.02},.59,2.89},{{s*2.48,-3.47,1.93},.54,2.28},
               {{s*2.05,-4.21,2.49},.22,.68}},linen,steps(8,4));
        if(detail){
            cord({0,1.27,3.86},{s*2.92,2.07,3.61},{s*3.95,.14,1.06},
                 {s*3.51,-.21,-1.78},.207,.31,oldGold,7);
            for(int j=0;j<4;j++){
                V p{s*(1.32+.46*j),1.59-j*.11,3.59-.417*j};
                leaf(p,p+V{s*.4,1.6,-.52},{s*.6,0,.8},.24,edgeGold);
            }
        }
    }
    // A comb of carved horsehair over the curved helmet.
    int k=steps(22,7);
    auto crest=[](double u,double t,double x){
            double a=-.94+2.61*u,r=4.61+t*(2.22+1.57*u);
            return V{x,1.08+cos(a)*r-u*u*2.96,-.47-sin(a)*r};
    };
    for(int i=0;i<k;i++){
        double a=double(i)/k,b=double(i+1)/k;
        Paint c=i%4==0?lock:ivory;
        for(double x:{-.68,.68}){
            double l=x>0?a:b,r=x>0?b:a;
            quad(crest(l,0,x),crest(r,0,x),crest(r,1,x),crest(l,1,x),c);
        }
        quad(crest(a,1,-.68),crest(a,1,.68),crest(b,1,.68),crest(b,1,-.68),milk);
        if(detail)shaft(crest(a,0,0),crest(b,0,0),.8,.8,oldGold,6,false);
    }
    for(double u:{0.,1.}){
        double x=u?-.68:.68;
        quad(crest(u,0,-x),crest(u,0,x),crest(u,1,x),crest(u,1,-x),linen);
    }
    medal({0,2.5,3.68},.94,inlay);
}
void portrait(Pose pose) {
    bool elder=pose==Reader||pose==Warden||pose==Vigil||pose==Atlas;
    double turn[]={.28,-.24,.34,-.21,.46,-.3,.106,-.117,0.};
    Local head({0,45.67,1.37},turn[pose],pose==Herald?.968:1.);
    face(pose);
    switch(pose){
        case Sentinel: helmet();break;
        case Keeper: case Dawn: case Vigil: hood(pose);diadem(pose>=Dawn);break;
        default: hair(pose); if(pose!=Reader&&pose!=Warden)diadem(pose==Atlas);
    }
    if(detail&&pose==Scribe) {
        // A laurel crown over the bound hair.
        for(double s:{-1.,1.})for(int i=0;i<9;i++){
            double a=s*(.34+i*.28);
            V p=ring(a)*3.88+V{0,1.81+.41*cos(a),-.38};
            leaf(p,p+ring(a-s*pi*.5)*1.47+Y*1.51+ring(a)*.27,ring(a),.52,edgeGold);
        }
    }
    if(detail&&pose==Warden){
        for(double s:{-1.,1.}){
            cord({s*3.06,.47,1.63},{s*4.81,-2.77,2.34},{s*3.34,-4.13,2.8},
                 {s*4.09,-6.09,3.37},.84,.43,lock,6,7);
            drum(s*4.,-5.89,3.26,.61,.54,oldGold,8);
        }
    }
    if(elder)beard(pose!=Atlas);
}


void habit(Pose pose){
    bool colossus=pose>=Dawn,martial=pose==Sentinel||pose==Warden;
    double side=(pose==Vigil||pose==Reader||pose==Keeper)?-1.:1.;
    double sway=side*(pose==Atlas?.49:1.);
    // Weight on one leg, the free foot making a separate ridge below the
    // knee. Sweep the pleats over the knee instead of flaring a straight cone.
    struct Skirt {double y,w,d,x,z,flute,turn,knee;};
    vector<Skirt> folds={
        {1.09,7.88,5.23,-.34,.31,.178,-.18,.03},
        {1.56,7.89,5.27,-.34,.36,.181,-.18,.05},
        {2.68,7.41,5.1,-.34,.35,.15,-.16,.12},
        {4.3,7.1,4.95,-.39,.27,.176,-.14,.36},
        {9.6,6.53,4.88,-.28,.26,.178,-.1,.87},
        {13.76,6.31,4.84,.06,.29,.119,.028,1.39},
        {16.26,6.14,4.69,.42,.29,.089,.048,1.26},
        {21.66,6.0,4.59,.94,.17,.12,.21,.57},
        {24.85,6.11,4.68,1.,.14,.074,.31,.26},
        {27.54,5.47,4.29,.98,.08,.074,.39,.06},
        {29.73,5.26,4.21,.86,.04,.055,.48,0}};
    if(!detail)folds={folds[0],folds[5],folds[8],folds.back()};
    int h=int(folds.size())-1;
    auto skirt=[&](double u,double v){
        auto q=folds[size_t(round(v*h))];
        double a=u*tau,t=a+sway*q.turn;
        double f=cos(8*a+.5)+.47*cos(12*a-2.1)+.31*sin(5*a+.9);
        double k=1+q.flute*f*(1.-.63*pow(v,.67));
        double front=pow(max(0.,cos(t)),3.),knee=front*max(0.,.59-sway*sin(t));
        double hem=(.73*cos(3*t+1.02)+.19*sin(5*t)+.45*knee)*pow(1.-v,3.);
        return V{sway*q.x+q.w*sin(t)*k,q.y+hem,q.z+q.d*cos(t)*k+q.knee*knee*.73};
    };
    int n=steps(56,12);
    skin(n,h,skirt,milk);
    for(int i=0;i<n;i++){
        V a=skirt(double(i)/n,0),b=skirt(double(i+1)/n,0);
        quad(a-Y*.31,b-Y*.31,b,a,detail?oldGold:ivory);
        tri({0,.04,0},b-Y*.31,a-Y*.31,linen);
    }
    for(double d:{-1.,1.}){
        Local foot({d*3.,.02,-d*side*1.27},d*.21);
        bead({0,1.05,3.91},{1.84,1.03,3.86},ivory,steps(10,5),steps(5,3));
        if(detail){
            for(int j=-2;j<=2;j++)
                bead({j*.54,.82,6.96-.16*j*j-d*j*.14},{.46,.56,.87},milk,6,4);
            sweep({{{-1.48,.5,5.7},.21},{{-.69,1.72,5.38},.22},{{.62,1.76,5.35},.22},{{1.44,.46,5.74},.21}},oldGold,5);
        }
    }
    // A second, heavier layer drawn from one hip across the free leg.
    auto apron=[&](double u,double v){
        double a=-1.44+u*2.88,s=sin(a),c=cos(a);
        double drape=pow(.5-.5*side*s,1.28);
        double y=26.28-(1-v)*(martial?7.82:6.5+10.*drape+2.29*c)+.73*side*s;
        double f=sin(v*7*pi+2.17*side*s*(1.-v)+.63);
        double r=(.46*f+.13*cos(10.*a))*c;
        return V{.7*sway+(6.87+(1.-v)*1.79)*s+r*s,y,
                 (5.48+(1.-v)*2.13+r)*c+.52+pow(1.-v,2.)*.56-.92*pow(abs(s),7.)};
    };
    skin(steps(20,7),steps(20,2),apron,ivory,false);
    // Close the back and cut edges of the sash. A visitor looking up
    // from the gorge sees both surfaces.
    if(detail){
        auto lining=[&](double u,double v){auto p=apron(u,v);return V{p.x*.96,p.y+.06,p.z-.19};};
        skin(20,20,lining,linen,false,true);
        for(int i=0;i<20;i++){
            double a=i/20.,b=(i+1)/20.;
            quad(apron(a,0),lining(a,0),lining(b,0),apron(b,0),linen);
            quad(apron(1,a),lining(1,a),lining(1,b),apron(1,b),ivory);
            quad(apron(0,b),lining(0,b),lining(0,a),apron(0,a),ivory);
        }
    }
    if(!detail){
        vector<Knot> trim;
        for(int i=0;i<=7;i++)trim.push_back({apron(i/7.,0),.28});
        sweep(trim,oldGold,3,Y,false);
    }
    if(detail)for(double v:{0.,.074}){
        vector<Knot> border;
        for(int i=0;i<=20;i++)border.push_back({apron(i/20.,v)+Z*.048,v==0?.14:.086});
        sweep(border,v==0?oldGold:edgeGold,4,Y);
    }
    // Sculpted cuirass / tunic, girdle and a pair of offset shoulder pins.
    sweep({{{sway,25.3,0},5.49,.84},{{sway,29.7,0},5.62,.83},
           {{sway*.51,34.09,.13},6.84,.81},{{.11,37.82,.03},7.93,.72},
           {{0,39.94,-.41},6.69,.62},{{0,40.94,-.36},3.12,.99}},martial?linen:ivory,steps(18,9));
    sweep({{{.11,39.84,.29},2.78},{{0,42.31,.71},2.26},{{0,44.43,.75},2.62}},ivory,steps(10,5));
    auto belt=[&](double u,double v){
        double a=(u-.5)*3.68;
        double r=7.25-.46*v,waist=sway*(.77+.23*cos(a));
        return V{waist+sin(a)*r,25.9+v*2.8-.38*cos(a),cos(a)*r*.882+.34};
    };
    skin(steps(18,8),1,belt,oldGold,false);
    if(detail)for(double v:{0.,1.}){
        vector<Knot> goldHem;
        for(int i=0;i<=18;i++)goldHem.push_back({belt(i/18.,v),.145});
        sweep(goldHem,edgeGold,4,Y);
    }
    medal({sway,27.02,6.79},1.47,inlay);
    // Long two-sided mantle, including the silhouette as seen from behind.
    auto cape=[&](double u,double v){
        double t=2*u-1,c=cos(pi*t*.5),z=sin(pi*t*.5);
        double f=sin(9.6*pi*u+v*1.94+.35)+.32*cos(15*pi*u-.86*v);
        double fall=.81*(sin(4.3*pi*u)+1.3)+.94*t*side+.41*f;
        double lift=martial?5.9:(colossus?1.15:.25);
        double span=(8.9+.48*colossus)+1.36*cos(v*5.72)-1.3*v*v;
        return V{z*(span+.49*f)-.73*sway*(1.-v),
              (lift+fall)*(1.-v)+v*(41.89-2.36*abs(t))+.66*sin(pi*v)*c*f,
              -(7.23+1.52*(1-v)+.67*f)*c+.19+1.61*pow(v,7.)*c-.76*t*t};
    };
    int m=steps(32,10),j=steps(8,3);
    skin(m,j,cape,cloak,false,true);
    auto reverse=[&](double u,double v){auto p=cape(u,v);return V{p.x*.956,p.y+.03,p.z+.39};};
    skin(m,j,reverse,linen,false);
    for(int i=0;i<m;i++){
        double a=double(i)/m,b=double(i+1)/m;
        quad(cape(b,1),cape(a,1),reverse(a,1),reverse(b,1),milk);
    }
    for(double u:{0.,1.}){
        vector<Knot> border;
        for(int i=0;i<=j;i++)border.push_back({cape(u,double(i)/j),.36});
        sweep(border,ivory,steps(6,4));
    }
    if(!detail)for(double s:{-1.,1.}){
        cord({s*6.6,39.91,-3.11},{s*5.92,34.14,-6.46},{s*4.11,32.54,-9.07},{0,32.74,-8.12},.45,.42,oldGold,4,3);
    }
    if(detail){
        vector<Knot> seam;
        for(int i=0;i<=m;i++)seam.push_back({cape(double(i)/m,1)+Z*.38,.83,.84});
        sweep(seam,ivory,7,Y);
        vector<Knot> rim;
        for(int i=0;i<=m;i++)rim.push_back({cape(double(i)/m,0),.204});
        sweep(rim,oldGold,5,Y);
        for(int s:{-1,1}){
            V p{s*6.4,39.8,-3.16},q{0,32.74,-7.73};
            cord(p,p+V{0,-1.81,-2.23},q+V{s*3.47,.32,-.85},q,.24,.17,edgeGold,7);
        }
        Local back({0,32.43,-7.76},pi);
        medal({},1.72,inlay);
    }
    // The collar sits above the crossed folds, so the jaw casts into
    // a recess even when viewed from the top of the staircase.
    if(detail){
        sweep({{{0,38.91,.26},5.51,.87},{{0,40.28,.4},4.24,.86},
               {{0,40.74,.48},3.08,.96}},linen,16,X,false);
        for(int k=0;k<3;k++) for(double s:{-1.,1.}){
            double rise=martial?.06:s*(pose==Reader?.87:-.64);
            V p{s*5.11,40.97,1.76},q{0,39.62-.91*k,5.73-.16*(2-k)};
            cord(p,p+V{s*.41,.31,2.82},{s*1.13,q.y+rise,5.21},q,
                 .51,k==2?.16:.48,k==2?oldGold:(k==0?milk:ivory),6,6);
            if(s>0)bead(q,k==2?V{.23,.159,.16}:V{.47,.47,.47},k==2?oldGold:ivory,8,4);
        }
        if(pose!=Reader&&pose!=Warden&&pose!=Vigil&&pose!=Atlas)
            medal({0,37.51,5.96},martial?1.79:1.14,inlay,colossus);
        for(int i=0;i<7;i++){
            double a=(i-3)*.37;
            V p=belt(.5+a/3.68,.5)+Z*.06;
            if(i!=3)bead(p,{.27,.39,.32},edgeGold,6,3);
        }
    }
    for(double s:{-1.,1.}){
        V p{s*6.53,39.45,3.92};
        for(int i=0;i<steps(3,2);i++){
            V q{s*6.67,40.16-i*.52,2.33},r{0,35.68-i*1.64,5.7};
            cord(q,p+V{0,-i*.31,1.14},r+V{s*3.84,.61,.22},r,.89,.4,i==2?linen:milk,steps(6,3),steps(6,4));
        }
        medal(p+Z*1.04,1.76,inlay,colossus);
        if(detail&&martial)for(int i=0;i<3;i++){
            V q=p+V{s*i*.61,-.63,.23};
            leaf(q,q+V{s*(.59+i*.45),-2.89+i*.57,.41},Z,.38,oldGold);
        }
    }
    if(detail&&!martial){
        // The loose end of the mantle passes over the belt on one side.
        double s=side;
        auto silk=[&](double u,double v){
            double a=(u-.5),f=sin(tau*u*2.14+1.06*v)+.21*sin(11.*u);
            V p=bez({s*7.34,5.91,4.68},{s*10.07,17.61,4.61},
                    {s*4.07,30.23,6.74},{s*6.53,39.67,3.06},v);
            return p+V{a*(4.12-v-1.26*v*v),a*(1.-v)*4.79*s+.27*f,v*.24+.79+f*.48-s*a*(2.57-1.6*v)};
        };
        skin(14,11,silk,linen,false);
        skin(14,11,[&](double u,double v){return silk(u,v)-Z*.19;},ivory,false,true);
        for(int i=0;i<14;i++){
            V a=silk(i/14.,0),b=silk((i+1)/14.,0);
            quad(a,a-Z*.19,b-Z*.19,b,oldGold);
        }
        for(double u:{0.,1.}){
            vector<Knot> edging;
            for(int j=0;j<=11;j++)edging.push_back({silk(u,j/11.),.141});
            sweep(edging,u==0?oldGold:milk,5);
        }
    }
    if(detail&&martial)for(int k=-2;k<=2;k++){
        double a=k*.43;
        V p={sway+sin(a)*8.04,26.31,cos(a)*7.18+.61};
        leaf(p,p+V{.52*k,-7.98+.51*abs(k),2.03},ring(a),1.57,linen);
    }
}


// Fitted sleeves and a flared cuff. The elbow, wrist, heel of the palm and
// fingertips are specified by the pose, rather than rotating a single arm.
void arm(double s,V elbow,V wrist,bool armored=false) {
    V a{s*6.54,38.51,.38},f=(elbow-a).unit(),t=(wrist-elbow).unit();
    int n=steps(12,6);
    sweep({{a-f*2.19,2.14},{a-f*.59,3.37},{a+f*2.44,3.21},
           {mix(a,elbow,.68),2.69},{elbow-f*.86,2.48},{elbow+f*.55,1.78}},ivory,n);
    bead(elbow,{2.41,2.43,2.51},ivory,n,steps(6,3));
    if(detail){
        for(int j=0;j<(armored?3:1);j++){
            double r=armored?3.98-j*.31:3.91;
            V p=a+f*(.67+j*1.44);
            sweep({{p-f*2.63,r*.64},{p-f*.76,r*.95},{p+f*.41,r},
                   {p+f*1.11,r*.86}},armored?linen:milk,n);
            if(armored||j==2)sweep({{p+f*.34,r*1.017},{p+f*.68,r*.976}},oldGold,n,X,false);
        }
    }
    sweep({{elbow-t*.82,1.93},{elbow+t*1.36,2.44},{mix(elbow,wrist,.41),2.25},
           {mix(elbow,wrist,.71),1.77},{wrist,1.34},{wrist+t*.57,1.38}},milk,n);
    V cuff=mix(elbow,wrist,.51);
    sweep({{cuff,2.32},{cuff+t*.33,2.39},{wrist-t*.82,1.84},
           {wrist-t*.46,1.63}},armored?oldGold:linen,steps(12,5));
    if(detail){
        shaft(cuff,cuff+t*.37,2.44,2.52,edgeGold,n,false);
        shaft(wrist-t*.93,wrist-t*.58,1.99,1.91,edgeGold,n,false);
        shaft(mix(cuff,wrist,.47),mix(cuff,wrist,.58),2.24,2.14,inlay,n,false);
    }
}
void palm(V wrist,V fingers,V normal,double thumb,double bend=1.) {
    V u=fingers.unit(),v=normal.cross(u).unit(),w=u.cross(v);
    V knuckle=wrist+u*2.31+w*.16;
    sweep({{wrist-u*.4,1.17,.72},{wrist+u*.89,1.56,.64},{knuckle,1.5,.56}},
          ivory,steps(10,5),v);
    if(!detail){
        sweep({{knuckle,1.5,.5},{knuckle+u*1.73+w*(.63*bend),1.12,.5}},ivory,5,v);return;
    }
    for(int i=0;i<4;i++){
        double x=i-1.5,k=abs(x)*.21;
        V p=knuckle+v*(x*.687)-u*.26;
        sweep({{p,.42},{p+u*(1.04-k*.27)+w*(bend*.07)+v*(x*.042),.39},
          {p+u*(1.87-k)+w*(bend*.34)+v*(x*.062),.33},
          {p+u*(2.44-k)+w*(bend*.83)+v*(x*.096),.265},
          {p+u*(2.52-k)+w*(bend*1.06)+v*(x*.11),.11}},milk,6,v);
    }
    V d=v*thumb;
    sweep({{wrist+u*.76+d*.79,.72},{wrist+u*1.24+d*1.41+w*.54,.58},
           {wrist+u*2.04+d*1.78+w*.92,.46},{wrist+u*2.67+d*1.74+w*1.14,.38},
           {wrist+u*2.79+d*1.65+w*1.28,.13}},ivory,6);
}
void grasp(V p,double s){
    bead(p-Z*.46,{1.73,1.65,1.31},ivory,steps(8,5),steps(5,3));
    if(!detail){
        bead(p+Z*.55,{1.4,1.79,.93},ivory,6,3);
        return;
    }
    for(int i=-1;i<=2;i++){
        V q=p+Y*((i-.5)*.734);
        sweep({{q+X*(1.24*s)-Z*.61,.57},{q+X*(1.35*s)+Z*.37,.52},
            {q+X*(.5*s)+Z*1.14,.44},{q-X*(.67*s)+Z*.97,.37},
            {q-X*(1.03*s)+Z*.47,.08}},milk,6,Y);
    }
    sweep({{p-X*(1.21*s)-Z*.63,.61},{p+V{-1.22*s,1.02,.16},.61},
           {p+V{-.39*s,1.37,1.11},.49},{p+V{.43*s,.93,1.33},.12}},ivory,7);
}
void reliquary(){
    for(double d:{-1.,1.}){
        V wrist{d*4.59,27.11,9.84};
        arm(d,{d*9.34,29.91,3.07},wrist,true);
        palm(wrist,{-d,.17,.19},{0,1,0},-d,.94);
    }
    // The crystal floats between the open prongs of a sun-shaped standard.
    Local standard({0,0,1.63});
    int n=steps(12,6);
    shaft({0,0,8},{0,28.6,8},.62,.74,oldGold,n);
    drum(0,.02,8,1.08,1.37,oldGold,n,.86);
    drum(0,28.2,8,1.04,1.36,gold,n,2.37);
    jewel({0,32.72,8.1},2.16,ice);
    lamp({0,32.6,10},14);
    if(!detail){
        for(double s:{-1.,1.})
            cord({0,28.69,8.13},{s*4.26,28.97,8.11},{s*5.33,33.47,8.03},{s*1.21,36.91,8.05},
                 .65,.41,edgeGold,5,3);
        return;
    }
    for(double d:{-1.,1.}){
        cord({0,28.69,8.13},{d*4.26,28.97,8.11},{d*5.33,33.47,8.03},
             {d*1.21,36.91,8.05},.59,.07,edgeGold,10,6);
        cord({0,28.74,8.08},{d*2.74,29.71,8.1},{d*4.01,31.74,8.1},
             {d*3.12,34.27,8.09},.46,.07,oldGold,8,6);
        for(int j=0;j<4;j++){
            double a=-.88+j*.53;
            V v{d*cos(a),sin(a),0},p=V{0,32.59,8.03}+v*3.35;
            leaf(p,p+v*(j==2?2.93:1.97),Z,.48,edgeGold);
        }
    }
    for(double y:{1.42,3.19,6.08,21.43,24.51,25.3})
        drum(0,y,8,.91,.49,edgeGold,10,.87);
    medal({0,23.12,8.62},1.72,inlay,true);
}
void globeBearer(){
    // The fingers follow meridians on the actual globe. Bring the palms
    // slightly forward so the grip reads from the terraces below.
    for(double side:{-1.,1.}){
        auto arc=[&](double y,double a,double height){
            double r=17.45+height,h=y-68.2,rho=sqrt(r*r-h*h);
            return V{side*rho*cos(a),y,rho*sin(a)};
        };
        V wrist=arc(57.47,.472,.76),across{-side*sin(.472),0,cos(.472)};
        arm(side,{side*12.62,47.3,3.41},wrist,true);
        sweep({{wrist-Y*.6,1.25,.79},{arc(58.23,.472,.67),1.71,.59},
               {arc(59.76,.472,.59),1.79,.46}},ivory,steps(11,6),across);
        if(detail){
            for(int i=0;i<4;i++){
                double t=i-1.5,a=.472+t*.051;
                double end=62.59-.28*t*t+.16*t;
                sweep({{arc(59.51,a,.6),.48},{arc(60.54,a+t*.012,.46),.45},
                       {arc(61.36,a+t*.016,.48),.4},{arc(end,a+t*.022,.31),.31},
                       {arc(end+.22,a+t*.02,.23),.11}},milk,6,across);
            }
            sweep({{arc(58.32,.545,.65),.63},{arc(58.81,.591,.62),.57},
                   {arc(59.65,.636,.51),.45},{arc(60.28,.641,.36),.31},
                   {arc(60.49,.64,.29),.07}},ivory,7);
        }else sweep({{arc(59.42,.472,.59),1.78,.46},{arc(62.26,.472,.41),1.44,.4}},milk,5,across);
    }
}

void sentinel(){
    arm(1,{10,29.79,1.21},{9.38,31.14,7.41},true);
    grasp({9.64,31.36,8.48},1);
    arm(-1,{-9.44,28.37,1.48},{-7.84,24.21,6.89},true);
    int n=steps(12,6);
    V foot{7.58,0,5.25},point{11.15,55.1,10.89};
    shaft(foot,point,.59,.65,oldGold,n);
    for(int i:{0,1,2})
        shaft(mix(foot,point,.88+i*.043),mix(foot,point,.902+i*.043),1.04,1.06,edgeGold,n);
    shaft(point-Y*.71,point+Y*1.24,.5,1.89,edgeGold,n,false);
    shaft(point+Y*1.24,point+Y*8.37,1.89,0,milk,n,false);
    // Lenticular shield with a bevelled rim, radial leaves and rivets.
    Local disc({-8.12,23.91,8.18},-.23);
    shaft(Z*(-1.),{},8.01,9.,linen,steps(24,9));
    shaft({},Z*.71,9.13,8.74,oldGold,steps(24,9));
    shaft(Z*.71,Z*2.11,8.74,2.07,ivory,steps(24,9));
    medal(Z*2.18,2.18,inlay);
    if(!detail){
        for(int j=0;j<8;j++){
            V v=dial(tauStep(j,8));
            tri(Z*2.32+v*1.61+v.cross(Z)*.97,Z*1.34+v*7.17,Z*2.32+v*1.61-v.cross(Z)*.97,oldGold);
        }
        return;
    }
    for(int j=0;j<16;j++){
        V v=dial(tauStep(j,16)),q=v*8.61+Z*.88;
        bead(q,{.31,.31,.24},gold,6,3);
        leaf(v*1.83+Z*2.24,v*(j%2?4.59:7.07)+Z*(j%2?1.74:1.17),Z,.71,oldGold);
    }
    band(Z*1.04,7.68,8.32,0,tau,edgeGold,32);
}
void reader(){
    for(double s:{-1.,1.}){
        V wrist{s*6.92,29.67,8.05};
        arm(s,{s*9.14,29.03,1.32},wrist);
        palm(wrist,{-s*.68,.34,.67},{0,1,0},s,.6);
    }
    // Two angled stacks of leaves, clasped in a gold-edged binding.
    V o{0,31.04,9.72},up{0,.824,-.566},front{0,.566,.824};
    for(double s:{-1.,1.}){
        V d=X*(s*6.44)+front*1.73;
        block(o+d*.5,d*s,up*8.47,front*.51,oldGold);
        block(o+d*.5-front*.61,d*(s*.96),up*7.99,front*.88,milk);
        if(!detail){
            block(o+d*.5+front*.35,d*(s*.81),up*7.51,front*.24,milk);
            for(int i=-1;i<=1;i++)block(o+d*.5+up*(i*1.39)+front*.53,d*(s*.53),up*.44,front*.12,recess);
        }
        if(detail){
            block(o+d*.5+front*.289,d*(s*.86),up*7.66,front*.22,inlay);
            block(o+d*.5+front*.42,d*(s*.78),up*7.21,front*.11,linen);
            for(double end:{-1.,1.}){
                block(o+d*.5+up*(end*3.28)+front*.52,d*(s*.74),up*.18,front*.13,edgeGold);
                block(o+d*.5+up*(end*2.7)+front*.53,d*(s*.47),up*.12,front*.07,oldGold);
            }
            for(int i=-2;i<=2;i++)
                block(o+d*.5+up*(.49*i)+front*.52,d*(s*(i==0?.51:.34)),up*.176,front*.11,oldGold);
        }
    }
    shaft(o-up*4.36,o+up*4.36,.61,.61,oldGold,steps(10,5));
}
void herald(){
    // A chronicler presenting an orrery. The other hand holds a scroll.
    V wrist{12.62,41.47,5.41};
    arm(1,{10.67,33.78,3.38},wrist);
    palm(wrist,{.66,.42,.62},{0,1,0},-1,.77);
    arm(-1,{-9.85,27.69,1.41},{-6.53,25.84,6.87});
    V hand{-6.34,25.74,7.81};grasp(hand,-1);
    V axis={.31,.95,-.15};
    shaft(hand-axis*6.27,hand+axis*6.22,1.12,1.12,milk,steps(10,5));
    for(double d:{-1.,1.})
        shaft(hand+axis*(d*5.7),hand+axis*(d*6.36),1.35,1.29,oldGold,steps(10,5));
    V c{14.16,48.06,6.82};int n=steps(21,9);
    bead(c,{2.09,2.09,2.09},edgeGold,steps(12,6),steps(8,4));
    for(int j=0;j<steps(3,2);j++){
        V u=j==1?V{.5,-.86,0}:X,v=j==0?Y:(j==1?Z:V{0,.31,.95});
        vector<Knot> orbit;
        for(int i=0;i<=n;i++){
            double a=tauStep(i,n);
            orbit.push_back({c+(u*cos(a)+v*sin(a))*(4.16-.29*j),detail?.251:.41});
        }
        sweep(orbit,oldGold,steps(5,3),X,false);
    }
    shaft(c-Y*5.2,c+Y*5.,.34,.34,oldGold,steps(7,4));
    jewel(c+Y*5.42,.76,edgeGold);
}
void keeper(){
    arm(-1,{-9.42,29.03,1.39},{-9.43,32.04,6.22});
    grasp({-9.52,32.12,7.04},-1);
    V c{-9.63,49.41,7.47};
    shaft({-8.92,0,6.16},c-Y*1.86,.6,.65,oldGold,steps(10,5));
    for(double d:{-1.,1.}){
        cord(c-Y*4.51,c+V{d*4.43,-1.94,0},c+V{d*3.18,1.26,0},
          c+Y*4.22,.66,.13,edgeGold,steps(9,4),steps(7,4));
    }
    jewel(c,1.42,edgeGold);
    V wrist{3.59,33.11,6.63};
    arm(1,{9.67,28.66,2.78},wrist);
    palm(wrist,{-.91,.44,.07},{0,0,-1},1,.29);
}
void scribe(){
    // A narrow tablet balanced on the far palm. On the near side a large
    // stone quill is held upright, clear of the cheek in profile.
    V wrist{7.64,29.07,7.49};
    arm(1,{10.02,28.64,2.28},wrist);
    palm(wrist,{-1,.08,.73},Y,-1,.69);
    V c{5.26,35.41,9.13};
    {
        Local tablet(c,-.32);
        box(0,0,0,7.3,11.78,1.19,oldGold);
        box(0,0,.62,6.47,10.96,.24,ivory);
        if(!detail)medal({0,1.82,.99},2.,inlay);
        if(detail){
            box(0,0,.81,6.1,10.46,.18,linen);
            medal({0,2.22,.99},2.19,inlay);
            for(int i=0;i<4;i++)box(0,-1.26-i*.8,.95,4.36-.52*(i%3),.18,.14,oldGold);
            for(double d:{-1.,1.})box(0,d*5.68,.43,7.55,.62,.67,edgeGold);
        }
    }
    arm(-1,{-10.51,29.24,1.28},{-8.45,33.02,6.37});
    V hand{-8.21,33.36,7.32};grasp(hand,-1);
    V start=hand+V{.18,-3.76,.37},tip=hand+V{-6.63,16.82,-.59};
    auto pen=[&](double t){return bez(start,hand+Y*1.42,hand+V{-1.47,13.43,-1.58},tip,t);};
    cord(start,hand+Y*1.42,hand+V{-1.47,13.43,-1.58},tip,.46,.17,oldGold,steps(13,5));
    for(double s:{-1.,1.}){
        int n=steps(13,4);
        auto fan=[&](double u,double v){
            double t=.342+.658*v;
            V p=pen(t);
            double width=pow(sin(pi*v),.67)*(s>0?1.86:2.56);
            return p+V{s*u*width,.72*u+(.26+.23*s)*u*width,-.53*u-.26*sin(u*pi)*s};
        };
        skin(steps(4,1),n,fan,milk,false,s<0);
        skin(steps(4,1),n,fan,linen,false,s>0);
        if(detail)for(int j=1;j<n;j++){
            V p=fan(.05,(j-1.)/n),q=fan(.95,double(j)/n);
            shaft(p+Z*.11,q+Z*.083,.11,.045,oldGold,4,false);
        }
    }
}
void warden(){
    // The point rests on the plinth, with two hands crossing the hilt.
    double z=10.32;
    for(double s:{-1.,1.}){
        V graspAt{0,30.87+s*1.62,z};
        arm(s,{s*9.76,29.54,2.27},{s*2.39,graspAt.y-.33,z-.93},true);
        grasp(graspAt,s);
    }
    V low{0,.01,z};
    // Ridge down the blade with a layered crossguard at the shoulders.
    for(int j=0;j<4;j++){
        auto point=[&](int i,double h,double r){
            V v=ring(i*pi*.5);return low+V{v.x*r,h,.39*v.z*r};
        };
        V a=point(j,4.11,1.91),b=point(j+1,4.11,1.91);
        tri(low,b,a,linen);
        quad(a,b,point(j+1,25.88,2.43),point(j,25.88,2.43),j%2?milk:ivory);
    }
    int n=steps(10,5);
    shaft(low+Y*25,low+Y*35.38,.93,.83,inlay,n);
    for(double s:{-1.,1.}){
        V p{s*5.84,25.69,z+.09};
        sweep({{{0,25.96,z},1.35},{{s*3.71,26.8,z},1.06},{p,.71},
            {p+V{s*.87,-1.37,0},.09}},oldGold,n,Y);
        if(detail){
            leaf({s*.28,25.47,z+.79},{s*4.9,27.14,z+.89},Z,.73,edgeGold);
            if(s>0)leaf({0,23.63,z+.94},{0,5.81,z+.97},Z,.51,oldGold);
        }
    }
    medal({0,25.55,z+1.29},2.07,inlay);
    jewel({0,35.63,z},1.69,edgeGold);
}
void pedestal(){
    box(0,.66,0,17.67,1.32,17.67,linen);
    box(0,1.72,0,16.84,.81,16.84,oldGold);
    box(0,6.89,0,14.53,9.55,14.53,sand);
    box(0,11.88,0,16.21,1.31,16.21,ivory);
    box(0,12.82,0,17.79,.62,17.79,oldGold);
    box(0,13.8,0,18.44,1.38,18.44,milk);
    drum(0,14.46,0,11.13,.95,ivory,steps(20,9),10.89);
    for(int j=0;j<4;j++){
        Local side({},j*pi*.5);
        if(!detail){medal({0,6.9,7.83},2.16,recess);continue;}
        box(0,6.76,7.34,11.42,7.26,.38,linen);
        for(double s:{-1.,1.}){
            box(s*6.42,6.81,7.49,1.22,9.44,.65,ivory);
            box(0,6.76+s*3.58,7.56,11.55,.34,.22,oldGold);
            for(int i=0;i<5;i++){
                double a=-1.21+i*.49;
                V p{s*3.48*cos(a),6.45+2.45*sin(a),7.65};
                leaf(p,p+V{s*(.82-1.4*sin(a)),1.04+.62*cos(a),.16},Z,.59,ivory);
            }
        }
        medal({0,6.9,7.93},1.97,recess);
    }
}
void monument(Pose pose) {
    Local raised({0,15.36,0});
    habit(pose);portrait(pose);
    switch(pose) {
        case Sentinel: sentinel();break;
        case Reader: reader();break;
        case Herald: herald();break;
        case Keeper: keeper();break;
        case Scribe: scribe();break;
        case Warden: warden();break;
        default:break;
    }
}
} // namespace effigy


void figure(double x,double y,double z,double scale,bool bearer) {
    Local place({x,y,z},0,scale);
    auto pose=bearer?effigy::Atlas:(x>0?effigy::Vigil:effigy::Dawn);
    effigy::habit(pose);effigy::portrait(pose);
    if(bearer) {
        V center{0,68.2,0};
        orb(center,{17.45,17.45,17.45},brass,detail?40:14,detail?22:9);
        if(detail) {
            for(int i=-1;i<=1;i++) drum(0,68+i*1.07,0,17.68,.52,i==0?azure:gold,40);
            for(int i=0;i<12;i++){
                Local line(center,i*pi/6);
                for(int j=-5;j<6;j++){
                    auto at=[](double a){return V{0,17.49*sin(a*.23),17.49*cos(a*.23)};};
                    shaft(at(j),at(j+1),.27,.27,gold,4,false);
                }
                jewel({0,0,17.68},.93,ice);
            }
        }
        lamp({0,53,7},21,true);lamp({0,10,8},16,false);
        effigy::globeBearer();
    } else effigy::reliquary();
}
