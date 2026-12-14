import React,{useEffect,useRef,useState} from 'react';
import {useLearner} from '../context/LearnerContext';
let loading;
function loadGoogle(){
  if(window.google?.accounts?.id)return Promise.resolve();
  if(!loading)loading=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://accounts.google.com/gsi/client';script.async=true;
    script.onload=resolve;
    script.onerror=()=>{script.remove();loading=null;reject(Error('Could not load Google sign-in. Refresh or use email.'));};
    document.head.appendChild(script);
  });
  return loading;
}
export function ExternalSignIn(){
  const {externalSignIn}=useLearner();
  const host=useRef(null),callback=useRef(externalSignIn),active=useRef(false);
  callback.current=externalSignIn;
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    active.current=true;
    const clientId=import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if(!clientId)return ()=>{active.current=false;};
    loadGoogle().then(()=>{
      if(!active.current||!host.current)return;
      window.google.accounts.id.initialize({client_id:clientId,auto_select:false,callback:async response=>{
        if(!active.current)return;
        setBusy(true);setError('');
        try{await callback.current(response.credential);}
        catch(e){if(active.current)setError(e.message);}
        finally{if(active.current)setBusy(false);}
      }});
      window.google.accounts.id.renderButton(host.current,{theme:'outline',size:'large',text:'continue_with',width:Math.min(350,host.current.clientWidth)});
    }).catch(e=>{if(active.current)setError(e.message);});
    return ()=>{active.current=false;};
  },[]);
  return <div className="space-y-3 mb-5">
    <div ref={host} className={busy?'pointer-events-none opacity-60':''} />
    {!import.meta.env.VITE_GOOGLE_CLIENT_ID&&<button type="button" className="w-full rounded-lg border border-stone-300 px-4 py-2" onClick={()=>setError('Google sign-in is awaiting setup. Please use email below.')}>Continue with Google</button>}
    {busy&&<p role="status" className="text-sm">Signing in…</p>}
    {error&&<p role="alert" className="text-sm text-rose-600">{error}</p>}
    <p className="text-center text-xs text-stone-500">Or continue with email</p>
  </div>;
}
