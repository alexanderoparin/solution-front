import { useMemo, useState, type CSSProperties } from 'react'
import { Segmented, Spin } from 'antd'
import { Link } from 'react-router-dom'
import type { DashboardRankingItem, DashboardRankingsResponse, Period } from '../../types/analytics'
import { colors, shadows, spacing } from '../../styles/analytics'

interface DashboardRankingsBlockProps {
  data: DashboardRankingsResponse | undefined
  loading: boolean
  error: string | null
  moneySuffix?: string
  /** Периоды дашборда: подписи «за период N» / «период N к периоду M». */
  periods?: Period[]
}

type RankingVariant = 'orders' | 'growth' | 'decline'

/** Режим сортировки для роста/падения. */
type ChangeSortMode = 'percent' | 'orders'

const GOOD = '#16A34A'
const GOOD_BG = '#DCFCE7'
const BAD = '#DC2626'
const BAD_BG = '#FEE2E2'
const SUM_BG = '#ECFDF3'
const HEADER_LINE = '#ECEEF5'
const ROW_LINE = '#F3F4F8'

/** Видимая высота таблицы: шапка + 5 строк, остальное — скролл. */
const VISIBLE_ROWS = 5
const ROW_HEIGHT_PX = 40
const HEADER_HEIGHT_PX = 32

/**
 * Три карточки рейтингов по макету дашбордов (полный список, скролл на 5 строк).
 */
export default function DashboardRankingsBlock({
  data,
  loading,
  error,
  moneySuffix = '₽',
  periods = [],
}: DashboardRankingsBlockProps) {
  const sortedPeriods = useMemo(
    () => [...periods].sort((a, b) => a.dateFrom.localeCompare(b.dateFrom) || a.id - b.id),
    [periods],
  )
  const lastPeriod = sortedPeriods.length > 0 ? sortedPeriods[sortedPeriods.length - 1] : null
  const prevPeriod = sortedPeriods.length >= 2 ? sortedPeriods[sortedPeriods.length - 2] : null

  /** Топ по заказам — за последний период. */
  const ordersSubtitle =
    lastPeriod != null ? `За период ${lastPeriod.id}` : null
  /** Рост/падение — последний к предыдущему (как на бэке). */
  const changeSubtitle =
    lastPeriod != null && prevPeriod != null
      ? `Период ${lastPeriod.id} к периоду ${prevPeriod.id}`
      : lastPeriod != null
        ? `За период ${lastPeriod.id}`
        : null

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
        subtitle={ordersSubtitle}
        items={data?.topByOrders ?? []}
        moneySuffix={moneySuffix}
        variant="orders"
      />
      <RankingCard
        title="Товары с наибольшим ростом заказов"
        subtitle={changeSubtitle}
        items={data?.topGrowth ?? []}
        moneySuffix={moneySuffix}
        variant="growth"
      />
      <RankingCard
        title="Товары с наибольшим падением заказов"
        subtitle={changeSubtitle}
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
        .dashboard-rankings-sort .ant-segmented {
          background: #F3F4F8;
          padding: 2px;
          border-radius: 8px;
        }
        .dashboard-rankings-sort .ant-segmented-item {
          border-radius: 6px;
          min-height: 24px;
          line-height: 22px;
          font-size: 12px;
          font-weight: 600;
        }
      `}</style>
    </div>
  )
}

function RankingCard({
  title,
  subtitle,
  items,
  moneySuffix,
  variant,
}: {
  title: string
  subtitle: string | null
  items: DashboardRankingItem[]
  moneySuffix: string
  variant: RankingVariant
}) {
  const [sortMode, setSortMode] = useState<ChangeSortMode>('percent')
  const showSortToggle = variant === 'growth' || variant === 'decline'

  const displayItems = useMemo(() => {
    if (!showSortToggle) {
      return items
    }
    return sortChangeItems(items, variant, sortMode)
  }, [items, showSortToggle, variant, sortMode])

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
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 12,
          minWidth: 0,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h3
            style={{
              margin: 0,
              fontSize: 14,
              fontWeight: 700,
              color: '#141625',
            }}
          >
            {title}
          </h3>
          {subtitle ? (
            <div
              style={{
                marginTop: 4,
                fontSize: 12,
                fontWeight: 500,
                color: '#9CA0B3',
                lineHeight: 1.3,
              }}
            >
              {subtitle}
            </div>
          ) : null}
        </div>
        {showSortToggle ? (
          <div className="dashboard-rankings-sort" style={{ flexShrink: 0 }}>
            <Segmented
              size="small"
              value={sortMode}
              onChange={(value) => setSortMode(value as ChangeSortMode)}
              options={[
                { label: 'шт', value: 'orders' },
                { label: '%', value: 'percent' },
              ]}
            />
          </div>
        ) : null}
      </div>

      {displayItems.length === 0 ? (
        <div style={{ color: '#9CA0B3', fontSize: 13 }}>Нет данных</div>
      ) : (
        <div
          style={{
            /* Только вертикальный скролл: горизонтальная полоса появлялась
               из‑за вертикального скроллбара + nowrap в шапке «Сумма заказов». */
            overflowX: 'hidden',
            overflowY: displayItems.length > VISIBLE_ROWS ? 'auto' : 'hidden',
            flex: 1,
            minWidth: 0,
            maxHeight: HEADER_HEIGHT_PX + VISIBLE_ROWS * ROW_HEIGHT_PX,
          }}
        >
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
              <col style={{ width: variant === 'orders' ? COL.metricOrders : COL.metric }} />
              <col style={{ width: variant === 'orders' ? COL.metricSum : COL.metric }} />
            </colgroup>
            <thead>
              <tr>
                <th style={stickyThCenterStyle}>#</th>
                <th style={stickyThCenterStyle}>Артикул</th>
                <th style={stickyThCenterStyle} />
                <th style={stickyThLeftStyle}>Название товара</th>
                {variant === 'orders' ? (
                  <>
                    <th style={stickyThCenterWrapStyle}>Заказы, шт</th>
                    <th style={stickyThCenterWrapStyle}>Сумма, {moneySuffix}</th>
                  </>
                ) : (
                  <>
                    <th style={stickyThCenterStyle}>
                      {variant === 'growth' ? 'Рост' : 'Падение'}, {sortMode === 'percent' ? '%' : 'шт'}
                    </th>
                    <th style={stickyThCenterStyle}>
                      {sortMode === 'percent' ? 'Изм., шт' : '%'}
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {displayItems.map((item) => (
                <RankingTableRow
                  key={`${variant}-${item.nmId}`}
                  item={item}
                  variant={variant}
                  sortMode={sortMode}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/**
 * Пересортировка роста/падения по % или по абсолютному изменению (шт.) с перенумерацией ранга.
 */
function sortChangeItems(
  items: DashboardRankingItem[],
  variant: 'growth' | 'decline',
  sortMode: ChangeSortMode,
): DashboardRankingItem[] {
  const sorted = [...items].sort((a, b) => {
    if (sortMode === 'percent') {
      const ap = Number(a.changePercent ?? 0)
      const bp = Number(b.changePercent ?? 0)
      return variant === 'growth' ? bp - ap : ap - bp
    }
    const ao = a.changeOrders ?? 0
    const bo = b.changeOrders ?? 0
    return variant === 'growth' ? bo - ao : ao - bo
  })
  return sorted.map((item, index) => ({ ...item, rank: index + 1 }))
}

function RankingTableRow({
  item,
  variant,
  sortMode,
}: {
  item: DashboardRankingItem
  variant: RankingVariant
  sortMode: ChangeSortMode
}) {
  const changePct = item.changePercent == null ? null : Number(item.changePercent)
  const changeOrders = item.changeOrders

  return (
    <tr style={{ height: ROW_HEIGHT_PX }}>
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
          <ChangeMetricCell
            variant={variant}
            highlighted
            text={
              sortMode === 'percent'
                ? changePct == null
                  ? 'н/д'
                  : formatPct1(changePct)
                : formatOrdersDelta(changeOrders)
            }
          />
          <td style={tdCenterStyle}>
            {sortMode === 'percent'
              ? formatOrdersDelta(changeOrders)
              : changePct == null
                ? 'н/д'
                : formatPct1(changePct)}
          </td>
        </>
      )}
    </tr>
  )
}

function ChangeMetricCell({
  variant,
  highlighted,
  text,
}: {
  variant: 'growth' | 'decline'
  highlighted: boolean
  text: string
}) {
  return (
    <td
      style={{
        ...tdCenterStyle,
        fontWeight: 600,
        color: highlighted ? (variant === 'decline' ? BAD : GOOD) : '#141625',
        backgroundColor: highlighted ? (variant === 'decline' ? BAD_BG : GOOD_BG) : undefined,
      }}
    >
      {text}
    </td>
  )
}

/** Процент с 1 знаком: +30.0% / -12.5%. */
function formatPct1(value: number): string {
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(1)}%`
}

/** Абсолютное изменение заказов: +12 / -5 / 0. */
function formatOrdersDelta(value: number | null | undefined): string {
  if (value == null) {
    return 'н/д'
  }
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toLocaleString('ru-RU')}`
}

const COL = {
  rank: 28,
  article: 72,
  photo: 34,
  metric: 88,
  metricOrders: 72,
  metricSum: 84,
} as const

const thBase: CSSProperties = {
  fontWeight: 500,
  color: '#9CA0B3',
  fontSize: 11.5,
  padding: '6px 4px',
  borderBottom: `1px solid ${HEADER_LINE}`,
  whiteSpace: 'nowrap',
  backgroundColor: '#FFFFFF',
  height: HEADER_HEIGHT_PX,
  boxSizing: 'border-box',
}

const stickyTh: CSSProperties = {
  position: 'sticky',
  top: 0,
  zIndex: 1,
}

const stickyThCenterStyle: CSSProperties = {
  ...thBase,
  ...stickyTh,
  textAlign: 'center',
}

const stickyThCenterWrapStyle: CSSProperties = {
  ...stickyThCenterStyle,
  whiteSpace: 'normal',
  lineHeight: 1.15,
  overflow: 'hidden',
}

const stickyThLeftStyle: CSSProperties = {
  ...thBase,
  ...stickyTh,
  textAlign: 'left',
}

const tdBase: CSSProperties = {
  fontSize: 12,
  padding: '6px 4px',
  borderBottom: `1px solid ${ROW_LINE}`,
  verticalAlign: 'middle',
  whiteSpace: 'nowrap',
  fontVariantNumeric: 'tabular-nums',
  height: ROW_HEIGHT_PX,
  boxSizing: 'border-box',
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
