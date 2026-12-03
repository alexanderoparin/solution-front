import { useMemo } from 'react'
import { Spin } from 'antd'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import dayjs from 'dayjs'
import type { DashboardDailyMetric, DashboardDailyPoint, Period } from '../../types/analytics'
import { colors, borderRadius, shadows, spacing } from '../../styles/analytics'
import {
  DAILY_METRIC_OPTIONS,
  dailyMetricAxisScale,
  dailyMetricColor,
  dailyMetricLabel,
} from './dashboardConstants'

export interface DashboardDynamicsSeries {
  metric: DashboardDailyMetric
  points: DashboardDailyPoint[] | undefined
}

interface DashboardDynamicsChartProps {
  periods: Period[]
  /** Данные по каждой выбранной метрике (отдельный запрос на бэк). */
  series: DashboardDynamicsSeries[]
  selectedMetrics: DashboardDailyMetric[]
  onMetricsChange: (metrics: DashboardDailyMetric[]) => void
  loading: boolean
  error: string | null
  /** Суффикс валюты для денежных метрик в тултипе. */
  moneySuffix?: string
}

type ChartRow = {
  date: string
  periodId: number | null
} & Record<string, number | string | null>

/**
 * Период дня: при пересечении берём самый поздний (свежий) по dateFrom.
 */
function findPeriodForDate(date: string, periods: Period[]): Period | null {
  let found: Period | null = null
  for (const period of periods) {
    if (date >= period.dateFrom && date <= period.dateTo) {
      if (found == null || period.dateFrom >= found.dateFrom) {
        found = period
      }
    }
  }
  return found
}

/** Абсолютное значение в тултипе с единицей измерения. */
function formatTooltipValue(
  metric: DashboardDailyMetric,
  value: number,
  moneySuffix: string,
): string {
  const scale = dailyMetricAxisScale(metric)
  if (scale === 'money') {
    return `${value.toLocaleString('ru-RU', {
      maximumFractionDigits: 2,
    })} ${moneySuffix}`
  }
  return `${value.toLocaleString('ru-RU', { maximumFractionDigits: 0 })} шт`
}

function rawKey(metric: DashboardDailyMetric): string {
  return `${metric}__raw`
}

/**
 * Динамика ключевых метрик: мультивыбор.
 * Форма каждой линии нормирована по своему min/max (0–100), чтобы динамика
 * мелких метрик (заказы) была видна рядом с крупными (переходы).
 * В тултипе — абсолютные значения всех выбранных метрик с единицами.
 */
export default function DashboardDynamicsChart({
  periods,
  series,
  selectedMetrics,
  onMetricsChange,
  loading,
  error,
  moneySuffix = '₽',
}: DashboardDynamicsChartProps) {
  const sortedPeriods = useMemo(
    () => [...periods].sort((a, b) => a.dateFrom.localeCompare(b.dateFrom) || a.id - b.id),
    [periods],
  )

  const metricsToPlot = useMemo(
    () =>
      selectedMetrics.filter((metric) =>
        DAILY_METRIC_OPTIONS.some((option) => option.value === metric),
      ),
    [selectedMetrics],
  )

  const { chartData, boundaryDates } = useMemo(() => {
    const valueByMetricDate = new Map<DashboardDailyMetric, Map<string, number>>()
    for (const item of series) {
      const map = new Map<string, number>()
      for (const point of item.points ?? []) {
        const numeric = Number(point.value ?? 0)
        map.set(point.date, Number.isFinite(numeric) ? numeric : 0)
      }
      valueByMetricDate.set(item.metric, map)
    }

    const dates: string[] = []
    for (const period of sortedPeriods) {
      let day = dayjs(period.dateFrom)
      const end = dayjs(period.dateTo)
      while (!day.isAfter(end, 'day')) {
        const key = day.format('YYYY-MM-DD')
        if (dates.length === 0 || dates[dates.length - 1] !== key) {
          dates.push(key)
        }
        day = day.add(1, 'day')
      }
    }

    const rangeByMetric = new Map<DashboardDailyMetric, { min: number; max: number }>()
    for (const metric of metricsToPlot) {
      let min = Number.POSITIVE_INFINITY
      let max = Number.NEGATIVE_INFINITY
      const map = valueByMetricDate.get(metric)
      for (const date of dates) {
        const value = map?.get(date) ?? 0
        min = Math.min(min, value)
        max = Math.max(max, value)
      }
      if (!Number.isFinite(min) || !Number.isFinite(max)) {
        min = 0
        max = 1
      }
      if (max <= min) {
        max = min + 1
      }
      rangeByMetric.set(metric, { min, max })
    }

    const rows: ChartRow[] = dates.map((date) => {
      const period = findPeriodForDate(date, sortedPeriods)
      const row: ChartRow = {
        date,
        periodId: period?.id ?? null,
      }
      for (const metric of metricsToPlot) {
        const raw = valueByMetricDate.get(metric)?.get(date) ?? 0
        const range = rangeByMetric.get(metric) ?? { min: 0, max: 1 }
        const normalized = ((raw - range.min) / (range.max - range.min)) * 100
        row[metric] = Number.isFinite(normalized) ? normalized : 0
        row[rawKey(metric)] = raw
      }
      return row
    })

    const indicesByPeriodId = new Map<number, number[]>()
    rows.forEach((row, index) => {
      if (row.periodId == null) return
      const list = indicesByPeriodId.get(row.periodId) ?? []
      list.push(index)
      indicesByPeriodId.set(row.periodId, list)
    })

    const boundaries: string[] = []
    for (let i = 1; i < sortedPeriods.length; i++) {
      const indices = indicesByPeriodId.get(sortedPeriods[i].id) ?? []
      if (indices.length > 0) {
        boundaries.push(rows[indices[0]].date)
      }
    }

    return {
      chartData: rows,
      boundaryDates: boundaries,
    }
  }, [series, metricsToPlot, sortedPeriods])

  const toggleMetric = (metric: DashboardDailyMetric) => {
    if (selectedMetrics.includes(metric)) {
      if (selectedMetrics.length <= 1) {
        return
      }
      onMetricsChange(selectedMetrics.filter((item) => item !== metric))
      return
    }
    onMetricsChange([...selectedMetrics, metric])
  }

  return (
    <div
      style={{
        backgroundColor: colors.bgWhite,
        borderRadius: borderRadius.md,
        border: `1px solid ${colors.border}`,
        boxShadow: shadows.sm,
        padding: spacing.md,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          marginBottom: spacing.md,
        }}
      >
        <h3
          style={{
            margin: 0,
            fontSize: 14,
            fontWeight: 700,
            color: colors.textPrimary,
            whiteSpace: 'nowrap',
          }}
        >
          Динамика ключевых метрик
        </h3>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {DAILY_METRIC_OPTIONS.map((option) => {
            const active = metricsToPlot.includes(option.value)
            const swatch = dailyMetricColor(option.value)
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => toggleMetric(option.value)}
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
                  cursor: metricsToPlot.length === 1 && active ? 'default' : 'pointer',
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
                {option.label}
              </button>
            )
          })}
        </div>

      </div>

      {loading ? (
        <div style={{ height: 260, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Spin />
        </div>
      ) : error ? (
        <div style={{ color: colors.error, padding: spacing.md }}>{error}</div>
      ) : chartData.length === 0 || metricsToPlot.length === 0 ? (
        <div style={{ color: colors.textMuted, padding: spacing.md }}>Нет данных за выбранные периоды</div>
      ) : (
        <div style={{ width: '100%', height: 300 }}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
              <defs>
                {metricsToPlot.map((metric) => (
                  <linearGradient
                    key={`fill-${metric}`}
                    id={`dashboard-metric-area-${metric}`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor={dailyMetricColor(metric)} stopOpacity={0.16} />
                    <stop offset="100%" stopColor={dailyMetricColor(metric)} stopOpacity={0.02} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid strokeDasharray="0" vertical={false} stroke="#EEF0F5" />
              <XAxis
                dataKey="date"
                type="category"
                padding={{ left: 0, right: 0 }}
                minTickGap={24}
                tick={{ fontSize: 11, fill: '#5B6075' }}
                tickFormatter={(value: string) => dayjs(value).format('DD.MM')}
                axisLine={{ stroke: '#EEF0F5' }}
                tickLine={false}
              />
              <YAxis
                yAxisId="norm"
                domain={[0, 100]}
                hide
                allowDataOverflow={false}
              />
              <Tooltip
                shared
                content={({ active, payload, label }) => {
                  if (!active || payload == null || payload.length === 0) {
                    return null
                  }
                  const row = payload[0]?.payload as ChartRow | undefined
                  const periodId = row?.periodId
                  const dateLabel = dayjs(String(label)).format('DD.MM.YYYY')
                  return (
                    <div
                      style={{
                        backgroundColor: colors.bgWhite,
                        border: `1px solid ${colors.border}`,
                        borderRadius: 8,
                        padding: '8px 10px',
                        boxShadow: shadows.sm,
                        fontSize: 12,
                      }}
                    >
                      <div style={{ fontWeight: 600, marginBottom: 6, color: colors.textPrimary }}>
                        {periodId != null ? `${dateLabel} · Период ${periodId}` : dateLabel}
                      </div>
                      {metricsToPlot.map((metric) => {
                        const raw = Number(row?.[rawKey(metric)])
                        return (
                          <div
                            key={metric}
                            style={{
                              color: dailyMetricColor(metric),
                              marginTop: 2,
                              display: 'flex',
                              gap: 6,
                              alignItems: 'center',
                            }}
                          >
                            <span>{dailyMetricLabel(metric)}:</span>
                            <strong>
                              {Number.isFinite(raw)
                                ? formatTooltipValue(metric, raw, moneySuffix)
                                : '—'}
                            </strong>
                          </div>
                        )
                      })}
                    </div>
                  )
                }}
              />
              {boundaryDates.map((date) => (
                <ReferenceLine
                  key={`boundary-${date}`}
                  x={date}
                  yAxisId="norm"
                  stroke="#B7BACB"
                  strokeDasharray="4 4"
                  ifOverflow="extendDomain"
                />
              ))}
              {metricsToPlot.map((metric) => {
                const stroke = dailyMetricColor(metric)
                return (
                  <Area
                    key={`area-${metric}`}
                    type="monotone"
                    yAxisId="norm"
                    dataKey={metric}
                    name={dailyMetricLabel(metric)}
                    stroke={stroke}
                    fill={`url(#dashboard-metric-area-${metric})`}
                    strokeWidth={2}
                    dot={{ r: 2.5, strokeWidth: 0, fill: stroke }}
                    activeDot={{ r: 4.5, stroke: '#fff', strokeWidth: 1.5 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                )
              })}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
