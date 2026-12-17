import { clamp } from '../course';
import { target, type Order } from '../order';
import type { YardCommand } from './crane';
import { COST } from './profile';
import { reachableHook, stopped } from './crossing';
import type { MillCommand, MillTarget } from './mechanisms';

type Drag={id:number;origin:number;x:number;aim:number};
type Goal=ReturnType<typeof target>;
type Role='solo'|'pilot'|'navigator';

// The steering thumb and the action thumb have independent lifetimes.
// A disappearing button must not eat pointerup, leaving a later hook held.
export function controls(current:()=>Order,role:Role,send:(held:boolean,goal:Goal,cancel?:boolean,hook?:MillTarget)=>void) {
  const input={
    keys:new Set<string>(),
    drag:null as Drag|null,
    held:false,
    released:false,
    yard:undefined as YardCommand|undefined,
    pointer:null as number|null,
    pressed:null as Goal,
    command:null as MillCommand|null,
    focus:null as MillTarget|null,
    hook:null as MillTarget|null,
    winding:false,
    braced:false,
  };
  function release(cancel=false,silent=false){
    input.pointer=null;
    if(input.held && role==='navigator' && !silent)send(false,null,cancel);
    input.released=input.held && !cancel;
    if(cancel)input.pressed=null;
    input.held=false;
    input.hook=null;
    input.winding=false;
    input.braced=false;
  }
  function clear(silent=false){
    input.keys.clear();
    input.drag=null;
    input.focus=null;
    input.command=null;
    input.yard=undefined;
    release(true,silent);
  }
  function press(pointer:number|null=null){
    const order=current();
    if(order.race.phase!=='run' || input.held || role==='pilot')return;
    const goal=target(order);
    if(!goal || (goal!=='pine' && goal!=='ring' && goal!=='hoist' && order.energy<COST))return;
    input.pointer=pointer;
    input.held=true;
    input.released=false;
    input.pressed=goal;
    if(role==='navigator')send(true,goal);
  }
  function yard(command:YardCommand){
    const o=current();
    if(role!=='navigator' && o.race.phase==='run' && o.journey?.crane.route==='parked')
      input.yard=command;
  }
  function focus(at:MillTarget){
    if(reachableHook(current(),at) && !input.held)input.focus=at;
  }
  function command(action:MillCommand){
    const o=current();
    if(!o.crossing || o.race.phase!=='run' || o.fall || role==='navigator')return;
    if(action==='fox' && (role!=='solo' || input.focus!=='lever'))return;
    input.command=action;
  }
  function hold(tool:'rope'|'crank',pointer:number|null=null){
    const o=current(),at=input.focus;
    if(input.held || o.race.phase!=='run' || !o.crossing)return;
    if(tool==='crank'){
      if(role==='navigator'||!stopped(o)||o.energy>=COST)return;
      input.winding=true;
    } else {
      if(role==='pilot'||!reachableHook(o,at))return;
      input.hook=at;
      if(role==='navigator')send(true,null,false,at);
    }
    input.held=true;
    input.pointer=pointer;
  }
  // Two visible windows can share a single keyboard. Once the navigator
  // has actually pulled the lever, they may keep leaning on it while the
  // pilot takes focus. This still requires the live crew heartbeat.
  function brace(){
    if(role!=='navigator')return;
    if(input.braced)return release();
    const c=current().crossing;
    if(!c || input.held || c.gate<.72 || input.focus!=='lever')return;
    hold('rope');
    input.braced=!!input.hook;
  }
  function millKey(code:string){
    if(code==='Digit1')focus('lever');
    else if(code==='Digit2')focus('water');
    else if(code==='Digit3')focus('winch');
    else if(code==='Space')hold('rope');
    else if(code==='KeyC')hold('crank');
    else if(code==='KeyF')command('fox');
    else if(code==='KeyE' && input.focus)command(input.focus);
    else if(code==='ArrowDown')command('stop');
    else if(code==='ArrowUp')command('go');
    else return false;
    return true;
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
  return {input,role,clear,press,release,pointerEnd,move,steer,focus,command,hold,brace,millKey,yard};
}
