import { useEffect, useLayoutEffect, useState, useCallback, useMemo, useRef } from 'react'
import { DatePicker, Spin, Tooltip, Popover, Button, Input, Checkbox, message } from 'antd'
import { InfoCircleOutlined, PlusOutlined, DeleteOutlined, CaretRightOutlined, CaretDownOutlined, FilterOutlined, SearchOutlined, SyncOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import 'dayjs/locale/ru'
import locale from 'antd/locale/ru_RU'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { analyticsApi } from '../api/analytics'
import { userApi } from '../api/user'
import { cabinetsApi } from '../api/cabinets'
import {
  addPeriodBeforeEarliest,
  generateDefaultPeriods,
  sortAndRenumberPeriods,
  validatePeriods,
} from '../utils/periodGenerator'
import { analyticsRequestQueue } from '../utils/requestQueue'
import {
  analyticsSharedKeys,
  excludedNmIdsStorageKey,
  readSharedFilterToNone,
  readSharedOnlyPriority,
  readSharedOnlyInAdvertising,
  readSharedOnlyWithPhoto,
  readSharedSearch,
  writeSharedFilterToNone,
  writeSharedOnlyPriority,
  writeSharedOnlyInAdvertising,
  writeSharedOnlyWithPhoto,
  writeSharedSearch,
} from '../utils/analyticsSharedFilterStorage'
import type { SummaryResponse, MetricGroupResponse, Period, ArticleSummary } from '../types/analytics'
import type { CabinetDto } from '../types/api'
import { colors, typography, spacing, shadows, borderRadius, transitions } from '../styles/analytics'
import { useAuthStore } from '../store/authStore'
import Header from '../components/Header'
import Breadcrumbs from '../components/Breadcrumbs'
import { useWorkContextForAdmin, WORK_CONTEXT_CABINETS_QUERY_KEY } from '../hooks/useWorkContextForAdmin'
import { useStoredCabinet } from '../hooks/useStoredCabinet'
import { ONBOARDING_TARGETS } from '../onboarding/targets'
import { useCabinetCurrency } from '../hooks/useCabinetCurrency'
import { currencyLabel } from '../utils/money'
import ArticleSubjectBulkSelect from '../components/ArticleSubjectBulkSelect'

dayjs.locale('ru')

function useIsNarrow(maxWidthPx = 900): boolean {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(`(max-width: ${maxWidthPx}px)`).matches : false,
  )
  useEffect(() => {
    const mediaQuery = window.matchMedia(`(max-width: ${maxWidthPx}px)`)
    const onChange = () => setNarrow(mediaQuery.matches)
    mediaQuery.addEventListener('change', onChange)
    return () => mediaQuery.removeEventListener('change', onChange)
  }, [maxWidthPx])
  return narrow
}

interface PeriodItemProps {
  period: Period
  periodsCount: number
  onPeriodChange: (periodUid: string, dates: [Dayjs | null, Dayjs | null] | null) => void
  onRemovePeriod: (periodUid: string) => void
  datePickerTourId?: string
}

function PeriodItem({ period, periodsCount, onPeriodChange, onRemovePeriod, datePickerTourId }: PeriodItemProps) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const isNarrow = useIsNarrow(900)

  return (
    <div
      className="summary-period-item"
      data-tour-id={datePickerTourId}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        alignItems: 'center',
        maxWidth: '220px',
        position: 'relative',
        minWidth: 0,
      }}
    >
      <div
        className="summary-period-item-head"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
          position: 'relative',
          minHeight: 24,
          marginBottom: 4,
        }}
      >
      <div className="summary-period-item-name" style={{ fontSize: '12px', color: '#64748B', textAlign: 'center' }}>{period.name}</div>
      {periodsCount > 2 && (
        <Tooltip title="Удалить период">
          <button
            type="button"
            className="summary-period-item-remove"
            onClick={() => onRemovePeriod(period.uid)}
            aria-label="Удалить период"
            style={{
              position: 'absolute',
              top: '50%',
              right: 0,
              transform: 'translateY(-50%)',
              width: '24px',
              height: '24px',
              borderRadius: borderRadius.full,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.bgWhite,
              color: colors.textSecondary,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '14px',
              lineHeight: '1',
              padding: 0,
              boxShadow: shadows.sm,
              transition: transitions.fast
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = colors.errorLight
              e.currentTarget.style.color = colors.error
              e.currentTarget.style.borderColor = colors.error
              e.currentTarget.style.boxShadow = shadows.md
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = colors.bgWhite
              e.currentTarget.style.color = colors.textSecondary
              e.currentTarget.style.borderColor = colors.border
              e.currentTarget.style.boxShadow = shadows.sm
            }}
          >
            <DeleteOutlined />
          </button>
        </Tooltip>
      )}
      </div>
      <div className="summary-period-item-picker" style={{ width: 220, maxWidth: '100%' }}>
      <DatePicker.RangePicker
        locale={locale.DatePicker}
        value={[dayjs(period.dateFrom), dayjs(period.dateTo)]}
        onChange={(dates) => {
          if (dates && dates[0] && dates[1]) {
            onPeriodChange(period.uid, dates)
            setPickerOpen(false)
          }
        }}
        allowClear={false}
        inputReadOnly
        popupClassName="analytics-summary-datepicker-dropdown"
        format={isNarrow ? 'DD.MM.YY' : 'DD.MM.YYYY'}
        separator="→"
        style={{ width: '100%' }}
        open={pickerOpen}
        onOpenChange={(open) => {
          setPickerOpen(open)
        }}
      />
      </div>
    </div>
  )
}

// Английские ключи метрик (используются в API)
const METRIC_KEYS = [
  'transitions',
  'cart',
  'orders',
  'orders_amount',
  'cart_conversion',
  'order_conversion',
  'views',
  'clicks',
  'costs',
  'cpc',
  'ctr',
  'cpo',
  'drr',
]

// Маппинг английских ключей на русские названия
const METRIC_NAMES_RU: Record<string, string> = {
  transitions: 'Переходы в карточку',
  cart: 'Положили в корзину, шт',
  orders: 'Заказали товаров, шт',
  orders_amount: 'Заказали на сумму, руб',
  cart_conversion: 'Конверсия в корзину, %',
  order_conversion: 'Конверсия в заказ, %',
  views: 'Просмотры',
  clicks: 'Клики',
  costs: 'Затраты, руб',
  cpc: 'СРС, руб',
  ctr: 'CTR, %',
  cpo: 'СРО, руб',
  drr: 'ДРР, %',
}

const FUNNEL_METRICS = [
  'transitions',
  'cart',
  'orders',
  'orders_amount',
  'cart_conversion',
  'order_conversion',
]

/** Доля ширины таблицы под колонку «Метрика»; остальное делят поровну колонки периодов */
const METRIC_COLUMN_WIDTH_PERCENT = 35

export default function AnalyticsSummary() {
  const role = useAuthStore((state) => state.role)
  const isAdmin = role === 'ADMIN'

  const workContext = useWorkContextForAdmin(isAdmin)

  const { data: activeSellers = [], isLoading: sellersLoading } = useQuery({
    queryKey: ['activeSellers'],
    queryFn: () => userApi.getActiveSellers(),
    enabled: isAdmin,
  })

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
  const metricNamesRu = useMemo(() => {
    const out: Record<string, string> = {}
    for (const [key, name] of Object.entries(METRIC_NAMES_RU)) {
      out[key] = name.replace(/руб/g, moneySuffix)
    }
    return out
  }, [moneySuffix])

  const setSelectedCabinetId = useCallback(
    (id: number | null) => {
      if (isAdmin) {
        if (id != null) workContext.applyWorkContextCabinet(id)
      } else {
        setSellerCabinetId(id)
      }
    },
    [isAdmin, workContext.applyWorkContextCabinet, setSellerCabinetId],
  )

  const [periods, setPeriods] = useState<Period[]>(() => {
    // Загружаем периоды из localStorage или генерируем по умолчанию
    const saved = localStorage.getItem('analytics_periods')
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as Period[]
        if (validatePeriods(parsed)) {
          // sortAndRenumberPeriods также проставляет uid старым записям без него
          return sortAndRenumberPeriods(parsed)
        }
      } catch {
        // Если не удалось распарсить, используем дефолтные
      }
    }
    return generateDefaultPeriods()
  })

  const isNarrow = useIsNarrow(900)
  const maxPeriods = isNarrow ? 4 : 5
  const visiblePeriods = useMemo(() => periods.slice(0, maxPeriods), [periods, maxPeriods])

  const handlePeriodChange = (periodUid: string, dates: [Dayjs | null, Dayjs | null] | null) => {
    if (!dates || !dates[0] || !dates[1]) return
    
    let dateFrom = dates[0]
    let dateTo = dates[1]
    if (!dateFrom || !dateTo) return
    
    // Если дата начала позже даты окончания, делаем начало равным концу
    if (dateFrom.isAfter(dateTo)) {
      dateFrom = dateTo
    }
    
    setPeriods((prev) =>
      sortAndRenumberPeriods(
        prev.map((period) =>
          period.uid === periodUid
            ? {
                ...period,
                dateFrom: dateFrom.format('YYYY-MM-DD'),
                dateTo: dateTo.format('YYYY-MM-DD'),
              }
            : period
        )
      )
    )
  }

  const handleAddPeriod = () => {
    if (periods.length >= maxPeriods) return
    // 7 дней перед самым ранним → слева П1; даты остальных без изменений.
    setPeriods(addPeriodBeforeEarliest(periods))
  }

  const handleRemovePeriod = (periodUid: string) => {
    if (periods.length <= 2) return
    setPeriods(sortAndRenumberPeriods(periods.filter((period) => period.uid !== periodUid)))
  }
  
  const [summary, setSummary] = useState<SummaryResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Пока грузится справочник артикулов — не дергаем сводную (и не блокируем навсегда при пустом списке). */
  const [articleCatalogLoading, setArticleCatalogLoading] = useState(() => !isAdmin)
  // Инициализируем фильтр из localStorage, если selectedSellerId уже определен
  const [excludedNmIds, setExcludedNmIds] = useState<Set<number>>(() => {
    if (isAdmin && selectedSellerId !== undefined) {
      const saved = localStorage.getItem(`analytics_excluded_nm_ids_${selectedSellerId}`)
      if (saved) {
        try {
          const parsed = JSON.parse(saved) as number[]
          return new Set(parsed)
        } catch {
          return new Set()
        }
      }
    }
    return new Set()
  })
  const [expandedMetrics, setExpandedMetrics] = useState<Set<string>>(new Set())
  const [metricGroups, setMetricGroups] = useState<Map<string, MetricGroupResponse>>(new Map())
  const [loadingMetrics, setLoadingMetrics] = useState<Set<string>>(new Set())
  const [articleSearchText, setArticleSearchText] = useState<string>('')
  const [onlyWithPhoto, setOnlyWithPhoto] = useState(true)
  const [onlyPriority, setOnlyPriority] = useState(false)
  const [onlyInAdvertising, setOnlyInAdvertising] = useState(false)
  const [originalArticles, setOriginalArticles] = useState<ArticleSummary[]>([])
  /** Фильтр из localStorage применён к текущему каталогу — можно писать LS и грузить сводную. */
  const [filterHydrated, setFilterHydrated] = useState(false)
  const summaryRequestIdRef = useRef(0)
  /** Стабильный ключ выборки — Set в deps эффекта иначе легко пропустить обновление/сломать гонки. */
  const excludedNmIdsKey = useMemo(
    () => Array.from(excludedNmIds).sort((a, b) => a - b).join(','),
    [excludedNmIds],
  )
  const excludedNmIdsKeyRef = useRef(excludedNmIdsKey)
  excludedNmIdsKeyRef.current = excludedNmIdsKey

  // 1) Список артикулов — отдельный лёгкий эндпоинт (только справочная информация для фильтра)
  const loadArticles = useCallback(async () => {
    if (isAdmin && selectedSellerId === undefined) return
    setFilterHydrated(false)
    setArticleCatalogLoading(true)
    try {
      const list = await analyticsApi.getArticleList(
        selectedSellerId ?? undefined,
        selectedCabinetId ?? undefined,
        onlyWithPhoto,
        onlyPriority,
        onlyInAdvertising,
      )
      setOriginalArticles(list ?? [])
    } catch (err) {
      console.error('Ошибка загрузки списка артикулов:', err)
      setOriginalArticles([])
    } finally {
      setArticleCatalogLoading(false)
    }
  }, [selectedSellerId, selectedCabinetId, onlyWithPhoto, onlyPriority, onlyInAdvertising, isAdmin])

  // 2) Сводная только по выбранным артикулам (после того как список и фильтр готовы)
  const loadSummary = useCallback(async () => {
    if (isAdmin && selectedSellerId === undefined) {
      setLoading(false)
      return
    }
    const requestId = ++summaryRequestIdRef.current
    try {
      setLoading(true)
      setError(null)
      const excludedArray = Array.from(excludedNmIds)
      const data = await analyticsApi.getSummary({
        periods: visiblePeriods,
        excludedNmIds: excludedArray.length > 0 ? excludedArray : undefined,
        sellerId: selectedSellerId,
        cabinetId: selectedCabinetId ?? undefined,
        onlyWithPhoto: onlyWithPhoto || undefined,
        onlyPriority: onlyPriority || undefined,
        onlyInAdvertising: onlyInAdvertising || undefined,
      })
      if (requestId !== summaryRequestIdRef.current) {
        return
      }
      setSummary(data)
      setMetricGroups(new Map())
      setExpandedMetrics(new Set())
      setLoadingMetrics(new Set())
    } catch (err: any) {
      if (requestId !== summaryRequestIdRef.current) {
        return
      }
      setError(err.response?.data?.message || 'Ошибка при загрузке данных')
    } finally {
      if (requestId === summaryRequestIdRef.current) {
        setLoading(false)
      }
    }
  }, [excludedNmIds, visiblePeriods, selectedSellerId, selectedCabinetId, onlyWithPhoto, onlyPriority, onlyInAdvertising, isAdmin])

  const queryClient = useQueryClient()
  const selectedSeller = useMemo(
    () => (selectedSellerId != null ? activeSellers.find((s) => s.id === selectedSellerId) : undefined),
    [selectedSellerId, activeSellers]
  )
  const selectedCabinet = useMemo(
    () => (selectedCabinetId != null ? cabinets.find((c) => c.id === selectedCabinetId) : undefined),
    [cabinets, selectedCabinetId]
  )
  const isOzonCabinet = selectedCabinet?.marketplaceType === 'OZON'
  const metricKeys = METRIC_KEYS
  const MIN_UPDATE_INTERVAL_HOURS = 6
  const getLastUpdateOrRequested = (): string | null => {
    if (selectedCabinet != null) {
      const a = selectedCabinet.lastDataUpdateAt ?? selectedCabinet.apiKey?.lastDataUpdateAt ?? null
      const b = selectedCabinet.lastDataUpdateRequestedAt ?? selectedCabinet.apiKey?.lastDataUpdateRequestedAt ?? null
      if (a != null || b != null) {
        if (a == null) return b!
        if (b == null) return a
        return dayjs(a).isAfter(dayjs(b)) ? a : b
      }
    }
    if (!selectedSeller) return null
    const a = selectedSeller.lastDataUpdateAt ?? null
    const b = selectedSeller.lastDataUpdateRequestedAt ?? null
    if (!a && !b) return null
    if (!a) return b
    if (!b) return a
    return dayjs(a).isAfter(dayjs(b)) ? a : b
  }
  const canUpdateSellerData = (): boolean => {
    const lastAt = getLastUpdateOrRequested()
    if (!lastAt) return true
    return dayjs().diff(dayjs(lastAt), 'hour') >= MIN_UPDATE_INTERVAL_HOURS
  }
  const getHoursWord = (h: number) => (h % 10 === 1 && h % 100 !== 11 ? 'час' : h % 10 >= 2 && h % 10 <= 4 && (h % 100 < 10 || h % 100 >= 20) ? 'часа' : 'часов')
  const getMinutesWord = (m: number) => (m % 10 === 1 && m % 100 !== 11 ? 'минута' : m % 10 >= 2 && m % 10 <= 4 && (m % 100 < 10 || m % 100 >= 20) ? 'минуты' : 'минут')
  const getRemainingTime = (): string | null => {
    const lastAt = getLastUpdateOrRequested()
    if (!lastAt) return null
    const lastUpdate = dayjs(lastAt)
    const mins = MIN_UPDATE_INTERVAL_HOURS * 60 - dayjs().diff(lastUpdate, 'minute')
    if (mins <= 0) return null
    const h = Math.floor(mins / 60)
    const m = mins % 60
    return h > 0 ? `${h} ${getHoursWord(h)}${m > 0 ? ` и ${m} ${getMinutesWord(m)}` : ''}` : `${m} ${getMinutesWord(m)}`
  }
  const triggerUpdateMutation = useMutation({
    mutationFn: (payload: { sellerId: number; cabinetId?: number | null }) =>
      payload.cabinetId != null ? userApi.triggerCabinetDataUpdate(payload.cabinetId) : userApi.triggerSellerDataUpdate(payload.sellerId),
    onSuccess: (data, variables) => {
      message.success(data.message)
      queryClient.invalidateQueries({ queryKey: ['activeSellers'] })
      void queryClient.invalidateQueries({ queryKey: WORK_CONTEXT_CABINETS_QUERY_KEY })
      if (variables.sellerId != null) {
        queryClient.invalidateQueries({ queryKey: ['sellerCabinets', variables.sellerId] })
      }
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || 'Ошибка запуска обновления'
      if (err.response?.status === 429) message.warning(msg)
      else message.error(msg)
    },
  })

  useEffect(() => {
    // Сохраняем периоды в localStorage при изменении
    localStorage.setItem('analytics_periods', JSON.stringify(periods))
  }, [periods])
  
  // Общие настройки поиска/чекбоксов (общие с «Товарами») при смене кабинета.
  // useLayoutEffect: до эффектов записи, иначе дефолты перезапишут localStorage.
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

  // Смена селлера (админ/менеджер) или кабинета/фильтра (продавец/работник): фильтр из localStorage + список артикулов
  useEffect(() => {
    if (isAdmin) {
      if (selectedSellerId === undefined) return
      const exKey = excludedNmIdsStorageKey(selectedCabinetId, selectedSellerId)
      if (exKey) {
        const saved = localStorage.getItem(exKey)
        if (saved) {
          try {
            const parsed = JSON.parse(saved) as number[]
            setExcludedNmIds(new Set(parsed))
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
    // USER: sellerId в API не передаём — только кабинет и фильтр фото
    void loadArticles()
  }, [isAdmin, selectedSellerId, selectedCabinetId, onlyWithPhoto, onlyPriority, onlyInAdvertising, loadArticles])

  // Гидрация фильтра из LS до записи и до сводной — иначе пустой excluded перетирает выборку и уезжает «полная» стата.
  useLayoutEffect(() => {
    if (selectedCabinetId == null || originalArticles.length === 0) {
      setFilterHydrated(originalArticles.length === 0 && !articleCatalogLoading)
      return
    }
    const exKey = excludedNmIdsStorageKey(selectedCabinetId, selectedSellerId)
    const cabinetExcludedRaw = exKey ? localStorage.getItem(exKey) : null
    const cabinetExcludedEmpty =
      cabinetExcludedRaw == null || cabinetExcludedRaw === '' || cabinetExcludedRaw === '[]'

    if (readSharedFilterToNone(selectedCabinetId)) {
      if (cabinetExcludedEmpty) {
        writeSharedFilterToNone(selectedCabinetId, false)
        setExcludedNmIds(new Set())
      } else {
        setExcludedNmIds(new Set(originalArticles.map((a) => a.nmId)))
      }
      setFilterHydrated(true)
      return
    }
    try {
      const raw = localStorage.getItem(analyticsSharedKeys.selectedNmIds(selectedCabinetId))
      if (raw == null) {
        setExcludedNmIds(new Set())
        setFilterHydrated(true)
        return
      }
      const included = JSON.parse(raw) as number[]
      if (!Array.isArray(included) || included.length === 0) {
        setExcludedNmIds(new Set())
        setFilterHydrated(true)
        return
      }
      const articleIdSet = new Set(originalArticles.map((a) => a.nmId))
      if (!included.some((id) => articleIdSet.has(id))) {
        setExcludedNmIds(new Set())
        setFilterHydrated(true)
        return
      }
      setExcludedNmIds(
        new Set(originalArticles.filter((a) => !included.includes(a.nmId)).map((a) => a.nmId)),
      )
      setFilterHydrated(true)
    } catch {
      setExcludedNmIds(new Set())
      setFilterHydrated(true)
    }
  }, [selectedCabinetId, originalArticles, selectedSellerId, articleCatalogLoading])

  // Сводная — только после гидрации фильтра (галочки предмета/выборки уже применены)
  useEffect(() => {
    if (isAdmin && selectedSellerId === undefined) return
    if (articleCatalogLoading || !filterHydrated) return
    void loadSummary()
  }, [
    loadSummary,
    articleCatalogLoading,
    filterHydrated,
    excludedNmIdsKey,
    selectedCabinetId,
    selectedSellerId,
    isAdmin,
  ])

  // Сохраняем фильтр артикулов в localStorage при изменении (и в общий ключ для Товаров)
  useEffect(() => {
    if (!filterHydrated) return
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
  }, [excludedNmIds, excludedNmIdsKey, selectedSellerId, selectedCabinetId, originalArticles, filterHydrated])

  const loadMetricGroup = async (metricName: string) => {
    if (metricGroups.has(metricName)) {
      return // Уже загружено для текущей выборки (сбрасывается при смене фильтра)
    }

    const filterKeyAtStart = excludedNmIdsKeyRef.current
    setLoadingMetrics(prev => new Set(prev).add(metricName))

    try {
      const excludedArray = Array.from(excludedNmIds)
      const data = await analyticsRequestQueue.add(() =>
        analyticsApi.getMetricGroup(metricName, {
          periods: visiblePeriods,
          excludedNmIds: excludedArray.length > 0 ? excludedArray : undefined,
          sellerId: selectedSellerId,
          cabinetId: selectedCabinetId ?? undefined,
          onlyWithPhoto: onlyWithPhoto || undefined,
          onlyPriority: onlyPriority || undefined,
          onlyInAdvertising: onlyInAdvertising || undefined,
        })
      )
      // Пока грузили детализацию — сменили предмет/галочки: ответ устарел
      if (filterKeyAtStart !== excludedNmIdsKeyRef.current) {
        return
      }
      setMetricGroups(prev => new Map(prev).set(metricName, data))
    } catch (err: any) {
      console.error(`Ошибка при загрузке метрики ${metricName}:`, err)
      setExpandedMetrics(prev => {
        const newSet = new Set(prev)
        newSet.delete(metricName)
        return newSet
      })
    } finally {
      setLoadingMetrics(prev => {
        const newSet = new Set(prev)
        newSet.delete(metricName)
        return newSet
      })
    }
  }

  const toggleMetric = (metricName: string) => {
    setExpandedMetrics(prev => {
      const newSet = new Set(prev)
      if (newSet.has(metricName)) {
        newSet.delete(metricName)
      } else {
        newSet.add(metricName)
        loadMetricGroup(metricName)
      }
      return newSet
    })
  }

  const formatValue = (value: number | null, metricKey?: string): string => {
    if (value === null || value === undefined) return '-'
    if (typeof value === 'number') {
      const displayValue = isNarrow && metricKey === 'costs' ? Math.round(value) : value
      return displayValue.toLocaleString('ru-RU')
    }
    return String(value)
  }

  const formatPercent = (value: number | null): string => {
    if (value === null || value === undefined) return '-%'
    return `${value.toFixed(2)}%`
  }

  const formatChangePercent = (value: number | null): string => {
    if (value === null || value === undefined) return '-%'
    const sign = value >= 0 ? '+' : ''
    return `${sign}${value.toFixed(2)}%`
  }

  const showInitialLoader =
    (loading ||
      sellersLoading ||
      (isAdmin && workContext.workContextLoading) ||
      articleCatalogLoading) &&
    !summary

  if (showInitialLoader) {
    return (
      <>
        <Header
          workContextCabinetSelect={isAdmin ? workContext.workContextCabinetSelectProps : undefined}
          cabinetSelectProps={
            !isAdmin && cabinets.length > 0
              ? {
                  cabinets: cabinets.map((c) => ({ id: c.id, name: c.name, marketplaceType: c.marketplaceType })),
                  selectedCabinetId,
                  onCabinetChange: setSelectedCabinetId,
                  loading: cabinetsLoading,
                }
              : undefined
          }
          headerRightExtra={null}
        />
        <Breadcrumbs />
        <div
          style={{
            padding: spacing.xxl,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            minHeight: '400px',
          }}
        >
          <Spin size="large" />
        </div>
      </>
    )
  }

  // Менеджер/админ: нет кабинетов с API-ключом
  if (isAdmin && !workContext.workContextLoading && workContext.workContextOptions.length === 0) {
    return (
      <>
        <Header />
        <div style={{ 
          padding: spacing.xxl, 
          width: '100%',
          textAlign: 'center'
        }}>
          <InfoCircleOutlined style={{ fontSize: '48px', marginBottom: spacing.md, color: colors.textMuted }} />
          <div style={{ fontSize: typography.h3.fontSize, color: colors.textSecondary }}>
            Нет кабинетов с API-ключом
          </div>
          <div style={{ fontSize: typography.body.fontSize, color: colors.textMuted, marginTop: spacing.sm }}>
            Добавьте ключ к кабинету в разделе управления пользователями
          </div>
        </div>
      </>
    )
  }

  if (error) {
    return (
      <div style={{ 
        padding: spacing.xxl, 
        width: '100%',
        textAlign: 'center'
      }}>
        <div style={{ 
          color: colors.error, 
          fontSize: typography.h3.fontSize,
          marginBottom: spacing.md
        }}>
          Ошибка: {error}
        </div>
        <button
          onClick={() => window.location.reload()}
          style={{
            padding: `${spacing.sm} ${spacing.md}`,
            backgroundColor: colors.primary,
            color: colors.bgWhite,
            border: 'none',
            borderRadius: borderRadius.md,
            cursor: 'pointer',
            fontSize: typography.body.fontSize,
            fontWeight: 500,
            transition: transitions.normal
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = colors.primaryHover
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = colors.primary
          }}
        >
          Обновить страницу
        </button>
      </div>
    )
  }

  if (!summary) {
    return (
      <div style={{ 
        padding: spacing.xxl, 
        width: '100%',
        textAlign: 'center',
        color: colors.textSecondary
      }}>
        <InfoCircleOutlined style={{ fontSize: '48px', marginBottom: spacing.md, color: colors.textMuted }} />
        <div style={{ fontSize: typography.h3.fontSize }}>Нет данных</div>
      </div>
    )
  }

  return (
    <>
      <style>{`
        .summary-period-item-remove {
          opacity: 0;
          pointer-events: none;
        }
        .summary-period-item:hover .summary-period-item-remove {
          opacity: 1;
          pointer-events: auto;
        }
        .summary-filter-label-short { display: none; }
        .summary-metric-photo {
          width: 100px;
          height: 100px;
        }
        @media (max-width: 900px) {
          .analytics-summary-page {
            padding: 12px !important;
          }
          .summary-toolbar {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 10px !important;
            margin-bottom: 16px !important;
          }
          .summary-toolbar-search-filter {
            min-width: 0 !important;
            width: 100%;
          }
          .summary-search {
            width: auto !important;
            max-width: none !important;
            flex: 1 1 0;
            min-width: 0;
          }
          .summary-checks {
            display: flex;
            width: 100%;
            justify-content: space-between;
            gap: 0 !important;
            flex-wrap: nowrap;
          }
          .summary-checks .ant-checkbox-wrapper {
            flex: 1 1 0;
            justify-content: center;
            margin-inline-end: 0 !important;
            white-space: nowrap;
            font-size: 13px;
          }
          .summary-filter-label-full { display: none; }
          .summary-filter-label-short { display: inline; }
          .summary-filter-panel {
            width: min(400px, calc(100vw - 32px)) !important;
          }
          .summary-periods {
            width: 100%;
            gap: 8px !important;
          }
          .summary-periods-row {
            width: 100%;
            gap: 8px !important;
            flex-wrap: wrap !important;
            justify-content: flex-start !important;
          }
          .summary-period-item {
            flex: 0 0 calc((100% - 8px) / 2) !important;
            width: calc((100% - 8px) / 2) !important;
            max-width: calc((100% - 8px) / 2) !important;
            min-width: 0 !important;
          }
          .summary-period-item-picker {
            width: 100% !important;
          }
          .summary-period-item-remove {
            opacity: 1;
            pointer-events: auto;
          }
          .summary-add-period {
            margin-top: 0 !important;
            min-height: 0 !important;
            align-self: flex-end;
            flex: 0 0 auto;
          }
          .summary-add-period-btn {
            margin-top: 0 !important;
          }
          .analytics-summary-datepicker-dropdown .ant-picker-panels {
            flex-direction: column !important;
          }
          .analytics-summary-datepicker-dropdown .ant-picker-panel-container {
            max-width: calc(100vw - 24px);
          }
          .summary-table-wrap {
            margin: 0 -4px;
          }
          .summary-table {
            font-family: inherit;
          }
          .summary-table th {
            font-family: inherit !important;
          }
          .summary-table th,
          .summary-table td {
            padding: 8px 6px !important;
          }
          .summary-period-dates {
            display: flex;
            flex-direction: column;
            align-items: center;
            line-height: 1.25;
            font-family: inherit !important;
            font-size: 14px;
            font-weight: 400;
            font-variant-numeric: proportional-nums;
            font-feature-settings: normal;
            letter-spacing: normal;
            white-space: normal;
          }
          .summary-period-dates-sep {
            display: none;
          }
          .summary-metric-photo {
            width: 52px !important;
            height: 52px !important;
            flex-shrink: 0;
          }
          .summary-article-cell {
            gap: 8px !important;
          }
          .summary-metrics-panel {
            padding: 12px !important;
            box-shadow: none !important;
          }
        }
      `}</style>
      <Header
        workContextCabinetSelect={isAdmin ? workContext.workContextCabinetSelectProps : undefined}
        cabinetSelectProps={
          !isAdmin && cabinets.length > 0
            ? {
                cabinets: cabinets.map((c) => ({ id: c.id, name: c.name, marketplaceType: c.marketplaceType })),
                selectedCabinetId,
                onCabinetChange: setSelectedCabinetId,
                loading: cabinetsLoading,
              }
            : undefined
        }
        headerRightExtra={
          isAdmin && selectedSellerId != null ? (
            <Tooltip
              title={
                canUpdateSellerData()
                  ? 'Запускает обновление карточек, кампаний и аналитики.'
                  : `Обновление не чаще раза в ${MIN_UPDATE_INTERVAL_HOURS} ч. Через ${getRemainingTime() || '…'}`
              }
            >
              <Button
                type="text"
                icon={<SyncOutlined spin={triggerUpdateMutation.isPending} />}
                onClick={() => triggerUpdateMutation.mutate({ sellerId: selectedSellerId, cabinetId: selectedCabinetId ?? undefined })}
                loading={triggerUpdateMutation.isPending}
                disabled={!canUpdateSellerData() || triggerUpdateMutation.isPending}
                style={{
                  color: '#CBD5E1',
                  width: 36,
                  height: 36,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              />
            </Tooltip>
          ) : null
        }
      />
      <Breadcrumbs />
      <div className="analytics-summary-page" style={{ 
        padding: `${spacing.lg} ${spacing.md}`, 
        width: '100%',
        backgroundColor: colors.bgGray,
        minHeight: '100vh'
      }}>
      {/* Шапка: поиск, фильтр, периоды — часть страницы, без отдельного блока */}
      <div style={{ marginBottom: spacing.lg }}>
        <div className="summary-toolbar" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.xl }}>
          <div className="summary-toolbar-search-filter" style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, minWidth: 280 }}>
            <Input
              placeholder="Поиск по артикулу или названию"
              prefix={<SearchOutlined style={{ color: colors.textMuted }} />}
              value={articleSearchText}
              onChange={(e) => setArticleSearchText(e.target.value)}
              allowClear
              className="summary-search"
              style={{
                width: 360,
                maxWidth: 360,
                borderRadius: borderRadius.sm,
                color: colors.textPrimary,
              }}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: spacing.md }}>
            {originalArticles.length > 0 ? (
              <Popover
                content={
                  <div className="summary-filter-panel" style={{ width: '460px', maxHeight: 'min(520px, calc(100vh - 160px))', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                    <Input
                      placeholder="Поиск по артикулу или названию"
                      prefix={<SearchOutlined style={{ color: '#94A3B8' }} />}
                      value={articleSearchText}
                      onChange={(e) => setArticleSearchText(e.target.value)}
                      style={{ marginBottom: '12px' }}
                      allowClear
                    />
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
                  <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                    {originalArticles
                      .filter((article) => {
                        const searchLower = articleSearchText.toLowerCase()
                        return (
                          article.nmId.toString().includes(searchLower) ||
                          article.title.toLowerCase().includes(searchLower) ||
                          (isOzonCabinet &&
                            (article.offerId?.toLowerCase().includes(searchLower) ||
                              article.vendorCode?.toLowerCase().includes(searchLower)))
                        )
                      })
                      .map((article) => (
                        <div
                          key={article.nmId}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            padding: '8px 0',
                            borderBottom: '1px solid #F1F5F9',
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
                            style={{ marginRight: '12px' }}
                          />
                          {article.photoTm && (
                            <img
                              src={article.photoTm}
                              alt=""
                              style={{
                                width: '40px',
                                height: '40px',
                                objectFit: 'cover',
                                borderRadius: '4px',
                                marginRight: '12px',
                              }}
                            />
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: '12px', color: '#64748B' }}>
                              {isOzonCabinet
                                ? (article.offerId ? `${article.offerId} · ${article.nmId}` : article.nmId)
                                : article.nmId}
                            </div>
                            <div style={{ fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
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
              overlayStyle={{ maxWidth: '480px' }}
            >
                <Button
                  icon={<FilterOutlined />}
                  data-tour-id={ONBOARDING_TARGETS.SUMMARY_FILTER}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  Фильтр
                  <span
                    style={{
                      backgroundColor: '#7C3AED',
                      color: 'white',
                      borderRadius: '10px',
                      padding: '0 8px',
                      fontSize: '12px',
                      marginLeft: '4px',
                    }}
                  >
                    {originalArticles.filter((a) => !excludedNmIds.has(a.nmId)).length}/{originalArticles.length}
                  </span>
                </Button>
              </Popover>
            ) : (
              <Tooltip title="Данные загружаются. Фильтр появится после загрузки артикулов.">
                <span>
                  <Button
                    icon={<FilterOutlined />}
                    data-tour-id={ONBOARDING_TARGETS.SUMMARY_FILTER}
                    disabled
                    style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                  >
                    Фильтр
                    <span
                      style={{
                        backgroundColor: colors.textMuted,
                        color: 'white',
                        borderRadius: '10px',
                        padding: '0 8px',
                        fontSize: '12px',
                        marginLeft: '4px',
                      }}
                    >
                      —/—
                    </span>
                  </Button>
                </span>
              </Tooltip>
            )}
            </div>
          </div>
            <div className="summary-checks" style={{ display: 'flex', alignItems: 'center', gap: spacing.md }}>
            <Checkbox
              checked={onlyWithPhoto}
              onChange={(e) => setOnlyWithPhoto(e.target.checked)}
            >
              <span className="summary-filter-label-full">Только с фото</span>
              <span className="summary-filter-label-short">С фото</span>
            </Checkbox>
            {!isOzonCabinet && (
              <Checkbox checked={onlyPriority} onChange={(e) => setOnlyPriority(e.target.checked)}>
                <span className="summary-filter-label-full">Только приоритетные</span>
                <span className="summary-filter-label-short">Приоритетные</span>
              </Checkbox>
            )}
            <Tooltip title="Только артикулы, привязанные к незавершённым рекламным кампаниям кабинета">
              <Checkbox checked={onlyInAdvertising} onChange={(e) => setOnlyInAdvertising(e.target.checked)}>
                <span className="summary-filter-label-full">Только в рекламе</span>
                <span className="summary-filter-label-short">В рекламе</span>
              </Checkbox>
            </Tooltip>
            </div>
        </div>
        <div
          className="summary-periods"
          data-tour-id={ONBOARDING_TARGETS.SUMMARY_PERIODS}
          style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: spacing.sm }}
        >
          <div style={{ fontSize: 14, fontWeight: 400, color: colors.textPrimary, textAlign: 'center', whiteSpace: 'nowrap' }}>
            Выберите периоды для сравнения
          </div>
          <div className="summary-periods-row" style={{ display: 'flex', justifyContent: 'center', gap: '32px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
          {visiblePeriods.map((period) => (
            <PeriodItem
              key={period.uid}
              period={period}
              periodsCount={visiblePeriods.length}
              onPeriodChange={handlePeriodChange}
              onRemovePeriod={handleRemovePeriod}
              datePickerTourId={ONBOARDING_TARGETS.SUMMARY_PERIOD_DATES}
            />
          ))}
          {visiblePeriods.length < maxPeriods && (
            <div
              className="summary-add-period"
              style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: '32px'
            }}>
              <Tooltip title="Добавить период">
                <button
                  type="button"
                  className="summary-add-period-btn"
                  data-tour-id={ONBOARDING_TARGETS.SUMMARY_ADD_PERIOD}
                  onClick={handleAddPeriod}
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: borderRadius.full,
                    border: `2px dashed ${colors.border}`,
                    backgroundColor: colors.bgWhite,
                    color: colors.textSecondary,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '20px',
                    lineHeight: '1',
                    padding: 0,
                    marginTop: '20px',
                    transition: transitions.normal,
                    boxShadow: shadows.sm
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = colors.primary
                    e.currentTarget.style.color = colors.primary
                    e.currentTarget.style.backgroundColor = colors.primaryLight
                    e.currentTarget.style.boxShadow = shadows.md
                    e.currentTarget.style.transform = 'scale(1.1)'
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = colors.border
                    e.currentTarget.style.color = colors.textSecondary
                    e.currentTarget.style.backgroundColor = colors.bgWhite
                    e.currentTarget.style.boxShadow = shadows.sm
                    e.currentTarget.style.transform = 'scale(1)'
                  }}
                >
                  <PlusOutlined />
                </button>
              </Tooltip>
            </div>
          )}
        </div>
        </div>
      </div>

      {/* Сводные метрики */}
      {originalArticles.length > 0 && excludedNmIds.size === originalArticles.length ? (
        <div style={{
          backgroundColor: colors.bgWhite,
          border: `1px solid ${colors.borderLight}`,
          borderRadius: borderRadius.md,
          padding: spacing.xxl,
          marginBottom: spacing.xl,
          boxShadow: shadows.md,
          textAlign: 'center'
        }}>
          <InfoCircleOutlined style={{ fontSize: '48px', marginBottom: spacing.md, color: colors.textMuted }} />
          <div style={{ fontSize: typography.h3.fontSize, color: colors.textSecondary }}>
            Нет данных для отображения
          </div>
          <div style={{ fontSize: typography.body.fontSize, color: colors.textMuted, marginTop: spacing.sm }}>
            Выберите хотя бы один артикул в фильтре
          </div>
        </div>
      ) : (
      <div
        className="summary-metrics-panel"
        style={{
        backgroundColor: colors.bgWhite,
        border: `1px solid ${colors.borderLight}`,
        borderRadius: borderRadius.md,
        padding: spacing.md,
        marginBottom: spacing.xl,
        boxShadow: shadows.md,
        width: '100%',
        boxSizing: 'border-box'
      }}>
        <div className="summary-table-wrap" style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%', minWidth: 0 }}>
          <table className="summary-table" style={{ width: '100%', minWidth: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: `${METRIC_COLUMN_WIDTH_PERCENT}%` }} />
              {visiblePeriods.map((period) => (
                <col key={period.id} style={{ width: `${(100 - METRIC_COLUMN_WIDTH_PERCENT) / visiblePeriods.length}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr style={{ backgroundColor: colors.bgGrayLight }}>
                <th style={{ 
                  textAlign: 'left', 
                  padding: spacing.md, 
                  borderBottom: `2px solid ${colors.border}`, 
                  ...typography.h3,
                  fontWeight: 600
                }}>
                  Метрика
                </th>
                {visiblePeriods.map(period => (
                  <th key={period.id} style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `2px solid ${colors.border}`,
                    ...typography.h3,
                    fontWeight: 600,
                    boxSizing: 'border-box'
                  }}>
                    <span className="summary-period-dates">
                      <span>{dayjs(period.dateFrom).format('DD.MM')}</span>
                      <span className="summary-period-dates-sep"> – </span>
                      <span>{dayjs(period.dateTo).format('DD.MM')}</span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {metricKeys.map((metricKey, metricIndex) => {
                const metricNameRu = metricNamesRu[metricKey]
                const category = FUNNEL_METRICS.includes(metricKey) ? 'funnel' : 'advertising'
                const metrics = summary.aggregatedMetrics
                const getMetricValue = (periodId: number) => {
                  const periodMetrics = metrics[periodId]
                  if (!periodMetrics) return null
                  
                  switch (metricKey) {
                    case 'transitions': return periodMetrics.transitions
                    case 'cart': return periodMetrics.cart
                    case 'orders': return periodMetrics.orders
                    case 'orders_amount': return periodMetrics.ordersAmount
                    case 'cart_conversion': return periodMetrics.cartConversion
                    case 'order_conversion': return periodMetrics.orderConversion
                    case 'views': return periodMetrics.views
                    case 'clicks': return periodMetrics.clicks
                    case 'costs': return periodMetrics.costs
                    case 'cpc': return periodMetrics.cpc
                    case 'ctr': return periodMetrics.ctr
                    case 'cpo': return periodMetrics.cpo
                    case 'drr': return periodMetrics.drr
                    default: return null
                  }
                }

                const isExpanded = expandedMetrics.has(metricKey)
                const metricGroup = metricGroups.get(metricKey)
                const isLoading = loadingMetrics.has(metricKey)

                return (
                  <>
                    <tr 
                      key={metricKey} 
                      onClick={() => toggleMetric(metricKey)}
                      style={{
                        backgroundColor: category === 'funnel' ? colors.funnelBg : colors.advertisingBg,
                        cursor: isLoading ? 'wait' : 'pointer',
                        transition: transitions.fast,
                        opacity: isLoading ? 0.6 : 1
                      }}
                      onMouseEnter={(e) => {
                        if (!isLoading) {
                          e.currentTarget.style.backgroundColor = category === 'funnel' ? colors.funnelBgHover : colors.advertisingBgHover
                        }
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = category === 'funnel' ? colors.funnelBg : colors.advertisingBg
                      }}
                    >
                      <td style={{ 
                        padding: spacing.md, 
                        borderBottom: `1px solid ${colors.borderLight}`, 
                        ...typography.body,
                        fontWeight: 500,
                        color: colors.textPrimary,
                        verticalAlign: 'middle',
                        boxSizing: 'border-box'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm }}>
                          <span
                            data-tour-id={metricIndex === 0 ? ONBOARDING_TARGETS.SUMMARY_METRIC_EXPAND : undefined}
                            style={{ display: 'inline-flex', alignItems: 'center' }}
                          >
                            {isLoading ? (
                              <Spin size="small" style={{ fontSize: '12px' }} />
                            ) : isExpanded ? (
                              <CaretDownOutlined style={{ fontSize: '12px' }} />
                            ) : (
                              <CaretRightOutlined style={{ fontSize: '12px' }} />
                            )}
                          </span>
                          {metricNameRu}
                        </div>
                      </td>
                      {visiblePeriods.map((period, periodIndex) => {
                        const value = getMetricValue(period.id)
                        const prevValue = periodIndex > 0 ? getMetricValue(visiblePeriods[periodIndex - 1].id) : null
                        const changePercent = prevValue != null && prevValue !== 0 && value != null
                          ? ((Number(value) - Number(prevValue)) / Number(prevValue)) * 100
                          : null
                        const isPercent = metricKey.includes('conversion') || metricKey === 'ctr' || metricKey === 'drr'
                        const isEmpty = value === null || value === undefined || value === 0
                        const lowerIsBetter = ['cpc', 'cpo', 'costs', 'drr'].includes(metricKey)
                        const changeColor = changePercent !== null
                          ? (lowerIsBetter ? (changePercent <= 0 ? colors.success : colors.error) : (changePercent >= 0 ? colors.success : colors.error))
                          : colors.textSecondary
                        return (
                          <td key={period.id} style={{
                            textAlign: 'center',
                            padding: spacing.md,
                            borderBottom: `1px solid ${colors.borderLight}`,
                            color: isEmpty ? colors.textMuted : colors.textPrimary,
                            ...typography.number,
                            boxSizing: 'border-box',
                            verticalAlign: 'middle'
                          }}>
                            <div style={{ fontWeight: 500 }}>
                              {isPercent ? formatPercent(value) : formatValue(value, metricKey)}
                            </div>
                            {changePercent !== null && (
                              <div style={{
                                ...typography.bodySmall,
                                color: changeColor,
                                fontWeight: 600,
                                marginTop: spacing.xs
                              }}>
                                {formatChangePercent(changePercent)}
                              </div>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                    {isExpanded && metricGroup && metricGroup.articles && metricGroup.articles.length > 0 && metricGroup.articles.map((article, index) => (
                      <tr
                        key={`${metricKey}-article-${article.nmId}`}
                        style={{
                          backgroundColor: index % 2 === 0 ? colors.bgWhite : colors.bgGrayLight
                        }}
                      >
                        <td style={{
                          padding: `${spacing.sm} ${spacing.md}`,
                          borderBottom: `1px solid ${colors.borderLight}`,
                          ...typography.body,
                          fontWeight: 500,
                          verticalAlign: 'middle',
                          boxSizing: 'border-box'
                        }}>
                          <div
                            className="summary-article-cell"
                            style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: spacing.md
                          }}>
                            {article.photoTm && (
                              <a
                                href={`/analytics/article/${article.nmId}`}
                                style={{
                                  display: 'inline-block',
                                  cursor: 'pointer',
                                  transition: transitions.fast
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.opacity = '0.8'
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.opacity = '1'
                                }}
                              >
                                <img
                                  src={article.photoTm}
                                  alt={`Товар ${article.nmId}`}
                                  className="summary-metric-photo"
                                  style={{
                                    width: '100px',
                                    height: '100px',
                                    objectFit: 'contain',
                                    borderRadius: borderRadius.sm,
                                    border: `1px solid ${colors.borderLight}`
                                  }}
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none'
                                  }}
                                />
                              </a>
                            )}
                            <div style={{ minWidth: 0 }}>
                              <a
                                href={`/analytics/article/${article.nmId}`}
                                style={{
                                  color: colors.primary,
                                  textDecoration: 'none',
                                  fontWeight: 500,
                                  cursor: 'pointer',
                                  transition: transitions.fast
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.textDecoration = 'underline'
                                  e.currentTarget.style.color = colors.primaryHover
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.textDecoration = 'none'
                                  e.currentTarget.style.color = colors.primary
                                }}
                              >
                                {article.nmId}
                              </a>
                              {(() => {
                                const articleTitle = originalArticles.find((a) => a.nmId === article.nmId)?.title ?? ''
                                if (!articleTitle) return null
                                return (
                                  <div
                                    style={{
                                      fontSize: typography.bodySmall.fontSize,
                                      color: colors.textSecondary,
                                      marginTop: 2,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      display: '-webkit-box',
                                      WebkitLineClamp: 2,
                                      WebkitBoxOrient: 'vertical' as const
                                    }}
                                    title={articleTitle}
                                  >
                                    {articleTitle}
                                  </div>
                                )
                              })()}
                            </div>
                          </div>
                        </td>
                        {visiblePeriods.map(period => {
                          const periodData = article.periods.find(p => p.periodId === period.id)
                          const value = periodData?.value ?? null
                          const changePercent = periodData?.changePercent ?? null
                          const isPercent = metricKey.includes('conversion') || metricKey === 'ctr' || metricKey === 'drr'
                          const isEmpty = value === null || value === undefined || value === 0
                          const lowerIsBetter = ['cpc', 'cpo', 'costs', 'drr'].includes(metricKey)
                          const changeColor = changePercent !== null
                            ? (lowerIsBetter ? (changePercent <= 0 ? colors.success : colors.error) : (changePercent >= 0 ? colors.success : colors.error))
                            : colors.textSecondary
                          return (
                            <td key={period.id} style={{
                              textAlign: 'center',
                              padding: `${spacing.sm} ${spacing.md}`,
                              borderBottom: `1px solid ${colors.borderLight}`,
                              color: isEmpty ? colors.textMuted : colors.textPrimary,
                              boxSizing: 'border-box',
                              verticalAlign: 'middle'
                            }}>
                              <div style={{ ...typography.number, fontWeight: 400 }}>
                                {isEmpty ? '-' : (isPercent ? formatPercent(value as number) : formatValue(value as number, metricKey))}
                              </div>
                              {changePercent !== null && (
                                <div style={{
                                  ...typography.bodySmall,
                                  color: changeColor,
                                  fontWeight: 600,
                                  marginTop: spacing.xs
                                }}>
                                  {formatChangePercent(changePercent)}
                                </div>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                    {isExpanded && metricGroup && (!metricGroup.articles || metricGroup.articles.length === 0) && (
                      <tr key={`${metricKey}-no-data`}>
                        <td colSpan={visiblePeriods.length + 1} style={{ padding: spacing.xl, textAlign: 'center', color: colors.textMuted, borderBottom: `1px solid ${colors.borderLight}` }}>
                          Нет данных
                        </td>
                      </tr>
                    )}
                  </>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}
      </div>
    </>
  )
}

