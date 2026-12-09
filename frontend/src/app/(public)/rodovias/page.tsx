// 🟢 SSR (A5): o conteúdo da página (H1, texto de autoridade e
// diferenciais B2B) agora é renderizado no HTML inicial, junto
// com os produtos de infraestrutura do servidor e o WhatsApp.
// Antes, o robô só via "Carregando Soluções Industriais...", e
// todo o texto da página só existia depois do fetch do navegador.
//
// A interatividade continua no componente cliente RodoviasCliente,
// que recebe os dados como props e mantém o mesmo comportamento
// de antes (efeito de atualização da config).
//
// A seção de produtos de infraestrutura foi removida do cliente
// (não há nenhum produto dessa categoria na vitrine — os 6 são
// innatura/tratado/rural). A lista SSR continua sendo buscada e
// passada como prop, mas não é mais exibida.
//
// Renderização dinâmica: o HTML é montado a cada requisição e o
// fetch do backend tem cache de 1h (mesmo da lib/seo).
import { buscarConfigSite } from '@/lib/seo';
import RodoviasCliente from './RodoviasCliente';

export const dynamic = 'force-dynamic';

export default async function RodoviasPage() {
  const config = await buscarConfigSite();

  const produtosInfra = ((config?.produtosVitrine || []) as any[])
    .filter((p: any) => p.categoria === 'infraestrutura' && p.visivel)
    .map((p: any) => ({
      id: String(p.id || ''),
      nome: String(p.nome || p.titulo || ''),
    }))
    .filter((p) => p.id && p.nome);

  // Mesmo cálculo de DDI 55 que a página cliente já faz (o número
  // da config vem no formato nacional "77 99806-0448").
  const digitos = String(config?.whatsapp || '').replace(/\D/g, '');
  const whatsappLimpo = digitos
    ? (digitos.startsWith('55') ? digitos : `55${digitos}`)
    : '5577998060448';

  return (
    <RodoviasCliente
      whatsappLimpoInicial={whatsappLimpo}
      produtosInfraIniciais={produtosInfra}
    />
  );
}
