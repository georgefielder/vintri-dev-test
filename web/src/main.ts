import { createApp } from 'vue';
import PrimeVue from 'primevue/config';
import { definePreset } from '@primevue/themes';
import Aura from '@primevue/themes/aura';
import ToastService from 'primevue/toastservice';
import 'primeicons/primeicons.css';
import './styles.css';
import App from './App.vue';

const AmberPreset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#fdf6e3',
      100: '#fae9bf',
      200: '#f4d48c',
      300: '#eebd5d',
      400: '#e9ad3f',
      500: '#e6a532',
      600: '#c78a1f',
      700: '#a26e16',
      800: '#7c5310',
      900: '#593b0b',
      950: '#2f1d05',
    },
  },
});

const app = createApp(App);

app.use(PrimeVue, {
  theme: {
    preset: AmberPreset,
    options: {
      darkModeSelector: '.app-dark',
    },
  },
});

app.use(ToastService);
app.mount('#app');
