// Fixed window, not a trailing debounce: continuous events cannot postpone refresh forever.
// Scope is owned by the caller; dispose on tenant/section change.
export function createRefreshBatch(run, delay = 250, clock = {setTimeout,clearTimeout}) {
  let timer=null,disposed=false;
  return {
    request(){
      if(disposed||timer!==null)return;
      timer=clock.setTimeout(()=>{
        timer=null;
        if(!disposed)run();
      },delay);
    },
    dispose(){
      disposed=true;
      if(timer!==null){clock.clearTimeout(timer);timer=null;}
    },
  };
}
