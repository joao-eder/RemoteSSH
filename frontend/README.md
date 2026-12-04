# RemoteSSH — frontend

Interface React/TypeScript do **RemoteSSH**, cliente SSH desktop local para **Linux (Ubuntu 24.04+ como alvo de validação)**, com distribuição preferencial via **Flatpak**.

O visual deriva de `../design/remoteATP.figcraft` e dos PNGs em `../design/telas/`: tema grafite, Poppins, sidebar, cards, menus e tokens originais. As novas telas usam os mesmos componentes e cores.

## Princípios

- Sem login, conta, nuvem, sincronização ou telemetria.
- Nenhum dado mock no fluxo do aplicativo.
- Toda operação privilegiada passa pela bridge isolada `window.remoteSSH` do Electron.
- Senhas e chaves não são incluídas no CSV exportado.
- O preview Vite serve apenas para inspeção visual; conexões e arquivos exigem o backend desktop.

## Comandos

Na raiz do repositório, use `npm run dev` para abrir o app Electron. Neste diretório:

```bash
npm install
npm run dev      # preview visual em http://localhost:5173
npm test         # validações do frontend
npm run build    # typecheck + build de produção
```

## Estrutura

- `src/platform.ts`: IPC tipado e eventos do processo principal.
- `src/data/appStore.ts`: estado persistente recebido do backend.
- `src/data/terminalStore.ts`: sessões, abas e buffers do terminal.
- `src/actions.ts`: fachada das ações da UI.
- `src/components/AppModals.tsx`: formulários reais no estilo do design.
- `src/pages/TerminalPage.tsx`: terminal xterm.
- `src/pages/SftpPage.tsx`: navegação e transferências SFTP.
- `src/styles/index.css`: tokens visuais originais e estilos globais.

A especificação compartilhada dos dados está em `../shared/types.ts`. A arquitetura e as instruções Flatpak ficam na documentação da raiz e em `../electron/README.md`.
