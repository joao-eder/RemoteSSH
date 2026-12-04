# RemoteSSH — front-end

Interface React do RemoteSSH, um cliente SSH desktop para Linux inspirado no Termius
(referência: https://docs.termius.com/). Esta camada é **só a interface**: toda ação de
rede, arquivo ou persistência passa pela bridge isolada `window.remoteSSH`
(`src/platform.ts`) exposta pelo processo principal do Electron. Sem o Electron, as
chamadas informam que exigem o aplicativo desktop.

**Sem login nem conta de usuário.** Os hosts ficam em um **arquivo CSV local** (como o
"Import → CSV" do Termius). Por isso não existem vaults online, sincronização na nuvem,
avatar de conta nem convite de membros. Senhas e chaves ficam no keyring do sistema
(Secret Service/GNOME Keyring), nunca no CSV.

- **Stack:** React 19, TypeScript, Vite 8, Tailwind CSS 4, xterm.js e fonte Poppins (via `@fontsource`, funciona offline).
- **Design de referência:** `../design/remoteATP.figcraft` (abre no FigCraft) e os PNGs em `../design/telas/`.

## Rodar

```bash
npm install
npm run dev      # http://localhost:5173 (inspeção visual; sem backend)
npm run build    # tsc + vite build → dist/ (usado pelo Electron)
npm test         # vitest (utilitários de host/grupos)
```

Tamanho de referência da janela: **1536 × 818**, a janela maximizada em
1920×1080 com escala de 125%. O layout se adapta a janelas maiores e menores
(mínimo de 960 px de largura). Quanto mais estreita a janela, menos colunas de cards.

## Estrutura

```
src/
  App.tsx              shell da janela: barra de título, sidebar, abas de sessão,
                       Serial/Terminal/SFTP/Settings e modais; atalhos globais
  platform.ts          ponte tipada com o Electron: invoke (canal → método da API) e onEvent
  actions.ts           TODAS as ações dos botões; cada uma chama a bridge e trata erros com Toast
  data/
    appStore.ts        estado do app vindo do backend (hosts, grupos, credenciais,
                       snippets, forwardings, known hosts, logs, settings)
    terminalStore.ts   abas de sessão reais (local/SSH/Telnet/serial), buffers de saída,
                       sinal de "não lida" e a aba Serial antes de conectar
    terminalSettings.ts tema, fonte e tamanho do terminal (painel Themes), persistidos em localStorage
    forwardingStore.ts estado de túneis ativos (eventos do backend)
    hostFilters.ts     filtros de exibição da página Hosts (grupo, tags, ordenação)
  icons/Icon.tsx       conjunto de ícones SVG (<Icon name="server" size={16} />)
  styles/index.css     tokens de cor (@theme do Tailwind) e estilos globais
  components/
    TitleBar.tsx       barra superior: menu ☰ com submenus, aba do arquivo de hosts, SFTP,
                       abas de sessão, nova aba, notificações, painel lateral e botões da janela
    HostDetails.tsx    painel "Host Details": endereço, geral, protocolo/porta, credenciais
                       (senha → keyring), legacy algorithms, agent forwarding, snippet e jump host
    AppModals.tsx      formulários modais (host, grupo, credencial, snippet, forwarding,
                       execução de snippet, seletor de SFTP, serial, log)
    HostKeyPrompt.tsx  confirmação de fingerprint antes da autenticação
    Toast.tsx          avisos rápidos ("4 hosts importados", erros de conexão)
    Sidebar.tsx        navegação lateral (Hosts, Keychain, Port Forwarding, Snippets, Known Hosts, Logs)
    Buttons.tsx        SplitButton (+ dropdown), GhostButton, SecondaryButton, IconButton, Dropdown
    Content.tsx        Toolbar, ViewMenu (Grid/List), Card, CardGrid, SectionTitle, EmptyState
    Popover.tsx        popover que fecha com clique fora ou Esc
  pages/
    HostsPage.tsx      busca + Connect, grupos e hosts reais, painel de host / novo grupo
    VaultPages.tsx     Keychain, Port Forwarding, Snippets e Known Hosts (dados do backend)
    LogsPage.tsx       histórico de sessões reais (data, usuário, host, salvar log)
    SftpPage.tsx       navegador de arquivos remoto
    SettingsPage.tsx   configurações locais (fonte, scrollback, registro de sessões)
  views/
    TerminalView.tsx   xterm.js real por sessão + painel lateral (ações, snippets,
                       histórico digitado, temas)
    SerialView.tsx     formulário serial antes de conectar (portas reais, baud rate, avançado)
```

## Comportamentos principais

| Onde | Comportamento |
|---|---|
| Sidebar | Troca de seção. A seção fica no hash da URL (`#logs`, `#keychain`…) |
| ☰ (barra de título) | Menu do app com submenus Edit (Copy/Cut/Paste/Select All), View (Reload, Fullscreen, Zoom), Window (Minimize/Maximize/Close) e Help (About), ligados aos canais `edit:*`/`view:*`/`window:*` |
| `hosts.csv ▾` | Mostra o arquivo aberto (ponto creme = alterações não salvas). Setinha: Open, Save, Import from CSV…, Export to CSV…, CSV template — todos via canais `csv:*` |
| Hosts → busca | Filtra grupos e hosts enquanto digita. Enter ou **Connect** chama `actions.quickConnect("user@host")` |
| Hosts → cards | Clique seleciona. Lápis abre o **Host Details**. **Duplo clique** conecta e abre uma aba SSH/Telnet |
| Host Details | Salva automaticamente (debounce) em `hosts:upsert`. Senha digitada vira uma credencial cifrada (`credentials:upsert`) vinculada ao host; o campo mostra "Senha salva" sem revelar o valor. Protocolo SSH/Telnet, porta, Backspace, Legacy algorithms (ligado por padrão), Agent forwarding, Startup snippet e Jump host |
| Serial | Lista as portas reais do sistema (`serial:ports`), baud rate e Advanced (data bits, parity, stop bits, flow control). **Connect** abre a sessão e a aba vira um terminal |
| Abas de sessão | Fechar encerra a sessão real. Ponto laranja = saída nova em aba em segundo plano |
| Painel do terminal | ◫ mostra/esconde. Abas: ações rápidas, snippets (enviam o comando ao terminal conectado), histórico do que foi digitado (clique reenvia) e temas com fonte/tamanho persistentes |
| Logs | Data/usuário/host vêm das sessões reais; 🔖 salva ou remove o log (`logs:toggleSaved`) |
| Atalhos | `Ctrl+L` terminal local, `Ctrl+1` Hosts, `Ctrl+2` SFTP, `Ctrl+W` fecha a aba de sessão, `Ctrl+O` abrir arquivo de hosts, `Ctrl+S` salvar, `Ctrl+,` Settings |

## Cores (tokens)

Tema **grafite**: fundos pretos e cinza-grafite, com os tons mais claros nos cards e na busca, e texto cinza-claro.
A paleta da marca entra como destaque:

| Cor | Valor | Papel |
|---|---|---|
| Verde escuro | `#143022` | destaque: fundo dos ícones dos cards, Connect ativo, selo de servidor nos Logs |
| Creme | `#F8EDD9` | log salvo, ponto de "não salvo" no arquivo de hosts |
| Verde | `#317039` | `accent-ring`: contorno do card selecionado, foco dos campos, etapa ativa da serial, tema selecionado |

Os tokens ficam em `src/styles/index.css` e têm os mesmos valores das variáveis do arquivo FigCraft.
Viram classes do Tailwind (`bg-surface`, `text-fg-secondary`, `bg-accent`…).

| Token | Valor | Uso |
|---|---|---|
| `titlebar` | `#111312` | barra de título |
| `surface` | `#1D201F` | sidebar, toolbar, cards |
| `content` | `#151716` | área principal |
| `input` | `#2A2E2C` | busca, item ativo, botão de salvar |
| `button` | `#282C2A` | botões "New …" |
| `accent` | `#143022` | ícones dos cards, Connect ativo |
| `accent-hover` | `#1C4230` | hover do Connect |
| `accent-ring` | `#317039` | seleção e foco |
| `fg` | `#ECEDEC` | texto principal e ícones |
| `fg-secondary` | `#8E9490` | textos secundários |
| `accent-light` | `#F8EDD9` | log salvo, ponto de "não salvo" |

Mantidas fora da paleta: selos de sistema operacional (Ubuntu `#E95420`, Debian `#CE0056`)
e o menu ☰, que imita o menu nativo do Windows (cinzas).

Os ícones (`src/icons/Icon.tsx`) são desenhos próprios no estilo do Termius. Usam `currentColor`.

Os nomes dos temas de terminal mantêm a referência cosmética "remoteATP" (Dark/Light)
junto dos demais temas; nenhum recurso do aplicativo depende desse nome.

O formato do CSV de hosts está documentado no [README da raiz](../README.md#csv).
