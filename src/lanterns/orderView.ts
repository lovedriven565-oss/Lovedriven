import { snowShed } from './beacon/shelter';
import { reflectorView } from './beacon/reflectorView';
import { signalView } from './beacon/signalView';
import { hazardView } from './beacon/hazardView';
import { glacier } from './beacon/glacier';
import { crossingView, type Pins } from './beacon/crossingView';
import { coastline, startHeadland } from './beacon/coast';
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

export function decorateOrder(current: () => Order,pins?:Pins) {
  return async (scene:T.Scene, sled:T.Group) => {
    const p=routes[current().variant];
    const light=alpineLight(scene);
    const journey=!!current().journey;
    const trial=!journey && !!current().crossing;
    const mode=journey?'journey':trial;
    const adventure=!!mode;
    const models=await loadModels(light,mode).catch(error=>{
      light.dispose();
      throw error;
    });
    const town=valley(scene,p,models,light,mode);
    const stream=creek(scene,p,light,adventure);
    const mill=waterMill(scene,p,models,adventure);
    const road=buildRoad(scene,p,light,mode);
    function downstream(){
      const drawRigging=rigging(scene,sled,p,models);
      const drawSawmill=sawmill(scene,p,models,light,journey);
      const drawCanyon=canyon(scene,p,models,light);
      const drawCoastline=coastline(scene,p,models,light,journey);
      const shed=journey?snowShed(scene,p,light):null;
      const mirror=journey?reflectorView(scene,p,light):null;
      const drawGlacier=glacier(scene,p,models,light);
      const signals=signalView(scene,p,light,models);
      const shelter=p.fork.merge+22;
      const kit=models.place(scene,'repair',pathX(p,shelter,-12.7),snow(p,shelter,-11)+1.08,shelter,3.8,Math.PI-.46);
      const hazards=hazardView(scene,sled,p,light);
      return (o:Order,reduced:boolean)=>{
        const z=o.race.z;
        drawRigging(o,reduced);
        drawSawmill(o,reduced);
        drawCanyon(o,reduced);
        drawCoastline(o,reduced);
        drawGlacier(o,reduced);
        mirror?.(o,reduced);
        shed?.(z);
        hazards(o,reduced);
        kit.visible=!o.repaired && z>shelter-118 && z<shelter+7;
        signals(o,reduced);
      };
    }
    const drawCrossing=adventure?crossingView(scene,sled,p,models,light,pins):null;
    const headland=trial?startHeadland(scene,models,light):null;
    const rest=trial?null:downstream();
    const generator=cargo(scene,sled,models,p);
    const tracks=runnerTracks(scene,p);
    return {
      journey:()=>current().journey,
      crossing:()=>current().crossing,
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
        headland?.(z);
        drawCrossing?.(o,camera);
        rest?.(o,reduced);
        generator(o,reduced);
        tracks(o);
      },
      dispose() {
        stream.dispose();
        light.dispose();
        models.dispose();
      }
    };
  };
}
