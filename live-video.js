// One camera's live video. Hearth's server passes the introductions; the video then comes straight from the house.
const startWithin=15000,checkEvery=4000,frozenAfter=3;

// ask(body) posts to the server. onLive runs at the first frame, onEnd once if the video never starts or stops coming.
export function watchLive({iceServers,ask,onLive,onEnd}){
 let ended=false,playing=false,timer=null,last=0,still=0;
 const connection=new RTCPeerConnection({iceServers}),video=document.createElement('video'),stream=new MediaStream();
 video.muted=true;video.autoplay=true;video.playsInline=true;video.disablePictureInPicture=true;video.srcObject=stream;
 function close(){ended=true;clearTimeout(timer);connection.close();video.srcObject=null;video.remove();}
 function fail(){if(ended)return;close();onEnd();}
 connection.ontrack=event=>{stream.addTrack(event.track);video.play().catch(()=>{});};
 connection.onconnectionstatechange=()=>{if(['failed','closed'].includes(connection.connectionState))fail();};
 // A picture that stops moving is worse than an older one with its time on it.
 function check(){
  if(ended)return;
  still=video.currentTime===last?still+1:0;last=video.currentTime;
  if(still>=frozenAfter)return fail();
  timer=setTimeout(check,checkEvery);
 }
 video.onplaying=()=>{if(ended||playing||!video.videoWidth)return;playing=true;clearTimeout(timer);onLive(video,stream);timer=setTimeout(check,checkEvery);};
 // Waits for this device's ways to connect, but not for slow ones once a relay is found.
 const gathered=()=>new Promise(resolve=>{
  const wait=setTimeout(resolve,2500),done=()=>{clearTimeout(wait);resolve();};
  connection.onicecandidate=({candidate})=>{if(!candidate||candidate.type==='relay')done();};
 });
 timer=setTimeout(fail,startWithin);
 (async()=>{
  connection.addTransceiver('video',{direction:'recvonly'});
  const ready=gathered();await connection.setLocalDescription(await connection.createOffer());await ready;if(ended)return;
  const {answer,candidates}=await ask({offer:connection.localDescription.sdp});if(ended)return;
  await connection.setRemoteDescription({type:'answer',sdp:answer});
  for(const candidate of candidates)await connection.addIceCandidate(candidate).catch(()=>{});
 })().catch(fail);
 return {close};
}
