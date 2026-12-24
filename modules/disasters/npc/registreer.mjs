// Zet de loader (lader.mjs) aan. Voor de worker (werker.mjs) en voor tests: node --import …/registreer.mjs <script>
import { register } from 'node:module';
register('./lader.mjs', import.meta.url);
