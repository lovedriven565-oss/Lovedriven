import * as T from 'three';
import type { Adventure } from './journey';
import { gap } from './crane';
import { blueIce, clamp, ease, mix, windowAt } from '../course';
import type { Order } from '../order';
import { atmosphere, type Light } from './light';
import { mill, type Route } from './profile';
import { crossing, pathX, rampHeight, snow, split, surface } from './surface';
import { boardwalk } from './ride';

function snowMaterial(light:Light) {
  return new T.ShaderMaterial({
    uniforms:{...light.uniforms, mill:{value:mill.wheel}, upper:{value:0}},
    side:T.DoubleSide,
    vertexShader:`
      attribute vec4 info;
      attribute vec3 cover;
      varying vec4 road;
      varying vec3 world, shade, N;
      void main(){
        road=info; shade=cover; world=position; N=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      ${atmosphere}
      varying vec4 road;
      varying vec3 world, shade, N;
      uniform float mill, upper;
      void main(){
        float x=road.x, z=world.z;
        float track=road.w<0.?mix(-road.y,road.y,upper):road.y;
        float ice=road.z;
        float side=abs(x);
        vec2 st=vec2(x,z);
        vec3 coarse=texture2D(grain,world.xz*.037).rgb;
        vec3 fine=texture2D(grain,world.xz*.26).rgb;
        vec3 dragged=texture2D(grain,vec2(x*.32,z*.017)).rgb;
        float ruts=dragged.g*.55+dragged.b*.45;
        float edge=smoothstep(7.,11.,side);
        float lane=abs(x-track+(coarse.r-.5)*.24);
        float polish=1.-smoothstep(3.,7.,lane);
        float grooves=1.-smoothstep(.0,.11+fwidth(x),abs(lane-.67));
        vec3 n=normalize(N+vec3(fine.g-.5,0.,fine.b-.5)*.11);
        vec3 eye=normalize(cameraPosition-world);
        vec3 sun=normalize(vec3(.48,.75,.45));
        float angle=max(0.,dot(n,sun));
        float flecks=smoothstep(.82,.96,fine.g)*smoothstep(.38,.66,coarse.g);
        float cloud=smoothstep(.21,.79,coarse.r*.74+fine.b*.26);
        float needles=texture2D(grain,vec2((x-z)*.035,(z+.5*x)*.116)).b;
        float open=smoothstep(.22,.62,cloud*.55+needles*.32+(.5-edge)*.31);
        float exposure=mix(.11,.92,open)*angle;
        float shadeBand=texture2D(grain,vec2(world.z-world.x*.65,world.x)*vec2(.023,.011)).g;
        float branches=texture2D(grain,vec2(world.z-world.x*.68,world.x)*vec2(.082,.045)).r;
        float lattice=smoothstep(.36,.63,shadeBand*.43+branches*.36+needles*.21);
        float sunPatch=mix(.13,1.03,lattice)*(.43+exposure*.79);
        vec3 color=mix(vec3(.144,.267,.49),vec3(1.15,.975,.815),clamp(sunPatch,0.,1.));
        color*=.74+.254*fine.g+.169*coarse.b;
        // A wind-scoured lip on either side of the runners' two grooves.
        color*=1.-.24*(1.-smoothstep(.018,.083+fwidth(x),abs(lane-.78)));
        color+=.19*(1.-smoothstep(.018,.092+fwidth(x),abs(lane-.88)))*lattice;
        color*=1.-edge*.34;
        color=mix(color,vec3(.11,.35,.55)+.24*coarse.b,ice*.72);
        color*=1.-polish*(.21-.29*ruts)-.18*grooves;
        color+=.14*polish*pow(ruts,3.);
        color+=.58*flecks+vec3(.23,.18,.11)*polish*pow(max(0.,dot(eye,reflect(-sun,n))),25.);
        color*=mix(vec3(1.),vec3(.28,.44,.74),dusk)*mix(vec3(1.),vec3(.32,.68,.94),cave);
        float pool=shade.x;
        pool+=exp(-.009*dot(st-vec2(9.,mill),st-vec2(9.,mill)))*.84;
        color+=pool*vec3(1.2,.53,.095)*(.67+fine.r*.59);
        // Parallel runner traces are visible even when the sun is behind us.
        float trail=abs(road.w)*(1.-smoothstep(66.,113.,distance(cameraPosition,world)));
        float width=.032+min(.076,fwidth(x)*.29);
        float glint=1.-smoothstep(width,width+.085,abs(lane-.46));
        float dust=1.-smoothstep(.04,1.08,lane);
        float gold=(glint*.74+dust*(.22+fine.g*.46))*trail;
        color=mix(color,vec3(1.,.48,.051),clamp(gold,0.,.76));
        color+=vec3(.37,.16,.031)*glint*trail;
        if(shade.y>.01){
          float plank=fract(z*1.25+.008*coarse.r);
          vec3 timber=mix(vec3(.092,.04,.031),vec3(.42,.215,.105),ruts);
          timber*=.34+.66*smoothstep(.016,.095,plank);
          timber+=vec3(.26,.41,.58)*smoothstep(.52,.89,coarse.r+.24*fine.g);
          float salty=smoothstep(.39,.66,coarse.g*.67+fine.r*.33);
          timber=mix(timber,vec3(.044,.075,.119)+.073*coarse.b,salty*dusk*.49);
          timber+=vec3(.83,.37,.11)*pool*(.53+.66*coarse.r);
          float drift=smoothstep(.42,.85,coarse.b+.16*fine.g);
          color=mix(color,timber,shade.y*(1.-edge*drift));
        }
        vec3 rock=texture2D(grain,vec2(world.y*.032,world.z*.025+world.x*.016)).rgb;
        float strata=texture2D(grain,vec2(world.y*.172+rock.g*.13,world.z*.013)).b;
        vec3 granite=mix(vec3(.021,.036,.059),vec3(.16,.18,.22),strata*rock.g+fine.g*.29);
        float cap=smoothstep(.72,.93,abs(n.y)+rock.r*.36);
        color=mix(color,mix(granite,color,cap),shade.z);
        gl_FragColor=vec4(air(color,world),1.);
        #include <colorspace_fragment>
      }`
  });
}

class Strip {
  positions:number[]=[];
  info:number[]=[];
  cover:number[]=[];
  indices:number[]=[];
  previous=-1;
  bands:{z:number;start:number;count:number}[]=[];
  row(count:number, vertex:(i:number)=>void) {
    const start=this.positions.length/3;
    const first=this.indices.length;
    for(let i=0;i<count;i++){
      vertex(i);
      if(this.previous>=0 && i) {
        const a=this.previous+i-1,b=start+i-1;
        this.indices.push(a,b,b+1,a,b+1,a+1);
      }
    }
    if(first<this.indices.length){
      this.bands.push({z:this.positions[start*3+2],start:first,count:this.indices.length-first});
    }
    this.previous=start;
  }
  finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    g.setAttribute('info',new T.Float32BufferAttribute(this.info,4));
    g.setAttribute('cover',new T.Float32BufferAttribute(this.cover,3));
    // Pack the snowy floor and the planks above it in station order.
    // Culling then changes two integers, without repacking vertices, losing
    // detail near the runners or drawing 90 m of unused distant terrain.
    const bands=this.bands.sort((a,b)=>a.z-b.z);
    const ordered:number[]=[];
    for(const band of bands){
      const {start,count}=band;
      band.start=ordered.length;
      for(let j=start;j<start+count;j++)ordered.push(this.indices[j]);
    }
    g.setIndex(ordered);
    g.computeVertexNormals();
    function crop(back:number,front:number){
      let a=0,b=bands.length-1;
      while(a<=b && bands[a].z<back)a++;
      // Include a full row across the far boundary. Even at an inserted
      // jump lip, no pair of neighbouring stations is more than 3 m apart.
      while(b>=a && bands[b].z>front+3)b--;
      if(a>b)return false;
      g.setDrawRange(bands[a].start,bands[b].start+bands[b].count-bands[a].start);
      return true;
    }
    return {geometry:g,crop};
  }
}

export const spacing=36;
export function bankEdge(p:Route,z:number,side:number) {
  return side>0 ? 11 : -11+10*split(p,z);
}
export function flank(p:Route,z:number,side:number,d:number,journey=false) {
  const edge=bankEdge(p,z,side);
  const mark=p.survey(z);
  const ravine=side<0 ? split(p,z) : 0;
  const cliff=windowAt(mark,1570,2670,170)*(side>0?1-windowAt(mark,2170,2390,65):1);
  const port=side<0?windowAt(mark,3480,3780,60):0;
  const stream=side>0?windowAt(z,mill.start-10,mill.lip+20,16):0;
  const hill=(.19+.23*Math.sin(.056*z+side)+.11*Math.cos(d*.52+z*.13));
  const bay=side>0?windowAt(mark,3760,journey?4020:3910,24):0;
  const drop=Math.max(ravine,port,stream,bay);
  return snow(p,z,edge)+(1-drop)*(.8*ease(0,2,d)+d*hill+cliff*ease(2,22,d)*28)-
    (42*ravine+9*port+4*stream+14*bay)*ease(0,5,d)-ease(26,78,d)*24;
}

function section(p:Route,a:number,b:number,adventure:Adventure) {
  const strip=new Strip();
  const zs=new Set<number>([b]);
  if(adventure && mill.start>a && mill.start<b){
    zs.add(mill.start);
    zs.add(mill.start+.04);
    zs.add(mill.lip-.04);
    zs.add(mill.lip);
  }
  for(let z=a;z<b;z+=3) zs.add(z);
  for(const lip of p.ramps) {
    if (lip<a || lip>b || lip===mill.lip || lip===p.yard.gate) continue;
    zs.add(lip);
    if(lip+.04<b) zs.add(lip+.04);
  }
  const bank=[1.6,4,10,19,35,78];
  const lanes=14;
  const rows=[...zs].sort((a,b)=>a-b);
  for(const z of rows){
    const left=bankEdge(p,z,-1);
    const mark=p.survey(z);
    const line=p.runnerLine(z,true,false);
    const guideFade=1-windowAt(z,adventure?crossing.bank-22:mill.start-18,mill.lip+60,14);
    const reward=p.bank(z)?.reward;
    const yard=z>=p.bends[1].end && z<p.yard.merge;
    const warning=p.hazards.some(h=>z>=h.z-52 && z<=h.z+5) || p.signals.some(s=>z>=s.z-75 && z<=s.z+8);
    const glow=(warning?.07:1)*(yard?-1:1)*guideFade*(reward?1.12:.53)*(1-ease(p.end-12,p.end+12,z));
    const dz=z-spacing*Math.round(z/spacing);
    strip.row(lanes+1+2*bank.length,i=>{
      const j=i-bank.length;
      const side=j<0?-1:1;
      const d=j<0?bank[-j-1]:j>lanes?bank[j-lanes-1]:0;
      let x=d?bankEdge(p,z,side)+side*d:mix(left,11,j/lanes);
      // Reuse lane vertices for the two lips of the packed shoulder.
      // Cut away the river bed *between* the banks, up to the exact
      // beginning of the deck. The old ford has a submerged transition.
      if(adventure && z>=crossing.rampStart-3 && z<=mill.start+.04){
        if(j===1)x=crossing.rampX-crossing.rampHalf;
        if(j===2)x=crossing.rampX;
        if(j===3)x=crossing.rampX+crossing.rampHalf;
        if(j===4)x=crossing.rampX+crossing.rampHalf+.46;
      }
      const cut=adventure?Number(z>mill.start && z<mill.lip):windowAt(z,mill.start-5,mill.lip+13,6);
      const rise=adventure && z<=mill.start?rampHeight(z,x):0;
      const y=d?flank(p,z,side,d,adventure==='journey'):surface(p,z,x)+rise-cut*.42;
      const pool=Math.exp(-((Math.abs(x)-10)**2+dz**2)/21);
      const stone=d?Math.max(side<0?split(p,z):0,ease(1,13,d)*windowAt(mark,1570,2670,145)):0;
      strip.positions.push(pathX(p,z,x),y,z);
      strip.info.push(x,line,blueIce(mark),glow);
      strip.cover.push(pool,boardwalk(mark,x)*.86,stone);
    });
  }
  // Platforms have their own undersides and do not replace the safety lane.
  for(const bridge of [true,false]){
    const lo=bridge?p.fork.deck:p.yard.split;
    const hi=bridge?p.fork.merge:p.yard.merge;
    if(lo>=b || hi<=a) continue;
    strip.previous=-1;
    const start=Math.max(a,lo), end=Math.min(b,hi);
    for(let z=start;;z=Math.min(end,z+3)){
      // Journey logs replace this section of the raised deck. The lower
      // snow road is always continuous.
      if(adventure==='journey' && !bridge && Math.abs(z-p.yard.gate)<gap.halfLength) {
        strip.previous=-1;
        if(z===end)break;
        continue;
      }
      const right=bridge?-2.25:-.35;
      const plankCover=bridge?1:ease(lo,lo+12,z)*(1-ease(hi-12,hi,z));
      strip.row(7,i=>{
        const x=mix(-11,right,clamp((i-1)/4,0,1));
        const y=surface(p,z,x,bridge,!bridge);
        strip.positions.push(pathX(p,z,x,bridge),y+(i===0||i===6?-.78:.055*plankCover),z);
        strip.info.push(x,-6,0,0);
        strip.cover.push(0,plankCover,0);
      });
      if(z===end) break;
    }
  }
  return strip.finish();
}

export function buildRoad(scene:T.Scene,p:Route,light:Light,adventure:Adventure=false) {
  const material=snowMaterial(light);
  const sections:{mesh:T.Mesh;crop:(back:number,front:number)=>boolean}[]=[];
  const span=90;
  for(let a=-span;a<(adventure===true?crossing.finish:p.end)+180;a+=span) {
    const {geometry,crop}=section(p,a,a+span,adventure);
    const mesh=new T.Mesh(geometry,material);
    sections.push({mesh,crop});
    scene.add(mesh);
  }
  return (o:Order)=>{
    const {z,upper}=o.race;
    material.uniforms.upper.value=(z<p.yard.split?o.mill:upper)?1:0;
    const back=z-(o.race.detour?112:o.crossing?28:19),front=z+(o.race.detour?158:204);
    sections.forEach(({mesh,crop},i)=>{
      mesh.visible=(i-1)*span<front && i*span>back && crop(back,front);
    });
  };
}
