import { createApp } from 'vue';
import PrimeVue from 'primevue/config';
import { definePreset } from '@primevue/themes';
import Aura from '@primevue/themes/aura';
import ToastService from 'primevue/toastservice';
import 'primeicons/primeicons.css';
import './styles.css';
import App from './App.vue';

// Vintri orange (#f58220) as the accent, over the navy fields in styles.css.
const VintriPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#fff4e8',
      100: '#ffe2c4',
      200: '#ffc78f',
      300: '#ffa955',
      400: '#fb9138',
      500: '#f58220',
      600: '#d96a12',
      700: '#b0530f',
      800: '#863f0e',
      900: '#5c2b0a',
      950: '#331604',
    },
  },
});

const app = createApp(App);

app.use(PrimeVue, {
  theme: {
    preset: VintriPreset,
    options: {
      darkModeSelector: '.app-dark',
    },
  },
});

app.use(ToastService);
app.mount('#app');
