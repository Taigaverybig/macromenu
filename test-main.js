console.log('Electron version:', process.versions.electron);
const { app, BrowserWindow } = require('electron/main');
console.log('app type:', typeof app);
app.whenReady().then(() => {
  console.log('App ready!');
  app.quit();
});
