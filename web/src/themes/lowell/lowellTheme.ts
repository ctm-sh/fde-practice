import {defineTheme} from '@astryxdesign/core/theme';
import {themePalette} from '@astryxdesign/core/palette';
import {neutralTheme} from '@astryxdesign/theme-neutral';

const family = 'Pretendard JP Variable';
const fallbacks = "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Hiragino Sans', 'Yu Gothic', system-ui, sans-serif";

export const lowellTheme = defineTheme({
  name: 'lowell',
  extends: neutralTheme,
  palette: themePalette({accent: '#2f4a86', neutral: '#6a6f7c', recipe: 'astryx-oklch-v2'}),
  typography: {
    scale: {base: 15, ratio: 1.18},
    body: {family, fallbacks},
    heading: {family, fallbacks},
  },
  tokens: {'--color-on-accent': ['#ffffff', '#ffffff'], '--color-accent': ['#2f4a86', '#5471b8'],
    '--color-accent-muted': ['#e0e7f4', '#26428a'], '--color-text-primary': ['#16181d', '#f1f2f5']},
});
