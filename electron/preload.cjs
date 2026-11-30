const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('winAiDesktop', {
  platform: process.platform,
  isDesktopApp: true,
});
