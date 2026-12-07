import type { AggregatedMetrics } from '../../types/analytics'
import type { DashboardDailyMetric } from '../../types/analytics'

/**
 * Цвета периодов P1–P5 (закреплены за номером).
 * Без красного/зелёного — не читаются как падение/рост.
 * П1→П5: оранжевый, жёлтый, голубой, синий, фиолетовый.
 */
export const PERIOD_COLORS = ['#EA580C', '#CA8A04', '#0EA5E9', '#2563EB', '#7C3AED'] as const

/** Пастельные заливки карточек периодов (фон). */
export const PERIOD_BG_COLORS = [
  '#FFEDD5',
  '#FEF9C3',
  '#E0F2FE',
  '#DBEAFE',
  '#F3E8FF',
] as const

export const MAX_DASHBOARD_PERIODS = 5

export type KpiMetricKey =
  | 'transitions'
  | 'cart'
  | 'orders'
  | 'ordersAmount'
  | 'costs'
  | 'views'
  | 'clicks'
  | 'cartConversion'
  | 'orderConversion'
  | 'cpc'
  | 'drr'

export type KpiIconTone = 'violet' | 'blue' | 'green' | 'amber' | 'pink' | 'slate'

export interface KpiMetricDef {
  key: KpiMetricKey
  /** Ключ поля в AggregatedMetrics */
  field: keyof AggregatedMetrics
  label: string
  lowerIsBetter: boolean
  isPercent: boolean
  /** Формат с суффиксом валюты */
  isMoney: boolean
  iconTone: KpiIconTone
}

/** Первый ряд — 5 KPI (как в макете). */
export const KPI_PRIMARY: KpiMetricDef[] = [
  { key: 'transitions', field: 'transitions', label: 'Переходы в карточку', lowerIsBetter: false, isPercent: false, isMoney: false, iconTone: 'violet' },
  { key: 'cart', field: 'cart', label: 'Положили в корзину', lowerIsBetter: false, isPercent: false, isMoney: false, iconTone: 'blue' },
  { key: 'orders', field: 'orders', label: 'Заказали товаров', lowerIsBetter: false, isPercent: false, isMoney: false, iconTone: 'pink' },
  { key: 'ordersAmount', field: 'ordersAmount', label: 'Заказали на сумму', lowerIsBetter: false, isPercent: false, isMoney: true, iconTone: 'amber' },
  { key: 'costs', field: 'costs', label: 'Затраты на рекламу', lowerIsBetter: true, isPercent: false, isMoney: true, iconTone: 'blue' },
]

/** Второй ряд — 6 KPI. */
export const KPI_SECONDARY: KpiMetricDef[] = [
  { key: 'views', field: 'views', label: 'Просмотры', lowerIsBetter: false, isPercent: false, isMoney: false, iconTone: 'green' },
  { key: 'clicks', field: 'clicks', label: 'Клики', lowerIsBetter: false, isPercent: false, isMoney: false, iconTone: 'blue' },
  { key: 'cartConversion', field: 'cartConversion', label: 'Конверсия в корзину', lowerIsBetter: false, isPercent: true, isMoney: false, iconTone: 'violet' },
  { key: 'orderConversion', field: 'orderConversion', label: 'Конверсия в заказ', lowerIsBetter: false, isPercent: true, isMoney: false, iconTone: 'blue' },
  { key: 'cpc', field: 'cpc', label: 'CPC', lowerIsBetter: true, isPercent: false, isMoney: true, iconTone: 'green' },
  { key: 'drr', field: 'drr', label: 'ДРР', lowerIsBetter: true, isPercent: true, isMoney: false, iconTone: 'pink' },
]

/** Плашка иконки + слабый фон всей KPI-карточки (как в макете). */
export const KPI_ICON_TONES: Record<KpiIconTone, { bg: string; fg: string; cardBg: string }> = {
  violet: { bg: '#EDE9FE', fg: '#7C3AED', cardBg: '#FBF8FF' },
  blue: { bg: '#DBEAFE', fg: '#2563EB', cardBg: '#F7FAFF' },
  green: { bg: '#D1FAE5', fg: '#059669', cardBg: '#F6FDF9' },
  amber: { bg: '#FFEDD5', fg: '#EA580C', cardBg: '#FFFBF5' },
  pink: { bg: '#FCE7F3', fg: '#DB2777', cardBg: '#FFF7FB' },
  slate: { bg: '#F1F5F9', fg: '#475569', cardBg: '#F8FAFC' },
}

/** FBO/FBS на дашборде остатков (как в макете). */
export const STOCK_FBO_COLOR = '#7C3AED'
export const STOCK_FBS_COLOR = '#22C55E'

/** Цвета размеров для списка распределения. */
export const SIZE_COLORS: Record<string, string> = {
  XS: '#86EFAC',
  S: '#7C3AED',
  M: '#60A5FA',
  L: '#22C55E',
  XL: '#FB923C',
  XXL: '#FACC15',
}

const SIZE_COLOR_FALLBACK = ['#7C3AED', '#0891B2', '#16A34A', '#D4A106', '#DC2626', '#60A5FA', '#FB923C', '#FACC15'] as const

/** Цвет точки размера: известные XS…XXL или стабильный fallback. */
export function sizeColor(size: string): string {
  const known = SIZE_COLORS[size]
  if (known) return known
  let hash = 0
  for (let i = 0; i < size.length; i++) {
    hash = (hash * 31 + size.charCodeAt(i)) >>> 0
  }
  return SIZE_COLOR_FALLBACK[hash % SIZE_COLOR_FALLBACK.length]
}

const LETTER_SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL'] as const

/** Сравнение размеров по возрастанию: буквенные XS→…→XXL, затем числовые (обувь). */
export function compareSizes(a: string, b: string): number {
  const ai = LETTER_SIZE_ORDER.indexOf(a.toUpperCase() as (typeof LETTER_SIZE_ORDER)[number])
  const bi = LETTER_SIZE_ORDER.indexOf(b.toUpperCase() as (typeof LETTER_SIZE_ORDER)[number])
  if (ai >= 0 || bi >= 0) {
    if (ai < 0) return 1
    if (bi < 0) return -1
    return ai - bi
  }
  const an = Number(a.replace(',', '.'))
  const bn = Number(b.replace(',', '.'))
  if (!Number.isNaN(an) && !Number.isNaN(bn)) {
    return an - bn
  }
  return a.localeCompare(b, 'ru')
}

/** Чипы метрик на графике «Динамика ключевых метрик». */
export const DAILY_METRIC_OPTIONS: { value: DashboardDailyMetric; label: string }[] = [
  { value: 'orders', label: 'Заказы' },
  { value: 'ordersAmount', label: 'Сумма заказов' },
  { value: 'transitions', label: 'Переходы' },
  { value: 'cart', label: 'Корзины' },
  { value: 'costs', label: 'Затраты' },
  { value: 'clicks', label: 'Клики' },
  { value: 'views', label: 'Просмотры' },
]

/** Шкала оси Y: штуки и деньги разносят по разным осям (как в mpstats). */
export type DailyMetricAxisScale = 'count' | 'money'

export const DAILY_METRIC_AXIS_SCALE: Record<DashboardDailyMetric, DailyMetricAxisScale> = {
  orders: 'count',
  transitions: 'count',
  cart: 'count',
  clicks: 'count',
  views: 'count',
  ordersAmount: 'money',
  costs: 'money',
}

/**
 * Цвета линий метрик — разные оттенки, без пересечения с PERIOD_COLORS
 * и без кучи близких красных/зелёных.
 */
export const DAILY_METRIC_LINE_COLORS: Record<DashboardDailyMetric, string> = {
  orders: '#EC4899',
  ordersAmount: '#14B8A6',
  transitions: '#6366F1',
  cart: '#854D0E',
  costs: '#DC2626',
  clicks: '#22C55E',
  views: '#0E7490',
}

export function dailyMetricLabel(metric: DashboardDailyMetric): string {
  return DAILY_METRIC_OPTIONS.find((option) => option.value === metric)?.label ?? metric
}

export function dailyMetricColor(metric: DashboardDailyMetric): string {
  return DAILY_METRIC_LINE_COLORS[metric] ?? '#7C3AED'
}

export function dailyMetricAxisScale(metric: DashboardDailyMetric): DailyMetricAxisScale {
  return DAILY_METRIC_AXIS_SCALE[metric] ?? 'count'
}

/** Цвет по нулевому индексу в палитре (0 = Период 1). */
export function periodColor(index: number): string {
  return PERIOD_COLORS[index % PERIOD_COLORS.length]
}

export function periodBgColor(index: number): string {
  return PERIOD_BG_COLORS[index % PERIOD_BG_COLORS.length]
}

/**
 * Цвет периода по его номеру (1..N). Один и тот же для плашки, KPI, графика и легенды.
 */
export function periodColorById(periodId: number): string {
  return periodColor(Math.max(0, periodId - 1))
}

export function periodBgColorById(periodId: number): string {
  return periodBgColor(Math.max(0, periodId - 1))
}

/**
 * Основное значение KPI. Валюта только в заголовке карточки — сюда суффикс не добавляем.
 */
/** Сколько знаков после запятой у основного значения KPI. CPC часто < 1 ₽ — целое округление даёт 0. */
function kpiFractionDigits(def: KpiMetricDef): number {
  if (def.isPercent) return 1
  if (def.key === 'cpc') return 2
  return 0
}

export function formatKpiValue(
  value: number | null | undefined,
  def: KpiMetricDef
): string {
  if (value == null || Number.isNaN(Number(value))) return '—'
  const num = Number(value)
  const digits = kpiFractionDigits(def)
  if (def.isPercent) {
    return `${num.toLocaleString('ru-RU', { maximumFractionDigits: digits, minimumFractionDigits: 0 })}%`
  }
  return num.toLocaleString('ru-RU', {
    maximumFractionDigits: digits,
    minimumFractionDigits: def.key === 'cpc' ? 2 : 0,
  })
}

/** Компактное значение под sparkline (без длинного суффикса). */
export function formatKpiSparkValue(
  value: number | null | undefined,
  def: KpiMetricDef
): string {
  if (value == null || Number.isNaN(Number(value))) return '—'
  const num = Number(value)
  if (def.isPercent) {
    return `${num.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`
  }
  if (Math.abs(num) >= 1_000_000) {
    return `${(num / 1_000_000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}M`
  }
  if (Math.abs(num) >= 10_000) {
    return `${(num / 1_000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })}K`
  }
  const digits = def.key === 'cpc' ? 2 : 0
  return num.toLocaleString('ru-RU', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

export function formatChangePercent(change: number | null): string {
  if (change == null || Number.isNaN(change)) return ''
  const sign = change > 0 ? '+' : ''
  return `${sign}${change.toFixed(2)}%`
}

export function calcChangePercent(current: number | null | undefined, previous: number | null | undefined): number | null {
  if (current == null || previous == null || previous === 0) return null
  return ((Number(current) - Number(previous)) / Number(previous)) * 100
}
