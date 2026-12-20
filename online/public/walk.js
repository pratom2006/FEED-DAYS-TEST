// Only confirm an existing walk while its world update is still outstanding.
// Both pulses belong to one sync, so they can never consume an action sequence.
// At 600 ms RTT the next normal input arrives at +680. Either message
// alone bridges that gap within the existing 450 ms input lifetime.
const first=300,second=420,latest=750;

export function walkRelay({send,current,now,schedule=setTimeout,cancel=clearTimeout}){
  let job=null,timer=null,slow=false;
  function disarm(){
    if(timer!==null)cancel(timer);
    timer=null;
  }
  function stop(force=false){
    if(!job?.moving)return;
    job.released=true;
    // For a previously fast link the next sync normally delivers the stop.
    // If this reply stalls, the first timer sends the release instead.
    if(!slow&&!job.pulsed&&!force&&(!job.pending||now()-job.sent<first))return;
    if(!job.pending&&now()-job.sent>latest)return;
    disarm();
    job.moving=false;
    send({token:job.token,seq:job.seq,pulse:0});
  }
  function confirm(request,pulse){
    if(request!==job||!job.pending)return;
    timer=null;
    const age=now()-job.sent;
    if(age>latest)return; // Never catch up timers after a suspended event loop.
    const {token,seq,route}=job;
    const live=current();
    job.pulsed=true;
    if(job.released||!live)return stop();
    const {x,y}=live;
    if(route!==undefined){
      if(live.route!==route||x||y)return stop();
      send({token,seq,pulse,route});
    }else{
      if(!(x||y))return stop();
      send({token,seq,pulse,x,y});
    }
    if(pulse===1&&age<second-60)timer=schedule(()=>confirm(request,2),second-age);
  }
  function watch({token,seq,x,y,destination,travel,trade,stall,hunt}){
    disarm();
    const moving=!!((x||y||destination)&&!travel&&!trade&&!stall&&!hunt);
    const request=job={token,seq,route:destination?.id,moving,sent:now(),pending:true};
    if(moving)timer=schedule(()=>confirm(request,1),first);
  }
  function ack(seq){
    if(!job||job.seq!==seq||!job.pending)return;
    disarm();
    job.pending=false;
    slow=now()-job.sent>=first;
    if(job.released)stop();
  }
  function reset(){
    disarm();
    job=null;slow=false;
  }
  return {watch,ack,stop,reset};
}
