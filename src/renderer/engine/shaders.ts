export const QUAD_VS = `#version 300 es
in vec2 a; out vec2 uv;
void main(){ uv = a*0.5+0.5; gl_Position = vec4(a,0.,1.); }`;

const head = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;`;

/** Generated clips. y is 0 at the bottom of the texture, so p flips it to read like a screen. */
export const GEN_FS = `${head}
uniform int kind; uniform float t; uniform vec2 res;
vec3 hex(int c){ return vec3((c>>16)&255,(c>>8)&255,c&255)/255.; }
void main(){
  vec2 p = vec2(uv.x, 1.-uv.y)*res, c = p-res*.5; vec3 col = vec3(0.);
  float m = t*160.;
  if(kind==0){ float x = mod(p.x - m, 480.); col = x<120.?hex(0xf4f1e8): x<240.?hex(0xe0483e): hex(0x1b2a4a); }
  else if(kind==1){ float r = mod(length(c) - m, 200.); col = r<44.?hex(0x2fb7c4):hex(0x0a2230); }
  else if(kind==2){ vec2 g = mod(p - vec2(m*.5,0.), 160.); col = (g.x<10.||g.y<10.)?hex(0xf0c93a):hex(0x2a2410); }
  else if(kind==3){ float a = t*.5+1.; float k = clamp(dot(uv-.5, vec2(cos(a),sin(a)))+.5,0.,1.);
    col = k<.5?mix(hex(0xe0483e),hex(0xf2a35e),k*2.):mix(hex(0xf2a35e),hex(0x2f7fd0),k*2.-1.); }
  else if(kind==4){ vec2 g = mod(p - vec2(0.,m), 120.)-60.; col = length(g)<14.?vec3(1.):hex(0x23415f); }
  else if(kind==5){ float x = mod((p.x+p.y)*.707 - m, 220.); col = x<95.?hex(0x3c9d74): x<130.?hex(0xe9eee2):hex(0x14352a); }
  else if(kind==6){ float a = atan(c.y,c.x)+t*.6; col = mod(floor(a/(3.14159265/12.)),2.)<1.?hex(0xf4f1e8):hex(0xd9553f); }
  else { float d = length(c - vec2(sin(t)*res.x*.22,0.))/(res.x*.5);
    col = d<.3?mix(vec3(1.),hex(0xf2b35e),d/.3): d<.7?mix(hex(0xf2b35e),hex(0x7a2c2c),(d-.3)/.4): mix(hex(0x7a2c2c),hex(0x120a0c),clamp((d-.7)/.6,0.,1.)); }
  o = vec4(col,1.);
}`;

export const FX_FS = `${head}
uniform sampler2D tex; uniform int kind; uniform float amt; uniform vec2 texel;
void main(){
  vec4 c = texture(tex, uv);
  if(kind==0){ vec4 s = vec4(0.); float r = amt*24.;
    for(int i=0;i<32;i++){ float a = float(i)*2.39996; float d = sqrt((float(i)+.5)/32.)*r; s += texture(tex, uv+vec2(cos(a),sin(a))*d*texel); }
    c = s/32.; }
  else if(kind==1){ c.rgb = mix(c.rgb, vec3(dot(c.rgb,vec3(.299,.587,.114))), amt); }
  else if(kind==2){ c.rgb = mix(c.rgb, c.a - c.rgb, amt); }
  else if(kind==3){ c.rgb = clamp((c.rgb-.5*c.a)*(1.+amt*2.)+.5*c.a, 0., 1.); }
  else if(kind==4){ float a = amt*6.2831853, s = sin(a), k = cos(a); vec3 ax = vec3(.57735);
    c.rgb = c.rgb*k + cross(ax,c.rgb)*s + ax*dot(ax,c.rgb)*(1.-k); }
  else { vec2 m = vec2(uv.x>.5?1.-uv.x:uv.x, uv.y); c = mix(c, texture(tex,m), amt); }
  o = c;
}`;

/** Mixes one layer (premultiplied) onto what is below it. */
export const BLEND_FS = `${head}
uniform sampler2D base; uniform sampler2D top; uniform int mode; uniform float opacity;
void main(){
  vec3 b = texture(base,uv).rgb; vec4 t = texture(top,uv)*opacity;
  vec3 r;
  if(mode==1) r = b + t.rgb - b*t.rgb;
  else if(mode==2) r = min(b + t.rgb, 1.);
  else if(mode==3) r = b*t.rgb + b*(1.-t.a);
  else if(mode==4) r = abs(b - t.rgb);
  else r = t.rgb + b*(1.-t.a);
  o = vec4(r,1.);
}`;

export const SLICE_VS = `#version 300 es
in vec2 pos; in vec3 st; out vec3 q; uniform vec2 size;
void main(){ q = st; gl_Position = vec4(pos.x/size.x*2.-1., 1.-pos.y/size.y*2., 0., 1.); }`;
export const SLICE_FS = `#version 300 es
precision highp float; in vec3 q; out vec4 o; uniform sampler2D tex; uniform float opacity;
void main(){ vec4 c = texture(tex, q.xy/q.z); o = c*opacity; }`;

/** One projector: a region of the stage, soft edges and black level. */
export const OUTPUT_FS = `${head}
uniform sampler2D tex; uniform vec4 region; uniform vec4 edge; uniform float gamma; uniform float lift;
float ramp(float d, float w){ if(w<=0.) return 1.; float x = clamp(d/w,0.,1.);
  float f = x<.5 ? .5*pow(2.*x,2.) : 1.-.5*pow(2.*(1.-x),2.); return pow(f, 1./gamma); }
void main(){
  vec2 p = vec2(uv.x, 1.-uv.y);
  vec2 s = region.xy + p*region.zw;
  vec3 c = (s.x<0.||s.y<0.||s.x>1.||s.y>1.) ? vec3(0.) : texture(tex, vec2(s.x, 1.-s.y)).rgb;
  float k = ramp(p.x, edge.x)*ramp(1.-p.x, edge.y)*ramp(p.y, edge.z)*ramp(1.-p.y, edge.w);
  c *= k;
  // black level: raise everything outside the soft edges to match the doubled black inside them
  bool inEdge = p.x<edge.x || 1.-p.x<edge.y || p.y<edge.z || 1.-p.y<edge.w;
  if(!inEdge) c = lift + c*(1.-lift);
  o = vec4(c,1.);
}`;
