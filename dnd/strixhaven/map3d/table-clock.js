// Reuse the Table's clock when embedded. A standalone authenticated map
// follows only the current block and never receives window requests.
export function tableSource(user,host=window){
 if(host.parent!==host){
   try{
     const party=host.parent.PartyTime;
     if(party?.user===user&&typeof party.subscribe==='function')
       return fn=>party.subscribe(value=>{if(value)fn(value.block)});
   }catch{ /* Different origin; only same-site fallback below */ }
 }
 if(!user||user.startsWith('<'))return;
 return fn=>{
   let done=false,busy=false,timer=null,failures=0,revision=-1,controller;
   const doc=host.document;
   async function read(){
     if(busy||done||doc.hidden)return;
     clearTimeout(timer);busy=true;
     controller=new AbortController();
     const timeout=setTimeout(()=>controller.abort(),8000);
     try {
       const response=await host.fetch('/dnd/table/party.php',{
          cache:'no-store',credentials:'same-origin',signal:controller.signal,
          headers:{'X-Table-User':user}
       });
       if(response.status===401||response.status===403){done=true;return}
       if(!response.ok)throw Error('Clock offline');
       const data=await response.json();
       const value=data?.snapshot?.clock;
       if(!value)throw Error('No clock');
       if(!done && value.revision>revision){revision=value.revision;fn(value.block)}
       failures=0;
     }catch{failures++}
     finally{clearTimeout(timeout);busy=false;if(!done&&!doc.hidden)timer=setTimeout(read,Math.min(45000,6500*2**failures))}
   }
   doc.addEventListener('visibilitychange',read);
   host.addEventListener('pageshow',read);host.addEventListener('online',read);
   read();
   return ()=>{done=true;controller?.abort();clearTimeout(timer);doc.removeEventListener('visibilitychange',read);
     host.removeEventListener('pageshow',read);host.removeEventListener('online',read)};
 };
}
