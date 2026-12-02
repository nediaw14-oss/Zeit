/* SchnittWundeR – Hell/Dunkel-Modus. Im <head> laden, damit nichts aufblitzt.
   Werte in localStorage 'sw-theme': 'auto' (System), 'light', 'dark'. */
(function(){
 var K='sw-theme',d=document.documentElement;
 function get(){try{var v=localStorage.getItem(K);return v==='light'||v==='dark'?v:'auto'}catch(e){return'auto'}}
 function dark(){var v=get();return v==='dark'||(v==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches)}
 function apply(){
  var v=get();if(v==='auto')d.removeAttribute('data-theme');else d.setAttribute('data-theme',v);
  var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',dark()?'#05101f':'#0b1f3a');
  try{document.dispatchEvent(new CustomEvent('sw-theme',{detail:{mode:v,dark:dark()}}))}catch(e){}
 }
 function set(v){try{if(v==='auto')localStorage.removeItem(K);else localStorage.setItem(K,v)}catch(e){}apply()}
 function cycle(){var o=['auto','light','dark'];set(o[(o.indexOf(get())+1)%3]);return get()}
 window.swTheme={get:get,set:set,cycle:cycle,isDark:dark};
 apply();
 try{matchMedia('(prefers-color-scheme: dark)').addEventListener('change',function(){if(get()==='auto')apply()})}catch(e){}
 addEventListener('storage',function(e){if(e.key===K)apply()});
 /* Knöpfe mit data-theme-btn schalten um und zeigen den Zustand */
 var ICON={auto:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>',
  light:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  dark:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>'};
 var NAME={auto:'Automatisch',light:'Hell',dark:'Dunkel'};
 function paint(){var v=get();document.querySelectorAll('[data-theme-btn]').forEach(function(b){
  var lbl=(b.getAttribute('data-l-'+v))||NAME[v];b.innerHTML=ICON[v]+'<span>'+lbl+'</span>';b.title=(b.getAttribute('data-l-title')||'Design')+': '+lbl;b.setAttribute('aria-label',b.title)});
  document.querySelectorAll('select[data-theme-sel]').forEach(function(s){s.value=v})}
 document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-theme-btn]');if(b){e.preventDefault();cycle()}});
 document.addEventListener('change',function(e){if(e.target.matches&&e.target.matches('select[data-theme-sel]'))set(e.target.value)});
 document.addEventListener('sw-theme',paint);
 new MutationObserver(function(){if(document.querySelector('[data-theme-btn]:empty'))paint()}).observe(d,{childList:true,subtree:true});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',paint);else paint();
})();
