import { useMemo, useState } from 'react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import dayjs from 'dayjs'
import 'dayjs/locale/ru'
import type { DailyData } from '../types/analytics'
import { colors, typography, spacing, shadows, borderRadius } from '../styles/analytics'
import { DAILY_METRIC_LINE_COLORS } from './dashboards/dashboardConstants'

dayjs.locale('ru')

const METRIC_OPTIONS = [
  { key: 'transitions', name: 'Переходы' },
  { key: 'cart', name: 'Корзины' },
  { key: 'orders', name: 'Заказы' },
  { key: 'ordersAmount', name: 'Сумма заказов' },
  { key: 'cartConversion', name: 'Конв. в корзину' },
  { key: 'orderConversion', name: 'Конв. в заказ' },
  { key: 'views', name: 'Просмотры' },
  { key: 'clicks', name: 'Клики' },
  { key: 'costs', name: 'Затраты' },
  { key: 'cpc', name: 'СРС' },
  { key: 'ctr', name: 'CTR' },
  { key: 'cpo', name: 'СРО' },
  { key: 'drr', name: 'ДРР' },
] as const

type MetricKey = (typeof METRIC_OPTIONS)[number]['key']

/**
 * Цвета метрик: пересечение с дашбордом + отдельные оттенки для %/CPC и т.п.
 */
const METRIC_COLORS: Record<MetricKey, string> = {
  orders: DAILY_METRIC_LINE_COLORS.orders,
  ordersAmount: DAILY_METRIC_LINE_COLORS.ordersAmount,
  transitions: DAILY_METRIC_LINE_COLORS.transitions,
  cart: DAILY_METRIC_LINE_COLORS.cart,
  costs: DAILY_METRIC_LINE_COLORS.costs,
  clicks: DAILY_METRIC_LINE_COLORS.clicks,
  views: DAILY_METRIC_LINE_COLORS.views,
  cartConversion: '#9333EA',
  orderConversion: '#0284C7',
  cpc: '#A16207',
  ctr: '#312E81',
  cpo: '#BE123C',
  drr: '#334155',
}

const CHART_HEIGHT = 300

interface AnalyticsChartProps {
  dailyData: DailyData[]
  nmId: number
  sellerId?: number
  dateRange: [dayjs.Dayjs, dayjs.Dayjs]
  onDateRangeChange: (range: [dayjs.Dayjs, dayjs.Dayjs]) => void
  moneySuffix?: string
}

type ChartRow = {
  date: string
  dateFormatted: string
} & Record<string, number | string | null>

function rawKey(metricKey: MetricKey): string {
  return `${metricKey}__raw`
}

function formatMetricValue(metricKey: string, value: number | null, moneySuffix: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'

  // Ключи camelCase (orderConversion) — сравнение без учёта регистра.
  const key = metricKey.toLowerCase()
  if (key.includes('conversion') || key === 'ctr' || key === 'drr') {
    return `${value.toFixed(2)}%`
  }

  if (
    key.includes('amount') ||
    key === 'costs' ||
    key === 'cpc' ||
    key === 'cpo'
  ) {
    return `${value.toLocaleString('ru-RU', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} ${moneySuffix}`
  }

  return `${value.toLocaleString('ru-RU', { maximumFractionDigits: 0 })} шт`
}

/**
 * График дневной динамики как на дашбордах:
 * чипы метрик, нормированная форма, абсолютные значения в тултипе.
 */
export default function AnalyticsChart({
  dailyData,
  dateRange,
  moneySuffix = '₽',
}: AnalyticsChartProps) {
  const [selectedMetrics, setSelectedMetrics] = useState<MetricKey[]>(['orders', 'ordersAmount', 'costs'])

  const chartData = useMemo(() => {
    const startDate = dateRange[0].format('YYYY-MM-DD')
    const endDate = dateRange[1].format('YYYY-MM-DD')

    const rowsRaw = dailyData
      .filter((d) => d.date >= startDate && d.date <= endDate)
      .sort((a, b) => a.date.localeCompare(b.date))

    const rangeByMetric = new Map<MetricKey, { min: number; max: number }>()
    for (const metricKey of selectedMetrics) {
      let min = Number.POSITIVE_INFINITY
      let max = Number.NEGATIVE_INFINITY
      for (const item of rowsRaw) {
        const value = item[metricKey as keyof DailyData]
        const numeric = typeof value === 'number' ? value : value == null ? null : Number(value)
        if (numeric == null || !Number.isFinite(numeric)) {
          continue
        }
        min = Math.min(min, numeric)
        max = Math.max(max, numeric)
      }
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        min = 0
        max = 1
      }
      if (max <= min) {
        max = min + 1
      }
      rangeByMetric.set(metricKey, { min, max })
    }

    return rowsRaw.map((item) => {
      const row: ChartRow = {
        date: item.date,
        dateFormatted: dayjs(item.date).format('DD.MM'),
      }
      for (const metricKey of selectedMetrics) {
        const value = item[metricKey as keyof DailyData]
        const raw = typeof value === 'number' ? value : value == null ? null : Number(value)
        const range = rangeByMetric.get(metricKey) ?? { min: 0, max: 1 }
        if (raw == null || !Number.isFinite(raw)) {
          row[metricKey] = null
          row[rawKey(metricKey)] = null
          continue
        }
        row[metricKey] = ((raw - range.min) / (range.max - range.min)) * 100
        row[rawKey(metricKey)] = raw
      }
      return row
    })
  }, [dailyData, dateRange, selectedMetrics])

  const toggleMetric = (metricKey: MetricKey) => {
    if (selectedMetrics.includes(metricKey)) {
      if (selectedMetrics.length <= 1) {
        return
      }
      setSelectedMetrics(selectedMetrics.filter((item) => item !== metricKey))
      return
    }
    setSelectedMetrics([...selectedMetrics, metricKey])
  }

  return (
    <div
      style={{
        backgroundColor: colors.bgWhite,
        border: `1px solid ${colors.borderLight}`,
        borderRadius: borderRadius.md,
        padding: spacing.lg,
        paddingBottom: spacing.md,
        marginBottom: spacing.xl,
        boxShadow: shadows.md,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.md }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {METRIC_OPTIONS.map((option) => {
              const active = selectedMetrics.includes(option.key)
              const swatch = METRIC_COLORS[option.key]
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => toggleMetric(option.key)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 28,
                    padding: '0 10px',
                    borderRadius: 7,
                    border: active ? `1px solid ${swatch}` : '1px solid transparent',
                    backgroundColor: active ? `${swatch}18` : 'transparent',
                    color: active ? colors.textPrimary : colors.textSecondary,
                    fontWeight: active ? 600 : 500,
                    fontSize: 12,
                    cursor: selectedMetrics.length === 1 && active ? 'default' : 'pointer',
                  }}
                >
                  <i
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: active ? swatch : '#C5C8D4',
                      display: 'inline-block',
                    }}
                  />
                  {option.name}
                </button>
              )
            })}
          </div>
        </div>
        <div style={{ width: '100%', height: CHART_HEIGHT }}>
          {chartData.length === 0 || selectedMetrics.length === 0 ? (
            <div
              style={{
                ...typography.body,
                textAlign: 'center',
                padding: spacing.xl,
                color: colors.textSecondary,
              }}
            >
              Нет данных за выбранный период
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
              <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  {selectedMetrics.map((metricKey) => (
                    <linearGradient
                      key={`fill-${metricKey}`}
                      id={`article-metric-area-${metricKey}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="0%" stopColor={METRIC_COLORS[metricKey]} stopOpacity={0.16} />
                      <stop offset="100%" stopColor={METRIC_COLORS[metricKey]} stopOpacity={0.02} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={colors.border} vertical={false} />
                <XAxis
                  dataKey="dateFormatted"
                  stroke={colors.textSecondary}
                  style={{ ...typography.bodySmall }}
                  tickLine={false}
                  axisLine={{ stroke: colors.borderLight }}
                />
                <YAxis yAxisId="norm" domain={[0, 100]} hide allowDataOverflow={false} />
                <Tooltip
                  shared
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) {
                      return null
                    }
                    const row = payload[0]?.payload as ChartRow | undefined
                    return (
                      <div
                        style={{
                          backgroundColor: colors.bgWhite,
                          border: `1px solid ${colors.border}`,
                          borderRadius: borderRadius.sm,
                          padding: spacing.sm,
                          boxShadow: shadows.md,
                        }}
                      >
                        <div
                          style={{
                            ...typography.bodySmall,
                            color: colors.textSecondary,
                            marginBottom: spacing.xs,
                            fontWeight: 600,
                          }}
                        >
                          {label}
                        </div>
                        {selectedMetrics.map((metricKey) => {
                          const meta = METRIC_OPTIONS.find((m) => m.key === metricKey)
                          const raw = row?.[rawKey(metricKey)]
                          const numeric = typeof raw === 'number' ? raw : raw == null ? null : Number(raw)
                          return (
                            <div
                              key={metricKey}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: spacing.xs,
                                marginTop: 4,
                                color: METRIC_COLORS[metricKey],
                              }}
                            >
                              <span style={{ ...typography.bodySmall }}>
                                {meta?.name ?? metricKey}:{' '}
                                <strong style={{ color: METRIC_COLORS[metricKey] }}>
                                  {formatMetricValue(metricKey, numeric, moneySuffix)}
                                </strong>
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )
                  }}
                />
                {selectedMetrics.map((metricKey) => {
                  const stroke = METRIC_COLORS[metricKey]
                  return (
                    <Area
                      key={metricKey}
                      type="monotone"
                      yAxisId="norm"
                      dataKey={metricKey}
                      name={METRIC_OPTIONS.find((m) => m.key === metricKey)?.name ?? metricKey}
                      stroke={stroke}
                      fill={`url(#article-metric-area-${metricKey})`}
                      strokeWidth={2}
                      connectNulls
                      dot={{ r: 2.5, strokeWidth: 0, fill: stroke }}
                      activeDot={{ r: 4.5, stroke: '#fff', strokeWidth: 1.5 }}
                      isAnimationActive={false}
                    />
                  )
                })}
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  )
}
