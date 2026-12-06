import { useState } from 'react'
import { DatePicker, Tooltip } from 'antd'
import { CalendarOutlined, CloseOutlined, PlusOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import locale from 'antd/locale/ru_RU'
import type { Period } from '../../types/analytics'
import { colors, spacing, transitions } from '../../styles/analytics'
import {
  MAX_DASHBOARD_PERIODS,
  periodBgColorById,
  periodColorById,
} from './dashboardConstants'

interface DashboardPeriodCardsProps {
  periods: Period[]
  onPeriodChange: (periodId: number, dates: [Dayjs, Dayjs]) => void
  onRemovePeriod: (periodId: number) => void
  onAddPeriod: () => void
}

/**
 * Цветные плашки периодов: полный ряд, даты текстом, цвет по номеру периода.
 */
export default function DashboardPeriodCards({
  periods,
  onPeriodChange,
  onRemovePeriod,
  onAddPeriod,
}: DashboardPeriodCardsProps) {
  const atMax = periods.length >= MAX_DASHBOARD_PERIODS
  const columns = periods.length + 1

  return (
    <div>
      <div
        className="dashboard-period-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          gap: 12,
          alignItems: 'stretch',
        }}
      >
        {periods.map((period) => (
          <PeriodCard
            /* Ключ по датам: при добавлении слева id пересчитывается, даты старых не должны «сбиваться». */
            key={`${period.dateFrom}_${period.dateTo}`}
            period={period}
            canRemove={periods.length > 1}
            onPeriodChange={onPeriodChange}
            onRemovePeriod={onRemovePeriod}
          />
        ))}
        <button
          type="button"
          onClick={onAddPeriod}
          disabled={atMax}
          style={{
            minHeight: 72,
            borderRadius: 14,
            border: `1.5px dashed ${colors.border}`,
            backgroundColor: colors.bgWhite,
            color: atMax ? colors.textMuted : colors.textSecondary,
            cursor: atMax ? 'not-allowed' : 'pointer',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            padding: `${spacing.sm} ${spacing.md}`,
            transition: transitions.fast,
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {!atMax && <PlusOutlined />}
            {atMax ? 'Выбрать период' : 'Добавить период'}
          </span>
          <span style={{ fontSize: 11, fontWeight: 400, color: colors.textMuted, lineHeight: 1.2 }}>
            Максимум 5
          </span>
        </button>
      </div>
      <div
        style={{
          fontSize: 12,
          color: colors.textMuted,
          marginTop: 10,
        }}
      >
        Даты начала и окончания периода включены в расчёт
      </div>
      <style>{`
        @media (max-width: 1100px) {
          #dashboard-periods .dashboard-period-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
          }
        }
        @media (max-width: 720px) {
          #dashboard-periods .dashboard-period-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          }
        }
      `}</style>
    </div>
  )
}

function PeriodCard({
  period,
  canRemove,
  onPeriodChange,
  onRemovePeriod,
}: {
  period: Period
  canRemove: boolean
  onPeriodChange: (periodId: number, dates: [Dayjs, Dayjs]) => void
  onRemovePeriod: (periodId: number) => void
}) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const accent = periodColorById(period.id)
  const bg = periodBgColorById(period.id)
  const fromLabel = dayjs(period.dateFrom).format('DD.MM.YYYY')
  const toLabel = dayjs(period.dateTo).format('DD.MM.YYYY')

  return (
    <div
      style={{
        backgroundColor: bg,
        borderRadius: 14,
        border: `1px solid ${accent}33`,
        padding: '10px 12px 12px',
        minWidth: 0,
        position: 'relative',
        boxShadow: `0 1px 0 ${accent}22`,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              backgroundColor: accent,
              display: 'inline-block',
              flexShrink: 0,
              boxShadow: `0 0 0 3px ${accent}33`,
            }}
          />
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: accent,
              letterSpacing: 0.2,
              whiteSpace: 'nowrap',
            }}
          >
            Период {period.id}
          </span>
        </div>
        {canRemove && (
          <Tooltip title="Удалить период">
            <button
              type="button"
              onClick={() => onRemovePeriod(period.id)}
              aria-label="Удалить период"
              style={{
                border: 'none',
                background: 'transparent',
                color: colors.textMuted,
                cursor: 'pointer',
                padding: 2,
                lineHeight: 1,
                fontSize: 11,
                flexShrink: 0,
              }}
            >
              <CloseOutlined />
            </button>
          </Tooltip>
        )}
      </div>

      <button
        type="button"
        onClick={() => setPickerOpen(true)}
        style={{
          width: '100%',
          border: 'none',
          background: 'transparent',
          padding: 0,
          margin: 0,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          textAlign: 'left',
          color: colors.textPrimary,
          fontSize: 12,
          fontWeight: 500,
          lineHeight: 1.35,
        }}
      >
        <CalendarOutlined style={{ color: accent, fontSize: 14, flexShrink: 0 }} />
        <span style={{ minWidth: 0, wordBreak: 'break-word' }}>
          {fromLabel} → {toLabel}
        </span>
      </button>

      <DatePicker.RangePicker
        locale={locale.DatePicker}
        value={[dayjs(period.dateFrom), dayjs(period.dateTo)]}
        onChange={(dates) => {
          if (dates?.[0] && dates?.[1]) {
            onPeriodChange(period.id, [dates[0], dates[1]])
            setPickerOpen(false)
          }
        }}
        allowClear={false}
        inputReadOnly
        format="DD.MM.YYYY"
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        style={{
          position: 'absolute',
          opacity: 0,
          pointerEvents: 'none',
          width: 0,
          height: 0,
          overflow: 'hidden',
        }}
        getPopupContainer={(node) => node.parentElement ?? document.body}
      />
    </div>
  )
}
