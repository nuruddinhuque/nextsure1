const NS_AUTH = {
  tokenKey: 'nextsure_auth_token', userKey: 'nextsure_auth_user',
  token(){ return localStorage.getItem(this.tokenKey) || ''; },
  user(){ try{return JSON.parse(localStorage.getItem(this.userKey)||'null')}catch(e){return null} },
  set(token,user){ localStorage.setItem(this.tokenKey,token); localStorage.setItem(this.userKey,JSON.stringify(user)); },
  clear(){ localStorage.removeItem(this.tokenKey); localStorage.removeItem(this.userKey); },
  headers(json=true){ const h={Authorization:'Bearer '+this.token()}; if(json) h['Content-Type']='application/json'; return h; },
  requireLogin(){ if(!this.token()){ location.href='login.html?next='+encodeURIComponent(location.pathname+location.search); return false;} return true; },
  requireRole(roles){ if(!this.requireLogin()) return false; const u=this.user(); const ok=[].concat(roles).includes(u?.role); if(!ok){ location.href='dashboard.html'; return false; } return true; },
  async api(url,opt={}){ opt.headers={...(opt.headers||{}), Authorization:'Bearer '+this.token()}; const res=await fetch(url,opt); if(res.status===401){ this.clear(); location.href='login.html?next='+encodeURIComponent(location.pathname+location.search); throw new Error('Unauthorized'); } return res; },
  logout(){ this.clear(); location.href='login.html'; }
};
function signOut(){ NS_AUTH.logout(); }
async function emailSignIn(email,password){
  const msg=document.getElementById('auth-msg'); msg.textContent='';
  email=String(email||'').trim().toLowerCase(); password=String(password||'');
  if(!/^\S+@\S+\.\S+$/.test(email)){ msg.textContent='সঠিক email লিখুন'; return; }
  if(password.length<6){ msg.textContent='Password কমপক্ষে ৬ character হবে'; return; }
  try{
    const res=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
    const data=await res.json();
    if(!res.ok || !data.success){ msg.textContent=data.message || 'Invalid email or password'; return; }
    NS_AUTH.set(data.token,data.user);
    const next=new URLSearchParams(location.search).get('next') || 'dashboard.html';
    location.href=next;
  }catch(e){ msg.textContent='Server connection error'; }
}
async function registerAccount(){
  const msg=document.getElementById('auth-msg'); msg.textContent=''; msg.className='mb-3 text-sm text-red-600 font-semibold';
  const body={name:val('regName'), email:val('regEmail'), phone:val('regPhone'), password:val('regPassword'), role:'customer'};
  if(!body.name){msg.textContent='Full Name দিন';return;}
  if(!/^\S+@\S+\.\S+$/.test(body.email)){msg.textContent='Authentic valid email দিন';return;}
  if(!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(body.password)){
    msg.textContent='Strong password দিন: 8+ chars, uppercase, lowercase, number, special character';return;
  }
  try{
    const res=await fetch('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await res.json();
    if(!res.ok){msg.textContent=data.message||'Register failed';return;}
    msg.className='mb-3 text-sm text-emerald-600 font-semibold';
    msg.textContent=data.message || 'Verification link sent. Please check your email.';
    if(data.verifyPage) console.log('Verification link:', data.verifyPage);
  }catch(e){msg.textContent='Server connection error';}
}
async function forgotPassword(){
  const email=prompt('আপনার account email দিন:'); if(!email) return;
  const res=await fetch('/api/auth/forgot-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});
  const data=await res.json();
  alert(data.message || 'Password reset link sent');
}
function val(id){return (document.getElementById(id)?.value||'').trim();}
async function googleSignIn(){
  const msg=document.getElementById('auth-msg'); msg.textContent='';
  try{
    if(!window.firebase || !firebase.auth){ msg.textContent='Google login setup missing. Check js/firebase-config.js'; return; }
    const provider=new firebase.auth.GoogleAuthProvider();
    const result=await firebase.auth().signInWithPopup(provider);
    const u=result.user;
    const res=await fetch('/api/auth/google',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:u.email,name:u.displayName,photoURL:u.photoURL})});
    const data=await res.json(); if(!res.ok){ msg.textContent=data.message||'Google login failed'; return; }
    NS_AUTH.set(data.token,data.user); location.href=new URLSearchParams(location.search).get('next') || 'dashboard.html';
  }catch(e){ msg.textContent=e.message || 'Google login failed'; }
}
window.NS_AUTH=NS_AUTH;
