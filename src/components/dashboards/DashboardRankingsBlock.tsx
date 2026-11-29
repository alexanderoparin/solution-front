import type { CSSProperties } from 'react'
import { Spin } from 'antd'
import { Link } from 'react-router-dom'
import type { DashboardRankingItem, DashboardRankingsResponse } from '../../types/analytics'
import { colors, borderRadius, shadows, spacing, typography } from '../../styles/analytics'
import { formatChangePercent } from './dashboardConstants'

interface DashboardRankingsBlockProps {
  data: DashboardRankingsResponse | undefined
  loading: boolean
  error: string | null
  moneySuffix?: string
}

type RankingVariant = 'orders' | 'growth' | 'decline'

/**
 * Три карточки топ-5 с таблицами по требованиям: место, артикул, фото, название, метрики.
 */
export default function DashboardRankingsBlock({
  data,
  loading,
  error,
  moneySuffix = 'руб',
}: DashboardRankingsBlockProps) {
  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: spacing.xl }}>
        <Spin />
      </div>
    )
  }

  if (error) {
    return <div style={{ color: colors.error, padding: spacing.md }}>{error}</div>
  }

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        gap: spacing.md,
      }}
    >
      <RankingCard
        title="Топ по заказам"
        items={data?.topByOrders ?? []}
        moneySuffix={moneySuffix}
        variant="orders"
      />
      <RankingCard
        title="Максимальный рост"
        items={data?.topGrowth ?? []}
        moneySuffix={moneySuffix}
        variant="growth"
      />
      <RankingCard
        title="Максимальное падение"
        items={data?.topDecline ?? []}
        moneySuffix={moneySuffix}
        variant="decline"
      />
    </div>
  )
}

function RankingCard({
  title,
  items,
  moneySuffix,
  variant,
}: {
  title: string
  items: DashboardRankingItem[]
  moneySuffix: string
  variant: RankingVariant
}) {
  const metricHeaders =
    variant === 'orders'
      ? (
          <>
            <th style={thRightStyle}>
              Заказы,
              <br />
              шт
            </th>
            <th style={thRightStyle}>
              Сумма,
              <br />
              {moneySuffix}
            </th>
          </>
        )
      : (
          <>
            <th style={thRightStyle}>
              {variant === 'growth' ? 'Рост,' : 'Падение,'}
              <br />
              %
            </th>
            <th style={thRightStyle}>
              Заказы,
              <br />
              шт
            </th>
          </>
        )

  return (
    <div
      style={{
        backgroundColor: colors.bgWhite,
        borderRadius: borderRadius.md,
        border: `1px solid ${colors.border}`,
        boxShadow: shadows.sm,
        padding: spacing.md,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div style={{ ...typography.h3, margin: 0, marginBottom: spacing.sm }}>{title}</div>

      {items.length === 0 ? (
        <div style={{ color: colors.textMuted, fontSize: 13 }}>Нет данных</div>
      ) : (
        <div style={{ overflowX: 'auto', flex: 1, minWidth: 0 }}>
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              tableLayout: 'fixed',
            }}
          >
            <colgroup>
              <col style={{ width: COL.rank }} />
              <col style={{ width: COL.article }} />
              <col style={{ width: COL.photo }} />
              <col />
              <col style={{ width: COL.metric }} />
              <col style={{ width: COL.metric }} />
            </colgroup>
            <thead>
              <tr>
                <th style={thStyle}>№</th>
                <th style={thStyle}>Артикул</th>
                <th style={thStyle}>Фото</th>
                <th style={thStyle}>Название</th>
                {metricHeaders}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <RankingTableRow
                  key={`${title}-${item.nmId}`}
                  item={item}
                  variant={variant}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function RankingTableRow({
  item,
  variant,
}: {
  item: DashboardRankingItem
  variant: RankingVariant
}) {
  const changeColor =
    item.changePercent == null
      ? colors.textMuted
      : variant === 'decline' || (item.changePercent ?? 0) < 0
        ? colors.error
        : colors.success

  return (
    <tr>
      <td style={{ ...tdStyle, textAlign: 'center', color: colors.textMuted, fontWeight: 600 }}>
        {item.rank}
      </td>
      <td style={tdStyle}>
        <Link
          to={`/analytics/article/${item.nmId}`}
          style={{
            color: colors.textPrimary,
            textDecoration: 'none',
            fontSize: 11,
            fontWeight: 500,
            lineHeight: 1.3,
          }}
          title={item.vendorCode ? `${item.vendorCode} · ${item.nmId}` : String(item.nmId)}
        >
          {item.nmId}
        </Link>
      </td>
      <td style={tdStyle}>
        {item.photoTm ? (
          <img
            src={item.photoTm}
            alt=""
            style={{ width: 28, height: 28, objectFit: 'cover', borderRadius: 4, display: 'block' }}
          />
        ) : (
          <div
            style={{
              width: 28,
              height: 28,
              borderRadius: 4,
              backgroundColor: colors.bgGrayLight,
            }}
          />
        )}
      </td>
      <td style={tdStyle}>
        <Link
          to={`/analytics/article/${item.nmId}`}
          style={{
            color: colors.textPrimary,
            fontWeight: 600,
            fontSize: 12,
            textDecoration: 'none',
            lineHeight: 1.3,
            display: 'block',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
          title={item.title ?? undefined}
        >
          {item.title || '—'}
        </Link>
      </td>
      {variant === 'orders' ? (
        <>
          <td style={{ ...tdMetricStyle, fontWeight: 600 }}>
            {(item.orders ?? 0).toLocaleString('ru-RU')}
          </td>
          <td style={{ ...tdMetricStyle, color: colors.textSecondary }}>
            {Number(item.ordersAmount ?? 0).toLocaleString('ru-RU', { maximumFractionDigits: 0 })}
          </td>
        </>
      ) : (
        <>
          <td style={{ ...tdMetricStyle, fontWeight: 600, color: changeColor }}>
            {item.changePercent == null ? 'н/д' : formatChangePercent(Number(item.changePercent))}
          </td>
          <td style={{ ...tdMetricStyle, fontWeight: 600 }}>
            {(item.orders ?? 0).toLocaleString('ru-RU')}
          </td>
        </>
      )}
    </tr>
  )
}

/** Фиксированные ширины слева/справа; «Название» забирает остаток ширины карточки. */
const COL = {
  rank: 28,
  article: 86,
  photo: 34,
  metric: 64,
} as const

const thStyle: CSSProperties = {
  fontSize: 10,
  fontWeight: 600,
  color: colors.textSecondary,
  textAlign: 'left',
  padding: '5px 4px',
  borderBottom: `1px solid ${colors.borderHeader}`,
  whiteSpace: 'nowrap',
}

const thRightStyle: CSSProperties = {
  ...thStyle,
  textAlign: 'right',
  whiteSpace: 'normal',
  lineHeight: 1.2,
}

const tdStyle: CSSProperties = {
  fontSize: 11,
  padding: '5px 4px',
  borderBottom: `1px solid ${colors.borderLight}`,
  verticalAlign: 'middle',
  lineHeight: 1.3,
}

const tdMetricStyle: CSSProperties = {
  ...tdStyle,
  textAlign: 'right',
  whiteSpace: 'nowrap',
  fontVariantNumeric: 'tabular-nums',
}
