// Generates original texture data from scratch. Build with C++17 and zlib.
// g++ -O3 -std=c++17 -fopenmp tools/fields.cpp -lz -o fields && ./fields
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <iostream>
#include <fstream>
#include <vector>
#include <zlib.h>
using namespace std;
using byte_t=unsigned char;
using block=vector<byte_t>;
constexpr double pi=3.141592653589793;
double sq(double x){return x*x;}
double clamp1(double x){return clamp(x,0.,1.);}
double mix(double x,double y,double t){return x+(y-x)*t;}
double smooth(double t){return t*t*t*(t*(t*6.-15.)+10.);}
uint32_t hash2(uint32_t x,uint32_t y){
    uint32_t v=0x9e3779b1u*x+0x27d4eb2du*y+0x54382a61u;
    v^=v>>16;v*=0x7feb352du;v^=v>>15;v*=0x846ca68bu;v^=v>>16;
    return v;
}
double unit(uint32_t h){return double(h)/4294967296.;}
double value(double x, double y, int period=0){
    int i=floor(x),j=floor(y);
    auto h=[&](int a,int b) {
        if(period){
            a=(a%period+period)%period;b=(b%period+period)%period;
        }
        return unit(hash2(a,b));
    };
    double u=smooth(x-i),v=smooth(y-j);
    return mix(mix(h(i,j),h(i+1,j),u),mix(h(i,j+1),h(i+1,j+1),u),v)*2-1;
}
double fbm(double x,double y,int n,double persistence=.6,int period=0){
    double sum=0.,amp=1.;
    for(int k=0;k<n;k++){
        sum+=amp*value(x,y,period);
        double tx=x;
        x=period?x*2+9.01:1.689*x+1.173*y+9.;
        y=period?y*2+3.75:1.689*y-1.173*tx+3.75;
        period*=2; amp*=persistence;
    }
    return sum;
}
struct Color {
    double r,g,b;
    Color operator+(Color a) const {return {r+a.r,g+a.g,b+a.b};}
    Color operator*(double k) const {return {r*k,g*k,b*k};}
    Color& operator+=(Color a){*this=*this+a;return *this;}
};
void big(block& v,uint32_t n){
    for(int i=24;i>=0;i-=8)v.push_back((n>>i)&255);
}
void chunk(block& png,const char* tag, const block& data){
    big(png,data.size());
    size_t i=png.size();
    png.insert(png.end(),tag,tag+4);png.insert(png.end(),data.begin(),data.end());
    big(png,crc32(0,png.data()+i,png.size()-i));
}
struct Texture{
    int w,h;
    vector<Color> buf;
    Texture(int w,int h):w(w),h(h),buf(w*h){}
    Color& at(int x,int y){return buf[y*w+x];}
    void save(const string& path){
        block png{137,80,78,71,13,10,26,10},header;
        big(header,w);big(header,h);header.insert(header.end(),{8,2,0,0,0});
        chunk(png,"IHDR",header);
        block raw((3*w+1)*h);
        for(int y=0;y<h;y++){
            size_t k=(3*w+1)*y;raw[k++]=0;
            for(int x=0;x<w;x++){
                Color c=at(x,y);
                for(double f:{c.r,c.g,c.b})raw[k++]=clamp(lround(f),0l,255l);
            }
        }
        uLong n=compressBound(raw.size());block zipped(n);
        if(compress2(zipped.data(),&n,raw.data(),raw.size(),7)!=Z_OK)throw runtime_error("deflate");
        zipped.resize(n);chunk(png,"IDAT",zipped);chunk(png,"IEND",{});
        ofstream file(path,ios::binary);
        file.write((char*)png.data(),png.size());if(!file)throw runtime_error(path);
        cout<<path<<" "<<w<<" × "<<h<<" ("<<png.size()<<" bytes)"<<endl;
    }
};
// Seamless, independent bands. The R/G layers describe the flow and B encodes
// small magnetic strands. The GPU advects them over the sphere and corona.
void plasma(){
    Texture t(1024,1024);
    #pragma omp parallel for schedule(dynamic)
    for(int j=0;j<t.h;j++)for(int i=0;i<t.w;i++){
        double x=double(i)/t.w,y=double(j)/t.h;
        double a=fbm(x*7,y*7,6,.58,7),b=fbm(25+x*7,y*7+17,6,.58,7);
        double q=x+.032*a,r=y+.032*b;
        double f=fbm(q*28,r*28,5,.64,28);
        double g=fbm(38+q*61,r*61-33,4,.54,61);
        double s=fbm(q*135+f*.42,r*135+g*.38,3,.6,135);
        t.at(i,j)={128.+a*73.,128.+b*70.,
            110.+42.*f+53.*g+47.*s+64.*exp(-abs(f+.1*g)*8.)+32.*exp(-abs(g+.2*s)*11.)};
    }
    t.save("app/assets/flow.png");
}
void space(){
    Texture t(3840,2160);
    #pragma omp parallel for schedule(dynamic)
    for(int j=0;j<t.h;j++)for(int i=0;i<t.w;i++){
        double x=(i-t.w*.5)/t.h,y=(j-t.h*.5)/t.h;
        double u=x*.86-y*.51,v=y*.86+x*.51;
        double a=fbm(u*3.4+23,v*5.6,6),b=fbm(u*3.2,v*7.9+94,7);
        double h=.062*a+.025*b;
        double k=exp(-sq((v+h-.012)/.226));
        double f=fbm(8*u+2*a,14*v+1.52*b,7,.59);
        double g=fbm(15*u+1.34*f+12,31*v+1.45*b,7,.68);
        double q=fbm(37*u+f,71*v+g,6,.67);
        double clump=max(0.,.66+.21*f+.17*g+.12*q+.09*a);
        double dark=exp(-sq((v+.033*f+.04*a)/.062));
        double neb=k*pow(clump,2.)*(1.-.86*dark);
        double spark=unit(hash2(i,j));
        double veil=exp(-sq((v+.1*h)/.47));
        double grain=(spark-.5)*1.3;
        double fade=1.-.45*clamp1((x*x+y*y-.26)/.73);
        double m=clamp1(.59+.22*a+.2*f+.22*g);
        Color c=Color{3.5,6.1,11.4}+Color{2.1,4.7,9.3}*(veil*(.65+.25*a+.12*b));
        c+=Color{4.3,8.0,12.}*(veil*m*.6);
        c+=Color{11.,16.8,24.5}*(neb*(1.-m*.64));
        c+=Color{23.,17.,12.}*(neb*m*.95);
        c+=Color{7.,9.,13.}*(k*(.55+.18*g)*(.8-dark*.5));
        c+=Color{1,1,1}*grain;
        t.at(i,j)=c*fade;
    }
    for(int l=0;l<228000;l++){
        auto random=[l](unsigned seed){return unit(hash2(seed+51623,l));};
        double x=random(3),y=random(4);
        double u=(x-.5)*t.w/t.h,v=y-.5;
        double band=.86*v+.51*u+.045*value(u*9,v*9);
        if(random(8)>.22+.64*exp(-sq(band/.19)))continue;
        double s=random(5);
        double amp=4.5+152*pow(s,14)+220*pow(s,430);
        double size=.39+.56*pow(s,9.)+pow(s,110.);
        double lum=random(45);
        if(lum<.034){size*=1.65;amp*=.56;}
        bool spikes=s>.999 && random(99)>.64;
        double h=random(9);
        Color hue=h<.18?Color{1,.79,.53}:(h>.74?Color{.55,.755,1}:Color{.91,.956,1});
        int px=x*t.w,py=y*t.h;
        int rad=spikes?38:int(3*size)+(amp>80?11:0);
        for(int j=max(0,py-rad);j<=min(t.h-1,py+rad);j++)for(int i=max(0,px-rad);i<=min(t.w-1,px+rad);i++){
            double dx=i-x*t.w,dy=j-y*t.h;
            double d=(sq(dx)+sq(dy))/sq(size);
            double f=exp(-1.75*d)+.052*exp(-d*.15)+.018*exp(-d*.023);
            if(spikes)f+=.21*(exp(-abs(dx)*.126-abs(dy)*1.72)+exp(-abs(dy)*.18-abs(dx)*1.8));
            t.at(i,j)+=hue*(amp*f*.79);
        }
    }
    t.save("app/assets/space.png");
}
int main(int argc,char** argv){
    string which=argc>1?argv[1]:"all";
    if(which!="flow")space();
    if(which!="space")plasma();
}
