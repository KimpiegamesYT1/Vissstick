// node --import ./registreer.mjs <script>: zet de loader van loader.mjs aan. BLOKKEER_THREE=1: Three.js is verboden.
import { register } from 'node:module';
register('./loader.mjs', { parentURL: import.meta.url, data: { blokkeerThree: process.env.BLOKKEER_THREE === '1' } });
