import { app, BrowserWindow, dialog, Menu, protocol, session, shell } from "electron";
import { promises as fs } from "node:fs";
import path from "node:path";
import { CredentialService } from "./credentials";
import { CsvService } from "./csvService";
import { ForwardingManager } from "./forwarding";
import { HostKeyService } from "./hostKeys";
import { registerIpc } from "./ipc";
import { SftpManager } from "./sftp";
import { AppStore, SecretStore } from "./store";
import { SshConnector } from "./ssh";
import { TerminalManager } from "./terminal";
import { errorMessage } from "./utils";

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
// Headless verification mode: exits 0 once the window finished loading (used by CI).
const SMOKE_TEST = process.argv.includes("--smoke");
// Test hook (E2E): isolated profile directory so automated runs never touch the
// user's real hosts/credentials. Must run before the app is ready.
if (process.env.REMOTESSH_USER_DATA) app.setPath("userData", process.env.REMOTESSH_USER_DATA);
const PRODUCTION_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:", "img-src 'self' data:", "connect-src 'none'",
  "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
  "worker-src 'self' blob:",
].join("; ");
const DEVELOPMENT_CSP = [
  "default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:", "img-src 'self' data:", "connect-src 'self' ws://127.0.0.1:5173 http://127.0.0.1:5173",
  "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join("; ");

protocol.registerSchemesAsPrivileged([{
  scheme: "app",
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
}]);

// Last-resort safety net: protocol-level SSH errors (server disconnect,
// connection reset, decrypt failure) must never surface as Electron crash
// dialogs. Owners handle their own errors; anything escaping them is logged.
process.on("uncaughtException", (error) => {
  console.error("Erro não tratado no processo principal:", errorMessage(error));
});
process.on("unhandledRejection", (reason) => {
  console.error("Promessa rejeitada não tratada:", errorMessage(reason));
});

let mainWindow: BrowserWindow | undefined;
let closeApproved = false;
let quitting = false;
let cleaned = false;

function send(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send(channel, payload);
  }
}

function contentType(filePath: string): string {
  const types: Record<string, string> = {
    ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml", ".png": "image/png", ".woff": "font/woff", ".woff2": "font/woff2",
    ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  };
  return types[path.extname(filePath).toLocaleLowerCase()] ?? "application/octet-stream";
}

function registerAppProtocol(): void {
  const root = path.resolve(__dirname, "../../frontend/dist");
  protocol.handle("app", async (request) => {
    const url = new URL(request.url);
    if (url.hostname !== "remotessh") return new Response("Forbidden", { status: 403 });
    let pathname: string;
    try { pathname = decodeURIComponent(url.pathname); } catch { return new Response("Bad path", { status: 400 }); }
    if (pathname === "/") pathname = "/index.html";
    const filePath = path.resolve(root, `.${pathname}`);
    if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) return new Response("Forbidden", { status: 403 });
    try {
      const data = await fs.readFile(filePath);
      return new Response(new Uint8Array(data), {
        headers: {
          "Content-Type": contentType(filePath),
          "Content-Security-Policy": PRODUCTION_CSP,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "no-cache",
        },
      });
    } catch {
      return new Response("Not found", { status: 404, headers: { "Content-Security-Policy": PRODUCTION_CSP } });
    }
  });
}

function harden(window: BrowserWindow): void {
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    const allowed = DEV_URL ? url.startsWith(DEV_URL) : url.startsWith("app://remotessh/");
    if (!allowed) event.preventDefault();
  });
}

async function confirmClose(window: BrowserWindow): Promise<void> {
  const result = await dialog.showMessageBox(window, {
    type: "question",
    title: "Fechar RemoteSSH",
    message: "Deseja fechar o RemoteSSH? Conexões e forwardings serão encerrados.",
    buttons: ["Cancelar", "Fechar"],
    defaultId: 1,
    cancelId: 0,
    noLink: true,
  });
  if (result.response === 1 && !window.isDestroyed()) {
    closeApproved = true;
    window.close();
  }
}

async function createWindow(store: AppStore): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    frame: false,
    backgroundColor: "#101522",
    title: "RemoteSSH",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: Boolean(DEV_URL),
    },
  });
  harden(mainWindow);
  mainWindow.on("close", (event) => {
    if (quitting || closeApproved || !store.get().settings.confirmOnClose) return;
    event.preventDefault();
    void confirmClose(mainWindow as BrowserWindow);
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.on("closed", () => { mainWindow = undefined; });
  if (DEV_URL) await mainWindow.loadURL(DEV_URL);
  else await mainWindow.loadURL("app://remotessh/index.html");
}

async function startup(): Promise<void> {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  Menu.setApplicationMenu(null);
  await app.whenReady();
  if (process.platform !== "linux") console.warn("RemoteSSH é suportado apenas no Linux; este runtime não é um alvo válido.");

  registerAppProtocol();
  const currentSession = session.defaultSession;
  currentSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  currentSession.setPermissionCheckHandler(() => false);
  if (DEV_URL) {
    currentSession.webRequest.onHeadersReceived({ urls: [`${DEV_URL}/*`] }, (details, callback) => {
      callback({ responseHeaders: { ...details.responseHeaders, "Content-Security-Policy": [DEVELOPMENT_CSP] } });
    });
  }

  const userData = app.getPath("userData");
  const store = new AppStore(userData, (state) => send("state:changed", state));
  const secrets = new SecretStore(userData);
  await store.load();
  await secrets.load();
  const hostKeys = new HostKeyService(store, (event) => send("hostKey:verify", event));
  const connector = new SshConnector(store, secrets, hostKeys);
  const terminal = new TerminalManager(store, connector, {
    data: (event) => send("terminal:data", event),
    status: (event) => send("terminal:status", event),
  });
  const getWindow = () => mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const sftp = new SftpManager(terminal, getWindow);
  terminal.onClose((sessionId) => sftp.closeByTerminal(sessionId));
  const forwarding = new ForwardingManager(store, connector, (event) => send("forwarding:status", event));
  const credentials = new CredentialService(store, secrets, getWindow);
  const csv = new CsvService(store, secrets, credentials, getWindow);
  registerIpc({ store, credentials, csv, terminal, sftp, forwarding, hostKeys, getWindow });

  app.on("before-quit", (event) => {
    if (cleaned) return;
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    void (async () => {
      hostKeys.rejectAll();
      await Promise.allSettled([forwarding.closeAll(), sftp.closeAll(), terminal.closeAll()]);
      await store.flush();
      cleaned = true;
      app.quit();
    })().catch((error) => {
      console.error("Falha no cleanup:", errorMessage(error));
      cleaned = true;
      app.exit(1);
    });
  });
  app.on("activate", () => { if (!mainWindow) void createWindow(store); });
  app.on("window-all-closed", () => app.quit());
  await createWindow(store);
  if (SMOKE_TEST) {
    console.log("SMOKE_OK: janela carregada com sucesso.");
    app.exit(0);
  }
}

void startup().catch((error) => {
  console.error("Falha fatal ao iniciar RemoteSSH:", error);
  if (app.isReady() && !SMOKE_TEST) dialog.showErrorBox("RemoteSSH não pôde iniciar", errorMessage(error));
  app.exit(1);
});
