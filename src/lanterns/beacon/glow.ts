import * as T from 'three';
import { createSnowParticleTexture } from '../../engine/proceduralTextures';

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
