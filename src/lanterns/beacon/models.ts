import * as T from 'three';
import type { Adventure } from './journey';
import { getSharedGltfLoader } from '../../engine/glbAssets';
import { atmosphere, root, type Light } from './light';

const files = {
  mill:'01-mill', generator:'02-generator', rocks:'06-rocks', cottage:'07-cottage',
  lantern:'08-lantern', pine:'09-pine', yard:'10-sawmill', arch:'12-arch',
  falls:'13-waterfall', dock:'14-dock', tower:'15-lighthouse',
  socket:'16-socket', chute:'17-chute', signal:'18-signal', sluice:'19-sluice',
  repair:'20-repair', winch:'21-winch', cradle:'22-cradle', buoy:'23-buoy',
};
type Model = keyof typeof files;
export type Models = Awaited<ReturnType<typeof loadModels>>;

type Finish = Model|'lenses'|'lid';
function painted(light:Light,map:T.Texture,key:Finish) {
  const material=new T.ShaderMaterial({
    uniforms:{...light.uniforms, albedo:{value:map}, cells:{value:0}, live:{value:0}, streamLevel:{value:0}},
    side:T.DoubleSide,
    defines:{[key.toUpperCase()+'_ASSET']:1},
    vertexShader:`
      varying vec2 st;
      varying vec3 world, n, local;
      uniform float live;
      void main(){
        st=uv;
        local=position;
        mat4 pose=modelMatrix;
        #ifdef USE_INSTANCING
          pose*=instanceMatrix;
        #endif
        vec3 point=position;
        vec3 face=normal;
        #ifdef DOCK_ASSET
          // Only the cast bell below the hanger moves. Local coordinates
          // stay unrotated for the emissive metal mask in the fragment stage.
          if(abs(point.x+.042)<.032 && point.z>.18 && point.y>.12 && point.y<.221){
            vec2 pivot=vec2(-.042,.219);
            mat2 turn=mat2(cos(live),sin(live),-sin(live),cos(live));
            point.xy=turn*(point.xy-pivot)+pivot;
            face.xy=turn*face.xy;
          }
        #endif
        world=(pose*vec4(point,1.)).xyz;
        n=mat3(pose)*face;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${atmosphere}
      uniform sampler2D albedo;
      uniform float cells, live, streamLevel;
      varying vec2 st;
      varying vec3 world,n,local;
      void main(){
        vec3 base=texture2D(albedo,st).rgb;
        vec3 normal=normalize(n);
        vec3 eye=normalize(cameraPosition-world);
        vec3 sun=normalize(vec3(.64,.62,.47));
        float nl=max(0.,dot(normal,sun));
        float rim=pow(1.-abs(dot(normal,eye)),3.);
        vec3 ambient=vec3(.39,.55,.81)*(.83+.29*normal.y);
        vec3 color=base*(ambient+vec3(1.09,.77,.44)*nl);
        color+=base*rim*vec3(.91,.58,.34);
        color=mix(color,base*vec3(.23,.36,.67)*(.7+.4*normal.y+.35*nl),dusk);
        #if defined(MILL_ASSET) || defined(ROCKS_ASSET) || defined(DOCK_ASSET) || defined(SLUICE_ASSET) || defined(CHUTE_ASSET) || defined(BUOY_ASSET)
          float waterline=local.y;
          // The rotor has its own moving pivot. Use the same world-space
          // water level on the paddles and on the stone supports.
          #ifdef MILL_ASSET
            waterline=(world.y-streamLevel)*.055-.48;
          #endif
          #ifdef ROCKS_ASSET
            waterline-=.17;
          #endif
          float wet=1.-smoothstep(-.42,-.22,waterline+.06*texture2D(grain,world.xz*.08).r);
          color*=1.-wet*.61;
          float sparkle=pow(max(0.,dot(normal,normalize(eye+sun))),21.);
          color+=(rim*.15+sparkle*.44)*wet*vec3(.46,.79,1.);
        #endif
        #if defined(MILL_ASSET) || defined(COTTAGE_ASSET) || defined(LANTERN_ASSET) || defined(YARD_ASSET) || defined(TOWER_ASSET)
          float windowMask=smoothstep(.36,.79,base.r)*smoothstep(.17,.43,base.r-base.b);
          #ifdef LANTERN_ASSET
            windowMask=max(windowMask,step(.48,abs(local.x)*3.)*step(.14,base.r)*step(-.11,local.y));
          #endif
          #ifdef TOWER_ASSET
            windowMask=0.;
            if(local.y>.222 && local.y<.319) {
              color=mix(color*vec3(.08,.14,.24),vec3(1.6,.72,.14),live*smoothstep(.15,.55,base.r));
              windowMask*=live;
            }
          #endif
          color+=vec3(1.52,.62,.06)*windowMask;
          #ifdef MILL_ASSET
            // A honey-coloured pocket of reflected light under the eaves,
            // cold wet oak at the bottom of the paddles.
            color*=vec3(1.05,.9,.72);
            vec3 knot=texture2D(grain,world.xy*vec2(.13,.75)+world.zz*.14).rgb;
            color*=.72+.35*knot.g+.19*knot.b;
            float spill=exp(-length(local.yz-vec2(-.112,-.084))*7.);
            color+=vec3(.46,.15,.02)*spill*(.53+.67*knot.g);
          #endif
        #endif
        #ifdef DOCK_ASSET
          float brass=1.-smoothstep(.009,.049,distance(local,vec3(-.042,.17,.216)));
          float lamp=exp(-9.*distance(local,vec3(-.042,.17,.216)));
          color*=vec3(1.34,.96,.78);
          color+=vec3(1.47,.54,.06)*(lamp+.69*brass);
        #endif
        #if defined(LENSES_ASSET) || defined(SIGNAL_ASSET)
          float lens=clamp(floor((local.y-.031)/.113),0.,2.);
          float on=step(lens+.5,cells);
          vec3 shine=mix(vec3(1.95,.57,.07),vec3(.23,1.7,2.4),live);
          #ifdef LENSES_ASSET
            color=mix(color*.28,shine*(.82+.18*nl),on);
          #else
            float glass=length(local.xy-vec2(.0,.089+.111*lens));
            float lensMask=(1.-smoothstep(.028,.045,glass))*step(.012,local.z);
            color=mix(color,mix(color*.48,shine*(.98-15.*glass),on),lensMask);
          #endif
        #endif
        #ifdef SOCKET_ASSET
          float port=length(local.xy+vec2(.0,.069));
          float ring=1.-smoothstep(.006,.021,abs(port-.168));
          color+=vec3(.04,1.52,2.)*step(.035,local.z)*ring*live;
        #endif
        #if defined(CRADLE_ASSET) || defined(REPAIR_ASSET) || defined(WINCH_ASSET) || defined(CHUTE_ASSET)
          color*=vec3(1.25,1.13,.97);
        #endif
        #ifdef GENERATOR_ASSET
          color*=vec3(1.73,1.15,1.06);
          if(local.z>.2 && local.x>.075 && local.x<.34 && local.y>-.025 && local.y<.106){
            // Clamp the three lenses before sampling the mask. Repetition
            // would draw a fourth light on the brass lip of the panel.
            float cell=clamp(floor((local.x-.114)/.07),0.,2.);
            vec2 lens=local.xy-vec2(.149+cell*.07,.038);
            float lamp=1.-smoothstep(.016,.03,length(lens));
            float on=step(cell+1.,cells);
            float panel=1.-smoothstep(.03,.047,max(abs(local.x-.22)-.068,abs(lens.y)));
            color=mix(color,vec3(.013,.009,.012),panel*.95);
            color=mix(color,mix(vec3(.044,.045,.054),vec3(2.,.91,.083),on),lamp);
            color+=vec3(.69,.26,.02)*on*exp(-length(lens)*44.);
          }
          if(local.z>.2 && local.x<0.) color+=vec3(.015,1.,1.4)*smoothstep(.12,.5,base.g-base.r);
          color+=vec3(.08,.38,.55)*live*max(0.,1.-length(local.xy+vec2(.19,.032))*4.);
        #endif
        vec3 lit=air(color,world);
        #ifdef TOWER_ASSET
          if(world.z<350.) lit=mix(lit,color*vec3(.52,.63,.89),.68);
        #endif
        gl_FragColor=vec4(lit,1.);
        #include <colorspace_fragment>
      }`
  });
  return material;
}

// Geometry, maps and materials are shared by all placements of the same model.
export async function loadModels(light:Light,adventure:Adventure=false) {
  const loader=await getSharedGltfLoader();
  // Scenic assets for later chapters are optional. The mechanical gate,
  // hook, shelf and route stay usable if their scenery arrives late.
  const queue=new Map<Model,number>([
    ['sluice',45],['chute',65],['pine',90],['winch',115],['signal',140],
    ['yard',280],['cradle',450],['arch',650],['falls',1050],['repair',1350],
    ['dock',1900],['buoy',2060],['socket',2470],
  ]);
  const waiting=new Map<Model,T.Group[]>();
  let closed=false;
  const sources=new Map<Model,T.Group>();
  const materials=new Map<Finish,T.ShaderMaterial>();
  const maps=new Set<T.Texture>();
  async function load(key:Model) {
    const {scene}=await loader.loadAsync(root+files[key]+'.glb');
    scene.traverse(child=>{
      if (!(child instanceof T.Mesh)) return;
      const original=child.material as T.MeshStandardMaterial;
      const map=original.map!;
      if(closed) {
        child.geometry.dispose();
        original.dispose();
        map.dispose();
        (map.image as ImageBitmap)?.close?.();
        return;
      }
      maps.add(map);
      const paint=key==='signal' && child.name==='lenses'?'lenses':
        key==='socket' && child.name==='lid'?'lid':key;
      if(!materials.has(paint)) materials.set(paint,painted(light,map,paint));
      child.material=materials.get(paint)!;
      original.dispose();
    });
    if(closed) return;
    sources.set(key,scene);
    waiting.get(key)?.forEach(node=>node.add(scene.clone()));
    waiting.delete(key);
  }
  try {
    // The full adventure uses the crossing controls instead of a signal.
    // The rock faces first appear downstream at the glacier.
    if(adventure==='journey')queue.set('rocks',965);
    const initial:Model[]=adventure===true?['mill','generator','cottage','lantern','tower']:
      (Object.keys(files) as Model[]).filter(key=>!queue.has(key));
    if(adventure==='journey')queue.delete('signal');
    if(adventure===true)for(const key of queue.keys()){
      if(key!=='sluice' && key!=='winch' && key!=='chute')queue.delete(key);
    }
    await Promise.all(initial.map(load));
  } catch(error) {
    dispose();
    throw error;
  }
  function update(mark:number) {
    for(const [key,threshold] of queue) {
      if(mark<threshold) continue;
      queue.delete(key);
      void load(key).catch(error=>{
        if(!closed) console.warn('Не загрузились декорации',key,error);
      });
    }
  }
  function place(parent:T.Object3D,key:Model,x:number,y:number,z:number,scale:number,yaw=Math.PI) {
    const source=sources.get(key);
    const group=source?.clone() ?? new T.Group();
    if(!source){
      const instances=waiting.get(key) ?? [];
      instances.push(group);
      waiting.set(key,instances);
    }
    group.position.set(x,y,z);
    group.rotation.y=yaw;
    group.scale.setScalar(scale);
    parent.add(group);
    return group;
  }
  function dispose() {
    closed=true;
    waiting.clear();
    maps.forEach(map=>{map.dispose();(map.image as ImageBitmap)?.close?.()});
    materials.forEach(m=>m.dispose());
  }
  return {place,dispose,materials,update};
}
