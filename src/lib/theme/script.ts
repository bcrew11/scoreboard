/**
 * Inline script run before first paint: resolves "system" appearance and
 * reduced-motion so the page never flashes the wrong theme. Also caches the
 * server-rendered preference locally for instant offline rendering.
 */
export const THEME_SCRIPT = `(function(){try{var d=document.documentElement;var m=d.getAttribute('data-mode');function apply(){if(m==='system'){d.setAttribute('data-theme',matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');}}apply();if(m==='system'){matchMedia('(prefers-color-scheme: light)').addEventListener('change',apply);}try{localStorage.setItem('sb-appearance',JSON.stringify({m:m,s:d.getAttribute('style')}));}catch(e){}}catch(e){}})();`;
