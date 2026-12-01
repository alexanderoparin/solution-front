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
import { DAILY_METRIC_OPTIONS, periodColorById } from './dashboardConstants'

interface DashboardDynamicsChartProps {
  periods: Period[]
  points: DashboardDailyPoint[] | undefined
  metric: DashboardDailyMetric
  onMetricChange: (metric: DashboardDailyMetric) => void
  loading: boolean
  error: string | null
}

type ChartRow = {
  date: string
  value: number
  periodId: number | null
  /** Сегменты по периодам: значение или null (для цветных Area). */
  [key: `seg_${number}`]: number | null | string
}

/** Цвет периода как на плашках/KPI. */
function colorForPeriod(period: Period): string {
  return periodColorById(period.id ?? 1)
}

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

/**
 * Динамика ключевых метрик: ломаная по периодам, чипы метрик, легенда справа.
 */
export default function DashboardDynamicsChart({
  periods,
  points,
  metric,
  onMetricChange,
  loading,
  error,
}: DashboardDynamicsChartProps) {
  const sortedPeriods = useMemo(
    () => [...periods].sort((a, b) => a.dateFrom.localeCompare(b.dateFrom) || a.id - b.id),
    [periods]
  )

  const { chartData, yMax, boundaryDates } = useMemo(() => {
    const valueByDate = new Map<string, number>()
    for (const point of points ?? []) {
      valueByDate.set(point.date, Number(point.value ?? 0))
    }

    /** Только дни, попадающие хотя бы в один активный период (без «дыр» между периодами). */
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

    const baseRows: Array<{ date: string; value: number; periodId: number | null }> = dates.map((date) => {
      const period = findPeriodForDate(date, sortedPeriods)
      return {
        date,
        value: valueByDate.get(date) ?? 0,
        periodId: period?.id ?? null,
      }
    })

    const maxValue = baseRows.reduce((max, row) => Math.max(max, row.value), 0)
    const axisMax = Math.max(1, Math.ceil(maxValue * 1.1))

    /** Индексы дней каждого периода. */
    const indicesByPeriodId = new Map<number, number[]>()
    baseRows.forEach((row, index) => {
      if (row.periodId == null) return
      const list = indicesByPeriodId.get(row.periodId) ?? []
      list.push(index)
      indicesByPeriodId.set(row.periodId, list)
    })

    const chartRows: ChartRow[] = baseRows.map((row) => {
      const next: ChartRow = {
        date: row.date,
        value: row.value,
        periodId: row.periodId,
      }
      for (const period of sortedPeriods) {
        next[`seg_${period.id}`] = null
      }
      return next
    })

    sortedPeriods.forEach((period, periodIndex) => {
      const indices = indicesByPeriodId.get(period.id) ?? []
      if (indices.length === 0) return
      for (const index of indices) {
        chartRows[index][`seg_${period.id}`] = chartRows[index].value
      }
      /** Соединение с первой точкой следующего периода (как в эталоне). */
      const nextIndex = indices[indices.length - 1] + 1
      if (periodIndex < sortedPeriods.length - 1 && nextIndex < chartRows.length) {
        chartRows[nextIndex][`seg_${period.id}`] = chartRows[nextIndex].value
      }
    })

    const boundaries: string[] = []
    for (let i = 1; i < sortedPeriods.length; i++) {
      const indices = indicesByPeriodId.get(sortedPeriods[i].id) ?? []
      if (indices.length > 0) {
        boundaries.push(chartRows[indices[0]].date)
      }
    }

    return { chartData: chartRows, yMax: axisMax, boundaryDates: boundaries }
  }, [points, sortedPeriods])

  const metricLabel = DAILY_METRIC_OPTIONS.find((option) => option.value === metric)?.label ?? metric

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
            const active = option.value === metric
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => onMetricChange(option.value)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  height: 28,
                  padding: '0 10px',
                  borderRadius: 7,
                  border: active ? '1px solid #C4B5FD' : '1px solid transparent',
                  backgroundColor: active ? '#EDE9FE' : 'transparent',
                  color: active ? '#3B1C8C' : colors.textSecondary,
                  fontWeight: active ? 600 : 500,
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                {option.label}
                {active ? ' ▾' : ''}
              </button>
            )
          })}
        </div>

        <div
          style={{
            display: 'flex',
            gap: 16,
            marginLeft: 'auto',
            flexWrap: 'wrap',
            alignItems: 'center',
            color: colors.textSecondary,
            fontSize: 12,
          }}
        >
          {sortedPeriods.map((period) => (
            <span
              key={period.id}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}
            >
              <i
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  backgroundColor: colorForPeriod(period),
                  display: 'inline-block',
                }}
              />
              Период {period.id}
            </span>
          ))}
        </div>
      </div>

      {loading ? (
        <div style={{ height: 260, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Spin />
        </div>
      ) : error ? (
        <div style={{ color: colors.error, padding: spacing.md }}>{error}</div>
      ) : chartData.length === 0 ? (
        <div style={{ color: colors.textMuted, padding: spacing.md }}>Нет данных за выбранные периоды</div>
      ) : (
        <div style={{ width: '100%', height: 260 }}>
          <ResponsiveContainer>
            <ComposedChart
              data={chartData}
              margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
            >
              <defs>
                {sortedPeriods.map((period) => (
                  <linearGradient
                    key={`grad-${period.id}`}
                    id={`dashboard-metric-fill-${period.id}`}
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor={colorForPeriod(period)} stopOpacity={0.22} />
                    <stop offset="100%" stopColor={colorForPeriod(period)} stopOpacity={0.02} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid strokeDasharray="0" vertical={false} stroke="#EEF0F5" />
              <XAxis
                dataKey="date"
                type="category"
                padding={{ left: 0, right: 0 }}
                interval={0}
                tick={{ fontSize: 11, fill: '#5B6075' }}
                tickFormatter={(value: string) => dayjs(value).format('DD.MM')}
                axisLine={{ stroke: '#EEF0F5' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#5B6075' }}
                width={48}
                domain={[0, yMax]}
                allowDataOverflow={false}
                allowDecimals={false}
                axisLine={false}
                tickLine={false}
                tickFormatter={(value: number) =>
                  Number(value).toLocaleString('ru-RU', { maximumFractionDigits: 0 })
                }
              />
              <Tooltip
                formatter={(value: number | string) => [
                  Number(value).toLocaleString('ru-RU', { maximumFractionDigits: 2 }),
                  metricLabel,
                ]}
                labelFormatter={(label, payload) => {
                  const row = payload?.[0]?.payload as ChartRow | undefined
                  const periodId = row?.periodId
                  const dateLabel = dayjs(String(label)).format('DD.MM.YYYY')
                  return periodId != null ? `${dateLabel} · Период ${periodId}` : dateLabel
                }}
              />
              {boundaryDates.map((date) => (
                <ReferenceLine
                  key={`boundary-${date}`}
                  x={date}
                  stroke="#B7BACB"
                  strokeDasharray="4 4"
                  ifOverflow="extendDomain"
                />
              ))}
              {sortedPeriods.map((period) => (
                <Area
                  key={`area-${period.id}`}
                  type="linear"
                  dataKey={`seg_${period.id}`}
                  name={`Период ${period.id}`}
                  stroke={colorForPeriod(period)}
                  fill={`url(#dashboard-metric-fill-${period.id})`}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  connectNulls={false}
                  isAnimationActive={false}
                  activeDot={{ r: 5, stroke: '#fff', strokeWidth: 2 }}
                  dot={(props: {
                    cx?: number
                    cy?: number
                    payload?: ChartRow
                    index?: number
                  }) => {
                    const cx = props.cx
                    const cy = props.cy
                    const payload = props.payload
                    /** Точки только своих дней периода — без соединителя к следующему. */
                    if (
                      cx == null ||
                      cy == null ||
                      payload == null ||
                      payload.periodId !== period.id
                    ) {
                      return <g key={`dot-skip-${period.id}-${props.index ?? 0}`} />
                    }
                    return (
                      <circle
                        key={`dot-${period.id}-${payload.date}`}
                        cx={cx}
                        cy={cy}
                        r={4.5}
                        fill={colorForPeriod(period)}
                        stroke="#fff"
                        strokeWidth={2}
                      />
                    )
                  }}
                />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
