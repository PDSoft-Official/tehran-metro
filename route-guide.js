(() => {
  'use strict';
  const el=(tag,cls,value)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(value!==undefined)e.textContent=value;return e;};
  function stepsFromRoute(route){
    if(!route?.legs?.length)return [];
    return [...route.legs.map((leg,i)=>({kind:i?'transfer':'board',station:leg.from,leg,fromLine:i?route.legs[i-1].line:null})),{kind:'exit',station:route.destId,leg:route.legs.at(-1),fromLine:null}];
  }
  globalThis.metroRouteGuideSteps=stepsFromRoute;
  const guide=document.getElementById('metro-route-guide');
  if(!guide)return;
  const routeList=document.getElementById('metro-guide-steps'),summary=document.getElementById('metro-guide-summary'),back=document.getElementById('metro-guide-back');
  const scroll=document.getElementById('metro-guide-scroll'),title=document.getElementById('metro-guide-title');
  const status=el('p','metro-guide-status');
  status.id='metro-guide-status';
  status.setAttribute('role','status');
  status.setAttribute('aria-atomic','true');
  guide.setAttribute('aria-describedby',status.id);
  summary.after(status);
  const actions={board:'سوار شوید',transfer:'خط عوض کنید',exit:'پیاده شوید'};
  const landmarks={board:'مبدأ',transfer:'محل تعویض خط',exit:'مقصد'};
  let leaving=false, reuseEntry=false, stopGlass, context, pathKey='', lastView;
  const itineraryKey=route=>JSON.stringify(route.legs.map(leg=>[leg.line,leg.dir,leg.stops]));
  const sameEndpoints=(a,b)=>a?.originId===b.originId&&a?.destId===b.destId;
  function updateStatus(route,toFa,note=''){
    const first=route.legs[0];
    const clock=seconds=>toFa([Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60].map(v=>String(v).padStart(2,'0')).join(':'));
    const time=Number.isFinite(first.departureSec)&&Number.isFinite(route.arrivalSec)
      ? 'حرکت '+clock(first.departureSec)+' · رسیدن '+clock(route.arrivalSec)
      : 'زمان حرکت و رسیدن در دسترس نیست.';
    const text=route.noService?'فقط نمایش مسیر؛ برای زمان انتخابی سفر کاملی پیدا نشد.':time+(note?'\n'+note:'');
    if(status.textContent!==text)status.textContent=text;
    status.classList.toggle('is-unavailable',!!route.noService);
    status.classList.toggle('is-previous',!!note);
    title.textContent=route.noService?'نمای مسیر':'راهنمای رسیدن به مقصد';
  }
  function clearMarker(){
    if(!history.state?.metroRouteGuide)return;
    const state={...history.state};
    delete state.metroRouteGuide;
    try{history.replaceState(state,'');reuseEntry=true;}catch{}
  }
  // A page reload has no retained itinerary to restore.
  clearMarker();
  function closeGuide(){
    if(!guide.open||leaving)return;
    if(history.state?.metroRouteGuide){
      leaving=true;
      try{history.back();return;}catch{leaving=false;clearMarker();}
    }
    guide.close();
  }
  addEventListener('popstate',()=>{
    leaving=false;reuseEntry=false;
    if(!history.state?.metroRouteGuide){
      if(guide.open)guide.close();
      return;
    }
    // Forward restores this route only if its endpoints still belong to the
    // active planner. Never re-open an edited route or push a duplicate entry.
    if(guide.open)return;
    const current=lastView?.readPlanner().current;
    if(!current?.legs?.length||!sameEndpoints(current,lastView.snapshot)){clearMarker();return;}
    const {stations,lines,toFa,readPlanner}=lastView;
    globalThis.metroOpenRouteGuide(current,stations,lines,toFa,readPlanner);
  });
  guide.addEventListener('cancel',e=>{e.preventDefault();closeGuide();});
  guide.addEventListener('close',()=>{
    if(guide.open)return;
    stopGlass?.();stopGlass=null;context=null;pathKey='';leaving=false;
    document.getElementById('btn-metro-route-guide')?.focus({preventScroll:true});
  });
  back.addEventListener('click',closeGuide);
  function renderGuide(route){
    const {stations,lines,toFa}=context;
    const key=itineraryKey(route);
    const labels=route.noService?landmarks:actions;
    const top=scroll.scrollTop;
    const current=routeList.contains(document.activeElement)?document.activeElement.closest('li.metro-guide-row'):null;
    const focusIndex=current?[...routeList.children].indexOf(current):-1;
    const expanded=new Set([...routeList.querySelectorAll('details[open]')].map(d=>d.closest('.metro-guide-row').dataset.leg));
    updateStatus(route,toFa);
    if(key===pathKey){
      // A later train or a change to diagram-only mode leaves the itinerary intact.
      routeList.querySelectorAll('.metro-guide-action').forEach(role=>{
        const next=labels[role.dataset.kind];
        if(role.textContent!==next)role.textContent=next;
      });
      scroll.scrollTop=top;
      return;
    }
    pathKey=key;
    const fa=id=>String(stations[id]?.fa||'');
    const chip=line=>{
      const data=lines[line],e=el('span','metro-guide-chip',data.name);
      const dot=el('span','metro-guide-color');dot.style.backgroundColor=data.color;dot.setAttribute('aria-hidden','true');e.prepend(dot);return e;
    };
    summary.replaceChildren(el('span','metro-guide-endpoints',fa(route.originId)+' به '+fa(route.destId)),el('span','metro-guide-total',toFa(route.totalStops)+' ایستگاه · '+(route.transfers?toFa(route.transfers)+' تعویض خط':'بدون تعویض خط')));
    routeList.replaceChildren(...stepsFromRoute(route).map((stage,i)=>{
      const row=el('li','metro-guide-row'),number=el('span','metro-guide-number',toFa(i+1)),card=el('article','metro-guide-card'),role=el('p','metro-guide-action',labels[stage.kind]),station=el('h3','metro-guide-station',fa(stage.station));
      row.dataset.leg=JSON.stringify([stage.kind,stage.station,stage.leg.line,stage.leg.dir]);
      role.dataset.kind=stage.kind;
      number.setAttribute('aria-hidden','true');
      row.style.setProperty('--line-ink',lines[stage.leg.line].color);
      card.append(role,station);
      if(stage.kind!=='exit'){
        const direction=el('p','metro-guide-direction');direction.append('به سمت ',el('strong','',stage.leg.termFa));
        const chips=el('div','metro-guide-chips');
        if(stage.fromLine!==null){const from=chip(stage.fromLine),arrow=el('span','metro-guide-arrow','←');arrow.setAttribute('aria-hidden','true');chips.append(from,arrow);}
        chips.append(chip(stage.leg.line));
        card.append(chips,direction);
        const stopIds=stage.leg.stops.slice(1,-1);
        if(stopIds.length){
          const details=el('details','metro-guide-detail'),label=el('summary','', 'ایستگاه‌های بین راه ('+toFa(stopIds.length)+')'), items=el('ol','metro-guide-stations');
          details.open=guide.open&&expanded.has(row.dataset.leg);
          items.replaceChildren(...stopIds.map(s=>el('li','',fa(s))));details.append(label,items);card.append(details);
        }
      }
      row.append(number,card);return row;
    }));
    const accent=lines[route.legs[0].line].color;
    guide.style.setProperty('--route-glow',accent);
    if(current){
      const row=[...routeList.children].find(r=>r.dataset.leg===current.dataset.leg)||routeList.children[focusIndex];
      (row?.querySelector('summary')||back).focus({preventScroll:true});
    }
    scroll.scrollTop=top;
  }
  globalThis.metroSyncRouteGuide=route=>{
    if(!guide.open||!context)return;
    if(!route?.legs?.length){closeGuide();return;}
    const {snapshot,readPlanner,toFa}=context;
    const clock=readPlanner().clock;
    // Do not silently exchange a rider's trip for the next train. An explicit
    // clock change, a new day or different endpoints still replace the view.
    if(!snapshot.noService&&sameEndpoints(route,snapshot)&&route.day===snapshot.day&&
       clock===context.clock&&route.plannedAt>snapshot.legs[0].departureSec){
      if(route.noService){
        renderGuide({...snapshot,noService:true});
      }else{
        const changed=itineraryKey(route)!==pathKey;
        const note=changed?'برای مسیر جدید، راهنما را دوباره باز کنید.':'برای حرکت بعدی، راهنما را دوباره باز کنید.';
        const top=scroll.scrollTop;
        updateStatus(snapshot,toFa,note);
        routeList.querySelector('[data-kind="board"]').textContent=landmarks.board;
        scroll.scrollTop=top;
      }
      return;
    }
    context.clock=clock;
    context.snapshot=route;
    renderGuide(route);
  };
  globalThis.metroOpenRouteGuide=(route,stations,lines,toFa,readPlanner=()=>({current:route}))=>{
    if(guide.open||!route?.legs?.length)return;
    context={stations,lines,toFa,readPlanner,snapshot:route,clock:readPlanner().clock};
    lastView=context;
    pathKey='';
    renderGuide(route);
    guide.showModal();scroll.scrollTop=0;
    if(!history.state?.metroRouteGuide){
      try{
        const state={...history.state,metroRouteGuide:true};
        if(reuseEntry)history.replaceState(state,'');
        else history.pushState(state,'');
        reuseEntry=false;
      }catch{}
    }
    if(globalThis.metroStartGuideGlass){
      stopGlass?.();stopGlass=null;
      try{stopGlass=globalThis.metroStartGuideGlass(guide)||null;}catch{}
    }
  };
})();
