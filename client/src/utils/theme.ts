import { ThemeMode } from '../types';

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
