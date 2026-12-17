import { signalView } from './beacon/signalView';
import { hazardView } from './beacon/hazardView';
import { glacier } from './beacon/glacier';
import { coastline } from './beacon/coast';
import { canyon } from './beacon/canyon';
import { sawmill } from './beacon/yard';
import { rigging } from './beacon/rigging';
import * as T from 'three';
import { waterMill } from './mill';
import { creek } from './millCreek';
import type { Order } from './order';
import { routes } from './beacon/profile';
import { alpineLight } from './beacon/light';
import { loadModels } from './beacon/models';
import { valley } from './beacon/valley';
import { buildRoad } from './beacon/road';
import { cargo } from './beacon/cargo';
import { runnerTracks } from './beacon/runners';
import { pathX, snow } from './beacon/surface';
import { treasures } from './beacon/treasures';
import { wildlife } from './beacon/wildlife';
import { companion } from './beacon/companion';

export function decorateOrder(current: () => Order) {
  return async (scene:T.Scene, sled:T.Group) => {
    const p=routes[current().variant];
    const light=alpineLight(scene);
    const models=await loadModels(light).catch(error=>{
      light.dispose();
      throw error;
    });
    const town=valley(scene,p,models,light);
    const stream=creek(scene,p,light);
    const mill=waterMill(scene,p,models);
    const road=buildRoad(scene,p,light);
    const drawRigging=rigging(scene,sled,p,models);
    const drawSawmill=sawmill(scene,p,models,light);
    const drawCanyon=canyon(scene,p,models,light);
    const drawCoastline=coastline(scene,p,models,light);
    const drawGlacier=glacier(scene,p,models,light);
    const signals=signalView(scene,p,light,models);
    const shelter=p.fork.merge+22;
    const kit=models.place(scene,'repair',pathX(p,shelter,-12.7),snow(p,shelter,-11)+1.08,shelter,3.8,Math.PI-.46);
    const hazards=hazardView(scene,sled,p,light);
    const generator=cargo(scene,sled,models,p);
    const tracks=runnerTracks(scene,p);
    const cache=treasures(scene,p,models);
    const animals=wildlife(scene,p,models);
    const fox=companion(p);
    return {
      motion:()=>current().ride,
      landingAge:()=>current().race.time-current().landedAt,
      aimForBridge() {
        const {race:r,arch}=current();
        return arch && r.z<p.fork.decision && r.x<=-3;
      },
      update(camera:T.Camera,reduced:boolean) {
        const o=current();
        const {z,time,arrival}=o.race;
        models.update(p.survey(z));
        light.update(p,z,time+arrival,camera);
        town(z);
        stream.update(o,reduced);
        mill(o,reduced);
        road(o);
        drawRigging(o,reduced);
        drawSawmill(o,reduced);
        drawCanyon(o,reduced);
        drawCoastline(o,reduced);
        drawGlacier(o,reduced);
        hazards(o,reduced);
        kit.visible=!o.repaired && z>shelter-118 && z<shelter+7;
        signals(o,reduced);
        generator(o,reduced);
        tracks(o);
        cache.update(o);
        animals.update(o);
      },
      fox(z:number,speed:number,dt:number,time:number){ return fox(z,speed,dt,time); },
      treasureCount(){ return cache.count(); },
      treasureTotal(){ return cache.total; },
      dispose() {
        stream.dispose();
        light.dispose();
        models.dispose();
      }
    };
  };
}
