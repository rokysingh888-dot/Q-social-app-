import React, { useEffect, useMemo, useRef, useState } from "react";
import { supabase, isRecoveryLink, linkError } from "./supabase";
import { Heart, MessageCircle, Send, PlusSquare, Compass, Home, UserRound, Search, Bell, Bookmark, MoreHorizontal, ImagePlus, LogOut, X, Play, Camera } from "lucide-react";

const MEDIA_TYPES = {"image/jpeg":"jpg","image/png":"png","image/webp":"webp","image/gif":"gif","video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"};
const isVideo = url => /\.(mp4|webm|mov)($|\?)/i.test(url||"");

const mediaPath = url => (url||"").split("/storage/v1/object/public/post-media/")[1];

// Phone back button closes the top screen instead of leaving the app
const backStack=[]; let backPushed=false, backSkip=false;
function syncBack(){
  if(backSkip)return;
  if(backStack.length&&!backPushed){window.history.pushState({q:1},"");backPushed=true;}
  else if(!backStack.length&&backPushed){backSkip=true;backPushed=false;window.history.back();}
}
window.addEventListener("popstate",()=>{
  if(backSkip){backSkip=false;syncBack();return;}
  backPushed=false; backStack[backStack.length-1]?.current(); setTimeout(syncBack,50);
});
function useBack(active,close){
  const ref=useRef(close); ref.current=close;
  useEffect(()=>{ if(!active)return; backStack.push(ref); setTimeout(syncBack,0); return ()=>{const i=backStack.indexOf(ref); if(i>=0)backStack.splice(i,1); setTimeout(syncBack,0);}; },[active]);
}

function Profile({session,userId,posts,onChanged,onCreate,onSignOut,setNotice,onAvatar,onBack,onMessage,savedIds,onUser,blocked,onMore,onUnblock}){
  const [follows,setFollows]=useState(null), [deleting,setDeleting]=useState(false);
  async function openFollows(title){
    const followers=title==="Followers";
    setFollows({title,users:null});
    const {data,error}=title==="Blocked"?{data:blocked.map(id=>({following_id:id}))}:await supabase.from("follows").select("follower_id, following_id").eq(followers?"following_id":"follower_id",uid).limit(200);
    if(error){setNotice(error.message);setFollows(null);return;}
    const ids=data.map(x=>followers?x.follower_id:x.following_id);
    const res=ids.length?await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id",ids):{data:[]};
    if(res.error){setNotice(res.error.message);setFollows(null);return;}
    setFollows(v=>v&&v.title===title?{title,users:res.data}:v);
  }
  const me=session.user.id, uid=userId||me, own=uid===me;
  const [following,setFollowing]=useState(false);
  const [info,setInfo]=useState(null), [form,setForm]=useState(null), [busy,setBusy]=useState(false), [open,setOpen]=useState(null), [confirmDelete,setConfirmDelete]=useState(false);
  const [counts,setCounts]=useState({followers:0,following:0}), [view,setView]=useState("all");
  const mine=posts.filter(p=>p.user_id===uid);
  const [missing,setMissing]=useState(false);
  useBack(!!open,()=>setOpen(null)); useBack(!!follows,()=>setFollows(null)); useBack(deleting,()=>setDeleting(false));
  async function load(){const {data,error}=await supabase.from("profiles").select("*").eq("id",uid).single(); if(error){setMissing(true);setNotice("Could not load this profile.");} else {setInfo(data); if(own)onAvatar(data.avatar_url);}}
  async function loadFollowing(){ if(own)return; const {data}=await supabase.from("follows").select("follower_id").eq("follower_id",me).eq("following_id",uid); setFollowing(!!data?.length); }
  async function toggleFollow(){ if(busy)return; setBusy(true); const {error}=following?await supabase.from("follows").delete().eq("follower_id",me).eq("following_id",uid):await supabase.from("follows").insert({follower_id:me,following_id:uid}); if(error&&error.code!=="23505")setNotice(error.code==="42501"?"You cannot follow this user.":error.message); await loadFollowing(); await loadCounts(); setBusy(false); }
  async function loadCounts(){const count=col=>supabase.from("follows").select("*",{count:"exact",head:true}).eq(col,uid); const [a,b]=await Promise.all([count("following_id"),count("follower_id")]); setCounts({followers:a.count||0,following:b.count||0});}
  async function share(){const text=`I am @${info.username} on Q. Join me: ${window.location.origin}`; try{ if(navigator.share)await navigator.share({text}); else {await navigator.clipboard.writeText(text); setNotice("Invite copied. Paste it to a friend.");} }catch(e){ if(e.name!=="AbortError")setNotice(text); }}
  useEffect(()=>{load();loadCounts();loadFollowing();},[uid]);
  async function save(e){
    e.preventDefault(); if(busy)return;
    const username=form.username.trim().toLowerCase();
    if(username!==info.username&&!/^[a-z0-9_.]{3,30}$/.test(username)){setNotice("Username: 3-30 characters, only a-z, 0-9, _ and .");return;}
    setBusy(true);
    const {error}=await supabase.from("profiles").update({username,display_name:form.display_name.trim(),bio:form.bio.trim()}).eq("id",uid);
    setBusy(false);
    if(error){setNotice(error.code==="23505"?"This username is already taken.":error.message);return;}
    setForm(null); await load(); await onChanged(); setNotice("Profile saved.");
  }
  async function changePhoto(e){
    const f=e.target.files?.[0]; e.target.value=""; if(!f||busy)return;
    if(!f.type.startsWith("image/")||!MEDIA_TYPES[f.type]){setNotice("Choose a JPG, PNG, WEBP or GIF photo.");return;}
    if(f.size>5*1024*1024){setNotice("Profile photo must be 5 MB or smaller.");return;}
    setBusy(true);
    try{
      const path=`${uid}/avatar-${Date.now()}.${MEDIA_TYPES[f.type]}`;
      const up=await supabase.storage.from("post-media").upload(path,f,{contentType:f.type});
      if(up.error){setNotice(up.error.message);return;}
      const avatar_url=supabase.storage.from("post-media").getPublicUrl(path).data.publicUrl;
      const {error}=await supabase.from("profiles").update({avatar_url}).eq("id",uid);
      if(error){setNotice(error.message);return;}
      const old=mediaPath(info.avatar_url); if(old)await supabase.storage.from("post-media").remove([old]);
      await load(); await onChanged(); setNotice("Photo updated.");
    } finally { setBusy(false); }
  }
  async function removePost(){
    if(busy)return; setBusy(true);
    try{
      const {error}=await supabase.from("posts").delete().eq("id",open.id);
      if(error){setNotice(error.message);return;}
      const path=mediaPath(open.image); if(path)await supabase.storage.from("post-media").remove([path]);
      setOpen(null); await onChanged(); setNotice("Post deleted.");
    } finally { setBusy(false); }
  }
  const shown=view==="saved"?posts.filter(p=>savedIds.includes(p.id)):view==="video"?mine.filter(p=>isVideo(p.image)):mine;
  if(!info) return <div className="empty" style={{textAlign:"center",padding:40}}>{missing?<><p>This profile is not available.</p><button className="primary" onClick={onBack}>Go home</button></>:"Loading profile..."}</div>;
  const field={width:"100%",padding:12,margin:"6px 0",background:"#101014",border:"1px solid #383840",borderRadius:8,color:"white"};
  const soft={background:"#1b1b20",borderRadius:9,padding:"10px 14px",fontWeight:700};
  return <section style={{maxWidth:620,margin:"0 auto"}}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}><b style={{fontSize:20}}>{own?"":<button onClick={onBack} style={{marginRight:12}}>←</button>}{info.username}</b>{own?<button onClick={onSignOut} aria-label="Log out" title="Log out"><LogOut size={22}/></button>:<button aria-label="Profile options" onClick={()=>onMore({userId:uid,username:info.username})}><MoreHorizontal size={24}/></button>}</div>
    <div style={{display:"flex",gap:16,alignItems:"center"}}>
      <label style={{cursor:own?"pointer":"default",position:"relative",flexShrink:0}}>
        <div style={{width:92,height:92,borderRadius:"50%",padding:3,background:"linear-gradient(135deg,#8b5cf6,#c084fc)"}}><div style={{width:"100%",height:"100%",borderRadius:"50%",overflow:"hidden",background:"#27272f",border:"3px solid #09090b",display:"grid",placeItems:"center",fontSize:30}}>{info.avatar_url?<img src={info.avatar_url} alt="Profile" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:(info.username?.[0]||"Q").toUpperCase()}</div></div>
        {own&&<>
        <span style={{position:"absolute",right:0,bottom:0,width:26,height:26,borderRadius:"50%",background:"#b78cff",color:"#100b18",border:"3px solid #09090b",display:"grid",placeItems:"center",fontWeight:800}}>{busy?"…":"+"}</span>
        <input type="file" accept="image/*" onChange={changePhoto} style={{display:"none"}}/>
        </>}
      </label>
      <div style={{flex:1,minWidth:0}}><b>{info.display_name||info.username}</b><div style={{display:"flex",justifyContent:"space-between",marginTop:8}}>{[[mine.length,"posts"],[counts.followers,"followers"],[counts.following,"following"]].map(([n,l])=><button key={l} onClick={()=>l!=="posts"&&openFollows(l==="followers"?"Followers":"Following")} style={{padding:0,textAlign:"left"}}><b style={{fontSize:18}}>{n}</b><div style={{fontSize:13}}>{l}</div></button>)}</div></div>
    </div>
    {info.bio&&<p style={{whiteSpace:"pre-wrap",margin:"12px 0 0"}}>{info.bio}</p>}
    {!own&&blocked.includes(uid)?<button style={{...soft,width:"100%",margin:"14px 0"}} onClick={()=>onUnblock(uid)}>Unblock</button>:!own?<div style={{display:"flex",gap:8,alignItems:"center"}}><div style={{flex:1}}><button className={following?"full":"primary full"} style={following?{...soft,margin:"14px 0"}:{margin:"14px 0"}} onClick={toggleFollow} disabled={busy}>{following?"Following":"Follow"}</button></div><button style={{...soft,flex:1}} onClick={()=>onMessage(info)}>Message</button></div>:form?<form onSubmit={save}>
      <input style={field} placeholder="Name" maxLength="50" value={form.display_name} onChange={e=>setForm({...form,display_name:e.target.value})}/>
      <input style={field} placeholder="Username" maxLength="30" value={form.username} onChange={e=>setForm({...form,username:e.target.value})}/>
      <textarea style={field} placeholder="Bio" maxLength="150" value={form.bio} onChange={e=>setForm({...form,bio:e.target.value})}/>
      <div style={{display:"flex",gap:10}}><button className="primary full" disabled={busy}>Save</button><button type="button" style={soft} onClick={()=>setForm(null)}>Cancel</button></div>
    </form>:<div style={{display:"flex",gap:8,margin:"14px 0"}}>
      <button style={{...soft,flex:1}} onClick={()=>setForm({display_name:info.display_name||"",username:info.username||"",bio:info.bio||""})}>Edit profile</button>
      <button style={{...soft,flex:1}} onClick={share}>Share profile</button>
    </div>}
    {own&&blocked.length>0&&<button className="muted small" onClick={()=>openFollows("Blocked")} style={{padding:"4px 0"}}>Blocked users ({blocked.length})</button>}
    <div style={{display:"flex",borderBottom:"1px solid #29292e",margin:"10px 0 2px"}}>{[["all","All posts"],["video","Videos"],...(own?[["saved","Saved"]]:[])].map(([k,l])=><button key={k} onClick={()=>setView(k)} style={{flex:1,padding:12,fontWeight:700,color:view===k?"#fff":"#777",borderBottom:view===k?"2px solid #fff":"2px solid transparent"}}>{l}</button>)}</div>
    {shown.length===0?<div style={{textAlign:"center",padding:40}}><p className="muted">{view==="saved"?"Nothing saved yet. Tap the bookmark on a post.":"No posts yet."}</p>{own&&view!=="saved"&&<button className="primary" onClick={onCreate}>Create your first post</button>}</div>:
    <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:2}}>{shown.map(p=><button key={p.id} onClick={()=>{setConfirmDelete(false);setOpen(p);}} style={{padding:0,aspectRatio:"3/4",overflow:"hidden",background:"#18181b",position:"relative"}}>
      {isVideo(p.image)?<><video src={p.image+"#t=0.1"} preload="metadata" muted playsInline style={{width:"100%",height:"100%",objectFit:"cover",pointerEvents:"none"}}/><Play size={18} style={{position:"absolute",top:6,right:6}}/></>:<img src={p.image} alt="Post" style={{width:"100%",height:"100%",objectFit:"cover"}}/>}
    </button>)}</div>}
    {open&&<div className="overlay" onClick={()=>setOpen(null)}><div className="modal" onClick={e=>e.stopPropagation()}>
      <div className="modal-head"><b>{open.user_id===me?"Your post":open.user}</b><button onClick={()=>setOpen(null)}><X/></button></div>
      <div style={{padding:14}}>
        {isVideo(open.image)?<video src={open.image} controls playsInline style={{width:"100%",maxHeight:"55vh"}}/>:<img src={open.image} alt="Post" style={{width:"100%",maxHeight:"55vh",objectFit:"contain"}}/>}
        {open.caption&&<p>{open.caption}</p>}
        {open.user_id===me&&(confirmDelete?<div style={{display:"flex",gap:10}}><button style={{...soft,flex:1,color:"#ff4e78"}} onClick={removePost} disabled={busy}>{busy?"Deleting...":"Yes, delete"}</button><button style={soft} onClick={()=>setConfirmDelete(false)}>Keep</button></div>:<button style={{...soft,width:"100%",color:"#ff4e78"}} onClick={()=>setConfirmDelete(true)}>Delete post</button>)}
      </div>
    </div></div>}
    {own&&<div style={{display:"flex",justifyContent:"space-between",marginTop:30,paddingTop:14,borderTop:"1px solid #29292e"}}><a href={PRIVACY_URL} className="muted small">Privacy Policy</a><button className="small" style={{color:"#ff4e78"}} onClick={()=>setDeleting(true)}>Delete account</button></div>}
    {deleting&&<DeleteAccount uid={me} onClose={()=>setDeleting(false)} onDone={async()=>{await supabase.auth.signOut({scope:"local"}); window.location.replace("/");}} setNotice={setNotice}/>}
    {follows&&<div className="overlay" onClick={()=>setFollows(null)}><div className="modal" onClick={e=>e.stopPropagation()}>
      <div className="modal-head"><b>{follows.title}</b><button onClick={()=>setFollows(null)} aria-label="Close list"><X/></button></div>
      <div style={{padding:14,maxHeight:"60vh",overflowY:"auto"}}>{!follows.users?<p className="muted">Loading...</p>:!follows.users.length?<p className="muted">No one yet.</p>:follows.users.map(u=><button key={u.id} onClick={()=>{setFollows(null);onUser(u.id);}} style={{display:"flex",gap:12,alignItems:"center",width:"100%",textAlign:"left",padding:"8px 0"}}><Face u={u}/><div><b>{u.username}</b><div className="muted small">{u.display_name}</div></div></button>)}</div>
    </div></div>}
  </section>;
}

function Face({u,size=44}){
  return <div style={{width:size,height:size,borderRadius:"50%",overflow:"hidden",background:"#27272f",display:"grid",placeItems:"center",flexShrink:0,fontWeight:700}}>{u.avatar_url?<img src={u.avatar_url} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:(u.username?.[0]||"Q").toUpperCase()}</div>;
}

function Chat({session,partner,onOpen,onClose,onProfile,setNotice,blocked}){
  const me=session.user.id, pid=partner?.id;
  const [people,setPeople]=useState(null), [list,setList]=useState(null), [text,setText]=useState(""), [sending,setSending]=useState(false);
  const end=useRef(null);
  async function loadPeople(){
    const [m,f]=await Promise.all([
      supabase.from("messages").select("*").or(`sender_id.eq.${me},receiver_id.eq.${me}`).order("created_at",{ascending:false}).limit(500),
      supabase.from("follows").select("following_id").eq("follower_id",me)]);
    if(m.error||f.error){setNotice((m.error||f.error).message);return;}
    const last=new Map(); m.data.forEach(x=>{const other=x.sender_id===me?x.receiver_id:x.sender_id; if(!last.has(other))last.set(other,x);});
    const ids=[...new Set([...last.keys(),...f.data.map(x=>x.following_id)])].filter(x=>x&&!blocked.includes(x));
    if(!ids.length){setPeople([]);return;}
    const {data,error}=await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id",ids);
    if(error){setNotice(error.message);return;}
    setPeople(data.map(u=>({...u,last:last.get(u.id)})).sort((a,b)=>(b.last?.id||0)-(a.last?.id||0)));
  }
  async function loadThread(){
    const {data,error}=await supabase.from("messages").select("*").or(`and(sender_id.eq.${me},receiver_id.eq.${pid}),and(sender_id.eq.${pid},receiver_id.eq.${me})`).order("created_at",{ascending:false}).limit(100);
    if(error)return;
    setList(data.reverse());
    await supabase.from("notifications").update({is_read:true}).eq("user_id",me).eq("actor_id",pid).eq("kind","message").eq("is_read",false);
  }
  useEffect(()=>{
    setList(null); setText("");
    const refresh=pid?loadThread:loadPeople;
    refresh();
    const channel=supabase.channel(`chat-${me}-${pid||"list"}-${Date.now()}`).on("postgres_changes",{event:"INSERT",schema:"public",table:"messages"},refresh).subscribe();
    const timer=setInterval(refresh,5000);
    return ()=>{clearInterval(timer); supabase.removeChannel(channel);};
  },[pid,me]);
  const lastId=list?.[list.length-1]?.id;
  useEffect(()=>{end.current?.scrollIntoView();},[lastId]);
  async function send(e){
    e.preventDefault(); const body=text.trim(); if(!body||sending)return; setSending(true);
    const {error}=await supabase.from("messages").insert({sender_id:me,receiver_id:pid,body});
    setSending(false);
    if(error){setNotice(error.code==="42501"?"You cannot message this user.":error.message);return;}
    setText(""); await loadThread();
  }
  if(!partner) return <section style={{maxWidth:620,margin:"0 auto"}}>
    <h2>Messages</h2>
    {!people?<p className="muted">Loading...</p>:!people.length?<p className="muted">Follow someone, then you can chat with them here. Use Explore to find people.</p>:people.map(u=><button key={u.id} onClick={()=>onOpen(u)} style={{display:"flex",gap:12,alignItems:"center",width:"100%",textAlign:"left",padding:"10px 0"}}><Face u={u} size={52}/><div style={{minWidth:0}}><b>{u.username}</b><div className="muted small" style={{whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",maxWidth:"65vw"}}>{u.last?(u.last.sender_id===me?"You: ":"")+u.last.body:"Tap to say hello"}</div></div></button>)}
  </section>;
  return <div style={{position:"fixed",inset:0,zIndex:50,background:"#09090b",display:"flex",flexDirection:"column",maxWidth:700,margin:"0 auto"}}>
    <div style={{display:"flex",gap:12,alignItems:"center",padding:"10px 14px",borderBottom:"1px solid #29292e"}}><button onClick={onClose} aria-label="Back" style={{fontSize:22}}>←</button><button onClick={()=>onProfile(partner.id)} style={{display:"flex",gap:10,alignItems:"center"}}><Face u={partner} size={36}/><b>{partner.username}</b></button></div>
    <div style={{flex:1,overflowY:"auto",padding:14,display:"flex",flexDirection:"column",gap:6}}>
      {!list?<p className="muted">Loading...</p>:!list.length?<p className="muted" style={{textAlign:"center"}}>No messages yet. Say hello!</p>:list.map(x=>{const mine=x.sender_id===me; return <div key={x.id} style={{alignSelf:mine?"flex-end":"flex-start",maxWidth:"78%",background:mine?"#7c4ddb":"#222228",borderRadius:16,padding:"8px 12px",whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{x.body}<div style={{fontSize:10,opacity:.7,textAlign:"right"}}>{new Date(x.created_at).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})}</div></div>;})}
      <div ref={end}/>
    </div>
    <form onSubmit={send} style={{display:"flex",gap:8,padding:10,borderTop:"1px solid #29292e"}}><input value={text} onChange={e=>setText(e.target.value)} placeholder="Message..." maxLength="1000" style={{flex:1,minWidth:0,padding:"11px 14px",borderRadius:22,border:"1px solid #383840",background:"#141418",color:"white"}}/><button className="primary" disabled={sending}>Send</button></form>
  </div>;
}

const NOTE_TEXT={follow:"started following you.",like:"liked your post.",comment:"commented on your post.",message:"sent you a message."};

function Notifications({session,posts,onUser,onPost,onChat,onSeen,setNotice}){
  const me=session.user.id;
  const [list,setList]=useState(null);
  async function load(){
    const {data,error}=await supabase.from("notifications").select("*, actor:profiles!notifications_actor_profile_fkey(id, username, display_name, avatar_url)").eq("user_id",me).order("created_at",{ascending:false}).limit(50);
    if(error){setNotice(error.message);setList(v=>v||[]);return;}
    setList(v=>data.map(n=>({...n,fresh:!n.is_read||!!v?.find(o=>o.id===n.id)?.fresh})));
    if(data.some(n=>!n.is_read)){ await supabase.from("notifications").update({is_read:true}).eq("user_id",me).in("id",data.filter(n=>!n.is_read).map(n=>n.id)); }
    onSeen();
  }
  useEffect(()=>{load(); const timer=setInterval(load,10000); return ()=>clearInterval(timer);},[me]);
  function open(n){
    if(n.kind==="message")return onChat(n.actor);
    const post=n.post_id&&posts.find(p=>p.id===n.post_id);
    if(post)return onPost(post);
    onUser(n.actor_id);
  }
  return <section style={{maxWidth:620,margin:"0 auto"}}>
    <h2>Notifications</h2>
    {!list?<p className="muted">Loading...</p>:!list.length?<p className="muted">Nothing yet. Follows, likes, comments and messages will show here.</p>:list.map(n=>{const actor=n.actor||{}, post=n.post_id&&posts.find(p=>p.id===n.post_id), src=post?.image_url; return <button key={n.id} onClick={()=>open(n)} style={{display:"flex",gap:12,alignItems:"center",width:"100%",textAlign:"left",padding:"10px 8px",borderRadius:10,background:n.fresh?"#1b1b20":"none"}}><Face u={actor}/><div style={{flex:1,minWidth:0,fontSize:14}}><b>{actor.username||"user"}</b> {NOTE_TEXT[n.kind]||n.kind}<div className="muted small">{new Date(n.created_at).toLocaleString([],{day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})}</div></div>{src&&(isVideo(src)?<video src={src} muted preload="metadata" style={{width:44,height:44,objectFit:"cover",borderRadius:6}}/>:<img src={src} alt="" style={{width:44,height:44,objectFit:"cover",borderRadius:6}}/>)}</button>;})}
  </section>;
}

function StoryViewer({group,me,onClose,onNext,onDelete,onProfile}){
  const [i,setI]=useState(0), [done,setDone]=useState(0), [confirm,setConfirm]=useState(false);
  const item=group.items[Math.min(i,group.items.length-1)], video=isVideo(item.media_url);
  const next=()=>{ if(i<group.items.length-1)setI(i+1); else onNext(); };
  const prev=()=>setI(Math.max(0,i-1));
  useEffect(()=>{ setDone(0); setConfirm(false); },[item.id]);
  useEffect(()=>{ if(video||confirm)return; const start=Date.now()-done*5000; const t=setInterval(()=>{const p=(Date.now()-start)/5000; if(p>=1){clearInterval(t);next();} else setDone(p);},50); return ()=>clearInterval(t); },[item.id,confirm]);
  const mine=group.user.id===me, clip=useRef(null);
  useBack(true,onClose);
  // Some phones refuse sound without a tap; play muted then
  useEffect(()=>{ const v=clip.current; if(!v)return; if(confirm){v.pause();return;} v.play().catch(()=>{v.muted=true; v.play().catch(()=>{});}); },[item.id,confirm]);
  return <div style={{position:"fixed",inset:0,zIndex:60,background:"#000",display:"flex",flexDirection:"column",maxWidth:700,margin:"0 auto"}}>
    <div style={{display:"flex",gap:4,padding:"10px 10px 0"}}>{group.items.map((x,n)=><div key={x.id} style={{flex:1,height:3,background:"#444",borderRadius:2,overflow:"hidden"}}><div style={{height:"100%",background:"#fff",width:n<i?"100%":n===i?done*100+"%":"0%"}}/></div>)}</div>
    <div style={{display:"flex",alignItems:"center",gap:10,padding:10}}><button onClick={()=>onProfile(group.user.id)} style={{display:"flex",gap:10,alignItems:"center"}}><Face u={group.user} size={34}/><b>{mine?"Your story":group.user.username}</b></button><small className="muted">{new Date(item.created_at).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})}</small><button onClick={onClose} aria-label="Close story" style={{marginLeft:"auto"}}><X/></button></div>
    <div style={{flex:1,minHeight:0,position:"relative",display:"grid",placeItems:"center"}}>
      {video?<video ref={clip} key={item.id} src={item.media_url} playsInline onEnded={next} onTimeUpdate={e=>setDone(e.target.currentTime/(e.target.duration||1))} style={{width:"100%",height:"100%",objectFit:"contain",position:"absolute"}}/>:<img key={item.id} src={item.media_url} alt="Story" style={{width:"100%",height:"100%",objectFit:"contain",position:"absolute"}}/>}
      <button aria-label="Previous" onClick={prev} style={{position:"absolute",left:0,top:0,bottom:0,width:"35%"}}/>
      <button aria-label="Next story" onClick={next} style={{position:"absolute",right:0,top:0,bottom:0,width:"65%"}}/>
    </div>
    {mine&&<div style={{padding:12,textAlign:"center"}}>{confirm?<><span>Delete this story? </span><button onClick={()=>onDelete(item)} style={{color:"#ff4e78",fontWeight:700,margin:"0 12px"}}>Delete</button><button onClick={()=>setConfirm(false)}>Cancel</button></>:<button onClick={()=>setConfirm(true)} className="muted">Delete story</button>}</div>}
  </div>;
}

function Stories({session,avatar,onProfile,setNotice}){
  const me=session.user.id;
  const [groups,setGroups]=useState([]), [open,setOpen]=useState(null), [busy,setBusy]=useState(false);
  async function load(){
    const f=await supabase.from("follows").select("following_id").eq("follower_id",me);
    if(f.error)return;
    const {data,error}=await supabase.from("stories").select("*, profiles(id, username, avatar_url)").in("user_id",[me,...f.data.map(x=>x.following_id)]).gt("expires_at",new Date().toISOString()).order("created_at");
    if(error){setNotice(error.message);return;}
    const map=new Map(); data.forEach(x=>{ if(!map.has(x.user_id))map.set(x.user_id,{user:x.profiles||{id:x.user_id},items:[]}); map.get(x.user_id).items.push(x); });
    setGroups([...map.values()]);
  }
  useEffect(()=>{load();},[me]);
  async function add(e){
    const f=e.target.files?.[0]; e.target.value=""; if(!f||busy)return;
    if(!MEDIA_TYPES[f.type]){setNotice("Use a JPG, PNG, WEBP or GIF photo, or an MP4, WEBM or MOV video.");return;}
    if(f.size>50*1024*1024){setNotice("File must be 50 MB or smaller.");return;}
    setBusy(true);
    try{
      const path=`${me}/story-${Date.now()}.${MEDIA_TYPES[f.type]}`;
      const up=await supabase.storage.from("post-media").upload(path,f,{contentType:f.type});
      if(up.error){setNotice(up.error.message);return;}
      const url=supabase.storage.from("post-media").getPublicUrl(path).data.publicUrl;
      const {error}=await supabase.from("stories").insert({user_id:me,media_url:url});
      if(error){setNotice(error.message);return;}
      await load(); setNotice("Story added. It stays for 24 hours.");
    } finally { setBusy(false); }
  }
  async function remove(item){
    const {error}=await supabase.from("stories").delete().eq("id",item.id);
    if(error){setNotice(error.message);return;}
    const path=mediaPath(item.media_url); if(path)await supabase.storage.from("post-media").remove([path]);
    setOpen(null); await load();
  }
  const own=groups.find(g=>g.user.id===me), others=groups.filter(g=>g.user.id!==me), order=own?[own,...others]:others;
  const at=order.findIndex(g=>g.user.id===open);
  return <div className="stories">
    <div className="story" style={{position:"relative"}}>
      {own?<button onClick={()=>setOpen(me)} className="story-ring" aria-label="View your story"><div style={{overflow:"hidden"}}><Face u={{avatar_url:avatar,username:"You"}} size={50}/></div></button>:<label className="story-ring own" style={{cursor:"pointer"}}><div style={{overflow:"hidden"}}><Face u={{avatar_url:avatar,username:"You"}} size={50}/></div><input type="file" hidden onChange={add}/></label>}
      <label aria-label="Add story" style={{position:"absolute",top:42,right:0,width:22,height:22,borderRadius:"50%",background:"#8b5cf6",border:"2px solid #09090b",display:"grid",placeItems:"center",fontSize:16,cursor:"pointer"}}>+<input type="file" hidden onChange={add}/></label>
      <span>{busy?"Uploading...":"Your story"}</span>
    </div>
    {others.map(g=><button key={g.user.id} className="story" onClick={()=>setOpen(g.user.id)}><div className="story-ring"><div style={{overflow:"hidden"}}><Face u={g.user} size={50}/></div></div><span>{g.user.username}</span></button>)}
    {at>=0&&<StoryViewer key={open} group={order[at]} me={me} onClose={()=>setOpen(null)} onNext={()=>setOpen(order[at+1]?.user.id||null)} onDelete={remove} onProfile={id=>{setOpen(null);onProfile(id);}}/>}
  </div>;
}

function Reel({p,muted,onMute,liked,onLike,onComment,onUser,onShare,onMore}){
  const ref=useRef(null), [stopped,setStopped]=useState(true);
  const tap=()=>{const v=ref.current; if(v.paused)v.play().catch(()=>{}); else onMute();};
  useEffect(()=>{ const v=ref.current; if(!v)return; const o=new IntersectionObserver(([e])=>{ if(e.intersectionRatio>=.6)v.play().catch(()=>{}); else v.pause(); },{threshold:[0,.6]}); o.observe(v); return ()=>o.disconnect(); },[]);
  return <div style={{height:"100%",scrollSnapAlign:"start",scrollSnapStop:"always",position:"relative",background:"#000"}}>
    <video ref={ref} src={p.image} loop muted={muted} playsInline preload="metadata" onClick={tap} onPlay={()=>setStopped(false)} onPause={()=>setStopped(true)} style={{width:"100%",height:"100%",objectFit:"contain"}}/>
    {stopped&&<button aria-label="Play" onClick={tap} style={{position:"absolute",left:"calc(50% - 32px)",top:"calc(50% - 32px)",width:64,height:64,borderRadius:"50%",background:"#0008",display:"grid",placeItems:"center"}}><Play size={30} fill="#fff"/></button>}
    <div style={{position:"absolute",left:12,right:70,bottom:14,textShadow:"0 1px 4px #000",fontSize:14}}><button onClick={()=>onUser(p.user_id)} style={{display:"flex",gap:8,alignItems:"center",marginBottom:6}}><Face u={{avatar_url:p.profiles?.avatar_url,username:p.user}} size={34}/><b>{p.user}</b></button><div style={{overflowWrap:"anywhere"}}>{p.caption}</div></div>
    <div style={{position:"absolute",right:10,bottom:18,display:"flex",flexDirection:"column",gap:18,alignItems:"center",fontSize:12,textShadow:"0 1px 4px #000"}}>
      <button aria-label="Like" className={liked?"liked":""} onClick={()=>onLike(p)}><Heart size={30} fill={liked?"currentColor":"none"}/><div style={{color:"#fff"}}>{p.likes||0}</div></button>
      <button aria-label="Comments" onClick={()=>onComment(p)}><MessageCircle size={30}/><div>{p.comments||0}</div></button>
      <button aria-label="Reel options" onClick={()=>onMore(p)}><MoreHorizontal size={28}/></button>
      <button aria-label="Share reel" onClick={()=>onShare(p)}><Send size={28}/></button>
      <button onClick={onMute} aria-label={muted?"Unmute":"Mute"} style={{fontSize:24}}>{muted?"🔇":"🔊"}</button>
    </div>
  </div>;
}

function Reels({posts,liked,onLike,onComment,onUser,onShare,onMore}){
  const [muted,setMuted]=useState(true);
  const list=posts.filter(p=>isVideo(p.image));
  if(!list.length)return <section className="placeholder"><div className="placeholder-icon"><Play size={38}/></div><h2>Reels</h2><p>No videos yet. Tap + and upload a video to start.</p></section>;
  return <div style={{height:"calc(100dvh - 140px)",overflowY:"auto",scrollSnapType:"y mandatory",maxWidth:460,margin:"-15px auto 0"}}>{list.map(p=><Reel key={p.id} p={p} muted={muted} onMute={()=>setMuted(m=>!m)} liked={liked.includes(p.id)} onLike={onLike} onComment={onComment} onUser={onUser} onShare={onShare} onMore={onMore}/>)}</div>;
}

const REPORT_REASONS=["Spam","Abuse or harassment","Nudity or sexual content","Violence or danger","Fake account","Something else"];

function ActionSheet({target,isBlocked,onClose,onBlock,onUnblock,setNotice}){
  const [step,setStep]=useState("menu"), [busy,setBusy]=useState(false);
  async function report(reason){
    if(busy)return; setBusy(true);
    const {error}=await supabase.from("reports").insert({reported_user_id:target.userId,post_id:target.postId||null,reason});
    setBusy(false);
    if(error){setNotice(error.message);return;}
    onClose(); setNotice("Report sent. Thank you.");
  }
  const row={width:"100%",padding:15,borderTop:"1px solid #29292e",fontWeight:700};
  return <div className="overlay" onClick={onClose}><div className="modal" onClick={e=>e.stopPropagation()}>
    <div className="modal-head"><b>{step==="report"?"Why are you reporting?":"@"+target.username}</b><button onClick={onClose} aria-label="Close menu"><X/></button></div>
    {step==="menu"&&<>
      <button style={{...row,color:"#ff4e78"}} onClick={()=>setStep("report")}>{target.postId?"Report post":"Report user"}</button>
      {isBlocked?<button style={row} onClick={()=>{onClose();onUnblock(target.userId);}}>Unblock user</button>:<button style={{...row,color:"#ff4e78"}} onClick={()=>setStep("block")}>Block user</button>}
    </>}
    {step==="report"&&REPORT_REASONS.map(r=><button key={r} style={row} disabled={busy} onClick={()=>report(r)}>{r}</button>)}
    {step==="block"&&<div style={{padding:18,textAlign:"center"}}><p>Block @{target.username}? You will not see each other's posts or stories, and they cannot message you.</p><button style={{...row,color:"#ff4e78"}} onClick={()=>{onClose();onBlock(target.userId);}}>Yes, block</button><button style={row} onClick={onClose}>Cancel</button></div>}
  </div></div>;
}

const PRIVACY_URL="/?page=privacy";
const PRIVACY=[
  ["What Q collects","Your email address and password (the password is stored in scrambled form by our login provider). Your username, name, bio and profile photo. The photos, videos, captions, stories, comments and messages you send. Your likes, follows, saved posts, blocks and reports."],
  ["How it is used","Only to run the app: to log you in, show your content, deliver messages and notifications, and review reports. Q does not sell your data and does not show ads."],
  ["Who can see it","Your profile, posts, comments, likes and follows are public. Stories are shown in the app to logged-in users for 24 hours. Photo and video files can be opened by anyone who has their link. The file of an expired story stays stored until you delete your account. Messages are visible to you and the person you send them to. They are not end-to-end encrypted, so the app operator can access them on the server."],
  ["Services Q uses","Supabase stores accounts, data and files. Vercel hosts the website. Google Fonts supplies the fonts. These services may receive technical details such as your IP address."],
  ["Deleting your data","Open your Profile and tap Delete account. This removes your account, profile, posts, stories, comments, likes, messages and uploaded files. It cannot be undone."],
  ["Age","You must be 13 or older to use Q."],
  ["Contact","Email rokysingh888@gmail.com, or send a message in the app to @rokysingh888_9246."]
];

function Privacy(){
  return <section style={{maxWidth:620,margin:"0 auto",padding:20,lineHeight:1.6}}>
    <a href="/" style={{color:"#c5a2ff"}}>← Back to Q</a>
    <h1>Privacy Policy</h1><p className="muted small">Last updated: 31 December 2026</p>
    {PRIVACY.map(([h,t])=><div key={h}><h3 style={{marginBottom:4}}>{h}</h3><p style={{marginTop:0}}>{t}</p></div>)}
  </section>;
}

function DeleteAccount({uid,onClose,onDone,setNotice}){
  const [word,setWord]=useState(""), [busy,setBusy]=useState(false);
  async function remove(e){
    e.preventDefault(); if(busy||word.trim().toUpperCase()!=="DELETE")return; setBusy(true);
    try{
      for(let round=0;round<50;round++){
        const {data,error}=await supabase.storage.from("post-media").list(uid,{limit:100});
        if(error)throw error;
        if(!data.length)break;
        const res=await supabase.storage.from("post-media").remove(data.map(f=>`${uid}/${f.name}`));
        if(res.error)throw res.error;
        if(!res.data?.length)break;
      }
      const {error}=await supabase.rpc("delete_my_account");
      if(error)throw error;
      await onDone();
    } catch(err){ setNotice(err.message); setBusy(false); }
  }
  return <div className="overlay" onClick={()=>!busy&&onClose()}><div className="modal" onClick={e=>e.stopPropagation()}>
    <div className="modal-head"><b>Delete account</b></div>
    <form onSubmit={remove} style={{padding:18}}>
      <p style={{marginTop:0}}>This permanently removes your profile, posts, stories, messages and files. It cannot be undone.</p>
      <p className="muted small">Type DELETE to confirm.</p>
      <input value={word} onChange={e=>setWord(e.target.value)} placeholder="DELETE" autoCapitalize="characters" style={{width:"100%",padding:12,background:"#101014",border:"1px solid #383840",borderRadius:8,color:"white"}}/>
      <button disabled={busy||word.trim().toUpperCase()!=="DELETE"} style={{width:"100%",padding:14,marginTop:12,color:"#ff4e78",fontWeight:800,opacity:word.trim().toUpperCase()==="DELETE"?1:.4}}>{busy?"Deleting...":"Delete my account forever"}</button>
      <button type="button" onClick={onClose} disabled={busy} style={{width:"100%",padding:10}}>Cancel</button>
    </form>
  </div></div>;
}

export default function App(){
  const [ready,setReady]=useState(false), [session,setSession]=useState(null), [mode,setMode]=useState("login"), [email,setEmail]=useState(""), [password,setPassword]=useState("");
  const [tab,setTab]=useState("Home"), [posts,setPosts]=useState([]), [liked,setLiked]=useState([]), [saved,setSaved]=useState([]);
  const [caption,setCaption]=useState(""), [file,setFile]=useState(null), [showCreate,setShowCreate]=useState(false), [comment,setComment]=useState("");
  const [activePost,setActivePost]=useState(null), [viewUser,setViewUser]=useState(null), [chatWith,setChatWith]=useState(null), [people,setPeople]=useState([]), [comments,setComments]=useState(null), [drafts,setDrafts]=useState({}), [notice,setNotice]=useState(""), [profile,setProfile]=useState("q_user"), [search,setSearch]=useState("");
  const [uploading,setUploading]=useState(false), [avatar,setAvatar]=useState(null);
  useEffect(()=>{ if(!session){setAvatar(null);return;} supabase.from("profiles").select("avatar_url").eq("id",session.user.id).single().then(({data})=>setAvatar(data?.avatar_url||null)); },[session?.user?.id]);
  const preview=useMemo(()=>file?URL.createObjectURL(file):"",[file]);
  useEffect(()=>()=>{ if(preview)URL.revokeObjectURL(preview); },[preview]);
  function pickFile(e){const f=e.target.files?.[0]; e.target.value=""; if(!f)return; if(!MEDIA_TYPES[f.type]){setNotice("Use a JPG, PNG, WEBP or GIF photo, or an MP4, WEBM or MOV video.");return;} if(f.size>50*1024*1024){setNotice("File must be 50 MB or smaller.");return;} setFile(f);}
  const [recovery,setRecovery]=useState(isRecoveryLink), [newPassword,setNewPassword]=useState("");
  useEffect(()=>{ if(!supabase)return; supabase.auth.getSession().then(({data})=>setSession(data.session)).finally(()=>setReady(true)); const {data:{subscription}}=supabase.auth.onAuthStateChange((e,s)=>{setSession(s); if(e==="PASSWORD_RECOVERY")setRecovery(true); if(e==="SIGNED_OUT"){setTab("Home");setViewUser(null);setChatWith(null);setActivePost(null);setMenu(null);setShowCreate(false);setPosts([]);setDrafts({});setSearch("");setCaption("");setFile(null);setPassword("");setNotice("");setMode("login");}}); return ()=>subscription.unsubscribe(); },[]);
  useEffect(()=>{ if(session){loadPosts();loadLikes();} else setLiked([]); },[session?.user?.id]);
  const likeBusy=useRef(new Set()), sending=useRef(false);
  useBack(tab!=="Home",()=>{setViewUser(null);setTab("Home");});
  useBack(tab==="Messages"&&!!chatWith,()=>setChatWith(null));
  useBack(showCreate,()=>setShowCreate(false));
  useBack(!!activePost,()=>setActivePost(null));
  useEffect(()=>{ if(!notice||!session)return; const t=setTimeout(()=>setNotice(""),4000); return ()=>clearTimeout(t); },[notice,session?.user?.id]);
  // Fresh posts when moving between screens or returning to the app
  useEffect(()=>{ if(!session)return; if(tab==="Home"||tab==="Reels"||tab==="Explore"){loadPosts();loadLikes();} },[tab]);
  useEffect(()=>{ if(!session)return; const back=()=>{ if(document.visibilityState==="visible"){loadPosts();loadLikes();} }; document.addEventListener("visibilitychange",back); return ()=>document.removeEventListener("visibilitychange",back); },[session?.user?.id]);
  const [unread,setUnread]=useState(0);
  const [blocked,setBlocked]=useState([]), [menu,setMenu]=useState(null);
  useBack(!!menu,()=>setMenu(null));
  async function loadBlocked(){const {data,error}=await supabase.from("blocks").select("blocked_id").eq("blocker_id",session.user.id); if(!error)setBlocked(data.map(x=>x.blocked_id));}
  useEffect(()=>{ if(session)loadBlocked(); else setBlocked([]); },[session?.user?.id]);
  async function blockUser(id){
    const {error}=await supabase.from("blocks").insert({blocked_id:id});
    if(error&&error.code!=="23505"){setNotice(error.message);return;}
    await loadBlocked(); await loadPosts(); setActivePost(null); setChatWith(null); setViewUser(null); setTab("Home"); setNotice("User blocked. You can unblock them from your profile.");
  }
  async function unblockUser(id){
    const {error}=await supabase.from("blocks").delete().eq("blocker_id",session.user.id).eq("blocked_id",id);
    if(error){setNotice(error.message);return;}
    await loadBlocked(); await loadPosts(); setNotice("User unblocked.");
  }
  const openMenu=p=>{ if(!session){setNotice("Log in first.");return;} if(p.user_id===session.user.id){openUser(p.user_id);return;} setMenu({userId:p.user_id,username:p.user,postId:p.id}); };
  const saveBusy=useRef(new Set()), sharedPost=useRef(new URLSearchParams(window.location.search).get("post"));
  async function loadSaved(){const {data,error}=await supabase.from("saves").select("post_id").eq("user_id",session.user.id); if(!error)setSaved(data.map(x=>x.post_id));}
  useEffect(()=>{ if(session)loadSaved(); else setSaved([]); },[session?.user?.id]);
  async function toggleSave(p){
    if(!session){setNotice("Log in to save posts.");return;}
    if(saveBusy.current.has(p.id))return; saveBusy.current.add(p.id);
    const was=saved.includes(p.id);
    setSaved(v=>was?v.filter(x=>x!==p.id):[...v,p.id]);
    const {error}=was?await supabase.from("saves").delete().eq("user_id",session.user.id).eq("post_id",p.id):await supabase.from("saves").insert({user_id:session.user.id,post_id:p.id});
    saveBusy.current.delete(p.id);
    if(error&&error.code!=="23505"){setNotice(error.message); await loadSaved();}
  }
  async function sharePost(p){
    const url=`${window.location.origin}/?post=${p.id}`;
    try{ if(navigator.share)await navigator.share({text:`See ${p.user}'s post on Q`,url}); else {await navigator.clipboard.writeText(url); setNotice("Link copied. Paste it to a friend.");} }
    catch(e){ if(e.name!=="AbortError")setNotice(url); }
  }
  useEffect(()=>{
    const id=sharedPost.current; if(!id||!session||!posts.length)return;
    sharedPost.current=null; window.history.replaceState(null,"",window.location.pathname);
    const el=document.getElementById("post-"+id);
    if(el)el.scrollIntoView(); else setNotice("This post is no longer available.");
  },[session?.user?.id,posts]);
  async function loadUnread(){const {count,error}=await supabase.from("notifications").select("*",{count:"exact",head:true}).eq("user_id",session.user.id).eq("is_read",false); if(!error)setUnread(count||0);}
  useEffect(()=>{ if(!session){setUnread(0);return;} loadUnread(); const timer=setInterval(loadUnread,10000); return ()=>clearInterval(timer); },[session?.user?.id]);
  async function loadLikes(){const {data,error}=await supabase.from("likes").select("post_id").eq("user_id",session.user.id); if(!error)setLiked(data.map(l=>l.post_id));}
  async function loadPosts(){ const {data,error}=await supabase.from("posts").select("*, profiles(username, display_name, avatar_url), comments(count)").order("created_at",{ascending:false}); if(error)setNotice("Could not load posts. Check your internet."); if(!error&&data)setPosts(data.map(p=>({...p,avatar:p.profiles?.avatar_url?<img src={p.profiles.avatar_url} alt="" style={{width:"100%",height:"100%",borderRadius:"50%",objectFit:"cover"}}/>:null,user:p.profiles?.username||"user",name:p.profiles?.display_name||"Q User",image:p.image_url,caption:p.caption,likes:p.likes_count||0,comments:p.comments?.[0]?.count||0}))); }
  async function auth(e){e.preventDefault(); if(!supabase){setNotice("Connect Supabase first — see README.md.");return;} const fn=mode==="signup"?supabase.auth.signUp({email,password}):supabase.auth.signInWithPassword({email,password}); const {data,error}=await fn; setNotice(error?.message||(mode==="signup"&&!data.session?"Check your email to confirm your account, then log in.":""));}
  useEffect(()=>{ if(linkError)setNotice(linkError); },[]);
  function switchMode(m){setNotice("");setMode(m);}
  async function sendReset(e){e.preventDefault(); const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:window.location.origin}); setNotice(error?.message||"If this email has an account, a reset link has been sent. Check your inbox and spam.");}
  async function savePassword(e){e.preventDefault(); const {error}=await supabase.auth.updateUser({password:newPassword}); if(error){setNotice(error.message);return;} setNewPassword(""); setRecovery(false); setNotice("Password changed.");}
  async function signOut(){await supabase?.auth.signOut();setSession(null);}
  async function publish(){
    if(uploading)return;
    if(!file){setNotice("Choose a photo or video first.");return;}
    if(!session){setNotice("Log in to publish.");return;}
    setUploading(true);
    try{
      const path=`${session.user.id}/${Date.now()}.${MEDIA_TYPES[file.type]}`;
      const up=await supabase.storage.from("post-media").upload(path,file,{contentType:file.type});
      if(up.error){setNotice(up.error.message);return;}
      const url=supabase.storage.from("post-media").getPublicUrl(path).data.publicUrl;
      const {error}=await supabase.from("posts").insert({user_id:session.user.id,image_url:url,caption});
      if(error){setNotice(error.message);return;}
      await loadPosts(); setCaption(""); setFile(null); setShowCreate(false); setTab("Home"); setNotice("Your post is live!");
    } finally { setUploading(false); }
  }
  async function toggleLike(p){
    if(likeBusy.current.has(p.id))return; likeBusy.current.add(p.id);
    const was=liked.includes(p.id);
    const apply=on=>{setLiked(v=>on?[...v.filter(x=>x!==p.id),p.id]:v.filter(x=>x!==p.id)); setPosts(v=>v.map(x=>x.id===p.id?{...x,likes:Math.max((x.likes||0)+(on?1:-1),0)}:x));};
    apply(!was);
    try{
      if(!session||!p.user_id)return;
      const {error}=was?await supabase.from("likes").delete().eq("post_id",p.id).eq("user_id",session.user.id):await supabase.from("likes").insert({post_id:p.id,user_id:session.user.id});
      if(error&&error.code!=="23505"){apply(was);setNotice(error.message);}
    } finally { likeBusy.current.delete(p.id); }
  }
  async function loadComments(postId){const {data,error}=await supabase.from("comments").select("*, profiles(username, avatar_url)").eq("post_id",postId).order("created_at"); if(error){setNotice(error.message);return;} setComments({postId,list:data}); setPosts(v=>v.map(x=>x.id===postId?{...x,comments:data.length}:x));}
  function openComments(p){setActivePost(p);setComments(null);if(p.user_id)loadComments(p.id);}
  async function sendComment(e,p){
    e.preventDefault(); const body=(drafts[p.id]||"").trim(); if(!body||sending.current)return;
    if(!session||!p.user_id){setNotice("Comments work on real posts, not demo posts.");return;}
    sending.current=true;
    try{
      const {error}=await supabase.from("comments").insert({post_id:p.id,user_id:session.user.id,body});
      if(error){setNotice(error.message);return;}
      setDrafts(v=>({...v,[p.id]:""})); await loadComments(p.id);
    } finally { sending.current=false; }
  }
  async function deleteComment(c){const {error}=await supabase.from("comments").delete().eq("id",c.id); if(error){setNotice(error.message);return;} await loadComments(c.post_id);}
  useEffect(()=>{ const q=search.replace(/[^\p{L}\p{N}_. ]/gu,"").trim(); if(!session||!q){setPeople([]);return;} let live=true; supabase.from("profiles").select("id, username, display_name, avatar_url").or(`username.ilike.%${q}%,display_name.ilike.%${q}%`).limit(10).then(({data})=>{if(live)setPeople(data||[]);}); return ()=>{live=false;}; },[search,session?.user?.id]);
  function openUser(id){ if(!id)return; setActivePost(null); setViewUser(id===session?.user?.id?null:id); setTab("Profile"); }
  const query=tab==="Home"?"":search.toLowerCase();
  const filtered=useMemo(()=>posts.filter(p=>(p.caption||"").toLowerCase().includes(query)||(p.user||"").toLowerCase().includes(query)),[posts,query]);
  const username=session?.user?.email?.split("@")[0]||"q_user";
  const nav=[["Home",Home],["Search",Search],["Explore",Compass],["Reels",Play],["Messages",Send],["Notifications",Bell],["Create",PlusSquare],["Profile",UserRound]];
  if(new URLSearchParams(window.location.search).get("page")==="privacy") return <Privacy/>;
  if(!ready) return <div className="auth-page"><div className="brand big">Q<span>.</span></div></div>;
  if(recovery && session) return <div className="auth-page"><div className="auth-card"><div className="brand big">Q<span>.</span></div><p className="muted">Set a new password</p><form onSubmit={savePassword}><input type="password" placeholder="New password (min 6 characters)" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} required minLength="6"/><button className="primary full">Save password</button></form>{notice&&<p className="notice">{notice}</p>}</div></div>;
  if(!session && supabase && mode==="forgot") return <div className="auth-page"><div className="auth-card"><div className="brand big">Q<span>.</span></div><p className="muted">Reset your password</p><form onSubmit={sendReset}><input type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)} required/><button className="primary full">Send reset link</button></form><p className="muted small"><a onClick={()=>switchMode("login")}>Back to log in</a></p>{notice&&<p className="notice">{notice}</p>}</div></div>;
  if(!session && supabase && mode!=="guest") return <div className="auth-page"><div className="auth-card"><div className="brand big">Q<span>.</span></div><p className="muted">Share your world. Find your people.</p><form onSubmit={auth}><input type="email" placeholder="Email address" value={email} onChange={e=>setEmail(e.target.value)} required/><input type="password" placeholder="Password (min 6 characters)" value={password} onChange={e=>setPassword(e.target.value)} required minLength="6"/><button className="primary full">{mode==="signup"?"Create account":"Log in"}</button></form>{mode==="login"&&<p className="muted small"><a onClick={()=>switchMode("forgot")}>Forgot password?</a></p>}<p className="muted small">{mode==="signup"?"Already have an account?":"Don't have an account?"} <a onClick={()=>switchMode(mode==="signup"?"login":"signup")}>{mode==="signup"?"Log in":"Sign up"}</a></p><p className="muted tiny">By continuing, you agree to our <a href={PRIVACY_URL}>Privacy Policy</a>. You must be 13 or older.</p>{notice&&<p className="notice">{notice}</p>}</div></div>;
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand">Q<span>.</span></div><div className="nav-list">{nav.map(([label,Icon])=><button key={label} className={"nav-item "+(tab===label?"selected":"")} onClick={()=>label==="Create"?setShowCreate(true):(setViewUser(null),setTab(label))}><Icon size={22}/><span>{label}</span></button>)}</div><span className="more"/>{session&&<button className="nav-item logout" onClick={signOut}><LogOut size={20}/><span>Log out</span></button>}</aside>
    <main className="main">
      <header className="mobile-head"><div className="brand">Q<span>.</span></div><div className="head-actions"><button aria-label="Notifications" onClick={()=>setTab("Notifications")} style={{position:"relative"}}><Heart/>{unread>0&&<span style={{position:"absolute",top:-4,right:-6,minWidth:17,height:17,padding:"0 4px",borderRadius:9,background:"#ff4e78",color:"#fff",fontSize:10,fontWeight:800,display:"grid",placeItems:"center"}}>{unread>9?"9+":unread}</span>}</button><button onClick={()=>{setChatWith(null);setTab("Messages");}}><Send/></button></div></header>
      {tab==="Home"||tab==="Search"||tab==="Explore"? <div className="feed-layout"><section className="feed">
        {tab==="Home"&&session&&<Stories key={blocked.length} session={session} avatar={avatar} onProfile={openUser} setNotice={setNotice}/>}
        {tab!=="Home"&&<div className="searchbar"><Search size={18}/><input placeholder="Search people or captions" value={search} onChange={e=>setSearch(e.target.value)}/></div>}
        {tab!=="Home"&&people.filter(u=>!blocked.includes(u.id)).map(u=><button key={u.id} onClick={()=>openUser(u.id)} style={{display:"flex",gap:12,alignItems:"center",width:"100%",textAlign:"left",padding:"8px 0"}}><div className="avatar">{u.avatar_url?<img src={u.avatar_url} alt="" style={{width:"100%",height:"100%",borderRadius:"50%",objectFit:"cover"}}/>:u.username[0].toUpperCase()}</div><div><b>{u.username}</b><div className="muted small">{u.display_name}</div></div></button>)}
        {filtered.map(p=><article className="post" key={p.id} id={"post-"+p.id} style={{scrollMarginTop:10}}><div className="post-head" onClick={()=>openUser(p.user_id)} style={{cursor:"pointer"}}><div className="avatar">{p.avatar||p.user?.[0]?.toUpperCase()||"Q"}</div><div className="post-user"><b>{p.user}</b><small>{p.location||"Q community"}</small></div><button className="icon-btn" aria-label="Post options" onClick={e=>{e.stopPropagation();openMenu(p);}}><MoreHorizontal/></button></div>{isVideo(p.image||p.image_url)?<video className="post-image" src={p.image||p.image_url} controls playsInline preload="metadata"/>:<img className="post-image" src={p.image||p.image_url} alt="Post" onDoubleClick={()=>{if(!liked.includes(p.id))toggleLike(p);}}/>}<div className="post-actions"><div><button className={liked.includes(p.id)?"liked":""} onClick={()=>toggleLike(p)}><Heart fill={liked.includes(p.id)?"currentColor":"none"}/></button><button onClick={()=>openComments(p)}><MessageCircle/></button><button aria-label="Share post" onClick={()=>sharePost(p)}><Send/></button></div><button aria-label="Save post" onClick={()=>toggleSave(p)}><Bookmark fill={saved.includes(p.id)?"currentColor":"none"}/></button></div><div className="post-meta"><b>{p.likes||0} likes</b><p><b>{p.user}</b> {p.caption}</p><button className="comments-link" onClick={()=>openComments(p)}>View all {p.comments||0} comments</button><form className="add-comment" onSubmit={e=>sendComment(e,p)}><input placeholder="Add a comment..." maxLength="500" value={drafts[p.id]||""} onChange={e=>setDrafts(v=>({...v,[p.id]:e.target.value}))}/><button>Post</button></form></div></article>)}
        {filtered.length===0&&<div className="empty" style={{textAlign:"center",padding:40}}>{query?"No posts found.":"No posts yet. Create the first one!"}</div>}
      </section><aside className="right-rail"><div className="account-row"><div className="avatar big-avatar">Q</div><div><b>{username}</b><small>Welcome to Q</small></div><a onClick={()=>setTab("Profile")}>Profile</a></div><p className="footer-note"><a href={PRIVACY_URL}>Privacy</a><br/>© 2026 Q Social</p></aside></div>:tab==="Reels"?<Reels posts={posts} liked={liked} onLike={toggleLike} onComment={openComments} onUser={openUser} onShare={sharePost} onMore={openMenu}/>:tab==="Notifications"&&session?<Notifications session={session} posts={posts} onUser={openUser} onPost={p=>{setTab("Home");openComments(p);}} onChat={u=>{setChatWith(u);setTab("Messages");}} onSeen={()=>setUnread(0)} setNotice={setNotice}/>:tab==="Messages"&&session?<Chat key={blocked.length} blocked={blocked} session={session} partner={chatWith} onOpen={setChatWith} onClose={()=>setChatWith(null)} onProfile={id=>{setChatWith(null);openUser(id);}} setNotice={setNotice}/>:tab==="Profile"&&session?<Profile key={viewUser||"me"} userId={viewUser} onBack={()=>{setViewUser(null);setTab("Home");}} onMessage={u=>{setChatWith(u);setTab("Messages");}} session={session} posts={posts} onChanged={loadPosts} onCreate={()=>setShowCreate(true)} onSignOut={signOut} setNotice={setNotice} onAvatar={setAvatar} savedIds={saved} onUser={openUser} blocked={blocked} onMore={setMenu} onUnblock={unblockUser}/>:<section className="placeholder"><div className="placeholder-icon">{tab==="Reels"?<Play size={38}/>:tab==="Messages"?<Send size={38}/>:tab==="Profile"?<UserRound size={38}/>:tab==="Notifications"?<Bell size={38}/>:<Compass size={38}/>}</div><h2>{tab}</h2><p>{tab==="Reels"?"Short videos are part of the Q roadmap.":tab==="Messages"?"Private messaging is planned for the next build.":tab==="Profile"?"Your profile and posts will appear here.":tab==="Notifications"?"You're all caught up.": "Discover creators and communities on Q."}</p>{tab==="Profile"&&<button className="primary" onClick={()=>setShowCreate(true)}>Create your first post</button>}</section>}
    </main>
    <button className="mobile-create" onClick={()=>setShowCreate(true)}><PlusSquare/></button>
    {showCreate&&<div className="overlay" onClick={()=>setShowCreate(false)}><div className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><b>Create new post</b><button onClick={()=>setShowCreate(false)}><X/></button></div><div className="create-body"><div className="upload-icon"><ImagePlus size={42}/></div><h3>Share a moment</h3><p className="muted">Choose from your gallery (up to 50 MB).</p>{preview&&(file.type.startsWith("video/")?<video src={preview} controls playsInline style={{width:"100%",maxHeight:220}}/>:<img src={preview} alt="Preview" style={{width:"100%",maxHeight:220,objectFit:"contain"}}/>)}<div style={{display:"flex",gap:10,margin:"8px 0"}}><label className="primary full">Photo<input type="file" accept="image/*" onChange={pickFile} style={{display:"none"}}/></label><label className="primary full">Video<input type="file" accept="video/*" onChange={pickFile} style={{display:"none"}}/></label></div><textarea placeholder="Write a caption..." maxLength="2200" value={caption} onChange={e=>setCaption(e.target.value)}/><button className="primary full" onClick={publish} disabled={uploading}>{uploading?"Uploading...":"Share post"}</button></div></div></div>}
    {menu&&<ActionSheet target={menu} isBlocked={blocked.includes(menu.userId)} onClose={()=>setMenu(null)} onBlock={blockUser} onUnblock={unblockUser} setNotice={setNotice}/>}
    {activePost&&<div className="overlay" onClick={()=>setActivePost(null)}><div className="comment-modal" onClick={e=>e.stopPropagation()} style={{maxHeight:"80vh"}}><div className="modal-head"><b>Comments</b><button onClick={()=>setActivePost(null)}><X/></button></div>
      {activePost.user_id&&!comments?<div className="comment-empty">Loading...</div>:!comments?.list.length?<div className="comment-empty">Be the first to join the conversation.</div>:<div style={{flex:1,overflowY:"auto",padding:"8px 15px",fontSize:13}}>{comments.list.map(c=><div key={c.id} style={{display:"flex",gap:10,padding:"8px 0",alignItems:"flex-start"}}><div style={{flex:1,overflowWrap:"anywhere"}}><b>{c.profiles?.username||"user"}</b> {c.body}</div>{c.user_id===session?.user?.id&&<button className="muted" style={{fontSize:11}} onClick={()=>deleteComment(c)}>Delete</button>}</div>)}</div>}
      <form className="comment-compose" onSubmit={e=>sendComment(e,activePost)}><input placeholder="Add a comment..." maxLength="500" value={drafts[activePost.id]||""} onChange={e=>setDrafts(v=>({...v,[activePost.id]:e.target.value}))}/><button>Post</button></form></div></div>}
    {notice&&<div className="toast" style={{zIndex:70}} onClick={()=>setNotice("")}>{notice} <X size={14}/></div>}
    <nav className="bottom-nav">{[[Home,"Home"],[Compass,"Explore"],[PlusSquare,"Create"],[Play,"Reels"],[UserRound,"Profile"]].map(([I,l])=><button key={l} onClick={()=>l==="Create"?setShowCreate(true):(setViewUser(null),setTab(l))}>{l==="Profile"&&avatar?<img src={avatar} alt="Profile" style={{width:28,height:28,borderRadius:"50%",objectFit:"cover",border:tab==="Profile"?"2px solid #fff":"none"}}/>:<I size={23}/>}</button>)}</nav>
  </div>;
}
