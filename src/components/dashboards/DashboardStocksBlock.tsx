import { useMemo, type CSSProperties } from 'react'
import { Select, Spin } from 'antd'
import { AppstoreOutlined } from '@ant-design/icons'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import dayjs from 'dayjs'
import type { ArticleSummary, DashboardFulfillment, DashboardStocksResponse } from '../../types/analytics'
import { colors, shadows, spacing } from '../../styles/analytics'
import {
  compareSizes,
  sizeColor,
  STOCK_FBO_COLOR,
  STOCK_FBS_COLOR,
} from './dashboardConstants'

type ArticleSelectOption = {
  value: string
  label: string
  title?: string
  vendorCode?: string | null
  photoUrl?: string | null
  isAll?: boolean
}

interface DashboardStocksBlockProps {
  /** Общие остатки кабинета (кольцо FBO/FBS + «Обновлено»). */
  overview: DashboardStocksResponse | undefined
  /** Остатки по размерам (столбцы и список — один набор). */
  sizeData: DashboardStocksResponse | undefined
  loading: boolean
  error: string | null
  nmId: number | null
  fulfillment: DashboardFulfillment
  onNmIdChange: (nmId: number | null) => void
  onFulfillmentChange: (value: DashboardFulfillment) => void
  moneySuffix?: string
}

const CARD_STYLE: CSSProperties = {
  minWidth: 0,
  backgroundColor: '#FFFFFF',
  borderRadius: 12,
  border: `1px solid ${colors.border}`,
  boxShadow: shadows.sm,
  padding: 16,
  display: 'flex',
  flexDirection: 'column',
}

const MODE_OPTIONS: { value: DashboardFulfillment; label: string }[] = [
  { value: 'ALL', label: 'Все остатки' },
  { value: 'FBO', label: 'FBO' },
  { value: 'FBS', label: 'FBS' },
]

const DONUT_SIZE = 200
const DONUT_RADIUS = 78
const DONUT_STROKE = 30
const DONUT_GAP = 3
const BAR_MAX_WIDTH = 56
const SIZE_BODY_HEIGHT = 200

/**
 * Три отдельные карточки остатков в ряд (макет дашбордов).
 */
export default function DashboardStocksBlock({
  overview,
  sizeData,
  loading,
  error,
  nmId,
  fulfillment,
  onNmIdChange,
  onFulfillmentChange,
  moneySuffix = '₽',
}: DashboardStocksBlockProps) {
  const sizeRows = useMemo(() => {
    const rows = [...(sizeData?.bySize ?? [])].sort((a, b) => compareSizes(a.size, b.size))
    return rows.map((row) => {
      const fbo = fulfillment === 'FBS' ? 0 : row.fbo
      const fbs = fulfillment === 'FBO' ? 0 : row.fbs
      return {
        size: row.size,
        fbo,
        fbs,
        total: fbo + fbs,
      }
    })
  }, [sizeData?.bySize, fulfillment])

  const showFbo = fulfillment === 'ALL' || fulfillment === 'FBO'
  const showFbs = fulfillment === 'ALL' || fulfillment === 'FBS'

  const articleOptions = useMemo((): ArticleSelectOption[] => {
    const articles: ArticleSummary[] = overview?.articles ?? sizeData?.articles ?? []
    return [
      {
        value: 'all',
        label: 'Все артикулы',
        title: 'Все артикулы',
        isAll: true,
      },
      ...articles.map((a) => ({
        value: String(a.nmId),
        label: [a.title, a.vendorCode, String(a.nmId)].filter(Boolean).join(' '),
        title: a.title || 'Без названия',
        vendorCode: a.vendorCode,
        photoUrl: a.photoTm ?? a.photoC246x328 ?? null,
        isAll: false,
      })),
    ]
  }, [overview?.articles, sizeData?.articles])

  const selectedArticle = useMemo(() => {
    if (nmId == null) return null
    const articles = overview?.articles ?? sizeData?.articles ?? []
    return articles.find((a) => a.nmId === nmId) ?? null
  }, [overview?.articles, sizeData?.articles, nmId])

  const fbo = overview?.fbo ?? 0
  const fbs = overview?.fbs ?? 0
  const total = fbo + fbs
  const fboPct = total > 0 ? (fbo / total) * 100 : 0
  const fbsPct = total > 0 ? (fbs / total) * 100 : 0
  const stockValueRub = overview?.stockValueRub ?? null
  const updatedAt = overview?.updatedAt ?? sizeData?.updatedAt ?? null

  /** Ширина области графика: при многих размерах (обувь) — горизонтальный скролл. */
  const chartMinWidth = Math.max(sizeRows.length * 72, 320)

  if (loading) {
    return (
      <div style={{ ...CARD_STYLE, height: 280, alignItems: 'center', justifyContent: 'center' }}>
        <Spin />
      </div>
    )
  }

  if (error) {
    return <div style={{ ...CARD_STYLE, color: colors.error }}>{error}</div>
  }

  if (!overview && !sizeData) {
    return (
      <div style={{ ...CARD_STYLE, color: colors.textMuted }}>
        Нет остатков по выбранным фильтрам
      </div>
    )
  }

  return (
    <div>
      <div className="dashboard-stocks-grid">
        {/* 1. Кольцо */}
        <section style={CARD_STYLE}>
          <div style={cardHeadStyle}>
            <h3 style={cardTitleStyle}>Остатки FBO / FBS</h3>
          </div>
          <div className="dashboard-stocks-donut-row">
            <StockDonut fbo={fbo} fbs={fbs} total={total} />
            <div className="dashboard-stocks-donut-side">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
                <DonutLegendRow color={STOCK_FBO_COLOR} label="FBO" percent={fboPct} amount={fbo} />
                <DonutLegendRow color={STOCK_FBS_COLOR} label="FBS" percent={fbsPct} amount={fbs} />
              </div>
              <div className="dashboard-stocks-value-box">
                <div className="dashboard-stocks-value-label">
                  Сумма остатков
                  <br />
                  на складах, {moneySuffix}
                </div>
                <div className="dashboard-stocks-value-num">
                  {stockValueRub == null
                    ? '—'
                    : Number(stockValueRub).toLocaleString('ru-RU', { maximumFractionDigits: 0 })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Столбцы */}
        <section style={CARD_STYLE}>
          <div style={{ ...cardHeadStyle, rowGap: 8 }}>
            <h3 style={cardTitleStyle}>Остатки по размерам</h3>
            <Select
              value={nmId == null ? 'all' : String(nmId)}
              onChange={(v) => onNmIdChange(v === 'all' ? null : Number(v))}
              options={articleOptions}
              style={{ minWidth: 150, maxWidth: 220 }}
              showSearch
              optionFilterProp="label"
              listHeight={360}
              popupMatchSelectWidth={320}
              optionRender={(option) => renderArticleOption(option.data as ArticleSelectOption)}
              labelRender={(props) => renderArticleLabel(props.value, selectedArticle)}
            />
            <div style={segStyle}>
              {MODE_OPTIONS.map((option) => {
                const active = fulfillment === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => onFulfillmentChange(option.value)}
                    style={{
                      padding: '4px 14px',
                      borderRadius: 6,
                      border: active ? '1px solid #C4B5FD' : '1px solid transparent',
                      backgroundColor: active ? '#EDE9FE' : 'transparent',
                      color: active ? '#3B1C8C' : '#5B6075',
                      fontWeight: active ? 600 : 500,
                      fontSize: 12,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {option.label}
                  </button>
                )
              })}
            </div>
          </div>

          {sizeRows.length === 0 ? (
            <div style={{ color: colors.textMuted, padding: spacing.md }}>Нет размеров</div>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                height: SIZE_BODY_HEIGHT,
                minHeight: SIZE_BODY_HEIGHT,
              }}
            >
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: '100%',
                  overflowX: 'auto',
                  overflowY: 'hidden',
                }}
              >
                <div style={{ width: '100%', minWidth: chartMinWidth, height: '100%' }}>
                  <ResponsiveContainer>
                    <BarChart
                      data={sizeRows}
                      margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                      barCategoryGap="28%"
                    >
                      <CartesianGrid vertical={false} stroke="#EEF0F5" />
                      <XAxis
                        dataKey="size"
                        tick={{ fontSize: 12, fill: '#141625' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#5B6075' }}
                        width={40}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v: number) =>
                          v >= 1000 ? `${Math.round(v / 1000)}K` : String(v)
                        }
                      />
                      <Tooltip
                        formatter={(value: number | string, name: string) => [
                          `${Number(value).toLocaleString('ru-RU')} шт.`,
                          name,
                        ]}
                        labelFormatter={(label) => `Размер ${label}`}
                      />
                      {showFbo && (
                        <Bar
                          dataKey="fbo"
                          name="FBO"
                          stackId="stock"
                          fill={STOCK_FBO_COLOR}
                          maxBarSize={BAR_MAX_WIDTH}
                          radius={showFbs ? [0, 0, 0, 0] : [4, 4, 0, 0]}
                          isAnimationActive={false}
                        />
                      )}
                      {showFbs && (
                        <Bar
                          dataKey="fbs"
                          name="FBS"
                          stackId="stock"
                          fill={STOCK_FBS_COLOR}
                          maxBarSize={BAR_MAX_WIDTH}
                          radius={[4, 4, 0, 0]}
                          isAnimationActive={false}
                        />
                      )}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  flexShrink: 0,
                  color: '#5B6075',
                  fontSize: 12,
                }}
              >
                {showFbo && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <i
                      style={{
                        width: 16,
                        height: 9,
                        borderRadius: 3,
                        backgroundColor: STOCK_FBO_COLOR,
                        display: 'inline-block',
                      }}
                    />
                    FBO
                  </span>
                )}
                {showFbs && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <i
                      style={{
                        width: 16,
                        height: 9,
                        borderRadius: 3,
                        backgroundColor: STOCK_FBS_COLOR,
                        display: 'inline-block',
                      }}
                    />
                    FBS
                  </span>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 3. Список */}
        <section style={CARD_STYLE}>
          <div style={cardHeadStyle}>
            <h3 style={{ ...cardTitleStyle, whiteSpace: 'normal' }}>
              Распределение остатков по размерам
            </h3>
          </div>
          <div
            style={{
              flex: 1,
              minHeight: SIZE_BODY_HEIGHT,
              maxHeight: SIZE_BODY_HEIGHT,
              overflowY: 'auto',
            }}
          >
            {sizeRows.length === 0 ? (
              <div style={{ color: colors.textMuted, padding: 8 }}>Нет размеров</div>
            ) : (
              sizeRows.map((row, index) => (
                <div
                  key={row.size}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '5px 8px',
                    borderRadius: 6,
                    backgroundColor: index % 2 === 0 ? '#F7F7FB' : 'transparent',
                    fontSize: 13,
                    color: '#141625',
                  }}
                >
                  <i
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: '50%',
                      backgroundColor: sizeColor(row.size),
                      display: 'inline-block',
                      flexShrink: 0,
                    }}
                  />
                  <span>{row.size}</span>
                  <span style={{ marginLeft: 'auto', color: '#5B6075', whiteSpace: 'nowrap' }}>
                    {row.total.toLocaleString('ru-RU')} шт.
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <div style={{ marginTop: 10, fontSize: 12, color: '#9CA0B3' }}>
        Обновлено: {updatedAt ? dayjs(updatedAt).format('DD.MM.YYYY HH:mm') : '—'}
      </div>

      <style>{`
        .dashboard-stocks-grid {
          display: grid;
          /* Первый блок: донут + легенда + сумма; без лишнего воздуха справа у серой плашки. */
          grid-template-columns: 360px minmax(0, 1fr) minmax(200px, 280px);
          gap: 12px;
          align-items: stretch;
        }
        .dashboard-stocks-donut-row {
          display: flex;
          align-items: center;
          flex-wrap: nowrap;
          gap: 14px;
          flex: 1;
          min-width: 0;
        }
        .dashboard-stocks-donut-side {
          display: flex;
          flex-direction: column;
          justify-content: center;
          gap: 12px;
          flex: 1 1 auto;
          min-width: 0;
        }
        .dashboard-stocks-value-box {
          padding: 8px 10px;
          border-radius: 8px;
          background: #F7F7FB;
          box-sizing: border-box;
          width: 100%;
        }
        .dashboard-stocks-value-label {
          font-size: 11px;
          font-weight: 500;
          color: #5B6075;
          line-height: 1.25;
          margin-bottom: 4px;
        }
        .dashboard-stocks-value-num {
          font-size: 15px;
          font-weight: 700;
          color: #141625;
          line-height: 1.2;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
        }
        @media (max-width: 1280px) {
          .dashboard-stocks-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  )
}

const cardHeadStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  flexWrap: 'wrap',
  marginBottom: 12,
}

const cardTitleStyle: CSSProperties = {
  margin: 0,
  fontSize: 14,
  fontWeight: 700,
  color: '#141625',
  whiteSpace: 'nowrap',
}

const segStyle: CSSProperties = {
  display: 'inline-flex',
  border: `1px solid ${colors.border}`,
  borderRadius: 8,
  padding: 2,
  marginLeft: 'auto',
  backgroundColor: '#FFFFFF',
}

function StockDonut({
  fbo,
  fbs,
  total,
}: {
  fbo: number
  fbs: number
  total: number
}) {
  const circumference = 2 * Math.PI * DONUT_RADIUS
  const safeTotal = total > 0 ? total : 1
  const fboLen = total > 0 ? (circumference * fbo) / safeTotal - DONUT_GAP : 0
  const fbsLen = total > 0 ? (circumference * fbs) / safeTotal - DONUT_GAP : 0
  const cx = DONUT_SIZE / 2
  const cy = DONUT_SIZE / 2

  return (
    <svg
      width={DONUT_SIZE}
      height={DONUT_SIZE}
      viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
      role="img"
      aria-label={`FBO ${fbo}, FBS ${fbs}`}
      style={{ flexShrink: 0 }}
    >
      <g transform={`rotate(-90 ${cx} ${cy})`}>
        {total <= 0 ? (
          <circle
            cx={cx}
            cy={cy}
            r={DONUT_RADIUS}
            fill="none"
            stroke={colors.border}
            strokeWidth={DONUT_STROKE}
          />
        ) : (
          <>
            <circle
              cx={cx}
              cy={cy}
              r={DONUT_RADIUS}
              fill="none"
              stroke={STOCK_FBO_COLOR}
              strokeWidth={DONUT_STROKE}
              strokeDasharray={`${Math.max(fboLen, 0)} ${circumference}`}
            />
            <circle
              cx={cx}
              cy={cy}
              r={DONUT_RADIUS}
              fill="none"
              stroke={STOCK_FBS_COLOR}
              strokeWidth={DONUT_STROKE}
              strokeDasharray={`${Math.max(fbsLen, 0)} ${circumference}`}
              strokeDashoffset={-((circumference * fbo) / safeTotal)}
            />
          </>
        )}
      </g>
      <text x={cx} y={cy + 2} textAnchor="middle" fontSize={28} fontWeight={700} fill="#141625">
        {total.toLocaleString('ru-RU')}
      </text>
      <text x={cx} y={cy + 24} textAnchor="middle" fontSize={14} fontWeight={600} fill="#5B6075">
        шт.
      </text>
    </svg>
  )
}

function DonutLegendRow({
  color,
  label,
  percent,
  amount,
}: {
  color: string
  label: string
  percent: number
  amount: number
}) {
  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontWeight: 600,
          fontSize: 14,
          color: '#141625',
        }}
      >
        <i
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            backgroundColor: color,
            display: 'inline-block',
          }}
        />
        {label}{' '}
        <em style={{ fontStyle: 'normal', color: '#5B6075', fontWeight: 500 }}>
          {percent.toFixed(1)}%
        </em>
      </div>
      <div style={{ color: '#5B6075', margin: '3px 0 0 18px', whiteSpace: 'nowrap' }}>
        {amount.toLocaleString('ru-RU')} шт.
      </div>
    </div>
  )
}

function renderArticleOption(dataOpt: ArticleSelectOption) {
  if (dataOpt.isAll) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', padding: '4px 0' }}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 4,
            marginRight: 12,
            backgroundColor: '#EDE9FE',
            color: STOCK_FBO_COLOR,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            fontSize: 18,
          }}
        >
          <AppstoreOutlined />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, color: colors.textSecondary }}>Все</div>
          <div style={{ fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            Все артикулы
          </div>
        </div>
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', padding: '4px 0' }}>
      {dataOpt.photoUrl ? (
        <img
          src={dataOpt.photoUrl}
          alt=""
          style={{
            width: 40,
            height: 40,
            objectFit: 'cover',
            borderRadius: 4,
            marginRight: 12,
            flexShrink: 0,
          }}
        />
      ) : (
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 4,
            marginRight: 12,
            flexShrink: 0,
            backgroundColor: colors.bgGray,
          }}
        />
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, color: colors.textSecondary }}>{dataOpt.value}</div>
        <div
          style={{
            fontSize: 14,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
          title={dataOpt.title}
        >
          {dataOpt.title || '—'}
        </div>
      </div>
    </div>
  )
}

function renderArticleLabel(
  value: string | number | null | undefined,
  selectedArticle: ArticleSummary | null
) {
  if (value === 'all' || value == null) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <AppstoreOutlined style={{ color: STOCK_FBO_COLOR, flexShrink: 0 }} />
        <span>Все артикулы</span>
      </div>
    )
  }
  const photoUrl = selectedArticle?.photoTm ?? selectedArticle?.photoC246x328 ?? null
  const title = selectedArticle?.title || String(value)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      {photoUrl ? (
        <img
          src={photoUrl}
          alt=""
          style={{
            width: 22,
            height: 22,
            objectFit: 'cover',
            borderRadius: 4,
            flexShrink: 0,
          }}
        />
      ) : (
        <div
          style={{
            width: 22,
            height: 22,
            borderRadius: 4,
            flexShrink: 0,
            backgroundColor: colors.bgGray,
          }}
        />
      )}
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {value} · {title}
      </span>
    </div>
  )
}
