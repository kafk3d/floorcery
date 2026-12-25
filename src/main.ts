import { createApp } from 'vue';
import App from './App.vue';
import './styles/floorcery.css';
import { t, initLocale } from './i18n/index.ts';
import { startDomLocale } from './i18n/dom.ts';
await initLocale();
window.floorplanTranslate = t;
const app = createApp(App);
app.config.globalProperties.$t = t;
app.mount('#app');

startDomLocale();
