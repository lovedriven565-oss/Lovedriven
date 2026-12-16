import { advance, type Order, type target } from './order';
import type { Effect } from './race';

type Command = { attempt:number; seq:number; held:boolean; pressed:ReturnType<typeof target> };

// Local two-client harness. The pilot owns the only simulation.
export function pilot(channel: BroadcastChannel, order: Order, attempt: number) {
  let last = 0;
  let held = false;
  const queue: Command[] = [];
  channel.onmessage = ({data}: MessageEvent<Command>) => {
    if (!data || order.race.phase!=='run' || typeof data.held!=='boolean')return;
    if (data.attempt !== attempt+order.attempt || !Number.isSafeInteger(data.seq) || data.seq <= last) return;
    last = data.seq;
    queue.push(data);
  };
  return (steer:number, effect:(id:Effect)=>void) => {
    const command = queue.shift();
    if (command) held = command.held;
    const generation=order.attempt;
    advance(order,steer,held,command?.pressed ?? null,effect);
    if(generation!==order.attempt){
      held=false;
      queue.length=0;
    }
    if (command || order.frame % 6 === 0 || generation!==order.attempt)
      channel.postMessage({attempt:attempt+order.attempt,last,order});
  };
}
