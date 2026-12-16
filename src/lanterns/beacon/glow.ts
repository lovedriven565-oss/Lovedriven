import * as T from 'three';
import { createSnowParticleTexture } from '../../engine/proceduralTextures';

// Several fixed lights on a single building. The quads always face
// the camera, so all of them share one draw and no sampled halo texture.
export function windowLights(group:T.Object3D,lights:[number,number,number,number,number][]) {
  const positions:number[]=[],corners:number[]=[],index:number[]=[];
  for(const [x,y,z,diameter,alpha] of lights){
    const first=positions.length/3;
    for (const j of [-1,1]) for(const i of [-1,1]) {
      positions.push(x,y,z);
      corners.push(i,j,diameter*.5,alpha);
    }
    index.push(first,first+1,first+2,first+1,first+3,first+2);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('corner',new T.Float32BufferAttribute(corners,4));
  g.setIndex(index);
  const mesh=new T.Mesh(g,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec4 corner;
      varying vec3 uvw;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        mv.xy+=corner.xy*corner.z;
        uvw=vec3(corner.xy,corner.w);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      varying vec3 uvw;
      void main(){
        float glow=max(0.,1.-dot(uvw.xy,uvw.xy));
        gl_FragColor=vec4(1.,.51,.13,uvw.z*glow*glow);
      }`
  }));
  group.add(mesh);
}

export function halo(parent:T.Object3D,x:number,y:number,z:number,size:number,color=0xff952d) {
  const sprite=new T.Sprite(new T.SpriteMaterial({
    color,opacity:.67,map:createSnowParticleTexture(),depthWrite:false,
    blending:T.AdditiveBlending,transparent:true,
  }));
  sprite.position.set(x,y,z);
  sprite.scale.setScalar(size);
  parent.add(sprite);
  return sprite;
}
