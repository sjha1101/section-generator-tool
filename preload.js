"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  scan:     (data) => ipcRenderer.invoke("api-scan",     data),
  classes:  (data) => ipcRenderer.invoke("api-classes",  data),
  jsCheck:  (data) => ipcRenderer.invoke("api-js-check", data),
  generate: (data) => ipcRenderer.invoke("api-generate", data),
});