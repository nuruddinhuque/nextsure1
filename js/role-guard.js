(function(){
  const script=document.currentScript;
  const allowed=(script?.dataset?.roles||'').split(',').map(x=>x.trim()).filter(Boolean);
  const next=encodeURIComponent(location.pathname+location.search);
  let user=null; let token=localStorage.getItem('nextsure_auth_token')||'';
  try{ user=JSON.parse(localStorage.getItem('nextsure_auth_user')||'null'); }catch(e){}
  if(!token || !user){ location.replace('login.html?next='+next); return; }
  if(allowed.length && !allowed.includes(user.role)){ location.replace('dashboard.html'); return; }
})();
