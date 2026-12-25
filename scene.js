'use strict';
/* The scroll story: one unbroken fall. The page scrolls down through a single tall world
   (dawn, bushes, night, brass, copper, embers, and at last the tea itself) while one real tea
   shoot falls through it. Everything is drawn with WebGL and eased, so nothing ever snaps. */
{
  const el = id => document.getElementById(id);
  const cv = el('stage'), steps = [...document.querySelectorAll('.steps section')];
  const gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const LAST = steps.length - 1;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => Array.isArray(a) ? a.map((v, i) => lerp(v, b[i], t)) : a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  // A curve through every key with no corners, so the leaf never changes direction sharply
  const curve = (k, v) => {
    if (Array.isArray(k[0])) return k[0].map((_, j) => curve(k.map(r => r[j]), v));
    const i = clamp(Math.floor(v), 0, k.length - 2), t = v - i, a = k[i], b = k[i + 1], p = k[i - 1] ?? a, n = k[i + 2] ?? b;
    return .5 * (2 * a + (b - p) * t + (2 * p - 5 * a + 4 * b - n) * t * t + (3 * a - p - 3 * b + n) * t * t * t);
  };
  const line = (k, v) => { const i = clamp(Math.floor(v), 0, k.length - 2); return lerp(k[i], k[i + 1], v - i); };

  const HOURS = [6, 8.5, 22, 27.5, 29.5, 31.5, 34];
  const WATER = [77, 76, 62, 61, 60, 3, 3];
  const VIEW = .84;      // how much of one scene's height fits on the screen
  const SURFACE = 5.5;   // where the tea begins

  // Colour of the air, every half scene from -0.5 to 6.5
  const AIR = [[.2, .25, .28], [.2, .16, .09], [.06, .085, .045], [.075, .13, .065], [.045, .095, .085], [.045, .115, .15], [.03, .06, .085], [.055, .06, .06],
    [.045, .03, .022], [.1, .045, .022], [.07, .02, .012], [.16, .03, .01], [.13, .03, .01], [.12, .03, .01], [.12, .03, .01]];
  // Photo layers: colour grade, saturation, and how strongly each shows
  const GRADE = [[1, .97, .94, 1.02], [.86, .95, .82, .9], [.5, .74, .92, .62], [.66, .66, .66, .8], [.72, .52, .4, .95], [1.05, 1.05, .8, .84]];
  const SHOW = [1, 1, .95, .8, .85, 1];
  // Light falling from above [r, g, b, strength], mist strength, shade behind the words [left, right]
  const RAY = [[1, .72, .36, .1], [.85, 1, .55, .2], [.45, .75, 1, .2], [1, .82, .5, .14], [1, .55, .25, .13], [1, .35, .1, .1], [1, .82, .4, .3]];
  const MIST = [.5, .3, .4, .22, .1, .12, 0];
  const SHADE = [[.5, 0], [.5, 0], [0, .35], [.55, 0], [0, .5], [.6, 0], [.35, 0]];

  // The shoot's path: x and y on the screen, size, then roll, yaw and pitch
  const PATH = [
    [[.73, .62, 1, 0, 0, 0], [.71, .5, .98, .3, .45, .3], [.25, .5, .9, -.35, 5.9, .35], [.71, .47, .95, .5, 6.9, -.25], [.25, .5, .92, -.4, 12.2, .4], [.7, .47, .86, .55, 13.1, -.3], [.69, .53, .98, -.1, 12.75, .25]],
    [[.52, .7, 1, 0, 0, 0], [.52, .65, .95, .25, .4, .3], [.47, .65, .95, -.3, 5.95, .35], [.53, .64, .95, .4, 6.8, -.25], [.48, .65, .98, -.35, 12.25, .4], [.53, .64, .9, .45, 13, -.3], [.52, .68, .98, -.1, 12.7, .25]],
  ];
  // Its body: curl (half-width rolled up, in radians), twist, droop, width, length, crinkle
  const BODY = [[.35, 0, .05, 1, 1, 0], [.5, .02, .1, 1, 1, 0], [.9, .06, .75, .95, .98, .2], [2.7, .3, .45, .88, .94, .4], [3.2, .38, .5, .84, .92, .7], [4.6, .55, .55, .74, .84, 1], [.6, .06, .35, .94, .95, .35]];
  // Its colour: dark and light ends of the dye, and how much of the green it replaces
  const DYE = [[.05, .16, .02, .6, .85, .3, 0], [.05, .16, .02, .6, .85, .3, 0], [.05, .11, .05, .5, .64, .32, .4], [.07, .1, .03, .66, .68, .28, .55], [.16, .04, .012, .95, .46, .19, 1], [.035, .018, .012, .46, .22, .13, 1], [.13, .04, .012, .8, .4, .12, 1]];
  const LIGHT = [[1, .9, .72], [1.02, 1.03, .92], [.62, .84, .92], [1, .98, .86], [1.2, 1.05, .92], [1.6, 1.1, .85], [1.1, .95, .75]];

  /* ---------- shaders ---------- */
  const make = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DArray;\n' + src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'q'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i), name = a.name.replace('[0]', ''); u[name] = [gl.getUniformLocation(p, a.name), a.type]; }
    const put = { [gl.FLOAT]: (l, v) => gl.uniform1fv(l, [].concat(v)), [gl.FLOAT_VEC2]: (l, v) => gl.uniform2fv(l, v), [gl.FLOAT_VEC3]: (l, v) => gl.uniform3fv(l, v), [gl.FLOAT_VEC4]: (l, v) => gl.uniform4fv(l, v) };
    return { use() { gl.useProgram(p); }, set(o) { for (const n in o) if (u[n]) (put[u[n][1]] || ((l, v) => gl.uniform1i(l, v)))(u[n][0], o[n]); } };
  };

  const world = gl && make(`in vec2 q;out vec2 s;void main(){s=vec2(q.x,1.-q.y);gl_Position=vec4(q*2.-1.,0,1);}`, `
    in vec2 s;out vec4 o;
    uniform sampler2DArray L;uniform sampler2D N;
    uniform vec3 air[15];uniform vec4 grade[6];uniform float show[6];
    uniform float c,t,ratio,mist,wet;uniform vec2 fit,shade,look,leaf;uniform vec4 ray;uniform float top;
    float n(vec2 p){return texture(N,p).r;}
    vec3 sky(float v){float x=clamp((v+.5)*2.,0.,13.99);int i=int(x);return mix(air[i],air[i+1],smoothstep(0.,1.,fract(x)));}
    void main(){
      float v=c+(s.y-.5)*${VIEW};
      vec3 k=sky(v);
      // the photographs hang in the air one below the other, with long soft edges
      int f=int(floor(v));
      for(int j=f;j<=f+1;j++){
        if(j<0||j>5)continue;
        vec2 u=vec2(.5+(s.x-.5)*fit.x+look.x*.012,.5+(v-float(j))/fit.y+look.y*.008);
        if(j==3)u.x=.36+(u.x-.5)*.71;if(j==5)u.x=.56+(u.x-.5)*.86;
        u.x+=j==5?(n(vec2(s.x*.9,v*2.-t*.12))-.5)*.006:0.;
        if(u.y<0.||u.y>1.)continue;
        vec3 p=textureLod(L,vec3(u,j),0.).rgb;
        p=mix(vec3(dot(p,vec3(.3,.59,.11))),p,grade[j].w)*grade[j].rgb;
        if(j==5)p*=1.+.22*(n(vec2(t*.035,s.x*.2))-.5)*2.;
        float m=(j==0?1.:smoothstep(0.,.46,u.y))*(1.-smoothstep(.62,1.,u.y));
        k=mix(k,p,m*show[j]);
      }
      // slow mist, two sheets at different depths
      float a=n(vec2(s.x*ratio*.22-t*.006,v*.36+t*.002)),b=n(vec2(s.x*ratio*.4+t*.009,v*.75+.3));
      vec3 pale=sky(v)*2.1+.07;
      k=mix(k,pale,mist*smoothstep(.42,.85,a*.65+b*.5)*.75);
      // shafts of light from above
      float x=(s.x-.5)*ratio-(s.y+.25)*(s.x-.72)*.55;
      float r=n(vec2(x*.32+t*.004,.13))*n(vec2(x*.75-t*.006,.57))*2.4;
      vec3 beam=ray.rgb*r*(1.-smoothstep(-.1,.95,s.y));
      k+=beam*ray.a*(1.-k*.6);
      // the tea: bright under the surface, deep at the bottom
      float w=sin(s.x*ratio*5.+t*.9)*.0042+sin(s.x*ratio*11.-t*1.3)*.0022+(n(vec2(s.x*ratio*.3+t*.02,.8))-.5)*.02;
      float d=v-${SURFACE}-w;
      if(d>-.12){
        float g=max(d,0.);
        vec3 tea=mix(mix(vec3(.97,.6,.17),vec3(.8,.34,.06),smoothstep(0.,.3,g)),mix(vec3(.5,.15,.035),vec3(.165,.059,.039),smoothstep(.58,.9,g)),smoothstep(.2,.62,g));
        float net=1.-abs(n(vec2(s.x*ratio*.5+t*.012,g*1.3-t*.008))-n(vec2(s.x*ratio*.42-t*.01,g*1.1+.4)))*7.;
        tea+=vec3(1.,.66,.25)*max(net,0.)*.2*exp(-g*6.);
        tea+=vec3(1.,.7,.3)*r*.42*exp(-g*1.7);
        // colour bleeding out of the leaf
        vec2 p=(s-leaf)*vec2(ratio,1.);float sw=(n(vec2(p.x*.35+.2,p.y*.3-t*.012))-.5);p.x+=sw*.5*smoothstep(-.1,.5,p.y);
        float ink=n(vec2(p.x*.55,p.y*.32-t*.016))*exp(-p.x*p.x*9.)*smoothstep(-.16,.12,p.y)*exp(-max(p.y,0.)*1.6);
        tea=mix(tea,vec3(.36,.075,.02),clamp(ink*1.9*wet,0.,.8));
        k+=vec3(1.,.5,.14)*.3*exp(d*45.)*step(d,0.);
        k=mix(k,tea,smoothstep(-.0016,.0016,d));
        k+=vec3(1.,.86,.55)*.75*exp(-abs(d)*330.);
      }
      // room for the words, then a gentle lens falloff
      k*=1.-shade.x*(1.-smoothstep(.05,.68,s.x))-shade.y*smoothstep(.32,.95,s.x);
      k*=1.-top*(1.-smoothstep(.12,.6,s.y));
      vec2 e=s-.5;k*=1.-dot(e,e)*.42*(1.-smoothstep(5.4,6.,c));
      k*=1.-.35*(1.-smoothstep(0.,.13,s.y))*(1.-smoothstep(5.6,6.,c)*.5);
      k+=(fract(sin(dot(gl_FragCoord.xy+fract(t)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.016;
      o=vec4(k,1);
    }`);

  /* The shoot is one photograph, cut into parts and laid over real surfaces: each blade is rolled
     around its own vein, twisted, bent and lit in three dimensions. The photo is 600 x 400 units. */
  const PARTS = `const vec2 F[6]=vec2[6](vec2(306,218),vec2(312,196),vec2(300,268),vec2(300,214),vec2(260,344),vec2(274,300));
    const vec2 T[6]=vec2[6](vec2(195,48),vec2(373,82),vec2(522,130),vec2(276,298),vec2(42,313),vec2(240,410));
    const float HALF[3]=float[3](32.,9.,40.);const float BOW[3]=float[3](27.,-5.,-24.);
    int owner(vec2 p){
      if(p.y>296.)return (p.x<258.||(p.x<266.&&p.y<345.))?4:5;
      if(p.x<270.&&p.y>236.)return 4;
      float top=p.x<303.?220.:p.x<327.?mix(220.,193.,(p.x-303.)/24.):p.x<345.?mix(193.,170.,(p.x-327.)/18.):p.x<360.?mix(170.,156.,(p.x-345.)/15.):p.x<400.?mix(156.,127.,(p.x-360.)/40.):mix(127.,90.,(p.x-400.)/140.);
      if(p.y>top)return p.x<295.?3:2;
      return p.x>312.+(205.-p.y)*.228?1:0;}
    // the joint is shared, so no gap opens when the blades move
    bool mine(vec2 p,int i){int w=owner(p);if(w==i)return true;if(i==3)return w<3&&p.x>284.&&p.x<311.&&p.y>200.&&p.y<298.;if(i==2)return w==3&&p.x>291.;if(i==0)return w==1&&p.y>180.;if(i==1)return w==0&&p.x>308.&&p.y>170.;if(i==5)return (w==4&&p.x>254.&&p.y>330.)||(w==3&&p.y>288.);return false;}`;
  const shoot = gl && make(`in vec2 q;out vec2 uv;out vec3 nor;out float roll;
    uniform int part;uniform vec4 pose;uniform vec2 turn,screen;uniform float t,drop,flutter;uniform float body[6];${PARTS}
    vec3 place(vec2 q,out float phi){
      vec2 p=q*vec2(600,400);phi=0.;
      if(part>2)return vec3(p,-3);
      vec2 d=T[part]-F[part];float len=length(d);d/=len;vec2 n=vec2(-d.y,d.x);
      float a=dot(p-F[part],d)/len,b=dot(p-F[part],n),h=clamp(a,0.,1.),arch=BOW[part]*4.*h*(1.-h),half_=HALF[part];
      b-=arch;
      float curl=max(body[0]*smoothstep(0.,.35,h)*(part==1?1.2:1.),.02);
      phi=b/half_*curl;
      float R=half_*mix(1.,body[3],smoothstep(0.,.4,h))/curl*(1.-.07*min(abs(phi),6.))*(phi<0.?mix(1.,.86,smoothstep(1.,3.,curl)):1.);
      float x=R*sin(phi),z=R*(1.-cos(phi));
      z+=body[5]*(sin(h*21.+b*.22)+sin(h*37.-b*.4)*.5)*1.6*smoothstep(.05,.3,h);
      float tw=body[1]*6.2832*h*(part==0?-1.:1.)+sin(h*3.+t*.8+float(part))*.05*h,ct=cos(tw),st=sin(tw);
      vec2 cross_=vec2(x*ct-z*st,x*st+z*ct);
      float way=part==0?-1.:1.,w=way*(body[2]*(part==1?.5:1.3)+(sin(t*.8+float(part)*2.)*.05+flutter*(part==1?.3:.8))*way)/len;
      if(abs(w)<1e-5)w=1e-5;
      float s=a*len*body[4],th=w*s;
      vec2 l=vec2(sin(th)/w,(1.-cos(th))/w)+vec2(-sin(th),cos(th))*(cross_.x+arch*(1.-min(body[2],1.)*.4));
      return vec3(F[part]+d*l.x+n*l.y,cross_.y+h*h*len*.22*sin(t*.5+float(part)*1.7)*.35+h*h*len*(part==0?.16:-.1)*min(body[0],1.5));
    }
    vec3 swing(vec3 p){
      float c=cos(pose.w),s=sin(pose.w);p.xy=mat2(c,s,-s,c)*p.xy;
      c=cos(turn.x);s=sin(turn.x);p.xz=mat2(c,-s,s,c)*p.xz;
      c=cos(turn.y);s=sin(turn.y);p.yz=mat2(c,-s,s,c)*p.yz;return p;}
    void main(){
      uv=q;float e=.004,x;vec3 P=place(q,roll),X=place(q+vec2(e,0),x),Y=place(q+vec2(0,e),x);
      nor=normalize(cross(X-P,Y-P)+vec3(0,0,1e-4));
      P-=vec3(300,215,0);
      if(part>3){ // what stays behind drops away
        float g=drop*(part==4?1.15:1.);float c=cos(g*.5),s=sin(g*.5);P.xy=mat2(c,-s,s,c)*(P.xy-vec2(-30,80))+vec2(-30,80);P.y+=g*620.;P.x-=g*60.;P.z-=30.;
      }
      P=swing(P);nor=swing(nor);
      float f=1500./(1500.-P.z);vec2 px=pose.xy+P.xy*pose.z*f;
      gl_Position=vec4(px.x/screen.x*2.-1.,1.-px.y/screen.y*2.,-P.z/1500.,1);
    }`, `
    in vec2 uv;in vec3 nor;in float roll;out vec4 o;
    uniform sampler2D S;uniform int part;uniform float dye[7];uniform vec3 light,tea;uniform float wet,glow,gloss;${PARTS}
    void main(){
      if(!mine(uv*vec2(600,400),part))discard;
      vec4 c=texture(S,uv);float a=part>3?smoothstep(.08,.6,c.a):smoothstep(.4,.85,c.a);if(a<.03)discard;c.rgb=mix(vec3(dot(c.rgb,vec3(.3,.6,.1))),c.rgb,.86);
      vec3 N=normalize(nor);float back=N.z<0.?1.:0.;if(back>.5)N=-N;
      float l=dot(c.rgb,vec3(.3,.6,.1)),v=clamp((l-.16)*2.3,0.,1.);
      vec3 lo=vec3(dye[0],dye[1],dye[2]),hi=vec3(dye[3],dye[4],dye[5]);
      vec3 k=mix(c.rgb*1.1,mix(lo,hi,v*v*.55+v*.45),dye[6]);
      k=mix(k,k*vec3(.9,.94,.95)+.035*light,back);
      vec3 D=normalize(vec3(-.5,-.65,.6));float df=dot(N,D);
      k*=light*mix(.42,1.28,smoothstep(-.35,1.,df));
      k*=1.-.45*smoothstep(1.3,3.4,abs(roll))*(1.-back);
      k+=light*pow(max(dot(N,normalize(D+vec3(0,0,1))),0.),26.)*gloss;
      k+=vec3(1.,.34,.08)*glow*pow(1.-N.z,2.)*.55*smoothstep(-.4,.7,N.y);
      k=mix(k,tea,wet);
      o=vec4(k*a,a);
    }`);

  // Out-of-focus leaves close to the lens
  const near = gl && make(`in vec2 q;out vec2 uv;uniform vec4 at;uniform vec2 screen;uniform float spin;
    void main(){uv=q;vec2 p=(q-vec2(.5,.45))*vec2(600,400)*at.z;float c=cos(spin),s=sin(spin);p=mat2(c,s,-s,c)*p+at.xy;gl_Position=vec4(p.x/screen.x*2.-1.,1.-p.y/screen.y*2.,0,1);}`,
    `in vec2 uv;out vec4 o;uniform sampler2D S;uniform vec3 tint;uniform vec4 at;void main(){vec4 c=vec4(0);for(int i=0;i<8;i++){float a=float(i)*.785;c+=textureLod(S,uv+vec2(cos(a),sin(a)*1.5)*.014,5.);}c/=8.;float a=smoothstep(.05,.85,c.a)*at.w;o=vec4(tint*(.45+c.g*1.1)*a,a);}`);

  // Pollen, then sparks, then bubbles
  const dust = gl && make(`uniform float c,t,scale;out float a;out vec3 k;
    float h(float n){return fract(sin(n*127.1)*43758.5453);}
    void main(){float i=float(gl_VertexID),z=.35+h(i+.3)*1.2,heat=smoothstep(4.3,5.,c)*(1.-smoothstep(5.3,5.6,c));
      float y=fract(h(i+.7)-c*z*1.15-t*(.006+heat*.05*z)),x=fract(h(i)+sin(t*.12+i)*.02+t*.003*(h(i+.1)-.5));
      float v=c+(y-.5)*${VIEW};float in_=step(${SURFACE}+.02,v);
      k=mix(mix(vec3(1.,.93,.74),vec3(1.,.45,.12),heat),vec3(1.,.84,.5),in_);
      a=(.12+.5*h(i+.9))*smoothstep(0.,.12,y)*smoothstep(1.,.88,y)*(.6+.4*sin(t*.8+i*2.))*(1.+heat);
      gl_PointSize=scale*(1.4+z*z*3.2*h(i+.5));gl_Position=vec4(x*2.-1.,1.-y*2.,0,1);}`,
    `in float a;in vec3 k;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;float m=(1.-smoothstep(.25,1.,d))*a;o=vec4(k*m,0);}`);

  let quad, grid, gridN = 0, none;
  const ready = [0, 0, 0, 0, 0, 0]; let layers, sprig, noise;
  function build() {
    const vao = data => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); return a; };
    quad = vao([0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1]); none = gl.createVertexArray();
    const g = [], X = 132, Y = 96;
    for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) g.push((x + a) / X, (y + b) / Y);
    grid = vao(g); gridN = g.length / 2;
    // Tileable soft noise, made once so the picture itself stays cheap to draw
    const S = 256, d = new Uint8Array(S * S), f = new Float32Array(S * S); let amp = .5;
    for (let c = 4; c <= 64; c *= 2, amp *= .5) {
      const r = Array.from({ length: c * c }, Math.random);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x / S * c, v = y / S * c, i = u | 0, j = v | 0, a = smooth(0, 1, u - i), b = smooth(0, 1, v - j), at = (p, q) => r[(q % c) * c + p % c];
        f[y * S + x] += amp * lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b);
      }
    }
    f.forEach((v, i) => { d[i] = clamp((v - .485) * 1.5 + .5) * 255; });
    noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, noise); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, S, S, 0, gl.RED, gl.UNSIGNED_BYTE, d); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    layers = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, layers); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, 1600, 1067, 6);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, w, gl.CLAMP_TO_EDGE);
  }
  const picture = async name => createImageBitmap(await (await fetch(`img/${name}.webp`)).blob(), { premultiplyAlpha: 'none' });
  const pause = () => new Promise(r => setTimeout(r, 60));
  async function load() {
    const put = async i => { const b = await picture('l' + i); gl.bindTexture(gl.TEXTURE_2D_ARRAY, layers); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 1600, 1067, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); b.close(); ready[i] = calm.matches ? 1 : .001; };
    const [s] = await Promise.all([picture('sprig'), put(0)]);
    sprig = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, sprig); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, s); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
    ready[0] = 1; frame(); cv.classList.add('on');
    for (let i = 1; i < 6; i++) { await pause(); await put(i).catch(() => {}); if (calm.matches) frame(); }
  }

  /* ---------- one picture ---------- */
  let W = 1, H = 1, k = 0, cam = 0, aim = 0, speed = 0, t = 0, mx = 0, my = 0, tx = 0, ty = 0;
  // Leaves near the lens: side, depth in the story, size, turn
  const NEAR = [[.02, .42, 1.5, 2.2], [1.02, .75, 1.7, -.7], [-.03, 1.45, 1.8, .5], [1.05, 1.75, 1.5, 3.6], [1.03, 3.5, 1.4, 1.2], [-.03, 4.4, 1.6, 4.2]];
  function frame() {
    if (!gl || !sprig) return;
    const phone = k, u = phone ? Math.min(W / 430, H / 760) : Math.min(H / 480, W / 830);
    const hold = 1 - smooth(0, .5, cam);
    let [x, y, z, roll, yaw, pitch] = curve(PATH[k], cam);
    x *= W; y *= H; z *= u;
    // on the branch, the stem runs off the bottom of the screen
    y = lerp(y, H - 180 * z, hold);
    if (!calm.matches) { const f = 1 - hold; y += Math.sin(t * .6) * 9 * f; x += Math.sin(t * .37) * 8 * f - mx * 16; y -= my * 10; roll += Math.sin(t * .5) * .035 + speed * .1 * f + mx * .03; yaw += Math.sin(t * .43) * .12 * f + mx * .12; pitch += Math.sin(t * .31) * .08 * f; }
    const px = Math.max(W / 1.5, H * 1.1) * 1.03, ray = line(RAY, cam), shade = line(SHADE, cam), wet = smooth(SURFACE - .06, SURFACE + .16, cam + (y / H - .5) * VIEW);

    gl.viewport(0, 0, cv.width, cv.height); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, noise);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D_ARRAY, layers);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sprig);
    world.use(); world.set({ L: 2, N: 1, air: AIR.flat(), grade: GRADE.flat(), show: SHOW.map((v, i) => v * smooth(0, 1, ready[i])), c: cam, t, ratio: W / H, mist: line(MIST, cam), wet, fit: [W / (px * 1.5), px / H * VIEW], shade: phone ? [0, 0] : shade, top: phone ? Math.max(...shade) * .9 : 0, look: [mx, my], leaf: [x / W, y / H], ray });
    gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLES, 0, 6);

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    dust.use(); dust.set({ c: cam, t, scale: cv.height / 760 }); gl.bindVertexArray(none); gl.drawArrays(gl.POINTS, 0, phone ? 70 : 150);

    gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    shoot.use(); gl.bindVertexArray(grid);
    shoot.set({ S: 0, pose: [x, y, z, roll], turn: [yaw, pitch], screen: [W, H], t: calm.matches ? 0 : t, drop: smooth(.04, .75, cam), flutter: clamp(speed * .22, -.35, .35), body: curve(BODY, cam).map((v, i) => i === 0 ? Math.max(.05, v) : v), dye: line(DYE, cam).map(v => clamp(v)), light: line(LIGHT, cam), tea: [.62, .24, .05], wet: wet * .2, glow: clamp(1 - Math.abs(cam - 5) * 1.5), gloss: line([.1, .14, .1, .22, .1, .05, .14], cam) });
    for (const part of [5, 4, 3, 1, 0, 2]) { if (part > 3 && cam > .8) continue; shoot.set({ part }); gl.drawArrays(gl.TRIANGLES, 0, gridN); }
    gl.disable(gl.DEPTH_TEST);

    near.use(); gl.bindVertexArray(quad);
    for (const [nx, nv, ns, nr] of NEAR) {
      const ny = .5 + (nv - cam) / VIEW * 1.75; if (ny < -.9 || ny > 1.9) continue;
      const dry = nv > 3; near.set({ S: 0, at: [nx * W - mx * 40, ny * H, ns * u * (phone ? .7 : 1), .82], spin: nr + (nv - cam) * .5, screen: [W, H], tint: dry ? [.12, .05, .025] : [.05, .1, .035] }); gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.disable(gl.BLEND);
  }

  /* ---------- scroll, clock, size ---------- */
  const nav = el('hours'), head = document.querySelector('.top');
  const label = h => `${String(Math.floor(h % 24)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;
  nav.innerHTML = HOURS.map((h, i) => `<a href="#h${i}">${label(h)}</a>`).join('');
  let spot = -1, tall = 1, from = 0; const said = {};
  const say = (id, s) => { if (said[id] !== s) el(id).textContent = said[id] = s; };
  function target() { aim = clamp((scrollY - from) / tall, 0, LAST); if (calm.matches) cam = aim = Math.round(aim); }
  function words() {
    const now = line(HOURS, cam);
    say('clock', label(Math.round(now * 12) / 12 + 1e-6)); say('day', now >= 24 ? 'Day two' : 'Day one');
    say('water', cam > 5.75 ? 'In hot water' : Math.round(line(WATER, cam)) + '% water');
    const p = (scrollY - from) / tall;
    steps.forEach((s, i) => { const o = (1 - smooth(.12, .28, Math.abs(p - i))).toFixed(3); if (s.o !== o) { s.o = o; s.firstElementChild.style.opacity = o; } });
    nav.classList.toggle('gone', p > LAST + .12);
    nav.style.setProperty('--at', (cam / LAST).toFixed(4));
    const n = Math.round(cam);
    if (n !== spot) { spot = n; [...nav.children].forEach((a, j) => j === n ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')); }
  }
  let sharp = 1.5;
  function size() {
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
    W = w; H = h; k = W > 820 ? 0 : 1; tall = steps[0].offsetHeight; from = el('story').offsetTop;
    const D = Math.min(devicePixelRatio || 1, sharp); cv.width = Math.round(W * D); cv.height = Math.round(H * D);
    target(); words(); frame();
  }
  let on = true, raf = 0, prev = 0, slow = 0, count = 0;
  function loop(now) {
    raf = 0; if (!on || document.hidden) { prev = 0; return; }
    const gap = prev ? now - prev : 16, dt = Math.min(.05, gap / 1000); prev = now; t += dt;
    glide(dt); target();
    // The picture follows the scroll on a soft spring instead of copying it
    const was = cam; cam += (aim - cam) * (1 - Math.exp(-dt * 5.5)); if (Math.abs(aim - cam) < 1e-5) cam = aim;
    speed += ((cam - was) / Math.max(dt, .001) - speed) * (1 - Math.exp(-dt * 4));
    mx += (tx - mx) * (1 - Math.exp(-dt * 3)); my += (ty - my) * (1 - Math.exp(-dt * 3));
    for (let i = 0; i < 6; i++) if (ready[i] > 0 && ready[i] < 1) ready[i] = Math.min(1, ready[i] + dt * 1.6);
    words(); frame();
    // On a slow computer, draw fewer pixels rather than fewer frames
    if (gap < 100) { slow += gap; if (++count === 50) { if (slow / 50 > 21 && sharp > .7) { sharp = Math.max(.7, Math.min(sharp, devicePixelRatio || 1) * .82); size(); } slow = count = 0; } }
    go();
  }
  function go() { if (!raf && !calm.matches) raf = requestAnimationFrame(loop); }

  // A mouse wheel moves in hard steps; turn each step into a glide. Touchpads are already smooth, so leave them alone.
  let goal = 0, at = 0, gliding = false, pad = 0;
  function glide(dt) {
    if (!gliding) return;
    at += (goal - at) * (1 - Math.exp(-dt * 7)); if (Math.abs(goal - at) < .4) { at = goal; gliding = false; }
    scrollTo({ top: at, behavior: 'instant' });
  }
  let gr = 0, gp = 0; const lone = n => { gr = 0; if (!gliding || (on && raf)) return; glide(Math.min(.05, (n - gp) / 1000)); gp = n; gr = requestAnimationFrame(lone); };
  addEventListener('wheel', e => {
    if (calm.matches || e.ctrlKey || e.shiftKey || e.deltaX) return;
    const d = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    if (Math.abs(d) < 50) pad = e.timeStamp; if (e.timeStamp - pad < 600 && pad) { gliding = false; return; }
    e.preventDefault(); if (!gliding) { at = goal = scrollY; gliding = true; }
    goal = clamp(goal + d, 0, document.documentElement.scrollHeight - innerHeight);
    if (!(on && raf) && !gr) { gp = performance.now(); gr = requestAnimationFrame(lone); }
  }, { passive: false });
  for (const n of ['pointerdown', 'keydown', 'touchstart']) addEventListener(n, () => { gliding = false; }, { passive: true });

  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { tx = e.clientX / W * 2 - 1; ty = e.clientY / H * 2 - 1; } }, { passive: true });
  addEventListener('scroll', () => { if (calm.matches) { target(); words(); frame(); } }, { passive: true });
  document.addEventListener('visibilitychange', go);
  calm.addEventListener('change', () => { target(); words(); frame(); go(); });
  cv.addEventListener('webglcontextlost', () => cv.classList.add('still'));
  if (gl) { build(); load().catch(() => cv.classList.add('still')); } else cv.classList.add('still');
  new IntersectionObserver(e => { on = e[0].isIntersecting; go(); }).observe(el('story'));
  new IntersectionObserver(e => head.classList.toggle('solid', !e[0].isIntersecting && e[0].boundingClientRect.top < 0), { rootMargin: '-64px 0px 0px' }).observe(el('story'));
  new ResizeObserver(size).observe(cv);
  target(); cam = aim; size(); go();
}
