import type { HelpCopy } from './en-ru';
import { ptBrAppGuides } from './app-networks/pt-br';

export const ptBr: HelpCopy = {
  title: 'Central de ajuda',
  lead: 'Como conectar cada rede ao Auto Post Scheduler, o que você precisa antes de começar e o que fazer se algo der errado.',
  metaDescription: 'Guias passo a passo para conectar YouTube, Instagram, TikTok, Páginas do Facebook, Telegram, X, LinkedIn e outras redes ao Auto Post Scheduler.',
  labels: {
    need: 'O que você precisa', steps: 'Como conectar', check: 'Confira se deu certo', errors: 'Se algo der errado',
    disconnect: 'Desconectar', openStudio: 'Abrir o estúdio', allGuides: 'Todos os guias', general: 'Antes de começar',
    getApp: 'Baixar o app', appClosed: 'No momento, {name} está fechado para novas conexões. Este guia vale quando a rede voltar a abrir.',
    appTesters: 'No app do celular, {name} está aberto por enquanto só para testadores.',
    support: 'Ainda travado?', supportLead: 'Escreva para support@tubeforge.co ou use o formulário de suporte. Conte qual é a rede e a mensagem exata que apareceu.',
  },
  general: [
    'Você conecta as contas no estúdio: Canais e, em seguida, a rede desejada. A rede abre a própria janela de login, e a conta em que você estiver logado ali é a que será conectada. Se você gerencia várias contas, confira qual está ativa antes de continuar.',
    'Algumas redes são conectadas no app do celular. O Telegram pode ser conectado no estúdio e no app. X, Tumblr, Discord, WordPress, Blogger, Ghost, Misskey, Pixelfed, Viber e LINE são conectados só no app: abra a aba Canais e escolha a rede. O guia de cada uma avisa isso logo no início.',
    'O plano gratuito inclui 3 canais conectados. Quando ele enche, o estúdio avisa: Seu plano não tem espaço para outro canal. Desconecte um canal ou escolha um plano maior em Planos.',
    'Os vídeos podem ser MP4, MOV ou WebM, de até 2 GB. Depois, cada rede aplica os próprios limites, que estão no guia dela.',
    'O horário agendado precisa estar a pelo menos 15 minutos de distância. Próximo horário livre usa a agenda do canal que você define em Editar agenda.',
    'Só publicamos o que você mesmo agenda. Ao desconectar um canal, removemos nosso acesso e tiramos do estúdio os vídeos agendados dele. O que já foi publicado continua na rede.',
  ],
  networks: {
    youtube: {
      name: 'YouTube',
      summary: 'Envie vídeos e Shorts para um canal do YouTube que é seu ou que você gerencia.',
      need: [
        'Uma conta do Google com um canal do YouTube. Uma conta do Google sem canal não pode ser conectada.',
        'Acesso de proprietário ou gerente ao canal, se ele pertencer a uma Conta de marca.',
      ],
      steps: [
        'No estúdio, abra Canais e escolha YouTube (ou Adicionar outro, se você já tiver um canal).',
        'Faça login com o Google e escolha o canal que quer usar.',
        'Permita os dois acessos solicitados: gerenciar seus vídeos do YouTube e ver sua conta do YouTube. Sem eles, não conseguimos enviar vídeos nem mostrar o canal.',
        'Você volta ao estúdio e o canal aparece em Meus canais com o status Conectado.',
      ],
      check: [
        'O nome e a imagem do canal em Meus canais são os mesmos do seu canal do YouTube.',
        'Adicionar vídeo abre o editor com este canal selecionado.',
      ],
      errors: [
        { problem: 'Conecte o YouTube novamente e permita o envio de vídeos.', fix: 'Na tela do Google, a permissão de envio não foi marcada. Conecte de novo e deixe as duas caixas marcadas.' },
        { problem: 'Conecte o YouTube novamente e permita o acesso aos dados do seu canal.', fix: 'A permissão de visualização não foi concedida. Conecte de novo e permita.' },
        { problem: 'Nenhum canal compatível foi encontrado na conta selecionada.', fix: 'A conta do Google não tem um canal do YouTube. Crie um em youtube.com ou entre com a conta do Google que é dona do canal.' },
        { problem: 'O canal já está vinculado a outro perfil do TubeForge.', fix: 'Um canal só pode ser vinculado a um perfil. Entre nesse perfil e desconecte o canal por lá primeiro.' },
        { problem: 'Um vídeo passou para o próximo horário por causa do limite diário.', fix: 'O YouTube limita quantos envios os aplicativos podem fazer por dia. O estúdio guarda o vídeo e o publica no próximo horário livre.' },
      ],
      disconnect: [
        'Canais, Desconectar ao lado do canal. Você também pode remover o acesso na sua conta do Google, na seção de segurança, em apps de terceiros com acesso à conta (security.google.com/settings/security/permissions).',
      ],
    },
    instagram: {
      name: 'Instagram',
      summary: 'Publique reels em uma conta profissional do Instagram.',
      need: [
        'Uma conta profissional do Instagram: comercial ou de criador. Contas pessoais não publicam por meio de aplicativos. Você pode mudar de graça no app do Instagram: Configurações, Tipo de conta e ferramentas, Mudar para conta profissional.',
      ],
      steps: [
        'No estúdio, abra Canais e escolha Instagram.',
        'Entre no Instagram na janela que abrir e permita o acesso solicitado.',
        'Você volta ao estúdio e a conta aparece em Meus canais.',
      ],
      check: [
        'O nome da conta em Meus canais é o mesmo do seu usuário do Instagram.',
        'Adicionar vídeo abre o editor com esta conta selecionada.',
      ],
      errors: [
        { problem: 'Conecte uma conta profissional do Instagram para publicar reels.', fix: 'A conta é pessoal. Mude para comercial ou de criador no app do Instagram e conecte de novo.' },
        { problem: 'Conecte a plataforma novamente, selecione a conta desejada e conceda as permissões solicitadas.', fix: 'Algumas permissões foram desativadas na tela do Instagram. Conecte de novo e mantenha todas ativadas.' },
        { problem: 'A conta errada foi conectada.', fix: 'O Instagram conecta a conta em que você está logado neste navegador. Desconecte, troque de conta em instagram.com e conecte novamente.' },
      ],
      disconnect: [
        'Canais, Desconectar ao lado da conta. Você também pode remover o aplicativo no Instagram, em Configurações, na parte de aplicativos e sites.',
      ],
    },
    tiktok: {
      name: 'TikTok',
      summary: 'Publique vídeos no seu perfil do TikTok com as opções que o TikTok exige.',
      need: [
        'Uma conta do TikTok em que você consiga entrar neste navegador.',
      ],
      steps: [
        'No estúdio, abra Canais e escolha TikTok.',
        'Entre no TikTok e permita o acesso solicitado.',
        'Você volta ao estúdio e o perfil aparece em Meus canais.',
      ],
      check: [
        'Ao adicionar um vídeo, o editor mostra seu apelido no TikTok e a duração máxima que o TikTok permite para sua conta.',
      ],
      errors: [
        { problem: 'O vídeo é mais longo do que o TikTok permite.', fix: 'O editor mostra o limite que o TikTok dá para a sua conta. Corte o vídeo ou escolha outro.' },
        { problem: 'A publicação não aparece na hora.', fix: 'O TikTok leva alguns minutos para processar cada vídeo antes de ele aparecer no seu perfil.' },
        { problem: 'Quem pode ver a publicação, comentários, duetos e a declaração de conteúdo de marca.', fix: 'O TikTok exige que você escolha isso em cada publicação. O editor pergunta antes de publicar.' },
      ],
      disconnect: [
        'Canais, Desconectar ao lado do perfil. Você também pode remover o acesso no TikTok, nas configurações de privacidade e segurança, no gerenciamento de permissões de aplicativos.',
      ],
    },
    facebook: {
      name: 'Páginas do Facebook',
      summary: 'Publique reels em Páginas do Facebook que você gerencia.',
      need: [
        'Uma Página do Facebook em que você tenha controle total (acesso do Facebook com permissão para criar conteúdo). Perfis pessoais não podem ser conectados, só Páginas.',
      ],
      steps: [
        'No estúdio, abra Canais e clique em Continue with Facebook.',
        'O Facebook pergunta quais Páginas compartilhar. Escolha a opção de aceitar só as Páginas atuais e marque as que quiser, ou permita todas as Páginas.',
        'Revise o pedido de acesso: criar e gerenciar conteúdo na sua Página, ler o conteúdo publicado na Página e mostrar a lista de Páginas que você gerencia. Clique em Salvar.',
        'Você volta ao estúdio e cada Página escolhida aparece em Meus canais.',
      ],
      check: [
        'Todas as Páginas que você escolheu estão em Meus canais, com nome e imagem.',
        'Antes de agendar, o editor pede que você confirme que o reel será público na Página selecionada.',
      ],
      errors: [
        { problem: 'Nenhuma Página do Facebook foi encontrada. Reconecte e selecione pelo menos uma Página que você gerencia.', fix: 'Nenhuma Página foi marcada na tela do Facebook, ou você ainda não gerencia uma Página. Crie uma Página ou conecte de novo e marque-a.' },
        { problem: 'Falta uma Página depois de conectar.', fix: 'Conecte de novo, clique em Editar configurações na tela do Facebook e marque essa Página.' },
        { problem: 'A publicação parou de funcionar.', fix: 'Sua função na Página mudou ou o acesso foi removido no Facebook. Reconecte a Página em Canais.' },
      ],
      disconnect: [
        'Canais, Desconectar ao lado da Página. Você também pode remover o Auto Post Scheduler no Facebook, em Configurações e privacidade, Configurações, Integrações de negócios.',
      ],
    },
    bluesky: {
      name: 'Bluesky',
      summary: 'Publique vídeos na sua conta do Bluesky.',
      need: [
        'Uma conta do Bluesky. Contas em outros servidores também funcionam: você precisa do usuário completo, por exemplo name.example.com.',
      ],
      steps: [
        'No estúdio, abra Canais e escolha Bluesky. Para uma conta em outro servidor, abra Conta do Bluesky em outro servidor? e informe seu usuário.',
        'Entre no seu servidor do Bluesky e permita o acesso.',
        'Você volta ao estúdio e a conta aparece em Meus canais.',
      ],
      check: [
        'O usuário que aparece em Meus canais é o seu.',
      ],
      errors: [
        { problem: 'Nenhuma conta do Bluesky foi encontrada com esse usuário. Confira, por exemplo name.bsky.social.', fix: 'Confira se o usuário está escrito certo, por exemplo name.bsky.social, e tente novamente.' },
        { problem: 'Você entrou em outra conta do Bluesky, não na informada. Reconecte e entre nessa conta.', fix: 'O servidor entrou em uma conta diferente do usuário que você digitou. Saia dela por lá ou informe o usuário da conta que você usou.' },
        { problem: 'O Bluesky aceita vídeos de até 300 MB e 10 minutos.', fix: 'O vídeo passa desse limite. Corte ou comprima o arquivo e envie de novo.' },
      ],
      disconnect: [
        'Canais, Desconectar ao lado da conta. Isso também encerra a nossa sessão no seu servidor do Bluesky.',
      ],
    },
    threads: {
      name: 'Threads',
      summary: 'Publique vídeos com texto no seu perfil do Threads.',
      need: [
        'Um perfil do Threads. Ele é criado no app do Threads com a sua conta do Instagram.',
      ],
      steps: [
        'No estúdio, abra Canais e escolha Threads.',
        'Entre no Threads na janela que abrir e permita o acesso ao seu perfil e à publicação.',
        'Você volta ao estúdio e o perfil aparece em Meus canais como @usuário, com a foto.',
      ],
      check: [
        'O @usuário em Meus canais é o seu.',
        'Ao adicionar um vídeo, o editor conta o texto até 500 caracteres e pede que você confirme que o post será público.',
        'Depois da publicação, o Histórico mostra um link para o post no Threads.',
      ],
      errors: [
        { problem: 'Reconexão necessária', fix: 'O Threads não aceita mais o nosso acesso: ele expirou ou o app foi removido nas configurações do Threads. Toque em Reconectar ao lado do perfil e entre de novo.' },
        { problem: 'O Threads aceita vídeos MP4 e MOV de até 1 GB e 5 minutos.', fix: 'Corte ou comprima o vídeo, ou exporte em MP4, e escolha de novo.' },
        { problem: 'O texto passa de 500 caracteres.', fix: 'O Threads permite 500 caracteres por post, e o contador abaixo do texto mostra quantos restam. Encurte o título e a descrição.' },
      ],
      disconnect: [
        'Canais, Desconectar ao lado do perfil. Você também pode remover o app no Threads: Configurações, Conta, Permissões de sites.',
      ],
    },
    linkedin: {
      name: 'LinkedIn',
      summary: 'Publique vídeos com texto no seu perfil pessoal do LinkedIn.',
      need: [
        'Um perfil pessoal do LinkedIn. Páginas de empresa ainda não podem ser conectadas.',
      ],
      steps: [
        'No estúdio, abra Canais e escolha LinkedIn.',
        'Entre no LinkedIn na janela que abrir e permita o acesso ao seu nome e foto e a publicação em seu nome.',
        'Você volta ao estúdio e o perfil aparece em Meus canais com o seu nome e foto.',
      ],
      check: [
        'O nome em Meus canais é o seu.',
        'Ao adicionar um vídeo, o editor conta o texto até 3000 caracteres e pede que você confirme que o post será público no seu perfil.',
        'Depois da publicação, o Histórico mostra um link para o post no LinkedIn.',
      ],
      errors: [
        { problem: 'Reconexão necessária', fix: 'O acesso do LinkedIn vale por 60 dias e depois expira. Ele também acaba se você remover o app nas configurações do LinkedIn. Toque em Reconectar ao lado do perfil e entre de novo.' },
        { problem: 'O LinkedIn aceita vídeos MP4 de 75 KB a 500 MB e de 3 segundos a 30 minutos.', fix: 'Exporte o vídeo em MP4, corte ou comprima até esses limites e escolha de novo.' },
        { problem: 'O texto passa de 3000 caracteres.', fix: 'O LinkedIn permite 3000 caracteres por post, e o contador abaixo do texto mostra quantos restam. Encurte o título e a descrição.' },
      ],
      disconnect: [
        'Canais, Desconectar ao lado do perfil. Você também pode remover o app no LinkedIn, na página de serviços permitidos: linkedin.com/psettings/permitted-services.',
      ],
    },
    mastodon: {
      name: 'Mastodon',
      summary: 'Agende vídeos com texto na sua conta do mastodon.social.',
      need: [
        'Uma conta no mastodon.social. O estúdio não conecta contas de outros servidores do Mastodon.',
        'Um vídeo em MP4, MOV ou WebM de até 2 GB. O mastodon.social também tem os próprios limites de tamanho e formato de vídeo.',
        'Siga as regras do servidor mastodon.social, identifique as mídias geradas por IA e dê crédito ao conteúdo de outras pessoas.',
      ],
      steps: [
        'No estúdio, abra Canais e toque em Conectar na seção Mastodon.',
        'Entre no mastodon.social e permita o acesso ao seu perfil, ao envio de mídia e à publicação.',
        'Você volta ao estúdio e a conta aparece na seção Mastodon com o nome dela, por exemplo @nome@mastodon.social.',
        'Para publicar, abra Agendar vídeo abaixo da conta. Escolha o vídeo, escreva o texto (até 500 caracteres) e a descrição do vídeo (até 1500 caracteres), defina um horário com pelo menos 5 minutos de antecedência e escolha o público: Seguidores, Não listado ou Todos. No início, a opção marcada é Seguidores.',
        'Toque em Preparar vídeo e aguarde o envio terminar. Depois toque em Confirmar agendamento. Você tem 30 minutos entre um passo e outro.',
      ],
      check: [
        'Na seção Mastodon há uma linha com o nome da conta, por exemplo @nome@mastodon.social. O estúdio pede o nome ao mastodon.social sempre que você abre Canais. Se a resposta não chegar, a linha mostra mastodon.social · # e o número da conta.',
        'Depois de Confirmar agendamento, o estúdio mostra Agendado com a data e o número do post agendado.',
        'Quem guarda o agendamento é o próprio mastodon.social, então o vídeo não aparece no calendário nem no Histórico do estúdio. Para cancelar, toque em Cancelar vídeo agendado. Para agendar mais um vídeo, toque em Recomeçar: os vídeos que ainda aguardam passam para a lista Agendado, abaixo do formulário, e continuam ali depois de recarregar a página. A lista fica guardada neste navegador, então um vídeo agendado em outro dispositivo é cancelado no próprio mastodon.social.',
      ],
      errors: [
        { problem: 'O canal já está vinculado a outro perfil do TubeForge.', fix: 'Esta conta do mastodon.social está conectada em outro perfil do TubeForge. Desconecte lá e depois conecte aqui.' },
        { problem: 'Escolha um vídeo e um horário com pelo menos cinco minutos de antecedência.', fix: 'O estúdio aceita arquivos MP4, MOV e WebM de até 2 GB e um horário com pelo menos 5 minutos de antecedência. A mesma mensagem aparece se já passaram mais de 30 minutos desde Preparar vídeo ou se faltam menos de 5 minutos para o horário escolhido: prepare o vídeo de novo e, se precisar, defina um horário mais tarde.' },
        { problem: 'Processando. Verifique novamente para concluir.', fix: 'O mastodon.social ainda está processando o vídeo. Aguarde um pouco e toque em Confirmar agendamento de novo.' },
        { problem: 'Não foi possível confirmar. Tente novamente.', fix: 'O mastodon.social não confirmou o passo. Ele recusa vídeos acima dos próprios limites de tamanho e formato, e qualquer passo se você revogou o acesso do app na sua conta do Mastodon. Tente de novo. Se a mensagem voltar, comprima o vídeo ou conecte a conta outra vez com Adicionar outro. Além disso, o estúdio aceita no máximo 10 vídeos para preparar em 10 minutos.' },
        { problem: 'Cancelamento não confirmado. Confira o agendamento no Mastodon.', fix: 'O mastodon.social não confirmou que o post saiu do agendamento, então o vídeo ainda pode ser publicado. Toque em Cancelar vídeo agendado de novo.' },
        { problem: 'Não foi possível confirmar a desconexão. Atualize a página e tente novamente.', fix: 'O estúdio só remove a conta depois que o mastodon.social confirma que o nosso acesso terminou. Desta vez a confirmação não veio, por isso a conta continua na lista. Recarregue a página e toque em Desconectar de novo.' },
      ],
      disconnect: [
        'Canais, Desconectar ao lado da conta na seção Mastodon. O estúdio primeiro encerra o próprio acesso no mastodon.social e só depois remove a conta da lista.',
        'Desconectar não cancela os vídeos já agendados. Se um vídeo não deve ser publicado, cancele antes de desconectar.',
      ],
    },
    ...ptBrAppGuides,
  },
};
