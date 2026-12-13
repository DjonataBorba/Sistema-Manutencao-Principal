# INKOR Manutenção — pedidos públicos sincronizados com histórico de equipamentos

## O que esta versão faz
- A tela `pedido.html` carrega os setores e equipamentos cadastrados no painel usando a função segura `get_public_maintenance_catalog`.
- O colaborador escolhe o setor e, em seguida, uma máquina cadastrada naquele setor.
- O pedido público é salvo em `maintenance_public_requests` com protocolo e histórico de acompanhamento.
- Quando o coordenador entra no painel, os pedidos ainda não importados são convertidos em ordens de serviço. O painel procura o setor e o equipamento pelo nome e vincula a ordem a `sectorId` e `equipmentId`.
- O painel verifica novos pedidos periodicamente e os importa automaticamente.
- Quando a equipe é designada, o acompanhamento público recebe o status “Equipe a caminho”. Ao concluir a ordem, o status público passa para “Concluído”.
- O histórico de Setores e equipamentos já lista ordens pelo `equipmentId`; ao concluir a manutenção, as peças informadas em “Peças utilizadas” ficam registradas no histórico daquela máquina.

## Configuração no Supabase
1. Abra o projeto correto no Supabase.
2. Vá para SQL Editor.
3. Abra `CONFIGURAR-PEDIDOS-PUBLICOS.sql` e execute o arquivo completo. Ele cria/atualiza a tabela, políticas e funções de acompanhamento e catálogo público.
4. A função de catálogo publica somente nomes e códigos de setores/equipamentos, não a lista de peças nem o estado completo do sistema.

## Publicação no Netlify
Publique todos os arquivos juntos, mantendo `index.html`, `pedido.html`, `app.js`, `pedido.js`, `styles.css` e `inkor-logo.png` na raiz. Não publique somente o `index.html`.

## Teste recomendado
1. No painel autenticado, confira se existem setores e equipamentos cadastrados.
2. Abra `pedido.html` e confira se os setores aparecem; selecione um setor e uma máquina.
3. Envie um pedido e guarde o protocolo.
4. No painel, aguarde a importação automática (ou recarregue após entrar). A ordem deve aparecer em “Serviços a fazer”.
5. Abra “Setores e equipamentos” e confirme que a ordem está no histórico da máquina correspondente após concluir o serviço.
6. Na conclusão, informe as peças usadas no formato `nome da peça | código do material | quantidade`, uma por linha. Essas peças serão mostradas no histórico da máquina.

Observação: os nomes do setor e do equipamento do pedido precisam corresponder aos registros cadastrados. O formulário público oferece listas para evitar erros de digitação.

## Etapa 1 — fotos no Storage e cadastros (setores/equipamentos)
**Arquivos novos:** `fotos.js`, `cadastros.js`, `CONFIGURAR-FOTOS-STORAGE.sql` (publique todos junto com os demais).

**Configuração (uma vez):** no Supabase, SQL Editor, execute `CONFIGURAR-FOTOS-STORAGE.sql`. Ele cria o bucket `maintenance-photos`.

**O que mudou**
- Fotos novas (problema, após o conserto e equipamento) são reduzidas (1280 px) e enviadas ao Storage; o sistema guarda só o link. Sem conexão, a foto continua funcionando como antes.
- Setores: botão **Editar** (nome e observações). Equipamentos: **Editar** (setor, nome, código e foto) e **Excluir**.
- Equipamento com ordens de serviço vinculadas não pode ser excluído (para preservar o histórico).
- Em "Backup e segurança": botão **Mover fotos antigas para o Storage** (baixe o backup antes de usar).
- Correção: o botão "＋ Adicionar foto" das ordens concluídas não enviava o arquivo (usava o evento errado).

**Teste recomendado:** cadastre um equipamento com foto, edite-o (troque setor e foto), tente excluir um com ordens vinculadas e outro sem; tire uma foto do problema numa nova O.S. e confira a pasta no Storage.

## Etapa 2 — formulário da O.S. e conclusão
**Arquivo novo:** `etapa2.js` (publique junto com os demais; o `index.html` já o carrega depois de `cadastros.js`).

**Formulário da O.S.**
- Saíram: "Nome do serviço" (título digitado), "Setor / localização" em texto e "Tempo estimado".
- Entrou: **Horário sugerido** (data e hora) no lugar de "Data desejada".
- Obrigatórios ao abrir: **setor**, **equipamento** e **descrição do problema** (sem mínimo de caracteres desde o ajuste da etapa 8). O equipamento só lista os do setor escolhido.
- O **título é gerado sozinho**: `Equipamento - primeira frase da descrição` (até ~60 caracteres, sem cortar palavra, com "..." se truncar). Fica gravado na O.S.; ao editar, só é regenerado se o equipamento mudar. O número sequencial (OS-1049...) continua identificando cada ordem.
- O campo interno `location` é montado a partir de setor + equipamento, então listas, relatórios e WhatsApp continuam funcionando.
- O tempo estimado fica provisoriamente em 1 h nas O.S. novas (igual aos pedidos públicos). Na etapa 3 passa a vir do catálogo.

**Conclusão**
- Nova tela única "Concluir ordem de serviço" (substitui as caixas de diálogo em sequência), com três itens obrigatórios: **serviço realizado**, **material utilizado** e **foto após o conserto** (arquivo ou câmera).
- Sem material? Escreva "Nenhum" no campo. Com material: uma peça por linha, `nome | código | quantidade`.

**Teste recomendado:** crie uma O.S. (confira o título e a trava de setor/equipamento/descrição), edite-a trocando o equipamento (o título muda) e mantendo-o (o título fica), e conclua tentando primeiro sem a foto.

**Não alterado nesta etapa:** o formulário público `pedido.html` (continua com título e tempo próprios) e a tela "Programar equipe" (ainda pede tempo estimado e local).

## Etapa 3 — catálogo por setor/equipamento e tempo
**Arquivo novo:** `etapa3.js` (carregado pelo `index.html` depois de `etapa2.js`; publique junto).

**Catálogo de tarefas**
- Cada serviço agora pode ser ligado a um **setor** e a um **equipamento** (ou ficar "Todos", valendo para qualquer um), com categoria e **tempo estimado**.
- A tabela mostra setor, equipamento, serviço, categoria e tempo, e ganhou o botão **Excluir** (as O.S. já criadas mantêm o tempo que receberam).
- Serviços cadastrados antes desta etapa ficam como "Todos/Todos" e continuam valendo.

**Formulário da O.S.**
- Novo campo **Serviço do catálogo**: lista os serviços do equipamento escolhido, os do setor e os gerais. O tempo estimado da O.S. vem dele, e a categoria é preenchida junto.
- É obrigatório quando existe algum serviço no catálogo para o equipamento. Se não existir nenhum, a O.S. ainda pode ser criada (tempo provisório de 1 h) e o formulário avisa para cadastrar o serviço no catálogo.
- Ao editar uma O.S., o serviço dela já vem selecionado; trocar o serviço atualiza o tempo estimado.
- Em "Programar equipe", o tempo estimado fica bloqueado quando a O.S. veio do catálogo.

**Concluídos**
- Cada cartão e os detalhes mostram **estimado x executado**: "Atraso de X", "No prazo" ou "No prazo (X abaixo do estimado)". O executado é o tempo entre o início e o fim do serviço.

**Teste recomendado:** cadastre um serviço para um equipamento, abra uma O.S. nesse equipamento (o serviço aparece e é obrigatório), programe a equipe (tempo bloqueado), conclua e confira o selo de atraso em "Concluídos".

**Não alterado:** `pedido.html` e os pedidos públicos (entram com 1 h provisória; ao editar a O.S. pendente dá para escolher o serviço do catálogo e corrigir o tempo).

## Etapa 4 — fluxo do mecânico
**Arquivo novo:** `etapa4.js` (carregado pelo `index.html` depois de `etapa3.js`; publique junto).

**Nomes das telas**
- "Serviços a fazer" agora é **Chamados** (serviços que precisam ser feitos); "Em andamento" agora é **Em aberto** (serviços sendo executados). O mesmo vale para os indicadores do painel, os selos nos cartões, as notificações, o relatório e o texto do WhatsApp.
- Os status que o solicitante vê em `pedido.html` ("Equipe a caminho", "Conserto em andamento", "Concluído") não mudaram.

**Enviar ao mecânico**
- O botão "Programar equipe" virou **Enviar ao mecânico**, e "Iniciar serviço" virou **Enviar**. Ao enviar, o chamado passa para **Em aberto** e o tempo começa a contar (como antes, não há ainda um aplicativo do mecânico para ele marcar o início).
- Cada O.S. enviada grava `sentTo` (IDs dos mecânicos) e `sentAt`, e o histórico registra "Chamado enviado ao mecânico". É essa informação que o login por mecânico (etapa 6) vai usar para mostrar só as tarefas dele.
- Colaborador que já tem outro serviço em aberto continua bloqueado na lista.

**Tela Em aberto**
- Novo quadro **Mecânicos em campo**: mostra, por mecânico com serviço em aberto, o local, a O.S. e há quanto tempo está em execução. Mecânicos sem serviço em aberto não aparecem. Atualiza sozinho junto com a lista.

**Teste recomendado:** abra um chamado, envie a um mecânico, confira que ele aparece em "Em aberto" com o mecânico no quadro, e que o mesmo mecânico fica bloqueado para um segundo envio.

**Observação:** O.S. que já estavam em andamento antes desta etapa não têm `sentTo`; o login por mecânico (etapa 6) pode usar a lista `employees` delas.

## Etapa 5 — preventivas
**Arquivo novo:** `etapa5.js` (carregado pelo `index.html` depois de `etapa4.js`; publique junto). Nova tela **Preventivas** no menu. Os dados ficam no mesmo registro do banco (`preventives` dentro de `maintenance_app_state`), incluindo backup e restauração; não há SQL novo para executar.

**Cadastro da preventiva**
- Setor, equipamento, **peças previstas** (marque as cadastradas no equipamento e/ou digite outras, uma por linha: `nome | código | quantidade`), **descrição da atividade**, **próxima data** e **repetir a cada** N dias, semanas ou meses.
- Opcional: **serviço do catálogo**, que define o tempo estimado e a categoria do chamado. Sem ele, o chamado nasce com 1 h e categoria Mecânica.

**Funcionamento**
- Na data prevista (ou depois), a preventiva vira um **chamado automaticamente** na lista Chamados, com título "Equipamento - Preventiva: atividade", horário sugerido às 08:00 do dia previsto e as peças previstas na descrição. A conferência roda ao abrir o sistema, a cada atualização da tela e a cada minuto com a página aberta.
- Enquanto existir um chamado dessa preventiva em aberto, não é gerado outro.
- Ao **concluir** o chamado, a preventiva é **renovada**: próxima data = data da conclusão + período (ex.: 30 dias). Na conclusão, o campo "Material utilizado" já vem preenchido com as peças previstas para o mecânico conferir.
- Se o chamado da preventiva for **excluído**, a preventiva não gera outro na hora: a próxima data passa a ser hoje + período.
- A tela mostra a situação de cada preventiva: Atrasada, Hoje, em N dias ou o chamado em andamento (ex.: OS-1049 · Chamado).

**Teste recomendado:** cadastre uma preventiva com a data de hoje (o chamado aparece em Chamados), envie ao mecânico, conclua e confira que a próxima data foi recalculada em Preventivas.

**Limitação:** se duas pessoas estiverem com o sistema aberto no exato momento em que a data chega, os dois navegadores podem gerar o chamado; na prática, apague o duplicado em Chamados. O login por mecânico (etapa 6) não muda isso.

## Etapa 6 — acesso do mecânico por PIN
**Arquivos novos:** `mecanico.html`, `mecanico.js`, `etapa6.js` e `CONFIGURAR-ACESSO-MECANICO.sql` (publique todos junto com os demais).

**Configuração (uma vez)**
1. No Supabase, SQL Editor, execute `CONFIGURAR-ACESSO-MECANICO.sql` (depois do `CONFIGURAR-PEDIDOS-PUBLICOS.sql`). É seguro rodar de novo.
2. Publique os arquivos novos.
3. Na tela **Equipe**, clique em **Definir PIN** no cartão de cada mecânico (4 a 6 números; "Gerar" sugere um). Anote e passe o PIN ao mecânico: o sistema guarda só uma versão criptografada e não mostra o PIN de novo.
4. Clique em **Copiar link do mecânico** (no alto da tela Equipe) e envie o link `mecanico.html` aos mecânicos (WhatsApp, por exemplo).

**O que o mecânico vê** (`mecanico.html`, pensado para o celular)
- Entra escolhendo o nome e digitando o PIN. A sessão dura 12 horas; depois pede o PIN de novo. Cinco PINs errados seguidos bloqueiam aquele mecânico por 10 minutos.
- Só os chamados enviados a ele: **Aguardando início**, **Em execução** (com cronômetro) e **Concluídos recentes** (30 dias). Não vê chamados de outros nem nenhuma outra tela do sistema.
- **Iniciar serviço**: o cronômetro começa nesse momento. Um mecânico só inicia um serviço por vez.
- **Concluir serviço**: serviço realizado, material utilizado (ou "Nenhum") e foto, todos obrigatórios. As peças previstas da preventiva já vêm preenchidas.

**Mudança no fluxo da etapa 4:** "Enviar ao mecânico" **não inicia mais o tempo**. O chamado continua em **Chamados**, marcado como "Enviado a ... · aguardando início", e vai para **Em aberto** quando o mecânico toca em Iniciar. O botão **Iniciar agora** no cartão do chamado permite ao coordenador iniciar no lugar do mecânico (por exemplo, se ele estiver sem celular).

**Como os dados chegam ao painel**
- Iniciar e concluir do mecânico viram eventos no banco. O painel do coordenador os aplica sozinho a cada poucos segundos **enquanto estiver aberto** (e logo ao abrir): atualiza Em aberto, Concluídos, histórico, tempo executado x estimado, envia a foto ao Storage e renova a preventiva.
- O acompanhamento do pedido público (`pedido.html`) é atualizado direto pelo banco, mesmo com o painel fechado.
- Com isso o mecânico nunca grava por cima dos dados do coordenador.

**Segurança:** o PIN fica criptografado (bcrypt) numa tabela sem acesso pelo navegador. A tela de entrada mostra os nomes de quem tem PIN, então não deixe o link público fora da empresa. Para proteção maior no futuro, e-mail e senha continuam possíveis.

**Teste recomendado:** defina um PIN, entre no link em outro navegador/celular, envie um chamado a esse mecânico, inicie e conclua pelo celular dele, e confira no painel Em aberto, Concluídos e o atraso.

**Limitações:** não há modo offline no celular do mecânico (precisa de internet para iniciar/concluir). A foto é reduzida no próprio celular antes de enviar.

## Etapa 7 — acesso na tela inicial, crachá e aviso de novo chamado
**Arquivos novos:** `etapa7.js` e `sw.js` (publique junto com os demais). Não há SQL novo.

**Acesso do mecânico na tela inicial**
- Abaixo de "Abrir pedido de manutenção sem login", a tela de entrada ganhou o botão **Acesso do mecânico (PIN)**, que leva à tela do mecânico (`mecanico.html`). O mecânico não precisa mais de um link separado: basta abrir o endereço do sistema. A tela do mecânico tem um botão **Tela inicial** para voltar.
- O botão "Copiar link do mecânico" da tela Equipe foi removido.

**Perfil do colaborador**
- O cadastro (Equipe → Cadastrar/Editar) ganhou **Foto do crachá** e **Celular (WhatsApp)**. A foto vai para o Storage (pasta `crachas`); trocar ou remover apaga a antiga. No cartão da Equipe aparece uma miniatura do crachá (clique para abrir inteira) e o celular.
- As fotos do Storage usam endereços públicos difíceis de adivinhar, como as demais fotos do sistema. A tela de entrada do mecânico **não** mostra foto nem celular.

**Aviso de novo chamado**
- **WhatsApp:** ao enviar um chamado a um mecânico com celular cadastrado, o sistema pergunta se quer avisá-lo e abre o WhatsApp com a mensagem pronta (você só toca em enviar). O cartão do chamado enviado também ganha o botão "💬 Avisar Fulano". Funciona com o celular dele bloqueado, como qualquer mensagem do WhatsApp.
- **No sistema (tela do mecânico):** com a página aberta, mesmo em segundo plano, aparece a faixa "🔔 1 novo chamado", com vibração, som e título "(1) Novo chamado". O botão **Ativar avisos neste celular** permite também a notificação do celular. A lista atualiza a cada 20 segundos.
- **Limite:** com a página fechada ou o celular bloqueado por muito tempo, o navegador pode pausar a página e o aviso do sistema não chega. Nesses casos vale o WhatsApp. Aviso automático com a página fechada exige um serviço de notificação no servidor (Supabase Edge Function, chaves VAPID e, no iPhone, instalar o atalho na tela inicial) e não está incluído.

## Ajustes após a etapa 7
**Arquivo novo:** `tempo.js` (carregado pelo `index.html` depois de `cadastros.js`).

- **Descrição do problema sem mínimo de caracteres:** continua obrigatória, mas qualquer texto vale (antes pedia 15). No celular do mecânico, "Serviço realizado" também aceita qualquer texto (antes pedia 3 caracteres).
- **Tempo livre em horas:minutos:** no Catálogo de tarefas e em "Enviar chamado", o tempo estimado deixou de ser limitado a passos de 15 minutos. Digite como quiser: `8:15`, `08:15`, `15:25`, `0:45`, `2h30`, `2h`, `45min` ou `1,5` (uma hora e meia). Número sozinho conta como horas (`2` = 2 horas). Tempo zero, texto inválido ou minutos acima de 59 (`8:75`) são recusados com um aviso.
- **Como aparece:** em formato curto, como `8h15`, `2h` e `45min`, nos cartões, nos detalhes, no catálogo, no atraso dos concluídos e na tela do mecânico.
- **Atenção ao SQL:** o mínimo de 3 caracteres do serviço realizado também existia no banco. Rode de novo o `CONFIGURAR-ACESSO-MECANICO.sql` (é seguro repetir) para o celular do mecânico aceitar textos curtos.

## Histórico de pedidos por nome (portal do colaborador)
**Arquivo novo:** `CONFIGURAR-HISTORICO-PEDIDOS.sql` (execute no SQL Editor do Supabase depois do `CONFIGURAR-PEDIDOS-PUBLICOS.sql`; é seguro repetir). Alterados: `pedido.html` e `pedido.js`.

- No `pedido.html`, o painel "Acompanhar meu pedido" (que pedia o código de protocolo) virou **Histórico de pedidos**: o colaborador digita **nome e sobrenome**, escolhe o **setor** (opcional, "Todos os setores" por padrão) e vê **todos os pedidos que abriu**, do mais novo ao mais antigo.
- Cada pedido tem um botão **Acompanhar pedido**, que abre as etapas (Recebido → Equipe a caminho → Conserto em andamento → Concluído) e o histórico com data e hora.
- Depois de **enviar um novo pedido**, o histórico já abre sozinho com o nome digitado.
- A busca ignora maiúsculas, acentos e "de/da/do" (digitar "joao silva" encontra "João da Silva") e exige pelo menos duas palavras no nome. Mostra no máximo 50 pedidos.
- O sistema não tem o conceito de "filial", por isso a segunda chave é o **setor**. Se vocês tiverem várias filiais, dá para acrescentar uma lista de filiais.
- **Privacidade:** quem souber o nome completo de um colaborador consegue ver a lista dos pedidos dele (somente título, setor, máquina, situação e histórico; nunca a descrição, a foto ou dados internos). O protocolo continua aparecendo em cada pedido.

## Revisão geral (relatório, concluídos e vínculos)
**Arquivo novo:** `relatorio.js` (carregado pelo `index.html` depois de `etapa3.js`). Alterados: `app.js`, `index.html`. Sem SQL novo.

**Relatório (tela, impressão e CSV)**
- A tabela ganhou: **Setor / máquina**, **Estimado**, **Executado** e **Prazo** (no prazo ou atraso de X), além de, sob o nome do serviço, a origem (Coordenação, Pedido público ou Preventiva), o serviço do catálogo, o horário sugerido, o **serviço realizado** e o **material** (nas concluídas). Concluídas pelo mecânico aparecem com o nome dele.
- A linha de período mostra o resumo: "das N concluídas com tempo medido, X no prazo e Y com atraso".
- O **CSV** passou a ter 27 colunas, incluindo: origem, protocolo do pedido, solicitante, setor, equipamento, serviço do catálogo, horário sugerido, enviada ao mecânico em e para quem, início, conclusão, tempo estimado e executado (em minutos), diferença (positivo = atraso), prazo, concluída por, equipe, descrição do problema, serviço realizado e material utilizado.

**Concluídos, Chamados e Em aberto (ordem)**
- **Concluídos:** o concluído mais recentemente primeiro. **Chamados:** prioridade (urgente primeiro) e, dentro dela, o mais antigo primeiro. **Em aberto:** o que começou há mais tempo primeiro.
- O cartão de concluído mostra o serviço realizado, o material, quem concluiu e o atraso. Nos detalhes entraram horário sugerido, quando foi enviado ao mecânico, concluído por, serviço do catálogo, origem preventiva e o **histórico do chamado** (criado, enviado, iniciado, concluído).

**Correção importante**
- Pedidos públicos que chegavam com o painel aberto (a checagem a cada 12 segundos) entravam **sem setor e sem máquina vinculados** e com número no formato do protocolo. Agora entram como os demais: número OS, setor e máquina vinculados (o histórico da máquina e o relatório passam a enxergá-los), protocolo guardado à parte e "máquina parada há" na descrição.
- Pedidos já importados antes dessa correção continuam como estavam. Se quiser, edite-os (Editar) escolhendo setor e equipamento.

**Verificação feita:** análise automática de variáveis não definidas em todos os arquivos (nenhuma), conferência de que todos os elementos usados pelos scripts existem nas páginas e testes de ponta a ponta (pedido público → enviar → mecânico inicia e conclui → Concluídos → detalhes → relatório e CSV).
