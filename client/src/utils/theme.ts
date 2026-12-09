import { ColorScheme, ThemeMode } from '../types';

export function getNumFontFamily(): string {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-os') === 'apple') {
    return "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', sans-serif";
  }
  return "'Inter', 'Segoe UI', sans-serif";
}

export function getMarketColors(theme: ThemeMode, colorScheme: ColorScheme = 'us') {
  const lime = theme === 'light' ? '#5EA000' : '#BCF82C';
  const magenta = theme === 'light' ? '#D81B7E' : '#FC44A8';
  return colorScheme === 'tw'
    ? { up: magenta, down: lime }
    : { up: lime, down: magenta };
}

export function getChartTheme(theme: ThemeMode) {
  if (theme === 'light') {
    return {
      grid: '#e4e7ee',
      axisTick: '#646c7a',
      axisLabel: '#343a46',
      tooltipBg: '#ffffff',
      tooltipBorder: '#cbd2e0',
      tooltipText: '#111318',
      tooltipLabel: '#646c7a',
      refLine: '#949ba8',
      pieStroke: '#ffffff',
      costBar: '#cbd2e0',
      accent: '#5266eb',
    };
  }
  return {
    grid: '#1f2029',
    axisTick: '#8a8f98',
    axisLabel: '#d0d6e0',
    tooltipBg: '#121217',
    tooltipBorder: '#323446',
    tooltipText: '#f7f8f8',
    tooltipLabel: '#8a8f98',
    refLine: '#5f6470',
    pieStroke: '#0a0a0c',
    costBar: '#323446',
    accent: '#5e6ad2',
  };
}
