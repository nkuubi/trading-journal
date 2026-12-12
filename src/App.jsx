import React, { useState, useEffect, useCallback, useRef } from "react";
import { supabase, supabaseConfigError } from "./supabaseClient.js";

/* helpers */
const f2=n=>(n>=0?"+":"")+( +n||0).toFixed(2);
const fPnl=n=>{const v=+n||0;return(v>=0?"+$":"-$")+Math.abs(v).toFixed(2);};
const today=()=>new Date().toISOString().slice(0,10);
const monthNow=()=>new Date().toISOString().slice(0,7);
const totR=ts=>ts.reduce((s,t)=>s+(+t.result||0),0);
const isClosedTrade=t=>Boolean(t.closedDate||t.result!==""&&t.result!=null||t.pnl!==""&&t.pnl!=null||t.exitPrice!==""&&t.exitPrice!=null);
const tradeStatDate=t=>t.closedDate||t.date||"";
/* Net dollar result of one trade. No separate commission term: the broker's
 *   cost is the bid/ask spread, which is already inside the fill prices and
 *   therefore inside P&L. Overnight financing is the only extra line. */
const netD=t=>(+t.pnl||0)+(+t.overnightFin||0);
const wRate=ts=>ts.length?ts.filter(t=>t.outcome==="win").length/ts.length:0;
const getOut=r=>{const v=+r;return isNaN(v)?"be":v>0.05?"win":v<-0.05?"loss":"be";};
const maxDD=ts=>{const s=[...ts].sort((a,b)=>tradeStatDate(a).localeCompare(tradeStatDate(b)));let pk=0,c=0,d=0;s.forEach(t=>{c+=+t.result||0;if(c>pk)pk=c;if(pk-c>d)d=pk-c;});return d;};
const expectancy=ts=>{const w=ts.filter(t=>t.outcome==="win"),l=ts.filter(t=>t.outcome==="loss");if(!ts.length)return 0;return((w.length/ts.length)*(totR(w)/(w.length||1))-(l.length/ts.length)*(Math.abs(totR(l))/(l.length||1))).toFixed(3);};
/* Profit factor = gross R won / gross R lost, in R-multiples (consistent with
 *   the rest of the app being R-centric rather than dollar-centric). Infinity
 *   when there are wins and zero losses; 0 when there's nothing to divide. */
const profitFactor=ts=>{const w=totR(ts.filter(t=>t.outcome==="win")),l=Math.abs(totR(ts.filter(t=>t.outcome==="loss")));if(l===0)return w>0?Infinity:0;return w/l;};
const monthKey=d=>(d||"").slice(0,7)||"UNDATED";
const monthLabel=k=>{if(k==="UNDATED")return"UNDATED";const[y,m]=k.split("-");const MN=["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];return MN[+m-1]+" "+y;};
const ALL_FIELDS=["date","closedDate","pair","session","timeframe","watchTimeframes","direction","tradingSystem","entryThesis","wouldTakeRossAlone","wouldTakeElderAlone","rhType","entryType","pivotWidth","attempt","point1","point2","point3","hookPrice","macdSlope","ema13","forceIndex","oscType","oscReading","oscExtreme","pullback","valueZone","impulseSystem","divergence","elderStrategy","weeklyImpulse","dailyImpulse","priceVsValue","falseBreakout","perfection","fbLevel","fbExtreme","closedInside","divIndicator","divP1","divP2","divH1","divH2","divZeroCross","divBars","marketState","congestionBars","rangeHigh","rangeLow","rangeEnvelope","oscUsed","entryQualityMax","impulseVeto","htf","tripleScreen","entryQuality","volatility","newsImpact","rules","positionSize","entry","sl","tp","exitPrice","exitReason","stopHandling","result","pnl","rr","overnightFin","lifeIndexTotal","readiness","readinessNote","emoPre","emoPost","tags","chartHigher","chartIntermediate","chartEntry","chartExit","chartWeekly","chartDaily","chartUrl","chartPost","notes"];
/* Exit reasons, grouped the way the exit is decided. Elder's journal lists eight exit tactics:
 *   target, stop, value zone, envelope, "going nowhere", "starting to turn", plus two negative
 *   exits, "couldn't stand the pain" and "recognising a junk trade after I entered" (Ch. 59, Sec. D).
 *   Ross adds stop-and-reverse, a ledge time exit (not at the objective by day 3 -> out on day 4),
 *   and the mid-range / opposite-inner-envelope objectives for range trades (By the Book, Ch. 2-3 of Part V).
 *   PLANNED = set before entry; SIGNAL = the trade told me; NEGATIVE = a mistake to eliminate. */
const EXIT_GROUPS=[
  {cat:"PLANNED",label:"Planned — set before entry",items:[
    "Target hit",
    "Stop hit (initial protective stop)",
    "Breakeven stop hit",
    "Trailing stop hit",
    "Reached the value zone",
    "Reached the channel / envelope line",
    "Reached support / resistance",
    "Mid-range objective hit (Ross range trade)",
    "Opposite inner envelope penetrated (Ross)",
    "Ledge time exit (objective not hit by day 3)",
    "Stopped out and reversed (Ross)",
  ]},
{cat:"SIGNAL",label:"Signal — the trade told me",items:[
  "Divergence against the position",
  "Starting to turn (signals reversing)",
  "Opposing Ross hook",
  "Going nowhere (time exit)",
  "Closed to free up risk (6% rule)",
]},
{cat:"NEGATIVE",label:"Negative — a mistake to eliminate",items:[
  "Couldn't stand the pain",
  "Junk trade — recognised after entry",
  "Discretionary exit (no plan reason)",
]},
];
const EXIT_REASONS=EXIT_GROUPS.flatMap(g=>g.items);
/* Older trades carry the previous wording. Where the meaning is unambiguous they roll into the
 *   new reasons for analytics; "Ledge Break" has no safe mapping, so it stays as an old entry. */
const LEGACY_EXIT={
  "Stop Loss Hit (Rh Pivot)":"Stop hit (initial protective stop)",
  "Profit Target Hit (R-multiple)":"Target hit",
  "Trailing Stop Hit":"Trailing stop hit",
  "Time Stop":"Going nowhere (time exit)",
  "RSI/MACD Divergence":"Divergence against the position",
  "RSI Divergence":"Divergence against the position",
  "MA Cross":"Starting to turn (signals reversing)",
  "Manual / Discretionary":"Discretionary exit (no plan reason)",
  "Hit Resistance (Long exit)":"Reached support / resistance",
  "Hit Support (Short exit)":"Reached support / resistance",
  "Opposing Hook":"Opposing Ross hook",
};
const exitKey=r=>LEGACY_EXIT[r]||r||"";
const exitCat=r=>{const k=exitKey(r);const g=EXIT_GROUPS.find(x=>x.items.includes(k));return g?g.cat:"";};
const EXIT_CAT_STYLE={PLANNED:{c:"#58c99a",t:"Planned exit"},SIGNAL:{c:"#efbb62",t:"Signal exit"},NEGATIVE:{c:"#ed7070",t:"Negative exit"}};
const STOP_HANDLING=["Never moved","Moved toward price (breakeven / trailing)","Widened — moved away from price","Removed / no stop"];
const OSC_EXTREME=["Overbought","Oversold","Neither"];

const doCSV=trades=>{
  const esc=v=>{const s=String(v??"");return(s.includes(",")||s.includes('"')||s.includes("\n"))?`"${s.replace(/"/g,'""')}\"`:s;};
  const csv=[ALL_FIELDS.join(","),...trades.map(t=>ALL_FIELDS.map(k=>esc(t[k])).join(","))].join("\n");
  const b=new Blob([csv],{type:"text/csv;charset=utf-8;"});const u=URL.createObjectURL(b);
  const a=document.createElement("a");a.href=u;a.download="trades_"+today()+".csv";document.body.appendChild(a);a.click();
  setTimeout(()=>{URL.revokeObjectURL(u);document.body.removeChild(a);},200);
};
const LOCAL_DB_NAME="trading-journal-local-v1";
const LOCAL_STORE="kv";
let localDbPromise;
const pushQueues=new Map();
/* Timestamps of writes made by this tab, so Realtime echoes can be ignored.
 *   Postgres formats them differently from toISOString(), so compare instants. */
const ownWrites=new Set();
const sameTime=(a,b)=>Date.parse(a)===Date.parse(b);
function localDb(){
  if(!("indexedDB" in window))return Promise.reject(new Error("This browser does not support offline storage."));
  if(!localDbPromise)localDbPromise=new Promise((resolve,reject)=>{
    const request=indexedDB.open(LOCAL_DB_NAME,1);
    request.onupgradeneeded=()=>request.result.createObjectStore(LOCAL_STORE,{keyPath:"id"});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||new Error("Could not open offline storage."));
  });
  return localDbPromise;
}
async function localRead(userId,key){
  const db=await localDb();
  return new Promise((resolve,reject)=>{
    const request=db.transaction(LOCAL_STORE,"readonly").objectStore(LOCAL_STORE).get(userId+":"+key);
    request.onsuccess=()=>resolve(request.result||null);
    request.onerror=()=>reject(request.error||new Error("Could not read offline storage."));
  });
}
async function localWrite(record){
  const db=await localDb();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction(LOCAL_STORE,"readwrite");
    transaction.objectStore(LOCAL_STORE).put(record);
    transaction.oncomplete=()=>resolve();
    transaction.onerror=()=>reject(transaction.error||new Error("Could not save offline data."));
    transaction.onabort=()=>reject(transaction.error||new Error("Offline data save was cancelled."));
  });
}
async function localPending(userId){
  const db=await localDb();
  return new Promise((resolve,reject)=>{
    const request=db.transaction(LOCAL_STORE,"readonly").objectStore(LOCAL_STORE).getAll();
    request.onsuccess=()=>resolve(request.result.filter(row=>row.userId===userId&&row.pending));
    request.onerror=()=>reject(request.error||new Error("Could not read pending offline changes."));
  });
}
async function publishSyncState(userId,state,error){
  let pendingCount=0;
  let nextState=state,nextError=error||"";
  try{pendingCount=(await localPending(userId)).length;}
  catch(storageError){
    nextState="error";
    nextError=nextError||storageError?.message||String(storageError);
  }
  window.dispatchEvent(new CustomEvent("journal-sync-state",{detail:{userId,state:nextState,pendingCount,error:nextError}}));
}
async function currentUserId(){
  const {data:{session}}=await supabase.auth.getSession();
  return session?.user?.id||null;
}
function pushLocalRecord(record){
  const queueKey=record.userId+":"+record.key;
  const previous=pushQueues.get(queueKey)||Promise.resolve();
  const current=previous.catch(()=>{}).then(()=>pushLocalRecordNow(record));
  pushQueues.set(queueKey,current);
  return current.finally(()=>{
    if(pushQueues.get(queueKey)===current)pushQueues.delete(queueKey);
  });
}
async function pushLocalRecordNow(queued){
  const record=await localRead(queued.userId,queued.key);
  if(!record?.pending)return true;
  const {data:{session}}=await supabase.auth.getSession();
  if(session?.user?.id!==record.userId)throw new Error("Sign in to the same account to sync this device.");
  ownWrites.add(Date.parse(record.updatedAt));
  const{error}=await supabase.from("kv").upsert(
    {user_id:session.user.id,key:record.key,value:record.value,updated_at:record.updatedAt},
    {onConflict:"user_id,key"}
  );
  if(error)throw error;
  const latest=await localRead(record.userId,record.key);
  if(latest?.revision===record.revision){
    latest.pending=false;
    await localWrite(latest);
  }
  return true;
}
async function syncPending(userId,{pull=false}={}){
  if(!userId)return false;
  if(!navigator.onLine){await publishSyncState(userId,"offline");return false;}
  try{
    const pending=await localPending(userId);
    if(!pending.length&&!pull)return true;
    await publishSyncState(userId,pending.length?"syncing":"synced");
    for(const record of pending)await pushLocalRecord(record);
    const remaining=await localPending(userId);
    await publishSyncState(userId,remaining.length?"pending":"synced");
    if(!remaining.length&&(pull||pending.length)){
      window.dispatchEvent(new CustomEvent("journal-refresh-data",{detail:{userId}}));
    }
    return remaining.length===0;
  }catch(error){
    await publishSyncState(userId,navigator.onLine?"error":"offline",error?.message||String(error));
    return false;
  }
}
/* Supabase remains the shared source of truth. IndexedDB keeps a per-user
 *   local copy and pending writes, so reads and writes work without a network. */
async function load(k,fb){
  let userId=null,local=null;
  try{
    userId=await currentUserId();
    if(!userId)return fb;
    local=await localRead(userId,k);
    if(local?.pending)return local.value??fb;
    if(!navigator.onLine)return local?.value??fb;
  }catch(error){
    if(userId)await publishSyncState(userId,"error",error?.message||String(error));
    if(!navigator.onLine)return local?.value??fb;
  }
  let data;
  try{
    const result=await supabase.from("kv").select("value,updated_at").eq("key",k).maybeSingle();
    const {error}=result;
    if(error)throw error;
    data=result.data;
  }catch(error){
    if(userId)await publishSyncState(userId,navigator.onLine?"error":"offline",error?.message||String(error));
    return local?.value??fb;
  }
  if(userId){
    const latest=await localRead(userId,k).catch(()=>null);
    if(latest&&(latest.pending||latest.revision!==local?.revision))return latest.value??fb;
  }
  if(!data)return local?.value??fb;
  const value=data.value??fb;
  if(userId){
    try{
      await localWrite({id:userId+":"+k,userId,key:k,value,updatedAt:data.updated_at||new Date().toISOString(),pending:false});
    }catch(error){
      await publishSyncState(userId,"error",error?.message||String(error));
    }
  }
  return value;
}
async function sv(k,v){
  let userId;
  try{
    userId=await currentUserId();
    if(!userId)return false;
    const record={id:userId+":"+k,userId,key:k,value:v,updatedAt:new Date().toISOString(),revision:crypto.randomUUID(),pending:true};
    await localWrite(record);
    await publishSyncState(userId,navigator.onLine?"pending":"offline");
    if(!navigator.onLine)return true;
    try{
      await pushLocalRecord(record);
      await publishSyncState(userId,"synced");
    }catch(error){
      await publishSyncState(userId,navigator.onLine?"pending":"offline",error?.message||String(error));
    }
    return true;
  }catch(error){
    if(userId)await publishSyncState(userId,"error",error?.message||String(error));
    return false;
  }
}

/* One row per trade / deposit, so two devices editing different items never
 *   overwrite each other. Key: <list>:<itemId>. A delete is stored as a marker.
 *   The old whole-list row is only read, never rewritten, and item rows override it. */
async function fetchRows(prefix,columns){
  const rows=[];
  for(let from=0;;from+=1000){
    const{data,error}=await supabase.from("kv").select(columns).like("key",prefix+"%").order("key").range(from,from+999);
    if(error)throw error;
    rows.push(...data);
    if(data.length<1000)return rows.filter(r=>r.key.startsWith(prefix));
  }
}
async function localRows(userId,prefix){
  const db=await localDb();
  return new Promise((resolve,reject)=>{
    const request=db.transaction(LOCAL_STORE,"readonly").objectStore(LOCAL_STORE).getAll();
    request.onsuccess=()=>resolve(request.result.filter(r=>r.userId===userId&&r.key.startsWith(prefix)));
    request.onerror=()=>reject(request.error||new Error("Could not read offline storage."));
  });
}
const hashText=s=>{let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return(h>>>0).toString(36);};
const withId=x=>x.id!=null?x:{...x,id:"old-"+hashText(JSON.stringify(x))};
async function loadList(k){
  const legacy=((await load(k,[]))||[]).map(withId);
  const userId=await currentUserId();
  if(!userId)return legacy;
  const prefix=k+":";
  let rows=[];
  try{
    const before=new Map((await localRows(userId,prefix)).map(r=>[r.key,r]));
    if(navigator.onLine){
      try{
        for(const remote of await fetchRows(prefix,"key,value,updated_at")){
          const local=await localRead(userId,remote.key);
          if(local&&(local.pending||local.revision!==before.get(remote.key)?.revision))continue;
          await localWrite({id:userId+":"+remote.key,userId,key:remote.key,value:remote.value,updatedAt:remote.updated_at,revision:remote.updated_at,pending:false});
        }
      }catch(error){
        await publishSyncState(userId,navigator.onLine?"error":"offline",error?.message||String(error));
      }
    }
    rows=await localRows(userId,prefix);
  }catch(error){
    await publishSyncState(userId,"error",error?.message||String(error));
  }
  const items=new Map(legacy.map(x=>[String(x.id),x]));
  const added=[];
  for(const{key,value}of rows){
    const id=key.slice(prefix.length);
    if(value?.__deleted)items.delete(id);
    else if(items.has(id))items.set(id,value);
    else added.push(value);
  }
  added.sort((a,b)=>(parseFloat(b.id)||0)-(parseFloat(a.id)||0));
  return[...added,...items.values()];
}
/* Write only what changed between two versions of a list. */
async function saveList(k,prev,next){
  try{
    const userId=await currentUserId();
    if(!userId)return false;
    const old=new Map(prev.map(x=>[String(x.id),JSON.stringify(x)]));
    const kept=new Set(next.map(x=>String(x.id)));
    const changes=next.filter(x=>old.get(String(x.id))!==JSON.stringify(x)).map(x=>[String(x.id),x]);
    for(const id of old.keys())if(!kept.has(id))changes.push([id,{__deleted:true}]);
    for(const[id,value]of changes){
      const key=k+":"+id;
      await localWrite({id:userId+":"+key,userId,key,value,updatedAt:new Date().toISOString(),revision:crypto.randomUUID(),pending:true});
    }
    syncPending(userId);
    return true;
  }catch(error){
    return false;
  }
}

const DEF_ACCS=["PROP FIRM","DEMO"];
const SESSIONS=["London","New York","Asian","Overlap"];
const SYSTEMS=["Joe Ross","Elder","Hybrid"];
const RH_TYPES=["None","Ross Hook Long","Ross Hook Short","1-2-3 Bottom","1-2-3 Top","Ledge Long","Ledge Short","Congestion Long","Congestion Short"];
const ENTRY_T=["Standard Breakout","TTE (Trader's Trick)","Pullback Re-entry"];
const PIVOT_W=["Tight","Normal","Wide"];
const ATTEMPTS=["1st","2nd Re-entry","3rd+"];
const PRICE_VS_VALUE=["Below value","In value zone","Above value"];
/* Impulse readings. "Blue after Red/Green" matter because Elder's Trade Apgar scores
 *   a blue bar that follows the opposite colour highest. */
const IMPULSE_OPTS=["Green","Red","Blue after Red","Blue after Green","Blue (other)"];
const ELDER_STRATS=["False breakout + divergence","Pullback to value","Fade an extreme"];
const STRAT_HINTS={
  "False breakout + divergence":"Reversal. Price breaks a support/resistance level, a bar closes back inside it, and a divergence confirms. Stop near the false-breakout extreme; target the value zone.",
  "Pullback to value":"Continuation, for a powerful trend. Price pulls back into the value zone (between the 13 and 26 EMAs). Not a range strategy.",
  "Fade an extreme":"Counter-trend. Fade an overstretched move at a channel wall, ideally with a divergence. Target the value zone.",
};
const MARKET_STATES=["Trend up","Trend down","Range / congestion"];
const FB_OPTS=["None","In place","Near / about to happen"];
const PERF_OPTS=["Neither timeframe","One timeframe","Both timeframes"];
const DIV_INDICATORS=["MACD-Histogram","Force Index","Other oscillator"];
/* Elder's actual Screen 1 (weekly tide) and Screen 2 (daily wave) inputs,
 *   replacing the old single "MA Crossover" dropdown with what the method
 *   really asks you to check. */
const MACD_SLOPE=["Up","Down","Flat"];
const EMA13=["Rising","Falling","Flat"];
const FORCE_INDEX=["Below 0","Above 0"];
const OSC_TYPE=["Stochastic","Elder-ray"];
const PULLBACK=["Yes","No"];
const EMO=["Calm","Confident","FOMO","Revenge","Anxious","Bored","Neutral"];
const EMO_POST=["Satisfied","Confident","Neutral","Frustrated","Regretful","Relieved","Disappointed","Overjoyed","Indifferent"];
const LI_DOMAINS=[
  {id:"sleep",label:"SLEEP",max:10,color:"#6db6e8",metrics:[
    {id:"s1",label:"Hours slept",opts:[["≥ 8 hrs",4],["7–8 hrs",3],["6–7 hrs",2],["5–6 hrs",1],["< 5 hrs",0]]},
    {id:"s2",label:"Bed on schedule",opts:[["On time",3],["< 30 min late",2],["Late",1],["Very late",0]]},
    {id:"s3",label:"Woke feeling",opts:[["Fully rested",3],["Somewhat rested",2],["Slightly tired",1],["Very tired",0]]},
  ]},
{id:"physical",label:"PHYSICAL",max:10,color:"#58c99a",metrics:[
  {id:"p1",label:"Energy level",opts:[["High",4],["Normal",3],["Low",1],["Very low",0]]},
  {id:"p2",label:"Exercise (yesterday)",opts:[["45+ min",3],["20–45 min",2],["Light",1],["None",0]]},
  {id:"p3",label:"Physical wellbeing",opts:[["No issues",3],["Minor discomfort",2],["Moderate",1],["Significant",0]]},
]},
{id:"mind",label:"MIND & STRESS",max:10,color:"#efbb62",metrics:[
  {id:"m1",label:"Stress level",opts:[["Very low",4],["Low",3],["Moderate",2],["High",1],["Very high",0]]},
  {id:"m2",label:"Mental clarity",opts:[["Sharp",3],["Normal",2],["Foggy",1],["Very foggy",0]]},
  {id:"m3",label:"Unresolved concerns",opts:[["None",3],["Minor",2],["Significant",1],["Overwhelming",0]]},
]},
{id:"financial",label:"FINANCIAL PRESSURE",max:10,color:"#f2a447",metrics:[
  {id:"f1",label:"External financial stress",opts:[["None",4],["Low",3],["Moderate",2],["High",0]]},
  {id:"f2",label:"Account pressure",opts:[["None",3],["Minor concern",2],["In drawdown",1],["Heavy pressure",0]]},
  {id:"f3",label:"P&L affecting mood",opts:[["Not at all",3],["Slightly",2],["Moderately",1],["Significantly",0]]},
]},
];
const liMax=40;
const liScore=sel=>LI_DOMAINS.reduce((t,d)=>t+d.metrics.reduce((dt,m)=>dt+(sel[m.id]??0),0),0);
const liDomScore=(d,sel)=>d.metrics.reduce((s,m)=>s+(sel[m.id]??0),0);
const liReadiness=s=>{const n=Math.max(0,Math.min(liMax,+s||0));return n<16?Math.max(1,Math.round(1+n/15*2)):n<24?Math.round(4+(n-16)/7):n<32?Math.round(6+(n-24)/7):Math.round(8+(n-32)/8*2);};
const liGate=s=>s>=32?"OPTIMAL — FULL SIZE":s>=24?"GOOD — STANDARD SIZE":s>=16?"MARGINAL — REDUCE SIZE":"POOR — DO NOT TRADE";
const liColor=s=>s>=32?"#58c99a":s>=24?"#efbb62":s>=16?"#f2a447":"#ed7070";

/* ELDER-LOGIC-START
 *   Everything below is plain functions of a trade object, so it can be tested
 *   without React. Sources: Elder, The New Trading for a Living (Wiley, 2014);
 *   Ross, Trading By The Book and Trading the Ross Hook. Where a rule is my own
 *   draft rather than the author's, the on-screen title says so. */
const num=v=>(v===""||v===undefined||v===null)?NaN:+v;
const impColor=s=>{const x=(s||"").toLowerCase();return x.startsWith("red")?"Red":x.startsWith("green")?"Green":x.startsWith("blue")?"Blue":"";};
/* The legacy storage keys weeklyImpulse/dailyImpulse now hold the higher and
 *   intermediate chart readings for the selected stack. Older records still map
 *   correctly because their default stack is Weekly / Daily / 4hr. */
const higherImp=t=>t.higherImpulse||t.weeklyImpulse||"";
const intermediateImp=t=>t.intermediateImpulse||t.dailyImpulse||t.impulseSystem||"";
const dailyImp=intermediateImp;
const tradeStackFrames=t=>stackFrames(WATCH_TIMEFRAME_SETS.includes(t.watchTimeframes)?t.watchTimeframes:stackForEntryTf(t.timeframe));
/* Elder's veto: red on either trend chart forbids buying; green on either
 *   forbids shorting. Blue forbids neither. */
const elderBlocked=t=>{
  const cols=[impColor(higherImp(t)),impColor(intermediateImp(t))];
  return t.direction==="Long"?cols.includes("Red"):cols.includes("Green");
};
const vetoReason=t=>{
  const bad=t.direction==="Long"?"Red":"Green";
  const parts=[];
  const [higher,intermediate]=tradeStackFrames(t);
  if(impColor(higherImp(t))===bad)parts.push(higher+" impulse is "+bad);
  if(impColor(intermediateImp(t))===bad)parts.push(intermediate+" impulse is "+bad);
  return parts.join(" and ");
};
const pvv=t=>t.priceVsValue||(t.valueZone==="In Value Zone"?"In value zone":"");
const discipline=t=>t.rules==="Yes"&&t.emoPre!=="FOMO"&&t.emoPre!=="Revenge"&&t.newsImpact!=="Red"&&t.newsImpact!=="Orange";
const screen1Aligned=t=>{
  const macdUp=t.macdSlope==="Up",macdDown=t.macdSlope==="Down";
  const emaUp=t.ema13==="Rising",emaDown=t.ema13==="Falling";
  return t.direction==="Long"?(macdUp&&emaUp):(macdDown&&emaDown);
};

/* Divergence tests. Mandatory ones follow Elder's MACD-Histogram rules: the second
 *   price extreme goes beyond the first, the second histogram extreme is shallower,
 *   and the histogram crosses its zero line in between (no crossing, no divergence).
 *   Quality ones (20-40 bars apart, second extreme at most half as deep) are ideals
 *   the book says produce the best signals, so they never invalidate a divergence. */
const divCheck=t=>{
  const long=t.direction==="Long";
  const p1=num(t.divP1),p2=num(t.divP2),h1=num(t.divH1),h2=num(t.divH2),bars=num(t.divBars);
  const havePrice=!isNaN(p1)&&!isNaN(p2),haveHist=!isNaN(h1)&&!isNaN(h2);
  const mand=[
    {label:"Second price extreme is beyond the first",ok:havePrice?(long?p2<p1:p2>p1):null},
    {label:"Second histogram extreme is shallower, on the same side of zero",ok:haveHist?((long?h1<0:h1>0)&&h1*h2>0&&Math.abs(h2)<Math.abs(h1)):null},
    {label:"Histogram crossed its zero line between the two extremes",ok:t.divZeroCross==="Yes"?true:t.divZeroCross==="No"?false:null},
  ];
  if(t.elderStrategy==="False breakout + divergence"){
    mand.push({label:"A bar closed back inside the broken level",ok:t.closedInside==="Yes"?true:t.closedInside==="No"?false:null});
  }
  const qual=[
    {label:"Extremes about 20-40 bars apart",ok:isNaN(bars)?null:(bars>=20&&bars<=40)},
    {label:"Second histogram extreme no more than half as deep as the first",ok:(haveHist&&h1!==0)?(Math.abs(h2)/Math.abs(h1)<=0.5):null},
  ];
  return {mand,qual,valid:mand.every(m=>m.ok===true),anyFilled:mand.some(m=>m.ok!==null)};
};

/* Elder's published Trade Apgar for "divergence with a false breakout" (Ch. 58, Figs 58.2-58.3).
 *   Longs: impulse red 0 / green 1 / blue after red 2. Price: above value 0 / in zone 1 / below value 2.
 *   Shorts mirror both. Pass = total of 7 or more with no zero. A blue bar that does NOT follow
 *   the opposite colour is not in his table; it scores 1 here, which is my assumption. */
const impPts=(opt,dir)=>{
  const c=impColor(opt);if(!c)return null;
  const against=dir==="Long"?"Red":"Green",withIt=dir==="Long"?"Green":"Red";
  if(c===against)return 0;
  if(c===withIt)return 1;
  const after=dir==="Long"?/after red/i:/after green/i;
  return after.test(opt)?2:1;
};
const pricePts=(v,dir)=>{
  if(!v)return null;
  if(v==="In value zone")return 1;
  const cheap=dir==="Long"?"Below value":"Above value";
  return v===cheap?2:0;
};
const apgarRows=t=>{
  const dir=t.direction,fb=FB_OPTS.indexOf(t.falseBreakout),pf=PERF_OPTS.indexOf(t.perfection);
  const [higher,intermediate]=tradeStackFrames(t);
  return [
    {text:higher+" impulse",pts:impPts(higherImp(t),dir),note:higherImp(t)||"not set"},
    {text:intermediate+" impulse",pts:impPts(intermediateImp(t),dir),note:intermediateImp(t)||"not set"},
    {text:intermediate+" price vs value",pts:pricePts(pvv(t),dir),note:pvv(t)||"not set"},
    {text:"False breakout",pts:fb>=0?fb:null,note:t.falseBreakout||"not set"},
    {text:"Perfection",pts:pf>=0?pf:null,note:t.perfection||"not set"},
  ];
};

/* Scores for the other strategies are MY drafts, not Elder's, and the titles say so. */
const QF_ROSS=[
  {text:"+1  STRUCTURE — Clean Rh pivot identified (rhType ≠ None)",auto:t=>t.rhType&&t.rhType!=="None"},
  {text:"+1  DIRECTION — Higher-timeframe bias clearly aligned (not Neutral)",auto:t=>t.htf&&t.htf!=="Neutral"},
  {text:"+1  RISK/WIDTH — Tight or Normal pivot width",auto:t=>t.pivotWidth!=="Wide"},
{text:"+1  RISK/REWARD — R:R ≥ 1:2 (calculated before entry)",auto:t=>+t.rr>=2},
{text:"+1  DISCIPLINE — Rules followed, calm state, no Red/Orange news",auto:discipline},
];
const QF_PULLBACK=[
  {text:"+1  SCREEN 1 — Higher-timeframe MACD-Histogram slope & 13-period EMA agree with direction",auto:t=>screen1Aligned(t)&&t.tripleScreen==="3"},
  {text:"+1  IMPULSE — neither higher nor intermediate impulse vetoes this direction",auto:t=>!elderBlocked(t)},
  {text:"+1  VALUE — price is inside the value zone",auto:t=>pvv(t)==="In value zone"},
  {text:"+1  RISK/REWARD — R:R ≥ 1:2 (calculated before entry)",auto:t=>+t.rr>=2},
  {text:"+1  DISCIPLINE — Rules followed, calm state, no Red/Orange news",auto:discipline},
];
const QF_FADE=[
  {text:"+1  EXTREME — price well away from value (below for longs, above for shorts)",auto:t=>t.direction==="Long"?pvv(t)==="Below value":pvv(t)==="Above value"},
  {text:"+1  DIVERGENCE — all mandatory divergence tests pass",auto:t=>divCheck(t).valid},
  {text:"+1  IMPULSE — neither higher nor intermediate impulse vetoes this direction",auto:t=>!elderBlocked(t)},
  {text:"+1  RISK/REWARD — R:R ≥ 1:2 with the target at value",auto:t=>+t.rr>=2},
{text:"+1  DISCIPLINE — Rules followed, calm state, no Red/Orange news",auto:discipline},
];
/* Hybrid = both systems' gates must hold. Ross hooks need a trend, so Hybrid is a
 *   continuation trade and uses the in-value-zone test. */
const QF_HYBRID=[
  {text:"+1  STRUCTURE — Rh/1-2-3 valid AND higher-timeframe EMA/MACD aligned",auto:t=>(t.rhType&&t.rhType!=="None")&&screen1Aligned(t)&&t.tripleScreen==="3"},
  {text:"+1  ENTRY ZONE — Tight/Normal pivot AND inside Elder's value zone",auto:t=>t.pivotWidth!=="Wide"&&pvv(t)==="In value zone"},
  {text:"+1  MOMENTUM/DIRECTION — Higher-timeframe bias aligned AND no impulse veto",auto:t=>t.htf&&t.htf!=="Neutral"&&!elderBlocked(t)},
  {text:"+1  RISK/REWARD — R:R ≥ 1:2 (calculated before entry)",auto:t=>+t.rr>=2},
  {text:"+1  DISCIPLINE — Rules followed, calm state, no Red/Orange news",auto:discipline},
];

/* In a range Elder drops trend-following tools (EMAs, MACD lines, the Directional system) because
 *   they whipsaw there, and relies on oscillators (Ch. 19, 24, 25). This draft score therefore leaves
 *   out the EMA-based value zone and asks only oscillator and range-edge questions.
 *   The impulse veto still applies; it is a separate hard block, not a score item. The range-edge
 *   test borrows Ross's inner envelope (0.146 of the range height) as the measure, which is my choice. */
const QF_ELDER_RANGE=[
  {text:"+1  OSCILLATOR — at an extreme in the trade's direction (oversold for longs, overbought for shorts)",auto:t=>t.direction==="Long"?t.oscExtreme==="Oversold":t.oscExtreme==="Overbought"},
  {text:"+1  DIVERGENCE — all mandatory divergence tests pass",auto:t=>divCheck(t).valid},
  {text:"+1  RANGE EDGE — entry inside the inner envelope at the edge being faded",auto:t=>{const r=rangeCalc(t),e=num(t.entry);if(!r||isNaN(e))return false;return t.direction==="Long"?e<=r.innerLow:e>=r.innerHigh;}},
  {text:"+1  RISK/REWARD — R:R ≥ 1:2 with the target at the middle of the range",auto:t=>+t.rr>=2},
{text:"+1  DISCIPLINE — Rules followed, calm state, no Red/Orange news",auto:discipline},
];

/* One entry point for scoring. The veto and the score agree: a vetoed trade never passes,
 *   whatever its points. Elder's Apgar keeps its native 0-10 scale; nothing is rescaled. */
const scoreInfo=t=>{
  const sys=t.tradingSystem;
  const veto=sys!=="Joe Ross"&&elderBlocked(t);
  if(sys==="Elder"&&t.elderStrategy==="False breakout + divergence"){
    const rows=apgarRows(t);
    const score=rows.reduce((a,r)=>a+(r.pts||0),0);
    const hasZero=rows.some(r=>r.pts===0),incomplete=rows.some(r=>r.pts===null);
    const pass=score>=7&&!hasZero&&!incomplete&&!veto;
    return {kind:"apgar",title:"ELDER'S TRADE APGAR — published scoring, false breakout + divergence",score,max:10,
      items:rows.map(r=>({text:r.text+": "+r.note,pts:r.pts,max:2})),pass,veto,hasZero,incomplete,
      label:veto?"VETOED — the impulse system forbids this direction":incomplete?"INCOMPLETE — answer every row":hasZero?"FAIL — a zero rejects the trade":score<7?"FAIL — below 7":"PASS — 7 or more and no zero"};
  }
  let list,title;
  if(sys==="Hybrid"){list=QF_HYBRID;title="HYBRID SCORE — own design, out of 5";}
  else if(sys==="Elder"){
    const inRange=t.marketState==="Range / congestion";
    if(inRange&&t.elderStrategy!=="Pullback to value"){list=QF_ELDER_RANGE;title="ELDER RANGE SCORE — oscillators only, my draft, not Elder's, out of 5";}
    else if(t.elderStrategy==="Fade an extreme"){list=QF_FADE;title="FADE-AN-EXTREME SCORE — my draft, not Elder's, out of 5";}
    else{list=QF_PULLBACK;title=(t.elderStrategy==="Pullback to value"?"PULLBACK-TO-VALUE SCORE":"ELDER SCORE (no strategy chosen, scored as a pullback)")+" — my draft, not Elder's, out of 5";}
  }else{list=QF_ROSS;title="JOE ROSS SCORE — own design, out of 5";}
  const items=list.map(q=>({text:q.text,pts:q.auto(t)?1:0,max:1}));
  const score=items.reduce((a,i)=>a+i.pts,0);
  return {kind:"draft",title,score,max:5,items,pass:score>=4&&!veto,veto,hasZero:false,incomplete:false,
    label:veto?"VETOED — the impulse system forbids this direction":score===5?"EXCELLENT — FULL SIZE":score===4?"GOOD — STANDARD SIZE":score===3?"MARGINAL — HALF SIZE OR SKIP":score===2?"WEAK — SKIP":"INVALID — DO NOT TRADE"};
};
const scoreTone=i=>i.pass?"#58c99a":(i.veto||i.hasZero)?"#ed7070":(i.score/i.max>=0.6?"#efbb62":"#ed7070");
const autoQ=t=>scoreInfo(t).score;

/* Ross sorts congestion by bar count: ledge 3-10, "no-man's land" 11-21, trading range 21+
 *   (Trading By The Book, pp. 223, 229-251). Envelope: breakout is a close beyond the range
 *   by 0.236 (or 0.146) of its height; the inner envelope sits 0.146 inside each edge; the
 *   first target for a trade inside the range is the middle. */
const rangeClass=bars=>{
  const b=num(bars);if(isNaN(b))return "";
  if(b<3)return "Too short to count";
  if(b<=10)return "Ledge (3-10 bars)";
  if(b<21)return "No-man's land (11-21 bars)";
  return "Trading range (21+ bars)";
};
const rangeCalc=t=>{
  const hi=num(t.rangeHigh),lo=num(t.rangeLow);
  if(isNaN(hi)||isNaN(lo)||hi<=lo)return null;
  const h=hi-lo,k=isNaN(num(t.rangeEnvelope))?0.236:num(t.rangeEnvelope);
  return {height:h,k,breakUp:hi+h*k,breakDown:lo-h*k,innerLow:lo+h*0.146,innerHigh:hi-h*0.146,mid:(hi+lo)/2,ledgeUp:hi+h,ledgeDown:lo-h};
};
/* Checks that depend on market state. Ross: hooks occur only in trends, a 1-2-3 inside a
 *   range only after 21-29 bars, no oscillators inside congestion. Elder: pullback to value is
 *   a trend strategy; he says oscillators work in ranges, which conflicts with Ross. */
const marketWarnings=t=>{
  const w=[],range=t.marketState==="Range / congestion",bars=num(t.congestionBars);
  const ross=t.tradingSystem!=="Elder",elder=t.tradingSystem!=="Joe Ross";
  const rh=t.rhType||"";
  if(range&&ross&&rh.startsWith("Ross Hook"))w.push("Ross: hooks occur only in trending markets — a hook in a range isn't a valid hook.");
  if(range&&ross&&rh.startsWith("1-2-3")&&!isNaN(bars)&&bars<21)w.push(`Ross takes a 1-2-3 inside a range only after 21-29 bars; this one has ${bars}.`);
  if(range&&ross&&rh.startsWith("Ledge")&&!isNaN(bars)&&bars>10)w.push(`A ledge is 3-10 bars and Ross stops treating it as one past 10 (this has ${bars}).`);
  if(range&&elder&&t.elderStrategy==="Pullback to value")w.push("Elder frames pullback-to-value as a strategy for a powerful trend, not a range.");
  if(range&&ross&&t.oscUsed==="Yes")w.push("Ross avoids oscillators inside congestion, while Elder says they work in ranges — note which rule you followed.");
  if(range&&elder&&t.elderStrategy!=="Pullback to value"){
    if(!t.oscExtreme||t.oscExtreme==="Neither")w.push("Elder relies on oscillators in a range, but no oscillator extreme is recorded.");
    else if((t.direction==="Long"&&t.oscExtreme==="Overbought")||(t.direction==="Short"&&t.oscExtreme==="Oversold"))w.push(`The oscillator is ${t.oscExtreme.toLowerCase()}, which is against a ${t.direction.toLowerCase()}.`);
    if(t.oscUsed==="No")w.push("You marked no oscillator on this range trade, but Elder's range method is oscillator-based.");
  }
  if(range&&t.tradingSystem==="Hybrid")w.push("In a range Ross avoids oscillators and Elder relies only on them, so both can't be mandatory. This isn't a true Hybrid trade — log it under the system whose rule you actually followed.");
  if(elder&&t.elderStrategy==="Pullback to value"){
    if((t.marketState==="Trend up"&&t.direction==="Short")||(t.marketState==="Trend down"&&t.direction==="Long"))w.push("Pullback-to-value goes with the trend, but this trade is against the trend you marked.");
    if(pvv(t)&&pvv(t)!=="In value zone")w.push("Pullback-to-value entry, but price isn't inside the value zone.");
  }
  return w;
};
const stratShort=x=>x==="False breakout + divergence"?"FB+DIV":x==="Pullback to value"?"PULLBACK":x==="Fade an extreme"?"FADE":"";
const elderSetupLabel=t=>stratShort(t.elderStrategy)||impColor(intermediateImp(t))||"--";
/* ELDER-LOGIC-END */

/* WATCH-LOGIC-START
 *   The watchlist applies the Triple Screen entry rules to each pair. Sources: Elder, Ch. 26 and 39
 *   (weekly tide, daily Stochastic, "don't buy when overbought / don't sell short when oversold"),
 *   Ch. 40 (impulse veto on EITHER timeframe), Ch. 49 (2% rule), Ch. 38 (reward at least twice the risk). */
const RISK_PCT=2;
const wholeUnits=u=>Math.floor(+(+u).toFixed(6));
const WATCH_SIDES=["Long only","Short only","Stand aside"];
const WATCH_TIMEFRAME_SETS=["Weekly / Daily / 4hr","Daily / 4hr / 1hr","4hr / 1hr / 15min"];
const watchFrames=r=>(r.timeframeSet||WATCH_TIMEFRAME_SETS[0]).split(" / ");
const stackFrames=stack=>(WATCH_TIMEFRAME_SETS.includes(stack)?stack:WATCH_TIMEFRAME_SETS[1]).split(" / ");
const stackForEntryTf=tf=>tf==="M15"?WATCH_TIMEFRAME_SETS[2]:tf==="H4"||tf==="Daily"?WATCH_TIMEFRAME_SETS[0]:WATCH_TIMEFRAME_SETS[1];
const stackEntryTf=stack=>({"4hr":"H4","1hr":"H1","15min":"M15"}[stackFrames(stack)[2]]||"H1");
const watchCheckCadence=stack=>{const frame=stackFrames(stack)[1];return frame==="Daily"?{label:"NEXT DAILY OPEN",interval:"daily candle at 03:00"}:frame==="4hr"?{label:"NEXT 4HR OPEN",interval:"next 4-hour candle from the 03:00 anchor"}:{label:"NEXT 1HR OPEN",interval:"next hourly candle"};};
const defaultWatchCheck=(stack,from=new Date())=>{
  const frame=stackFrames(stack)[1];let next=new Date(from);
  if(frame==="Daily"){
    next.setHours(3,0,0,0);
    if(next<=from)next.setDate(next.getDate()+1);
  }else if(frame==="4hr"){
    const anchor=new Date(from);anchor.setHours(3,0,0,0);
    if(from<anchor)next=anchor;
    else{const steps=Math.floor((from-anchor)/(4*60*60*1000))+1;next=new Date(anchor);next.setHours(3+steps*4,0,0,0);}
  }else{
    next.setMinutes(0,0,0);
    if(next<=from)next.setHours(next.getHours()+1);
  }
  return new Date(next.getTime()-next.getTimezoneOffset()*60000).toISOString().slice(0,16);
};
const formatWatchCheck=value=>{if(!value)return"";const raw=String(value),date=new Date(raw.length===10?raw+"T00:00":raw);return Number.isNaN(date.getTime())?"":new Intl.DateTimeFormat(undefined,{weekday:"short",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(date);};
const WATCH_IMP=["Green","Blue","Red"];
const WATCH_STOCH=["Below lower line","Inside lines","Above upper line"];
const WATCH_STATUS=["Waiting","Armed","Triggered","Dead"];
const watchDir=r=>r.side==="Long only"?"Long":r.side==="Short only"?"Short":"";
/* What the rules say about this pair right now, ignoring the status you typed. */
const watchCheck=r=>{
  const dir=watchDir(r);
  const [trendTf,signalTf]=watchFrames(r);
  if(!dir)return {state:"STAND ASIDE",tone:"#888888",reasons:[`No allowed side: the ${trendTf} trend is flat or the screens disagree.`]};
  const bad=dir==="Long"?"Red":"Green",veto=[];
  if(r.wImp===bad)veto.push(watchFrames(r)[0]+" impulse is "+bad);
  if(r.dImp===bad)veto.push(watchFrames(r)[1]+" impulse is "+bad);
  if(veto.length)return {state:"VETOED",tone:"#ed7070",reasons:[(dir==="Long"?"Buying":"Shorting")+" is forbidden: "+veto.join(" and ")+"."]};
  const wrong=dir==="Long"?"Above upper line":"Below lower line",right=dir==="Long"?"Below lower line":"Above upper line";
  if(r.stoch===wrong)return {state:"WRONG SIDE",tone:"#ed7070",reasons:[dir==="Long"?"Stochastic is overbought: don't buy.":"Stochastic is oversold: don't short."]};
  if(r.stoch===right)return {state:"ARMED",tone:"#58c99a",reasons:[`The ${trendTf} allows it and the ${signalTf} Stochastic is beyond its line in the right direction.`]};
  return {state:"WAITING",tone:"#efbb62",reasons:[`Side allowed; waiting for the ${signalTf} Stochastic to reach its line.`]};
};
/* Reward-to-risk and sanity checks on the written plan. */
const watchPlan=r=>{
  const dir=watchDir(r),t=num(r.trigger),st=num(r.stop),g=num(r.target),w=[];
  if(!dir||isNaN(t)||isNaN(st)||isNaN(g))return {rr:null,warnings:w};
  if(dir==="Long"&&!(st<t&&g>t))w.push("For a long, the stop must be below the trigger and the target above it.");
  if(dir==="Short"&&!(st>t&&g<t))w.push("For a short, the stop must be above the trigger and the target below it.");
  const risk=Math.abs(t-st),reward=Math.abs(g-t),rr=risk>0?reward/risk:null;
  if(rr!==null&&rr<2)w.push("R:R is "+rr.toFixed(2)+"x, below the 1:2 minimum.");
  return {rr,warnings:w};
};
/* Units that keep the loss at the stop to 2% of equity. Same pip maths as the Sizer; before the spread. */
const watchSize=(r,equity)=>{
  const t=num(r.trigger),st=num(r.stop),eq=+equity;
  if(!(eq>0)||isNaN(t)||isNaN(st)||t===st)return null;
  const riskUsd=eq*RISK_PCT/100,clean=(r.pair||"").toUpperCase().replace(/[^A-Z]/g,"");
  if(clean.length!==6)return {riskUsd,units:null,note:"Auto sizing needs a 6-letter FX pair."};
  const base=clean.slice(0,3),quote=clean.slice(3),pipSize=quote==="JPY"?0.01:0.0001;
  const pipUsd=quote==="USD"?pipSize:base==="USD"?pipSize/t:null;
  if(pipUsd===null)return {riskUsd,units:null,note:"Cross pair: use the Sizer with a USD rate."};
  const stopPips=Math.abs(t-st)/pipSize;
  return {riskUsd,units:riskUsd/(stopPips*pipUsd),stopPips,note:""};
};
/* Pre-fills the trade form from a watchlist row. */
const watchDraft=(r,units)=>{
  const dir=watchDir(r),imp={Green:"Green",Red:"Red",Blue:"Blue (other)"};
  const frames=watchFrames(r),entryTf=stackEntryTf(frames.join(" / "));
  return {pair:r.pair,direction:dir||"Long",tradingSystem:"Elder",timeframe:entryTf,watchTimeframes:frames.join(" / "),
    weeklyImpulse:imp[r.wImp]||"",dailyImpulse:imp[r.dImp]||"",
    htf:dir==="Short"?"Bearish":"Bullish",
    entry:r.trigger||"",sl:r.stop||"",tp:r.target||"",
    oscType:"Stochastic",oscExtreme:r.stoch==="Below lower line"?"Oversold":r.stoch==="Above upper line"?"Overbought":r.stoch==="Inside lines"?"Neither":"",
    positionSize:units&&wholeUnits(units)>=1?String(wholeUnits(units)):"",tags:"#watchlist",notes:r.notes||"",fromWatchlist:true};
};
/* WATCH-LOGIC-END */

const CHECKS_ROSS=[
  {id:"c1",sec:"STRUCTURE",text:"Ross Hook clearly identified"},
{id:"c2",sec:"STRUCTURE",text:"1-2-3 / Ledge / Congestion preceded Rh"},
{id:"c3",sec:"STRUCTURE",text:"Entry type decided: Standard or TTE?"},
{id:"c4",sec:"STRUCTURE",text:"Stop at Rh pivot — not arbitrary"},
{id:"c5",sec:"STRUCTURE",text:"No major S/R blocking the trade"},
{id:"c13",sec:"TRIPLE SCREEN",text:"HTF (4H/Daily) trend aligns"},
{id:"c15",sec:"TRIPLE SCREEN",text:"Lower TF entry confirmed"},
{id:"c16",sec:"RISK",text:"R:R ≥ 1:2 (especially Wide pivot)"},
{id:"c17",sec:"RISK",text:"Position size ≤ 2% risk"},
{id:"c18",sec:"RISK",text:"No major news within 30 min"},
{id:"c19",sec:"PSYCHOLOGY",text:"Readiness score ≥ 6"},
{id:"c20",sec:"PSYCHOLOGY",text:"Trading because the setup exists — not boredom, FOMO, or recovering losses"},
];
const CHECKS_ELDER=[
  {id:"e1",sec:"SCREEN 1 — HIGHER TIMEFRAME",text:"Higher-timeframe trend/MACD-Histogram direction identified"},
{id:"e2",sec:"SCREEN 2 — INTERMEDIATE TIMEFRAME",text:"Intermediate oscillator (Stochastic/RSI) pulls against higher-timeframe trend"},
{id:"e3",sec:"SCREEN 2 — INTERMEDIATE TIMEFRAME",text:"Not trading against the higher-timeframe trend"},
{id:"e4",sec:"SCREEN 3 — ENTRY",text:"Buy stop above the previous entry-timeframe bar high for a long, or sell stop below its low for a short"},
{id:"e5",sec:"IMPULSE SYSTEM",text:"Neither the higher nor intermediate impulse vetoes this direction"},
{id:"e6",sec:"VALUE ZONE",text:"Price vs value fits the strategy (inside the zone for pullbacks; away from it for reversals)"},
{id:"e7",sec:"EXIT PLAN",text:"If a divergence is the trigger, the mandatory tests pass (including the zero-line crossing)"},
{id:"e16",sec:"RISK",text:"R:R ≥ 1:2"},
{id:"e17",sec:"RISK",text:"Position size ≤ 2% risk (2% Rule)"},
{id:"e18",sec:"RISK",text:"No major news within 30 min"},
{id:"e19",sec:"PSYCHOLOGY",text:"Readiness score ≥ 6"},
{id:"e20",sec:"PSYCHOLOGY",text:"Trading because the setup exists — not boredom, FOMO, or recovering losses"},
];

const BLANK={date:today(),closedDate:"",pair:"",session:"London",timeframe:"H1",watchTimeframes:WATCH_TIMEFRAME_SETS[1],direction:"Long",
  tradingSystem:"Joe Ross",
  entryThesis:"",wouldTakeRossAlone:"",wouldTakeElderAlone:"",
  rhType:"Ross Hook Long",entryType:"Standard Breakout",pivotWidth:"Normal",attempt:"1st",
  point1:"",point2:"",point3:"",hookPrice:"",
  macdSlope:"Flat",ema13:"Flat",forceIndex:"Below 0",oscType:"Stochastic",oscReading:"",oscExtreme:"",pullback:"No",
  elderStrategy:"",weeklyImpulse:"",dailyImpulse:"",priceVsValue:"",falseBreakout:"",perfection:"",
  fbLevel:"",fbExtreme:"",closedInside:"",
  divIndicator:"MACD-Histogram",divP1:"",divP2:"",divH1:"",divH2:"",divZeroCross:"",divBars:"",
  marketState:"",congestionBars:"",rangeHigh:"",rangeLow:"",rangeEnvelope:"0.236",oscUsed:"",
  entryQualityMax:"5",impulseVeto:"",
  htf:"Bullish",tripleScreen:"2",entryQuality:"3",volatility:"Normal",newsImpact:"None",rules:"Yes",
  positionSize:"",
  entry:"",sl:"",tp:"",exitPrice:"",exitReason:"",stopHandling:"",result:"",pnl:"",rr:"",overnightFin:"",lifeIndexTotal:"",
  readiness:"",readinessNote:"",emoPre:"Calm",emoPost:"Neutral",tags:"",chartHigher:"",chartIntermediate:"",chartEntry:"",chartExit:"",chartWeekly:"",chartDaily:"",chartUrl:"",chartPost:"",notes:""};
  const tradeFormFromRecord=t=>{
    const stack=WATCH_TIMEFRAME_SETS.includes(t.watchTimeframes)?t.watchTimeframes:stackForEntryTf(t.timeframe);
    return {...BLANK,...t,watchTimeframes:stack,timeframe:t.timeframe||stackEntryTf(stack),
      chartHigher:t.chartHigher||t.chartWeekly||"",chartIntermediate:t.chartIntermediate||t.chartDaily||"",
      chartEntry:t.chartEntry||t.chartUrl||"",chartExit:t.chartExit||t.chartPost||"",
      chartWeekly:"",chartDaily:"",chartUrl:"",chartPost:""};
  };

  const CSS=[
    "*{box-sizing:border-box;margin:0;padding:0}body{background:#000;color:#f2a447;font-family:'Courier New',monospace}",
"::-webkit-scrollbar{width:4px}::-webkit-scrollbar-thumb{background:#333}",
"input,select,textarea{background:#0a0a0a;border:1px solid #333;color:#f2a447;padding:4px 7px;font-family:inherit;font-size:11px;outline:none;width:100%}",
"input:focus,select:focus,textarea:focus{border-color:#f2a447}select option{background:#0a0a0a}textarea{resize:vertical;min-height:40px}button{cursor:pointer;font-family:inherit}",
".btn{padding:3px 10px;border:1px solid #333;background:#0a0a0a;color:#888;font-size:11px;letter-spacing:1px}.btn:hover{border-color:#f2a447;color:#f2a447}",
".bp{background:#f2a447!important;color:#000!important;border-color:#f2a447!important;font-weight:bold}.bd{color:#ed7070!important;border:none!important;background:transparent!important}",
".panel{background:#0a0a0a;border:1px solid #222;padding:10px 12px;margin-bottom:1px}.ph{font-size:9px;letter-spacing:3px;color:#f2a447;border-bottom:1px solid #222;padding-bottom:5px;margin-bottom:10px}",
".sec{font-size:9px;letter-spacing:2px;color:#555;border-left:2px solid #f2a447;padding-left:6px;margin:10px 0 6px}.fl{font-size:9px;letter-spacing:1px;color:#555;display:block;margin-bottom:2px}",
".frow{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin-bottom:8px}",
".kgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(105px,1fr));gap:1px;background:#111}",
".kpi{background:#0a0a0a;padding:8px 10px}.kl{font-size:8px;letter-spacing:2px;color:#555}.kv{font-size:16px;font-weight:bold}",
".knav{display:flex;gap:3px;padding:5px 12px;background:#000;border-bottom:1px solid #111;position:sticky;top:0;z-index:100;flex-wrap:wrap}",
".kb{display:inline-flex;flex-direction:column;align-items:center;gap:1px;padding:3px 8px;border:1px solid #1a1a1a;background:#050505;color:#444;min-width:34px;cursor:pointer;font-family:inherit;transition:all .15s}",
".kb:hover{border-color:#666;color:#888}.kb.on{border-color:#f2a447;color:#f2a447;background:#0d0600}",
".kb-k{font-size:12px;font-weight:bold;line-height:1}.kb-l{font-size:7px;letter-spacing:1px;line-height:1;text-transform:uppercase}",
"table{width:100%;border-collapse:collapse;font-size:11px}th{padding:4px 8px;text-align:left;font-size:9px;letter-spacing:2px;color:#555;border-bottom:1px solid #1a1a1a;white-space:nowrap}",
"td{padding:3px 8px;border-bottom:1px solid #0f0f0f;white-space:nowrap}tr:hover td{background:#0f0f0f}",
".win{color:#58c99a}.loss{color:#ed7070}.be{color:#888}.long{color:#f2a447}.short{color:#6db6e8}",
".chip{display:inline-block;padding:1px 6px;font-size:9px;letter-spacing:1px;font-weight:bold}",
".g2{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:#111}.g3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:1px;background:#111}",
".esel{padding:2px 8px;border:1px solid #222;background:transparent;color:#555;font-size:10px}.esel:hover{border-color:#555;color:#888}.esel.on{border-color:#f2a447;color:#f2a447;background:#110800}",
".tabrow{display:flex;border-bottom:1px solid #222;margin-bottom:10px;flex-wrap:wrap}.tb{background:transparent;border:none;border-bottom:2px solid transparent;padding:5px 12px;font-size:9px;color:#444}.tb:hover{color:#888}.tb.on{color:#f2a447;border-bottom-color:#f2a447}",
".toast{position:fixed;bottom:12px;right:12px;background:#000;border:1px solid #f2a447;color:#f2a447;padding:6px 12px;font-size:10px;letter-spacing:2px;z-index:9999}",
".ai-out{white-space:pre-wrap;font-size:11px;line-height:1.7;color:#ccc;padding:12px;background:#050505;border:1px solid #1a1a1a;min-height:80px}",
"input[type=range]{padding:0;height:16px;accent-color:#f2a447}",
".mhead{display:flex;align-items:center;gap:8px;padding:6px 8px;background:#0e0e0e;border:1px solid #1e1e1e;cursor:pointer;margin-bottom:1px}.mhead:hover{border-color:#333}",
".mcaret{width:10px;color:#555;font-size:10px}",
"/* Visual refresh: dark slate surfaces, restrained amber accents, readable type and spacing */",
":root{color-scheme:dark;--bg:#0b0f14;--surface:#111820;--surface-raised:#151f29;--border:#26323e;--text:#e6ebf0;--muted:#9aa7b4;--accent:#f2a447;--good:#58c99a;--bad:#ed7070;--info:#6db6e8}",
"body{background:var(--bg)!important;color:var(--text)!important;font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif!important;font-size:14px;line-height:1.45}",
"::-webkit-scrollbar{width:8px;height:8px}::-webkit-scrollbar-thumb{background:#34414e;border-radius:8px}::-webkit-scrollbar-track{background:#10151b}",
"input,select,textarea{background:#0e141b;border:1px solid #34414e;color:#e6ebf0;padding:8px 10px;font-family:inherit;font-size:13px;border-radius:5px;transition:border-color .15s,box-shadow .15s}",
"input:focus,select:focus,textarea:focus{border-color:var(--accent);box-shadow:0 0 0 2px rgba(242,164,71,.15);outline:none}input::placeholder,textarea::placeholder{color:#71808e}select option{background:#111820;color:#e6ebf0}",
"button{font-family:inherit;transition:color .15s,border-color .15s,background-color .15s,transform .15s}button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}",
".btn{padding:7px 12px;border:1px solid #34414e;background:#151e27;color:#c2ccd5;font-size:12px;letter-spacing:.2px;border-radius:5px}.btn:hover{border-color:var(--accent);color:#ffd39a;background:#1b2631}",
".bp{background:var(--accent)!important;color:#17120a!important;border-color:var(--accent)!important;font-weight:700;border-radius:5px}.bp:hover{background:#ffc16d!important;border-color:#ffc16d!important}.bd{color:var(--bad)!important}",
".panel{background:var(--surface);border:1px solid var(--border);padding:16px;margin:0 0 8px!important;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,.12)}.ph{font-size:11px;letter-spacing:1.4px;color:var(--accent);border-bottom:1px solid var(--border);padding-bottom:8px;margin-bottom:14px;font-weight:700}",
".sec{font-size:10px;letter-spacing:1.3px;color:#aab5bf;border-left:3px solid var(--accent);padding:3px 0 3px 9px;margin:16px 0 9px;font-weight:700}.fl{font-size:10px;letter-spacing:.6px;color:#9aa7b4;display:block;margin-bottom:5px;font-weight:650}",
".frow{gap:10px;margin-bottom:10px}.kgrid{gap:8px!important;background:transparent!important;margin-bottom:8px}.kpi{background:var(--surface-raised);padding:12px 14px;border:1px solid var(--border);border-radius:7px}.kl{font-size:10px;letter-spacing:1px;color:#a3afba}.kv{font-size:19px;font-weight:700;margin-top:3px}",
".g2,.g3{gap:8px!important;background:transparent!important}.knav{gap:5px;padding:8px 16px;background:#10161d;border-bottom:1px solid var(--border);box-shadow:0 3px 12px rgba(0,0,0,.18)}",
".kb{gap:3px;padding:6px 10px;border:1px solid transparent;background:transparent;color:#9aa7b4;min-width:54px;border-radius:6px}.kb:hover{border-color:#394754;color:#f0f3f6;background:#17212b}.kb.on{border-color:#6c4b27;color:#ffd39a;background:#2b2117}",
".kb-k{font-size:13px}.kb-l{font-size:9px;letter-spacing:.7px}.tabrow{border-bottom:1px solid var(--border);margin-bottom:12px;gap:4px}.tb{padding:9px 13px;font-size:11px;letter-spacing:.35px;color:#9aa7b4;border-radius:5px 5px 0 0}.tb:hover{color:#f2f5f7;background:#151e27}.tb.on{color:#ffd39a;border-bottom-color:var(--accent);background:#171e25}",
"table{font-size:12px;color:#dce3e9}th{padding:9px 10px;font-size:10px;letter-spacing:.8px;color:#a4b0bc;border-bottom:1px solid #34414e;background:#141d26}td{padding:8px 10px;border-bottom:1px solid #202b35;white-space:nowrap}tbody tr:nth-child(even) td{background:rgba(255,255,255,.018)}tr:hover td{background:#1a2631}",
".win{color:var(--good)}.loss{color:var(--bad)}.be{color:#a9b2bb}.long{color:#f2a447}.short{color:var(--info)}.chip{padding:3px 8px;font-size:10px;letter-spacing:.3px;border-radius:999px}",
".esel{padding:5px 9px;border:1px solid #34414e;background:#111820;color:#aeb9c3;font-size:11px;border-radius:5px}.esel:hover{border-color:#647280;color:#e6ebf0}.esel.on{border-color:var(--accent);color:#ffd39a;background:#2b2117}",
".toast{bottom:18px;right:18px;background:#151e27;border:1px solid var(--accent);color:#ffd39a;padding:10px 16px;font-size:12px;letter-spacing:.4px;border-radius:7px;box-shadow:0 8px 24px rgba(0,0,0,.3)}.ai-out{font-size:13px;color:#d8e0e7;padding:16px;background:#0e141b;border:1px solid var(--border);border-radius:7px}",
"input[type=range]{accent-color:var(--accent)}.mhead{gap:10px;padding:10px 12px;background:#151e27;border:1px solid var(--border);border-radius:6px;margin-bottom:4px}.mhead:hover{border-color:#526170}.mcaret{color:#a3afba}",
"@media(max-width:700px){.li-domain-grid{grid-template-columns:1fr!important}.li-score-grid{grid-template-columns:1fr 1fr!important}.g2,.g3{grid-template-columns:1fr!important}.kgrid{grid-template-columns:repeat(auto-fit,minmax(125px,1fr))!important}.knav{padding:7px 8px;gap:3px}.kb{min-width:48px;padding:6px}.kb-k{font-size:12px}.kb-l{font-size:8px}.panel{padding:12px}.tabrow{overflow-x:auto;flex-wrap:nowrap}.tb{white-space:nowrap;padding:8px 10px}.frow{grid-template-columns:repeat(auto-fill,minmax(120px,1fr))}}",
  ].join("");

  function Kpi({l,v,c}){return(<div className="kpi"><div className="kl">{l}</div><div className="kv" style={{color:c}}>{v}</div></div>);}
  function GoalBar({label,cur,tgt,unit}){
    const pct=tgt>0?Math.max(0,Math.min(100,cur/tgt*100)):0,c=pct>=100?"#58c99a":pct>=70?"#efbb62":"#f2a447";
    return(<div style={{marginBottom:10}}><div style={{display:"flex",justifyContent:"space-between",fontSize:10,color:"#9aa7b4",marginBottom:2}}><span>{label}</span><span style={{color:c}}>{parseFloat(cur).toFixed(1)}{unit} / {tgt}{unit}</span></div><div style={{height:4,background:"#111"}}><div style={{width:pct+"%",height:4,background:c,transition:"width .3s"}}/></div></div>);
  }
  /* Chart attachment — lets the user either paste an external link (TradingView,
   *   etc.) or upload a screenshot straight from their device to Supabase Storage
   *   (bucket "trade-screenshots", see supabase/schema.sql). Either path ends up
   *   as a plain URL string in the same form field, so nothing downstream needs
   *   to know which source it came from. */
  function ChartField({label,value,onChange,placeholder}){
    const [busy,setBusy]=useState(false);
    const [err,setErr]=useState("");
    const inputId="cf-"+label.replace(/\W+/g,"-");
    const isImage=/\.(png|jpe?g|gif|webp)(\?|$)/i.test(value||"");

    const upload=async e=>{
      const file=e.target.files[0];
      if(!file)return;
      setErr("");setBusy(true);
      try{
        const {data:{user}}=await supabase.auth.getUser();
        if(!user)throw new Error("Not signed in");
        const path=`${user.id}/${Date.now()}_${file.name.replace(/\s+/g,"_")}`;
        const {error:upErr}=await supabase.storage.from("trade-screenshots").upload(path,file,{upsert:false});
        if(upErr)throw upErr;
        const {data}=supabase.storage.from("trade-screenshots").getPublicUrl(path);
        onChange(data.publicUrl);
      }catch(e2){
        setErr(e2.message||"Upload failed");
      }finally{
        setBusy(false);
        e.target.value="";
      }
    };

    return(
      <div>
      <label className="fl">{label}</label>
      <div style={{display:"flex",gap:4}}>
      <input value={value||""} onChange={e=>onChange(e.target.value)} placeholder={placeholder} style={{flex:1}}/>
      <label htmlFor={inputId} className="btn" style={{cursor:"pointer",whiteSpace:"nowrap",display:"flex",alignItems:"center"}}>
      {busy?"…":"UPLOAD"}
      <input id={inputId} type="file" accept="image/*" style={{display:"none"}} onChange={upload} disabled={busy}/>
      </label>
      {value&&<button type="button" className="btn bd" onClick={()=>onChange("")}>X</button>}
      </div>
      {err&&<div style={{fontSize:10,color:"#ed7070",marginTop:3}}>{err}</div>}
      {isImage&&<img src={value} alt={label} style={{marginTop:6,maxWidth:160,maxHeight:90,border:"1px solid #222",display:"block"}}/>}
      </div>
    );
  }

  function Badge({type}){
    if(!type)return null;
    const isTTE=type.includes("TTE"),isPull=type.includes("Pull");
    return(<span className="chip" style={{background:isTTE?"#001830":isPull?"#0a0a00":"#180800",border:"1px solid "+(isTTE?"#6db6e8":isPull?"#888800":"#f2a447"),color:isTTE?"#6db6e8":isPull?"#aaaa00":"#f2a447"}}>{isTTE?"TTE":isPull?"PULL":"BRK"}</span>);
  }
  function SysBadge({sys}){
    const col=sys==="Elder"?"#6db6e8":sys==="Hybrid"?"#cc66ff":"#f2a447";
    const bg=sys==="Elder"?"#001830":sys==="Hybrid"?"#1a0030":"#180800";
    return(<span className="chip" style={{background:bg,border:"1px solid "+col,color:col}}>{sys==="Elder"?"ELDER":sys==="Hybrid"?"HYBRID":"JOE ROSS"}</span>);
  }

  /* Trade performance curve. USD mode is realized trade P&L, independent of deposits. */
  function Sparkline({trades,deposits=[],mode:controlledMode,onModeChange}){
    const [maPer,setMaPer]=useState(10);
    const [localMode,setLocalMode]=useState("R");
    const mode=controlledMode||localMode,chooseMode=m=>onModeChange?onModeChange(m):setLocalMode(m);
    const tradePts=[...trades].sort((a,b)=>tradeStatDate(a).localeCompare(tradeStatDate(b)));
    let cum=0,peak=0;
    const pts=tradePts.map(t=>{cum+=mode==="USD"?netD(t):(+t.result||0);if(mode==="DD")peak=Math.max(peak,cum);return{date:tradeStatDate(t),v:mode==="DD"?cum-peak:cum};});
    if(!pts.length)return(<div style={{color:"#748291",fontSize:10,padding:20,textAlign:"center"}}>NO CLOSED TRADES IN THIS SCOPE</div>);
    const ma=pts.map((_,i)=>i<maPer-1?null:pts.slice(i-maPer+1,i+1).reduce((s,p)=>s+p.v,0)/maPer);
    const vals=pts.map(p=>p.v);
    const allV=[...vals,...ma.filter(v=>v!==null)];
    const W=440,H=88,p=6,rawMin=Math.min(...allV),rawMax=Math.max(...allV),mn=rawMin===rawMax?rawMin-1:rawMin,mx=rawMin===rawMax?rawMax+1:rawMax,rng=mx-mn||1;
    const sx=i=>pts.length===1?W/2:p+i/(pts.length-1)*(W-p*2),sy=v=>p+(mx-v)/rng*(H-p*2);
    const eq=vals.map((v,i)=>(i?"L":"M")+sx(i).toFixed(1)+","+sy(v).toFixed(1)).join(" ");
    const maPath=ma.reduce((acc,v,i)=>v===null?acc:acc+(acc===""?"M":"L")+sx(i).toFixed(1)+","+sy(v).toFixed(1),"");
    const unit=mode==="USD"?"$":"R",lc=vals[vals.length-1]>=0?"#58c99a":"#ed7070";
    const lastE=vals[vals.length-1],lastMA=ma[ma.length-1];
    const aboveMA=lastMA!==null&&lastE>lastMA;
    const prevMA=lastMA!==null?ma.slice(0,-1).filter(v=>v!==null):[];
    const maSlope=prevMA.length?lastMA-prevMA[prevMA.length-1]:0;
    const gap=lastMA!==null?(lastE-lastMA).toFixed(2):null;
    const crossIdx=lastMA!==null?(()=>{
      for(let i=pts.length-2;i>=0;i--){if(ma[i]===null)continue;const wasAbove=vals[i]>ma[i];if(wasAbove!==aboveMA)return pts.length-1-i;}return null;
    })():null;
    const firstDate=pts[0]?.date||"";
    const lastDate=pts[pts.length-1]?.date||"";
    const depMarkers=deposits.filter(d=>d.date>=firstDate&&d.date<=lastDate).map(d=>{
      let nearestIdx=0;for(let i=0;i<pts.length;i++){if(pts[i].date<=d.date)nearestIdx=i;}
      return{x:sx(nearestIdx),amount:d.amount,type:d.type,date:d.date};
    });
    const showValue=v=>mode==="USD"?fPnl(v):`${v>=0?"+":""}${v.toFixed(2)}R`;
    return(
      <div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:3}}>
      <div style={{display:"flex",gap:10,fontSize:10}}>
      <span style={{color:lc}}>■ {mode==="R"?"CUMULATIVE R":mode==="USD"?"NET TRADE P&L ($)":"DRAWDOWN FROM PEAK (R)"}</span>
      <span style={{color:"rgba(255,255,255,0.5)"}}>— MA({maPer})</span>
      {depMarkers.length>0&&<span style={{color:"#6db6e8"}}>│ CAPITAL EVENTS</span>}
      </div>
      <div style={{display:"flex",gap:3}}>
      {["R","USD","DD"].map(m=><button key={m} onClick={()=>chooseMode(m)} style={{padding:"1px 6px",border:"1px solid "+(mode===m?"#aaa":"#222"),background:"transparent",color:mode===m?"#fff":"#555",fontSize:10,cursor:"pointer",fontFamily:"monospace"}}>{m==="R"?"R":m==="USD"?"$ P&L":"DD"}</button>)}
      {[5,10,20].map(n=>(<button key={n} onClick={()=>setMaPer(n)} style={{padding:"1px 6px",border:"1px solid "+(maPer===n?"#aaa":"#222"),background:"transparent",color:maPer===n?"#fff":"#444",fontSize:10,cursor:"pointer",fontFamily:"monospace"}}>{n}</button>))}
      </div>
      </div>
      <svg width={W} height={H}>
      <defs><linearGradient id={`sg-${mode}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={lc} stopOpacity="0.15"/><stop offset="100%" stopColor={lc} stopOpacity="0"/></linearGradient></defs>
      {mn<=0&&mx>=0&&<line x1={p} y1={sy(0)} x2={W-p} y2={sy(0)} stroke="#43505c" strokeWidth="1" strokeDasharray="3,3"/>}
      <path d={eq+" L"+sx(pts.length-1)+","+H+" L"+sx(0)+","+H+" Z"} fill={`url(#sg-${mode})`}/>
      <path d={eq} fill="none" stroke={lc} strokeWidth="1.5"/>
      {maPath&&<path d={maPath} fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="1.2"/>}
      {depMarkers.map((d,i)=><g key={i}><line x1={d.x} y1={0} x2={d.x} y2={H} stroke={d.type==="Withdrawal"?"#cc4400":"#6db6e8"} strokeWidth="1" strokeDasharray="3,2" opacity="0.7"/><circle cx={d.x} cy={5} r="3" fill={d.type==="Withdrawal"?"#cc4400":"#6db6e8"}/></g>)}
      <circle cx={sx(pts.length-1)} cy={sy(lastE)} r="3" fill={lc}/>
      {lastMA!==null&&<circle cx={sx(pts.length-1)} cy={sy(lastMA)} r="2.5" fill="rgba(255,255,255,0.6)"/>}
      {lastMA!==null&&<line x1={sx(pts.length-1)} y1={Math.min(sy(lastE),sy(lastMA))} x2={sx(pts.length-1)} y2={Math.max(sy(lastE),sy(lastMA))} stroke={aboveMA?"#58c99a":"#ed7070"} strokeWidth="1" strokeDasharray="2,2"/>}
      </svg>
      <div style={{display:"flex",justifyContent:"space-between",fontSize:9,color:"#748291",marginTop:2}}><span>{firstDate}</span><span>N={pts.length} · LAST {showValue(lastE)}</span><span>{lastDate}</span></div>
      {lastMA!==null&&(
        <div style={{display:"flex",gap:14,marginTop:4,fontSize:10,flexWrap:"wrap"}}>
        <span style={{color:aboveMA?"#58c99a":"#ed7070",fontWeight:"bold"}}>{aboveMA?"▲ ABOVE MA":"▼ BELOW MA"}</span>
        <span style={{color:"#9aa7b4"}}>GAP <span style={{color:aboveMA?"#58c99a":"#ed7070"}}>{+gap>=0?"+":""}{gap}{unit}</span></span>
        <span style={{color:"#9aa7b4"}}>MA SLOPE <span style={{color:maSlope>0.05?"#58c99a":maSlope<-0.05?"#ed7070":"#888"}}>{maSlope>0.05?"↗ RISING":maSlope<-0.05?"↘ FALLING":"→ FLAT"}</span></span>
        {crossIdx!==null&&<span style={{color:"#9aa7b4"}}>LAST CROSS <span style={{color:"#f2a447"}}>{crossIdx}T AGO</span></span>}
        </div>
      )}
      </div>
    );
  }

  function HeatCell({label,arr}){
    const wr=arr.length?wRate(arr):null,rv=wr===null?13:Math.round(180*(1-wr)),gv=wr===null?13:Math.round(180*wr);
    return(<div style={{textAlign:"center"}}><div style={{fontSize:10,color:"#9aa7b4",marginBottom:3}}>{label}</div><div style={{height:68,background:`rgb(${rv},${gv},0)`,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center"}}><div style={{fontSize:17,fontWeight:"bold",color:"#fff"}}>{wr!==null?(wr*100).toFixed(0)+"%":"--"}</div><div style={{fontSize:10,color:"rgba(255,255,255,0.4)"}}>{arr.length?"n="+arr.length:""}</div></div><div style={{fontSize:10,color:"#8794a1",marginTop:3}}>{arr.length?f2(totR(arr))+"R":""}</div></div>);
  }
  /* minSample: below this trade count, WR/R figures are too noisy to act on — shown
   *   dimmed with a "low n" marker instead of green/red, rather than implying confidence
   *   the sample doesn't support. Default 15 is a soft floor, not a statistical guarantee. */
  function BT({rows,colorFn,minSample=15}){
    return(<table><thead><tr>{["CATEGORY","N","WIN%","TOTAL R","AVG R"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=>{
      const low=r.n<minSample;
      const c=low?"#444":(colorFn?colorFn(r.label):null)||(r.wr!==null?(+r.wr>=50?"#58c99a":"#ed7070"):"#333");
      const rc=low?"#444":(+r.r>=0?"#58c99a":"#ed7070");
      return(<tr key={i}><td style={{color:"#f2a447",fontSize:10}}>{r.label}</td><td style={{color:low?"#efbb62":undefined}}>{r.n}{low?"*":""}</td><td style={{color:c}}>{r.wr!==null?r.wr+"%":"--"}</td><td style={{color:rc}}>{f2(r.r)+"R"}</td><td style={{color:low?"#444":undefined}}>{r.n?f2((+r.r/r.n).toFixed(3))+"R":"--"}</td></tr>);
    })}</tbody>
    {rows.some(r=>r.n<minSample)&&<tfoot><tr><td colSpan={5} style={{color:"#8794a1",fontSize:10,paddingTop:6,borderBottom:"none"}}>* fewer than {minSample} trades — win rate / R figures are low-confidence, treat as directional only</td></tr></tfoot>}
    </table>);
  }

  /* ── DEPOSIT MANAGER — Deposits / Bonus / Withdrawals ── */
  function DepositManager({deposits, saveDeposits, showToast}){
    const TYPES=["Deposit","Bonus","Withdrawal"];
    const TYPE_COLOR={Deposit:"#58c99a",Bonus:"#6db6e8",Withdrawal:"#ed7070"};
    const [tab,setTab]=useState("Deposit");
    const [form,setForm]=useState({date:today(),amount:"",label:"",type:"Deposit",broker:""});
    const F=(k,v)=>setForm(p=>({...p,[k]:v}));
    const totalsByType=TYPES.reduce((acc,t)=>{acc[t]=deposits.filter(d=>d.type===t).reduce((s,d)=>s+(+d.amount||0),0);return acc;},{});
    const netCapital=totalsByType.Deposit+totalsByType.Bonus-totalsByType.Withdrawal;

    const handleSave=async()=>{
      if(!form.amount||isNaN(+form.amount)||+form.amount<=0){showToast("ENTER VALID AMOUNT");return;}
      const entry={...form,type:tab,id:Date.now()+Math.random(),amount:+form.amount};
      const ok=await saveDeposits([entry,...deposits]);
      if(ok===false){showToast("SAVE FAILED — TRY AGAIN");return;}
      setForm({date:today(),amount:"",label:"",type:tab,broker:""});
      showToast(tab.toUpperCase()+" LOGGED");
    };

    const filteredHistory=[...deposits].filter(d=>d.type===tab).sort((a,b)=>(b.date||"").localeCompare(a.date||""));

    return(
      <div>
      <div className="kgrid" style={{marginBottom:1}}>
      <Kpi l="TOTAL DEPOSITED" v={"$"+totalsByType.Deposit.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} c={TYPE_COLOR.Deposit}/>
      <Kpi l="TOTAL BONUS" v={"$"+totalsByType.Bonus.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} c={TYPE_COLOR.Bonus}/>
      <Kpi l="TOTAL WITHDRAWN" v={"$"+totalsByType.Withdrawal.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} c={TYPE_COLOR.Withdrawal}/>
      <Kpi l="NET CAPITAL IN" v={"$"+netCapital.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} c={netCapital>=0?"#58c99a":"#ed7070"}/>
      </div>

      <div className="tabrow">
      {TYPES.map(t=>(<button key={t} className={"tb"+(tab===t?" on":"")} style={{color:tab===t?TYPE_COLOR[t]:undefined,borderBottomColor:tab===t?TYPE_COLOR[t]:undefined}} onClick={()=>{setTab(t);setForm(p=>({...p,type:t}));}}>{t.toUpperCase()}</button>))}
      </div>

      <div className="panel">
      <div className="ph">LOG {tab.toUpperCase()}</div>
      <div className="frow">
      <div><label className="fl">DATE</label><input type="date" value={form.date} onChange={e=>F("date",e.target.value)}/></div>
      <div><label className="fl">AMOUNT ($)</label><input type="number" step="any" min="0" value={form.amount} onChange={e=>F("amount",e.target.value)} placeholder="1000.00"/></div>
      {tab==="Bonus"&&<div><label className="fl">BROKER</label><input value={form.broker} onChange={e=>F("broker",e.target.value)} placeholder="e.g. Prop Firm X"/></div>}
      <div><label className="fl">LABEL / NOTE</label><input value={form.label} onChange={e=>F("label",e.target.value)} placeholder={tab==="Bonus"?"Deposit match, promo…":tab==="Withdrawal"?"Profit withdrawal…":"Initial deposit…"}/></div>
      </div>
      <button className="btn bp" style={{borderColor:TYPE_COLOR[tab],color:TYPE_COLOR[tab]}} onClick={handleSave}>SAVE {tab.toUpperCase()}</button>
      </div>

      <div className="panel">
      <div className="ph">{tab.toUpperCase()} HISTORY</div>
      {!filteredHistory.length
        ?<div style={{color:"#748291",fontSize:10,textAlign:"center",padding:14}}>NO {tab.toUpperCase()} ENTRIES YET</div>
        :<div style={{overflowX:"auto"}}>
        <table>
        <thead><tr>{["DATE","AMOUNT",tab==="Bonus"?"BROKER":"LABEL",""].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>
        {filteredHistory.map((d,i)=>(
          <tr key={d.id||i}>
          <td style={{color:"#9aa7b4"}}>{d.date}</td>
          <td style={{color:TYPE_COLOR[d.type],fontWeight:"bold"}}>{d.type==="Withdrawal"?"-":"+"}${(+d.amount||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</td>
          <td style={{color:"#9aa7b4",fontSize:10}}>{(d.type==="Bonus"?d.broker:d.label)||"--"}</td>
          <td><button className="btn bd" onClick={async()=>{await saveDeposits(deposits.filter(x=>(x.id||x)!==d.id));showToast("DELETED");}}>DEL</button></td>
          </tr>
        ))}
        </tbody>
        </table>
        </div>
      }
      </div>
      </div>
    );
  }

  /* APP */
  function JournalApp({userId}){
    const [page,setPage]=useState("dash");
    const [account,setAccount]=useState("PROP FIRM");
    const [accounts,setAccounts]=useState(DEF_ACCS);
    const [trades,setTrades]=useState([]);
    const [deposits,setDeposits]=useState([]);
    const [watch,setWatch]=useState({rows:[],equity:""});
    const [draft,setDraft]=useState(null);
    const watchTimer=useRef(null);
    const [checkLog,setCheckLog]=useState([]);
    const [reviews,setReviews]=useState({daily:[],weekly:[]});
    const [goals,setGoals]=useState({monthlyR:20,weeklyR:5,winRate:55,monthlyTrades:20});
    const [settings,setSettings]=useState({dailyLimit:3,monthlyLimit:6});
    const [lifeLog,setLifeLog]=useState([]);
    const [toast,setToast]=useState("");
    const [loading,setLoading]=useState(true);
    const [newAcc,setNewAcc]=useState("");
    const [clock,setClock]=useState(new Date());

    useEffect(()=>{const t=setInterval(()=>setClock(new Date()),1000);return()=>clearInterval(t);},[]);
    useEffect(()=>{
      const map={w:"watch",d:"dash",l:"log",c:"check",r:"review",a:"analytics",g:"goals",i:"ai",s:"sizer",h:"htf",p:"deposits"};
      const fn=e=>{const tag=(document.activeElement||{}).tagName;if(tag==="INPUT"||tag==="TEXTAREA"||tag==="SELECT")return;if(map[e.key.toLowerCase()])setPage(map[e.key.toLowerCase()]);};
      window.addEventListener("keydown",fn);return()=>window.removeEventListener("keydown",fn);
    },[]);

    const loadSeq=useRef(0);
    const loadAll=useCallback(async(acc,{silent=false}={})=>{
      const seq=++loadSeq.current;
      if(!silent)setLoading(true);
      const K=acKey(acc);
      const [t,c,r,g,s,accs,li,dep,wl]=await Promise.all([
        loadList(K+":t"),load(K+":c",[]),load(K+":r",{daily:[],weekly:[]}),
                                                         load(K+":g",{monthlyR:20,weeklyR:5,winRate:55,monthlyTrades:20}),
                                                         load(K+":s",{dailyLimit:3,monthlyLimit:6}),load("app:accounts",DEF_ACCS),
                                                         load(K+":li",[]),
                                                         loadList(K+":dep"),load(K+":wl",{rows:[],equity:""}),
      ]);
      if(seq!==loadSeq.current)return;
      setTrades(t);setCheckLog(c);setReviews(r);setGoals(g);setSettings(s);
      setAccounts(accs);setLifeLog(li);setDeposits(dep);
      if(!watchTimer.current)setWatch(wl&&Array.isArray(wl.rows)?wl:{rows:[],equity:""});
      setLoading(false);
    },[]);

    useEffect(()=>{loadAll(account);},[account,loadAll]);
    useEffect(()=>{
      let active=true;
      let checking=false;
      const keys=()=>accountSyncKeys(account);
      const checkForRemoteChanges=async()=>{
        if(checking||!active||!navigator.onLine||document.visibilityState!=="visible")return;
        checking=true;
        try{
          await syncPending(userId);
          const {data,error}=await supabase.from("kv").select("key,updated_at").in("key",keys());
          if(error)throw error;
          const items=(await Promise.all([":t:",":dep:"].map(p=>fetchRows(acKey(account)+p,"key,updated_at")))).flat();
          const timestamps=new Map([...(data||[]),...items].map(row=>[row.key,row.updated_at]));
          for(const key of timestamps.keys()){
            const remoteUpdatedAt=timestamps.get(key);
            if(!remoteUpdatedAt)continue;
            const local=await localRead(userId,key);
            if(!local||(!local.pending&&!sameTime(local.updatedAt,remoteUpdatedAt))){
              if(active)loadAll(account,{silent:true});
              break;
            }
          }
        }catch(error){
          await publishSyncState(userId,"error",error?.message||String(error));
        }finally{
          checking=false;
        }
      };
      let debounce;
      const keySet=new Set(keys());
      const prefixes=[acKey(account)+":t:",acKey(account)+":dep:"];
      const channel=supabase.channel("kv-sync:"+userId+":"+account)
      .on("postgres_changes",{event:"*",schema:"public",table:"kv",filter:"user_id=eq."+userId},payload=>{
        const row=payload.new;
        if(!row||!(keySet.has(row.key)||prefixes.some(p=>row.key?.startsWith(p)))||ownWrites.has(Date.parse(row.updated_at)))return;
        clearTimeout(debounce);
        debounce=setTimeout(()=>{if(active)loadAll(account,{silent:true});},100);
      })
      /* Catch up on anything missed before (re)connecting. */
      .subscribe(status=>{if(status==="SUBSCRIBED")checkForRemoteChanges();});
      /* Fallback in case the socket drops or Realtime is not enabled. */
      const timer=window.setInterval(checkForRemoteChanges,15000);
      window.addEventListener("online",checkForRemoteChanges);
      window.addEventListener("focus",checkForRemoteChanges);
      document.addEventListener("visibilitychange",checkForRemoteChanges);
      return()=>{
        active=false;
        clearTimeout(debounce);
        supabase.removeChannel(channel);
        window.clearInterval(timer);
        window.removeEventListener("online",checkForRemoteChanges);
        window.removeEventListener("focus",checkForRemoteChanges);
        document.removeEventListener("visibilitychange",checkForRemoteChanges);
      };
    },[account,loadAll,userId]);
    useEffect(()=>{
      const refresh=e=>{
        if(e.detail?.userId===userId)loadAll(account,{silent:true});
      };
      window.addEventListener("journal-refresh-data",refresh);
      return()=>window.removeEventListener("journal-refresh-data",refresh);
    },[account,loadAll,userId]);
    const K=acKey(account);
    const showToast=msg=>{setToast(msg);setTimeout(()=>setToast(""),2500);};
    const saveTrades=async t=>{setTrades(t);const ok=await saveList(K+":t",trades,t);if(!ok)showToast("SAVE FAILED");return ok;};
    const saveDeposits=async d=>{setDeposits(d);const ok=await saveList(K+":dep",deposits,d);if(!ok)showToast("SAVE FAILED");return ok;};
    const saveWatch=w=>{setWatch(w);clearTimeout(watchTimer.current);watchTimer.current=setTimeout(()=>{watchTimer.current=null;sv(K+":wl",w);},250);};
    const saveCheckLog=async c=>{setCheckLog(c);await sv(K+":c",c);};
    const saveReviews=async r=>{setReviews(r);await sv(K+":r",r);};
    const saveGoals=async g=>{setGoals(g);await sv(K+":g",g);};
    const saveSettings=async s=>{setSettings(s);await sv(K+":s",s);};
    const saveLifeLog=async li=>{setLifeLog(li);await sv(K+":li",li);};
    const addAccount=async()=>{const name=newAcc.trim().toUpperCase();if(!name||accounts.includes(name))return;const next=[...accounts,name];setAccounts(next);await sv("app:accounts",next);setNewAcc("");setAccount(name);showToast("CREATED "+name);};

    const closedTrades=trades.filter(isClosedTrade);
    const mTrades=closedTrades.filter(t=>tradeStatDate(t).startsWith(monthNow()));
    const todayR=totR(closedTrades.filter(t=>tradeStatDate(t)===today()));
    const monthR=totR(mTrades);
    const dayBreach=todayR<0&&Math.abs(todayR)>=settings.dailyLimit;
    const monBreach=monthR<0&&Math.abs(monthR)>=settings.monthlyLimit;

    const totalDeposited=deposits.filter(d=>d.type==="Deposit").reduce((s,d)=>s+(+d.amount||0),0);
    const totalBonus=deposits.filter(d=>d.type==="Bonus").reduce((s,d)=>s+(+d.amount||0),0);
    const netPnlDollar=closedTrades.reduce((s,t)=>s+netD(t),0);
    const withdrawnTotal=deposits.filter(d=>d.type==="Withdrawal").reduce((a,d)=>a+(+d.amount||0),0);
    const journalBalance=totalDeposited+totalBonus-withdrawnTotal+netPnlDollar;

    if(loading)return(<div style={{background:"#0b0f14",height:"100vh",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"Courier New",color:"#f2a447",textAlign:"center"}}><div><div style={{fontSize:10,letterSpacing:4,color:"#8794a1"}}>JOE ROSS + ELDER</div><div style={{fontSize:20,letterSpacing:6,marginTop:6}}>TRADING JOURNAL v10</div></div></div>);

    const NAV=[["dash","DASH","D"],["log","LOG","L"],["check","CHECK","C"],["review","REVIEW","R"],["analytics","ANALYTICS","A"],["goals","GOALS","G"],["deposits","DEPOSITS","P"],["ai","AI","I"],["sizer","SIZER","S"],["htf","LIFE","H"],["watch","WATCH","W"]];
    return(
      <div style={{background:"#0b0f14",minHeight:"100vh",color:"#e6ebf0",fontFamily:"Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"}}>
      <style>{CSS}</style>
      <div style={{background:"#111820",borderBottom:"1px solid #26323e",padding:"8px 16px",fontSize:12,display:"flex",gap:14,flexWrap:"wrap",alignItems:"center"}}>
      <span style={{fontWeight:750,fontSize:11,letterSpacing:1.2,color:"#f2a447"}}>JR + ELDER JOURNAL</span>
      <span style={{color:"#efbb62"}}>{clock.toTimeString().slice(0,8)}</span>
      {dayBreach&&<span style={{color:"#ff2200",fontWeight:"bold"}}>DAY LIMIT HIT</span>}
      {monBreach&&<span style={{color:"#ff0000",fontWeight:"bold"}}>MONTH LIMIT — STOP</span>}
      {totalDeposited>0&&<span style={{color:"#6db6e8",fontSize:10}}>ALL DEP <span style={{fontWeight:"bold"}}>${totalDeposited.toLocaleString(undefined,{minimumFractionDigits:0,maximumFractionDigits:0})}</span></span>}
      {totalBonus>0&&<span style={{color:"#00ffaa",fontSize:10}}>ALL BONUS <span style={{fontWeight:"bold"}}>${totalBonus.toLocaleString(undefined,{minimumFractionDigits:0,maximumFractionDigits:0})}</span></span>}
      {netPnlDollar!==0&&<span style={{color:netPnlDollar>=0?"#58c99a":"#ed7070",fontSize:10}}>ALL P&L {fPnl(netPnlDollar)}</span>}
      <span style={{marginLeft:"auto",display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
      {accounts.map(a=>(<button key={a} onClick={()=>setAccount(a)} style={{padding:"1px 7px",border:"1px solid "+(a===account?"#f2a447":"#222"),background:a===account?"#1a0800":"transparent",color:a===account?"#ffd39a":"#9aa7b4",fontSize:10,cursor:"pointer",fontFamily:"monospace"}}>{a}</button>))}
      <input value={newAcc} onChange={e=>setNewAcc(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addAccount()} placeholder="+ACC" style={{width:55,padding:"1px 4px",fontSize:10}}/>
      <span style={{color:"#748291"}}>ALL WR <span style={{color:wRate(closedTrades)>=.5?"#58c99a":"#ed7070"}}>{(wRate(closedTrades)*100).toFixed(1)}%</span></span>
      <span style={{color:"#748291"}}>ALL R <span style={{color:totR(closedTrades)>=0?"#58c99a":"#ed7070"}}>{f2(totR(closedTrades))}</span></span>
      </span>
      </div>
      <div className="knav">
      {NAV.map(([id,l,k])=>(<button key={id} className={"kb"+(page===id?" on":"")} onClick={()=>setPage(id)}><span className="kb-k">{k}</span><span className="kb-l">{l}</span></button>))}
      </div>
      <div style={{padding:"18px 16px",maxWidth:1320,margin:"0 auto"}}>
      {dayBreach&&page!=="dash"&&<div style={{padding:"7px 12px",background:"#1a0000",border:"1px solid #660000",color:"#ff3300",fontSize:11,marginBottom:8}}>DAILY LIMIT: -{Math.abs(todayR).toFixed(2)}R — no more trades today.</div>}
      {page==="dash"      &&<Dashboard trades={trades} goals={goals} deposits={deposits} settings={settings} onOpenLog={()=>setPage("log")}/>}
      {page==="log"       &&<TradeLog trades={trades} saveTrades={saveTrades} showToast={showToast} draft={draft} lifeLog={lifeLog} clearDraft={()=>setDraft(null)}/>}
      {page==="check"     &&<Checklist checkLog={checkLog} saveCheckLog={saveCheckLog} showToast={showToast}/>}
      {page==="review"    &&<Review reviews={reviews} saveReviews={saveReviews} showToast={showToast}/>}
      {page==="analytics" &&<Analytics trades={trades} deposits={deposits}/>}
      {page==="goals"     &&<Goals trades={trades} goals={goals} saveGoals={saveGoals} settings={settings} saveSettings={saveSettings} showToast={showToast} mTrades={mTrades}/>}
      {page==="deposits"  &&<DepositManager deposits={deposits} saveDeposits={saveDeposits} showToast={showToast}/>}
      {page==="ai"        &&<AIReview trades={trades}/>}
      {page==="sizer"     &&<PositionSizer/>}
      {page==="watch"     &&<Watchlist watch={watch} saveWatch={saveWatch} journalBalance={journalBalance} onOpenTrade={d=>{setDraft(d);setPage("log");}} showToast={showToast}/>}
      {page==="htf"       &&<LifeIndexLogger lifeLog={lifeLog} saveLifeLog={saveLifeLog} showToast={showToast}/>}
      </div>
      {toast&&<div className="toast">{toast.toUpperCase()}</div>}
      </div>
    );
  }
  function acKey(a){return"acc:"+a.replace(/\s+/g,"_");}
  function accountSyncKeys(a){
    const key=acKey(a);
    return[key+":t",key+":c",key+":r",key+":g",key+":s","app:accounts",key+":li",key+":dep",key+":wl"];
  }

  /* DASHBOARD */
  function Dashboard({trades,goals,deposits,settings,onOpenLog}){
    const [period,setPeriod]=useState("all"),[systemFilter,setSystemFilter]=useState("All"),[stackFilter,setStackFilter]=useState("All"),[equityMode,setEquityMode]=useState("R");
    const todayKey=today(),[year,month,day]=todayKey.split("-").map(Number);
    const periodStart=(()=>{
      if(period==="all")return "";
      if(period==="30d")return new Date(Date.UTC(year,month-1,day-29)).toISOString().slice(0,10);
      const startMonth=period==="quarter"?Math.floor((month-1)/3)*3:period==="year"?0:month-1;
      return new Date(Date.UTC(year,startMonth,1)).toISOString().slice(0,10);
    })();
    const periodNames={"30d":"LAST 30 DAYS",month:"THIS MONTH",quarter:"THIS QUARTER",year:"THIS YEAR",all:"ALL HISTORY"};
    const systemOf=t=>t.tradingSystem||"Joe Ross";
    const stackOf=t=>WATCH_TIMEFRAME_SETS.includes(t.watchTimeframes)?t.watchTimeframes:stackForEntryTf(t.timeframe);
    const categoryMatch=t=>(systemFilter==="All"||systemOf(t)===systemFilter)&&(stackFilter==="All"||stackOf(t)===stackFilter);
    const inPeriod=d=>period==="all"||Boolean(d&&d>=periodStart&&d<=todayKey);
    const periodClosed=trades.filter(t=>isClosedTrade(t)&&inPeriod(tradeStatDate(t)));
    const scopedClosed=periodClosed.filter(categoryMatch);
    const allOpenPositions=trades.filter(t=>!isClosedTrade(t));
    const openPositions=allOpenPositions.filter(categoryMatch).sort((a,b)=>(b.date||"").localeCompare(a.date||""));
    const allClosed=trades.filter(isClosedTrade);
    const todayR=totR(allClosed.filter(t=>tradeStatDate(t)===todayKey));
    const monthR=totR(allClosed.filter(t=>tradeStatDate(t).startsWith(monthNow())));
    const dailyLimit=Math.max(0,+settings.dailyLimit||0),monthlyLimit=Math.max(0,+settings.monthlyLimit||0);
    const monthScoped=allClosed.filter(t=>tradeStatDate(t).startsWith(monthNow())&&categoryMatch(t));
    const winRate=scopedClosed.length?(wRate(scopedClosed)*100).toFixed(1)+"%":"--",hasResolvedOutcome=scopedClosed.some(t=>t.outcome==="win"||t.outcome==="loss");
    const totalR=totR(scopedClosed),netPnl=scopedClosed.reduce((s,t)=>s+netD(t),0),exp=+expectancy(scopedClosed),pf=profitFactor(scopedClosed),drawdown=maxDD(scopedClosed);

    const perfStats=arr=>{
      const winArr=arr.filter(t=>t.outcome==="win"),lossArr=arr.filter(t=>t.outcome==="loss");
      return {n:arr.length,resolved:winArr.length+lossArr.length,wr:arr.length?wRate(arr)*100:null,total:arr.length?totR(arr):null,exp:arr.length?+expectancy(arr):null,pf:profitFactor(arr),avgWin:winArr.length?totR(winArr)/winArr.length:null,avgLoss:lossArr.length?totR(lossArr)/lossArr.length:null,dd:arr.length?maxDD(arr):null};
    };
    const comparisonTable=(title,rows)=>(
      <div className="panel">
      <div className="ph">{title}</div>
      <div style={{overflowX:"auto"}}><table><thead><tr>{["GROUP","N","WIN%","TOTAL R","EXPECTANCY","PF","AVG WIN","AVG LOSS","MAX DD"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
      {rows.map(({label,arr})=>{const s=perfStats(arr),low=s.n>0&&s.n<15;return <tr key={label}>
      <td style={{color:"#f2a447",fontSize:10,whiteSpace:"nowrap"}}>{label}</td>
      <td style={{color:low?"#efbb62":"#9aa7b4"}}>{s.n}{low?"*":""}</td>
      <td style={{color:s.wr===null?"#555":low?"#9aa7b4":s.wr>=50?"#58c99a":"#ed7070"}}>{s.wr===null?"--":s.wr.toFixed(1)+"%"}</td>
      <td style={{color:s.total===null?"#555":low?"#9aa7b4":s.total>=0?"#58c99a":"#ed7070"}}>{s.total===null?"--":f2(s.total)+"R"}</td>
      <td style={{color:s.exp===null?"#555":low?"#9aa7b4":s.exp>=0?"#58c99a":"#ed7070"}}>{s.exp===null?"--":f2(s.exp)+"R"}</td>
      <td style={{color:!s.resolved?"#555":low?"#9aa7b4":s.pf>=1.5?"#58c99a":s.pf>=1?"#efbb62":"#ed7070"}}>{s.resolved?(s.pf===Infinity?"∞":s.pf.toFixed(2)):"--"}</td>
      <td style={{color:s.avgWin===null?"#555":"#58c99a"}}>{s.avgWin===null?"--":f2(s.avgWin)+"R"}</td>
      <td style={{color:s.avgLoss===null?"#555":"#ed7070"}}>{s.avgLoss===null?"--":f2(s.avgLoss)+"R"}</td>
      <td style={{color:s.dd===null?"#555":"#ed7070"}}>{s.dd===null?"--":f2(s.dd)+"R"}</td>
      </tr>;})}
      </tbody></table></div>
      {rows.some(({arr})=>arr.length>0&&arr.length<15)&&<div style={{fontSize:9,color:"#748291",marginTop:5}}>* Fewer than 15 closed trades; treat these figures as low-confidence.</div>}
      </div>
    );
    const systemRows=SYSTEMS.filter(s=>systemFilter==="All"||systemFilter===s).map(s=>({label:s,arr:periodClosed.filter(t=>systemOf(t)===s&&(stackFilter==="All"||stackOf(t)===stackFilter))}));
    const stackRows=WATCH_TIMEFRAME_SETS.filter(s=>stackFilter==="All"||stackFilter===s).map(s=>({label:s,arr:periodClosed.filter(t=>stackOf(t)===s&&(systemFilter==="All"||systemOf(t)===systemFilter))}));
    const lossPanel=(label,realized,limit)=>{
      const used=Math.max(0,-realized),remaining=Math.max(0,limit-used),pct=limit?Math.min(100,used/limit*100):0;
      const color=!limit?"#748291":used>=limit?"#ed7070":pct>=70?"#efbb62":"#58c99a";
      return <div style={{padding:10,border:"1px solid #26323e",borderRadius:5,background:"#10171e"}} key={label}>
      <div style={{fontSize:10,color:"#9aa7b4",letterSpacing:1}}>{label}</div>
      <div style={{fontSize:18,fontWeight:700,color,margin:"5px 0"}}>{f2(realized)}R <span style={{fontSize:10,fontWeight:400,color:"#748291"}}>closed net</span></div>
      <div style={{height:5,background:"#202a34",borderRadius:3,overflow:"hidden"}}><div style={{width:pct+"%",height:"100%",background:color}}/></div>
      <div style={{fontSize:9,color:"#9aa7b4",marginTop:5}}>{limit?`${f2(used)}R of ${f2(limit)}R loss limit used · ${f2(remaining)}R remaining`:"LOSS LIMIT NOT SET"}</div>
      </div>;
    };
    const totalDeposited=(deposits||[]).filter(d=>d.type==="Deposit").reduce((s,d)=>s+(+d.amount||0),0);
    const totalBonus=(deposits||[]).filter(d=>d.type==="Bonus").reduce((s,d)=>s+(+d.amount||0),0);
    const totalWithdrawn=(deposits||[]).filter(d=>d.type==="Withdrawal").reduce((s,d)=>s+(+d.amount||0),0);
    const netCapital=totalDeposited+totalBonus-totalWithdrawn;
    const allNetPnl=allClosed.reduce((s,t)=>s+netD(t),0),currentBalance=netCapital+allNetPnl;
    const usdBalance=n=>`${n<0?"−":""}$${Math.abs(n).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
    const periodClosedSorted=[...scopedClosed].sort((a,b)=>tradeStatDate(b).localeCompare(tradeStatDate(a)));
    const outcomeStream=[...scopedClosed].sort((a,b)=>tradeStatDate(a).localeCompare(tradeStatDate(b))).slice(-50);
    const missingStopCount=allOpenPositions.filter(t=>!t.sl).length;
    const periodText=period==="all"?"ALL DATES":`${periodStart} → ${todayKey}`;

    return(
      <div>
      <div className="panel" style={{marginBottom:8}}>
      <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
      <div style={{flex:1,minWidth:180}}><div className="ph" style={{marginBottom:2}}>PERFORMANCE SCOPE</div><div style={{fontSize:10,color:"#9aa7b4"}}>{scopedClosed.length} closed trades · {periodNames[period]} · {periodText}</div></div>
      <div><label className="fl">PERIOD</label><select value={period} onChange={e=>setPeriod(e.target.value)} style={{width:"auto"}}>{[["30d","Last 30 days"],["month","This month"],["quarter","This quarter"],["year","This year"],["all","All history"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></div>
      <div><label className="fl">SYSTEM</label><select value={systemFilter} onChange={e=>setSystemFilter(e.target.value)} style={{width:"auto"}}><option>All</option>{SYSTEMS.map(s=><option key={s}>{s}</option>)}</select></div>
      <div><label className="fl">TIMEFRAME STACK</label><select value={stackFilter} onChange={e=>setStackFilter(e.target.value)} style={{width:"auto"}}><option>All</option>{WATCH_TIMEFRAME_SETS.map(s=><option key={s}>{s}</option>)}</select></div>
      </div>
      {scopedClosed.length>0&&scopedClosed.length<15&&<div style={{fontSize:9,color:"#efbb62",marginTop:6}}>Small sample: fewer than 15 closed trades in this scope.</div>}
      </div>

      <div className="kgrid" style={{marginBottom:8}}>
      <Kpi l="CLOSED TRADES" v={scopedClosed.length} c="#f2a447"/>
      <Kpi l="WIN RATE" v={winRate} c={scopedClosed.length?(wRate(scopedClosed)>=.5?"#58c99a":"#ed7070"):"#748291"}/>
      <Kpi l="EXPECTANCY" v={scopedClosed.length?f2(exp)+"R":"--"} c={!scopedClosed.length?"#748291":exp>0?"#58c99a":exp<0?"#ed7070":"#9aa7b4"}/>
      <Kpi l="PROFIT FACTOR" v={!hasResolvedOutcome?"--":pf===Infinity?"∞":pf.toFixed(2)} c={!hasResolvedOutcome?"#748291":pf>=1.5?"#58c99a":pf>=1?"#efbb62":"#ed7070"}/>
      <Kpi l="TOTAL R" v={scopedClosed.length?f2(totalR)+"R":"--"} c={!scopedClosed.length?"#748291":totalR>0?"#58c99a":totalR<0?"#ed7070":"#9aa7b4"}/>
      <Kpi l="MAX DRAWDOWN" v={scopedClosed.length?f2(drawdown)+"R":"--"} c="#ed7070"/>
      <Kpi l="NET P&L" v={scopedClosed.length?fPnl(netPnl):"--"} c={netPnl>=0?"#58c99a":"#ed7070"}/>
      </div>

      <div className="panel" style={{marginBottom:8}}>
      <div className="ph">RISK STATUS · CURRENT ACCOUNT · ALL SYSTEMS / STACKS</div>
      <div className="g3">
      {lossPanel("TODAY · "+todayKey,todayR,dailyLimit)}
      {lossPanel("MONTH TO DATE · "+monthNow(),monthR,monthlyLimit)}
      <div style={{padding:10,border:"1px solid #26323e",borderRadius:5,background:"#10171e"}}>
      <div style={{fontSize:10,color:"#9aa7b4",letterSpacing:1}}>OPEN POSITIONS</div>
      <div style={{fontSize:18,fontWeight:700,color:missingStopCount?"#ed7070":"#58c99a",margin:"5px 0"}}>{allOpenPositions.length}</div>
      <div style={{fontSize:9,color:missingStopCount?"#ed7070":"#748291"}}>{missingStopCount?`${missingStopCount} missing a protective stop`:allOpenPositions.length?"All have a stop recorded":"No active trades"}</div>
      <button className="btn" style={{marginTop:7}} onClick={onOpenLog}>VIEW TRADE LOG</button>
      </div>
      </div>
      {(todayR<=-dailyLimit&&dailyLimit>0||monthR<=-monthlyLimit&&monthlyLimit>0)&&<div style={{marginTop:8,padding:"7px 9px",background:"#1a0000",border:"1px solid #660000",color:"#ed7070",fontSize:10}}>{todayR<=-dailyLimit&&dailyLimit>0?"DAILY LOSS LIMIT REACHED. ":""}{monthR<=-monthlyLimit&&monthlyLimit>0?"MONTHLY LOSS LIMIT REACHED.":""}</div>}
      </div>

      <div className="g2" style={{marginBottom:1}}>
      {comparisonTable("SYSTEM PERFORMANCE · "+periodNames[period],systemRows)}
      {comparisonTable("TIMEFRAME STACK PERFORMANCE · "+periodNames[period],stackRows)}
      </div>

      <div className="g2" style={{marginBottom:1}}>
      <div className="panel"><div className="ph">TRADE EQUITY · {periodNames[period]}</div><Sparkline trades={scopedClosed} mode={equityMode} onModeChange={setEquityMode}/></div>
      <div className="panel">
      <div className="ph">OUTCOME STREAM · LAST {outcomeStream.length} IN SCOPE</div>
      {!outcomeStream.length?<div style={{color:"#748291",fontSize:10,textAlign:"center",padding:16}}>NO CLOSED TRADES IN THIS SCOPE</div>:<>
      <div style={{display:"flex",flexWrap:"wrap",gap:3}}>{outcomeStream.map((t,i)=><div key={t.id||i} title={`${tradeStatDate(t)} · ${t.pair||""} · ${f2(+t.result||0)}R · ${t.outcome||"unknown"}`} style={{width:11,height:11,background:t.outcome==="win"?"#58c99a":t.outcome==="loss"?"#ed7070":"#6db6e8",opacity:(t.tradingSystem==="Elder"?t.tripleScreen==="3":(t.rhType&&t.rhType!=="None"))?1:0.45,outline:t.entryType?.includes("TTE")?"1px solid #fff":"none"}}/>)}</div>
      <div style={{fontSize:9,color:"#748291",marginTop:7,display:"flex",gap:12,flexWrap:"wrap"}}><span style={{color:"#58c99a"}}>WIN</span><span style={{color:"#ed7070"}}>LOSS</span><span style={{color:"#6db6e8"}}>BREAKEVEN</span><span>DIM = weak setup</span><span>OUTLINE = TTE</span></div>
      </>}
      </div>
      </div>

      <div className="g2" style={{marginBottom:1}}>
      <div className="panel">
      <div className="ph">CURRENT MONTH TARGETS · {monthNow()}</div>
      <div style={{fontSize:9,color:"#748291",marginBottom:8}}>Uses this month’s closed trades and the selected system / stack filters.</div>
      <GoalBar label="R EARNED" cur={totR(monthScoped)} tgt={+goals.monthlyR||0} unit="R"/>
      <GoalBar label="WIN RATE" cur={+(wRate(monthScoped)*100).toFixed(1)} tgt={+goals.winRate||0} unit="%"/>
      <GoalBar label="CLOSED TRADES" cur={monthScoped.length} tgt={+goals.monthlyTrades||0} unit=""/>
      <div style={{fontSize:9,color:"#748291"}}>n={monthScoped.length} closed trades</div>
      </div>
      <div className="panel">
      <div className="ph">ACCOUNT CAPITAL · ALL HISTORY</div>
      <div className="kgrid" style={{marginBottom:8}}>
      <Kpi l="NET CAPITAL IN" v={usdBalance(netCapital)} c={netCapital>=0?"#6db6e8":"#ed7070"}/>
      <Kpi l="REALIZED NET P&L" v={fPnl(allNetPnl)} c={allNetPnl>=0?"#58c99a":"#ed7070"}/>
      <Kpi l="CURRENT BALANCE" v={usdBalance(currentBalance)} c={currentBalance>=0?"#58c99a":"#ed7070"}/>
      </div>
      {(deposits||[]).length>0&&<div style={{borderTop:"1px solid #202a34",paddingTop:7}}>
      <div style={{fontSize:9,color:"#9aa7b4",letterSpacing:1,marginBottom:5}}>RECENT CAPITAL EVENTS</div>
      {[...deposits].sort((a,b)=>(b.date||"").localeCompare(a.date||"")).slice(0,3).map((d,i)=><div key={d.id||i} style={{display:"flex",justifyContent:"space-between",fontSize:9,color:d.type==="Withdrawal"?"#ed7070":d.type==="Bonus"?"#6db6e8":"#9aa7b4",marginBottom:3}}><span>{d.date}</span><span>{d.type.toUpperCase()}</span><span>{d.type==="Withdrawal"?"−":"+"}${(+d.amount||0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}</span></div>)}
      </div>}
      </div>
      </div>

      <div className="panel">
      <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:8}}><div className="ph" style={{margin:0,flex:1}}>OPEN POSITIONS · CURRENT</div><button className="btn" onClick={onOpenLog}>OPEN TRADE LOG</button></div>
      {!openPositions.length?<div style={{color:"#748291",fontSize:10,textAlign:"center",padding:14}}>NO OPEN POSITIONS FOR THESE FILTERS</div>:<div style={{overflowX:"auto"}}>
      <table><thead><tr>{["OPENED","PAIR","SYSTEM","STACK","DIR","ENTRY","STOP","TARGET","R:R","STOP STATUS"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
      {openPositions.map(t=><tr key={t.id}><td style={{color:"#9aa7b4"}}>{t.date||"--"}</td><td style={{color:"#f2a447",fontWeight:700}}>{t.pair}</td><td><SysBadge sys={systemOf(t)}/></td><td style={{fontSize:9,color:"#748291",whiteSpace:"nowrap"}}>{stackOf(t)}</td><td><span className={t.direction==="Long"?"long":"short"}>{(t.direction||"").toUpperCase()}</span></td><td>{t.entry||"--"}</td><td>{t.sl||"--"}</td><td>{t.tp||"--"}</td><td>{t.rr?t.rr+"x":"--"}</td><td style={{color:t.sl?"#58c99a":"#ed7070"}}>{t.sl?"SET":"MISSING"}</td></tr>)}
      </tbody></table>
      </div>}
      </div>

      <div className="panel">
      <div className="ph">RECENT CLOSED TRADES · {periodNames[period]}</div>
      {!periodClosedSorted.length?<div style={{color:"#748291",fontSize:10,textAlign:"center",padding:14}}>NO CLOSED TRADES IN THIS SCOPE</div>:<div style={{overflowX:"auto"}}>
      <table><thead><tr>{["OPENED","CLOSED","PAIR","SYSTEM","STACK","DIR","SETUP","RESULT","NET P&L"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>
      {periodClosedSorted.slice(0,15).map(t=><tr key={t.id}><td style={{color:"#9aa7b4"}}>{t.date||"--"}</td><td style={{color:"#9aa7b4"}}>{t.closedDate||"--"}</td><td style={{color:"#f2a447",fontWeight:700}}>{t.pair}</td><td><SysBadge sys={systemOf(t)}/></td><td style={{fontSize:9,color:"#748291",whiteSpace:"nowrap"}}>{stackOf(t)}</td><td><span className={t.direction==="Long"?"long":"short"}>{(t.direction||"").toUpperCase()}</span></td><td style={{fontSize:10,color:"#f2a447"}}>{systemOf(t)==="Elder"?elderSetupLabel(t):(t.rhType||"--").replace(" Long","↑").replace(" Short","↓")}</td><td style={{color:+t.result>=0?"#58c99a":"#ed7070"}}>{f2(+t.result||0)}R</td><td style={{color:netD(t)>=0?"#58c99a":"#ed7070"}}>{fPnl(netD(t))}</td></tr>)}
      </tbody></table>
      </div>}
      </div>
      </div>
    );
  }

  /* TRADE LOG — now with system toggle, no RSI entry fields, and foldable monthly history */
  function TradeLog({trades,saveTrades,showToast,draft,lifeLog,clearDraft}){
    const [open,setOpen]=useState(false);const[form,setForm]=useState(BLANK);const[editId,setEditId]=useState(null);
    const [fPair,setFPair]=useState("");const[fDir,setFDir]=useState("");const[fOut,setFOut]=useState("");const[fSys,setFSys]=useState("");const[fTag,setFTag]=useState("");
    const [openMonths,setOpenMonths]=useState(()=>new Set([monthKey(today())]));
    /* Arriving from the Watchlist with a draft opens the form pre-filled, once. */
    useEffect(()=>{
      if(draft){setForm({...BLANK,...draft});setEditId(null);setOpen(true);if(clearDraft)clearDraft();}
    },[draft]);
    const F=(k,v)=>setForm(p=>({...p,[k]:v}));
    const hasFilter=fPair||fDir||fOut||fSys||fTag;
    const filtered=[...trades].sort((a,b)=>(b.date||"").localeCompare(a.date||"")).filter(t=>{
      if(fPair&&!t.pair?.toUpperCase().includes(fPair.toUpperCase()))return false;
      if(fDir&&t.direction!==fDir)return false;if(fOut&&t.outcome!==fOut)return false;
      if(fSys&&t.tradingSystem!==fSys)return false;
      if(fTag&&!(t.tags||"").toLowerCase().includes(fTag.toLowerCase().replace("#","")))return false;
      return true;
    });
    const grouped=(()=>{
      const m={};
      filtered.forEach(t=>{const k=monthKey(t.date);if(!m[k])m[k]=[];m[k].push(t);});
      return Object.entries(m).sort((a,b)=>b[0].localeCompare(a[0]));
    })();
    const toggleMonth=k=>setOpenMonths(prev=>{const n=new Set(prev);n.has(k)?n.delete(k):n.add(k);return n;});

    /* Arrow-key / vim (j/k) navigation through the trade history.
     *     Moves a highlighted "cursor" row up/down the filtered list, auto-opening
     *     whichever month it lands in and scrolling it into view. Enter opens that
     *     trade for editing; Escape clears the cursor. Disabled while typing in any
     *     input/select/textarea (including the filter boxes and the entry form). */
    const [selId,setSelId]=useState(null);
    const rowRefs=useRef({});
    const selIdx=filtered.findIndex(t=>t.id===selId);
    useEffect(()=>{
      const fn=e=>{
        const tag=(document.activeElement||{}).tagName;
        if(tag==="INPUT"||tag==="TEXTAREA"||tag==="SELECT")return;
        if(open)return; // don't steal keys while the entry form is open
        if(!filtered.length)return;
        const key=e.key.toLowerCase();
        if(["arrowdown","j"].includes(key)){
          e.preventDefault();
          const next=selIdx<0?0:Math.min(filtered.length-1,selIdx+1);
          const t=filtered[next];
          setSelId(t.id);
          setOpenMonths(prev=>new Set(prev).add(monthKey(t.date)));
        }else if(["arrowup","k"].includes(key)){
          e.preventDefault();
          const prevIdx=selIdx<0?0:Math.max(0,selIdx-1);
          const t=filtered[prevIdx];
          setSelId(t.id);
          setOpenMonths(prev=>new Set(prev).add(monthKey(t.date)));
        }else if(key==="enter"&&selId!=null){
          const t=filtered.find(x=>x.id===selId);
          if(t){setForm(tradeFormFromRecord(t));setEditId(t.id);setOpen(true);}
        }else if(key==="escape"){
          setSelId(null);
        }
      };
      window.addEventListener("keydown",fn);
      return()=>window.removeEventListener("keydown",fn);
    },[filtered,selIdx,selId,open]);
    useEffect(()=>{
      if(selId!=null&&rowRefs.current[selId]){
        rowRefs.current[selId].scrollIntoView({block:"nearest",behavior:"smooth"});
      }
    },[selId]);

    const sysVal=form.tradingSystem;
    const tradeFrames=stackFrames(form.watchTimeframes);
    const tradeEntryFrame=tradeFrames[2];
    const tradeLifeIndex=lifeLog.find(e=>e.date===form.date);
    const linkedReadiness=tradeLifeIndex?liReadiness(tradeLifeIndex.total):(form.readiness?+form.readiness:null);
    const showRoss=sysVal==="Joe Ross"||sysVal==="Hybrid";
    const showElder=sysVal==="Elder"||sysVal==="Hybrid";
    const autoRR=()=>{const e=+form.entry,s=+form.sl,t=+form.tp;if(e&&s&&t)return(Math.abs(t-e)/Math.abs(e-s)).toFixed(2);return"";};
    const computedForm={...form,rr:autoRR()||form.rr};
    const info=scoreInfo(computedForm);
    const qScore=info.score,qColor=scoreTone(info),qLabel=info.label;
    const dchk=divCheck(computedForm);
    const inRange=form.marketState==="Range / congestion";
    const rcalc=rangeCalc(form),rclass=rangeClass(form.congestionBars);
    const fp=v=>String(+(+v).toFixed(5));
    const Sel=(k,opts)=>(<select value={form[k]||""} onChange={e=>F(k,e.target.value)}><option value="">--</option>{opts.map(o=><option key={o}>{o}</option>)}</select>);

    /* Live warnings — evaluated against the form as it stands right now, before
     *     save, so a missing stop or thin R:R is caught while you're still setting
     *     the trade up rather than only surfacing afterward in Dashboard alerts. */
    const liveWarnings=(()=>{
      const w=[];
      if(sysVal!=="Joe Ross"&&elderBlocked(form))w.push(`IMPULSE VETO: ${form.direction==="Long"?"buying":"shorting"} is not permitted — ${vetoReason(form)}.`);
      if(!tradeLifeIndex)w.push("READINESS: save the Life Index for this trade date in the H tab before entry.");
      else if(tradeLifeIndex.total<16)w.push("READINESS GATE: Life Index is poor — stand aside.");
      else if(tradeLifeIndex.total<24)w.push("READINESS GATE: Life Index is marginal — reduce size.");
      if(form.entry&&!form.sl)w.push("No protective stop set.");
      if(!form.positionSize)w.push("Position size not set.");
      const rr=autoRR();
      if(rr&&+rr<2)w.push(`R:R is ${rr}x — below the 1:2 minimum.`);
      if(sysVal!=="Elder"&&form.pivotWidth==="Wide"&&rr&&+rr<2)w.push("Wide pivot combined with R:R < 2 — higher-risk combination.");
      if(form.newsImpact==="Red"||form.newsImpact==="Orange")w.push(`${form.newsImpact} news impact — confirm this is intentional.`);
      if(form.emoPre==="FOMO"||form.emoPre==="Revenge")w.push(`Entering in a ${form.emoPre} state.`);
      if(sysVal==="Hybrid"&&!form.entryThesis.trim())w.push("Hybrid trade with no entry thesis recorded yet.");
      if(sysVal!=="Elder"&&(!form.rhType||form.rhType==="None"))w.push("No Ross structure selected.");
      if(form.tripleScreen==="1")w.push("Only 1 Elder screen aligned.");
      if(form.rules==="No")w.push("Rules marked as broken.");
      if(info.kind==="draft"&&info.score<=2&&!info.veto)w.push(`Entry quality is only ${qScore}/5.`);
      if(info.kind==="apgar"&&!info.incomplete&&!info.pass&&!info.veto)w.push(`Trade Apgar ${qScore}/10 — ${info.label.toLowerCase()}.`);
      if(sysVal==="Elder"&&!form.elderStrategy)w.push("No Elder strategy chosen, so it is scored as a pullback.");
      if(form.elderStrategy==="False breakout + divergence"){
        if(form.falseBreakout==="In place"&&form.closedInside!=="Yes")w.push("False breakout marked in place, but no bar is recorded as closing back inside the level.");
        if(!dchk.anyFilled)w.push("No divergence evidence recorded yet.");
        else if(!dchk.valid)w.push("Divergence tests not all passed: "+dchk.mand.filter(m=>m.ok!==true).map(m=>m.label.toLowerCase()).join("; ")+".");
      }
      if(form.elderStrategy==="Fade an extreme"&&dchk.anyFilled&&!dchk.valid)w.push("A divergence was entered but fails the mandatory tests.");
      marketWarnings(form).forEach(x=>w.push(x));
      const ek=exitKey(form.exitReason),resR=num(form.result);
      if(exitCat(form.exitReason)==="NEGATIVE")w.push(`Negative exit logged (${ek}) — write what happened in the notes.`);
      if(ek==="Stop hit (initial protective stop)"&&!isNaN(resR)&&resR>0)w.push("Exit logged as the initial stop being hit, but the result is positive.");
      if(ek==="Target hit"&&!isNaN(resR)&&resR<0)w.push("Exit logged as target hit, but the result is negative.");
      if(form.stopHandling==="Widened — moved away from price"||form.stopHandling==="Removed / no stop")w.push("Stop widened or removed — Elder: move a stop only in the direction of the trade.");
      return w;
    })();

    const importCSV=async e=>{
      const file=e.target.files[0];if(!file)return;
      const text=await file.text();
      const lines=text.split(/\r?\n/).filter(l=>l.trim());
      if(lines.length<2){showToast("EMPTY FILE");return;}
      const parseRow=row=>{const vals=[];let cur="",inQ=false;for(const ch of row){if(ch==='"'){inQ=!inQ;}else if(ch===","&&!inQ){vals.push(cur);cur="";}else{cur+=ch;}}vals.push(cur);return vals.map(v=>v.replace(/^"|"$/g,""));};
      const headers=parseRow(lines[0]).map(h=>h.trim());
      const imported=lines.slice(1).map(line=>{
        const vals=parseRow(line);
        const obj={};
        headers.forEach((h,i)=>{obj[h]=vals[i]??""});
        if(!obj.pair?.trim())return null;
        const merged={...BLANK,...obj,id:Date.now()+Math.random(),outcome:getOut(obj.result)};
        if(!WATCH_TIMEFRAME_SETS.includes(obj.watchTimeframes))merged.watchTimeframes=stackForEntryTf(obj.timeframe);
        {const si=scoreInfo(merged);merged.entryQuality=String(si.score);merged.entryQualityMax=String(si.max);}
        return merged;
      }).filter(Boolean);
      if(!imported.length){showToast("NO VALID ROWS");e.target.value="";return;}
      await saveTrades([...trades,...imported]);
      showToast("IMPORTED "+imported.length+" TRADES");
      e.target.value="";
    };

    const handleSave=async()=>{
      if(!form.pair.trim()){showToast("ENTER PAIR");return;}
      if(!editId&&!tradeLifeIndex){showToast("SAVE THIS DATE'S LIFE INDEX BEFORE LOGGING THE TRADE");return;}
      if((form.result!==""||form.pnl!==""||form.exitPrice!==""||form.exitReason)&&!form.closedDate){showToast("ADD CLOSING DATE FOR A CLOSED TRADE");return;}
      if(sysVal==="Hybrid"&&!form.entryThesis.trim()){showToast("HYBRID REQUIRES AN ENTRY THESIS");return;}
      const tradeFields={...form};
      delete tradeFields.fromWatchlist;
      const t={...tradeFields,pair:form.pair.toUpperCase(),id:editId||(Date.now()+Math.random()),lifeIndexTotal:tradeLifeIndex?String(tradeLifeIndex.total):form.lifeIndexTotal,readiness:tradeLifeIndex?String(liReadiness(tradeLifeIndex.total)):form.readiness,outcome:getOut(form.result),rr:autoRR()||form.rr,entryQuality:String(qScore),entryQualityMax:String(info.max),impulseVeto:(sysVal!=="Joe Ross"&&elderBlocked(form))?"Yes":"No"};
      await saveTrades(editId?trades.map(x=>x.id===editId?t:x):[t,...trades]);
      setForm(BLANK);setOpen(false);setEditId(null);showToast(editId?"UPDATED":"SAVED");
      setOpenMonths(prev=>new Set(prev).add(monthKey(t.date)));
    };

    return(
      <div>
      <div className="panel"><div style={{display:"flex",gap:8,alignItems:"center"}}><span className="ph" style={{marginBottom:0,flex:1}}>TRADE ENTRY</span><button className={"btn"+(open?" bp":"")} onClick={()=>{setOpen(o=>!o);setEditId(null);setForm(BLANK);}}>{open?"CANCEL":"+ ADD TRADE"}</button><button className="btn" onClick={()=>doCSV(trades)}>EXPORT CSV</button><label className="btn" style={{cursor:"pointer",display:"inline-block"}}>IMPORT CSV<input type="file" accept=".csv" style={{display:"none"}} onChange={importCSV}/></label></div></div>
      {open&&(
        <div className="panel">
        <div className="ph">{editId?"EDIT TRADE":"NEW TRADE"}</div>
        <div className="sec">TRADING SYSTEM</div>
        <div style={{display:"flex",gap:4,marginBottom:8}}>
        {SYSTEMS.map(s=>(<button key={s} className={"esel"+(form.tradingSystem===s?" on":"")} onClick={()=>F("tradingSystem",s)}>{s.toUpperCase()}</button>))}
        </div>
        <div style={{marginBottom:10}}>
        <label className="fl">ENTRY THESIS — what actually caused this entry?</label>
        <input value={form.entryThesis} onChange={e=>F("entryThesis",e.target.value)} placeholder={sysVal==="Hybrid"?"Required for Hybrid: name the Elder condition AND the Ross trigger that both had to hold":sysVal==="Elder"?"e.g. Daily trend + H4 pullback into value zone + momentum confirm":"e.g. 1-2-3 formed, Ross Hook broke, entered on TTE"}/>
        {sysVal==="Hybrid"&&!form.entryThesis.trim()&&<div style={{fontSize:10,color:"#ed7070",marginTop:3}}>Required — this won't save as Hybrid until filled in.</div>}
        </div>
        {sysVal==="Hybrid"&&(
          <div style={{marginBottom:10,padding:"8px 10px",background:"#0a0a0a",border:"1px solid #1a1a1a"}}>
          <div className="fl" style={{marginBottom:6}}>HYBRID HONESTY CHECK — answer honestly, not retroactively</div>
          {[["wouldTakeRossAlone","Would you have taken this trade on the Ross structure alone, with no Elder confirmation?"],
            ["wouldTakeElderAlone","Would you have taken this trade on the Elder conditions alone, with no Ross structure?"]].map(([k,q])=>(
              <div key={k} style={{display:"flex",gap:8,alignItems:"center",padding:"4px 0"}}>
              <span style={{fontSize:10,color:"#888",flex:1}}>{q}</span>
              <div style={{display:"flex",gap:4}}>
              {["Yes","No"].map(v=>(<button key={v} className={"esel"+(form[k]===v?" on":"")} onClick={()=>F(k,v)} style={{padding:"2px 10px"}}>{v}</button>))}
              </div>
              </div>
            ))}
            {(form.wouldTakeRossAlone==="Yes"||form.wouldTakeElderAlone==="Yes")&&(
              <div style={{fontSize:10,color:"#ed7070",marginTop:6}}>
              ⚠ If either answer is Yes, this trade wasn't actually dependent on both conditions — it's really a {form.wouldTakeRossAlone==="Yes"?"Joe Ross":"Elder"} trade with incidental overlap, not Hybrid. Consider relabeling it to keep the Hybrid bucket clean.
              </div>
            )}
            </div>
        )}
        <div className="frow">
        <div><label className="fl">DATE</label><input type="date" value={form.date} onChange={e=>F("date",e.target.value)}/></div>
        <div><label className="fl">CLOSING DATE</label><input type="date" value={form.closedDate||""} onChange={e=>F("closedDate",e.target.value)} /></div>
        <div><label className="fl">PAIR</label><input value={form.pair} onChange={e=>F("pair",e.target.value)} placeholder="EURUSD"/></div>
        <div><label className="fl">SESSION</label><select value={form.session} onChange={e=>F("session",e.target.value)}>{SESSIONS.map(o=><option key={o}>{o}</option>)}</select></div>
        <div><label className="fl">TIMEFRAME STACK{form.fromWatchlist?" · FROM WATCHLIST":""}</label><select value={WATCH_TIMEFRAME_SETS.includes(form.watchTimeframes)?form.watchTimeframes:stackForEntryTf(form.timeframe)} disabled={!!form.fromWatchlist} onChange={e=>{const stack=e.target.value;setForm(p=>({...p,watchTimeframes:stack,timeframe:stackEntryTf(stack)}));}}>{WATCH_TIMEFRAME_SETS.map(stack=><option key={stack}>{stack}</option>)}</select></div>
        <div><label className="fl">ENTRY TIMEFRAME</label><input readOnly value={tradeEntryFrame} style={{color:"#777"}}/></div>
        <div><label className="fl">TRADE DIRECTION</label><select value={form.direction} onChange={e=>F("direction",e.target.value)}><option>Long</option><option>Short</option></select></div>
        <div><label className="fl">HIGHER-TF BIAS ({tradeFrames[0].toUpperCase()})</label><select value={form.htf} onChange={e=>F("htf",e.target.value)}><option>Bullish</option><option>Bearish</option><option>Neutral</option></select></div>
        </div>

        <div className="sec">MARKET STATE — set this first; it decides which strategies fit</div>
        <div style={{display:"flex",gap:4,marginBottom:8,flexWrap:"wrap"}}>
        {MARKET_STATES.map(m=>(<button key={m} className={"esel"+(form.marketState===m?" on":"")} onClick={()=>F("marketState",form.marketState===m?"":m)}>{m.toUpperCase()}</button>))}
        </div>
        {inRange&&(<>
          <div className="frow">
          <div><label className="fl">BARS IN CONGESTION</label><input type="number" min="0" value={form.congestionBars} onChange={e=>F("congestionBars",e.target.value)}/></div>
          <div><label className="fl">RANGE HIGH</label><input type="number" step="any" value={form.rangeHigh} onChange={e=>F("rangeHigh",e.target.value)}/></div>
          <div><label className="fl">RANGE LOW</label><input type="number" step="any" value={form.rangeLow} onChange={e=>F("rangeLow",e.target.value)}/></div>
          <div><label className="fl">ENVELOPE (× RANGE HEIGHT)</label><select value={form.rangeEnvelope} onChange={e=>F("rangeEnvelope",e.target.value)}><option value="0.236">0.236</option><option value="0.146">0.146</option></select></div>
          <div><label className="fl">OSCILLATOR USED ON THIS TRADE?</label>{Sel("oscUsed",["Yes","No"])}</div>
          </div>
          {(rclass||rcalc)&&(
            <div style={{padding:"8px 10px",background:"#080808",border:"1px solid #1a1a1a",marginBottom:8,fontSize:10,lineHeight:1.7,color:"#888"}}>
            <div style={{color:"#f2a447",fontSize:10,letterSpacing:1}}>RANGE LEVELS (Ross) — {rclass||"enter the bar count to classify it"}</div>
            {rcalc?(<>
              <div>Breakout: a close above <b style={{color:"#ddd"}}>{fp(rcalc.breakUp)}</b> or below <b style={{color:"#ddd"}}>{fp(rcalc.breakDown)}</b></div>
              <div>Inner envelope (bounce zone): <b style={{color:"#ddd"}}>{fp(rcalc.innerLow)}</b> to <b style={{color:"#ddd"}}>{fp(rcalc.innerHigh)}</b> · first target, the middle: <b style={{color:"#ddd"}}>{fp(rcalc.mid)}</b></div>
              {rclass.startsWith("Ledge")&&<div>Ledge: long trigger above {fp(form.rangeHigh)}, target {fp(rcalc.ledgeUp)} · short below {fp(form.rangeLow)}, target {fp(rcalc.ledgeDown)}</div>}
              </>):<div>Enter the range high and low to calculate the envelope levels.</div>}
              </div>
          )}
          </>)}

          {showRoss&&(<>
            <div className="sec">ROSS STRUCTURE{sysVal==="Hybrid"?" (required for Hybrid)":""}</div>
            <div className="frow">
            <div style={{gridColumn:"span 2"}}><label className="fl">Rh TYPE</label><select value={form.rhType} onChange={e=>F("rhType",e.target.value)}>{RH_TYPES.map(o=><option key={o}>{o}</option>)}</select></div>
            <div><label className="fl">PIVOT WIDTH</label><select value={form.pivotWidth} onChange={e=>F("pivotWidth",e.target.value)}>{PIVOT_W.map(o=><option key={o}>{o}</option>)}</select></div>
            <div><label className="fl">ATTEMPT</label><select value={form.attempt} onChange={e=>F("attempt",e.target.value)}>{ATTEMPTS.map(o=><option key={o}>{o}</option>)}</select></div>
            </div>
            <div className="sec">ENTRY TYPE</div>
            <div style={{display:"flex",gap:4,marginBottom:8,flexWrap:"wrap"}}>{ENTRY_T.map(t=>(<button key={t} className={"esel"+(form.entryType===t?" on":"")} onClick={()=>F("entryType",t)}>{t.includes("TTE")?"TTE":t.includes("Pull")?"PULLBACK":"STANDARD"}</button>))}</div>
            <div className="sec">1-2-3 PRICE LEVELS — lets you re-verify the structure later</div>
            <div className="frow">
            <div><label className="fl">POINT 1</label><input type="number" step="any" value={form.point1} onChange={e=>F("point1",e.target.value)}/></div>
            <div><label className="fl">POINT 2</label><input type="number" step="any" value={form.point2} onChange={e=>F("point2",e.target.value)}/></div>
            <div><label className="fl">POINT 3</label><input type="number" step="any" value={form.point3} onChange={e=>F("point3",e.target.value)}/></div>
            <div><label className="fl">HOOK PRICE</label><input type="number" step="any" value={form.hookPrice} onChange={e=>F("hookPrice",e.target.value)}/></div>
            </div>
            </>)}

            {showElder&&(<>
              <div className="sec">ELDER STRATEGY — which setup is this?{sysVal==="Hybrid"?" (optional for Hybrid)":""}</div>
              <div style={{display:"flex",gap:4,marginBottom:6,flexWrap:"wrap"}}>
              {ELDER_STRATS.map(st=>(<button key={st} className={"esel"+(form.elderStrategy===st?" on":"")} onClick={()=>F("elderStrategy",form.elderStrategy===st?"":st)}>{st.toUpperCase()}</button>))}
              </div>
              {form.elderStrategy&&<div style={{fontSize:10,color:"#666",marginBottom:8,lineHeight:1.5}}>{STRAT_HINTS[form.elderStrategy]}</div>}

              {inRange&&<div style={{padding:"7px 10px",background:"#0a0a14",border:"1px solid #1a1a33",marginBottom:8,fontSize:10,color:"#8899cc",lineHeight:1.5}}>RANGE — Elder drops trend-following tools here (EMAs, the value zone, MACD lines): they whipsaw in ranges. The oscillator carries the trade, so record the extreme under Screen 2. The impulse veto still applies.</div>}
              <div className="sec">ELDER SCREEN 1 — {tradeFrames[0].toUpperCase()} TREND{sysVal==="Hybrid"?" (required for Hybrid)":""}</div>
              <div className="frow">
              <div><label className="fl">MACD-HISTOGRAM SLOPE ({tradeFrames[0].toUpperCase()})</label><select value={form.macdSlope} onChange={e=>F("macdSlope",e.target.value)}>{MACD_SLOPE.map(o=><option key={o}>{o}</option>)}</select></div>
              <div><label className="fl">13-PERIOD EMA ({tradeFrames[0].toUpperCase()})</label><select value={form.ema13} onChange={e=>F("ema13",e.target.value)}>{EMA13.map(o=><option key={o}>{o}</option>)}</select></div>
              <div><label className="fl">IMPULSE ({tradeFrames[0].toUpperCase()})</label>{Sel("weeklyImpulse",IMPULSE_OPTS)}</div>
              </div>
              <div className="sec">SCREEN 2 — {tradeFrames[1].toUpperCase()} WAVE</div>
              <div className="frow">
              <div><label className="fl">FORCE INDEX (2-BAR)</label><select value={form.forceIndex} onChange={e=>F("forceIndex",e.target.value)}>{FORCE_INDEX.map(o=><option key={o}>{o}</option>)}</select></div>
              <div><label className="fl">OSCILLATOR</label><select value={form.oscType} onChange={e=>F("oscType",e.target.value)}>{OSC_TYPE.map(o=><option key={o}>{o}</option>)}</select></div>
              <div><label className="fl">READING</label><input value={form.oscReading} onChange={e=>F("oscReading",e.target.value)} placeholder="e.g. 18 oversold"/></div>
              <div><label className="fl">{form.oscType==="Stochastic"?"STOCHASTIC":"OSCILLATOR"} EXTREME ({tradeFrames[1].toUpperCase()})</label>{Sel("oscExtreme",OSC_EXTREME)}</div>
              <div><label className="fl">PULLBACK AGAINST HIGHER-TF TREND?</label><select value={form.pullback} onChange={e=>F("pullback",e.target.value)}>{PULLBACK.map(o=><option key={o}>{o}</option>)}</select></div>
              <div><label className="fl">IMPULSE ({tradeFrames[1].toUpperCase()})</label>{Sel("dailyImpulse",IMPULSE_OPTS)}</div>
              <div><label className="fl">PRICE VS VALUE ({tradeFrames[1].toUpperCase()})</label>{Sel("priceVsValue",PRICE_VS_VALUE)}</div>
              </div>
              {elderBlocked(computedForm)&&(
                <div style={{padding:"8px 10px",background:"#2a0000",border:"1px solid #660000",marginBottom:8,fontSize:10,color:"#ff6655",fontWeight:"bold"}}>
                IMPULSE VETO — {form.direction==="Long"?"buying":"shorting"} is not permitted: {vetoReason(computedForm)}. Elder forbids new {form.direction==="Long"?"buys while either chart is red":"shorts while either chart is green"}.
                </div>
              )}
              <div className="sec">SCREEN 3 — ENTRY PREPARATION ({tradeFrames[2].toUpperCase()})</div>
              <div style={{padding:"8px 10px",background:"#0a0a0a",border:"1px solid #252525",marginBottom:8,fontSize:10,color:"#c6b284",lineHeight:1.6}}>
              {form.direction==="Long"?`LONG ENTRY: place a buy stop just above the previous ${tradeFrames[2]} bar's high.`:`SHORT ENTRY: place a sell stop just below the previous ${tradeFrames[2]} bar's low.`} Record the planned trigger, protective stop, and target before entry.
              </div>
              <div className="frow">
              <div><label className="fl">PLANNED ENTRY / TRIGGER PRICE ({tradeFrames[2].toUpperCase()})</label><input type="number" step="any" value={form.entry} onChange={e=>F("entry",e.target.value)}/></div>
              <div><label className="fl">INITIAL STOP LOSS</label><input type="number" step="any" value={form.sl} onChange={e=>F("sl",e.target.value)}/></div>
              <div><label className="fl">TAKE PROFIT ({tradeFrames[0].toUpperCase()} CHART)</label><input type="number" step="any" value={form.tp} onChange={e=>F("tp",e.target.value)}/></div>
              <div><label className="fl">PLANNED R:R (AUTO)</label><input readOnly value={autoRR()} style={{color:"#9aa7b4"}} placeholder="auto"/></div>
              <div><label className="fl">POSITION SIZE (UNITS)</label><input type="number" step="any" value={form.positionSize} onChange={e=>F("positionSize",e.target.value)}/></div>
              </div>

              {(form.elderStrategy==="False breakout + divergence"||form.elderStrategy==="Fade an extreme")&&(<>
                <div className="sec">DIVERGENCE EVIDENCE — the mandatory tests must pass; the quality tests are only ideals</div>
                <div className="frow">
                <div><label className="fl">INDICATOR</label><select value={form.divIndicator} onChange={e=>F("divIndicator",e.target.value)}>{DIV_INDICATORS.map(o=><option key={o}>{o}</option>)}</select></div>
                <div><label className="fl">PRICE EXTREME 1</label><input type="number" step="any" value={form.divP1} onChange={e=>F("divP1",e.target.value)}/></div>
                <div><label className="fl">PRICE EXTREME 2</label><input type="number" step="any" value={form.divP2} onChange={e=>F("divP2",e.target.value)}/></div>
                <div><label className="fl">HISTOGRAM EXTREME 1</label><input type="number" step="any" value={form.divH1} onChange={e=>F("divH1",e.target.value)}/></div>
                <div><label className="fl">HISTOGRAM EXTREME 2</label><input type="number" step="any" value={form.divH2} onChange={e=>F("divH2",e.target.value)}/></div>
                <div><label className="fl">BARS BETWEEN EXTREMES</label><input type="number" min="0" value={form.divBars} onChange={e=>F("divBars",e.target.value)}/></div>
                <div><label className="fl">ZERO LINE CROSSED BETWEEN?</label>{Sel("divZeroCross",["Yes","No"])}</div>
                </div>
                {form.elderStrategy==="False breakout + divergence"&&(
                  <div className="frow">
                  <div><label className="fl">LEVEL THAT WAS BROKEN</label><input type="number" step="any" value={form.fbLevel} onChange={e=>F("fbLevel",e.target.value)}/></div>
                  <div><label className="fl">EXTREME OF THE FALSE BREAKOUT (stop reference)</label><input type="number" step="any" value={form.fbExtreme} onChange={e=>F("fbExtreme",e.target.value)}/></div>
                  <div><label className="fl">BAR CLOSED BACK INSIDE?</label>{Sel("closedInside",["Yes","No"])}</div>
                  </div>
                )}
                <div style={{padding:"6px 10px",background:"#080808",border:"1px solid #1a1a1a",marginBottom:8,fontSize:10,lineHeight:1.6}}>
                {dchk.mand.map((m,i)=>(<div key={i} style={{color:m.ok===true?"#58c99a":m.ok===false?"#ed7070":"#555"}}>{m.ok===true?"✓":m.ok===false?"✗":"–"} {m.label}</div>))}
                <div style={{borderTop:"1px solid #1a1a1a",marginTop:4,paddingTop:4}}>
                {dchk.qual.map((q,i)=>(<div key={i} style={{color:q.ok===true?"#88aa88":"#555"}}>{q.ok===true?"✓":q.ok===false?"·":"–"} {q.label} <span style={{color:"#8794a1"}}>(ideal, not required)</span></div>))}
                </div>
                {form.divIndicator!=="MACD-Histogram"&&<div style={{color:"#efbb62",marginTop:4}}>The zero-line and half-depth tests are written for MACD-Histogram; treat them as a guide for other indicators.</div>}
                </div>
                </>)}

                {form.elderStrategy==="False breakout + divergence"&&(<>
                  <div className="sec">TRADE APGAR INPUTS</div>
                  <div className="frow">
                  <div><label className="fl">FALSE BREAKOUT</label>{Sel("falseBreakout",FB_OPTS)}</div>
                  <div><label className="fl">PERFECTION (clean pattern on...)</label>{Sel("perfection",PERF_OPTS)}</div>
                  </div>
                  <div style={{fontSize:10,color:"#9aa7b4",marginBottom:8}}>A blue bar that doesn't follow the opposite colour isn't in Elder's table; it scores 1 here as my assumption.</div>
                  </>)}
                  </>)}

                  <div className="sec">TRIPLE SCREEN ALIGNMENT</div>
                  <div className="frow">
                  <div><label className="fl">SCREENS ALIGNED</label><select value={form.tripleScreen} onChange={e=>F("tripleScreen",e.target.value)}><option value="1">1</option><option value="2">2</option><option value="3">3</option></select></div>
                  </div>

                  <div className="sec">{info.title}</div>
                  <div style={{marginBottom:10}}>
                  {info.items.map((it,i)=>{const on=it.pts>0;return(
                    <div key={i} style={{display:"flex",alignItems:"center",gap:8,padding:"4px 0",borderBottom:"1px solid #0f0f0f"}}>
                    <div style={{width:11,height:11,background:on?"#f2a447":"#111",border:"1px solid "+(on?"#f2a447":"#333"),flexShrink:0}}/>
                    <span style={{fontSize:10,color:on?"#f2a447":"#444",flex:1}}>{it.text}</span>
                    {info.kind==="apgar"&&<span style={{fontSize:10,color:it.pts===null?"#555":it.pts===0?"#ed7070":"#888"}}>{it.pts===null?"–":it.pts}/{it.max}</span>}
                    </div>);})}
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 0 4px"}}>
                    <span style={{fontSize:11,fontWeight:"bold",color:qColor}}>{qScore}/{info.max} — {qLabel}</span>
                    <div style={{width:80,height:4,background:"#111"}}><div style={{width:(qScore/info.max*100)+"%",height:4,background:qColor}}/></div>
                    </div>
                    </div>

                    {liveWarnings.length>0&&(
                      <div style={{padding:"8px 10px",background:"#1a0000",border:"1px solid #440000",marginBottom:14}}>
                      <div style={{fontSize:10,letterSpacing:1,color:"#ff5533",marginBottom:4,fontWeight:"bold"}}>RULE WARNINGS</div>
                      {liveWarnings.map((w,i)=>(<div key={i} style={{fontSize:10,color:"#ff8877"}}>⚠ {w}</div>))}
                      </div>
                    )}

                    <div className="sec">{showElder?"EXIT DETAILS & RESULTS":"EXECUTION & RESULTS"}</div>
                    <div className="frow">
                    {!showElder&&[["entry","ENTRY / TRIGGER PRICE"],["sl","STOP LOSS"],["tp","TAKE PROFIT ("+tradeFrames[0].toUpperCase()+" CHART)"]].map(([k,l])=>(<div key={k}><label className="fl">{l}</label><input type="number" step="any" value={form[k]} onChange={e=>F(k,e.target.value)}/></div>))}
                    {[["exitPrice","EXIT PRICE (if ≠ TP)"],["result","RESULT (R)"],["pnl","P&L ($)"]].map(([k,l])=>(<div key={k}><label className="fl">{l}</label><input type="number" step="any" value={form[k]} onChange={e=>F(k,e.target.value)}/></div>))}
                    {!showElder&&<div><label className="fl">R:R (AUTO)</label><input readOnly value={autoRR()} style={{color:"#9aa7b4"}} placeholder="auto"/></div>}
                    {!showElder&&<div><label className="fl">POSITION SIZE (UNITS)</label><input type="number" step="any" value={form.positionSize} onChange={e=>F("positionSize",e.target.value)}/></div>}
                    <div>
                    <label className="fl">EXIT REASON</label>
                    <select value={form.exitReason} onChange={e=>F("exitReason",e.target.value)}>
                    <option value="">--</option>
                    {form.exitReason&&!EXIT_REASONS.includes(form.exitReason)&&<option value={form.exitReason}>{form.exitReason} (old entry)</option>}
                    {EXIT_GROUPS.map(g=>(<optgroup key={g.cat} label={g.label}>{g.items.map(o=><option key={o} value={o}>{o}</option>)}</optgroup>))}
                    </select>
                    {exitCat(form.exitReason)&&<div style={{fontSize:10,marginTop:3,color:EXIT_CAT_STYLE[exitCat(form.exitReason)].c}}>{EXIT_CAT_STYLE[exitCat(form.exitReason)].t}</div>}
                    </div>
                    <div><label className="fl">STOP HANDLING</label>{Sel("stopHandling",STOP_HANDLING)}</div>
                    <div>
                    <label className="fl">OVERNIGHT FIN ($)</label>
                    <input type="number" step="any" value={form.overnightFin} onChange={e=>F("overnightFin",e.target.value)} placeholder="neg = charge, pos = credit"/>
                    </div>
                    </div>
                    {(form.pnl||form.overnightFin)&&(
                      <div style={{padding:"5px 10px",background:"#080808",border:"1px solid #1a1a1a",marginBottom:8,fontSize:10,display:"flex",gap:16,flexWrap:"wrap"}}>
                      <span>NET (P&L + OVN FIN) <span style={{fontWeight:"bold",color:((+form.pnl||0)+(+form.overnightFin||0))>=0?"#58c99a":"#ed7070"}}>{fPnl((+form.pnl||0)+(+form.overnightFin||0))}</span></span>
                      </div>
                    )}
                    {(form.pnl||form.overnightFin)&&(
                      <div style={{padding:"5px 10px",background:"#080808",border:"1px solid #1a1a1a",marginBottom:8,fontSize:10,display:"flex",gap:20}}>
                      <span>P&L <span style={{color:+form.pnl>=0?"#58c99a":"#ed7070"}}>{form.pnl?fPnl(+form.pnl):"--"}</span></span>
                      {form.overnightFin&&<span>OVN FIN <span style={{color:+form.overnightFin>=0?"#58c99a":"#ed7070"}}>{fPnl(+form.overnightFin)}</span></span>}
                      {form.pnl&&form.overnightFin&&<span style={{fontWeight:"bold"}}>NET <span style={{color:(+form.pnl+(+form.overnightFin||0))>=0?"#58c99a":"#ed7070"}}>{fPnl(+form.pnl+(+form.overnightFin||0))}</span></span>}
                      </div>
                    )}
                    <div className="sec">PRE-TRADE READINESS — LINKED TO THE LIFE INDEX</div>
                    {(()=>{const score=linkedReadiness||1;const total=tradeLifeIndex?.total;const color=total===undefined?"#555":liColor(total);return <div style={{padding:"8px 10px",border:"1px solid #222",marginBottom:10}}>
                    <div style={{display:"flex",alignItems:"center",gap:10}}><span style={{fontSize:24,fontWeight:"bold",color,minWidth:28}}>{total===undefined?"—":score}</span><input type="range" min="1" max="10" step="1" value={score} disabled style={{flex:1,opacity:0.65}}/><span style={{fontSize:10,color:"#9aa7b4"}}>/10</span></div>
                    {tradeLifeIndex?<><div style={{fontSize:10,color,fontWeight:"bold",margin:"4px 0 4px"}}>{liGate(total)}</div><div style={{fontSize:10,color:"#777",marginBottom:6}}>Life Index: {total}/{liMax} on {form.date}. Readiness is derived from this saved pre-trade score.</div></>:<div style={{fontSize:10,color:"#efbb62",margin:"4px 0 8px"}}>No saved Life Index for {form.date}. Complete it in the H tab before saving this trade.</div>}
                    <label className="fl">TRADE-SPECIFIC READINESS NOTE (OPTIONAL)</label><input value={form.readinessNote||""} onChange={e=>F("readinessNote",e.target.value)} placeholder="e.g. unusual distraction or condition"/>
                    </div>})()}
                    <div className="frow">
                    {[["volatility","VOLATILITY",["Low","Normal","High"]],["newsImpact","NEWS",["None","Yellow","Orange","Red"]],["rules","RULES",["Yes","Partial","No"]]].map(([k,l,opts])=>(<div key={k}><label className="fl">{l}</label><select value={form[k]} onChange={e=>F(k,e.target.value)}>{opts.map(o=><option key={o}>{o}</option>)}</select></div>))}
                    </div>
                    <div style={{marginBottom:8}}><label className="fl" style={{marginBottom:4}}>EMOTION PRE</label><div style={{display:"flex",gap:4,flexWrap:"wrap"}}>{EMO.map(e=>(<button key={e} className={"esel"+(form.emoPre===e?" on":"")} onClick={()=>F("emoPre",e)}>{e.toUpperCase()}</button>))}</div></div>
                    <div style={{marginBottom:8}}><label className="fl" style={{marginBottom:4}}>EMOTION POST</label><div style={{display:"flex",gap:4,flexWrap:"wrap"}}>{EMO_POST.map(e=>(<button key={e} className={"esel"+(form.emoPost===e?" on":"")} onClick={()=>F("emoPost",e)}>{e.toUpperCase()}</button>))}</div></div>
                    <div style={{marginBottom:8}}><label className="fl">TAGS</label><input value={form.tags} onChange={e=>F("tags",e.target.value)} placeholder="#tte #ledge #elder"/></div>
                    <div className="sec">CHARTS — paste a link or upload a screenshot straight from your device</div>
                    <div className="frow">
                    <ChartField label={`HIGHER TIMEFRAME — ${tradeFrames[0]}`} value={form.chartHigher} onChange={v=>F("chartHigher",v)} placeholder="https://www.tradingview.com/..."/>
                    <ChartField label={`INTERMEDIATE TIMEFRAME — ${tradeFrames[1]}`} value={form.chartIntermediate} onChange={v=>F("chartIntermediate",v)} placeholder="https://www.tradingview.com/..."/>
                    <ChartField label={`ENTRY CHART — ${tradeEntryFrame}`} value={form.chartEntry} onChange={v=>F("chartEntry",v)} placeholder="https://www.tradingview.com/..."/>
                    <ChartField label={`EXIT CHART — ${tradeEntryFrame} AT CLOSE`} value={form.chartExit} onChange={v=>F("chartExit",v)} placeholder="chart at the moment you closed"/>
                    </div>
                    <div style={{marginBottom:10}}><label className="fl">NOTES</label><textarea value={form.notes} onChange={e=>F("notes",e.target.value)}/></div>
                    <div style={{display:"flex",gap:6}}><button className="btn bp" onClick={handleSave}>{editId?"UPDATE":"SAVE"}</button><button className="btn" onClick={()=>{setOpen(false);setEditId(null);setForm(BLANK);}}>CANCEL</button></div>
                    </div>
      )}
      <div className="panel">
      <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:10,flexWrap:"wrap"}}>
      <span className="ph" style={{marginBottom:0,flex:1}}>HISTORY — {filtered.length}{hasFilter?" (filtered)":""} / {trades.length}</span>
      <input value={fPair} onChange={e=>setFPair(e.target.value)} placeholder="Pair…" style={{width:72}}/>
      <select value={fDir} onChange={e=>setFDir(e.target.value)} style={{width:"auto",fontSize:10}}><option value="">ALL DIR</option><option>Long</option><option>Short</option></select>
      <select value={fOut} onChange={e=>setFOut(e.target.value)} style={{width:"auto",fontSize:10}}><option value="">ALL</option><option value="win">WIN</option><option value="loss">LOSS</option><option value="be">B/E</option></select>
      <select value={fSys} onChange={e=>setFSys(e.target.value)} style={{width:"auto",fontSize:10}}><option value="">ALL SYS</option>{SYSTEMS.map(s=><option key={s}>{s}</option>)}</select>
      <input value={fTag} onChange={e=>setFTag(e.target.value)} placeholder="#tag…" style={{width:72}}/>
      {hasFilter&&<button className="btn" onClick={()=>{setFPair("");setFDir("");setFOut("");setFSys("");setFTag("");}}>CLEAR</button>}
      {grouped.length>1&&<button className="btn" onClick={()=>setOpenMonths(new Set(grouped.map(([k])=>k)))}>EXPAND ALL</button>}
      {grouped.length>1&&<button className="btn" onClick={()=>setOpenMonths(new Set())}>COLLAPSE ALL</button>}
      </div>
      {!!filtered.length&&<div style={{fontSize:10,color:"#748291",letterSpacing:1,marginBottom:6}}>↑↓ / J K to move · ENTER to edit · ESC to clear — disabled while a filter box or the entry form is focused</div>}
      {!trades.length?(<div style={{color:"#748291",fontSize:10,textAlign:"center",padding:14}}>NO TRADES</div>):!filtered.length?(<div style={{color:"#9aa7b4",fontSize:10,textAlign:"center",padding:14}}>NO TRADES MATCH FILTER</div>):(
        <div>
        {grouped.map(([mk,arr])=>{
          const isOpen=openMonths.has(mk);
          const mWr=(wRate(arr)*100).toFixed(0),mR=totR(arr).toFixed(2);
          return(
            <div key={mk} style={{marginBottom:1}}>
            <div className="mhead" onClick={()=>toggleMonth(mk)}>
            <span className="mcaret">{isOpen?"▾":"▸"}</span>
            <span style={{color:"#f2a447",fontWeight:"bold",fontSize:10,letterSpacing:1}}>{monthLabel(mk)}</span>
            <span style={{color:"#9aa7b4",fontSize:10}}>{arr.length} trades</span>
            <span style={{color:+mWr>=50?"#58c99a":"#ed7070",fontSize:10}}>{mWr}% WR</span>
            <span style={{color:+mR>=0?"#58c99a":"#ed7070",fontSize:10,marginLeft:"auto"}}>{f2(mR)}R</span>
            </div>
            {isOpen&&(
              <div style={{overflowX:"auto"}}>
              <table><thead><tr>{["#","OPENED","CLOSED","PAIR","SYS","ENTRY TF","STACK","TRADE DIR","SETUP","ENTRY TYPE","SCORE","READY / LI","3SCR","R:R","RESULT","P&L","OVN FIN","NET P&L","EXIT REASON","VOL","NEWS","RULES","TAGS","HIGHER","INTERMEDIATE","ENTRY","EXIT",""].map((h,i)=><th key={i}>{h}</th>)}</tr></thead>
              <tbody>{arr.map((t,i)=>{const net=netD(t);const isSel=t.id===selId;const si=scoreInfo(t);const chartFrames=stackFrames(WATCH_TIMEFRAME_SETS.includes(t.watchTimeframes)?t.watchTimeframes:stackForEntryTf(t.timeframe));const chartEntryFrame=chartFrames[2];const chartHigher=t.chartHigher||t.chartWeekly||"",chartIntermediate=t.chartIntermediate||t.chartDaily||"",chartEntry=t.chartEntry||t.chartUrl||"",chartExit=t.chartExit||t.chartPost||"";return(
                <tr key={t.id} ref={el=>{rowRefs.current[t.id]=el;}} onClick={()=>setSelId(t.id)}
                style={isSel?{background:"#1a0f00",outline:"1px solid #f2a447",outlineOffset:"-1px",cursor:"pointer"}:{cursor:"pointer"}}>
                <td style={{color:isSel?"#f2a447":"#333"}}>{isSel?"▸":arr.length-i}</td><td style={{color:"#9aa7b4"}}>{t.date}</td><td style={{color:"#9aa7b4"}}>{t.closedDate||"—"}</td>
                <td style={{color:"#f2a447",fontWeight:"bold"}}>{t.pair}</td>
                <td><SysBadge sys={t.tradingSystem}/></td>
                <td style={{color:"#8794a1"}}>{chartEntryFrame}</td>
                <td style={{color:"#748291",fontSize:9,whiteSpace:"nowrap"}}>{t.watchTimeframes||stackForEntryTf(t.timeframe)}</td>
                <td><span className={t.direction==="Long"?"long":"short"}>{(t.direction||"").toUpperCase()}</span></td>
                <td style={{fontSize:10,color:"#f2a447"}}>{t.tradingSystem==="Elder"?elderSetupLabel(t):(t.rhType||"").replace(" Long","↑").replace(" Short","↓")}</td>
                <td><Badge type={t.entryType}/></td>
                <td style={{color:scoreTone(si)}}>{si.score}/{si.max}</td>
                <td style={{color:(+t.readiness)>=8?"#58c99a":(+t.readiness)>=6?"#efbb62":t.readiness?"#ed7070":"#555"}}>{t.readiness?`${t.readiness}/10 · ${t.lifeIndexTotal||"?"}/40`:"—"}</td>
                <td style={{color:t.tripleScreen==="3"?"#58c99a":t.tripleScreen==="2"?"#efbb62":"#ed7070"}}>{t.tripleScreen||"--"}/3</td>
                <td style={{color:t.rr&&+t.rr>=2?"#58c99a":t.rr&&+t.rr>0?"#efbb62":"#888"}}>{t.rr?t.rr+"x":"--"}</td>
                <td><span className={t.outcome}>{f2(+t.result||0)}R</span></td>
                <td style={{color:+t.pnl>=0?"#58c99a":"#ed7070"}}>{t.pnl?fPnl(t.pnl):"--"}</td>
                <td style={{color:+t.overnightFin>0?"#58c99a":+t.overnightFin<0?"#ed7070":"#333"}}>{t.overnightFin?fPnl(+t.overnightFin):"--"}</td>
                <td style={{color:net>=0?"#58c99a":"#ed7070",fontWeight:t.overnightFin?"bold":"normal"}}>{(t.pnl||t.overnightFin)?fPnl(net):"--"}</td>
                <td style={{fontSize:10,color:t.exitReason?"#f2a447":"#333"}}>{t.exitReason||"--"}</td>
                <td style={{fontSize:10,color:t.volatility==="High"?"#ed7070":t.volatility==="Low"?"#555":"#888"}}>{t.volatility||"--"}</td>
                <td style={{fontSize:10,color:t.newsImpact==="Red"?"#ed7070":t.newsImpact==="Orange"?"#f2a447":t.newsImpact==="Yellow"?"#efbb62":"#333"}}>{t.newsImpact||"--"}</td>
                <td style={{color:t.rules==="Yes"?"#58c99a":t.rules==="Partial"?"#efbb62":"#ed7070"}}>{t.rules}</td>
                <td style={{fontSize:10,color:"#9aa7b4",maxWidth:80,overflow:"hidden",textOverflow:"ellipsis"}}>{(t.tags||"").slice(0,16)}</td>
                <td>{chartHigher.length>4?<a href={chartHigher} title={`Higher timeframe — ${chartFrames[0]}`} target="_blank" rel="noopener noreferrer" style={{color:"#bb99ff",fontSize:10,textDecoration:"none",border:"1px solid #332255",padding:"1px 4px"}}>{chartFrames[0].toUpperCase()}↗</a>:<span style={{color:"#748291"}}>--</span>}</td>
                <td>{chartIntermediate.length>4?<a href={chartIntermediate} title={`Intermediate timeframe — ${chartFrames[1]}`} target="_blank" rel="noopener noreferrer" style={{color:"#00ffb3",fontSize:10,textDecoration:"none",border:"1px solid #003322",padding:"1px 4px"}}>{chartFrames[1].toUpperCase()}↗</a>:<span style={{color:"#748291"}}>--</span>}</td>
                <td>{chartEntry.length>4?<a href={chartEntry} title={`Entry chart — ${chartEntryFrame}`} target="_blank" rel="noopener noreferrer" style={{color:"#f2a447",fontSize:10,textDecoration:"none",border:"1px solid #332200",padding:"1px 4px"}}>ENTRY↗</a>:<span style={{color:"#748291"}}>--</span>}</td>
                <td>{chartExit.length>4?<a href={chartExit} title={`Exit chart — ${chartEntryFrame} at close`} target="_blank" rel="noopener noreferrer" style={{color:"#6db6e8",fontSize:10,textDecoration:"none",border:"1px solid #003344",padding:"1px 4px"}}>EXIT↗</a>:<span style={{color:"#748291"}}>--</span>}</td>
                <td><div style={{display:"flex",gap:3}}><button className="btn" style={{padding:"1px 5px",fontSize:10}} onClick={()=>{setForm(tradeFormFromRecord(t));setEditId(t.id);setOpen(true);}}>EDIT</button><button className="btn bd" onClick={async()=>{await saveTrades(trades.filter(x=>x.id!==t.id));showToast("DELETED");}}>DEL</button></div></td>
                </tr>
              );})}
              </tbody>
              </table>
              </div>
            )}
            </div>
          );
        })}
        </div>
      )}
      </div>
      </div>
    );
  }

  /* CHECKLIST — system-aware */
  function Checklist({checkLog,saveCheckLog,showToast}){
    const [sys,setSys]=useState("Joe Ross");
    const CHECKS=sys==="Elder"?CHECKS_ELDER:sys==="Hybrid"?[...CHECKS_ROSS,...CHECKS_ELDER.filter(c=>c.sec.startsWith("SCREEN")||c.sec.startsWith("IMPULSE")||c.sec.startsWith("VALUE")||c.sec.startsWith("EXIT"))]:CHECKS_ROSS;
    const [chks,setChks]=useState({});
    const tot=CHECKS.length,cnt=CHECKS.filter(c=>chks[c.id]).length,pct=Math.round(cnt/tot*100);
    const vColor=cnt===tot?"#58c99a":cnt>=tot-3?"#efbb62":"#ed7070";
    const verdict=cnt===tot?"CONFIRMED — EXECUTE":cnt>=tot-3?"BORDERLINE — REVIEW":"DO NOT TRADE";
    const secs=[...new Set(CHECKS.map(c=>c.sec))];
    return(
      <div className="g2" style={{alignItems:"start"}}>
      <div className="panel">
      <div className="ph">PRE-TRADE CHECKLIST</div>
      <div style={{display:"flex",gap:4,marginBottom:10}}>
      {SYSTEMS.map(s=>(<button key={s} className={"esel"+(sys===s?" on":"")} onClick={()=>{setSys(s);setChks({});}}>{s.toUpperCase()}</button>))}
      </div>
      <div style={{display:"flex",justifyContent:"space-between",marginBottom:6}}><span style={{fontSize:11,fontWeight:"bold",color:vColor}}>{verdict}</span><span style={{fontSize:10,color:"#9aa7b4"}}>{cnt}/{tot}</span></div>
      <div style={{height:4,background:"#111",marginBottom:12}}><div style={{width:pct+"%",height:4,background:vColor,transition:"width .3s"}}/></div>
      {secs.map(sec=>(<div key={sec} style={{marginBottom:12}}><div className="sec">{sec}</div>{CHECKS.filter(c=>c.sec===sec).map(c=>(<div key={c.id} style={{display:"flex",gap:8,padding:"5px 0",borderBottom:"1px solid #0f0f0f"}}><input type="checkbox" checked={!!chks[c.id]} onChange={e=>setChks(p=>({...p,[c.id]:e.target.checked}))} style={{width:12,height:12,accentColor:"#f2a447",flexShrink:0,marginTop:2}}/><span style={{fontSize:11,color:chks[c.id]?"#f2a447":"#555"}}>{c.text}</span></div>))}</div>))}
      <div style={{display:"flex",gap:6,marginTop:8}}><button className="btn bp" onClick={async()=>{await saveCheckLog([{date:today(),time:new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}),score:cnt,total:tot,sys},...checkLog].slice(0,100));showToast("LOGGED "+cnt+"/"+tot);}}>LOG</button><button className="btn" onClick={()=>setChks({})}>RESET</button></div>
      </div>
      <div className="panel">
      <div className="ph">HISTORY</div>
      {!checkLog.length?<div style={{color:"#748291",fontSize:10}}>NO HISTORY</div>:checkLog.slice(0,20).map((c,i)=>{const p=Math.round(c.score/(c.total||12)*100),col=c.score===(c.total||12)?"#58c99a":c.score>=(c.total||12)-3?"#efbb62":"#ed7070";return(<div key={i} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 0",borderBottom:"1px solid #0f0f0f"}}><span style={{fontSize:10,color:"#8794a1",minWidth:40}}>{c.sys==="Elder"?"ELD":"JR"}</span><span style={{fontSize:10,color:"#8794a1",minWidth:110}}>{c.date} {c.time}</span><div style={{flex:1,height:3,background:"#111"}}><div style={{width:p+"%",height:"100%",background:col}}/></div><span style={{fontSize:10,color:col,minWidth:30,textAlign:"right"}}>{c.score}/{c.total||12}</span></div>);})}
      </div>
      </div>
    );
  }

  /* REVIEW */
  function Review({reviews,saveReviews,showToast}){
    const [tab,setTab]=useState("daily");
    const [daily,setDaily]=useState({date:today(),vol:"Medium",best:"",mistakes:"",discipline:"Yes"});
    const [weekly,setWeekly]=useState({date:today(),bestSetup:"",lesson:"",avoid:""});
    return(
      <div>
      <div className="tabrow">{["daily","weekly"].map(t=>(<button key={t} className={"tb"+(tab===t?" on":"")} onClick={()=>setTab(t)}>{t.toUpperCase()}</button>))}</div>
      {tab==="daily"&&(<div className="g2" style={{alignItems:"start"}}>
      <div className="panel"><div className="ph">DAILY REVIEW</div>
      <div className="frow">
      <div><label className="fl">DATE</label><input type="date" value={daily.date} onChange={e=>setDaily(p=>({...p,date:e.target.value}))}/></div>
      <div><label className="fl">VOLATILITY</label><select value={daily.vol} onChange={e=>setDaily(p=>({...p,vol:e.target.value}))}>{["Low","Medium","High"].map(o=><option key={o}>{o}</option>)}</select></div>
      <div><label className="fl">DISCIPLINE</label><select value={daily.discipline} onChange={e=>setDaily(p=>({...p,discipline:e.target.value}))}>{["Yes","Mostly","No"].map(o=><option key={o}>{o}</option>)}</select></div>
      </div>
      {[["best","BEST SETUP"],["mistakes","MISTAKES — EARLY ENTRY? FOMO?"]].map(([k,l])=>(<div key={k} style={{marginBottom:8}}><label className="fl">{l}</label><textarea value={daily[k]||""} onChange={e=>setDaily(p=>({...p,[k]:e.target.value}))}/></div>))}
      <button className="btn bp" onClick={async()=>{await saveReviews({...reviews,daily:[daily,...reviews.daily].slice(0,60)});showToast("SAVED");}}>SAVE</button>
      </div>
      <div className="panel"><div className="ph">HISTORY</div>{!reviews.daily.length?<div style={{color:"#748291",fontSize:10}}>NO ENTRIES</div>:reviews.daily.slice(0,12).map((r,i)=>(<div key={i} style={{padding:"7px 0",borderBottom:"1px solid #111"}}><div style={{display:"flex",gap:8,marginBottom:2}}><span style={{color:"#f2a447",fontSize:10}}>{r.date}</span><span style={{fontSize:10,color:r.discipline==="Yes"?"#58c99a":"#ed7070"}}>{r.discipline}</span></div>{r.best&&<div style={{fontSize:10,color:"#888"}}>{r.best.slice(0,100)}</div>}{r.mistakes&&<div style={{fontSize:10,color:"#ed7070"}}>{r.mistakes.slice(0,80)}</div>}</div>))}</div>
      </div>)}
      {tab==="weekly"&&(<div className="g2" style={{alignItems:"start"}}>
      <div className="panel"><div className="ph">WEEKLY REVIEW</div>
      <div className="frow"><div><label className="fl">WEEK OF</label><input type="date" value={weekly.date} onChange={e=>setWeekly(p=>({...p,date:e.target.value}))}/></div></div>
      {[["bestSetup","BEST SETUP / ENTRY TYPE"],["lesson","KEY LESSON"],["avoid","CONDITIONS TO AVOID"]].map(([k,l])=>(<div key={k} style={{marginBottom:8}}><label className="fl">{l}</label><textarea value={weekly[k]||""} onChange={e=>setWeekly(p=>({...p,[k]:e.target.value}))}/></div>))}
      <button className="btn bp" onClick={async()=>{await saveReviews({...reviews,weekly:[weekly,...reviews.weekly].slice(0,30)});showToast("SAVED");}}>SAVE</button>
      </div>
      <div className="panel"><div className="ph">HISTORY</div>{!reviews.weekly.length?<div style={{color:"#748291",fontSize:10}}>NO ENTRIES</div>:reviews.weekly.slice(0,8).map((r,i)=>(<div key={i} style={{padding:"7px 0",borderBottom:"1px solid #111"}}><div style={{color:"#f2a447",fontSize:10,marginBottom:2}}>WEEK OF {r.date}</div>{r.lesson&&<div style={{fontSize:10,color:"#888"}}>{r.lesson.slice(0,100)}</div>}</div>))}</div>
      </div>)}
      </div>
    );
  }

  /* ANALYTICS */
  function RollingExpectancy({trades,n=20}){
    const sorted=[...trades].sort((a,b)=>(a.date||"").localeCompare(b.date||""));
    if(sorted.length<n+1)return(<div className="panel"><div className="ph">ROLLING {n}-TRADE EXPECTANCY</div><div style={{color:"#748291",fontSize:10,textAlign:"center",padding:20}}>Need {n+1}+ trades — have {sorted.length}</div></div>);
    const pts=sorted.map((_,i)=>{if(i<n-1)return null;return +expectancy(sorted.slice(i-n+1,i+1));}).filter(v=>v!==null);
    const W=540,H=100,pad=6,mn=Math.min(...pts,0),mx=Math.max(...pts,0),rng=mx-mn||1;
    const sx=i=>pad+i/(pts.length-1)*(W-pad*2),sy=v=>pad+(mx-v)/rng*(H-pad*2),zero=sy(0);
    const last=pts[pts.length-1],avg=(pts.reduce((s,v)=>s+v,0)/pts.length).toFixed(3);
    const trend=pts.length>=10?(pts.slice(-5).reduce((s,v)=>s+v,0)/5-pts.slice(-10,-5).reduce((s,v)=>s+v,0)/5).toFixed(3):null;
    return(
      <div className="panel">
      <div className="ph">ROLLING {n}-TRADE EXPECTANCY</div>
      <div style={{display:"flex",gap:20,marginBottom:10,flexWrap:"wrap"}}>
      <div><div style={{fontSize:10,color:"#9aa7b4",marginBottom:2}}>CURRENT</div><div style={{fontSize:22,fontWeight:"bold",color:last>=0?"#58c99a":"#ed7070"}}>{last>=0?"+":""}{last.toFixed(3)}R</div></div>
      <div><div style={{fontSize:10,color:"#9aa7b4",marginBottom:2}}>AVERAGE</div><div style={{fontSize:22,fontWeight:"bold",color:+avg>=0?"#58c99a":"#ed7070"}}>{+avg>=0?"+":""}{avg}R</div></div>
      {trend&&<div><div style={{fontSize:10,color:"#9aa7b4",marginBottom:2}}>5-TRADE TREND</div><div style={{fontSize:22,fontWeight:"bold",color:+trend>=0?"#58c99a":"#ed7070"}}>{+trend>=0?"↑":"↓"} {Math.abs(+trend).toFixed(3)}</div></div>}
      </div>
      <svg width={W} height={H}>
      <line x1={pad} y1={zero} x2={W-pad} y2={zero} stroke="#222" strokeDasharray="3,3"/>
      <text x={W-pad} y={zero-3} textAnchor="end" fill="#333" fontSize="8" fontFamily="Courier New">0</text>
      {pts.map((v,i)=>i===0?null:(<line key={i} x1={sx(i-1)} y1={sy(pts[i-1])} x2={sx(i)} y2={sy(v)} stroke={v>=0&&pts[i-1]>=0?"#58c99a":v<0&&pts[i-1]<0?"#ed7070":"#888"} strokeWidth="2"/>))}
      <circle cx={sx(pts.length-1)} cy={sy(last)} r="4" fill={last>=0?"#58c99a":"#ed7070"}/>
      </svg>
      <div style={{fontSize:10,color:"#748291",marginTop:6}}>Each point = expectancy of last {n} trades. Rising = edge improving. Falling = review system.</div>
      </div>
    );
  }
  function Analytics({trades, deposits}){
    const closedTrades=trades.filter(isClosedTrade);
    const [tab,setTab]=useState("overview");
    const mkBD=(keys,fn)=>keys.map(k=>{const arr=closedTrades.filter(t=>fn(t)===k),w=arr.filter(t=>t.outcome==="win").length;return{label:k,n:arr.length,wr:arr.length?(w/arr.length*100).toFixed(0):null,r:totR(arr).toFixed(2)};}).filter(x=>x.n>0);
    const DAYS=["MON","TUE","WED","THU","FRI"],MNTHS=["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
    const dayArr=i=>closedTrades.filter(t=>{if(!(t.closedDate||t.date))return false;const d=new Date((t.closedDate||t.date)+"T12:00:00").getDay();return(d===0?6:d-1)===i;});
    const mthArr=i=>closedTrades.filter(t=>(t.closedDate||t.date)&&new Date((t.closedDate||t.date)+"T12:00:00").getMonth()===i);
    const years=[...new Set(closedTrades.map(t=>(t.closedDate||t.date)?.slice(0,4)).filter(Boolean))].sort();
    const getWeeks=()=>{const m={};closedTrades.forEach(t=>{if(!(t.closedDate||t.date))return;const d=new Date((t.closedDate||t.date)+"T12:00:00"),dy=d.getDay(),diff=d.getDate()-dy+(dy===0?-6:1),ws=new Date(new Date(d).setDate(diff)).toISOString().slice(0,10);if(!m[ws])m[ws]=[];m[ws].push(t);});return Object.entries(m).sort((a,b)=>b[0].localeCompare(a[0])).slice(0,12).reverse();};
    const rulesData=["Yes","Partial","No"].map(v=>{const arr=closedTrades.filter(t=>t.rules===v),w=arr.filter(t=>t.outcome==="win").length;return{label:v==="Yes"?"FOLLOWED":v==="Partial"?"PARTIAL":"BROKEN",n:arr.length,wr:arr.length?(w/arr.length*100).toFixed(1):null,r:totR(arr).toFixed(2),color:v==="Yes"?"#58c99a":v==="Partial"?"#efbb62":"#ed7070"};});
    const monthMap={};closedTrades.forEach(t=>{if(!(t.closedDate||t.date))return;const m=(t.closedDate||t.date).slice(0,7);if(!monthMap[m])monthMap[m]={n:0,w:0,r:0,pnl:0};monthMap[m].n++;if(t.outcome==="win")monthMap[m].w++;monthMap[m].r+=+t.result||0;monthMap[m].pnl+=netD(t);});
    const bySystem=[...SYSTEMS.map(sys=>{const arr=closedTrades.filter(t=>(t.tradingSystem||"Joe Ross")===sys),w=arr.filter(t=>t.outcome==="win").length;return{label:sys,n:arr.length,wr:arr.length?(w/arr.length*100).toFixed(1):null,r:totR(arr).toFixed(2)};}),(()=>{const arr=closedTrades,w=arr.filter(t=>t.outcome==="win").length;return{label:"OVERALL",n:arr.length,wr:arr.length?(w/arr.length*100).toFixed(1):null,r:totR(arr).toFixed(2)};})()];
    const TABS=[["overview","OVERVIEW"],["system","BY SYSTEM"],["heatmap","HEATMAP"],["rules","RULES"],["exits","EXITS"],["rolling","ROLLING EXP"]];
    return(
      <div>
      <div className="tabrow">{TABS.map(([id,l])=>(<button key={id} className={"tb"+(tab===id?" on":"")} onClick={()=>setTab(id)}>{l}</button>))}</div>
      {tab==="overview"&&(<div><div className="kgrid" style={{marginBottom:1}}>
      <Kpi l="CLOSED TRADES" v={closedTrades.length} c="#f2a447"/>
      <Kpi l="WIN RATE" v={(wRate(closedTrades)*100).toFixed(1)+"%"} c={wRate(closedTrades)>=.5?"#58c99a":"#ed7070"}/>
      <Kpi l="TOTAL R" v={f2(totR(closedTrades))+"R"} c={totR(closedTrades)>=0?"#58c99a":"#ed7070"}/>
      <Kpi l="EXPECTANCY" v={expectancy(closedTrades)+"R"} c={+expectancy(closedTrades)>=0?"#58c99a":"#ed7070"}/>
      <Kpi l="PROFIT FACTOR" v={profitFactor(closedTrades)===Infinity?"∞":profitFactor(closedTrades).toFixed(2)} c={profitFactor(closedTrades)>=1.5?"#58c99a":profitFactor(closedTrades)>=1?"#efbb62":"#ed7070"}/>
      <Kpi l="MAX DRAWDOWN" v={f2(maxDD(closedTrades))+"R"} c="#ed7070"/>
      </div><div className="panel" style={{marginBottom:1}}><div className="ph">BY SESSION</div><BT rows={mkBD(SESSIONS,t=>t.session)}/></div><div className="panel" style={{marginBottom:1}}><div className="ph">CUMULATIVE R · ALL CLOSED TRADES</div><Sparkline trades={closedTrades} deposits={deposits||[]}/></div><div className="panel"><div className="ph">MONTHLY</div><table><thead><tr>{["MONTH","N","WIN%","TOTAL R","NET P&L"].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{Object.entries(monthMap).sort((a,b)=>b[0].localeCompare(a[0])).map(([m,d])=>(<tr key={m}><td style={{color:"#f2a447",fontWeight:"bold"}}>{m}</td><td>{d.n}</td><td style={{color:d.n&&d.w/d.n>=.5?"#58c99a":"#ed7070"}}>{d.n?(d.w/d.n*100).toFixed(0)+"%":"--"}</td><td style={{color:d.r>=0?"#58c99a":"#ed7070"}}>{f2(d.r)}R</td><td style={{color:d.pnl>=0?"#58c99a":"#ed7070"}}>{d.pnl?fPnl(d.pnl):"--"}</td></tr>))}</tbody></table></div></div>)}
      {tab==="system"&&(<div><div className="panel" style={{marginBottom:1}}><div className="ph">SYSTEMS + OVERALL — CLOSED TRADES</div><div className="g2">{[...SYSTEMS.map(sys=>({label:sys,arr:closedTrades.filter(t=>(t.tradingSystem||"Joe Ross")===sys)})),{label:"OVERALL",arr:closedTrades}].map(({label,arr})=>{const pf=profitFactor(arr);return <div key={label} style={{padding:10,borderBottom:"1px solid #111"}}><div style={{fontSize:10,letterSpacing:1,color:label==="OVERALL"?"#fff":"#f2a447",marginBottom:6}}>{label.toUpperCase()} · {arr.length} TRADES</div><div style={{fontSize:10,color:"#9aa7b4",lineHeight:2}}>WIN RATE <b style={{color:wRate(arr)>=.5?"#58c99a":"#ed7070"}}>{(wRate(arr)*100).toFixed(1)}%</b><br/>TOTAL R <b style={{color:totR(arr)>=0?"#58c99a":"#ed7070"}}>{f2(totR(arr))}R</b><br/>EXPECTANCY <b>{expectancy(arr)}R</b><br/>PROFIT FACTOR <b>{pf===Infinity?"∞":pf.toFixed(2)}</b><br/>MAX DRAWDOWN <b style={{color:"#ed7070"}}>{f2(maxDD(arr))}R</b></div></div>})}</div><div style={{marginTop:8}}><BT rows={bySystem}/></div></div><div className="g2" style={{marginBottom:1}}><div className="panel"><div className="ph">BY ELDER STRATEGY</div><BT rows={mkBD(ELDER_STRATS,t=>t.elderStrategy)}/></div><div className="panel"><div className="ph">BY MARKET STATE</div><BT rows={mkBD(MARKET_STATES,t=>t.marketState)}/></div></div><div className="g2" style={{marginBottom:1}}><div className="panel"><div className="ph">BY Rh TYPE (JOE ROSS)</div><BT rows={mkBD(RH_TYPES,t=>t.rhType).filter(r=>r.label!=="None")}/></div><div className="panel"><div className="ph">BY INTERMEDIATE IMPULSE COLOUR (ELDER / HYBRID)</div><BT rows={mkBD(["Green","Red","Blue"],t=>impColor(intermediateImp(t)))}/></div></div><div className="panel"><div className="ph">BY PIVOT WIDTH (JOE ROSS)</div><BT rows={mkBD(PIVOT_W,t=>t.pivotWidth)} colorFn={l=>l==="Tight"?"#58c99a":l==="Wide"?"#ed7070":null}/></div></div>)}
      {tab==="heatmap"&&(<div><div className="panel" style={{marginBottom:1}}><div className="ph">DAY OF WEEK</div><div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:4}}>{DAYS.map((d,i)=>(<HeatCell key={d} label={d} arr={dayArr(i)}/>))}</div></div><div className="panel" style={{marginBottom:1}}><div className="ph">CALENDAR MONTH</div><div style={{display:"grid",gridTemplateColumns:"repeat(6,1fr)",gap:4}}>{MNTHS.map((m,i)=>(<HeatCell key={m} label={m} arr={mthArr(i)}/>))}</div></div><div className="panel" style={{marginBottom:1}}><div className="ph">BY YEAR</div>{!years.length?<div style={{color:"#748291",fontSize:10}}>NO DATA</div>:<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(120px,1fr))",gap:4}}>{years.map(y=>(<HeatCell key={y} label={y} arr={closedTrades.filter(t=>(t.closedDate||t.date)?.startsWith(y))}/>))}</div>}</div><div className="panel"><div className="ph">WEEKLY (LAST 12 WEEKS)</div>{!getWeeks().length?<div style={{color:"#748291",fontSize:10}}>NO DATA</div>:<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(80px,1fr))",gap:4}}>{getWeeks().map(([wk,arr])=>(<HeatCell key={wk} label={wk.slice(5)} arr={arr}/>))}</div>}</div></div>)}
      {tab==="rules"&&(<div><div className="g3" style={{marginBottom:1}}>{rulesData.map(g=>(<div key={g.label} className="panel"><div className="ph">{g.label}</div>{g.n===0?<div style={{color:"#748291",fontSize:10}}>NO DATA</div>:<div><div style={{fontSize:28,fontWeight:"bold",color:g.color,marginBottom:4}}>{g.wr}%</div><div style={{fontSize:10,color:"#8794a1"}}>WIN RATE</div><div style={{height:1,background:"#111",margin:"8px 0"}}/><div style={{fontSize:13,color:+g.r>=0?"#58c99a":"#ed7070"}}>{f2(g.r)}R</div><div style={{fontSize:10,color:"#8794a1",marginTop:4}}>{g.n} TRADES</div></div>}</div>))}</div><div className="panel"><div className="ph">FULL BREAKDOWN</div><BT rows={rulesData.filter(r=>r.n>0)} colorFn={l=>l==="FOLLOWED"?"#58c99a":l==="BROKEN"?"#ed7070":"#efbb62"}/></div></div>)}
      {tab==="exits"&&(()=>{
        const sr=(label,arr)=>{const w=arr.filter(t=>t.outcome==="win").length;return{label,n:arr.length,wr:arr.length?(w/arr.length*100).toFixed(0):null,r:totR(arr).toFixed(2)};};
        const catRows=[["PLANNED","Planned"],["SIGNAL","Signal"],["NEGATIVE","Negative"]].map(([k,l])=>sr(l,closedTrades.filter(t=>exitCat(t.exitReason)===k))).filter(x=>x.n>0);
        const oldE=closedTrades.filter(t=>t.exitReason&&!exitCat(t.exitReason)),noE=closedTrades.filter(t=>!t.exitReason);
        if(oldE.length)catRows.push(sr("(Old entries, unclassified)",oldE));
        if(noE.length)catRows.push(sr("(Not logged)",noE));
        const reasonRows=mkBD(EXIT_REASONS,t=>exitKey(t.exitReason));
        [...new Set(oldE.map(t=>t.exitReason))].forEach(v=>reasonRows.push(sr("(old) "+v,oldE.filter(t=>t.exitReason===v))));
        if(noE.length)reasonRows.push(sr("(Not logged)",noE));
        const stopRows=mkBD(STOP_HANDLING,t=>t.stopHandling);
        const grey=l=>l.startsWith("(")?"#444":null;
        return(<div>
        <div className="panel" style={{marginBottom:1}}><div className="ph">BY EXIT CATEGORY</div>
        <div style={{fontSize:10,color:"#8794a1",marginBottom:8}}>Planned = set before entry. Signal = the trade told me. Negative = a mistake to eliminate (Elder's two negative exits: couldn't stand the pain, and a junk trade recognised after entry).</div>
        {catRows.length?<BT rows={catRows} colorFn={l=>l==="Negative"?"#ed7070":grey(l)}/>:<div style={{color:"#748291",fontSize:10,textAlign:"center",padding:14}}>NO EXIT REASONS LOGGED YET</div>}
        </div>
        <div className="panel" style={{marginBottom:1}}><div className="ph">BY EXIT REASON</div>
        <div style={{fontSize:10,color:"#8794a1",marginBottom:8}}>Older entries are folded into the matching new reason where the meaning is unambiguous.</div>
        {reasonRows.length?<BT rows={reasonRows} colorFn={grey}/>:<div style={{color:"#748291",fontSize:10,textAlign:"center",padding:14}}>NO EXIT REASONS LOGGED YET</div>}
        </div>
        <div className="panel"><div className="ph">STOP HANDLING</div>
        <div style={{fontSize:10,color:"#8794a1",marginBottom:8}}>Elder: move a stop only in the direction of the trade. Widening or removing one is a rule break.</div>
        {stopRows.length?<BT rows={stopRows} colorFn={l=>l.startsWith("Widened")||l.startsWith("Removed")?"#ed7070":null}/>:<div style={{color:"#748291",fontSize:10,textAlign:"center",padding:14}}>NOT LOGGED YET</div>}
        </div>
        </div>);
      })()}
      {tab==="rolling"&&<RollingExpectancy trades={closedTrades}/>}
      </div>
    );
  }

  /* GOALS */
  function Goals({trades,goals,saveGoals,settings,saveSettings,showToast,mTrades}){
    const [fg,setFg]=useState({...goals});const[fs,setFs]=useState({...settings});
    useEffect(()=>{setFg({...goals});},[JSON.stringify(goals)]);
    useEffect(()=>{setFs({...settings});},[JSON.stringify(settings)]);
    return(
      <div className="g2" style={{alignItems:"start"}}>
      <div className="panel">
      <div className="ph">TARGETS</div>
      {[["monthlyR","MONTHLY R TARGET","R"],["weeklyR","WEEKLY R TARGET","R"],["winRate","WIN RATE TARGET","%"],["monthlyTrades","MONTHLY TRADES",""]].map(([k,l,u])=>(<div key={k} style={{marginBottom:10}}><label className="fl">{l}</label><input type="number" step="any" value={fg[k]} onChange={e=>setFg(p=>({...p,[k]:+e.target.value||0}))}/></div>))}
      <button className="btn bp" style={{marginBottom:14}} onClick={async()=>{await saveGoals(fg);showToast("SAVED");}}>SAVE TARGETS</button>
      <div className="ph">LOSS LIMITS</div>
      {[["dailyLimit","DAILY LOSS LIMIT (R)"],["monthlyLimit","MONTHLY LOSS LIMIT (R)"]].map(([k,l])=>(<div key={k} style={{marginBottom:10}}><label className="fl">{l}</label><input type="number" step="0.5" value={fs[k]} onChange={e=>setFs(p=>({...p,[k]:+e.target.value||3}))}/></div>))}
      <button className="btn bp" onClick={async()=>{await saveSettings(fs);showToast("SAVED");}}>SAVE LIMITS</button>
      </div>
      <div className="panel">
      <div className="ph">THIS MONTH — {monthNow()}</div>
      <GoalBar label="R EARNED" cur={totR(mTrades)} tgt={goals.monthlyR} unit="R"/>
      <GoalBar label="WIN RATE" cur={+(wRate(mTrades)*100).toFixed(1)} tgt={goals.winRate} unit="%"/>
      <GoalBar label="TRADES" cur={mTrades.length} tgt={goals.monthlyTrades} unit=""/>
      </div>
      </div>
    );
  }

  /* AI REVIEW — calls your own serverless functions instead of hitting a
   *   provider directly, so no key ever reaches the browser. /api/ai-review
   *   proxies Anthropic (paid); /api/gemini-review proxies Gemini (has a free
   *   tier as of this writing — see api/gemini-review.js for the model/endpoint
   *   and README.md for how to get a key). */
  function AIReview({trades}){
    const [mode,setMode]=useState("general");const[output,setOutput]=useState("");const[busy,setBusy]=useState(false);
    const [provider,setProvider]=useState("gemini");
    const PROVIDERS=[["gemini","GEMINI (FREE TIER)"],["claude","CLAUDE"]];
    const MODES=[["general","GENERAL"],["tte","JOE ROSS ANALYSIS"],["elder","ELDER ANALYSIS"],["psychology","PSYCHOLOGY"],["risk","RISK"]];
    const analyze=async()=>{
      if(trades.length<3){setOutput("Need at least 3 trades.");return;}
      setBusy(true);setOutput("");
      const n=trades.length,wr=(wRate(trades)*100).toFixed(1),tr=totR(trades).toFixed(2),ex=expectancy(trades);
      const ross=trades.filter(t=>t.tradingSystem!=="Elder"),elder=trades.filter(t=>t.tradingSystem==="Elder");
      const tte=trades.filter(t=>t.entryType?.includes("TTE"));
      const base=`You are a professional trading coach reviewing a journal that blends two systems: (1) Joe Ross — Ross Hook (Rh) as primary trigger, Ledge/1-2-3/Congestion structures, TTE (enter before pivot breaks) vs Standard Breakout vs Pullback Re-entry; and (2) Elder's Triple Screen — weekly tide, daily wave, impulse system (green/blue/red bars gate entries), value zone (between fast/slow EMA) as the preferred entry area, and RSI/MACD divergence as an early-exit warning. Be specific and data-driven, max 350 words.\n\nSTATS: ${n} trades | WR: ${wr}% | R: ${tr}R | Expectancy: ${ex}R\nJoe Ross trades: ${ross.length} (${ross.length?(wRate(ross)*100).toFixed(0):"--"}%WR) | Elder trades: ${elder.length} (${elder.length?(wRate(elder)*100).toFixed(0):"--"}%WR) | TTE: ${tte.length}`;
      const prompts={general:base+"\n\nComprehensive review. Top 3 improvements.",tte:base+"\n\nFocus on the Joe Ross trades — Rh quality, pivot width, TTE vs Standard, re-entries.",elder:base+"\n\nFocus on the Elder trades — triple screen alignment, impulse system discipline, value-zone entries, divergence exits.",psychology:base+"\n\nEmotional patterns and impact.",risk:base+"\n\nRisk management and drawdown."};
      try{
        const endpoint=provider==="gemini"?"/api/gemini-review":"/api/ai-review";
        const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt:prompts[mode]})});
        const data=await res.json();
        if(data.error){setOutput("Error: "+(data.error.message||data.error));}
        else if(provider==="gemini"){setOutput(data.text||"(empty response)");}
        else{setOutput(data.content.filter(b=>b.type==="text").map(b=>b.text).join("\n"));}
      }catch(e){setOutput("Request failed: "+e.message);}
      setBusy(false);
    };
    return(
      <div className="panel">
      <div className="ph">AI TRADE COACH</div>
      <div style={{marginBottom:10}}>
      <label className="fl">PROVIDER</label>
      <div style={{display:"flex",gap:4}}>{PROVIDERS.map(([id,l])=>(<button key={id} className={"esel"+(provider===id?" on":"")} onClick={()=>setProvider(id)}>{l}</button>))}</div>
      </div>
      <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:10}}>{MODES.map(([id,l])=>(<button key={id} className={"esel"+(mode===id?" on":"")} onClick={()=>setMode(id)}>{l}</button>))}</div>
      <button className="btn bp" onClick={analyze} disabled={busy} style={{marginBottom:10}}>{busy?"ANALYZING...":"ANALYZE"}</button>
      {busy&&<div style={{color:"#8794a1",fontSize:10,textAlign:"center",padding:20,letterSpacing:3}}>PROCESSING {trades.length} TRADES...</div>}
      {output&&<div className="ai-out">{output}</div>}
      </div>
    );
  }

  /* POSITION SIZER — derives pip size and pip value from the pair itself.
   *   For a 6-letter FX pair BASE/QUOTE:
   *     pip size       = 0.01 if QUOTE is JPY, else 0.0001
   *     USD per pip per unit depends on where USD sits in the pair:
   *       QUOTE = USD  -> pipSize                      (EURUSD, GBPUSD, AUDUSD…)
   *       BASE  = USD  -> pipSize / price              (USDJPY, USDCHF, USDCAD…)
   *       cross        -> pipSize / (QUOTE units per 1 USD), which you supply
   *                       (EURJPY needs USDJPY, EURGBP needs 1/GBPUSD, etc.)
   *   Anything that isn't a 6-letter FX pair (metals, indices) can use the manual
   *   override, entered as USD per pip per 1 standard lot (100,000 units). */
  function PositionSizer(){
    const [bal,setBal]=useState(10000);const[rp,setRp]=useState(1);
    const [pair,setPair]=useState("");
    const [en,setEn]=useState("");const[sl,setSl]=useState("");const[tp,setTp]=useState("");
    const [crossRate,setCrossRate]=useState("");
    const [override,setOverride]=useState("");
    const [leverage,setLeverage]=useState("400"); // 400:1 on all instruments (confirmed with broker)
    const [spreadPips,setSpreadPips]=useState(""); // optional, e.g. 1.7

    const clean=pair.toUpperCase().replace(/[^A-Z]/g,"");
    const isFx=clean.length===6;
    const base=isFx?clean.slice(0,3):"",quote=isFx?clean.slice(3):"";
    const pipSize=quote==="JPY"?0.01:0.0001;
    const e=+en||0,s=+sl||0,t=+tp||0;
    const ra=(+bal||0)*(+rp||0)/100;

    let pipUsdPerUnit=null,method="";
    if(+override>0){pipUsdPerUnit=(+override)/100000;method="manual override";}
    else if(isFx&&quote==="USD"){pipUsdPerUnit=pipSize;method="USD is the quote currency";}
    else if(isFx&&base==="USD"&&e>0){pipUsdPerUnit=pipSize/e;method="USD is the base currency (uses entry price)";}
    else if(isFx&&+crossRate>0){pipUsdPerUnit=pipSize/(+crossRate);method=`cross pair (1 USD = ${crossRate} ${quote})`;}
    const needsCross=isFx&&quote!=="USD"&&base!=="USD"&&!(+override>0);

    const slDist=e&&s?Math.abs(e-s):0;
    const slPips=slDist?slDist/pipSize:0;
    const rr=e&&s&&t?(Math.abs(t-e)/Math.abs(e-s)):null;
    /* A long enters at the ask and is stopped out at the bid, so the real
     *     distance at risk is the stop distance plus the spread. */
    const effPips=slPips+(+spreadPips||0);
    const units=pipUsdPerUnit&&slPips?ra/(effPips*pipUsdPerUnit):null;
    /* USD notional of the position: exact when USD is base (units) or quote
     *     (units x price). For crosses it needs the base currency's USD rate,
     *     which isn't known here, so it stays blank rather than guessing. */
    const notionalUsd=units===null?null:(base==="USD"?units:(quote==="USD"&&e>0?units*e:null));
    const marginUsd=notionalUsd!==null&&+leverage>0?notionalUsd/(+leverage):null;
    const good=rr!==null&&rr>=2,bad=rr!==null&&rr<2;
    const fmtN=(v,d=2)=>v===null||!isFinite(v)?"--":v.toLocaleString(undefined,{minimumFractionDigits:d,maximumFractionDigits:d});

    return(
      <div>
      <div className="panel" style={{marginBottom:1}}><div className="ph">ACCOUNT</div><div className="frow"><div><label className="fl">BALANCE ($)</label><input type="number" value={bal} onChange={ev=>setBal(ev.target.value)}/></div><div><label className="fl">RISK %</label><input type="number" step="0.1" value={rp} onChange={ev=>setRp(ev.target.value)}/></div></div><div style={{padding:"8px 10px",background:"#0a0500",border:"1px solid #332200"}}><div style={{fontSize:10,color:"#554400",marginBottom:2}}>RISK AMOUNT</div><div style={{fontSize:22,color:"#f2a447",fontWeight:"bold"}}>${ra.toFixed(2)}</div></div></div>
      <div className="panel" style={{marginBottom:1}}><div className="ph">SETUP — STOP AT PIVOT</div>
      <div className="frow">
      <div><label className="fl">PAIR</label><input value={pair} onChange={ev=>setPair(ev.target.value)} placeholder="USDJPY"/></div>
      <div><label className="fl">ENTRY</label><input type="number" step="any" value={en} onChange={ev=>setEn(ev.target.value)}/></div>
      <div><label className="fl">STOP</label><input type="number" step="any" value={sl} onChange={ev=>setSl(ev.target.value)}/></div>
      <div><label className="fl">TAKE PROFIT</label><input type="number" step="any" value={tp} onChange={ev=>setTp(ev.target.value)}/></div>
      </div>
      {needsCross&&(
        <div className="frow">
        <div><label className="fl">1 USD = ? {quote}</label><input type="number" step="any" value={crossRate} onChange={ev=>setCrossRate(ev.target.value)} placeholder={quote==="JPY"?"e.g. 158.18":"e.g. 0.75"}/></div>
        <div style={{gridColumn:"span 2",fontSize:10,color:"#efbb62",alignSelf:"end",paddingBottom:6}}>{clean} is a cross pair, so USD per pip needs the {quote} rate against USD.</div>
        </div>
      )}
      {clean&&!isFx&&<div style={{fontSize:10,color:"#efbb62",marginTop:4}}>Not a 6-letter FX pair — enter a manual pip value below.</div>}
      <div className="frow" style={{marginTop:6}}>
      <div><label className="fl">SPREAD (pips, optional)</label><input type="number" step="any" value={spreadPips} onChange={ev=>setSpreadPips(ev.target.value)} placeholder="e.g. 1.7"/></div>
      <div><label className="fl">LEVERAGE (400 = 400:1)</label><input type="number" step="any" value={leverage} onChange={ev=>setLeverage(ev.target.value)} placeholder="from your broker"/></div>
      </div>
      <div className="frow" style={{marginTop:6}}>
      <div><label className="fl">MANUAL PIP VALUE (optional, $ per pip per std lot)</label><input type="number" step="any" value={override} onChange={ev=>setOverride(ev.target.value)} placeholder="leave blank to auto-calc"/></div>
      </div>
      {pipUsdPerUnit&&<div style={{fontSize:10,color:"#6db6e8",marginTop:4}}>Pip value: ${fmtN(pipUsdPerUnit*100000)} per standard lot · ${fmtN(pipUsdPerUnit*10000)} per 10k units — {method}</div>}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(120px,1fr))",gap:1,background:"#111",marginBottom:8}}>
      {[["SL PIPS",slPips?fmtN(slPips,1):"--","#f2a447"],
        ["R:R",rr!==null?fmtN(rr)+"x":"--",good?"#58c99a":bad?"#ed7070":"#f2a447"],
           ["UNITS",units!==null?wholeUnits(units).toLocaleString():"--","#58c99a"],
           ["STD LOTS",units!==null?fmtN(units/100000):"--","#58c99a"],
           ["MINI LOTS",units!==null?fmtN(units/10000):"--","#6db6e8"],
           ["MICRO LOTS",units!==null?fmtN(units/1000):"--","#888"],
           ["NOTIONAL (USD)",notionalUsd!==null?"$"+fmtN(notionalUsd,0):"--","#efbb62"],
           ["EST. MARGIN",marginUsd!==null?"$"+fmtN(marginUsd):"--","#efbb62"]].map(([l,v,c])=>(<div key={l} style={{background:"#0a0a0a",padding:"8px 10px"}}><div style={{fontSize:10,color:"#8794a1",marginBottom:2}}>{l}</div><div style={{fontSize:16,fontWeight:"bold",color:c}}>{v}</div></div>))}
           </div>
           {units!==null&&(base==="USD"
             ? <div style={{fontSize:10,color:"#9aa7b4",marginBottom:8}}>USD is the base currency, so for a broker that takes the amount in USD, enter about {wholeUnits(units).toLocaleString()}.{+spreadPips>0?` Sized with a ${spreadPips}-pip spread included in the risk.`:" Add the spread above to include it in the risk."}</div>
             : <div style={{fontSize:10,color:"#efbb62",marginBottom:8}}>USD is not the base currency here, so units and USD notional differ{notionalUsd!==null?` (about ${wholeUnits(units).toLocaleString()} ${base} units = $${fmtN(notionalUsd,0)})`:""}. Check on your broker's ticket whether its amount box expects units or USD value before entering this.</div>)}
             {bad&&<div style={{padding:"7px 10px",background:"#1a0000",border:"1px solid #440000",fontSize:10,color:"#ed7070"}}>R:R BELOW 1:2 — SKIP.</div>}
             {good&&<div style={{padding:"7px 10px",background:"#001a00",border:"1px solid #004400",fontSize:10,color:"#58c99a"}}>R:R CLEARS 1:2 — SETUP QUALIFIES.</div>}
             </div>
    );
  }

  /* WATCHLIST — one card per pair per timeframe stack. Statuses: Waiting -> Armed -> Triggered, or Dead. The rule check is computed
   *   from the screens and shown next to the status you set, so a pair marked Armed that the rules say isn't gets flagged. */
  function Watchlist({watch,saveWatch,journalBalance,onOpenTrade,showToast}){
    const rows=watch.rows||[];
    const [clockNow,setClockNow]=useState(()=>new Date());
    useEffect(()=>{
      const timer=setInterval(()=>setClockNow(new Date()),15000);
      return()=>clearInterval(timer);
    },[]);
    const [activeStack,setActiveStack]=useState(WATCH_TIMEFRAME_SETS[0]);
    const [newPair,setNewPair]=useState("");
    const equity=+watch.equity>0?+watch.equity:(journalBalance>0?journalBalance:0);
    const stackRows=rows.filter(r=>(r.timeframeSet||WATCH_TIMEFRAME_SETS[0])===activeStack);
    const upd=(id,k,v)=>saveWatch({...watch,rows:rows.map(r=>r.id===id?{...r,[k]:v}:r)});
    const add=()=>{
      const pair=newPair.toUpperCase().replace(/[^A-Z]/g,"");
      if(!pair){showToast("ENTER A PAIR");return;}
      if(rows.some(r=>(r.timeframeSet||WATCH_TIMEFRAME_SETS[0])===activeStack&&String(r.pair||"").toUpperCase()===pair)){showToast("ALREADY IN THIS STACK");return;}
      saveWatch({...watch,rows:[...rows,{id:Date.now()+Math.random(),pair,timeframeSet:activeStack,side:"",wImp:"",dImp:"",stoch:"",status:"Waiting",trigger:"",stop:"",target:"",notes:""}]});
      setNewPair("");
    };
    const del=id=>saveWatch({...watch,rows:rows.filter(r=>r.id!==id)});
    const now=clockNow;
    const nArmed=stackRows.filter(r=>r.status==="Armed").length,nWait=stackRows.filter(r=>r.status==="Waiting").length;
    const nDue=stackRows.filter(r=>r.status!=="Dead"&&new Date(defaultWatchCheck(r.timeframeSet||WATCH_TIMEFRAME_SETS[0],now)).getTime()-now.getTime()<=60*60*1000).length;
    const fp=v=>String(+(+v).toFixed(5));
    const S=(r,k,opts)=>(<select value={r[k]||""} onChange={e=>upd(r.id,k,e.target.value)}><option value="">--</option>{opts.map(o=><option key={o}>{o}</option>)}</select>);
    return(
      <div>
      <div className="tabrow">{WATCH_TIMEFRAME_SETS.map((stack,i)=>{const count=rows.filter(r=>(r.timeframeSet||WATCH_TIMEFRAME_SETS[0])===stack).length;return <button key={stack} className={"tb"+(activeStack===stack?" on":"")} onClick={()=>setActiveStack(stack)}>{i+1}. {stack.toUpperCase()} ({count})</button>;})}</div>
      <div className="kgrid" style={{marginBottom:1}}>
      <Kpi l="ARMED" v={nArmed} c="#58c99a"/>
      <Kpi l="WAITING" v={nWait} c="#efbb62"/>
      <Kpi l="CHECKS IN NEXT HOUR" v={nDue} c={nDue?"#f2a447":"#444"}/>
      <Kpi l="PAIRS IN STACK" v={stackRows.length} c={stackRows.length>6?"#ed7070":"#f2a447"}/>
      </div>
      <div className="panel">
      <div className="ph">WATCHLIST — FX PAIRS ONLY</div>
      <div style={{fontSize:10,color:"#9aa7b4",marginBottom:8,lineHeight:1.5}}>Assign each pair to a three-screen stack: Weekly / Daily / 4hr, Daily / 4hr / 1hr, or 4hr / 1hr / 15min. The first screen sets direction; the second tracks impulse and Stochastic; the third is the entry timeframe. Candle starts use local time: Daily at 03:00; 4hr at 03:00, 07:00, 11:00, 15:00, 19:00 and 23:00; 1hr on the hour.</div>
      <div className="frow">
      <div><label className="fl">ADD A PAIR</label><input value={newPair} onChange={e=>setNewPair(e.target.value)} onKeyDown={e=>e.key==="Enter"&&add()} placeholder="EURUSD"/></div>
      <div><label className="fl">ACCOUNT EQUITY ($) — FROM YOUR BROKER APP</label><input type="number" step="any" value={watch.equity||""} onChange={e=>saveWatch({...watch,equity:e.target.value})} placeholder={journalBalance>0?"blank = journal balance $"+journalBalance.toFixed(2):"enter your equity"}/></div>
      </div>
      <button className="btn bp" onClick={add}>ADD</button>
      {stackRows.length>6&&<div style={{fontSize:10,color:"#ed7070",marginTop:8}}>More than six pairs in this stack — consider dropping the least useful.</div>}
      </div>
      {!stackRows.length&&<div className="panel" style={{color:"#748291",fontSize:10,textAlign:"center",padding:18}}>NO PAIRS IN THIS STACK — ADD A PAIR ABOVE</div>}
      {stackRows.map(r=>{
        const chk=watchCheck(r),plan=watchPlan(r),size=watchSize(r,equity),dir=watchDir(r);
        const cadence=watchCheckCadence(r.timeframeSet||WATCH_TIMEFRAME_SETS[0]);
        const nextCheck=defaultWatchCheck(r.timeframeSet||WATCH_TIMEFRAME_SETS[0],now);
        const warn=[...plan.warnings];
        if(r.status==="Armed"&&chk.state!=="ARMED")warn.push("Marked Armed, but the rules say "+chk.state+": "+chk.reasons[0]);
        if(r.status==="Armed"&&(!r.trigger||!r.stop||!r.target))warn.push("Armed with no written plan: add the trigger, stop and target.");
        if(size&&size.units!==null&&wholeUnits(size.units)<1)warn.push("At "+RISK_PCT+"% risk this stop allows less than one unit.");
        return(
          <div key={r.id} className="panel" style={{borderLeft:"3px solid "+chk.tone,opacity:r.status==="Dead"?0.55:1}}>
          <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap",marginBottom:8}}>
          <span style={{fontSize:15,fontWeight:"bold",color:"#f2a447"}}>{r.pair}</span>
          <span className="chip" style={{border:"1px solid "+chk.tone,color:chk.tone}}>{chk.state}</span>
          <span className="chip" style={{border:"1px solid #333",color:"#aaa"}}>{watchFrames(r).join(" → ")}</span>
          <span className="chip" title="Automatically advances to the next candle open in your local timezone" style={{border:"1px solid #5b4a2e",color:"#ddb76f"}}>NEXT {formatWatchCheck(nextCheck)} LOCAL</span>
          <span style={{marginLeft:"auto",display:"flex",gap:4,alignItems:"center"}}><label className="fl" style={{margin:0}}>STATUS</label><select value={r.status} onChange={e=>upd(r.id,"status",e.target.value)} style={{width:"auto"}}>{WATCH_STATUS.map(o=><option key={o}>{o}</option>)}</select></span>
          </div>
          <div style={{fontSize:10,color:"#666",marginBottom:8}}>{chk.reasons[0]}</div>
          <div className="frow">
          <div><label className="fl">TRADE DIRECTION ({watchFrames(r)[0]})</label>{S(r,"side",WATCH_SIDES)}</div>
          <div><label className="fl">IMPULSE ({watchFrames(r)[0]})</label>{S(r,"wImp",WATCH_IMP)}</div>
          <div><label className="fl">IMPULSE ({watchFrames(r)[1]})</label>{S(r,"dImp",WATCH_IMP)}</div>
          <div><label className="fl">STOCHASTIC EXTREME ({watchFrames(r)[1]})</label>{S(r,"stoch",WATCH_STOCH)}</div>
          </div>
          <div className="frow">
          <div><label className="fl">ENTRY / TRIGGER PRICE</label><input type="number" step="any" value={r.trigger} onChange={e=>upd(r.id,"trigger",e.target.value)}/></div>
          <div><label className="fl">STOP LOSS</label><input type="number" step="any" value={r.stop} onChange={e=>upd(r.id,"stop",e.target.value)}/></div>
          <div><label className="fl">TAKE PROFIT ({watchFrames(r)[0].toUpperCase()} CHART)</label><input type="number" step="any" value={r.target} onChange={e=>upd(r.id,"target",e.target.value)}/></div>
          <div><label className="fl">NEXT CHECK · {cadence.label}</label><input type="text" value={formatWatchCheck(nextCheck)+" LOCAL"} readOnly title={"Automatically calculated: "+cadence.interval+"."}/></div>
          </div>
          {(plan.rr!==null||size)&&(
            <div style={{fontSize:10,color:"#888",marginBottom:8,lineHeight:1.6}}>
            {plan.rr!==null&&<span>R:R <b style={{color:plan.rr>=2?"#58c99a":"#ed7070"}}>{plan.rr.toFixed(2)}x</b> </span>}
            {size&&size.units!==null&&<span>· {RISK_PCT}% of ${equity.toFixed(2)} = ${size.riskUsd.toFixed(2)} risk, about <b style={{color:"#ddd"}}>{wholeUnits(size.units)}</b> units ({size.stopPips.toFixed(1)}-pip stop, before the spread)</span>}
            {size&&size.units===null&&<span>· {size.note}</span>}
            </div>
          )}
          {warn.map((w,i)=>(<div key={i} style={{fontSize:10,color:"#ff8877",marginBottom:2}}>⚠ {w}</div>))}
          <div style={{marginTop:6}}><label className="fl">NOTES</label><input value={r.notes||""} onChange={e=>upd(r.id,"notes",e.target.value)} placeholder="what you're waiting for"/></div>
          <div style={{display:"flex",gap:6,marginTop:8}}>
          <button className="btn bp" disabled={!dir} onClick={()=>onOpenTrade(watchDraft(r,size&&size.units))} title={dir?"":"Set the higher timeframe direction first"}>OPEN AS TRADE</button>
          <button className="btn bd" onClick={()=>del(r.id)}>REMOVE</button>
          </div>
          </div>
        );
      })}
      </div>
    );
  }

  /* LIFE INDEX */
  function LifeIndexLogger({lifeLog,saveLifeLog,showToast}){
    const [liSel,setLiSel]=useState({});
    const [liDate,setLiDate]=useState(today());
    const totalLI=liScore(liSel);
    const todayLI=lifeLog.find(e=>e.date===today());
    const handleSaveLI=async()=>{
      const allMetrics=LI_DOMAINS.flatMap(d=>d.metrics.map(m=>m.id));
      if(allMetrics.some(id=>liSel[id]===undefined)){showToast("COMPLETE ALL METRICS");return;}
      const entry={date:liDate,id:Date.now(),selections:{...liSel},total:totalLI,domains:Object.fromEntries(LI_DOMAINS.map(d=>[d.id,liDomScore(d,liSel)]))};
      await saveLifeLog([entry,...lifeLog.filter(e=>e.date!==liDate)].slice(0,90));showToast("LIFE INDEX SAVED");
    };
    const loadLIEntry=entry=>{if(entry)setLiSel({...entry.selections});};
    return(
      <div>
      <div className="panel" style={{marginBottom:1}}>
      <div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>
      <div><label className="fl">DATE</label><input type="date" value={liDate} onChange={e=>{setLiDate(e.target.value);const prev=lifeLog.find(x=>x.date===e.target.value);if(prev)loadLIEntry(prev);else setLiSel({});}} style={{width:140}}/></div>
      <div style={{flex:1,textAlign:"center"}}>
      <div style={{fontSize:11,color:"#9aa7b4",marginBottom:2}}>TOTAL SCORE</div>
      <div style={{fontSize:32,fontWeight:"bold",color:liColor(totalLI)}}>{totalLI}<span style={{fontSize:14,color:"#748291"}}>/{liMax}</span></div>
      </div>
      <div style={{textAlign:"right"}}>
      <div style={{fontSize:11,fontWeight:"bold",color:liColor(totalLI),letterSpacing:1,marginBottom:4}}>{liGate(totalLI)}</div>
      <div style={{display:"flex",gap:6,justifyContent:"flex-end"}}>
      <button className="btn bp" onClick={handleSaveLI}>SAVE</button>
      {todayLI&&<button className="btn" onClick={()=>loadLIEntry(todayLI)}>LOAD TODAY</button>}
      </div>
      </div>
      </div>
      <div className="li-score-grid" style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:8,marginTop:10}}>
      {LI_DOMAINS.map(d=>{const ds=liDomScore(d,liSel);const pct=ds/d.max*100;return(<div key={d.id}><div style={{display:"flex",justifyContent:"space-between",fontSize:10,color:"#8794a1",marginBottom:2}}><span style={{color:d.color}}>{d.label}</span><span>{ds}/{d.max}</span></div><div style={{height:3,background:"#111"}}><div style={{width:pct+"%",height:3,background:d.color,transition:"width .2s"}}/></div></div>);})}
      </div>
      </div>
      <div className="li-domain-grid" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:1,background:"#111",marginBottom:1}}>
      {LI_DOMAINS.map(d=>(
        <div key={d.id} className="panel">
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
        <span style={{fontSize:10,letterSpacing:2,color:d.color,fontWeight:"bold"}}>{d.label}</span>
        <span style={{fontSize:16,fontWeight:"bold",color:liColor(liDomScore(d,liSel)/d.max*40)}}>{liDomScore(d,liSel)}<span style={{fontSize:10,color:"#748291"}}>/{d.max}</span></span>
        </div>
        {d.metrics.map(m=>(
          <div key={m.id} style={{marginBottom:10}}>
          <div style={{fontSize:10,color:"#9aa7b4",marginBottom:4,letterSpacing:1}}>{m.label.toUpperCase()}</div>
          <div style={{display:"flex",gap:3,flexWrap:"wrap"}}>
          {m.opts.map(([label,pts])=>(
            <button key={label} onClick={()=>setLiSel(p=>({...p,[m.id]:pts}))}
            style={{padding:"2px 6px",border:"1px solid "+(liSel[m.id]===pts?d.color:"#222"),background:liSel[m.id]===pts?"#0a0a0a":"transparent",color:liSel[m.id]===pts?d.color:"#9aa7b4",fontSize:10,cursor:"pointer",fontFamily:"monospace",transition:"all .1s"}}>
            {label} <span style={{color:"#748291",fontSize:10}}>({pts})</span>
            </button>
          ))}
          </div>
          </div>
        ))}
        </div>
      ))}
      </div>
      {lifeLog.length>0&&(
        <div className="panel">
        <div className="ph">HISTORY</div>
        <table><thead><tr>{["DATE","TOTAL","SLEEP","PHYSICAL","MIND","FINANCIAL","GATE"].map(h=><th key={h}>{h}</th>)}</tr></thead>
        <tbody>{lifeLog.slice(0,14).map((e,i)=>(
          <tr key={i} style={{cursor:"pointer"}} onClick={()=>{setLiDate(e.date);loadLIEntry(e);}}>
          <td style={{color:"#f2a447"}}>{e.date}</td>
          <td style={{color:liColor(e.total),fontWeight:"bold"}}>{e.total}/{liMax}</td>
          {LI_DOMAINS.map(d=>(<td key={d.id} style={{color:d.color}}>{e.domains?.[d.id]??"-"}/{d.max}</td>))}
          <td style={{color:liColor(e.total),fontSize:10}}>{e.total>=32?"OPTIMAL":e.total>=24?"GOOD":e.total>=16?"MARGINAL":"POOR"}</td>
          </tr>
        ))}</tbody>
        </table>
        </div>
      )}
      </div>
    );
  }

  /* Reusable grid-texture background, matching the terminal aesthetic — pure
   *   CSS (repeating-linear-gradient), no image asset needed. */
  const gridBg={
    backgroundColor:"#0b0f14",
    backgroundImage:
    "linear-gradient(rgba(242,164,71,0.025) 1px, transparent 1px),"+
    "linear-gradient(90deg, rgba(242,164,71,0.025) 1px, transparent 1px)",
    backgroundSize:"40px 40px",
  };

  /* ── LANDING PAGE ──
   *   Public page at "/". Explains the journal before the sign-in wall rather
   *   than dropping a first-time visitor straight into a login form. Purely
   *   informational — no auth logic lives here. */
  function LandingPage({onEnter}){
    const FEATURES=[
      {label:"JOE ROSS",title:"Structure first.",body:"Ross Hook, 1-2-3, Ledge and TTE entries — tagged with pivot width and attempt count so you can see which structures actually hold up."},
      {label:"ELDER",title:"Triple screen, enforced.",body:"Weekly tide, daily wave, impulse system and value-zone entries — scored automatically, not just logged after the fact."},
      {label:"HYBRID",title:"Earn the label.",body:"A trade only counts as Hybrid if both systems' conditions were genuinely required — an honesty check keeps the bucket clean."},
    ];
    return(
      <div style={{...gridBg,minHeight:"100vh",color:"#eee",fontFamily:"Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif",display:"flex",flexDirection:"column"}}>
      <div style={{maxWidth:760,margin:"0 auto",padding:"80px 24px 60px",flex:1}}>
      <div style={{fontSize:10,letterSpacing:4,color:"#f2a447",marginBottom:18}}>JOE ROSS · ELDER · DISCIPLINE</div>
      <h1 style={{fontSize:"clamp(32px,6vw,52px)",lineHeight:1.15,fontWeight:700,margin:"0 0 20px",color:"#fff"}}>
      Trade the system.<br/>
      <span style={{color:"#f2a447"}}>Journal</span> the truth.
      </h1>
      <p style={{fontSize:15,lineHeight:1.7,color:"#999",maxWidth:560,marginBottom:32}}>
      Check every setup against Ross structure and Elder's triple screen, tag which system actually drove the entry,
      and see your edge in R — not vibes. Hybrid trades have to earn the label.
      </p>
      <button onClick={onEnter} style={{padding:"12px 28px",border:"1px solid #f2a447",background:"#f2a447",color:"#000",fontWeight:"bold",fontSize:13,letterSpacing:1,cursor:"pointer",fontFamily:"inherit",marginBottom:56}}>
      OPEN THE JOURNAL →
      </button>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:1,background:"#1a1a1a"}}>
      {FEATURES.map(f=>(
        <div key={f.label} style={{background:"#0a0a0a",padding:"20px 18px"}}>
        <div style={{fontSize:10,letterSpacing:2,color:"#f2a447",marginBottom:10}}>{f.label}</div>
        <div style={{fontSize:14,fontWeight:600,color:"#fff",marginBottom:8}}>{f.title}</div>
        <div style={{fontSize:12,lineHeight:1.6,color:"#777"}}>{f.body}</div>
        </div>
      ))}
      </div>
      </div>
      <div style={{textAlign:"center",padding:"18px 0",fontSize:10,color:"#748291",letterSpacing:1}}>RH + ELDER JOURNAL</div>
      </div>
    );
  }

  /* ── AUTH GATE ──
   *   Wraps the journal with Supabase auth. The journal itself (JournalApp)
   *   renders only once a session exists, since the kv table's RLS policies
   *   need auth.uid() to know whose rows to return.
   *
   *   Routing is a minimal hand-rolled pathname switch (no router dependency):
   *   "/" shows the landing page, "/app" shows sign-in (or the journal, if
   *   already signed in). vercel.json rewrites every path to index.html so a
   *   direct visit/refresh on "/app" still loads the SPA instead of 404ing. */
  function AuthGate(){
    const [session,setSession]=useState(undefined); // undefined = loading, null = signed out
    const [syncStatus,setSyncStatus]=useState({state:"checking",pendingCount:0,error:""});
    const [view,setView]=useState(()=>window.location.pathname.startsWith("/app")?"signin":"landing");
    const [mode,setMode]=useState("signin"); // signin | signup
    const [email,setEmail]=useState("");
    const [password,setPassword]=useState("");
    const [err,setErr]=useState("");
    const [busy,setBusy]=useState(false);
    const [notice,setNotice]=useState("");

    useEffect(()=>{
      supabase.auth.getSession().then(({data})=>setSession(data.session));
      const {data:sub}=supabase.auth.onAuthStateChange((_event,s)=>setSession(s));
      return()=>sub.subscription.unsubscribe();
    },[]);

    useEffect(()=>{
      const userId=session?.user?.id;
      if(!userId)return;
      let active=true;
      const update=e=>{
        if(e.detail?.userId===userId&&active)setSyncStatus(e.detail);
      };
        const online=()=>{
          setSyncStatus(s=>({...s,state:"syncing",error:""}));
          syncPending(userId,{pull:true});
        };
        const refresh=()=>{
          if(navigator.onLine&&document.visibilityState==="visible")syncPending(userId,{pull:true});
        };
        const offline=()=>publishSyncState(userId,"offline");
        window.addEventListener("journal-sync-state",update);
        window.addEventListener("online",online);
        window.addEventListener("focus",refresh);
        document.addEventListener("visibilitychange",refresh);
        window.addEventListener("offline",offline);
        localPending(userId).then(rows=>{
          if(active)setSyncStatus({state:navigator.onLine?(rows.length?"pending":"synced"):"offline",pendingCount:rows.length,error:""});
        }).catch(error=>{
          if(active)setSyncStatus({state:"error",pendingCount:0,error:error?.message||String(error)});
        });
        if(navigator.onLine)syncPending(userId);
        return()=>{
          active=false;
          window.removeEventListener("journal-sync-state",update);
          window.removeEventListener("online",online);
          window.removeEventListener("focus",refresh);
          document.removeEventListener("visibilitychange",refresh);
          window.removeEventListener("offline",offline);
        };
    },[session?.user?.id]);

    useEffect(()=>{
      const onPop=()=>setView(window.location.pathname.startsWith("/app")?"signin":"landing");
      window.addEventListener("popstate",onPop);
      return()=>window.removeEventListener("popstate",onPop);
    },[]);

    const enterApp=()=>{window.history.pushState({},"", "/app");setView("signin");};
    const backToLanding=()=>{window.history.pushState({},"", "/");setView("landing");};

    const submit=async e=>{
      e.preventDefault();
      setErr("");setNotice("");setBusy(true);
      try{
        if(supabaseConfigError){setErr(supabaseConfigError);return;}
        const {error}=mode==="signin"
        ? await supabase.auth.signInWithPassword({email,password})
        : await supabase.auth.signUp({email,password});
        if(error){setErr(error.message);return;}
        if(mode==="signup")setNotice("Check your email to confirm your account, then sign in.");
      }catch(e2){
        setErr("Unexpected error: "+(e2?.message||String(e2)));
      }finally{
        setBusy(false);
      }
    };

    const signInGoogle=async()=>{
      setErr("");
      if(supabaseConfigError){setErr(supabaseConfigError);return;}
      try{
        const {error}=await supabase.auth.signInWithOAuth({
          provider:"google",
          options:{redirectTo:window.location.origin+"/app"},
        });
        if(error)setErr(error.message);
        // on success the browser navigates away to Google, then back — no
        // further local state change needed here.
      }catch(e2){
        setErr("Google sign-in failed: "+(e2?.message||String(e2)));
      }
    };

    if(session===undefined){
      return(<div style={{...gridBg,height:"100vh",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif",color:"#8794a1"}}>LOADING…</div>);
    }

    if(!session&&view==="landing"){
      return <LandingPage onEnter={enterApp}/>;
    }

    if(!session){
      return(
        <div style={{...gridBg,minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif",color:"#f2a447"}}>
        <form onSubmit={submit} style={{width:340,maxWidth:"calc(100vw - 32px)",background:"#111820",border:"1px solid #26323e",borderRadius:9,padding:24,boxShadow:"0 16px 48px rgba(0,0,0,.28)"}}>
        <button type="button" onClick={backToLanding} style={{background:"none",border:"none",color:"#9aa7b4",fontSize:10,letterSpacing:1,cursor:"pointer",fontFamily:"inherit",padding:0,marginBottom:14}}>← BACK</button>
        <div style={{fontSize:10,letterSpacing:4,color:"#8794a1",marginBottom:4}}>JOE ROSS + ELDER</div>
        <div style={{fontSize:16,letterSpacing:3,marginBottom:18}}>TRADING JOURNAL</div>

        <button type="button" onClick={signInGoogle}
        style={{width:"100%",padding:"8px 0",border:"1px solid #333",background:"#111",color:"#ddd",fontSize:11,letterSpacing:0.5,cursor:"pointer",fontFamily:"inherit",marginBottom:14,display:"flex",alignItems:"center",justifyContent:"center",gap:8}}>
        <svg width="14" height="14" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.3 13.1 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.5 2.9-2.2 5.4-4.6 7l7.4 5.7c4.3-4 6.8-9.9 6.8-17.2z"/><path fill="#FBBC05" d="M10.5 19.3c-.5 1.4-.8 2.9-.8 4.7s.3 3.3.8 4.7l-7.9 6.1C.9 31.4 0 27.8 0 24s.9-7.4 2.6-10.8l7.9 6.1z"/><path fill="#34A853" d="M24 48c6.5 0 12-2.1 16-5.8l-7.4-5.7c-2.1 1.4-4.9 2.3-8.6 2.3-6.4 0-11.7-3.6-13.5-9.3l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>
        Continue with Google
        </button>
        <div style={{textAlign:"center",fontSize:10,color:"#8794a1",letterSpacing:2,marginBottom:14}}>OR</div>

        <div style={{display:"flex",gap:4,marginBottom:14}}>
        {["signin","signup"].map(m=>(
          <button key={m} type="button" onClick={()=>{setMode(m);setErr("");setNotice("");}}
          style={{flex:1,padding:"5px 0",border:"1px solid "+(mode===m?"#f2a447":"#222"),background:mode===m?"#1a0800":"transparent",color:mode===m?"#f2a447":"#555",fontSize:10,letterSpacing:1,cursor:"pointer",fontFamily:"inherit"}}>
          {m==="signin"?"SIGN IN":"SIGN UP"}
          </button>
        ))}
        </div>
        <div style={{marginBottom:10}}>
        <label style={{fontSize:10,letterSpacing:1,color:"#9aa7b4",display:"block",marginBottom:2}}>EMAIL</label>
        <input type="email" required value={email} onChange={e=>setEmail(e.target.value)}
        style={{width:"100%",background:"#0e141b",border:"1px solid #34414e",borderRadius:5,color:"#e6ebf0",padding:"9px 10px",fontFamily:"inherit",fontSize:12}}/>
        </div>
        <div style={{marginBottom:14}}>
        <label style={{fontSize:10,letterSpacing:1,color:"#9aa7b4",display:"block",marginBottom:2}}>PASSWORD</label>
        <input type="password" required minLength={6} value={password} onChange={e=>setPassword(e.target.value)}
        style={{width:"100%",background:"#0e141b",border:"1px solid #34414e",borderRadius:5,color:"#e6ebf0",padding:"9px 10px",fontFamily:"inherit",fontSize:12}}/>
        </div>
        {err&&<div style={{fontSize:10,color:"#ed7070",marginBottom:10}}>{err}</div>}
        {notice&&<div style={{fontSize:10,color:"#58c99a",marginBottom:10}}>{notice}</div>}
        <button type="submit" disabled={busy}
        style={{width:"100%",padding:"8px 0",border:"1px solid #f2a447",background:"#f2a447",color:"#000",fontWeight:"bold",fontSize:11,letterSpacing:1,cursor:"pointer",fontFamily:"inherit"}}>
        {busy?"…":mode==="signin"?"SIGN IN":"CREATE ACCOUNT"}
        </button>
        </form>
        </div>
      );
    }

    return(
      <div>
      {/* Separate, muted account strip — intentionally its own row so it never
        competes with or overlaps the journal's own account/stats header below. */}
        <div style={{display:"flex",justifyContent:"flex-end",alignItems:"center",gap:8,padding:"2px 10px",background:"#111820",borderBottom:"1px solid #26323e",fontSize:11,fontFamily:"Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif"}}>
        <span title={syncStatus.error||"Your journal is saved on this device and syncs when online."} style={{color:syncStatus.state==="error"?"#ed7070":syncStatus.pendingCount?"#efbb62":syncStatus.state==="offline"?"#efbb62":"#58c99a"}}>
        {!navigator.onLine?(syncStatus.pendingCount?`OFFLINE · ${syncStatus.pendingCount} PENDING`:"OFFLINE"):syncStatus.state==="error"?"SYNC ERROR":syncStatus.pendingCount?`${syncStatus.pendingCount} PENDING`:syncStatus.state==="syncing"?"SYNCING":"SYNCED"}
        </span>
        <button onClick={()=>syncPending(session.user.id,{pull:true})} disabled={syncStatus.state==="syncing"} style={{background:"transparent",border:"1px solid #222",color:"#9aa7b4",fontSize:10,padding:"1px 6px",cursor:syncStatus.state==="syncing"?"default":"pointer",fontFamily:"inherit",letterSpacing:1}}>SYNC</button>
        <span style={{color:"#748291"}}>{session.user.email}</span>
        <button onClick={()=>supabase.auth.signOut()} style={{background:"transparent",border:"1px solid #222",color:"#9aa7b4",fontSize:10,padding:"1px 6px",cursor:"pointer",fontFamily:"inherit",letterSpacing:1}}>SIGN OUT</button>
        </div>
        <JournalApp userId={session.user.id}/>
        </div>
    );
  }

  export default function App(){
    return <AuthGate/>;
  }
