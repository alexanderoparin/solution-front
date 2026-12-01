import type { CSSProperties } from 'react'
import { Spin } from 'antd'
import { Link } from 'react-router-dom'
import type { DashboardRankingItem, DashboardRankingsResponse } from '../../types/analytics'
import { colors, shadows, spacing } from '../../styles/analytics'

interface DashboardRankingsBlockProps {
  data: DashboardRankingsResponse | undefined
  loading: boolean
  error: string | null
  moneySuffix?: string
}

type RankingVariant = 'orders' | 'growth' | 'decline'

const GOOD = '#16A34A'
const GOOD_BG = '#DCFCE7'
const BAD = '#DC2626'
const BAD_BG = '#FEE2E2'
const SUM_BG = '#ECFDF3'
const HEADER_LINE = '#ECEEF5'
const ROW_LINE = '#F3F4F8'

/**
 * Три карточки топ-5 по макету дашбордов.
 */
export default function DashboardRankingsBlock({
  data,
  loading,
  error,
  moneySuffix = '₽',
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
    <div className="dashboard-rankings-grid">
      <RankingCard
        title="Топ товаров по заказам"
        items={data?.topByOrders ?? []}
        moneySuffix={moneySuffix}
        variant="orders"
      />
      <RankingCard
        title="Товары с наибольшим ростом заказов"
        items={data?.topGrowth ?? []}
        moneySuffix={moneySuffix}
        variant="growth"
      />
      <RankingCard
        title="Товары с наибольшим падением заказов"
        items={data?.topDecline ?? []}
        moneySuffix={moneySuffix}
        variant="decline"
      />
      <style>{`
        .dashboard-rankings-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 1280px) {
          .dashboard-rankings-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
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
            <th style={thCenterStyle}>Заказы, шт</th>
            <th style={thCenterStyle}>Сумма заказов, {moneySuffix}</th>
          </>
        )
      : (
          <>
            <th style={thCenterStyle}>{variant === 'growth' ? 'Рост, %' : 'Падение, %'}</th>
            <th style={thCenterStyle}>Заказы, шт</th>
          </>
        )

  return (
    <div
      style={{
        backgroundColor: '#FFFFFF',
        borderRadius: 12,
        border: `1px solid ${colors.border}`,
        boxShadow: shadows.sm,
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        minWidth: 0,
      }}
    >
      <h3
        style={{
          margin: 0,
          marginBottom: 12,
          fontSize: 14,
          fontWeight: 700,
          color: '#141625',
        }}
      >
        {title}
      </h3>

      {items.length === 0 ? (
        <div style={{ color: '#9CA0B3', fontSize: 13 }}>Нет данных</div>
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
                <th style={thCenterStyle}>#</th>
                <th style={thCenterStyle}>Артикул</th>
                <th style={thCenterStyle} />
                <th style={thLeftStyle}>Название товара</th>
                {metricHeaders}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <RankingTableRow
                  key={`${variant}-${item.nmId}`}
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
  const changePct = item.changePercent == null ? null : Number(item.changePercent)

  return (
    <tr>
      <td style={{ ...tdCenterStyle, color: '#5B6075', fontWeight: 600 }}>{item.rank}</td>
      <td style={tdCenterStyle}>
        <Link
          to={`/analytics/article/${item.nmId}`}
          style={{
            color: '#141625',
            textDecoration: 'none',
            fontSize: 12,
            fontWeight: 500,
            fontVariantNumeric: 'tabular-nums',
          }}
          title={item.vendorCode ? `${item.vendorCode} · ${item.nmId}` : String(item.nmId)}
        >
          {item.nmId}
        </Link>
      </td>
      <td style={tdCenterStyle}>
        {item.photoTm ? (
          <img
            src={item.photoTm}
            alt=""
            style={{
              width: 22,
              height: 26,
              objectFit: 'cover',
              borderRadius: 4,
              display: 'block',
              margin: '0 auto',
            }}
          />
        ) : (
          <div
            style={{
              width: 22,
              height: 26,
              borderRadius: 4,
              margin: '0 auto',
              backgroundColor: '#F7F7FB',
              color: '#9CA0B3',
              display: 'grid',
              placeItems: 'center',
              fontSize: 10,
              fontWeight: 700,
            }}
          >
            {(item.title || '?').charAt(0)}
          </div>
        )}
      </td>
      <td style={tdLeftStyle}>
        <Link
          to={`/analytics/article/${item.nmId}`}
          style={{
            color: '#141625',
            fontWeight: 500,
            fontSize: 12,
            textDecoration: 'none',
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
          <td style={tdCenterStyle}>
            {(item.orders ?? 0).toLocaleString('ru-RU')}
          </td>
          <td style={{ ...tdCenterStyle, backgroundColor: SUM_BG, fontWeight: 600 }}>
            {Number(item.ordersAmount ?? 0).toLocaleString('ru-RU', { maximumFractionDigits: 0 })}
          </td>
        </>
      ) : (
        <>
          <td
            style={{
              ...tdCenterStyle,
              fontWeight: 600,
              color: variant === 'decline' ? BAD : GOOD,
              backgroundColor: variant === 'decline' ? BAD_BG : GOOD_BG,
            }}
          >
            {changePct == null ? 'н/д' : formatPct1(changePct)}
          </td>
          <td style={tdCenterStyle}>
            {(item.orders ?? 0).toLocaleString('ru-RU')}
          </td>
        </>
      )}
    </tr>
  )
}

/** Процент с 1 знаком: +30.0% / -12.5%. */
function formatPct1(value: number): string {
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(1)}%`
}

const COL = {
  rank: 28,
  article: 78,
  photo: 34,
  metric: 88,
} as const

const thBase: CSSProperties = {
  fontWeight: 500,
  color: '#9CA0B3',
  fontSize: 11.5,
  padding: 6,
  borderBottom: `1px solid ${HEADER_LINE}`,
  whiteSpace: 'nowrap',
}

const thCenterStyle: CSSProperties = {
  ...thBase,
  textAlign: 'center',
}

const thLeftStyle: CSSProperties = {
  ...thBase,
  textAlign: 'left',
}

const tdBase: CSSProperties = {
  fontSize: 12,
  padding: 6,
  borderBottom: `1px solid ${ROW_LINE}`,
  verticalAlign: 'middle',
  whiteSpace: 'nowrap',
  fontVariantNumeric: 'tabular-nums',
}

const tdCenterStyle: CSSProperties = {
  ...tdBase,
  textAlign: 'center',
}

const tdLeftStyle: CSSProperties = {
  ...tdBase,
  textAlign: 'left',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  maxWidth: 0,
}
