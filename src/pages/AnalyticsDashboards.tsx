import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useState, type ErrorInfo, type ReactNode } from 'react'
import { Button, Checkbox, Input, Popover, Tooltip, message } from 'antd'
import { FilterOutlined, SearchOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import 'dayjs/locale/ru'
import { useQueries, useQuery } from '@tanstack/react-query'
import { analyticsApi } from '../api/analytics'
import { cabinetsApi } from '../api/cabinets'
import {
  generateDefaultPeriods,
  sortAndRenumberPeriods,
  validatePeriods,
} from '../utils/periodGenerator'
import {
  analyticsSharedKeys,
  excludedNmIdsStorageKey,
  readSharedFilterToNone,
  readSharedOnlyInAdvertising,
  readSharedOnlyPriority,
  readSharedOnlyWithPhoto,
  readSharedSearch,
  writeSharedFilterToNone,
  writeSharedOnlyInAdvertising,
  writeSharedOnlyPriority,
  writeSharedOnlyWithPhoto,
  writeSharedSearch,
} from '../utils/analyticsSharedFilterStorage'
import type {
  ArticleSummary,
  DashboardDailyMetric,
  DashboardFulfillment,
  Period,
} from '../types/analytics'
import type { CabinetDto } from '../types/api'
import { colors, spacing, borderRadius } from '../styles/analytics'
import { useAuthStore } from '../store/authStore'
import Header from '../components/Header'
import Breadcrumbs from '../components/Breadcrumbs'
import { useWorkContextForAdmin } from '../hooks/useWorkContextForAdmin'
import { useStoredCabinet } from '../hooks/useStoredCabinet'
import { useCabinetCurrency } from '../hooks/useCabinetCurrency'
import { currencyLabel } from '../utils/money'
import DashboardPeriodCards from '../components/dashboards/DashboardPeriodCards'
import DashboardKpiCards from '../components/dashboards/DashboardKpiCards'
import DashboardDynamicsChart from '../components/dashboards/DashboardDynamicsChart'
import DashboardStocksBlock from '../components/dashboards/DashboardStocksBlock'
import DashboardRankingsBlock from '../components/dashboards/DashboardRankingsBlock'
import { MAX_DASHBOARD_PERIODS } from '../components/dashboards/dashboardConstants'
import ArticleSubjectBulkSelect from '../components/ArticleSubjectBulkSelect'

dayjs.locale('ru')

const PERIODS_STORAGE_KEY = 'analytics_dashboard_periods'

/**
 * Локальный перехват ошибки графика: страница не должна уходить в белый экран.
 */
class DashboardChartErrorBoundary extends Component<
  { children: ReactNode },
  { errorMessage: string | null }
> {
  state = { errorMessage: null as string | null }

  static getDerivedStateFromError(error: Error) {
    return { errorMessage: error?.message || 'Ошибка отрисовки графика' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('DashboardDynamicsChart crashed', error, info)
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <div style={{ color: colors.error, padding: spacing.md }}>
          Не удалось отрисовать динамику: {this.state.errorMessage}
        </div>
      )
    }
    return this.props.children
  }
}

/**
 * Страница «Аналитика → Дашборды» (только WB; для Ozon — заглушка).
 */
export default function AnalyticsDashboards() {
  const role = useAuthStore((state) => state.role)
  const isAdmin = role === 'ADMIN'
  const workContext = useWorkContextForAdmin(isAdmin)

  const selectedSellerId = isAdmin ? workContext.selectedSellerId : undefined

  const { data: myCabinets = [], isLoading: myCabinetsLoading } = useQuery({
    queryKey: ['cabinets'],
    queryFn: () => cabinetsApi.list(),
    enabled: !isAdmin,
  })

  const cabinets: CabinetDto[] = useMemo(() => {
    if (isAdmin) {
      return workContext.workContextOptions.map((o) => ({
        id: o.cabinetId,
        name: o.cabinetName,
        marketplaceType: o.marketplaceType,
        createdAt: '',
        updatedAt: '',
        lastDataUpdateAt: o.lastDataUpdateAt,
        lastDataUpdateRequestedAt: o.lastDataUpdateRequestedAt,
        apiKey: null,
      }))
    }
    return myCabinets
  }, [isAdmin, workContext.workContextOptions, myCabinets])

  const cabinetsLoading = isAdmin ? workContext.workContextLoading : myCabinetsLoading
  const { cabinetId: sellerCabinetId, setCabinetId: setSellerCabinetId } = useStoredCabinet(myCabinets)
  const selectedCabinetId = isAdmin ? workContext.selectedCabinetId : sellerCabinetId
  const cabinetCurrency = useCabinetCurrency(selectedCabinetId)
  const moneySuffix = currencyLabel(cabinetCurrency)

  const setSelectedCabinetId = useCallback(
    (id: number | null) => {
      if (isAdmin) {
        if (id != null) workContext.applyWorkContextCabinet(id)
      } else {
        setSellerCabinetId(id)
      }
    },
    [isAdmin, workContext.applyWorkContextCabinet, setSellerCabinetId]
  )

  const selectedCabinet = useMemo(
    () => (selectedCabinetId != null ? cabinets.find((c) => c.id === selectedCabinetId) : undefined),
    [cabinets, selectedCabinetId]
  )
  const isOzonCabinet = selectedCabinet?.marketplaceType === 'OZON'

  const [periods, setPeriods] = useState<Period[]>(() => {
    const saved = localStorage.getItem(PERIODS_STORAGE_KEY)
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as Period[]
        if (validatePeriods(parsed) && parsed.length <= MAX_DASHBOARD_PERIODS) {
          return sortAndRenumberPeriods(parsed.slice(0, MAX_DASHBOARD_PERIODS))
        }
      } catch {
        /* ignore */
      }
    }
    return generateDefaultPeriods().slice(0, MAX_DASHBOARD_PERIODS)
  })

  const [articleSearchText, setArticleSearchText] = useState('')
  const [onlyWithPhoto, setOnlyWithPhoto] = useState(true)
  const [onlyPriority, setOnlyPriority] = useState(false)
  const [onlyInAdvertising, setOnlyInAdvertising] = useState(false)
  const [excludedNmIds, setExcludedNmIds] = useState<Set<number>>(new Set())
  const [originalArticles, setOriginalArticles] = useState<ArticleSummary[]>([])
  const [articleCatalogLoading, setArticleCatalogLoading] = useState(true)
  const [dailyMetrics, setDailyMetrics] = useState<DashboardDailyMetric[]>(['orders', 'costs'])
  const [stockNmId, setStockNmId] = useState<number | null>(null)
  const [fulfillment, setFulfillment] = useState<DashboardFulfillment>('ALL')

  useEffect(() => {
    localStorage.setItem(PERIODS_STORAGE_KEY, JSON.stringify(periods))
  }, [periods])

  useLayoutEffect(() => {
    if (selectedCabinetId == null) return
    setArticleSearchText(readSharedSearch(selectedCabinetId))
    setOnlyWithPhoto(readSharedOnlyWithPhoto(selectedCabinetId))
    setOnlyPriority(readSharedOnlyPriority(selectedCabinetId))
    setOnlyInAdvertising(readSharedOnlyInAdvertising(selectedCabinetId))
  }, [selectedCabinetId])

  useEffect(() => {
    if (selectedCabinetId == null) return
    writeSharedSearch(selectedCabinetId, articleSearchText)
  }, [selectedCabinetId, articleSearchText])

  useEffect(() => {
    if (selectedCabinetId == null) return
    writeSharedOnlyWithPhoto(selectedCabinetId, onlyWithPhoto)
  }, [selectedCabinetId, onlyWithPhoto])

  useEffect(() => {
    if (selectedCabinetId == null) return
    writeSharedOnlyPriority(selectedCabinetId, onlyPriority)
  }, [selectedCabinetId, onlyPriority])

  useEffect(() => {
    if (selectedCabinetId == null) return
    writeSharedOnlyInAdvertising(selectedCabinetId, onlyInAdvertising)
  }, [selectedCabinetId, onlyInAdvertising])

  const loadArticles = useCallback(async () => {
    if (isAdmin && selectedSellerId === undefined) return
    setArticleCatalogLoading(true)
    try {
      const list = await analyticsApi.getArticleList(
        selectedSellerId ?? undefined,
        selectedCabinetId ?? undefined,
        onlyWithPhoto,
        onlyPriority,
        onlyInAdvertising
      )
      setOriginalArticles(list ?? [])
    } catch (err) {
      console.error(err)
      setOriginalArticles([])
      message.error('Не удалось загрузить список артикулов')
    } finally {
      setArticleCatalogLoading(false)
    }
  }, [selectedSellerId, selectedCabinetId, onlyWithPhoto, onlyPriority, onlyInAdvertising, isAdmin])

  useEffect(() => {
    if (isAdmin) {
      if (selectedSellerId === undefined) return
      const exKey = excludedNmIdsStorageKey(selectedCabinetId, selectedSellerId)
      if (exKey) {
        const saved = localStorage.getItem(exKey)
        if (saved) {
          try {
            setExcludedNmIds(new Set(JSON.parse(saved) as number[]))
          } catch {
            setExcludedNmIds(new Set())
          }
        } else {
          setExcludedNmIds(new Set())
        }
      } else {
        setExcludedNmIds(new Set())
      }
      setOriginalArticles([])
      void loadArticles()
      return
    }
    void loadArticles()
  }, [isAdmin, selectedSellerId, selectedCabinetId, onlyWithPhoto, onlyPriority, onlyInAdvertising, loadArticles])

  useEffect(() => {
    if (selectedCabinetId == null || originalArticles.length === 0) return
    const exKey = excludedNmIdsStorageKey(selectedCabinetId, selectedSellerId)
    const cabinetExcludedRaw = exKey ? localStorage.getItem(exKey) : null
    const cabinetExcludedEmpty =
      cabinetExcludedRaw == null || cabinetExcludedRaw === '' || cabinetExcludedRaw === '[]'

    if (readSharedFilterToNone(selectedCabinetId)) {
      if (cabinetExcludedEmpty) {
        writeSharedFilterToNone(selectedCabinetId, false)
        setExcludedNmIds(new Set())
        return
      }
      setExcludedNmIds(new Set(originalArticles.map((a) => a.nmId)))
      return
    }
    try {
      const raw = localStorage.getItem(analyticsSharedKeys.selectedNmIds(selectedCabinetId))
      if (raw == null) {
        setExcludedNmIds(new Set())
        return
      }
      const included = JSON.parse(raw) as number[]
      if (!Array.isArray(included) || included.length === 0) {
        setExcludedNmIds(new Set())
        return
      }
      const articleIdSet = new Set(originalArticles.map((a) => a.nmId))
      if (!included.some((id) => articleIdSet.has(id))) {
        setExcludedNmIds(new Set())
        return
      }
      setExcludedNmIds(
        new Set(originalArticles.filter((a) => !included.includes(a.nmId)).map((a) => a.nmId))
      )
    } catch {
      setExcludedNmIds(new Set())
    }
  }, [selectedCabinetId, originalArticles, selectedSellerId])

  useEffect(() => {
    const exKey = excludedNmIdsStorageKey(selectedCabinetId, selectedSellerId)
    if (exKey) {
      try {
        localStorage.setItem(exKey, JSON.stringify(Array.from(excludedNmIds)))
      } catch {
        /* ignore */
      }
    }
    if (selectedCabinetId != null && originalArticles.length > 0) {
      const allExcluded = excludedNmIds.size === originalArticles.length
      writeSharedFilterToNone(selectedCabinetId, allExcluded)
      try {
        const included = originalArticles.filter((a) => !excludedNmIds.has(a.nmId)).map((a) => a.nmId)
        localStorage.setItem(analyticsSharedKeys.selectedNmIds(selectedCabinetId), JSON.stringify(included))
      } catch {
        /* ignore */
      }
    }
  }, [excludedNmIds, selectedSellerId, selectedCabinetId, originalArticles])

  const searchLower = articleSearchText.trim().toLowerCase()

  const filteredArticles = useMemo(() => {
    return originalArticles.filter((article) => {
      if (excludedNmIds.has(article.nmId)) return false
      if (!searchLower) return true
      return (
        article.nmId.toString().includes(searchLower) ||
        (article.title ?? '').toLowerCase().includes(searchLower) ||
        (article.vendorCode ?? '').toLowerCase().includes(searchLower)
      )
    })
  }, [originalArticles, excludedNmIds, searchLower])

  /** Для summary: исключаем всё, что не попало в отфильтрованную выборку (в т.ч. поиск). */
  const excludedForSummary = useMemo(() => {
    const keep = new Set(filteredArticles.map((a) => a.nmId))
    return originalArticles.filter((a) => !keep.has(a.nmId)).map((a) => a.nmId)
  }, [originalArticles, filteredArticles])

  const filterToNone = originalArticles.length > 0 && filteredArticles.length === 0
  const includedNmIds = useMemo(
    () => filteredArticles.map((a) => a.nmId),
    [filteredArticles],
  )

  const queriesEnabled =
    !articleCatalogLoading &&
    !isOzonCabinet &&
    !(isAdmin && selectedSellerId === undefined) &&
    selectedCabinetId != null &&
    validatePeriods(periods)

  const commonFilter = useMemo(
    () => ({
      sellerId: selectedSellerId,
      cabinetId: selectedCabinetId ?? undefined,
      excludedNmIds: excludedForSummary.length > 0 ? excludedForSummary : undefined,
      includedNmIds: includedNmIds.length > 0 ? includedNmIds : undefined,
      filterToNone: filterToNone || undefined,
      search: articleSearchText.trim() || undefined,
      onlyWithPhoto: onlyWithPhoto || undefined,
      onlyPriority: onlyPriority || undefined,
      onlyInAdvertising: onlyInAdvertising || undefined,
    }),
    [
      selectedSellerId,
      selectedCabinetId,
      excludedForSummary,
      includedNmIds,
      filterToNone,
      articleSearchText,
      onlyWithPhoto,
      onlyPriority,
      onlyInAdvertising,
    ]
  )

  const summaryQuery = useQuery({
    queryKey: ['dashboard-summary', commonFilter, periods],
    queryFn: () =>
      analyticsApi.getSummary({
        periods,
        excludedNmIds: commonFilter.excludedNmIds,
        sellerId: commonFilter.sellerId,
        cabinetId: commonFilter.cabinetId,
        onlyWithPhoto: commonFilter.onlyWithPhoto,
        onlyPriority: commonFilter.onlyPriority,
        onlyInAdvertising: commonFilter.onlyInAdvertising,
      }),
    enabled: queriesEnabled,
  })

  const dailyQueries = useQueries({
    queries: dailyMetrics.map((metric) => ({
      queryKey: ['dashboard-daily', commonFilter, periods, metric] as const,
      queryFn: () =>
        analyticsApi.getDashboardDaily({
          ...commonFilter,
          periods,
          metric,
        }),
      enabled: queriesEnabled,
    })),
  })
  const dailySeries = dailyMetrics.map((metric, index) => ({
    metric,
    points: dailyQueries[index]?.data?.points,
  }))
  const dailyLoading = dailyQueries.some((query) => query.isLoading) || articleCatalogLoading
  const dailyError = dailyQueries.some((query) => query.isError)
    ? 'Не удалось загрузить динамику'
    : null

  const rankingsQuery = useQuery({
    queryKey: ['dashboard-rankings', commonFilter, periods],
    queryFn: () =>
      analyticsApi.getDashboardRankings({
        ...commonFilter,
        periods,
      }),
    enabled: queriesEnabled,
  })

  /** Общие остатки кабинета — кольцо FBO/FBS и «Обновлено» не зависят от выбранного артикула. */
  const stocksOverviewQuery = useQuery({
    queryKey: ['dashboard-stocks-overview', commonFilter],
    queryFn: () =>
      analyticsApi.getDashboardStocks({
        ...commonFilter,
        fulfillment: 'ALL',
      }),
    enabled: queriesEnabled,
  })

  /** Остатки по размерам для выбранного артикула (при «Все» берём overview). */
  const stocksBySizeQuery = useQuery({
    queryKey: ['dashboard-stocks-by-size', commonFilter, stockNmId],
    queryFn: () =>
      analyticsApi.getDashboardStocks({
        ...commonFilter,
        nmId: stockNmId ?? undefined,
        fulfillment: 'ALL',
      }),
    enabled: queriesEnabled && stockNmId != null,
  })

  const handlePeriodChange = (periodId: number, dates: [Dayjs, Dayjs]) => {
    let dateFrom = dates[0]
    let dateTo = dates[1]
    if (dateFrom.isAfter(dateTo)) dateFrom = dateTo
    setPeriods((prev) =>
      sortAndRenumberPeriods(
        prev.map((p) =>
          p.id === periodId
            ? { ...p, dateFrom: dateFrom.format('YYYY-MM-DD'), dateTo: dateTo.format('YYYY-MM-DD') }
            : p
        )
      )
    )
  }

  const handleAddPeriod = () => {
    if (periods.length >= MAX_DASHBOARD_PERIODS) return
    // Новый период — самый свежий (после последнего), после нумерации станет Период N (не 1).
    const latest = periods.reduce(
      (max, p) => (dayjs(p.dateTo).isAfter(max) ? dayjs(p.dateTo) : max),
      dayjs(periods[0].dateTo)
    )
    const start = latest.add(1, 'day')
    // По умолчанию новый период — 7 дней включительно.
    const end = start.add(6, 'day')
    setPeriods(
      sortAndRenumberPeriods([
        ...periods,
        {
          id: 0,
          name: '',
          dateFrom: start.format('YYYY-MM-DD'),
          dateTo: end.format('YYYY-MM-DD'),
        },
      ])
    )
  }

  const handleRemovePeriod = (periodId: number) => {
    if (periods.length <= 1) return
    setPeriods(sortAndRenumberPeriods(periods.filter((p) => p.id !== periodId)))
  }

  const selectedCount = originalArticles.filter((a) => !excludedNmIds.has(a.nmId)).length

  return (
    <div style={{ minHeight: '100vh', backgroundColor: colors.bgGray }}>
      <Header
        workContextCabinetSelect={isAdmin ? workContext.workContextCabinetSelectProps : undefined}
        cabinetSelectProps={
          !isAdmin && cabinets.length > 0
            ? {
                cabinets: cabinets.map((c) => ({
                  id: c.id,
                  name: c.name,
                  marketplaceType: c.marketplaceType,
                })),
                selectedCabinetId: selectedCabinetId ?? null,
                onCabinetChange: setSelectedCabinetId,
                loading: cabinetsLoading,
              }
            : undefined
        }
      />
      <Breadcrumbs />

      <div style={{ padding: `${spacing.lg} ${spacing.md}`, width: '100%' }}>
        {isOzonCabinet ? (
          <div
            style={{
              backgroundColor: colors.bgWhite,
              borderRadius: borderRadius.md,
              padding: spacing.xl,
              textAlign: 'center',
              color: colors.textSecondary,
              border: `1px solid ${colors.border}`,
            }}
          >
            Дашборды доступны для кабинетов Wildberries. Выберите WB-кабинет.
          </div>
        ) : (
          <>
            <div style={{ marginBottom: spacing.lg }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: spacing.md,
                  marginBottom: spacing.md,
                }}
              >
                <Input
                  placeholder="Поиск по артикулу или названию"
                  prefix={<SearchOutlined style={{ color: colors.textMuted }} />}
                  value={articleSearchText}
                  onChange={(e) => setArticleSearchText(e.target.value)}
                  allowClear
                  style={{ width: 360, maxWidth: '100%', borderRadius: borderRadius.sm }}
                />

                {originalArticles.length > 0 ? (
                  <Popover
                    content={
                      <div style={{ width: 460, maxHeight: 480, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                          <Button
                            size="small"
                            onClick={() => {
                              if (selectedCabinetId != null) writeSharedFilterToNone(selectedCabinetId, false)
                              setExcludedNmIds(new Set())
                            }}
                          >
                            Выбрать все
                          </Button>
                          <Button
                            size="small"
                            onClick={() => {
                              if (selectedCabinetId != null) writeSharedFilterToNone(selectedCabinetId, true)
                              setExcludedNmIds(new Set(originalArticles.map((a) => a.nmId)))
                            }}
                          >
                            Снять все
                          </Button>
                          <ArticleSubjectBulkSelect
                            articles={originalArticles}
                            excludedNmIds={excludedNmIds}
                            onExcludedChange={(next) => {
                              if (selectedCabinetId != null) {
                                writeSharedFilterToNone(
                                  selectedCabinetId,
                                  next.size >= originalArticles.length && originalArticles.length > 0,
                                )
                              }
                              setExcludedNmIds(next)
                            }}
                          />
                        </div>
                        <div style={{ flex: 1, overflowY: 'auto' }}>
                          {originalArticles
                            .filter((article) => {
                              const q = articleSearchText.toLowerCase()
                              return (
                                article.nmId.toString().includes(q) ||
                                (article.title ?? '').toLowerCase().includes(q) ||
                                (article.vendorCode ?? '').toLowerCase().includes(q)
                              )
                            })
                            .map((article) => (
                              <div
                                key={article.nmId}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  padding: '8px 0',
                                  borderBottom: `1px solid ${colors.borderLight}`,
                                }}
                              >
                                <Checkbox
                                  checked={!excludedNmIds.has(article.nmId)}
                                  onChange={(e) => {
                                    const next = new Set(excludedNmIds)
                                    if (e.target.checked) next.delete(article.nmId)
                                    else next.add(article.nmId)
                                    setExcludedNmIds(next)
                                  }}
                                  style={{ marginRight: 12 }}
                                />
                                {article.photoTm && (
                                  <img
                                    src={article.photoTm}
                                    alt=""
                                    style={{
                                      width: 40,
                                      height: 40,
                                      objectFit: 'cover',
                                      borderRadius: 4,
                                      marginRight: 12,
                                    }}
                                  />
                                )}
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontSize: 12, color: colors.textSecondary }}>{article.nmId}</div>
                                  <div
                                    style={{
                                      fontSize: 14,
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                    }}
                                  >
                                    {article.title}
                                  </div>
                                </div>
                              </div>
                            ))}
                        </div>
                      </div>
                    }
                    title="Фильтр артикулов"
                    trigger="click"
                    placement="bottomLeft"
                  >
                    <Button icon={<FilterOutlined />}>
                      Фильтр
                      <span
                        style={{
                          backgroundColor: colors.primary,
                          color: 'white',
                          borderRadius: 10,
                          padding: '0 8px',
                          fontSize: 12,
                          marginLeft: 4,
                        }}
                      >
                        {selectedCount}/{originalArticles.length}
                      </span>
                    </Button>
                  </Popover>
                ) : (
                  <Button icon={<FilterOutlined />} disabled>
                    Фильтр
                  </Button>
                )}

                <Checkbox checked={onlyWithPhoto} onChange={(e) => setOnlyWithPhoto(e.target.checked)}>
                  Только с фото
                </Checkbox>
                <Checkbox checked={onlyPriority} onChange={(e) => setOnlyPriority(e.target.checked)}>
                  Только приоритетные
                </Checkbox>
                <Tooltip title="Только артикулы в незавершённых РК">
                  <Checkbox checked={onlyInAdvertising} onChange={(e) => setOnlyInAdvertising(e.target.checked)}>
                    Только в рекламе
                  </Checkbox>
                </Tooltip>

              </div>

              <div id="dashboard-periods">
                <DashboardPeriodCards
                  periods={periods}
                  onPeriodChange={handlePeriodChange}
                  onRemovePeriod={handleRemovePeriod}
                  onAddPeriod={handleAddPeriod}
                />
              </div>
            </div>

            <section style={{ marginBottom: spacing.xl }}>
              <DashboardKpiCards
                periods={periods}
                aggregatedMetrics={summaryQuery.data?.aggregatedMetrics}
                loading={summaryQuery.isLoading || articleCatalogLoading}
                error={summaryQuery.isError ? 'Не удалось загрузить KPI' : null}
                moneySuffix={moneySuffix}
              />
            </section>

            <section style={{ marginBottom: spacing.xl }}>
              <DashboardChartErrorBoundary>
                <DashboardDynamicsChart
                  periods={periods}
                  series={dailySeries}
                  selectedMetrics={dailyMetrics}
                  onMetricsChange={setDailyMetrics}
                  loading={dailyLoading}
                  error={dailyError}
                  moneySuffix={moneySuffix}
                />
              </DashboardChartErrorBoundary>
            </section>

            <section style={{ marginBottom: spacing.xl }}>
              <DashboardStocksBlock
                overview={stocksOverviewQuery.data}
                sizeData={
                  stockNmId != null ? stocksBySizeQuery.data : stocksOverviewQuery.data
                }
                loading={
                  stocksOverviewQuery.isLoading ||
                  (stockNmId != null && stocksBySizeQuery.isLoading) ||
                  articleCatalogLoading
                }
                error={
                  stocksOverviewQuery.isError ||
                  (stockNmId != null && stocksBySizeQuery.isError)
                    ? 'Не удалось загрузить остатки'
                    : null
                }
                nmId={stockNmId}
                fulfillment={fulfillment}
                onNmIdChange={setStockNmId}
                onFulfillmentChange={setFulfillment}
                moneySuffix={moneySuffix}
              />
            </section>

            <section style={{ marginBottom: spacing.xl }}>
              <DashboardRankingsBlock
                data={rankingsQuery.data}
                loading={rankingsQuery.isLoading || articleCatalogLoading}
                error={rankingsQuery.isError ? 'Не удалось загрузить рейтинги' : null}
                moneySuffix={moneySuffix}
              />
            </section>
          </>
        )}
      </div>
    </div>
  )
}
