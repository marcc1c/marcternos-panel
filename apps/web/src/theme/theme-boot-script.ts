import { DEFAULT_THEME, THEME_COOKIE, THEME_STORAGE_KEY } from "./config"

/** Inline boot script — sets data-theme before paint to avoid flash. */
export const themeBootScript = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)};var c=${JSON.stringify(THEME_COOKIE)};var t=null;try{t=localStorage.getItem(k)}catch(e){}if(!t){var m=document.cookie.match(new RegExp('(?:^|; )'+c+'=([^;]+)'));t=m?decodeURIComponent(m[1]):null}if(t!=='light'&&t!=='dark')t=${JSON.stringify(DEFAULT_THEME)};document.documentElement.setAttribute('data-theme',t);document.documentElement.style.colorScheme=t}catch(e){document.documentElement.setAttribute('data-theme',${JSON.stringify(DEFAULT_THEME)});document.documentElement.style.colorScheme=${JSON.stringify(DEFAULT_THEME)}}})();`
