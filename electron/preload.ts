import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { RemoteSSHApi, Unsubscribe } from "./api";

const invoke = (channel: string, payload?: unknown) => ipcRenderer.invoke(channel, payload);

function subscribe<T>(channel: string, callback: (payload: T) => void): Unsubscribe {
  const listener = (_event: IpcRendererEvent, payload: unknown) => callback(payload as T);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: RemoteSSHApi = {
  state: { get: () => invoke("state:get") },
  hosts: { upsert: (input) => invoke("hosts:upsert", input), delete: (hostId) => invoke("hosts:delete", hostId) },
  groups: { upsert: (input) => invoke("groups:upsert", input), delete: (groupId) => invoke("groups:delete", groupId) },
  csv: {
    open: (input) => invoke("csv:open", input), save: () => invoke("csv:save"),
    export: () => invoke("csv:export"), template: () => invoke("csv:template"),
  },
  credentials: {
    upsert: (input) => invoke("credentials:upsert", input), generate: (input) => invoke("credentials:generate", input),
    importFile: (input) => invoke("credentials:importFile", input), delete: (credentialId) => invoke("credentials:delete", credentialId),
  },
  snippets: { upsert: (input) => invoke("snippets:upsert", input), delete: (snippetId) => invoke("snippets:delete", snippetId) },
  forwardings: {
    upsert: (input) => invoke("forwardings:upsert", input), delete: (forwardingId) => invoke("forwardings:delete", forwardingId),
    start: (forwardingId) => invoke("forwardings:start", forwardingId), stop: (forwardingId) => invoke("forwardings:stop", forwardingId),
    status: () => invoke("forwardings:status"),
  },
  knownHosts: { delete: (knownHostId) => invoke("knownHosts:delete", knownHostId), import: () => invoke("knownHosts:import") },
  logs: {
    toggleSaved: (logId) => invoke("logs:toggleSaved", logId), delete: (logId) => invoke("logs:delete", logId),
    clear: () => invoke("logs:clear"), export: (logId) => invoke("logs:export", logId),
  },
  settings: { update: (input) => invoke("settings:update", input) },
  terminal: {
    open: (input) => invoke("terminal:open", input),
    write: (input) => invoke("terminal:write", input),
    resize: (input) => invoke("terminal:resize", input), close: (sessionId) => invoke("terminal:close", sessionId),
  },
  serial: { list: () => invoke("serial:ports") },
  sftp: {
    open: (input) => invoke("sftp:open", input), list: (input) => invoke("sftp:list", input),
    mkdir: (input) => invoke("sftp:mkdir", input), delete: (input) => invoke("sftp:delete", input),
    rename: (input) => invoke("sftp:rename", input), upload: (input) => invoke("sftp:upload", input),
    download: (input) => invoke("sftp:download", input), close: (sessionId) => invoke("sftp:close", sessionId),
  },
  hostKey: { decision: (input) => invoke("hostKey:decision", input) },
  edit: {
    copy: () => invoke("edit:copy"), cut: () => invoke("edit:cut"),
    paste: () => invoke("edit:paste"), selectAll: () => invoke("edit:select-all"),
  },
  window: { minimize: () => invoke("window:minimize"), maximize: () => invoke("window:maximize"), close: () => invoke("window:close") },
  clipboard: { read: () => invoke("clipboard:read"), write: (text) => invoke("clipboard:write", text) },
  view: {
    reload: () => invoke("view:reload"), toggleFullscreen: () => invoke("view:toggle-fullscreen"),
    zoomIn: () => invoke("view:zoom-in"), zoomOut: () => invoke("view:zoom-out"), zoomReset: () => invoke("view:zoom-reset"),
  },
  events: {
    stateChanged: (callback) => subscribe("state:changed", callback),
    terminalData: (callback) => subscribe("terminal:data", callback),
    terminalStatus: (callback) => subscribe("terminal:status", callback),
    hostKeyVerify: (callback) => subscribe("hostKey:verify", callback),
    forwardingStatus: (callback) => subscribe("forwarding:status", callback),
  },
};

// No generic send/invoke, filesystem, process or Node primitive crosses the bridge.
contextBridge.exposeInMainWorld("remoteSSH", Object.freeze(api));
