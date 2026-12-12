/**
 * Tokens centrais do sistema de design do Diário da Lancheira.
 *
 * Cores oficiais extraídas da logo (assets/brand/logo.svg):
 *   azul-marinho #0D3056 · turquesa #4BE2F1 · rosa #FA99B6 · amarelo #F8AE14.
 * O amarelo é o destaque principal (estrelas, ícones). Botões principais usam o azul-marinho.
 * As versões "Soft" são tons claros das mesmas cores, para fundos.
 * Nenhuma tela deve usar cores, tamanhos ou raios "soltos": sempre importar daqui.
 * Mesmas cores no painel: admin/src/styles.css.
 */

export const palette = {
  navy: '#0D3056',
  navySoft: '#E3E9F1',
  turquoise: '#4BE2F1',
  turquoiseSoft: '#DDF9FC',
  pink: '#FA99B6',
  pinkSoft: '#FEE3EB',
  /** Rosa mais forte, só para ícones pequenos (curtidas) que precisam aparecer no branco. */
  pinkStrong: '#EE5F8D',
  yellow: '#F8AE14',
  yellowSoft: '#FEF0CC',
  green: '#4FA672',
  /** Verde mais escuro, para texto branco por cima (selo "Grátis"). */
  greenStrong: '#2E6B47',
  greenSoft: '#E1F3E8',
  orange: '#F28C38',
  orangeSoft: '#FDEBDB',
  cream: '#FFFBF4',
  /** Fundo da animação de abertura (igual ao da arte; repetido no app.json). */
  creamOpening: '#FCF0DF',
  white: '#FFFFFF',
  gray900: '#1F2330',
  gray700: '#4A5065',
  gray500: '#7A8096',
  gray300: '#D5D8E1',
  gray200: '#E8EAF0',
  gray100: '#F4F5F8',
  danger: '#C73A3A',
  dangerSoft: '#FBE5E5',
} as const;

export const colors = {
  background: palette.cream,
  opening: palette.creamOpening,
  surface: palette.white,
  surfaceMuted: palette.gray100,
  border: palette.gray200,
  borderStrong: palette.gray300,

  textTitle: palette.navy,
  text: palette.gray900,
  textMuted: palette.gray700,
  textSubtle: palette.gray500,
  textOnPrimary: palette.navy,
  textOnAccent: palette.white,

  /** Elementos de destaque: estrelas, ícones e marcadores (amarelo da logo). */
  primary: palette.yellow,
  primarySoft: palette.yellowSoft,
  /** Botões principais e secundários do app (azul-marinho da logo, texto branco). */
  button: palette.navy,
  textOnButton: palette.white,
  /** Turquesa da logo: interruptores e detalhes. */
  secondary: palette.turquoise,
  secondarySoft: palette.turquoiseSoft,
  /** Interações em texto e seleção: links, aba ativa, itens marcados (marinho). */
  accent: palette.navy,
  accentSoft: palette.turquoiseSoft,
  /** Curtidas, favoritos e selos "novo" (rosa da logo). */
  highlight: palette.pinkStrong,
  highlightSoft: palette.pinkSoft,

  success: palette.green,
  sealFree: palette.greenStrong,
  successSoft: palette.greenSoft,
  warning: palette.orange,
  warningSoft: palette.orangeSoft,
  info: palette.turquoise,
  infoSoft: palette.turquoiseSoft,
  danger: palette.danger,
  dangerSoft: palette.dangerSoft,

  tabInactive: palette.gray500,
  tabActive: palette.navy,
  overlay: 'rgba(13, 48, 86, 0.55)',
} as const;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;

/** Fonte do sistema por enquanto; a fonte oficial da marca entra quando enviada. */
export const typography = {
  display: { fontSize: 28, lineHeight: 34, fontWeight: '800' },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '800' },
  subtitle: { fontSize: 18, lineHeight: 24, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 23, fontWeight: '400' },
  bodyStrong: { fontSize: 16, lineHeight: 23, fontWeight: '700' },
  caption: { fontSize: 14, lineHeight: 19, fontWeight: '500' },
  small: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
} as const;

export type TypographyVariant = keyof typeof typography;

export const shadow = {
  card: {
    shadowColor: palette.navy,
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
} as const;

export const layout = {
  /** Largura máxima do conteúdo em tablets e web, para manter a leitura confortável. */
  maxContentWidth: 680,
  /** Área mínima de toque recomendada (Apple 44pt / Material 48dp). */
  minTouchTarget: 48,
} as const;

/** Paleta de fundos usada nos espaços reservados das fotos de receitas. */
export const coverTints = [
  palette.yellowSoft,
  palette.pinkSoft,
  palette.turquoiseSoft,
  palette.navySoft,
  palette.greenSoft,
] as const;
