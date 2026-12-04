# RemoteSSH

Cliente desktop local de SSH, SFTP, terminal e encaminhamento de portas para **Linux**, com interface inspirada no fluxo do Termius e no design fornecido em `design/`.

RemoteSSH não possui conta, login, servidor próprio, sincronização, vault online, integrações de nuvem, IA ou telemetria. Os dados ficam no computador do usuário.

## Recursos

- Hosts SSH e Telnet, grupos/subgrupos, tags e Quick Connect.
- Modo de compatibilidade com algoritmos SSH legados **ativado por padrão** para equipamentos antigos (switches, roteadores e appliances que só suportam KEX/ciphers antigos); cada host pode desativá-lo nos detalhes.
- Encaminhamento de agente SSH por host (opcional, nos detalhes do host).
- Mapeamento de Backspace por host (padrão, Ctrl+H ou Delete) para equipamentos que esperam outro byte.
- Falhas de conexão (servidor fechou a conexão, timeout de handshake, queda de rede) são reportadas na interface, nunca como erro interno do aplicativo.
- Importação e exportação de hosts em CSV, com validação por linha e deduplicação.
- Keychain local para senhas e chaves privadas; geração de chaves Ed25519 e RSA.
- Verificação de chaves de host por fingerprint SHA256 antes da autenticação.
- Terminal remoto e local com múltiplas abas, scrollback, ajuste de tamanho, snippets no painel lateral, histórico de comandos digitados e temas com fonte/tamanho persistentes.
- SFTP para listar, criar pastas, renomear, excluir, enviar e baixar arquivos.
- Port forwarding local, remoto e dinâmico (SOCKS).
- Snippets, inclusive execução em múltiplos hosts após a conexão.
- Sessões Telnet e seriais (porta, baud rate, data bits, paridade, stop bits e flow control RTS/CTS ou XON/XOFF), known hosts e logs locais exportáveis.

Túneis e sessões permanecem ativos somente enquanto o aplicativo estiver em execução. Telnet não oferece criptografia. Mosh, colaboração e recursos dependentes de conta não fazem parte do escopo.

## Stack

- **Desktop:** Electron e Node.js.
- **Backend:** TypeScript, `ssh2`, `node-pty` e `serialport`.
- **Frontend:** React, TypeScript, Vite, Tailwind CSS e xterm.js.
- **Persistência:** JSON local com escrita atômica; segredos separados dos metadados.
- **Distribuição alvo:** pacote `.deb` para Ubuntu 24.04+ (publicado automaticamente pelo CI), com build Flatpak mantido como script local.

O renderer não recebe acesso direto ao Node.js. A bridge isolada `window.remoteSSH` expõe somente IPC e eventos explicitamente permitidos.

## Desenvolvimento

Requisitos: Node.js compatível com as dependências, npm, ferramentas de compilação para módulos nativos e uma sessão Linux com Secret Service/GNOME Keyring para armazenar credenciais.

```bash
npm ci
npm --prefix frontend ci
npm run dev
```

Outros comandos:

```bash
npm run typecheck             # processo principal e preload
npm test                      # testes do backend (Vitest, na raiz)
npm --prefix frontend test    # testes do frontend
npm run test:e2e              # E2E do Electron real (requer build e Linux/Xvfb)
npm run build                 # typecheck + backend + frontend
```

O preview Vite (`npm --prefix frontend run dev`) serve apenas para inspeção visual. Sem o Electron, operações de arquivo, SSH e terminal informam que exigem o aplicativo desktop.

## CSV

O importador aceita vírgula ou ponto e vírgula, BOM UTF-8 e campos RFC 4180 entre aspas. O cabeçalho principal é:

```csv
Groups,Label,Tags,Hostname/IP,Protocol,Port,Username
Clientes/Produção,Web 01,"web;crítico",192.0.2.10,SSH,22,ubuntu
```

Também são reconhecidos aliases usuais de cabeçalho. `Password` pode ser aceito na **importação** para criar uma credencial cifrada. Se o cofre seguro não estiver disponível, uma importação com senha falha em vez de gravar texto puro.

A **exportação nunca inclui senhas, chaves privadas ou passphrases**. Portas devem estar entre 1 e 65535 e protocolos desconhecidos são rejeitados. O modelo pode ser gerado pelo menu do arquivo de hosts.

## Segurança

- Uma chave SSH desconhecida ou alterada exige confirmação antes da autenticação.
- A alteração de uma chave conhecida é destacada como risco; a conexão não prossegue silenciosamente.
- Credenciais usam `safeStorage` com backend seguro. O fallback `basic_text` é recusado.
- Arquivos de estado são gravados de forma atômica para reduzir corrupção em falhas.
- A CSP do renderer bloqueia objetos, frames e formulários externos.
- Logs podem conter saída sensível de comandos; devem ser tratados como dados locais confidenciais.

## Flatpak

O manifesto e os metadados estão em `flatpak/`. Em um Linux com `flatpak`, `flatpak-builder` e os runtimes necessários:

```bash
npm run flatpak-build
```

O script compila o aplicativo, monta o bundle e exporta `release/RemoteSSH-<versão>-x86_64.flatpak` (versão lida do `package.json`). O acesso serial no Flatpak atualmente requer `--device=all`; documentação e permissões devem ser revistas antes de uma distribuição pública.

## CI e releases (GitHub Actions)

O GitHub executa a validação real em **Ubuntu 24.04** (`ubuntu-24.04`):

- **CI** (`.github/workflows/ci.yml`): roda a cada push em `main` e PRs — typecheck, **90 testes** (40 backend + 50 frontend: unitários e de componentes), build de produção, um **smoke test** que inicia o Electron de verdade sob `xvfb` (`electron . --smoke` sai com código 0 só se a janela carregar) e **testes E2E** que exercitam fluxos reais do app (boot, criação de host com auto-save e menu de contexto do card, Serial, Settings, Shell History) contra um perfil isolado (`REMOTESSH_USER_DATA`) no mesmo Ubuntu.
- **Release** (`.github/workflows/release.yml`): roda a cada tag `v*` (ou manualmente em *Actions → Release → Run workflow*). Valida que a tag corresponde à versão do `package.json`, roda o build completo e empacota um **`.deb`** com `electron-builder`, publicando-o em **Releases**.

O alvo de distribuição é o `.deb` — instalação direta no Ubuntu/Debian, sem sandbox nem dependência de runtimes externos no CI. O empacotamento Flatpak (`flatpak/`, `npm run flatpak-build`) permanece disponível para build local, mas não faz parte da release automática; a reavaliação do CI Flatpak está pendente.

Para gerar uma release:

```bash
git tag v0.1.0
git push origin v0.1.0
```

Ao final, o `.deb` aparece em `https://github.com/joao-eder/RemoteSSH/releases`.

Instalação no Ubuntu 24.04+:

```bash
sudo apt install ./remotessh_0.1.0_amd64.deb
```

### Estado da validação

O ambiente de desenvolvimento atual é Windows. TypeScript, testes unitários e builds locais não comprovam compatibilidade com Ubuntu ou Flatpak. O CI no GitHub Actions cobre build, testes, smoke test do Electron e o build Flatpak em Ubuntu 24.04 — mas a **execução interativa** (SSH/SFTP contra servidores reais, GNOME Keyring, túneis, instalação do bundle no desktop) precisa ser testada manualmente no Linux antes de qualquer afirmação de release validada.

## Estrutura

```text
electron/   processo principal, IPC, persistência e protocolos
frontend/   interface React e testes do renderer
shared/     contratos TypeScript compartilhados
flatpak/    manifesto, desktop file, ícone e metadados
scripts/    automação de build
 design/    referências visuais originais
```

Repositório privado: `https://github.com/joao-eder/RemoteSSH`.
