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
  const landmarks={board:'مبدأ',transfer:'محل تعویض خط',exit:'مقصد'};
  const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let leaving=false, reuseEntry=false, stopGlass, context, pathKey='', lastView;
  let motion, moveId=0, cancelGlassStart;
  function animateGuide(hide, from, done) {
    const id=++moveId;
    motion?.cancel();
    motion=null;
    if(reduceMotion.matches||typeof guide.animate!=='function'){done?.();return;}
    const end=hide?'translate3d(0,-100%,0)':'translate3d(0,0,0)';
    const effect=guide.animate([{transform:from},{transform:end}],{
      duration:hide?220:300,easing:hide?'cubic-bezier(.4,0,1,1)':'cubic-bezier(.22,1,.36,1)',fill:'both'
    });
    motion=effect;
    effect.finished.then(()=>{
      if(id!==moveId)return;
      done?.();
      effect.cancel();
      if(motion===effect)motion=null;
    },()=>{});
  }
  function stopGlassStart(){
    cancelGlassStart?.();cancelGlassStart=null;
  }
  function deferGlass(){
    stopGlassStart();
    if(!guide.open||leaving||reduceMotion.matches||!globalThis.metroStartGuideGlass)return;
    // Open with the ready CSS surface; defer optional WebGL capture until after motion.
    const start=()=>{
      cancelGlassStart=null;
      if(!guide.open||leaving||stopGlass)return;
      try{stopGlass=globalThis.metroStartGuideGlass(guide)||null;}catch{}
    };
    if(typeof requestIdleCallback==='function'){
      const handle=requestIdleCallback(start);
      cancelGlassStart=()=>cancelIdleCallback(handle);
    }else{
      const handle=setTimeout(start,90);
      cancelGlassStart=()=>clearTimeout(handle);
    }
  }
  function closeVisually(){
    if(!guide.open)return;
    leaving=true;
    stopGlassStart();
    guide.classList.add('is-leaving');
    animateGuide(true,getComputedStyle(guide).transform,()=>guide.close());
  }
  const itineraryKey=route=>JSON.stringify(route.legs.map(leg=>[leg.line,leg.dir,leg.stops]));
  const sameEndpoints=(a,b)=>a?.originId===b.originId&&a?.destId===b.destId;
  function updateStatus(route,toFa,note=''){
    const text=route.noService?'فقط نمایش مسیر؛ برای زمان انتخابی سفر کاملی پیدا نشد.':note;
    if(status.textContent!==text)status.textContent=text;
    status.hidden=!text;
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
    closeVisually();
  }
  addEventListener('popstate',()=>{
    reuseEntry=false;
    if(!history.state?.metroRouteGuide){
      if(guide.open&&!guide.classList.contains('is-leaving'))closeVisually();
      return;
    }
    // Forward restores this route only if its endpoints still belong to the
    // active planner. Never re-open an edited route or push a duplicate entry.
    if(guide.open){
      if(guide.classList.contains('is-leaving')){
        leaving=false;
        guide.classList.remove('is-leaving');
        animateGuide(false,getComputedStyle(guide).transform,deferGlass);
      }
      return;
    }
    leaving=false;
    const current=lastView?.readPlanner().current;
    if(!current?.legs?.length||!sameEndpoints(current,lastView.snapshot)){clearMarker();return;}
    const {stations,lines,toFa,readPlanner}=lastView;
    globalThis.metroOpenRouteGuide(current,stations,lines,toFa,readPlanner);
  });
  guide.addEventListener('cancel',e=>{e.preventDefault();closeGuide();});
  guide.addEventListener('close',()=>{
    if(guide.open)return;
    ++moveId;motion?.cancel();motion=null;
    stopGlassStart();
    stopGlass?.();stopGlass=null;context=null;pathKey='';leaving=false;
    guide.classList.remove('is-leaving');
    document.getElementById('btn-metro-route-guide')?.focus({preventScroll:true});
  });
  back.addEventListener('click',closeGuide);
  function writeInstruction(heading,stage,stations,diagramOnly){
    const name=String(stations[stage.station]?.fa||'').replaceAll('‌',' ');
    const direction=String(stage.leg.termFa||'').replaceAll('‌',' ');
    const station=el('strong','metro-guide-station-name',name);
    if(diagramOnly) heading.replaceChildren(landmarks[stage.kind]+': ',station);
    else if(stage.kind==='exit') heading.replaceChildren('در ایستگاه ',station,' از قطار پیاده شوید.');
    else {
      const action=stage.kind==='transfer'?'خط عوض کنید.':'سوار قطار شوید.';
      heading.replaceChildren('در ایستگاه ',station,direction?' به سمت '+direction+' '+action:' '+action);
    }
  }
  function stopsDisclosure(ids,fa,toFa,open,panelId){
    const box=el('div','metro-guide-detail');
    const toggle=el('button','metro-guide-toggle','ایستگاه های بین راه ('+toFa(ids.length)+')');
    toggle.type='button';
    toggle.setAttribute('aria-controls',panelId);
    const chevron=document.createElementNS('http://www.w3.org/2000/svg','svg');
    chevron.setAttribute('viewBox','0 0 16 16');chevron.setAttribute('aria-hidden','true');
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');
    path.setAttribute('d','m4 6 4 4 4-4');chevron.append(path);toggle.prepend(chevron);
    const panel=el('div','metro-guide-stops-panel'),items=el('ol','metro-guide-stations');
    panel.id=panelId;
    items.replaceChildren(...ids.map(s=>el('li','',fa(s).replaceAll('‌',' '))));
    panel.append(items);box.append(toggle,panel);
    let active=null;
    function settle(expanded){
      toggle.setAttribute('aria-expanded',String(expanded));panel.hidden=!expanded;panel.inert=!expanded;
    }
    settle(open);
    toggle.addEventListener('click',()=>{
      const expanded=toggle.getAttribute('aria-expanded')!=='true';
      const from=panel.hidden?0:panel.getBoundingClientRect().height;
      active?.cancel();active=null;
      if(reduceMotion.matches||typeof panel.animate!=='function'){settle(expanded);return;}
      panel.hidden=false;
      panel.inert=!expanded;
      toggle.setAttribute('aria-expanded',String(expanded));
      const to=expanded?panel.scrollHeight:0;
      const animation=panel.animate([{height:from+'px'},{height:to+'px'}],{
        duration:expanded?245:210,easing:'cubic-bezier(.22,1,.36,1)',fill:'both'
      });
      active=animation;
      animation.finished.then(()=>{
        if(active!==animation)return;
        settle(expanded);animation.cancel();active=null;
      },()=>{});
    });
    return box;
  }

  function renderGuide(route){
    const {stations,lines,toFa}=context;
    const key=itineraryKey(route);
    const stages=stepsFromRoute(route);
    const top=scroll.scrollTop;
    const current=routeList.contains(document.activeElement)?document.activeElement.closest('li.metro-guide-row'):null;
    const focusIndex=current?[...routeList.children].indexOf(current):-1;
    const expanded=new Set([...routeList.querySelectorAll('.metro-guide-toggle[aria-expanded=true]')].map(d=>d.closest('.metro-guide-row').dataset.leg));
    updateStatus(route,toFa);
    if(key===pathKey){
      // A later train or a change to diagram-only mode leaves the itinerary intact.
      routeList.querySelectorAll('.metro-guide-instruction').forEach((heading,i)=>{
        writeInstruction(heading,stages[i],stations,route.noService);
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
    routeList.replaceChildren(...stages.map((stage,i)=>{
      const row=el('li','metro-guide-row'),number=el('span','metro-guide-number',toFa(i+1)),card=el('article','metro-guide-card'),heading=el('h3','metro-guide-instruction');
      row.dataset.leg=JSON.stringify([stage.kind,stage.station,stage.leg.line,stage.leg.dir]);
      heading.dataset.kind=stage.kind;
      writeInstruction(heading,stage,stations,route.noService);
      number.setAttribute('aria-hidden','true');
      row.style.setProperty('--line-ink',lines[stage.leg.line].color);
      const head=el('div','metro-guide-card-head'),chips=el('div','metro-guide-chips');
      if(stage.fromLine!==null){
        chips.setAttribute('aria-label','از '+lines[stage.fromLine].name+' به '+lines[stage.leg.line].name);
        const arrow=el('span','metro-guide-arrow','←');arrow.setAttribute('aria-hidden','true');
        chips.append(chip(stage.fromLine),arrow);
      }
      chips.append(chip(stage.leg.line));
      head.append(heading,chips);card.append(head);
      if(stage.kind!=='exit'){
        const stopIds=stage.leg.stops.slice(1,-1);
        if(stopIds.length)card.append(stopsDisclosure(stopIds,fa,toFa,
          guide.open&&expanded.has(row.dataset.leg),'metro-guide-stop-list-'+i));
      }
      row.append(number,card);return row;
    }));
    const accent=lines[route.legs[0].line].color;
    guide.style.setProperty('--route-glow',accent);
    if(current){
      const row=[...routeList.children].find(r=>r.dataset.leg===current.dataset.leg)||routeList.children[focusIndex];
      (row?.querySelector('.metro-guide-toggle')||back).focus({preventScroll:true});
    }
    scroll.scrollTop=top;
  }
  globalThis.metroSyncRouteGuide=route=>{
    if(!guide.open||!context||leaving)return;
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
        const heading=routeList.querySelector('[data-kind="board"]');
        if(heading)writeInstruction(heading,stepsFromRoute(snapshot)[0],context.stations,true);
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
    animateGuide(false,'translate3d(0,-100%,0)',deferGlass);
    if(!history.state?.metroRouteGuide){
      try{
        const state={...history.state,metroRouteGuide:true};
        if(reuseEntry)history.replaceState(state,'');
        else history.pushState(state,'');
        reuseEntry=false;
      }catch{}
    }
  };
})();
