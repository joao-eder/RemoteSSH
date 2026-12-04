# RemoteSSH — backend Electron

Processo principal (main), preload e serviços de protocolo do RemoteSSH. TypeScript puro, compilado com `tsc -p electron/tsconfig.json` para `dist/electron`.

## Arquitetura

```text
main.ts       janela, CSP, protocolo app://, ciclo de vida e cleanup
preload.ts    bridge isolada (contextIsolation + sandbox), API namespaced congelada
api.ts        tipos públicos da bridge
ipc.ts        handlers ipcMain com validação de entrada por canal
store.ts      AppStore (estado JSON atômico) e SecretStore (safeStorage)
ssh.ts        SshConnector: autenticação, jump hosts, verificação de chave de host
terminal.ts   sessões SSH/Telnet/local (node-pty)/serial com logs
sftp.ts       SFTP sobre a sessão SSH de um terminal
forwarding.ts túneis local/remote/dynamic (SOCKS5)
hostKeys.ts   known hosts (SHA256) e fila de confirmação
credentials.ts segredos cifrados, geração Ed25519/RSA
csv.ts/csvService.ts parser RFC4180, dedupe, import/export atômicos
utils.ts      atomicWrite, validações, leitura de arquivos
```

## Bridge IPC

O preload **não expõe `ipcRenderer` genérico**. `window.remoteSSH` é um objeto congelado com namespaces tipados (`state`, `hosts`, `groups`, `csv`, `credentials`, `snippets`, `forwardings`, `knownHosts`, `logs`, `settings`, `terminal`, `sftp`, `hostKey`, `window`, `edit`, `view`) e um objeto `events` para os cinco canais de push:

- `state:changed` — snapshot completo de `AppState` após cada mutação persistida.
- `terminal:data` / `terminal:status` — bytes e transições de sessão.
- `hostKey:verify` — solicitação de confiança (fail-closed até a decisão).
- `forwarding:status` — `{ id, active, message? }`, inclusive quedas de SSH.

O renderer traduz nomes de canal para a API tipada em `frontend/src/platform.ts`; canais desconhecidos falham no renderer sem alcançar o processo privilegiado.

## Modelo de dados

`state.json` (userData): hosts, grupos, credenciais (só metadados públicos), snippets, forwardings, known hosts, logs e settings. Toda mutação passa por `AppStore.update`, uma transação copy-on-write serializada: o arquivo só é substituído (via `atomicWrite`: tempfile exclusivo + fsync + rename) depois que o mutator conclui, e o estado anterior permanece íntegro em caso de falha. `dirty` é controlado pelo backend.

`secrets.json` (userData): blobs `safeStorage:v2:*` por credencial. `SecretStore.assertAvailable` **falha fechada**:

- recusa `basic_text` (texto plano);
- exige `isAsyncEncryptionAvailable` (Secret Portal/keyring);
- roda apenas em Linux.

## Segurança

- Janela sem frame com `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`; menu nativo desabilitado.
- CSP de produção restritiva via protocolo `app://`; navegação externa bloqueada, links https vão para o shell.
- Permissões do Chromium negadas por padrão (`setPermissionRequestHandler`).
- SSH: `hostVerifier` compara o fingerprint SHA256 com os known hosts; chave desconhecida ou alterada emite `hostKey:verify` e **só autentica após decisão positiva**, persistindo a chave antes de prosseguir. Decisões expiram em 5 minutos e são canceladas no fechamento do app.
- CSV: exportação nunca inclui senha/chave/passphrase; importação com senha exige cofre disponível antes de qualquer mutação.
- Senhas de jumping: credenciais nunca trafegam pelo renderer, apenas entre main e ssh2.
- Clipboard limitado a 10 MiB por operação.

## Terminal

- **SSH** (`ssh2`): host salvo ou destino efêmero `user@host:porta` (Quick Connect — nunca persistido); cadeia de jump hosts com limite de 8 e detecção de ciclo. Hosts podem ativar **algoritmos legados** (`legacyAlgorithms`) para equipamentos que não negociam KEX/ciphers modernos; nesse caso o timeout de handshake sobe para 30 s.
- Erros de conexão têm handler permanente durante toda a vida do cliente (pré e pós handshake) e são roteados ao dono da sessão; `process.on("uncaughtException")` é a última linha de defesa e registra no log em vez de abrir dialog de crash.
- **Local**: `node-pty` com `$SHELL` (fallback `/bin/bash`). Se o módulo nativo não estiver disponível, cai para `spawn` **sem PTY**, avisando explicitamente — resize não funciona nesse modo.
- **Telnet**: socket TCP cru com negociação IAC mínima; não é criptografado.
- **Serial**: `serialport` com path e baud rate validados; erros nativos são reportados, nunca simulados.
- Logs de sessão são anexados em chunks (750 ms) e persistidos com flush no fechamento e no quit.

## Port forwarding

Servidores TCP em memória (`net.Server`) para local/dynamic; `forwardIn`/`tcp connection` para remote. SOCKS5 suporta CONNECT (v5, sem autenticação); UDP ASSOCIATE e BIND são recusados com código apropriado. Túneis morrem com a conexão SSH e emitem `forwarding:status`. Estado ativo não é persistido.

## SFTP

Opera sobre o `ssh2.Client` de uma sessão de terminal SSH conectada (o frontend abre o terminal antes de `sftp:open`). Diálogos nativos para upload/download; cancelamentos retornam `null` (não são erros).

## Testes

```bash
npm test          # vitest na raiz: csv, utils (atomic/readTextFile), hostKeys
npm run typecheck # tsc --noEmit no processo principal
npm run build     # typecheck + compilação backend + build frontend
```

Testes de rede real não existem por design; os protocolos são exercitados com parsers, criptografia de fingerprint e sistema de arquivos temporário.

## Limitações conhecidas

- Linux é o único alvo de segredos e de distribuição; outros sistemas recebem aviso em runtime.
- `node-pty`/`serialport` exigem rebuild nativo para a versão do Electron empacotada.
- Flatpak concede `--device=all` para acesso serial (não há grant narrower para ttyUSB/ttyACM).
- Mosh não é suportado e não pode ser cadastrado.
