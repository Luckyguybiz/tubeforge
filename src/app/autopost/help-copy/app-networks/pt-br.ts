import type { AppHelpNetwork, HelpGuide } from '../en-ru';

export const ptBrAppGuides: Record<AppHelpNetwork, HelpGuide> = {
  telegram: {
    name: 'Telegram',
    summary: 'Publique vídeos no seu canal do Telegram por meio do nosso bot.',
    need: [
      'O Telegram pode ser conectado no estúdio web e no app do celular.',
      'Um canal do Telegram que seja seu ou que você administre com permissão para publicar. Grupos não podem ser conectados.',
      'Nosso bot adicionado ao canal como administrador com permissão para publicar mensagens. A tela de conexão tem um link para o bot.',
    ],
    steps: [
      'No estúdio, abra Canais e vá até a seção Telegram. No app do celular, abra a aba Canais e escolha Telegram: a página de conexão abre no navegador.',
      'Toque em Entrar com o Telegram e confirme. O Telegram confirma que é você, e nunca vemos sua senha do Telegram.',
      'Siga o link para o bot e adicione-o ao seu canal como administrador com permissão para publicar mensagens.',
      'Informe o canal como @nome ou um link t.me e toque em Conectar canal.',
      'O canal aparece na lista. No app do celular, a página mostra Canal conectado e leva você de volta ao app.',
    ],
    check: [
      'O canal está na lista com o nome que tem no Telegram.',
      'No Telegram, o bot está entre os administradores do canal e pode publicar mensagens.',
    ],
    errors: [
      { problem: 'Canal não encontrado. Confira o nome e se o bot já está no canal.', fix: 'Adicione primeiro o bot ao canal e depois informe o canal de novo como @nome ou um link t.me.' },
      { problem: 'Torne o bot administrador com permissão para publicar mensagens.', fix: 'O bot está no canal, mas não pode publicar. Abra os administradores do canal no Telegram e dê ao bot a permissão para publicar mensagens.' },
      { problem: 'Só um administrador com permissão para publicar pode conectar o canal.', fix: 'Entre com a conta do Telegram que é dona do canal ou que o administra com permissão para publicar.' },
      { problem: 'O link expirou. Recomece a conexão no app.', fix: 'A página de conexão aberta pelo app do celular funciona por 30 minutos. Volte ao app e escolha Telegram de novo.' },
      { problem: 'O vídeo tem mais de 50 MB', fix: 'O Telegram aceita vídeos de bots de até 50 MB. Comprima o vídeo ou escolha outro. O título e a descrição juntos podem ter até 1024 caracteres.' },
      { problem: 'Os posts pararam de sair no canal.', fix: 'Antes de cada publicação, conferimos se você ainda administra o canal e se o bot pode publicar. Devolva ao bot a permissão de administrador para publicar mensagens e conecte o canal de novo.' },
    ],
    disconnect: [
      'No estúdio: Canais, Desconectar ao lado do canal na seção Telegram. No app do celular: abra o canal e toque em Desconectar canal. O bot continua no canal até você removê-lo no Telegram.',
    ],
  },
  x: {
    name: 'X',
    summary: 'Publique vídeos com texto na sua conta do X. O X está disponível nos planos Solo e Studio.',
    need: [
      'O app Auto Post Scheduler no seu celular. O X é conectado só no app; o estúdio web não tem essa rede.',
      'O plano Solo ou Studio. No Free, o bloco do X traz a etiqueta Solo e abre os planos no lugar do login.',
      'Uma conta do X em que você consiga entrar pelo celular.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha X em Conexões. Se não aparecer, toque em Todas as redes.',
      'O X abre a página de login. Entre na sua conta se for pedido e permita a publicação.',
      'Você volta para o app e a conta aparece na sua lista.',
    ],
    check: [
      'O app mostra Canal conectado, e a conta em Meus canais é aquela com que você entrou no X.',
    ],
    errors: [
      { problem: 'O X está disponível no Solo e no Studio', fix: 'Os posts no X só saem em um plano pago. Seu canal do X continua conectado: mude para o Solo ou o Studio e toque em Tentar novamente no post.' },
      { problem: 'Os posts do X deste mês acabaram', fix: 'O Solo inclui 150 posts no X por mês e o Studio 600, e um post com link conta como 10. O limite renova no início do mês seguinte: toque em Tentar novamente depois disso.' },
      { problem: 'O texto não cabe em um post.', fix: 'O X permite 280 caracteres para o título e a descrição juntos e conta do jeito dele: um link vale 23 caracteres e um emoji, 2. Encurte o texto.' },
      { problem: 'O vídeo é mais longo do que esta rede aceita', fix: 'O X aceita vídeos de até 20 minutos. Corte o vídeo ou escolha outro.' },
    ],
    disconnect: [
      'Abra a conta na aba Canais e toque em Desconectar canal. Ela sai do app junto com os vídeos e a agenda. O que já foi publicado permanece no X.',
    ],
  },
  tumblr: {
    name: 'Tumblr',
    summary: 'Publique vídeos com texto no blog principal da sua conta do Tumblr pela API do Tumblr.',
    need: [
      'O app Auto Post Scheduler no seu celular. O Tumblr é conectado só no app; o estúdio web não tem essa rede.',
      'Uma conta do Tumblr. Os posts vão para o blog principal dela, e esse blog não pode ser privado.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha Tumblr em Conexões. Se não aparecer, toque em Todas as redes.',
      'O Tumblr abre a página de login. Entre na sua conta se for pedido e permita o acesso.',
      'Você volta para o app e o blog aparece na sua lista.',
    ],
    check: [
      'O app mostra Canal conectado, e o canal em Meus canais tem o nome do seu blog principal.',
    ],
    errors: [
      { problem: 'O serviço não confirmou a conexão', fix: 'Uma causa conhecida: a conta não tem um blog principal em que possamos publicar, por exemplo porque esse blog é privado. Deixe o blog principal público no Tumblr e conecte de novo. Se o blog já é público, tente novamente em um minuto.' },
      { problem: 'O vídeo é maior do que o Tumblr aceita', fix: 'O Tumblr aceita vídeos de até 500 MB e 10 minutos. Comprima ou corte o vídeo.' },
      { problem: 'O texto não cabe em um post.', fix: 'Cada parágrafo do título e da descrição pode ter até 4096 caracteres. Divida o parágrafo longo em dois.' },
      { problem: 'O Tumblr recusou o post por causa do limite diário.', fix: 'O Tumblr limita quantos posts e envios uma conta tem por dia. Publique o vídeo no dia seguinte.' },
    ],
    disconnect: [
      'Abra o blog na aba Canais e toque em Desconectar canal. Ele sai do app junto com os vídeos e a agenda. O que já foi publicado permanece no Tumblr.',
    ],
  },
  discord: {
    name: 'Discord',
    summary: 'Publique vídeos em um canal do Discord por meio de um webhook.',
    need: [
      'O app Auto Post Scheduler no seu celular. O Discord é conectado só no app; o estúdio web não tem essa rede.',
      'Um servidor do Discord em que você possa abrir Configurações do servidor e criar um webhook, e um canal de texto para os vídeos.',
      'O link desse webhook. Ele funciona como uma senha: quem tiver o link pode publicar no canal, por isso o app o oculta assim que você cola.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha Discord em Conexões. Se não aparecer, toque em Todas as redes.',
      'No Discord, abra Configurações do servidor, depois Integrações.',
      'Escolha Webhooks e toque em Novo webhook. Escolha o canal onde os vídeos serão publicados.',
      'Toque em Copiar URL do webhook, volte ao app, cole o link e toque em Conectar.',
    ],
    check: [
      'O app mostra Canal conectado, e o canal em Meus canais tem o nome do webhook.',
    ],
    errors: [
      { problem: 'Este link de webhook não funciona', fix: 'O Discord não reconheceu este webhook. Copie o link de novo em Configurações do servidor: Integrações, Webhooks. Ele começa com https://discord.com/api/webhooks/' },
      { problem: 'O Discord precisa de um novo link de webhook', fix: 'O webhook foi excluído no Discord. Desconecte este canal e conecte o Discord de novo com um link novo das configurações do servidor.' },
      { problem: 'O vídeo é grande demais para o Discord.', fix: 'Um webhook aceita arquivos de até 20 MB. Se o vídeo for maior, nós o comprimimos, desde que dure até 3 minutos. Se for mais longo, comprima ou corte o vídeo antes de adicioná-lo.' },
      { problem: 'O texto não cabe em uma mensagem.', fix: 'Uma mensagem do Discord leva o título e a descrição juntos, até 2000 caracteres. Encurte o texto.' },
    ],
    disconnect: [
      'Abra o canal na aba Canais e toque em Desconectar canal. O webhook em si continua no Discord: para encerrá-lo de vez, exclua-o em Configurações do servidor, Integrações, Webhooks ou no próprio canal: Editar canal, Integrações, Webhooks.',
    ],
  },
  wordpress: {
    name: 'WordPress',
    summary: 'Publique vídeos como posts no seu site do WordPress.com.',
    need: [
      'O app Auto Post Scheduler no seu celular. O WordPress é conectado só no app; o estúdio web não tem essa rede.',
      'Um site no WordPress.com em que você possa publicar posts e enviar arquivos. Um site privado não pode ser conectado.',
      'Um plano pago do WordPress.com com envio de vídeos nesse site. Sem ele, o WordPress.com recusa o vídeo e o post não é publicado.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha WordPress em Conexões. Se não aparecer, toque em Todas as redes.',
      'O WordPress.com abre a página de login. Entre, escolha o site na tela de aprovação e aprove o acesso.',
      'Você volta para o app e o site aparece na sua lista.',
    ],
    check: [
      'O app mostra Canal conectado, e o canal em Meus canais tem o nome do site.',
      'Cada login conecta um site. Para adicionar outro, escolha WordPress de novo e selecione esse site.',
      'Um post publicado tem o título, o vídeo e a descrição em texto.',
    ],
    errors: [
      { problem: 'Este plano do WordPress.com não aceita vídeos', fix: 'Seu canal está em ordem. Mude o site para um plano do WordPress.com com envio de vídeos e toque em Tentar novamente.' },
      { problem: 'Nenhuma conta compatível encontrada', fix: 'O site escolhido é privado, ou a sua função nele não permite publicar posts ou enviar arquivos. Escolha um site em que você possa fazer as duas coisas e conecte de novo.' },
      { problem: 'O vídeo é maior do que o WordPress aceita', fix: 'Cada site informa o próprio limite de envio, e conferimos o arquivo com ele. Comprima o vídeo ou escolha outro.' },
    ],
    disconnect: [
      'Abra o site na aba Canais e toque em Desconectar canal. Ele sai do app junto com os vídeos e a agenda. Os posts já publicados permanecem no site.',
    ],
  },
  blogger: {
    name: 'Blogger',
    summary: 'Publique um post de texto para cada vídeo no seu blog do Blogger. O vídeo em si aparece a partir do YouTube ou por um link.',
    need: [
      'O app Auto Post Scheduler no seu celular. O Blogger é conectado só no app; o estúdio web não tem essa rede.',
      'Uma conta do Google com pelo menos um blog no Blogger.',
      'O Blogger não aceita envio de vídeos. O post incorpora o player do YouTube quando o mesmo vídeo sai no seu canal do YouTube pelo app, ou traz um link para o vídeo em outra rede. Sem nenhum dos dois, o post leva um quadro do vídeo.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha Blogger em Conexões. Se não aparecer, toque em Todas as redes.',
      'O Google abre a página de login. Escolha a conta dona do blog e permita o acesso aos seus blogs do Blogger. Na página de login do Google o app aparece como tubeforge.co: o TubeForge é o serviço por trás do Auto Post Scheduler.',
      'Você volta para o app. Um único login conecta todos os blogs da conta, cada um como um canal próprio.',
    ],
    check: [
      'O app informa quantos canais foram conectados, e cada blog aparece em Meus canais.',
      'Um post publicado tem o título e a descrição em texto, as hashtags como marcadores e o vídeo como player do YouTube ou link.',
    ],
    errors: [
      { problem: 'Esta conta do Google não tem blog', fix: 'Crie um blog no blogger.com ou recupere o que foi excluído e conecte o Blogger de novo.' },
      { problem: 'O post saiu com uma imagem e sem vídeo.', fix: 'O mesmo vídeo não foi publicado no YouTube nem em outra rede, então não havia o que incorporar ou vincular. Agende o mesmo arquivo no YouTube para mais ou menos o mesmo horário: o post do Blogger espera por ele até 2 horas.' },
      { problem: 'O canal foi desconectado', fix: 'O acesso do Google ao Blogger foi removido ou não cobre mais os seus blogs. Conecte o Blogger de novo e permita o acesso.' },
    ],
    disconnect: [
      'Abra o blog na aba Canais e toque em Desconectar canal. Quando você desconecta o último blog da conta, também encerramos o acesso no Google. Você mesmo pode remover o acesso na sua conta do Google, na seção de segurança, em apps de terceiros com acesso à conta (security.google.com/settings/security/permissions). Nessa lista, procure o item cujos detalhes de acesso mencionam o Blogger.',
    ],
  },
  ghost: {
    name: 'Ghost',
    summary: 'Publique vídeos como posts no seu site Ghost.',
    need: [
      'O app Auto Post Scheduler no seu celular. O Ghost é conectado só no app; o estúdio web não tem essa rede.',
      'Um site Ghost que abra por https e acesso ao painel dele.',
      'A chave Admin API de uma integração personalizada nesse site. A Content API key não serve.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha Ghost em Conexões. Se não aparecer, toque em Todas as redes.',
      'Abra o painel do Ghost: Settings e depois Integrations.',
      'Toque em Add custom integration e dê um nome, por exemplo, Auto Post Scheduler.',
      'Copie a API URL para o campo Endereço do site e a Admin API key para o campo da chave, e toque em Conectar.',
    ],
    check: [
      'O app mostra Canal conectado, e o site aparece em Meus canais.',
      'O post é publicado na hora: o título, a descrição em texto e o vídeo, enviado para o seu site Ghost.',
    ],
    errors: [
      { problem: 'O site Ghost não foi encontrado', fix: 'Confira o endereço do site. Você pode copiá-lo do campo API URL da integração.' },
      { problem: 'Esta chave Admin API não funciona', fix: 'Copie de novo no Ghost: Settings, Integrations, sua integração, Admin API key. Ela tem duas partes separadas por dois-pontos.' },
      { problem: 'O site Ghost não respondeu', fix: 'Confira se o site abre no navegador e tente de novo.' },
      { problem: 'O vídeo é maior do que o seu site Ghost aceita', fix: 'O limite de envio depende do plano do seu site Ghost. Comprima o vídeo ou escolha outro.' },
      { problem: 'Seu site Ghost não aceitou o formato do vídeo', fix: 'O Ghost aceita MP4 e WebM. Salve o vídeo em MP4 e envie de novo.' },
    ],
    disconnect: [
      'Abra o site na aba Canais e toque em Desconectar canal. A integração continua no seu site Ghost até você excluí-la em Settings, Integrations.',
    ],
  },
  misskey: {
    name: 'Misskey',
    summary: 'Publique vídeos como notas pela sua conta em qualquer servidor Misskey.',
    need: [
      'O app Auto Post Scheduler no seu celular. O Misskey é conectado só no app; o estúdio web não tem essa rede.',
      'Uma conta em um servidor Misskey e o endereço desse servidor. Ele fica no fim do seu usuário completo: @name@misskey.io.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha Misskey em Conexões. Se não aparecer, toque em Todas as redes.',
      'Digite o servidor da sua conta ou escolha um em Servidores populares. Você pode colar o link do perfil ou o usuário completo: o app pega o endereço dali.',
      'Toque em Continuar. O login abre no seu servidor: entre e permita a publicação.',
      'Você volta para o app e a conta aparece na sua lista.',
    ],
    check: [
      'O app mostra Canal conectado, e a conta aparece em Meus canais.',
      'Os limites de texto e de arquivo são os que o seu servidor informa. O app confere o vídeo com eles quando você o adiciona.',
    ],
    errors: [
      { problem: 'O endereço do servidor não parece correto', fix: 'Digite só o endereço do servidor, por exemplo misskey.io.' },
      { problem: 'Nenhum servidor foi encontrado neste endereço', fix: 'Confira o endereço: esse servidor não existe ou não está respondendo agora.' },
      { problem: 'Não é possível conectar este servidor', fix: 'Neste endereço roda outra rede ou uma versão antiga demais. Confira o endereço ou escolha um servidor das sugestões.' },
      { problem: 'O vídeo é maior do que o Misskey aceita', fix: 'O limite é definido pelo seu servidor e pela sua função nele. Comprima o vídeo ou escolha outro.' },
      { problem: 'O texto não cabe em uma nota.', fix: 'Cada servidor define o tamanho das notas, e valem 3000 caracteres quando ele não informa. Encurte o título e a descrição.' },
    ],
    disconnect: [
      'Abra a conta na aba Canais e toque em Desconectar canal. O acesso do Misskey não expira sozinho: você também pode revogá-lo nas configurações do Misskey.',
    ],
  },
  pixelfed: {
    name: 'Pixelfed',
    summary: 'Publique vídeos pela sua conta em qualquer servidor Pixelfed.',
    need: [
      'O app Auto Post Scheduler no seu celular. O Pixelfed é conectado só no app; o estúdio web não tem essa rede.',
      'Uma conta em um servidor Pixelfed e o endereço desse servidor. Ele fica no fim do seu usuário completo: @name@pixelfed.social.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha Pixelfed em Conexões. Se não aparecer, toque em Todas as redes.',
      'Digite o servidor da sua conta ou escolha um em Servidores populares. Você pode colar o link do perfil ou o usuário completo: o app pega o endereço dali.',
      'Toque em Continuar. O login abre no seu servidor: entre e permita a publicação.',
      'Você volta para o app e a conta aparece na sua lista.',
    ],
    check: [
      'O app mostra Canal conectado, e a conta aparece em Meus canais.',
      'Os limites de texto e de arquivo são os que o seu servidor informa. O app confere o vídeo com eles quando você o adiciona.',
    ],
    errors: [
      { problem: 'O endereço do servidor não parece correto', fix: 'Digite só o endereço do servidor, por exemplo pixelfed.social.' },
      { problem: 'Nenhum servidor foi encontrado neste endereço', fix: 'Confira o endereço: esse servidor não existe ou não está respondendo agora.' },
      { problem: 'Não é possível conectar este servidor', fix: 'Neste endereço roda outra rede ou uma versão antiga demais. Confira o endereço ou escolha um servidor das sugestões.' },
      { problem: 'O vídeo é maior do que o Pixelfed aceita', fix: 'O limite é definido pelo seu servidor. Comprima o vídeo ou escolha outro.' },
      { problem: 'O texto não cabe em um post.', fix: 'Cada servidor define o tamanho da legenda, e valem 2000 caracteres quando ele não informa. Encurte o título e a descrição.' },
    ],
    disconnect: [
      'Abra a conta na aba Canais e toque em Desconectar canal. Ela sai do app junto com os vídeos e a agenda. O que já foi publicado permanece no seu servidor.',
    ],
  },
  viber: {
    name: 'Viber',
    summary: 'Publique vídeos no seu canal do Viber.',
    need: [
      'O app Auto Post Scheduler no seu celular. O Viber é conectado só no app; o estúdio web não tem essa rede.',
      'Um canal do Viber e o token dele. Só o superadministrador do canal vê Ferramentas de desenvolvedor e pode copiar o token.',
      'Vídeos em MP4, de até 50 MB e 3 minutos. O Viber não aceita nada maior nem mais longo.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha Viber em Conexões. Se não aparecer, toque em Todas as redes.',
      'Abra seu canal no Viber e toque no nome dele.',
      'Escolha Ferramentas de desenvolvedor e toque em Copiar token.',
      'Volte ao app, cole o token e toque em Conectar.',
    ],
    check: [
      'O app mostra Canal conectado, e o canal aparece em Meus canais.',
      'O post chega em duas mensagens: primeiro o vídeo, depois o título e a descrição em texto, até 7000 caracteres.',
    ],
    errors: [
      { problem: 'Este token do Viber não funciona', fix: 'Copie de novo no Viber: informações do canal, Ferramentas de desenvolvedor, Copiar token.' },
      { problem: 'O token precisa vir do superadministrador do canal', fix: 'Só o superadministrador pode copiar o token. Peça que ele envie ou abra o Viber com a conta dele.' },
      { problem: 'Este canal do Viber está bloqueado', fix: 'O Viber restringiu este canal. Confira no app do Viber.' },
      { problem: 'O vídeo é maior do que o Viber aceita', fix: 'O Viber aceita vídeos MP4 (H.264) de até 50 MB e 3 minutos. Comprima ou corte o vídeo.' },
      { problem: 'Conecte Viber de novo', fix: 'O token parou de funcionar. Abra Canais, escolha Viber e cole um token novo. Os vídeos do canal continuam lá.' },
    ],
    disconnect: [
      'Abra o canal na aba Canais e toque em Desconectar canal. Ele sai do app junto com os vídeos e a agenda. O que já foi publicado permanece no Viber.',
    ],
  },
  line: {
    name: 'LINE',
    summary: 'Envie vídeos aos amigos da sua conta oficial do LINE.',
    need: [
      'O app Auto Post Scheduler no seu celular. O LINE é conectado só no app; o estúdio web não tem essa rede.',
      'Uma conta oficial do LINE com o Messaging API. Se não houver canal do Messaging API, ative-o no LINE Official Account Manager: Settings, Messaging API.',
      'Cada post é uma transmissão: vai para todos os amigos da conta, e cada amigo alcançado consome a cota mensal de mensagens da conta.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha LINE em Conexões. Se não aparecer, toque em Todas as redes.',
      'Abra o LINE Developers e entre com sua conta do LINE.',
      'Escolha o provedor e o canal do Messaging API da sua conta oficial.',
      'Na aba Messaging API, encontre Channel access token (long-lived), toque em Issue e copie o token.',
      'Volte ao app, cole o token e toque em Conectar.',
    ],
    check: [
      'O app mostra Canal conectado, e o canal em Meus canais tem o nome da sua conta oficial.',
      'Os amigos recebem o vídeo e depois o título e a descrição em texto, até 5000 caracteres.',
    ],
    errors: [
      { problem: 'Este token do LINE não funciona', fix: 'Emita um novo token de canal de longa duração no LINE Developers: Messaging API, Channel access token, Issue.' },
      { problem: 'Suas mensagens do LINE deste mês acabaram', fix: 'Seu canal está em ordem. O limite de mensagens da sua conta oficial renova no início do mês, ou você pode aumentá-lo com um plano do LINE. Depois toque em Tentar novamente.' },
      { problem: 'O vídeo é maior do que o LINE aceita', fix: 'O LINE aceita vídeos MP4 de até 200 MB. Comprima o vídeo ou escolha outro.' },
      { problem: 'Conecte LINE de novo', fix: 'O token foi emitido de novo ou revogado. Abra Canais, escolha LINE e cole um token novo. Os vídeos do canal continuam lá.' },
    ],
    disconnect: [
      'Abra a conta na aba Canais e toque em Desconectar canal. O token em si continua válido no LINE: para que ele deixe de funcionar, emita-o de novo no LINE Developers.',
    ],
  },
  vk: {
    name: 'VK',
    summary: 'Publique vídeos com título e descrição na seção de vídeos do seu perfil do VK.',
    need: [
      'O app Auto Post Scheduler no seu celular. O VK é conectado só no app; o estúdio web não tem essa rede.',
      'Uma conta VK ID, a mesma que você usa para entrar no VK. Os vídeos vão para o seu perfil pessoal; comunidades não podem ser conectadas.',
      'Um vídeo em MP4, MOV, M4V ou WebM.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha VK em Conexões. Se não aparecer, toque em Todas as redes.',
      'O VK ID abre a página de login. Entre na sua conta se for pedido e permita o acesso ao perfil e aos vídeos. Recebemos o seu ID de usuário, nome e sobrenome, foto e o identificador de dispositivo que o VK ID gera no login.',
      'Você volta para o app e o perfil aparece na sua lista com o seu nome.',
    ],
    check: [
      'O app mostra Canal conectado, e o canal em Meus canais tem o seu nome e sobrenome do VK.',
      'O vídeo publicado aparece nos vídeos do seu perfil, aberto para todos. Nenhum post separado é criado no seu mural.',
    ],
    errors: [
      { problem: 'Conexão cancelada', fix: 'A janela do VK ID fechou antes de o acesso ser permitido. Escolha VK de novo e termine o login.' },
      { problem: 'A permissão para publicar não foi concedida', fix: 'O VK ID deu acesso sem a permissão para vídeos. Reconecte e permita o acesso aos seus vídeos.' },
      { problem: 'O canal foi desconectado', fix: 'O VK não aceita mais o nosso acesso, por exemplo porque o app foi removido no VK ID. Reconecte o canal e o vídeo será publicado no próximo horário livre.' },
      { problem: 'A descrição tem mais de 5000 caracteres', fix: 'O VK permite até 5000 caracteres na descrição de um vídeo. Encurte o texto.' },
      { problem: 'A plataforma rejeitou o vídeo', fix: 'O VK não aceitou o arquivo. Confira a duração, o formato e as regras do VK e escolha outro vídeo.' },
    ],
    disconnect: [
      'Abra o perfil na aba Canais e toque em Desconectar canal. Ele sai do app junto com os vídeos e a agenda, e o nosso acesso também é retirado no VK ID. O que já foi publicado permanece no VK.',
    ],
  },
  ok: {
    name: 'OK',
    summary: 'Publique vídeos com título e descrição na seção Vídeos do seu perfil do OK.',
    need: [
      'O app Auto Post Scheduler no seu celular. O OK é conectado só no app; o estúdio web não tem essa rede.',
      'Uma conta do OK. Os vídeos vão para o seu próprio perfil; grupos não podem ser conectados.',
      'Um arquivo de vídeo de até 1 GB.',
    ],
    steps: [
      'No app do celular, abra a aba Canais e escolha OK em Conexões. Se não aparecer, toque em Todas as redes.',
      'O OK abre a página de login. Entre na sua conta se for pedido e permita o acesso ao perfil, o acesso prolongado e o envio de vídeos. Recebemos o seu ID de usuário do OK, nome e foto de perfil.',
      'Você volta para o app e o perfil aparece na sua lista com o seu nome.',
    ],
    check: [
      'O app mostra Canal conectado, e o canal em Meus canais tem o seu nome do OK.',
      'O vídeo publicado aparece na seção Vídeos do seu perfil com título e descrição, aberto para todos.',
    ],
    errors: [
      { problem: 'Conexão cancelada', fix: 'A janela do OK fechou antes de o acesso ser permitido. Escolha OK de novo e termine o login.' },
      { problem: 'A permissão para publicar não foi concedida', fix: 'O OK deu acesso sem a permissão para enviar vídeos. Reconecte e permita o acesso aos seus vídeos. Se isso se repetir, talvez o OK ainda não tenha liberado o envio de vídeos para o nosso app.' },
      { problem: 'O canal foi desconectado', fix: 'O OK não aceita mais o nosso acesso: ele foi retirado em ok.ru/settings/oauth, a senha do OK foi trocada ou o canal ficou 30 dias sem uso. Reconecte o canal e o vídeo será publicado no próximo horário livre.' },
      { problem: 'A descrição tem mais de 5000 caracteres', fix: 'No OK, a descrição de um vídeo pode ter até 5000 caracteres. Encurte o texto.' },
      { problem: 'O vídeo é maior do que o OK aceita', fix: 'O OK aceita arquivos de até 1 GB. Comprima o vídeo ou escolha outro.' },
      { problem: 'O OK recusou o texto.', fix: 'O filtro do OK não aceitou o título ou a descrição. Mude o texto e tente de novo.' },
      { problem: 'O OK pede que você confirme a sua conta.', fix: 'O OK só aceita envios depois que você confirma a sua conta lá. Abra o OK, siga as instruções e depois toque em Tentar novamente no post.' },
    ],
    disconnect: [
      'Abra o perfil na aba Canais e toque em Desconectar canal. Ele sai do app junto com os vídeos e a agenda. O que já foi publicado permanece no OK. Para retirar o nosso acesso também no OK, remova o app em ok.ru/settings/oauth.',
    ],
  },
};
