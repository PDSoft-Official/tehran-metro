(() => {
  if (!navigator.serviceWorker || !isSecureContext) return;
  const BUILD = 'tehran-metro-1.2-pwa-15';
  const KEY = 'metro-pending-update';
  const dialog = document.getElementById('metro-required-update');
  const button = document.getElementById('metro-update-apply');
  const status = document.getElementById('metro-update-status');
  const service = navigator.serviceWorker;
  let registration, target, reading = false, busy = false, reloading = false;

  function version(worker, timeout = 1800) {
    return new Promise(resolve => {
      if (!worker) return resolve(null);
      const channel = new MessageChannel();
      const finish = value => { clearTimeout(timer); channel.port1.close(); resolve(value); };
      const timer = setTimeout(() => finish(null), timeout);
      channel.port1.onmessage = event => finish(event.data);
      try { worker.postMessage({type:'GET_VERSION'}, [channel.port2]); }
      catch { finish(null); }
    });
  }
  const completeCheck = () => dispatchEvent(new Event('metro-update-check-complete'));
  function pending() {
    try { return JSON.parse(sessionStorage.getItem(KEY)); }
    catch { return null; }
  }
  function clearPending() {
    try { sessionStorage.removeItem(KEY); } catch {}
  }
  async function verifyArrival() {
    const controller = service.controller;
    const info = await version(controller);
    if (service.controller !== controller || !info?.ready || info.version !== BUILD ||
        document.documentElement.dataset.metroBuild !== BUILD) return;
    const marker = pending();
    const selectedUpgrade = marker?.target === BUILD && typeof marker.from === 'string' && marker.from !== BUILD;
    if (selectedUpgrade) clearPending();
    if (selectedUpgrade || info.upgraded === true) {
      dispatchEvent(new CustomEvent('metro-upgrade-confirmed', {detail:{build:BUILD}}));
    }
  }
  dialog.addEventListener('cancel', event => event.preventDefault());
  dialog.addEventListener('close', () => { if (target && !reloading && !dialog.open) dialog.showModal(); });
  document.addEventListener('keydown', event => {
    if (dialog.open && event.key === 'Escape') {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  }, true);
  async function offerWaiting() {
    if (reading || busy || reloading) return;
    const worker = registration?.waiting;
    if (!worker || target?.worker === worker) return;
    reading = true;
    try {
      const info = await version(worker);
      if (!info?.ready || !info.version || info.version === BUILD ||
          registration.waiting !== worker || !service.controller) return;
      target = {worker, version:info.version};
      status.textContent = '';
      if (!dialog.open) dialog.showModal();
      button.focus();
    } finally { reading = false; }
  }
  function reload() {
    if (reloading) return;
    reloading = true;
    // Snapshot only this tab, and only for a verified worker handoff.
    try { window.metroSaveRouteForUpdate?.(); } catch {}
    location.reload();
  }
  button.addEventListener('click', async () => {
    if (!target || busy) return;
    const wanted = target.version;
    busy = true; button.disabled = true; button.textContent = 'در حال بروزرسانی…'; status.textContent = '';
    try {
      if ((await version(service.controller))?.version === wanted) return reload();
      const worker = registration.waiting;
      const ready = await version(worker);
      if (!ready?.ready || ready.version !== wanted) throw Error('New version not staged');
      try { sessionStorage.setItem(KEY, JSON.stringify({from:BUILD,target:wanted})); } catch {}
      worker.postMessage('ACTIVATE_UPDATE');
      const deadline = performance.now() + 9000;
      while (performance.now() < deadline && !reloading) {
        const info = await version(service.controller);
        if (info?.ready && info.version === wanted) return reload();
        await new Promise(resolve => setTimeout(resolve, 140));
      }
      if (!reloading) throw Error('Activation not confirmed');
    } catch {
      clearPending();
      status.textContent = 'بروزرسانی انجام نشد. دوباره تلاش کنید.';
    } finally {
      if (!reloading) { busy=false; button.disabled=false; button.textContent='بروزرسانی'; button.focus(); }
    }
  });
  service.addEventListener('controllerchange', async () => {
    // Another tab may have applied the update before our dialog appeared.
    const controller = service.controller;
    if (!controller || reloading) return;
    const info = await version(controller);
    if (service.controller !== controller || !info?.ready || !info.version) return;
    if (info.version !== BUILD) reload();
    else verifyArrival();
  });
  const check = () => {
    if (!registration) return;
    offerWaiting();
    registration.update().then(offerWaiting).catch(() => {});
  };
  service.register('./sw.js', {updateViaCache:'none'}).then(reg => {
    registration = reg;
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (worker) worker.addEventListener('statechange', () => {
        if (worker.state === 'installed') setTimeout(offerWaiting, 0);
      });
    });
    verifyArrival(); check(); completeCheck();
  }).catch(completeCheck);
  addEventListener('online', check);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
})();
(() => {
  const pane = document.getElementById('pane-settings');
  if (!pane) return;
  let pending = null, installed = false;
  const mode = matchMedia('(display-mode: standalone)');
  const row = document.createElement('div');
  row.id = 'pwa-install-section';
  const button = document.createElement('button');
  button.type = 'button'; button.id = 'pwa-install-button';
  button.className = 'sync-pill-btn';
  button.style.cssText = 'width:100%;min-height:44px;justify-content:center;font:inherit';
  const help = document.createElement('p');
  help.id = 'pwa-install-help'; help.hidden = true;
  help.setAttribute('role', 'status');
  help.style.cssText = 'font:inherit;font-size:13px;line-height:1.9;margin:8px 0;white-space:normal';
  button.setAttribute('aria-describedby', help.id);
  row.append(button, help); pane.prepend(row);
  function refresh() {
    row.hidden = installed || mode.matches || navigator.standalone === true;
    button.textContent = pending ? 'نصب برنامه' : 'نصب برنامه / راهنما';
  }
  function guide() {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    help.textContent = ios
      ? 'در Safari، منوی اشتراک‌گذاری را باز کنید و افزودن به صفحهٔ اصلی را بزنید.'
      : 'از منوی مرورگر، نصب برنامه یا افزودن به صفحهٔ اصلی را انتخاب کنید. اگر این گزینه نیست، لینک را در Chrome یا Edge باز کنید؛ امکان نصب به مرورگر و دستگاه بستگی دارد.';
    help.hidden = false;
  }
  addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); pending = event; help.hidden = true; refresh();
  });
  addEventListener('appinstalled', () => { installed = true; pending = null; refresh(); });
  mode.addEventListener('change', refresh);
  button.onclick = async () => {
    if (!pending) { guide(); return; }
    const event = pending; pending = null; button.disabled = true;
    try { await event.prompt(); await event.userChoice; }
    catch (_) { guide(); }
    finally { button.disabled = false; refresh(); }
  };
  refresh();
})();
