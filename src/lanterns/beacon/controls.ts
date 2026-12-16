import { clamp } from '../course';
import { target, type Order } from '../order';
import { COST } from './profile';

type Drag={id:number;origin:number;x:number;aim:number};
type Goal=ReturnType<typeof target>;
type Role='solo'|'pilot'|'navigator';

// The steering thumb and the action thumb have independent lifetimes.
// A disappearing button must not eat pointerup, leaving a later hook held.
export function controls(current:()=>Order,role:Role,send:(held:boolean,goal:Goal,cancel?:boolean)=>void) {
  const input={
    keys:new Set<string>(),
    drag:null as Drag|null,
    held:false,
    pointer:null as number|null,
    pressed:null as Goal,
  };
  function release(cancel=false,silent=false){
    input.pointer=null;
    if(input.held && role==='navigator' && !silent)send(false,null,cancel);
    if(cancel)input.pressed=null;
    input.held=false;
  }
  function clear(silent=false){
    input.keys.clear();
    input.drag=null;
    release(true,silent);
  }
  function press(pointer:number|null=null){
    const order=current();
    if(order.race.phase!=='run' || input.held || role==='pilot')return;
    const goal=target(order);
    if(!goal || (goal!=='pine' && goal!=='ring' && order.energy<COST))return;
    input.pointer=pointer;
    input.held=true;
    input.pressed=goal;
    if(role==='navigator')send(true,goal);
  }
  function pointerEnd(e:PointerEvent){
    if(input.drag?.id===e.pointerId)input.drag=null;
    if(input.pointer!==e.pointerId)return;
    release(e.type==='pointercancel');
  }
  function move(id:number,x:number,width:number){
    const d=input.drag;
    if(d?.id===id)d.aim=clamp(d.x+(d.origin-x)/Math.min(width/40,18),-10.4,10.4);
  }
  function steer(){
    return input.drag?clamp((input.drag.aim-current().race.x)*.39,-1,1)
      :Number(input.keys.has('ArrowLeft'))-Number(input.keys.has('ArrowRight'));
  }
  return {input,clear,press,release,pointerEnd,move,steer};
}
