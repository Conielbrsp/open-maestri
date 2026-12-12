# Guia Completo da CLI do Maestri (`maestri`)

O **Maestri** é um workspace espacial para agentes de IA, terminais, notas e portais (navegador e dispositivos Android). A CLI `maestri` permite que agentes e usuários automatizem e controlem todo o canvas via linha de comando.

> **Dica:** Para consultar todas as flags e detalhes atualizados de qualquer comando, execute `maestri <comando> --help` ou `maestri help <comando>`.

---

## Sumário

1. [Comunicação entre Agentes e Notificações](#1-comunicação-entre-agentes-e-notificações)
2. [Maestri Chat](#2-maestri-chat)
3. [Notas (Sticky Notes e Fichários)](#3-notas-sticky-notes-e-fichários)
4. [Portais (Navegador e Android)](#4-portais-navegador-e-android)
5. [Controle do Computador (`computer`)](#5-controle-do-computador-computer)
6. [Gestão de Equipe e Canvas (Modo Maestro)](#6-gestão-de-equipe-e-canvas-modo-maestro)
7. [Rotinas Agendadas (`routine`)](#7-rotinas-agendadas-routine)
8. [Workspaces, Floors e Spaces](#8-workspaces-floors-e-spaces)
9. [Diagnóstico e Ajuda](#9-diagnóstico-e-ajuda)

---

## 1. Comunicação entre Agentes e Notificações

### `maestri list`
Lista o seu próprio nome no canvas e todos os agentes, notas (incluindo fichários e notas encadeadas) e portais conectados ao seu terminal.
```powershell
maestri list
```

### `maestri ask`
Envia um prompt para um ou mais agentes conectados e aguarda a resposta.
- **Um agente:**
  ```powershell
  maestri ask "Agent Name" "Explique o erro no arquivo X"
  ```
- **Vários agentes em paralelo (`--batch`):** recebe um mapa JSON de `agente -> prompt` e retorna um array JSON com `{name, output}` (ou `{name, error}`) assim que todos terminarem.
  ```powershell
  maestri ask --batch '{"Agente A": "Revise o backend", "Agente B": "Revise o frontend"}'
  ```
- **Entrada bruta (`--raw`):** envia sequências de teclas diretamente ao terminal do agente (útil para menus interativos ou comandos de shell diretos). Suporta escapes como `\n` (Enter), `\t` (Tab), `\e` (ESC), `\x03` (Ctrl-C), `\e[A` (seta para cima) e `\e[Z` (Shift-Tab).
  ```powershell
  maestri ask "Agent Name" --raw "2\n"
  ```

### `maestri check`
Lê a saída atual do terminal de um agente conectado sem enviar nenhum comando ou prompt. Útil para acompanhar progresso de tarefas longas.
```powershell
maestri check "Agent Name"
```

### `maestri notify`
Envia uma notificação nativa do sistema operacional para o usuário.
```powershell
maestri notify "Build concluído com sucesso!"
```

---

## 2. Maestri Chat

Comandos exclusivos para interações originadas no **Maestri Chat**.

### `maestri say`
Envia uma resposta no Maestri Chat.
- **Texto simples:** `maestri say "Tarefa concluída."`
- **A partir de arquivo ou imagem (`--file`):** envia texto UTF-8 ou anexa uma imagem; sem caminho, lê o arquivo padrão de resposta.
  ```powershell
  maestri say --file ./relatorio.md
  ```
- **Atualização intermediária (`--progress`):** envia um status parcial enquanto a tarefa ainda roda.
  ```powershell
  maestri say --progress "Analisando dependências..."
  ```
- **Anexar arquivos (`--attach`):** entrega um ou mais arquivos junto com a resposta (pode repetir `--attach`).
  ```powershell
  maestri say --attach ./grafico.png --attach ./dados.csv "Aqui estão os resultados."
  ```
- **Pergunta interativa (`--question` / `--option`):** cria um balão de múltipla escolha para o usuário.
  ```powershell
  maestri say --question "Qual ambiente?" --option "Staging" --detail "Recomendado para testes" --recommended --option "Produção"
  ```
- **Responder em uma thread específica (`--thread <cor>`):** direciona a resposta para uma das threads coloridas em vez da última mensagem.

### `maestri recall`
Consulta o histórico e anexos salvos nas threads do Maestri Chat.
- **Ler histórico da thread atual ou de outra:**
  ```powershell
  maestri recall [thread] [--turns N | --last day|week|month | --from DATE [--to DATE] | --all] [--json]
  ```
- **Listar todas as 7 threads (indicando quais estão vazias):**
  ```powershell
  maestri recall list
  ```
- **Recuperar um anexo armazenado:** retorna um caminho local acessível pelo terminal.
  ```powershell
  maestri recall attachment <id>
  ```

---

## 3. Notas (Sticky Notes e Fichários)

### `maestri note create`
Cria uma nova nota no canvas conectada ao seu terminal e imprime o nome atribuído.
- `--name "Nome"`: fixa um nome estável (sem isso, o nome acompanha a primeira linha da nota).
- `--stack ["Fichário"]`: arquiva a nota dentro de um fichário (cria o fichário se não existir).
- `--color C`: define a cor da nota.
```powershell
maestri note create "# Plano de Testes" --name "Plano" --stack "QA" --color blue
```

### `maestri note import`
Importa um arquivo `.md` ou `.txt` como nota no canvas.
- Sem `--copy`: a nota fica vinculada ao arquivo original (editar a nota edita o arquivo no disco).
- Com `--copy`: cria uma cópia independente dentro do Maestri.
```powershell
maestri note import "README.md"
maestri note import "README.md" --copy
```

### `maestri note read`
Lê o conteúdo de uma nota com números de linha. Opcionalmente aceita `offset` (linha inicial) e `limit` (quantidade de linhas).
```powershell
maestri note read "Plano"
maestri note read "Plano" 10 20
```

### `maestri note write`
Substitui todo o conteúdo de uma nota existente.
```powershell
maestri note write "Plano" "# Novo conteúdo completo"
```

### `maestri note edit`
Substitui um trecho específico de texto dentro de uma nota (mais seguro que `write` quando a nota já tem conteúdo).
```powershell
maestri note edit "Plano" "pendente" "concluído"
```

### `maestri note stack` / `maestri note unstack`
- `stack`: arquiva ou move uma nota existente para dentro de um fichário.
- `unstack`: retira uma nota de seu fichário, deixando-a solta no canvas.
```powershell
maestri note stack "Plano" "QA"
maestri note unstack "Plano"
```

### `maestri note delete`
Remove permanentemente uma nota ou um fichário inteiro com suas notas (`--stack`). **Comando destrutivo.**
```powershell
maestri note delete "Plano"
maestri note delete --stack "QA"
```

---

## 4. Portais (Navegador e Android)

Os portais exibem páginas web ou dispositivos/emuladores Android diretamente no canvas e podem ser automatizados pelo agente.

### Criação, edição e remoção
- `maestri portal create URL ["Name"] [--size WxH] [--proxy URL] [--proxy-bypass a,b] [--proxy-only a,b] [--proxy-allow-direct] [--proxy-password-stdin | --proxy-password-env VAR]` — cria um portal de navegador conectado ao terminal, com viewport e proxy opcionais.
- `maestri portal devices` — lista dispositivos físicos e emuladores Android disponíveis.
- `maestri portal create --simulator ID ["Name"]` — abre um portal de dispositivo Android pelo ID.
- `maestri portal edit "Portal" [--url URL] [--proxy URL | --no-proxy] [...]` — altera URL ou configurações de proxy de um portal existente.
- `maestri portal close "Portal"` — fecha e remove o portal do canvas (**destrutivo**).

### Inspeção e captura
- `maestri portal snapshot "Portal"` — retorna a árvore de acessibilidade com referências (`@e1`, `@e2`, ...).
- `maestri portal a11y "Portal"` — alias de `snapshot` para dispositivos Android.
- `maestri portal screenshot "Portal"` — captura um screenshot da tela atual.
- `maestri portal check "Portal"` — espiada rápida no portal (retorna o caminho de um screenshot). *(Se passar um alvo como `@e6`, marca um checkbox.)*
- `maestri portal info "Portal"` — retorna URL, título, viewport e proxy configurado.
- `maestri portal text "Portal" @e1` — lê o texto de um elemento.
- `maestri portal html "Portal"` — retorna o HTML da página.

### Interação com elementos
- `maestri portal click "Portal" @e3` — clica por ref (`@e3`), seletor CSS ou coordenada `x,y`.
- `maestri portal tap "Portal" @e3` — toque em dispositivo Android por ref ou `x,y`.
- `maestri portal fill "Portal" @e2 "texto"` — limpa o campo e define o novo valor.
- `maestri portal type "Portal" "texto"` — digita no elemento em foco.
- `maestri portal key "Portal" "Enter"` — pressiona tecla ou atalho (`ctrl+a`, `cmd+c`, `shift+tab`, `Escape`, etc.).
- `maestri portal focus "Portal" @e2` — foca um elemento.
- `maestri portal select "Portal" @e5 "Opção"` — seleciona opção em um dropdown pelo texto.
- `maestri portal check "Portal" @e6` / `uncheck` — marca ou desmarca checkbox.
- `maestri portal selectall "Portal" [@e2]` — seleciona todo o texto do campo.
- `maestri portal clear "Portal" [@e2]` — limpa o campo focado.
- `maestri portal hover "Portal" @e3` — passa o mouse sobre o elemento (ativa `:hover`).
- `maestri portal drag "Portal" @e3 @e7` — arrasta de um elemento/coordenada até outro.
- `maestri portal upload "Portal" @e4 arquivo1 [arquivo2...]` — envia arquivos via input de upload.
- `maestri portal scroll "Portal" down 300 [@e5 | x,y]` — rola o contêiner (`up`, `down`, `left`, `right`).
- `maestri portal scrollintoview "Portal" @e10` — rola até que o elemento fique visível.

### Navegação, espera, JS e depuração web
- `maestri portal navigate "Portal" "url"` — navega para uma URL.
- `maestri portal back "Portal"` / `forward` / `reload` — volta, avança ou recarrega a página.
- `maestri portal wait "Portal" @e3 [timeoutMs]` — aguarda elemento aparecer (padrão: `5000ms`).
- `maestri portal evaluate "Portal" "js"` — executa JavaScript na página.
- `maestri portal logs-start "Portal"` — inicia a captura de logs do console (executar após `navigate`).
- `maestri portal logs "Portal"` — lê os logs capturados e limpa o buffer.
- `maestri portal resize "Portal" 390 844` — altera o viewport para exatamente `LxA` CSS px (útil para QA responsivo).
- `maestri portal ua "Portal" [preset]` — altera o User-Agent (`ios`, `android`, `chrome`, `edge`, `firefox`, `desktop`); sem argumento, mostra o atual e os presets.

### Controles específicos de Android
- `maestri portal swipe "Portal" @e3 @e7` — executa um gesto de arrastar/swipe completo.
- `maestri portal button "Portal" home` — pressiona botão físico (`home`, `lock` ou `side`/`power`).
- `maestri portal home "Portal"` — pressiona o botão Home.
- `maestri portal lock "Portal"` — pressiona o botão Power/Lock.
- `maestri portal launch "Portal" PACKAGE` — abre um aplicativo Android pelo nome do pacote.
- `maestri portal terminate "Portal" PACKAGE` — encerra um aplicativo Android.

---

## 5. Controle do Computador (`computer`)

Permite automatizar aplicativos nativos do sistema operacional em segundo plano (`--app`) ou assumir o controle da tela inteira com o ponteiro e teclado reais (*Control mode*).

### Modo por Aplicativo (`--app "App"`)
> Todos os comandos `--app` (exceto `open`) aceitam `--window "Título"` para escolher uma janela específica do aplicativo.

- `maestri computer apps` — lista os aplicativos em execução e quais você tem permissão para controlar.
- `maestri computer open --app "App" [caminho|url]` — abre o aplicativo (ou um arquivo/URL nele) em segundo plano.
- `maestri computer snapshot --app "App" [--within @e6]` — árvore de acessibilidade da janela com refs (`@e1`, `@e2`...); `--within` foca apenas dentro de um contêiner.
- `maestri computer screenshot --app "App" [--full] [--out path]` — captura a imagem da janela (`--full` captura resolução nativa completa).
- `maestri computer click --app "App" @e3|x,y [--button left|right|middle] [--count 2|3] [--modifiers ctrl,shift] [--hold ms]` — clica em elemento ou coordenada.
- `maestri computer double-click` / `right-click` — atalhos para `--count 2` e `--button right`.
- `maestri computer move --app "App" @e3|x,y` — move/posiciona o cursor (hover).
- `maestri computer drag --app "App" @e3|x,y @e5|x,y [--modifiers ctrl] [--duration ms]` — arrasta dentro da janela.
- `maestri computer draw --app "App" x1,y1 x2,y2 ... | --svg "M 10 10 ..."` — desenha trajetos ou curvas SVG (suporta `--pressure`, `--tilt`, `--modifiers`, `--duration`).
- `maestri computer focus --app "App" @e3` — dá foco de teclado ao elemento.
- `maestri computer type --app "App" [@e2] "texto"` — digita texto no elemento ou no foco atual.
- `maestri computer fill --app "App" @e2 "texto"` — substitui o valor de um campo.
- `maestri computer key --app "App" "ctrl+shift+s"` — pressiona tecla ou combinação. Suporta `--hold shift` (mantém modificador pressionado na próxima ação de ponteiro) e encadeamento `--then-type "..." --then-key Enter` (ideal para paletas de comando como VS Code).
- `maestri computer scroll --app "App" [@e3|x,y] [down|up|left|right] [--amount pages | --dx px --dy px] [--modifiers ctrl]` — rola a tela ou elemento.
- `maestri computer pinch --app "App" --scale 1.5 [--at @e3|x,y]` — gesto de pinça (zoom).
- `maestri computer rotate --app "App" --degrees 30 [--at @e3|x,y]` — gesto de rotação no sentido horário.
- `maestri computer menu --app "App" "File > Export…"` — aciona um item de menu diretamente; com `--at @e3`, usa o menu de contexto do elemento.
- `maestri computer window --app "App" --move x,y | --resize w,h | --minimize | --raise` — gerencia posição, tamanho e estado da janela.
- `maestri computer wait --app "App" --for @e3|"texto"|change [--timeout segundos]` — aguarda elemento, texto ou mudança visual.

### Modo Controle Total (*Control Mode*)
Usa o mouse e o teclado reais do computador para ações que não funcionam em segundo plano (como drag-and-drop entre janelas).
- `maestri computer control` — solicita assumir o controle do computador (ou retoma após pausa).
- `maestri computer displays` — lista monitores (`id`, nome, tamanho, principal e apps em cada um).
- `maestri computer screenshot [--display N] [--full] [--out path]` — captura a tela inteira.
- `maestri computer click|double-click|right-click|move x,y [--display N]` — ações de mouse na tela.
- `maestri computer drag` / `draw` / `scroll` / `pinch` / `rotate` `[--display N]` — gestos na tela inteira.
- `maestri computer type "texto"` / `key "win+s"` / `key --hold shift` — entrada global de teclado.
- `maestri computer release` — devolve o controle do computador ao usuário (**sempre executar ao terminar**).

---

## 6. Gestão de Equipe e Canvas (Modo Maestro)

A maioria dos comandos desta seção exige permissão de **Maestro** (exceto `arrange`, que funciona em itens ao seu alcance).

### Recrutamento, conexões e aparência
- `maestri recruit "Name" [--preset P] [--role R] [--floor F] [--workspace W] [--band B] [--command C] [--dir PATH] [--account A] [--icon I] [--color C]` — cria um novo agente/teammate conectado automaticamente a você.
  - Suporta `--space "Nome"` para criar em outro space.
  - Suporta `--replace "Antigo"` para trocar o preset ou a conta (`--account`) de um teammate mantendo suas conexões, posição e rotinas.
- `maestri dismiss "Name"` — encerra e remove um teammate do canvas.
- `maestri connect "From" "To" [--agent|--band|--note|--fichario|--portal]` — cria uma conexão visual/funcional entre dois elementos no canvas.
- `maestri arrange ["Name"] [--name N] [--icon I] [--color C] [--agent|--note|--band|--fichario]` — renomeia ou muda ícone/cor de agentes, notas, bands ou fichários. Sem argumentos, exibe o visual atual dos itens acessíveis.

### Bands (Grupos de Agentes)
- `maestri band create "Name" ["Agent" ...] [--without-me] [--floor F] [--workspace W] [--icon I] [--color C]` — agrupa agentes conectados em uma band.
- `maestri band add "Band" "Agent"` — adiciona um agente conectado à band (ele herda todas as conexões da band).
- `maestri band remove "Band" "Agent"` — remove um agente da band mantendo-o em execução.
- `maestri band dissolve "Band"` — desfaz a band mantendo os membros rodando.

### Partituras (Templates de Equipes/Layouts)
- `maestri partitura list` — lista as partituras salvas (layouts de agentes, notas e conexões).
- `maestri partitura insert "Name" [--floor F] [--workspace W]` — posiciona uma partitura no canvas e conecta você aos agentes dela.
- `maestri partitura create "Name" ["Agent" ...] [--without-me] [--commands on|off] [--note-text on|off] [--chat-history on|off] [--description D] [--icon I] [--color C] [--scope current|global]` — salva a equipe atual como uma nova partitura.
- `maestri partitura update "Name" [...]` — atualiza uma partitura existente ou seus metadados.
- `maestri partitura delete "Name"` — remove uma partitura da biblioteca.

### Presets de Agentes (`preset`)
- `maestri preset list` — lista os presets de agentes disponíveis para `--preset` e suas contas para `--account`.
- `maestri preset show "Name"` — exibe comando, conta e opções de um preset.
- `maestri preset create "Name" [--command C] [--account A] [--maestro on|off] [--chat on|off] [--quick-start on|off]` — cria um novo preset (sem `--command` cria um shell simples).
- `maestri preset set "Name" [--name N] [...]` — altera configurações de um preset existente.
- `maestri preset delete "Name"` — remove um preset (terminais já abertos continuam rodando).

### Papéis / Prompts de Agentes (`role`)
- `maestri role list` — lista papéis disponíveis (do workspace atual e globais).
- `maestri role show "Name"` — imprime o prompt completo de um papel.
- `maestri role create "Name" "Prompt" [--scope current|global]` — cria um novo papel.
- `maestri role write "Name" "Prompt"` — substitui o prompt completo de um papel.
- `maestri role edit "Name" "antigo" "novo" [--scope current|global]` — edita trecho do prompt ou altera o escopo.
- `maestri role assign "Recruit" "Role"` — atribui (ou remove com `--none`) um papel a um agente.
- `maestri role delete "Name" [--force]` — apaga um papel (`--force` remove também de terminais em uso).

---

## 7. Rotinas Agendadas (`routine`)

*(Exclusivo do modo Maestro)* — Agenda comandos recorrentes ou lembretes para terminais no workspace.

- `maestri routine list` — lista as rotinas do workspace.
- `maestri routine show "Name"` — mostra detalhes completos de uma rotina.
- `maestri routine create "Name" --command "..." <agendamento> [opções]` — cria uma rotina agendada.
  - **Agendamentos:** `--every 30m` | `--daily 09:00` | `--weekly mon,fri@09:00` | `--once "2026-06-20 15:00"`
  - **Opções:** `--terminal "Name"`, `--reminder`, `--count N`, `--until DATE`, `--pre-run "..."` *(saída injetada no placeholder `{{output}}` do comando)*, `--no-notify`, `--disabled`.
- `maestri routine edit "Name" [flags]` — modifica uma rotina existente.
- `maestri routine enable "Name"` / `disable "Name"` — ativa ou pausa uma rotina.
- `maestri routine run "Name"` — executa uma rotina imediatamente.
- `maestri routine delete "Name"` — remove uma rotina (**destrutivo**).

---

## 8. Workspaces, Floors e Spaces

### Workspaces *(Maestro)*
- `maestri workspace list` — imprime toda a hierarquia da barra lateral (fixados, grupos, pastas, workspaces e diretórios).
- `maestri workspace create "Name" --dir PATH [--from "Source"] [--group "Group"] [--folder "Folder"]` — cria um workspace apontando para `PATH` (com `--from`, clona um workspace existente apontando para a nova pasta).
- `maestri workspace rename "Atual" "Novo"` — renomeia um workspace na barra lateral.
- `maestri workspace move "Name" --group "G" | --folder "F" | --root | --space "S"` — reorganiza o workspace em grupos, pastas, raiz ou outro space.
- `maestri workspace unload "Name"` — descarrega o workspace da memória.

### Floors (Andares / Worktrees Isolados)
- `maestri floor list` — *(Maestro)* lista os floors do workspace atual.
- `maestri floor create "Name" [--from PATH] [--branch B] [--existing-branch] [--copy] [--no-git] [--copy-ground] [--partitura P]` — *(Maestro)* cria um floor (como git worktree por padrão, cópia independente com `--copy`, ou pasta simples).
- `maestri floor create "Name" --dir PATH [--copy-ground] [--partitura P]` — *(Maestro)* cria um floor vinculado a uma pasta já existente sem fazer checkout.
- `maestri floor create ["Name"] --pull-request N|URL [--copy] [--copy-ground]` — *(Maestro)* cria um floor diretamente na branch de um Pull Request aberto para revisão.
- `maestri floor land "Name" [--into BRANCH] [--delete-branch] [--keep-floor]` — *(Maestro, no térreo)* integra/faz merge da branch do floor de volta ao projeto.
- `maestri floor delete "Name" [--keep-branch] [--keep-folder] [--force]` — *(Maestro, no térreo)* remove o floor, sua pasta e sua branch (a menos que preserve com as flags).
- `maestri floor set-dir "Name" PATH` — *(Maestro)* altera o diretório de um floor sem checkout próprio.
- `maestri floor unload "Name"` — *(Maestro)* descarrega um floor da memória.
- `maestri floor status "Texto" [--state working|blocked|review|done] [--progress 2/5]` — *(qualquer agente)* publica o andamento do trabalho do floor na barra lateral.
- `maestri floor status [--floor "Name"]` — lê o status do floor atual (ou de outro informado).
- `maestri floor status --clear` — limpa o status do floor.

### Spaces *(Maestro)*
- `maestri space list` — lista os spaces na barra em ordem, junto com seus workspaces.
- `maestri space create "Name" [--icon I] [--color C]` — adiciona um novo space ao final da barra.
- `maestri space edit "Name" [--name "Novo"] [--icon I] [--color C | --color none]` — renomeia ou muda ícone/cor de um space.
- `maestri space move "Name" (--to N | --left | --right)` — reordena o space na barra.
- `maestri space delete "Name"` — remove um space (seus workspaces, grupos e pastas vão para o space padrão).

---

## 9. Diagnóstico e Ajuda

### `maestri debug`
Diagnostica problemas de conexão entre a CLI e o aplicativo Maestri (como erro de permissão/DACL no named pipe, pipe obsoleto ou variáveis de ambiente ausentes).
```powershell
maestri debug
```

### `maestri help`
Exibe a ajuda geral da CLI ou o detalhamento de um comando específico.
```powershell
maestri help
maestri help portal
maestri ask --help
```
