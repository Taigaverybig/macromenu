import { app, BrowserWindow } from 'electron';
console.log('ESM import - app type:', typeof app);
app.whenReady().then(() => {
  console.log('App ready!');
  app.quit();
});
