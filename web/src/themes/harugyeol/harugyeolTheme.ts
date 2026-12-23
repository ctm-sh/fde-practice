import {defineTheme} from '@astryxdesign/core/theme';
import {themePalette} from '@astryxdesign/core/palette';
import {neutralTheme} from '@astryxdesign/theme-neutral';

const family = 'Pretendard JP Variable';
const fallbacks = "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Hiragino Sans', 'Yu Gothic', system-ui, sans-serif";

export const harugyeolTheme = defineTheme({
  name: 'harugyeol',
  extends: neutralTheme,
  palette: themePalette({accent: '#0f6b5b', neutral: '#6f716c', recipe: 'astryx-oklch-v2'}),
  typography: {
    scale: {base: 15, ratio: 1.18},
    body: {family, fallbacks},
    heading: {family, fallbacks},
  },
  tokens: {'--color-on-accent': ['#ffffff', '#ffffff'], '--color-accent': ['#0f6b5b', '#26806e'],
    '--color-accent-muted': ['#d5ece5', '#005244'], '--color-text-primary': ['#171a18', '#f1f3f1']},
});
