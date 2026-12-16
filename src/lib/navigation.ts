import type { SectorGroup, SectorLink } from "@/types";

/**
 * Rota de "Minhas Avaliações". Nomeada porque é o único item do menu que
 * carrega um indicador de pendências — a barra lateral precisa reconhecê-lo
 * sem comparar o rótulo, que muda de nome mais fácil do que a rota.
 */
export const MY_EVALUATIONS_HREF = "/minhas-avaliacoes";

export const GENERAL_LINKS: readonly SectorLink[] = [
  { label: "Meu Progresso", href: "/progresso", icon: "BarChart3" },
  // Só Gestor e Admin: o painel mostra o desempenho de terceiros.
  { label: "Meu Setor", href: "/meu-setor", icon: "Users", permission: "sector.overview" },
  { label: "Minhas Avaliações", href: MY_EVALUATIONS_HREF, icon: "ClipboardCheck" },
  { label: "Meus Chamados", href: "/chamados", icon: "Ticket" },
];

export const SECTOR_GROUPS: readonly SectorGroup[] = [
  {
    label: "Comercial",
    icon: "Store",
    items: [
      { label: "OKEY - Vitrine", href: "/setores/okey-vitrine", icon: "Cherry" },
      { label: "Lov Club - Vitrine", href: "/setores/lov-club-vitrine", icon: "Heart" },
      { label: "Vendas", href: "/setores/vendas", icon: "Tag" },
      { label: "Marketing", href: "/setores/marketing", icon: "Megaphone" },
    ],
  },
  {
    label: "Produção",
    icon: "Settings",
    items: [
      { label: "Criação", href: "/setores/criacao", icon: "PenLine" },
      { label: "PCP", href: "/setores/pcp", icon: "ClipboardList" },
      { label: "Almoxarifado", href: "/setores/almoxarifado", icon: "Package" },
      { label: "Corte", href: "/setores/corte", icon: "Scissors" },
      { label: "Costura", href: "/setores/costura", icon: "Shirt" },
      { label: "Acabamento", href: "/setores/acabamento", icon: "Wand2" },
      { label: "Passadoria", href: "/setores/passadoria", icon: "Waves" },
      { label: "Revisão", href: "/setores/revisao", icon: "CircleCheck" },
      { label: "Externo", href: "/setores/externo", icon: "ExternalLink" },
    ],
  },
  {
    label: "Logística",
    icon: "Truck",
    items: [
      { label: "Estoque", href: "/setores/estoque", icon: "Package" },
      { label: "Motoristas", href: "/setores/motoristas", icon: "CarFront" },
    ],
  },
  {
    label: "Administrativo",
    icon: "Landmark",
    items: [
      { label: "Compras", href: "/setores/compras", icon: "ShoppingCart" },
      { label: "Financeiro", href: "/setores/financeiro", icon: "Wallet" },
    ],
  },
];

/**
 * Setores transversais, sem subsetores próprios. Os slugs "ti" e "rh"
 * permanecem — são a chave das rotas dedicadas e do RBAC. Apenas a
 * nomenclatura muda: TI → Retaguarda e RH → DHO.
 *
 * Retaguarda não declara permissão: quem está lotado no setor entra, em
 * qualquer papel (a sidebar cai no filtro por slug de subsetor). Antes exigia
 * "sector.it", que só o ADMIN tem — colaborador e gestor da própria Retaguarda
 * ficavam de fora da própria área. O que continua restrito são as AÇÕES:
 * enviar conteúdo (content.upload), gerir aplicativos (links.manage) e
 * excluir/atribuir chamados a terceiros (tickets.manage).
 */
export const STANDALONE_SECTORS: readonly SectorGroup[] = [
  {
    label: "Retaguarda",
    icon: "MonitorSmartphone",
    items: [{ label: "Retaguarda", href: "/setores/ti", icon: "MonitorSmartphone" }],
  },
  {
    label: "DHO",
    icon: "Users",
    items: [{ label: "DHO", href: "/setores/rh", icon: "Users" }],
    // Só quem é do DHO — e o Admin. Antes exigia "evaluations.view", que todo
    // GESTOR tem: o gestor de qualquer setor enxergava e usava as ferramentas
    // do DHO (avaliações, formulários, gestão de usuários, denúncias).
    dhoOnly: true,
  },
];

/**
 * Extrai o slug do subsetor a partir de um href de navegação.
 * "/setores/motoristas" -> "motoristas". Retorna null para links que não
 * apontam para um subsetor (ex.: /progresso, /chamados).
 */
export function slugFromHref(href: string): string | null {
  const match = href.match(/^\/setores\/([^/]+)$/);
  return match?.[1] ?? null;
}
