// A live Node process can be stuck awaiting I/O even after the server has
// dropped the connection. Never manufacture a DB heartbeat from this timer.
export function projectionWatchdog(onStall:(stage:string)=>void) {
  let stage='startup';
  // Twice the read-side freshness window. Long scans and receipt batches
  // report progress per completed item, even before their final heartbeat.
  const timer=setTimeout(()=>onStall(stage),180_000).unref();
  return {
    enter(name:string){stage=name;},
    progress(){timer.refresh();},
    close(){clearTimeout(timer);},
  };
}
