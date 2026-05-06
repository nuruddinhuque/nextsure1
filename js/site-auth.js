
(function(){
  function getUser(){try{return JSON.parse(localStorage.getItem('nextsure_auth_user')||'null')}catch(e){return null}}
  function token(){return localStorage.getItem('nextsure_auth_token')||''}
  function roleLabel(r){return {'main-admin':'Main Admin','branch-admin':'Branch Admin','agency':'Agency','customer':'Customer'}[r]||r}
  function render(){
    const slots=document.querySelectorAll('[data-auth-slot]');
    const user=getUser();
    slots.forEach(slot=>{
      if(token() && user){
        slot.innerHTML=`<a class="ns-user-pill" href="profile.html"><img src="${user.photoURL||'images/nextsurelogo.png'}" alt="Profile"><span>${user.name||user.email}</span></a><a class="ns-btn ns-btn-primary" href="dashboard.html">${roleLabel(user.role)} Dashboard</a>`;
      }else{
        slot.innerHTML=`<a class="ns-btn ns-btn-ghost" href="login.html">Login</a><a class="ns-btn ns-btn-primary" href="login.html#register">Create Account</a>`;
      }
    });
  }
  document.addEventListener('DOMContentLoaded',()=>{render();document.querySelectorAll('[data-nav-toggle]').forEach(btn=>btn.addEventListener('click',()=>document.querySelector('.ns-menu')?.classList.toggle('open')))});
})();
