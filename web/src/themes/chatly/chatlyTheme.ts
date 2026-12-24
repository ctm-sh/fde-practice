import {defineTheme} from '@astryxdesign/core/theme';
import {themePalette} from '@astryxdesign/core/palette';
import {neutralTheme} from '@astryxdesign/theme-neutral';

const family = 'Pretendard JP Variable';
const fallbacks = "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Hiragino Sans', 'Yu Gothic', system-ui, sans-serif";

export const chatlyTheme = defineTheme({
  name: 'chatly',
  extends: neutralTheme,
  palette: themePalette({accent: '#1f5fc4', neutral: '#6b7078', recipe: 'astryx-oklch-v2'}),
  typography: {
    scale: {base: 15, ratio: 1.18},
    body: {family, fallbacks},
    heading: {family, fallbacks},
  },
  tokens: {'--color-on-accent': ['#ffffff', '#ffffff'], '--color-accent': ['#1f5fc4', '#3f7ad6'],
    '--color-accent-muted': ['#e3ecfb', '#1d4285'], '--color-text-primary': ['#16181d', '#f1f2f5']},
});
