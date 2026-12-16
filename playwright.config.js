import {defineConfig} from '@playwright/test';
export default defineConfig({
 testDir:'tests',testMatch:'**/*.spec.js',workers:1,
 // On GitHub, failures also appear as annotations on the run, readable without its log.
 reporter:process.env.CI?[['list'],['github']]:'list',
 // Tests measure finished layouts; the app turns its motion off for reduced-motion devices.
 use:{baseURL:'http://localhost:3107',timezoneId:'America/Chicago',viewport:{width:1440,height:1000},reducedMotion:'reduce'},
 webServer:{command:'node server.js',url:'http://localhost:3107',env:{PORT:'3107',APP_BASE_URL:'http://localhost:3107'},reuseExistingServer:false}
});
