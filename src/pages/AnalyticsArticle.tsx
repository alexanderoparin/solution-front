import { useEffect, useRef, useState, useMemo, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { Spin, DatePicker, Input, Button, Upload, Modal, message, Checkbox, Switch, Tooltip } from 'antd'
import { InfoCircleOutlined, DownOutlined, RightOutlined, PlusOutlined, EditOutlined, DeleteOutlined, PaperClipOutlined, DownloadOutlined, UploadOutlined, EyeOutlined, ArrowUpOutlined, ArrowDownOutlined, SearchOutlined, ReloadOutlined } from '@ant-design/icons'
import dayjs, { type Dayjs } from 'dayjs'
import 'dayjs/locale/ru'
import locale from 'antd/locale/ru_RU'
import { useQuery, useMutation } from '@tanstack/react-query'
import { analyticsApi } from '../api/analytics'
import { cabinetsApi } from '../api/cabinets'
import { userApi } from '../api/user'
import type { ArticleResponse, StockSize, ArticleNote } from '../types/analytics'
import { resolveArticlePhotoUrl, resolveArticleBundleThumbUrl } from '../types/analytics'
import {
  colors,
  typography,
  spacing,
  shadows,
  borderRadius,
  transitions,
  ARTICLE_HEADER_PHOTO_HEIGHT,
  ARTICLE_HEADER_PHOTO_WIDTH,
} from '../styles/analytics'
import { useAuthStore } from '../store/authStore'
import Header from '../components/Header'
import Breadcrumbs from '../components/Breadcrumbs'
import { useWorkContextForAdmin } from '../hooks/useWorkContextForAdmin'
import { useStoredCabinet } from '../hooks/useStoredCabinet'
import { useEntityCabinetResolve } from '../hooks/useEntityCabinetResolve'
import { useFunnelTableVerticalSelection, sumFunnelBaseMetricsForDates } from '../hooks/useFunnelTableVerticalSelection'
import AnalyticsChart from '../components/AnalyticsChart'
import * as XLSX from 'xlsx'
import { getFilesFromClipboardData, renameGenericClipboardFile } from '../utils/clipboardFiles'
import { linkifyNoteText } from '../utils/linkifyNoteText'
import { NoteImagePreviewModal } from '../components/NoteImagePreviewModal'
import FboFbsStocksSwitch, { type StocksFulfillment, stockRowKey } from '../components/FboFbsStocksSwitch'
import { ONBOARDING_TARGETS } from '../onboarding/targets'
import { useCabinetCurrency } from '../hooks/useCabinetCurrency'
import { currencyLabel, formatMoney } from '../utils/money'

type NoteFileEntry = { uid: string; file: File }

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

// Определение воронок и их метрик
const FUNNELS = {
  general: {
    name: 'Общая воронка',
    metrics: [
      { key: 'transitions', name: 'Переходы\nв карточку' },
      { key: 'cart', name: 'Положили\nв корзину, шт' },
      { key: 'orders', name: 'Заказали\nтоваров, шт' },
      { key: 'orders_amount', name: 'Заказали\nна сумму, руб' },
      { key: 'cart_conversion', name: 'Конверсия\nв корзину, %' },
      { key: 'order_conversion', name: 'Конверсия\nв заказ, %' },
    ]
  },
  advertising: {
    name: 'Рекламная воронка',
    metrics: [
      { key: 'views', name: 'Просмотры' },
      { key: 'clicks', name: 'Клики' },
      { key: 'costs', name: 'Затраты,\nруб' },
      { key: 'cpc', name: 'СРС,\nруб' },
      { key: 'ctr', name: 'CTR, %' },
      { key: 'cpo', name: 'СРО,\nруб' },
      { key: 'drr', name: 'ДРР, %' },
    ]
  },
  pricing: {
    name: 'Ценообразование',
    metrics: [
      { key: 'price_before_discount', name: 'Цена до\nскидки, руб' },
      { key: 'seller_discount', name: 'Скидка\nпродавца, %' },
      { key: 'price_with_discount', name: 'Цена со\nскидкой, руб' },
      { key: 'wb_club_discount', name: 'Скидка\nWB Клуба, %' },
      { key: 'price_with_wb_club', name: 'Цена со скидкой\nWB Клуба, руб' },
      { key: 'price_with_spp', name: 'Цена со средним\nСПП, руб' },
      { key: 'spp_amount', name: 'Среднее СПП,\nруб' },
      { key: 'spp_percent', name: 'Среднее СПП, %' },
    ]
  }
}

type FunnelKey = keyof typeof FUNNELS
const FUNNEL_ORDER: FunnelKey[] = ['general', 'advertising', 'pricing']

// Размеры шрифта как в блоке воронок (12px — подписи/даты, 11px — данные)
const FONT_PAGE = { fontSize: '12px' as const }
const FONT_PAGE_SMALL = { fontSize: '11px' as const }

const articleRangePickerProps = {
  allowClear: false,
  inputReadOnly: true,
  popupClassName: 'analytics-article-datepicker-dropdown',
} as const

/** Ширины колонок «Список РК» на странице артикула (% от таблицы, сумма 100). */
const ARTICLE_RK_COL_WIDTHS_PCT = {
  createdAt: 8,
  name: 11,
  id: 7,
  type: 8,
  status: 8,
  views: 8,
  clicks: 8,
  costs: 8,
  cpc: 7,
  ctr: 7,
  cart: 9,
  orders: 9,
} as const

const articleRkThStyle = {
  padding: '8px 10px',
  borderBottom: `2px solid ${colors.borderHeader}`,
  ...typography.body,
  ...FONT_PAGE_SMALL,
  fontWeight: 600,
  color: colors.textPrimary,
  overflow: 'hidden',
  wordBreak: 'break-word' as const,
  whiteSpace: 'normal' as const,
  boxSizing: 'border-box' as const,
}

const articleRkTdStyle = {
  padding: '6px 10px',
  borderBottom: `1px solid ${colors.border}`,
  ...typography.body,
  ...FONT_PAGE_SMALL,
  overflow: 'hidden',
  wordBreak: 'break-word' as const,
  boxSizing: 'border-box' as const,
}
/** Место под горизонтальный скроллбар в «В связке», чтобы полоса не перекрывала второй ряд карточек */
const BUNDLE_LINKED_SCROLLBAR_GUTTER_PX = 16
/** Высота зоны с двумя рядами карточек «В связке» (шире/выше, чем половина шапки артикула). */
const BUNDLE_LINKED_INNER_HEIGHT_PX = 144
const BUNDLE_LINKED_ROW_GAP_PX = 8
const BUNDLE_THUMB_WIDTH_PX = 96
/** Макс. ширина карточки заметки в списке (не на всю ширину страницы) */
const NOTES_CARD_MAX_WIDTH_PX = 720

/** Даты в диапазоне [from, to] включительно, от старых к новым */
function getDatesInRange(from: Dayjs, to: Dayjs): string[] {
  const days: string[] = []
  let cur = from.startOf('day')
  const end = to.endOf('day')
  while (cur.isBefore(end) || cur.isSame(end, 'day')) {
    days.push(cur.format('YYYY-MM-DD'))
    cur = cur.add(1, 'day')
  }
  return days
}

export default function AnalyticsArticle() {
  const { nmId } = useParams<{ nmId: string }>()
  const navigate = useNavigate()
  const role = useAuthStore((state) => state.role)
  const userId = useAuthStore((state) => state.userId)
  const isAdmin = role === 'ADMIN'

  const workContext = useWorkContextForAdmin(isAdmin)
  const selectedSellerId = isAdmin ? workContext.selectedSellerId : undefined
  const [cabinetReloadTrigger, setCabinetReloadTrigger] = useState(0)

  const { data: myCabinets = [], isLoading: myCabinetsLoading } = useQuery({
    queryKey: ['cabinets'],
    queryFn: () => cabinetsApi.list(),
    enabled: role === 'USER',
  })

  const cabinets = useMemo(() => {
    if (isAdmin) {
      return workContext.workContextOptions.map((o) => ({ id: o.cabinetId, name: o.cabinetName, marketplaceType: o.marketplaceType }))
    }
    return myCabinets
  }, [isAdmin, workContext.workContextOptions, myCabinets])

  const cabinetsLoading = isAdmin ? workContext.workContextLoading : myCabinetsLoading

  const { cabinetId: sellerCabinetId, setCabinetId: setSellerCabinetId } = useStoredCabinet(myCabinets)

  const selectedCabinetId = isAdmin ? workContext.selectedCabinetId : sellerCabinetId

  const articleId = nmId != null ? Number(nmId) : NaN
  const {
    requestCabinetId,
    requestSellerId,
    resolveLoading,
    resolveFailed,
    cabinetReady,
  } = useEntityCabinetResolve({
    queryKey: ['article-cabinet', articleId],
    resolveFn: () => analyticsApi.resolveArticleCabinet(articleId),
    enabled: Number.isFinite(articleId),
    isAdmin,
    selectedCabinetId,
    applyWorkContextCabinet: workContext.applyWorkContextCabinet,
    setSellerCabinetId,
  })

  const setSelectedCabinetId = useCallback(
    (cid: number | null) => {
      if (isAdmin) {
        if (cid != null) workContext.applyWorkContextCabinet(cid)
      } else {
        setSellerCabinetId(cid)
      }
      setCabinetReloadTrigger((t) => t + 1)
    },
    [isAdmin, workContext.applyWorkContextCabinet, setSellerCabinetId],
  )

  const cabinetSelectProps =
    !isAdmin && cabinets.length > 0
      ? {
          cabinets: cabinets.map((c) => ({ id: c.id, name: c.name, marketplaceType: c.marketplaceType })),
          selectedCabinetId,
          onCabinetChange: setSelectedCabinetId,
          loading: cabinetsLoading,
        }
      : undefined

  const isOzonCabinet = useMemo(() => {
    const cid = requestCabinetId ?? selectedCabinetId
    if (cid == null) return false
    return cabinets.find((c) => Number(c.id) === Number(cid))?.marketplaceType === 'OZON'
  }, [requestCabinetId, selectedCabinetId, cabinets])

  const getSelectedSellerId = useCallback((): number | undefined => {
    if (isAdmin) return requestSellerId ?? selectedSellerId ?? undefined
    return userId ?? undefined
  }, [isAdmin, requestSellerId, selectedSellerId, userId])

  const getSelectedCabinetId = useCallback((): number | undefined => {
    return requestCabinetId ?? undefined
  }, [requestCabinetId])

  const cabinetCurrency = useCabinetCurrency(requestCabinetId ?? null)
  const moneySuffix = currencyLabel(cabinetCurrency)
  const moneyMetricName = (name: string): string => name.replace(/руб/g, moneySuffix)

  // Общий диапазон дат для графика и воронок (по умолчанию последние 2 недели)
  const yesterday = dayjs().subtract(1, 'day')
  const defaultDateFrom = yesterday.subtract(13, 'day')
  const defaultDateTo = yesterday
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs]>([defaultDateFrom, defaultDateTo])
  const [showChart, setShowChart] = useState(false)
  const isNarrow = useIsNarrow(900)
  const funnelDateFormat = isNarrow ? 'DD.MM' : 'DD.MM.YYYY'

  const rangeDates = useMemo(() => getDatesInRange(dateRange[0], dateRange[1]), [dateRange])
  /** Даты для блока воронок: сверху «сегодня» (самая новая), далее по нисходящей */
  const rangeDatesDesc = useMemo(() => [...rangeDates].reverse(), [rangeDates])

  // Выбранные воронки (максимум 3), порядок: Общая (1) → Реклама (2) → Цены (3)
  const [selectedFunnelKeys, setSelectedFunnelKeys] = useState<FunnelKey[]>(['general', 'advertising'])
  const sortedFunnelKeys = useMemo(() => [...selectedFunnelKeys].sort((a, b) => FUNNEL_ORDER.indexOf(a) - FUNNEL_ORDER.indexOf(b)), [selectedFunnelKeys])
  const selectedFunnel1 = sortedFunnelKeys[0]
  const selectedFunnel2 = sortedFunnelKeys[1]
  const selectedFunnel3 = sortedFunnelKeys[2]

  const toggleFunnel = (key: FunnelKey) => {
    setSelectedFunnelKeys((prev) => {
      const has = prev.includes(key)
      if (has) {
        return prev.filter((k) => k !== key)
      }
      if (prev.length >= 3) {
        // Убираем воронку с наименьшим порядком
        const sorted = [...prev].sort((a, b) => FUNNEL_ORDER.indexOf(a) - FUNNEL_ORDER.indexOf(b))
        return [sorted[1], sorted[2], key].sort((a, b) => FUNNEL_ORDER.indexOf(a) - FUNNEL_ORDER.indexOf(b))
      }
      return [...prev, key].sort((a, b) => FUNNEL_ORDER.indexOf(a) - FUNNEL_ORDER.indexOf(b))
    })
  }

  const [article, setArticle] = useState<ArticleResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedStocks, setExpandedStocks] = useState<Set<string>>(new Set())
  const [stockSizes, setStockSizes] = useState<Record<string, import('../types/analytics').StockSize[]>>({})
  const [loadingSizes, setLoadingSizes] = useState<Record<string, boolean>>({})
  const [stocksFulfillment, setStocksFulfillment] = useState<StocksFulfillment>('FBO')
  
  // Состояние для заметок
  const [notes, setNotes] = useState<ArticleNote[]>([])
  const [loadingNotes, setLoadingNotes] = useState(false)
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false)
  const [editingNote, setEditingNote] = useState<ArticleNote | null>(null)
  const [noteContent, setNoteContent] = useState('')
  const [noteFileItems, setNoteFileItems] = useState<NoteFileEntry[]>([])
  const [uploadingNoteFiles, setUploadingNoteFiles] = useState(false)
  const [imagePreview, setImagePreview] = useState<{ url: string; fileName: string } | null>(null)

  // Периоды для сравнения (по умолчанию - две недели, разбитые по неделям)
  const [period1, setPeriod1] = useState<[Dayjs, Dayjs]>([
    defaultDateFrom,
    defaultDateFrom.add(6, 'day')
  ])
  const [period2, setPeriod2] = useState<[Dayjs, Dayjs]>([
    defaultDateTo.subtract(6, 'day'),
    defaultDateTo
  ])

  // Блок «Список РК»: поиск и период для метрик (по умолчанию — последняя неделя)
  const [campaignSearchQuery, setCampaignSearchQuery] = useState('')
  const [campaignDateRange, setCampaignDateRange] = useState<[Dayjs, Dayjs]>(() => {
    const to = dayjs().subtract(1, 'day')
    return [to.subtract(13, 'day'), to]
  })
  const [stocksUpdateLoading, setStocksUpdateLoading] = useState(false)
  const [articleGoalDraft, setArticleGoalDraft] = useState('')
  const [articleGoalSaving, setArticleGoalSaving] = useState(false)
  const funnelImportInputRef = useRef<HTMLInputElement | null>(null)

  /** Пока кабинет артикула ещё не резолвился — не дергаем API. */
  const workContextListEmpty =
    isAdmin && !workContext.workContextLoading && workContext.workContextOptions.length === 0

  useEffect(() => {
    if (!nmId || !Number.isFinite(articleId)) {
      setError('Артикул не указан')
      setLoading(false)
      return
    }

    if (resolveLoading) {
      return
    }

    if (resolveFailed) {
      setError('Артикул не найден или нет доступа к его кабинету')
      setLoading(false)
      return
    }

    if (!cabinetReady) {
      return
    }

    if (workContextListEmpty) {
      setError('Нет кабинетов с API-ключом для просмотра аналитики')
      setLoading(false)
      return
    }

    void loadArticle(Number(nmId), dateRange, campaignDateRange)
    void loadNotes(Number(nmId))
  }, [
    nmId,
    articleId,
    requestSellerId,
    requestCabinetId,
    cabinetReloadTrigger,
    dateRange,
    campaignDateRange,
    resolveLoading,
    resolveFailed,
    cabinetReady,
    workContextListEmpty,
  ])

  useEffect(() => {
    if (!isOzonCabinet) return
    setSelectedFunnelKeys((prev) => prev.filter((k) => k !== 'pricing'))
  }, [isOzonCabinet])

  const loadArticle = async (
    id: number,
    dailyPeriod: [Dayjs, Dayjs],
    campaignPeriod: [Dayjs, Dayjs] | null,
  ) => {
    try {
      setLoading(true)
      setError(null)
      const sellerId = getSelectedSellerId()
      const dailyDataDateFrom = dailyPeriod[0].format('YYYY-MM-DD')
      const dailyDataDateTo = dailyPeriod[1].format('YYYY-MM-DD')
      const campaignDateFrom = campaignPeriod ? campaignPeriod[0].format('YYYY-MM-DD') : undefined
      const campaignDateTo = campaignPeriod ? campaignPeriod[1].format('YYYY-MM-DD') : undefined
      const data = await analyticsApi.getArticle(
        id,
        [],
        sellerId,
        getSelectedCabinetId(),
        campaignDateFrom,
        campaignDateTo,
        dailyDataDateFrom,
        dailyDataDateTo,
      )
      setArticle(data)
      setArticleGoalDraft(data.articleGoal ?? '')
    } catch (err: any) {
      setError(err.response?.data?.message || 'Ошибка при загрузке данных')
    } finally {
      setLoading(false)
    }
  }

  const funnelImportMutation = useMutation({
    mutationFn: (file: File) =>
      analyticsApi.importSalesFunnelExcel(
        Number(nmId),
        file,
        getSelectedSellerId(),
        getSelectedCabinetId(),
      ),
    onSuccess: async (result) => {
      const period =
        result.periodFrom && result.periodTo
          ? ` (${result.periodFrom} — ${result.periodTo})`
          : ''
      message.success(
        `Воронка импортирована${period}: ${result.rowsImported} дней, создано ${result.rowsCreated}, обновлено ${result.rowsUpdated}`
      )
      if (nmId) {
        await loadArticle(Number(nmId), dateRange, campaignDateRange)
      }
    },
    onError: (err: unknown) => {
      const msg =
        err && typeof err === 'object' && 'response' in err
          ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
          : undefined
      message.error(msg ?? 'Не удалось импортировать воронку из Excel')
    },
  })

  const formatValue = (value: number | null): string => {
    if (value === null || value === undefined) return '-'
    return value.toLocaleString('ru-RU')
  }

  const formatPercent = (value: number): string => {
    return `${value.toFixed(2).replace('.', ',')}%`
  }

  const formatCurrency = (value: number): string => formatMoney(value, cabinetCurrency)

  // Функции для работы с заметками
  const persistArticleGoal = async () => {
    if (!nmId) return
    const cabinetId = getSelectedCabinetId()
    if (cabinetId == null) return
    const saved = article?.articleGoal ?? ''
    if (articleGoalDraft === saved) return
    try {
      setArticleGoalSaving(true)
      await analyticsApi.updateArticleGoal(
        Number(nmId),
        articleGoalDraft,
        getSelectedSellerId(),
        cabinetId
      )
      setArticle((prev) => (prev ? { ...prev, articleGoal: articleGoalDraft } : null))
    } catch (err: unknown) {
      const msg =
        err && typeof err === 'object' && 'response' in err
          ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
          : undefined
      message.error(msg ?? 'Не удалось сохранить цель на артикул')
    } finally {
      setArticleGoalSaving(false)
    }
  }

  const loadNotes = async (id: number) => {
    try {
      setLoadingNotes(true)
      const sellerId = getSelectedSellerId()
      const data = await analyticsApi.getNotes(id, sellerId, getSelectedCabinetId())
      setNotes(data)
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Ошибка при загрузке заметок')
    } finally {
      setLoadingNotes(false)
    }
  }

  const canEditArticleNote = (note: ArticleNote) => userId != null && note.userId === userId

  const openNoteModal = (note?: ArticleNote) => {
    if (note && !canEditArticleNote(note)) {
      message.warning('Редактировать заметку может только её автор')
      return
    }
    if (note) {
      setEditingNote(note)
      setNoteContent(note.content)
    } else {
      setEditingNote(null)
      setNoteContent('')
    }
    setNoteFileItems([])
    setIsNoteModalOpen(true)
  }

  const handleNoteModalPaste = useCallback((e: React.ClipboardEvent) => {
    const files = getFilesFromClipboardData(e.clipboardData)
    if (files.length === 0) return
    e.preventDefault()
    const base = Date.now()
    setNoteFileItems((prev) => [
      ...prev,
      ...files.map((file, i) => ({
        uid: `paste-${base}-${i}-${Math.random().toString(36).slice(2, 9)}`,
        file: renameGenericClipboardFile(file),
      })),
    ])
    message.success(files.length === 1 ? 'Файл добавлен из буфера обмена' : `Добавлено файлов: ${files.length}`)
  }, [])

  const handleCreateNote = async () => {
    if (!noteContent.trim()) {
      message.warning('Введите текст заметки')
      return
    }

    if (!nmId) return

    try {
      setUploadingNoteFiles(true)
      const sellerId = getSelectedSellerId()
      const createdNote = await analyticsApi.createNote(Number(nmId), { content: noteContent }, sellerId, getSelectedCabinetId())
      message.success('Заметка создана')
      
      // Загружаем файлы, если они были выбраны
      if (noteFileItems.length > 0) {
        for (const { file } of noteFileItems) {
          try {
            await analyticsApi.uploadFile(Number(nmId), createdNote.id, file, sellerId, getSelectedCabinetId())
          } catch (err: any) {
            message.error(`Ошибка при загрузке файла ${file.name}: ${err.response?.data?.message || 'Неизвестная ошибка'}`)
          }
        }
        if (noteFileItems.length > 0) {
          message.success(`Загружено файлов: ${noteFileItems.length}`)
        }
      }
      
      setIsNoteModalOpen(false)
      setNoteContent('')
      setNoteFileItems([])
      await loadNotes(Number(nmId))
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Ошибка при создании заметки')
    } finally {
      setUploadingNoteFiles(false)
    }
  }

  const handleUpdateNote = async () => {
    if (!noteContent.trim()) {
      message.warning('Введите текст заметки')
      return
    }

    if (!nmId || !editingNote) return

    try {
      setUploadingNoteFiles(true)
      const sellerId = getSelectedSellerId()
      await analyticsApi.updateNote(Number(nmId), editingNote.id, { content: noteContent }, sellerId, getSelectedCabinetId())
      message.success('Заметка обновлена')
      
      // Загружаем файлы, если они были выбраны
      if (noteFileItems.length > 0) {
        for (const { file } of noteFileItems) {
          try {
            await analyticsApi.uploadFile(Number(nmId), editingNote.id, file, sellerId, getSelectedCabinetId())
          } catch (err: any) {
            message.error(`Ошибка при загрузке файла ${file.name}: ${err.response?.data?.message || 'Неизвестная ошибка'}`)
          }
        }
        if (noteFileItems.length > 0) {
          message.success(`Загружено файлов: ${noteFileItems.length}`)
        }
      }
      
      setIsNoteModalOpen(false)
      setEditingNote(null)
      setNoteContent('')
      setNoteFileItems([])
      await loadNotes(Number(nmId))
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Ошибка при обновлении заметки')
    } finally {
      setUploadingNoteFiles(false)
    }
  }

  const handleDeleteNote = async (noteId: number) => {
    if (!nmId) return
    const note = notes.find((n) => n.id === noteId)
    if (!note || !canEditArticleNote(note)) {
      message.warning('Удалить заметку может только её автор')
      return
    }

    Modal.confirm({
      title: 'Удалить заметку?',
      content: 'Это действие нельзя отменить.',
      okText: 'Удалить',
      okType: 'danger',
      cancelText: 'Отмена',
      onOk: async () => {
        try {
          const sellerId = getSelectedSellerId()
          await analyticsApi.deleteNote(Number(nmId), noteId, sellerId, getSelectedCabinetId())
          message.success('Заметка удалена')
          await loadNotes(Number(nmId))
        } catch (err: any) {
          message.error(err.response?.data?.message || 'Ошибка при удалении заметки')
        }
      },
    })
  }

  const handleDownloadFile = async (noteId: number, fileId: number, fileName: string) => {
    if (!nmId) return

    try {
      const sellerId = getSelectedSellerId()
      await analyticsApi.downloadFile(Number(nmId), noteId, fileId, fileName, sellerId, getSelectedCabinetId())
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Ошибка при скачивании файла')
    }
  }

  const handleDeleteFile = async (noteId: number, fileId: number) => {
    if (!nmId) return
    const note = notes.find((n) => n.id === noteId)
    if (!note || !canEditArticleNote(note)) {
      message.warning('Удалить файл может только автор заметки')
      return
    }

    Modal.confirm({
      title: 'Удалить файл?',
      content: 'Это действие нельзя отменить.',
      okText: 'Удалить',
      okType: 'danger',
      cancelText: 'Отмена',
      onOk: async () => {
        try {
          const sellerId = getSelectedSellerId()
          await analyticsApi.deleteFile(Number(nmId), noteId, fileId, sellerId, getSelectedCabinetId())
          message.success('Файл удален')
          await loadNotes(Number(nmId))
        } catch (err: any) {
          message.error(err.response?.data?.message || 'Ошибка при удалении файла')
        }
      },
    })
  }

  // Проверяет, является ли файл изображением
  const isImageFile = (mimeType: string | null): boolean => {
    if (!mimeType) return false
    return mimeType.startsWith('image/')
  }

  // Открывает изображение для просмотра
  const handleViewImage = async (noteId: number, fileId: number, fileName: string) => {
    if (!nmId) return

    try {
      const sellerId = getSelectedSellerId()
      // Получаем файл как blob
      const blob = await analyticsApi.getFileBlob(Number(nmId), noteId, fileId, sellerId, getSelectedCabinetId())
      // Создаем blob URL для просмотра
      const url = window.URL.createObjectURL(blob)
      setImagePreview({ url, fileName })
    } catch (err: any) {
      message.error(err.response?.data?.message || 'Ошибка при загрузке изображения')
    }
  }

  // Получаем данные метрики для конкретной даты
  const getMetricValueForDate = (metricKey: string, date: string): number | null => {
    if (!article) return null
    
    const dailyData = article.dailyData.find((d) => d.date.slice(0, 10) === date)
    if (!dailyData) return null
    
    // Метрики воронки из dailyData
    if (metricKey === 'transitions') return dailyData.transitions
    if (metricKey === 'cart') return dailyData.cart
    if (metricKey === 'orders') return dailyData.orders
    if (metricKey === 'orders_amount') return dailyData.ordersAmount
    if (metricKey === 'cart_conversion') return dailyData.cartConversion
    if (metricKey === 'order_conversion') return dailyData.orderConversion
    
    // Рекламные метрики из dailyData
    if (metricKey === 'views') return dailyData.views
    if (metricKey === 'clicks') return dailyData.clicks
    if (metricKey === 'costs') return dailyData.costs
    if (metricKey === 'cpc') return dailyData.cpc
    if (metricKey === 'ctr') return dailyData.ctr
    if (metricKey === 'cpo') return dailyData.cpo
    if (metricKey === 'drr') return dailyData.drr
    
    // Ценообразование из dailyData
    if (metricKey === 'price_before_discount') return dailyData.priceBeforeDiscount
    if (metricKey === 'seller_discount') return dailyData.sellerDiscount
    if (metricKey === 'price_with_discount') return dailyData.priceWithDiscount
    if (metricKey === 'wb_club_discount') return dailyData.wbClubDiscount
    if (metricKey === 'price_with_wb_club') return dailyData.priceWithWbClub
    if (metricKey === 'price_with_spp') return dailyData.priceWithSpp
    if (metricKey === 'spp_amount') return dailyData.sppAmount
    if (metricKey === 'spp_percent') return dailyData.sppPercent
    
    return null
  }

  // Вычисляет сумму метрики за весь период
  const getMetricTotalForPeriod = (metricKey: string): number | null => {
    if (!article) return null
    
    const values = rangeDates
      .map(date => getMetricValueForDate(metricKey, date))
      .filter((v): v is number => v !== null)
    
    if (values.length === 0) return null
    
    // Для процентных метрик и средних значений - вычисляем среднее
    if (metricKey.includes('conversion') || metricKey === 'ctr' || metricKey === 'drr' || 
        metricKey === 'cpc' || metricKey === 'cpo' || metricKey === 'seller_discount' || 
        metricKey === 'wb_club_discount' || metricKey === 'spp_percent') {
      const sum = values.reduce((acc, val) => acc + val, 0)
      return sum / values.length
    }
    
    // Для остальных - сумма
    return values.reduce((acc, val) => acc + val, 0)
  }

  // Метрики, у которых показываем число изменения (остальные — только стрелка)
  const METRICS_WITH_CHANGE_NUMBER = ['transitions', 'cart', 'orders', 'views', 'clicks']

  /** Изменение к хронологически предыдущему дню при отображении дат по убыванию (rangeDatesDesc) */
  const getMetricChangeVsPreviousDayDesc = (dateIndex: number, metricKey: string): number | null => {
    if (dateIndex >= rangeDatesDesc.length - 1) return null
    const currentDate = rangeDatesDesc[dateIndex]
    const prevDate = rangeDatesDesc[dateIndex + 1]
    const current = getMetricValueForDate(metricKey, currentDate)
    const prev = getMetricValueForDate(metricKey, prevDate)
    if (current === null || prev === null) return null
    return current - prev
  }

  const getFunnelNumericForStats = useCallback(
    (metricKey: string, date: string) => getMetricValueForDate(metricKey, date),
    [article],
  )

  const getFunnelBaseMetricsForDates = useCallback(
    (dates: string[]) =>
      sumFunnelBaseMetricsForDates(dates, (date) => {
        if (!article) return null
        return article.dailyData.find((d) => d.date.slice(0, 10) === date) ?? null
      }),
    [article],
  )

  const getFunnelStatColumnTitle = useCallback((metricKey: string) => {
    for (const fk of FUNNEL_ORDER) {
      const found = FUNNELS[fk].metrics.find((x) => x.key === metricKey)
      if (found) return found.name.replace(/\n/g, ' ')
    }
    return metricKey
  }, [])

  const funnelTableStatsResetKey = useMemo(
    () =>
      `${nmId ?? ''}|${dateRange[0].format('YYYY-MM-DD')}|${dateRange[1].format('YYYY-MM-DD')}|${selectedFunnelKeys.join(',')}`,
    [nmId, dateRange, selectedFunnelKeys],
  )

  const {
    funnelTableWrapRef,
    isFunnelStatMetricCellSelected,
    renderFunnelStatFloat,
    onMetricHeaderMouseDown,
    onMetricCellMouseDown,
  } = useFunnelTableVerticalSelection({
    rangeDatesDesc,
    getNumericValue: getFunnelNumericForStats,
    getBaseMetricsForDates: getFunnelBaseMetricsForDates,
    getColumnTitle: getFunnelStatColumnTitle,
    formatValue,
    formatPercent,
    formatCurrency,
    resetSelectionKey: funnelTableStatsResetKey,
  })

  // Выгрузка воронок в Excel: столбцы выбранных воронок в том же порядке, что и в таблице
  const handleExportFunnelsExcel = () => {
    if (!article) return
    const headers: string[] = ['Дата']
    const metricKeys: string[] = []
    for (const key of sortedFunnelKeys) {
      for (const m of FUNNELS[key].metrics) {
        headers.push(m.name.replace(/\n/g, ' '))
        metricKeys.push(m.key)
      }
    }
    const rows: (string | number)[][] = [headers]
    for (const date of rangeDatesDesc) {
      const row: (string | number)[] = [dayjs(date).format('DD.MM.YYYY')]
      for (const metricKey of metricKeys) {
        const v = getMetricValueForDate(metricKey, date)
        const isPercent = metricKey.includes('conversion') || metricKey === 'ctr' || metricKey === 'drr' || metricKey === 'seller_discount' || metricKey === 'wb_club_discount' || metricKey === 'spp_percent'
        const isCurrency = metricKey.includes('price') || metricKey === 'orders_amount' || metricKey === 'costs' || metricKey === 'cpc' || metricKey === 'cpo' || metricKey === 'spp_amount'
        row.push(v === null ? '' : isPercent ? formatPercent(v) : isCurrency ? formatCurrency(v) : formatValue(v))
      }
      rows.push(row)
    }
    const totalRow: (string | number)[] = ['Весь период']
    for (const metricKey of metricKeys) {
      const v = getMetricTotalForPeriod(metricKey)
      const isPercent = metricKey.includes('conversion') || metricKey === 'ctr' || metricKey === 'drr' || metricKey === 'seller_discount' || metricKey === 'wb_club_discount' || metricKey === 'spp_percent'
      const isCurrency = metricKey.includes('price') || metricKey === 'orders_amount' || metricKey === 'costs' || metricKey === 'cpc' || metricKey === 'cpo' || metricKey === 'spp_amount'
      totalRow.push(v === null ? '' : isPercent ? formatPercent(v) : isCurrency ? formatCurrency(v) : formatValue(v))
    }
    rows.push(totalRow)
    const ws = XLSX.utils.aoa_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Воронки')
    const fileName = `${nmId}_воронки_${dateRange[0].format('YYYY-MM-DD')}_${dateRange[1].format('YYYY-MM-DD')}.xlsx`
    XLSX.writeFile(wb, fileName)
    message.success('Файл выгружен')
  }

  // Агрегирует данные за период
  const aggregatePeriodData = (startDate: Dayjs, endDate: Dayjs) => {
    if (!article) return null
    
    const periodData = article.dailyData.filter(d => {
      const date = dayjs(d.date)
      const start = startDate.startOf('day')
      const end = endDate.endOf('day')
      return (date.isAfter(start) || date.isSame(start, 'day')) && 
             (date.isBefore(end) || date.isSame(end, 'day'))
    })

    if (periodData.length === 0) return null

    // Агрегируем метрики воронки
    const transitions = periodData.reduce((sum, d) => sum + (d.transitions || 0), 0)
    const cart = periodData.reduce((sum, d) => sum + (d.cart || 0), 0)
    const orders = periodData.reduce((sum, d) => sum + (d.orders || 0), 0)
    const ordersAmount = periodData.reduce((sum, d) => sum + (d.ordersAmount || 0), 0)
    const cartConversion = transitions > 0 ? (cart / transitions) * 100 : null
    const orderConversion = cart > 0 ? (orders / cart) * 100 : null

    // Агрегируем рекламные метрики
    const views = periodData.reduce((sum, d) => sum + (d.views || 0), 0)
    const clicks = periodData.reduce((sum, d) => sum + (d.clicks || 0), 0)
    const costs = periodData.reduce((sum, d) => sum + (d.costs || 0), 0)
    const cpc = clicks > 0 ? costs / clicks : null
    const ctr = views > 0 ? (clicks / views) * 100 : null
    const cpo = orders > 0 ? costs / orders : null
    const drr = ordersAmount > 0 ? (costs / ordersAmount) * 100 : null

    return {
      transitions,
      cart,
      orders,
      ordersAmount,
      cartConversion,
      orderConversion,
      views,
      clicks,
      costs,
      cpc,
      ctr,
      cpo,
      drr
    }
  }

  /**
   * Вычисляет разницу между периодами.
   * @param absolutePercentPoints — для процентных полей (конверсия, CTR, ДРР): true = фактическая разница в п.п. (10,35 − 8,94 = +1,41), false = процент от процента
   */
  const calculateDifference = (
    value1: number | null,
    value2: number | null,
    roundToDecimals?: number,
    absolutePercentPoints?: boolean
  ): number | null => {
    if (value1 === null || value2 === null) return null
    if (!Number.isFinite(value1) || !Number.isFinite(value2)) return null

    if (absolutePercentPoints) {
      // Значения уже в процентах — разница в процентных пунктах (например 10,35 − 8,94 = +1,41)
      const diff = value2 - value1
      if (Math.abs(diff) < 0.01) return null
      return diff
    }

    let v1 = value1
    let v2 = value2
    if (roundToDecimals !== undefined) {
      const multiplier = Math.pow(10, roundToDecimals)
      v1 = Math.round(value1 * multiplier) / multiplier
      v2 = Math.round(value2 * multiplier) / multiplier
    }
    // База 0 (или округлилась до 0,00) — процентный рост не определён (иначе +Infinity%).
    if (v1 === 0) return null
    const absDiff = Math.abs(v2 - v1)
    if (absDiff < 0.001) return null
    const diff = ((v2 - v1) / v1) * 100
    if (!Number.isFinite(diff) || Math.abs(diff) < 0.01) return null
    return diff
  }

  const period1Data = aggregatePeriodData(period1[0], period1[1])
  const period2Data = aggregatePeriodData(period2[0], period2[1])

  const productPageUrl =
    article?.article.productUrl ||
    (isOzonCabinet && article ? `https://www.ozon.ru/product/${article.article.nmId}/` : article?.article.productUrl)

  if (resolveLoading || loading) {
    return (
      <div style={{ 
        padding: spacing.xxl, 
        display: 'flex', 
        justifyContent: 'center', 
        alignItems: 'center',
        minHeight: '400px'
      }}>
        <Spin size="large" />
      </div>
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
          fontSize: '12px',
          marginBottom: spacing.md
        }}>
          Ошибка: {error}
        </div>
        <button
          onClick={() => navigate('/analytics')}
          style={{
            padding: `${spacing.sm} ${spacing.md}`,
            backgroundColor: colors.primary,
            color: colors.bgWhite,
            border: 'none',
            borderRadius: borderRadius.md,
            cursor: 'pointer',
            fontSize: '12px',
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
          Вернуться к сводной
        </button>
      </div>
    )
  }

  if (!article) {
    return (
      <div style={{ 
        padding: spacing.xxl, 
        width: '100%',
        textAlign: 'center',
        color: colors.textSecondary
      }}>
        <InfoCircleOutlined style={{ fontSize: '48px', marginBottom: spacing.md, color: colors.textMuted }} />
        <div style={{ fontSize: '12px' }}>Нет данных</div>
      </div>
    )
  }

  const articleHeaderPhotoUrl = resolveArticlePhotoUrl(article.article)

  return (
    <>
      <style>{`
        @media (max-width: 900px) {
          .analytics-article-page {
            padding: 12px !important;
            max-width: 100%;
            min-width: 0;
            overflow-x: clip;
          }
          .analytics-article-hero,
          .analytics-article-funnels {
            padding: 12px !important;
            margin-bottom: 16px !important;
            box-shadow: none !important;
            max-width: 100%;
            min-width: 0;
          }
          .analytics-article-funnels {
            overflow: hidden;
          }
          .analytics-article-funnel-table-wrap {
            max-width: 100%;
            min-width: 0;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
          }
          .analytics-article-hero-row {
            flex-wrap: wrap;
            gap: 12px !important;
            align-items: flex-start !important;
          }
          .analytics-article-hero-main {
            flex: 1 1 100% !important;
            display: grid !important;
            grid-template-columns: 88px 1fr !important;
            grid-template-areas:
              "photo info"
              "goal goal" !important;
            gap: 12px !important;
            align-items: start !important;
          }
          .analytics-article-hero-main:not(:has(.analytics-article-photo)) {
            grid-template-columns: minmax(0, 1fr) !important;
            grid-template-areas:
              "info"
              "goal" !important;
          }
          .analytics-article-photo {
            grid-area: photo;
            width: 88px !important;
            min-width: 88px !important;
            min-height: 120px !important;
            align-self: start !important;
          }
          .analytics-article-hero-info {
            grid-area: info;
            min-width: 0 !important;
            overflow-wrap: anywhere;
          }
          .analytics-article-goal {
            grid-area: goal;
            max-width: 100% !important;
            margin-top: 0 !important;
          }
          .analytics-article-goal textarea {
            max-width: 100% !important;
          }
          .analytics-article-bundle {
            flex: 1 1 100% !important;
            flex-direction: column !important;
            align-items: stretch !important;
            height: auto !important;
            min-width: 0 !important;
            max-width: 100%;
            min-height: 0 !important;
            gap: 8px !important;
            padding-top: 10px;
            overflow: hidden;
            border-top: 1px solid ${colors.borderLight};
          }
          .analytics-article-bundle-label {
            writing-mode: horizontal-tb !important;
            transform: none !important;
            width: 100% !important;
            height: auto !important;
            justify-content: flex-start !important;
            font-size: 12px !important;
            line-height: 1.3 !important;
          }
          .analytics-article-bundle-scroll,
          .analytics-article-bundle-scroll > div {
            height: auto !important;
            width: 100% !important;
            max-width: 100% !important;
            min-width: 0 !important;
            overflow: hidden !important;
          }
          .analytics-article-bundle-list {
            display: grid !important;
            grid-template-columns: minmax(0, 1fr) !important;
            width: 100% !important;
            max-width: 100% !important;
            min-width: 0 !important;
            height: auto !important;
            gap: 8px !important;
          }
          .analytics-article-bundle-col {
            display: contents !important;
            width: auto !important;
            height: auto !important;
          }
          .analytics-article-bundle-col > div {
            display: none !important;
          }
          .analytics-article-bundle-item {
            height: auto !important;
            min-height: 52px;
            min-width: 0 !important;
            max-width: 100% !important;
            width: 100% !important;
            flex-shrink: 1 !important;
            overflow: hidden;
            padding: 6px 8px !important;
            border: 1px solid ${colors.borderLight} !important;
            border-radius: 10px !important;
            gap: 8px !important;
          }
          .analytics-article-bundle-item-text {
            min-width: 0 !important;
            overflow: hidden;
          }
          .analytics-article-bundle-title,
          .analytics-article-bundle-meta {
            white-space: normal !important;
            overflow: visible;
            text-overflow: unset;
            overflow-wrap: anywhere;
            word-break: break-word;
          }
          .analytics-article-bundle-thumb {
            width: 44px !important;
            height: 44px !important;
          }
          .analytics-article-funnel-toolbar {
            flex-direction: column;
            align-items: stretch !important;
            gap: 10px !important;
          }
          .analytics-article-funnel-toolbar-left,
          .analytics-article-funnel-actions {
            width: 100%;
            gap: 8px 12px !important;
          }
          .analytics-article-funnel-toolbar-left .analytics-article-range-picker-wrap {
            width: 220px;
            max-width: calc(100% - 96px);
            flex: 0 1 220px;
          }
          .analytics-article-funnel-toolbar-left .analytics-article-range-picker-wrap .ant-picker {
            width: 100%;
          }
          .analytics-article-datepicker-dropdown .ant-picker-panels {
            flex-direction: column !important;
          }
          .analytics-article-datepicker-dropdown .ant-picker-panel-container {
            max-width: calc(100vw - 24px);
          }
          .analytics-article-funnel-toolbar-left {
            flex-direction: column;
            align-items: stretch !important;
          }
          .analytics-article-funnel-period-row {
            width: 100%;
            justify-content: space-between !important;
          }
          .analytics-article-funnel-checks {
            width: 100%;
            display: flex;
            flex-wrap: nowrap;
            align-items: center;
            justify-content: space-between;
            gap: 0 !important;
          }
          .analytics-article-funnel-checks .ant-checkbox-wrapper {
            flex: 1 1 0;
            justify-content: center;
            margin-inline-end: 0 !important;
            white-space: nowrap;
          }
          .analytics-article-funnel-actions {
            display: none !important;
          }
          .analytics-article-funnel-export,
          .analytics-article-export-label,
          .analytics-article-funnel-import {
            display: none !important;
          }
          .analytics-article-funnel-table {
            width: max-content !important;
            min-width: 720px;
            table-layout: auto !important;
          }
          .analytics-article-funnel-table th,
          .analytics-article-funnel-table td {
            width: auto !important;
            min-width: 72px;
          }
          .analytics-article-funnel-table th:first-child,
          .analytics-article-funnel-table td:first-child {
            position: sticky !important;
            left: 0 !important;
            min-width: 56px !important;
            width: 56px !important;
            max-width: 56px !important;
            padding-left: 4px !important;
            padding-right: 4px !important;
            box-sizing: border-box;
            white-space: nowrap;
            box-shadow: 4px 0 8px -4px rgba(15, 23, 42, 0.18);
          }
          .analytics-article-funnel-table th:first-child {
            z-index: 4 !important;
            background-color: ${colors.bgWhite};
          }
          .analytics-article-funnel-table td:first-child {
            z-index: 3 !important;
            background-color: ${colors.bgWhite};
          }
          .analytics-article-funnel-table tr:last-child td:first-child {
            background-color: ${colors.bgGray};
          }
          .analytics-article-campaigns {
            max-width: 100%;
            min-width: 0;
            overflow: hidden;
          }
          .analytics-article-rk-table-wrap {
            max-width: 100%;
            min-width: 0;
            overflow-x: auto;
            -webkit-overflow-scrolling: touch;
          }
          .analytics-article-compare {
            padding: 12px !important;
            margin-bottom: 16px !important;
            box-shadow: none !important;
            max-width: 100%;
            min-width: 0;
            overflow-x: hidden;
          }
          .analytics-article-compare-row {
            flex-direction: column !important;
            gap: 16px !important;
          }
          .analytics-article-compare-funnels {
            flex: 1 1 auto !important;
            width: 100%;
            overflow: visible !important;
          }
          .analytics-article-compare-head {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 10px !important;
          }
          .analytics-article-compare-periods {
            flex-direction: row !important;
            flex-wrap: nowrap !important;
            width: 100%;
            justify-content: stretch !important;
            gap: 8px !important;
          }
          .analytics-article-compare-periods .analytics-article-range-picker-wrap {
            width: 220px;
            max-width: calc(50% - 4px);
            flex: 1 1 0;
            min-width: 0;
          }
          .analytics-article-compare-periods .analytics-article-range-picker-wrap .ant-picker {
            width: 100%;
          }
          .analytics-article-compare-grid {
            grid-template-columns: 1fr !important;
            gap: 16px !important;
          }
          .analytics-article-compare-grid table th,
          .analytics-article-compare-grid table td {
            padding: 8px 6px !important;
          }
          .analytics-article-compare-stocks {
            flex: 1 1 auto !important;
            min-width: 0 !important;
            width: 100%;
            height: auto !important;
            border-left: none !important;
            padding-left: 0 !important;
            padding-top: 16px;
            border-top: 1px solid ${colors.borderLight};
          }
          .analytics-article-compare-stocks-list {
            flex: none !important;
            overflow: visible !important;
            min-height: 0 !important;
            max-height: none !important;
          }
        }
      `}</style>
      <Header
        workContextCabinetSelect={isAdmin ? workContext.workContextCabinetSelectProps : undefined}
        cabinetSelectProps={cabinetSelectProps}
      />
      <Breadcrumbs />
      <div
        className="analytics-article-page"
        style={{ 
        padding: `${spacing.lg} ${spacing.md}`, 
        width: '100%',
        backgroundColor: colors.bgGray,
        minHeight: '100vh'
      }}>
      {/* Шапка артикула: крупное фото вплотную к границам, название, категория·бренд, артикулы; при участии в акции WB — плашка «В акции»; справа — товары в связке */}
      <div
        className="analytics-article-hero"
        style={{
        backgroundColor: colors.bgWhite,
        border: `1px solid ${colors.borderLight}`,
        borderRadius: borderRadius.md,
        padding: spacing.sm,
        marginBottom: spacing.xl,
        boxShadow: shadows.md,
        transition: transitions.normal
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.boxShadow = shadows.lg
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.boxShadow = shadows.md
      }}
      >
        <div
          className="analytics-article-hero-row"
          style={{
          display: 'flex',
          gap: spacing.lg,
          alignItems: 'stretch'
        }}>
          <div
            className="analytics-article-hero-main"
            data-tour-id={ONBOARDING_TARGETS.ARTICLE_HEADER}
            style={{
              display: 'grid',
              gridTemplateColumns: articleHeaderPhotoUrl
                ? `${ARTICLE_HEADER_PHOTO_WIDTH}px minmax(0, 1fr)`
                : 'minmax(0, 1fr)',
              gridTemplateAreas: articleHeaderPhotoUrl
                ? '"photo info" "photo goal"'
                : '"info" "goal"',
              columnGap: spacing.lg,
              rowGap: spacing.sm,
              alignItems: 'stretch',
              minWidth: 0,
              flex: '0 1 auto',
            }}
          >
          {articleHeaderPhotoUrl && (
            <a
              href={productPageUrl ?? article.article.productUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="analytics-article-photo"
              style={{
                display: 'block',
                gridArea: 'photo',
                flexShrink: 0,
                alignSelf: 'stretch',
                width: ARTICLE_HEADER_PHOTO_WIDTH,
                minWidth: ARTICLE_HEADER_PHOTO_WIDTH,
                minHeight: ARTICLE_HEADER_PHOTO_HEIGHT,
                borderRadius: borderRadius.sm,
                overflow: 'hidden',
                border: `1px solid ${colors.borderLight}`,
                cursor: 'pointer',
                transition: transitions.fast,
                backgroundColor: colors.bgWhite,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.opacity = '0.9'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.opacity = '1'
              }}
            >
              <img
                src={articleHeaderPhotoUrl}
                alt={article.article.title}
                style={{
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  objectPosition: 'center',
                }}
                onError={(e) => {
                  e.currentTarget.style.display = 'none'
                }}
              />
            </a>
          )}
          <div className="analytics-article-hero-info" style={{ gridArea: 'info', minWidth: 0 }}>
            <div style={{
              ...typography.body,
              ...FONT_PAGE,
              fontWeight: 700,
              color: colors.textPrimary,
              marginBottom: 4
            }}>
              {article.article.title || '-'}
            </div>
            <div style={{ color: colors.textSecondary, marginBottom: 2, fontSize: 12 }}>
              {[article.article.subjectName, article.article.brand].filter(Boolean).join(' · ') || '-'}
            </div>
            <div style={{ color: colors.textSecondary, marginBottom: 2, fontSize: 12 }}>
              {isOzonCabinet ? 'Product ID:' : 'Артикул WB:'}{' '}
              <a
                href={productPageUrl ?? article.article.productUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: colors.primary, fontWeight: 500 }}
              >
                {article.article.nmId}
              </a>
            </div>
            <div style={{ color: colors.textSecondary, marginBottom: 6, fontSize: 12 }}>
              {isOzonCabinet ? 'Offer ID:' : 'Артикул продавца:'}{' '}
              <span style={{ color: colors.primary, fontWeight: 500 }}>
                {article.article.vendorCode ?? '-'}
              </span>
            </div>
            {article.inWbPromotion && !isOzonCabinet && (
              <span
                title={(article.wbPromotionNames?.length ?? 0) > 0
                  ? (article.wbPromotionNames ?? []).map((n, i) => {
                      const t = article.wbPromotionTypes?.[i]
                      return t ? `${n} (${t})` : n
                    }).join('\n')
                  : undefined}
                style={{
                  display: 'inline-block',
                  padding: '2px 8px',
                  borderRadius: borderRadius.sm,
                  fontSize: 11,
                  fontWeight: 500,
                  backgroundColor: colors.successLight,
                  color: colors.success,
                  cursor: (article.wbPromotionNames?.length ?? 0) > 0 ? 'help' : undefined,
                }}
              >
                В акции
              </span>
            )}
          </div>
            <div
              className="analytics-article-goal"
              style={{
                gridArea: 'goal',
                marginTop: 0,
                maxWidth: 560,
                padding: spacing.sm,
                borderRadius: borderRadius.md,
                backgroundColor: colors.bgGrayLight,
                border: `1px solid ${colors.border}`,
              }}
            >
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: colors.textSecondary,
                  marginBottom: 4,
                }}
              >
                Цель на артикул:
              </div>
              <Input.TextArea
                value={articleGoalDraft}
                onChange={(e) => setArticleGoalDraft(e.target.value)}
                onBlur={() => void persistArticleGoal()}
                disabled={getSelectedCabinetId() == null}
                placeholder={
                  getSelectedCabinetId() == null
                    ? 'Выберите кабинет, чтобы задать цель'
                    : 'Кратко опишите цель по этому артикулу'
                }
                autoSize={{ minRows: 2, maxRows: 8 }}
                maxLength={10000}
                styles={{
                  textarea: {
                    fontSize: 11,
                    lineHeight: 1.45,
                  },
                }}
              />
              {articleGoalSaving && (
                <div style={{ fontSize: 11, color: colors.textMuted, marginTop: 4 }}>Сохранение…</div>
              )}
            </div>
          </div>

          {/* Товары в связке: справа от основного, 2 ряда × колонки, горизонтальный скролл; размер превью — BUNDLE_* константы */}
          {(article.bundleProducts?.length ?? 0) > 0 && !isOzonCabinet && (() => {
            const bundleLinkedH = BUNDLE_LINKED_INNER_HEIGHT_PX
            const rowHeight = Math.floor((bundleLinkedH - BUNDLE_LINKED_ROW_GAP_PX) / 2)
            const bundlePhotoH = rowHeight
            const bundlePhotoW = BUNDLE_THUMB_WIDTH_PX
            const bundleColTextMinW = 152
            const list = article.bundleProducts ?? []
            const pairs: typeof list[] = []
            for (let i = 0; i < list.length; i += 2) pairs.push(list.slice(i, i + 2))
            const bundleScrollAreaHeight = bundleLinkedH + BUNDLE_LINKED_SCROLLBAR_GUTTER_PX
            return (
            <div
              className="analytics-article-bundle"
              style={{
              flex: '1 1 0%',
              minWidth: 0,
              height: bundleScrollAreaHeight,
              display: 'flex',
              alignItems: 'stretch',
              gap: 8
            }}>
              <div
                className="analytics-article-bundle-label"
                style={{
                width: 36,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                fontSize: 11,
                color: colors.textSecondary,
                fontWeight: 500,
                writingMode: 'vertical-rl',
                transform: 'rotate(180deg)',
                textAlign: 'center'
              }}>
                В связке
              </div>
              <div
                className="analytics-article-bundle-scroll"
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  height: bundleScrollAreaHeight,
                }}
              >
                <div
                  style={{
                    height: bundleScrollAreaHeight,
                    overflowX: 'auto',
                    overflowY: 'hidden',
                    WebkitOverflowScrolling: 'touch',
                    paddingRight: 4,
                    scrollbarGutter: 'stable',
                  }}
                >
                  <div
                    className="analytics-article-bundle-list"
                    style={{
                      display: 'flex',
                      flexDirection: 'row',
                      gap: 8,
                      width: 'max-content',
                      height: bundleLinkedH,
                    }}
                  >
                {pairs.map((pair, colIndex) => (
                  <div
                    key={colIndex}
                    className="analytics-article-bundle-col"
                    style={{
                      flexShrink: 0,
                      width: bundlePhotoW + bundleColTextMinW,
                      height: bundleLinkedH,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: BUNDLE_LINKED_ROW_GAP_PX,
                    }}
                  >
                    {pair.map((item) => {
                      const bundleThumbUrl = resolveArticleBundleThumbUrl(item)
                      return (
                      <a
                        key={item.nmId}
                        className="analytics-article-bundle-item"
                        onClick={(e) => {
                          e.preventDefault()
                          navigate(`/analytics/article/${item.nmId}`)
                        }}
                        href={`/analytics/article/${item.nmId}`}
                        style={{
                          flexShrink: 0,
                          height: rowHeight,
                          display: 'flex',
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                          padding: '2px 4px',
                          borderRadius: borderRadius.sm,
                          textDecoration: 'none',
                          color: colors.textPrimary,
                          border: `1px solid transparent`,
                          transition: transitions.fast
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = colors.bgGrayLight
                          e.currentTarget.style.borderColor = colors.borderLight
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = 'transparent'
                          e.currentTarget.style.borderColor = 'transparent'
                        }}
                      >
                        {bundleThumbUrl ? (
                          <img
                            src={bundleThumbUrl}
                            alt=""
                            className="analytics-article-bundle-thumb"
                            style={{
                              width: bundlePhotoW,
                              height: bundlePhotoH,
                              objectFit: 'contain',
                              borderRadius: 4,
                              flexShrink: 0
                            }}
                            onError={(ev) => { ev.currentTarget.style.display = 'none' }}
                          />
                        ) : (
                          <div
                            className="analytics-article-bundle-thumb"
                            style={{ width: bundlePhotoW, height: bundlePhotoH, backgroundColor: colors.bgGrayLight, borderRadius: 4, flexShrink: 0 }}
                          />
                        )}
                        <div className="analytics-article-bundle-item-text" style={{ minWidth: 0, flex: 1, overflow: 'hidden' }}>
                          <div className="analytics-article-bundle-title" style={{ fontSize: 11, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.title || '-'}
                          </div>
                          <div className="analytics-article-bundle-meta" style={{ fontSize: 10, color: colors.textSecondary, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {item.nmId}
                            {item.vendorCode ? ` · ${item.vendorCode}` : ''}
                          </div>
                        </div>
                      </a>
                    )})}
                    {pair.length < 2 && <div style={{ height: rowHeight, flexShrink: 0 }} />}
                  </div>
                ))}
                  </div>
                </div>
              </div>
            </div>
            )
          })() }
        </div>
      </div>

      {/* Блоки воронок */}
      <div
        className="analytics-article-funnels"
        style={{
        backgroundColor: colors.bgWhite,
        border: `1px solid ${colors.borderLight}`,
        borderRadius: borderRadius.md,
        padding: spacing.lg,
        marginBottom: spacing.xl,
        boxShadow: shadows.md,
        transition: transitions.normal
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.boxShadow = shadows.lg
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.boxShadow = shadows.md
      }}
      >
        <div style={{ width: '100%', minWidth: 0, maxWidth: '100%' }}>
          <div
            className="analytics-article-funnel-toolbar"
            style={{
            display: 'flex',
            marginBottom: spacing.md,
            alignItems: 'center',
            gap: spacing.lg,
            flexWrap: 'wrap',
            justifyContent: 'space-between'
          }}>
            <div className="analytics-article-funnel-toolbar-left" style={{ display: 'flex', alignItems: 'center', gap: spacing.lg, flexWrap: 'wrap' }}>
              <div className="analytics-article-funnel-period-row" style={{ display: 'flex', alignItems: 'center', gap: spacing.md, minWidth: 0 }}>
              <div className="analytics-article-range-picker-wrap" style={{ width: 220, maxWidth: '100%' }}>
              <DatePicker.RangePicker
                locale={locale.DatePicker}
                value={dateRange}
                onChange={(dates) => {
                  if (dates && dates[0] && dates[1]) {
                    setDateRange([dates[0], dates[1]])
                  }
                }}
                format="DD.MM.YYYY"
                separator="→"
                style={{ width: '100%' }}
                {...articleRangePickerProps}
              />
              </div>
              <span className="analytics-article-funnel-chart-switch" data-tour-id={ONBOARDING_TARGETS.ARTICLE_CHART} style={{ display: 'flex', alignItems: 'center', gap: spacing.sm, flexShrink: 0, ...typography.body }}>
                <Switch
                  checked={showChart}
                  onChange={setShowChart}
                  size="small"
                />
                <span>График</span>
              </span>
              </div>
              <div className="analytics-article-funnel-checks" data-tour-id={ONBOARDING_TARGETS.ARTICLE_METRICS} style={{ display: 'flex', alignItems: 'center', gap: spacing.lg, flexWrap: 'wrap' }}>
                <Checkbox
                  checked={selectedFunnelKeys.includes('general')}
                  onChange={() => toggleFunnel('general')}
                >
                  Общая
                </Checkbox>
                <Checkbox
                  checked={selectedFunnelKeys.includes('advertising')}
                  onChange={() => toggleFunnel('advertising')}
                >
                  Реклама
                </Checkbox>
                {!isOzonCabinet && (
                  <Checkbox
                    checked={selectedFunnelKeys.includes('pricing')}
                    onChange={() => toggleFunnel('pricing')}
                  >
                    Цены
                  </Checkbox>
                )}
              </div>
            </div>
            <div className="analytics-article-funnel-actions" style={{ display: 'flex', alignItems: 'center', gap: spacing.lg }}>
              <span className="analytics-article-funnel-export">
              <Tooltip title="Выгрузить таблицу воронок за выбранный период в Excel.">
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  onClick={handleExportFunnelsExcel}
                  disabled={!article}
                  data-tour-id={ONBOARDING_TARGETS.ARTICLE_EXPORT}
                >
                  <span className="analytics-article-export-label">Выгрузить</span>
                </Button>
              </Tooltip>
              </span>
              {!isOzonCabinet && (
                <>
                  <input
                    ref={funnelImportInputRef}
                    type="file"
                    accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    style={{ display: 'none' }}
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      event.target.value = ''
                      if (file) {
                        funnelImportMutation.mutate(file)
                      }
                    }}
                  />
                  <Tooltip title="Загрузите выгрузку «Воронка продаж» из ЛК WB (лист «Товары»). Импортируются только строки текущего артикула.">
                    <Button
                      className="analytics-article-funnel-import"
                      icon={<UploadOutlined />}
                      loading={funnelImportMutation.isPending}
                      disabled={!article || funnelImportMutation.isPending}
                      onClick={() => funnelImportInputRef.current?.click()}
                      aria-label="Импорт воронки из Excel"
                    />
                  </Tooltip>
                </>
              )}
            </div>
          </div>
          {selectedFunnel1 ? (
          <div
            ref={funnelTableWrapRef}
            className="analytics-article-funnel-table-wrap"
            style={{
              maxHeight: 438,
              overflowY: 'auto',
              overflowX: 'auto',
              position: 'relative',
            }}
          >
          <table className="analytics-article-funnel-table" style={{ width: '100%', borderCollapse: 'separate', borderSpacing: 0, tableLayout: 'fixed' }}>
            <thead>
              <tr>
                <th style={{
                  textAlign: 'center',
                  padding: '6px 8px',
                  borderBottom: `1px solid ${colors.border}`,
                  borderRight: `2px solid ${colors.border}`,
                  fontSize: '12px',
                  fontWeight: 600,
                  position: 'sticky',
                  top: 0,
                  left: 0,
                  backgroundColor: colors.bgWhite,
                  zIndex: 4,
                  width: '90px',
                  boxShadow: `0 1px 0 0 ${colors.border}`
                }}>
                  Дата
                </th>
                {FUNNELS[selectedFunnel1].metrics.map((metric, index) => {
                  const isGeneralFunnel = selectedFunnel1 === 'general'
                  const isAdvertisingFunnel = selectedFunnel1 === 'advertising'
                  const len2 = selectedFunnel2 ? FUNNELS[selectedFunnel2].metrics.length : 0
                  const len3 = selectedFunnel3 ? FUNNELS[selectedFunnel3].metrics.length : 0
                  const totalCols = FUNNELS[selectedFunnel1].metrics.length + len2 + len3
                  const isLastInFunnel1 = index === FUNNELS[selectedFunnel1].metrics.length - 1
                  const borderRight = !isLastInFunnel1 ? `1px solid ${colors.border}` : (!selectedFunnel2 && !selectedFunnel3) ? 'none' : `2px solid ${colors.border}`
                  return (
                    <th
                      key={metric.key}
                      title="Клик — выделить столбец; в ячейках — протащите мышь по вертикали"
                      onMouseDown={(e) => onMetricHeaderMouseDown(metric.key, e)}
                      style={{
                      textAlign: 'center',
                      padding: '4px 6px',
                      borderBottom: `1px solid ${colors.border}`,
                      boxShadow: `0 1px 0 0 ${colors.border}`,
                      borderRight,
                      fontSize: '10px',
                      fontWeight: 600,
                      whiteSpace: 'pre-line',
                      lineHeight: 1.2,
                      backgroundColor: isGeneralFunnel ? colors.funnelBg : isAdvertisingFunnel ? colors.advertisingBg : colors.pricingBg,
                      width: totalCols ? `${100 / totalCols}%` : undefined,
                      position: 'sticky',
                      top: 0,
                      zIndex: 2,
                      cursor: 'cell',
                    }}>
                      {moneyMetricName(metric.name)}
                    </th>
                  )
                })}
                {selectedFunnel2 && FUNNELS[selectedFunnel2].metrics.map((metric, index) => {
                  const isGeneralFunnel = selectedFunnel2 === 'general'
                  const isAdvertisingFunnel = selectedFunnel2 === 'advertising'
                  const len1 = FUNNELS[selectedFunnel1].metrics.length
                  const len3 = selectedFunnel3 ? FUNNELS[selectedFunnel3].metrics.length : 0
                  const totalCols = len1 + FUNNELS[selectedFunnel2].metrics.length + len3
                  const isLastInFunnel2 = index === FUNNELS[selectedFunnel2].metrics.length - 1
                  const borderRight = !isLastInFunnel2 ? `1px solid ${colors.border}` : !selectedFunnel3 ? 'none' : `2px solid ${colors.border}`
                  return (
                    <th
                      key={metric.key}
                      title="Клик — выделить столбец; в ячейках — протащите мышь по вертикали"
                      onMouseDown={(e) => onMetricHeaderMouseDown(metric.key, e)}
                      style={{
                      textAlign: 'center',
                      padding: '4px 6px',
                      borderBottom: `1px solid ${colors.border}`,
                      boxShadow: `0 1px 0 0 ${colors.border}`,
                      borderRight,
                      fontSize: '10px',
                      fontWeight: 600,
                      whiteSpace: 'pre-line',
                      lineHeight: 1.2,
                      backgroundColor: isGeneralFunnel ? colors.funnelBg : isAdvertisingFunnel ? colors.advertisingBg : colors.pricingBg,
                      width: `${100 / totalCols}%`,
                      position: 'sticky',
                      top: 0,
                      zIndex: 2,
                      cursor: 'cell',
                    }}>
                      {moneyMetricName(metric.name)}
                    </th>
                  )
                })}
                {selectedFunnel3 && FUNNELS[selectedFunnel3].metrics.map((metric, index) => {
                  const isGeneralFunnel = selectedFunnel3 === 'general'
                  const isAdvertisingFunnel = selectedFunnel3 === 'advertising'
                  const len1 = FUNNELS[selectedFunnel1].metrics.length
                  const len2 = FUNNELS[selectedFunnel2].metrics.length
                  const len3 = FUNNELS[selectedFunnel3].metrics.length
                  const totalCols = len1 + len2 + len3
                  const isLastInFunnel3 = index === len3 - 1
                  return (
                    <th
                      key={metric.key}
                      title="Клик — выделить столбец; в ячейках — протащите мышь по вертикали"
                      onMouseDown={(e) => onMetricHeaderMouseDown(metric.key, e)}
                      style={{
                      textAlign: 'center',
                      padding: '4px 6px',
                      borderBottom: `1px solid ${colors.border}`,
                      boxShadow: `0 1px 0 0 ${colors.border}`,
                      borderRight: isLastInFunnel3 ? 'none' : `1px solid ${colors.border}`,
                      fontSize: '10px',
                      fontWeight: 600,
                      whiteSpace: 'pre-line',
                      lineHeight: 1.2,
                      backgroundColor: isGeneralFunnel ? colors.funnelBg : isAdvertisingFunnel ? colors.advertisingBg : colors.pricingBg,
                      width: `${100 / totalCols}%`,
                      position: 'sticky',
                      top: 0,
                      zIndex: 2,
                      cursor: 'cell',
                    }}>
                      {moneyMetricName(metric.name)}
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody>
              {rangeDatesDesc.map((date, dateIndex) => {
                const isGeneralFunnel1 = selectedFunnel1 === 'general'
                const isAdvertisingFunnel1 = selectedFunnel1 === 'advertising'
                const isGeneralFunnel2 = selectedFunnel2 === 'general'
                const isAdvertisingFunnel2 = selectedFunnel2 === 'advertising'
                const isGeneralFunnel3 = selectedFunnel3 === 'general'
                const isAdvertisingFunnel3 = selectedFunnel3 === 'advertising'
                const len1 = FUNNELS[selectedFunnel1].metrics.length
                const len2 = selectedFunnel2 ? FUNNELS[selectedFunnel2].metrics.length : 0
                const getHoverBg = (funnelKey: FunnelKey) =>
                  funnelKey === 'general' ? colors.funnelBgHover : funnelKey === 'advertising' ? colors.advertisingBgHover : colors.pricingBgHover
                const getBg = (funnelKey: FunnelKey) =>
                  funnelKey === 'general' ? colors.funnelBg : funnelKey === 'advertising' ? colors.advertisingBg : colors.pricingBg
                const getFunnelKey = (cellIndex: number): FunnelKey => {
                  if (cellIndex <= len1) return selectedFunnel1
                  if (cellIndex <= len1 + len2) return selectedFunnel2!
                  return selectedFunnel3!
                }
                return (
                  <tr 
                    key={date}
                    style={{
                      transition: transitions.fast,
                      backgroundColor: 'transparent'
                    }}
                    onMouseEnter={(e) => {
                      const row = e.currentTarget
                      row.style.backgroundColor = colors.bgGrayLight
                      Array.from(row.querySelectorAll('td')).forEach((cell: Element, cellIndex: number) => {
                        const td = cell as HTMLElement
                        if (cellIndex === 0) {
                          td.style.backgroundColor = getHoverBg(selectedFunnel1)
                        } else {
                          td.style.backgroundColor = getHoverBg(getFunnelKey(cellIndex))
                        }
                      })
                    }}
                    onMouseLeave={(e) => {
                      const row = e.currentTarget
                      row.style.backgroundColor = 'transparent'
                      Array.from(row.querySelectorAll('td')).forEach((cell: Element, cellIndex: number) => {
                        const td = cell as HTMLElement
                        if (cellIndex === 0) {
                          td.style.backgroundColor = colors.bgWhite
                        } else {
                          td.style.backgroundColor = getBg(getFunnelKey(cellIndex))
                        }
                      })
                    }}
                  >
                    <td style={{
                      padding: '6px 8px',
                      borderTop: dateIndex === 0 ? 'none' : undefined,
                      borderBottom: `1px solid ${colors.border}`,
                      borderRight: `2px solid ${colors.border}`,
                      fontSize: '12px',
                      fontWeight: 500,
                      position: 'sticky',
                      left: 0,
                      backgroundColor: colors.bgWhite,
                      zIndex: 3
                    }}
                    title={dayjs(date).format('DD.MM.YYYY')}
                    >
                      {dayjs(date).format(funnelDateFormat)}
                    </td>
                    {FUNNELS[selectedFunnel1].metrics.map((metric, index) => {
                      const value = getMetricValueForDate(metric.key, date)
                      const change = getMetricChangeVsPreviousDayDesc(dateIndex, metric.key)
                      const isPercent = metric.key.includes('conversion') || metric.key === 'ctr' || metric.key === 'drr' || metric.key === 'seller_discount' || metric.key === 'wb_club_discount' || metric.key === 'spp_percent'
                      const isCurrency = metric.key.includes('price') || metric.key === 'orders_amount' || metric.key === 'costs' || metric.key === 'cpc' || metric.key === 'cpo' || metric.key === 'spp_amount'
                      const showChangeNumber = METRICS_WITH_CHANGE_NUMBER.includes(metric.key)
                      const lowerIsBetter = ['cpc', 'cpo', 'costs', 'drr'].includes(metric.key)
                      const changeColor = change !== null && change !== 0 ? (lowerIsBetter ? (change < 0 ? colors.success : colors.error) : (change > 0 ? colors.success : colors.error)) : undefined
                      const isLast1 = index === len1 - 1
                      const borderRight1 = !isLast1 ? `1px solid ${colors.border}` : (!selectedFunnel2 && !selectedFunnel3) ? 'none' : `2px solid ${colors.border}`
                      const statSel = isFunnelStatMetricCellSelected(metric.key, dateIndex)
                      return (
                        <td
                          key={metric.key}
                          data-funnel-stat-metric={metric.key}
                          data-funnel-stat-row={dateIndex}
                          onMouseDown={(e) => onMetricCellMouseDown(metric.key, dateIndex, e)}
                          style={{
                          textAlign: 'center',
                          padding: '4px 6px',
                          borderTop: dateIndex === 0 ? 'none' : undefined,
                          borderBottom: `1px solid ${colors.border}`,
                          borderRight: borderRight1,
                          backgroundColor: isGeneralFunnel1 ? colors.funnelBg : isAdvertisingFunnel1 ? colors.advertisingBg : colors.pricingBg,
                          fontSize: '11px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          transition: transitions.fast,
                          position: 'relative',
                          cursor: 'cell',
                          boxShadow: statSel ? `inset 0 0 0 2px ${colors.primary}` : undefined,
                        }}>
                          {value === null ? '-' : (
                            isPercent ? formatPercent(value) :
                            isCurrency ? formatCurrency(value) :
                            formatValue(value)
                          )}
                          {change !== null && change !== 0 && changeColor && (
                            <div style={{
                              position: 'absolute',
                              top: 1,
                              right: 2,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 0,
                              fontSize: '9px',
                              fontWeight: 600,
                              color: changeColor,
                              lineHeight: 1
                            }}>
                              {showChangeNumber && (
                                <span>{change > 0 ? '+' : ''}{change}</span>
                              )}
                              {change > 0 ? <ArrowUpOutlined style={{ fontSize: '9px' }} /> : <ArrowDownOutlined style={{ fontSize: '9px' }} />}
                            </div>
                          )}
                        </td>
                      )
                    })}
                    {selectedFunnel2 && FUNNELS[selectedFunnel2].metrics.map((metric, index) => {
                      const value = getMetricValueForDate(metric.key, date)
                      const change = getMetricChangeVsPreviousDayDesc(dateIndex, metric.key)
                      const isPercent = metric.key.includes('conversion') || metric.key === 'ctr' || metric.key === 'drr' || metric.key === 'seller_discount' || metric.key === 'wb_club_discount' || metric.key === 'spp_percent'
                      const isCurrency = metric.key.includes('price') || metric.key === 'orders_amount' || metric.key === 'costs' || metric.key === 'cpc' || metric.key === 'cpo' || metric.key === 'spp_amount'
                      const showChangeNumber = METRICS_WITH_CHANGE_NUMBER.includes(metric.key)
                      const lowerIsBetter = ['cpc', 'cpo', 'costs', 'drr'].includes(metric.key)
                      const changeColor = change !== null && change !== 0 ? (lowerIsBetter ? (change < 0 ? colors.success : colors.error) : (change > 0 ? colors.success : colors.error)) : undefined
                      const isLast2 = index === FUNNELS[selectedFunnel2].metrics.length - 1
                      const borderRight2 = !isLast2 ? `1px solid ${colors.border}` : !selectedFunnel3 ? 'none' : `2px solid ${colors.border}`
                      const statSel2 = isFunnelStatMetricCellSelected(metric.key, dateIndex)
                      return (
                        <td
                          key={metric.key}
                          data-funnel-stat-metric={metric.key}
                          data-funnel-stat-row={dateIndex}
                          onMouseDown={(e) => onMetricCellMouseDown(metric.key, dateIndex, e)}
                          style={{
                          textAlign: 'center',
                          padding: '4px 6px',
                          borderTop: dateIndex === 0 ? 'none' : undefined,
                          borderBottom: `1px solid ${colors.border}`,
                          borderRight: borderRight2,
                          backgroundColor: isGeneralFunnel2 ? colors.funnelBg : isAdvertisingFunnel2 ? colors.advertisingBg : colors.pricingBg,
                          fontSize: '11px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          transition: transitions.fast,
                          position: 'relative',
                          cursor: 'cell',
                          boxShadow: statSel2 ? `inset 0 0 0 2px ${colors.primary}` : undefined,
                        }}>
                          {value === null ? '-' : (
                            isPercent ? formatPercent(value) :
                            isCurrency ? formatCurrency(value) :
                            formatValue(value)
                          )}
                          {change !== null && change !== 0 && changeColor && (
                            <div style={{
                              position: 'absolute',
                              top: 1,
                              right: 2,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 0,
                              fontSize: '9px',
                              fontWeight: 600,
                              color: changeColor,
                              lineHeight: 1
                            }}>
                              {showChangeNumber && (
                                <span>{change > 0 ? '+' : ''}{change}</span>
                              )}
                              {change > 0 ? <ArrowUpOutlined style={{ fontSize: '9px' }} /> : <ArrowDownOutlined style={{ fontSize: '9px' }} />}
                            </div>
                          )}
                        </td>
                      )
                    })}
                    {selectedFunnel3 && FUNNELS[selectedFunnel3].metrics.map((metric, index) => {
                      const value = getMetricValueForDate(metric.key, date)
                      const change = getMetricChangeVsPreviousDayDesc(dateIndex, metric.key)
                      const isPercent = metric.key.includes('conversion') || metric.key === 'ctr' || metric.key === 'drr' || metric.key === 'seller_discount' || metric.key === 'wb_club_discount' || metric.key === 'spp_percent'
                      const isCurrency = metric.key.includes('price') || metric.key === 'orders_amount' || metric.key === 'costs' || metric.key === 'cpc' || metric.key === 'cpo' || metric.key === 'spp_amount'
                      const showChangeNumber = METRICS_WITH_CHANGE_NUMBER.includes(metric.key)
                      const lowerIsBetter = ['cpc', 'cpo', 'costs', 'drr'].includes(metric.key)
                      const changeColor = change !== null && change !== 0 ? (lowerIsBetter ? (change < 0 ? colors.success : colors.error) : (change > 0 ? colors.success : colors.error)) : undefined
                      const statSel3 = isFunnelStatMetricCellSelected(metric.key, dateIndex)
                      return (
                        <td
                          key={metric.key}
                          data-funnel-stat-metric={metric.key}
                          data-funnel-stat-row={dateIndex}
                          onMouseDown={(e) => onMetricCellMouseDown(metric.key, dateIndex, e)}
                          style={{
                          textAlign: 'center',
                          padding: '4px 6px',
                          borderTop: dateIndex === 0 ? 'none' : undefined,
                          borderBottom: `1px solid ${colors.border}`,
                          borderRight: index === FUNNELS[selectedFunnel3].metrics.length - 1 ? 'none' : `1px solid ${colors.border}`,
                          backgroundColor: isGeneralFunnel3 ? colors.funnelBg : isAdvertisingFunnel3 ? colors.advertisingBg : colors.pricingBg,
                          fontSize: '11px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          transition: transitions.fast,
                          position: 'relative',
                          cursor: 'cell',
                          boxShadow: statSel3 ? `inset 0 0 0 2px ${colors.primary}` : undefined,
                        }}>
                          {value === null ? '-' : (
                            isPercent ? formatPercent(value) :
                            isCurrency ? formatCurrency(value) :
                            formatValue(value)
                          )}
                          {change !== null && change !== 0 && changeColor && (
                            <div style={{
                              position: 'absolute',
                              top: 1,
                              right: 2,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 0,
                              fontSize: '9px',
                              fontWeight: 600,
                              color: changeColor,
                              lineHeight: 1
                            }}>
                              {showChangeNumber && (
                                <span>{change > 0 ? '+' : ''}{change}</span>
                              )}
                              {change > 0 ? <ArrowUpOutlined style={{ fontSize: '9px' }} /> : <ArrowDownOutlined style={{ fontSize: '9px' }} />}
                            </div>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
              {/* Строка "Весь период" */}
              <tr style={{
                backgroundColor: colors.bgGray
              }}>
                <td style={{
                  padding: '6px 8px',
                  borderBottom: `1px solid ${colors.border}`,
                  borderRight: `2px solid ${colors.border}`,
                  borderTop: `2px solid ${colors.border}`,
                  fontSize: '12px',
                  fontWeight: 700,
                  position: 'sticky',
                  left: 0,
                  backgroundColor: colors.bgGray,
                  zIndex: 3
                }}
                title="Весь период"
                >
                  {isNarrow ? 'Итого' : 'Весь период'}
                </td>
                {FUNNELS[selectedFunnel1].metrics.map((metric, index) => {
                  const totalValue = getMetricTotalForPeriod(metric.key)
                  const isPercent = metric.key.includes('conversion') || metric.key === 'ctr' || metric.key === 'drr' || metric.key === 'seller_discount' || metric.key === 'wb_club_discount' || metric.key === 'spp_percent'
                  const isCurrency = metric.key.includes('price') || metric.key === 'orders_amount' || metric.key === 'costs' || metric.key === 'cpc' || metric.key === 'cpo' || metric.key === 'spp_amount'
                  const isLast1 = index === FUNNELS[selectedFunnel1].metrics.length - 1
                  const borderRight1 = !isLast1 ? `1px solid ${colors.border}` : (!selectedFunnel2 && !selectedFunnel3) ? 'none' : `2px solid ${colors.border}`
                  return (
                    <td key={metric.key} style={{
                      textAlign: 'center',
                      padding: '4px 6px',
                      borderBottom: `1px solid ${colors.border}`,
                      borderTop: `2px solid ${colors.border}`,
                      borderRight: borderRight1,
                      backgroundColor: colors.bgGray,
                      fontSize: '11px',
                      fontWeight: 500
                    }}>
                      {totalValue === null ? '-' : (
                        isPercent ? formatPercent(totalValue) :
                        isCurrency ? formatCurrency(totalValue) :
                        formatValue(totalValue)
                      )}
                    </td>
                  )
                })}
                {selectedFunnel2 && FUNNELS[selectedFunnel2].metrics.map((metric, index) => {
                  const totalValue = getMetricTotalForPeriod(metric.key)
                  const isPercent = metric.key.includes('conversion') || metric.key === 'ctr' || metric.key === 'drr' || metric.key === 'seller_discount' || metric.key === 'wb_club_discount' || metric.key === 'spp_percent'
                  const isCurrency = metric.key.includes('price') || metric.key === 'orders_amount' || metric.key === 'costs' || metric.key === 'cpc' || metric.key === 'cpo' || metric.key === 'spp_amount'
                  const isLast2 = index === FUNNELS[selectedFunnel2].metrics.length - 1
                  const borderRight2 = !isLast2 ? `1px solid ${colors.border}` : !selectedFunnel3 ? 'none' : `2px solid ${colors.border}`
                  return (
                    <td key={metric.key} style={{
                      textAlign: 'center',
                      padding: '4px 6px',
                      borderBottom: `1px solid ${colors.border}`,
                      borderTop: `2px solid ${colors.border}`,
                      borderRight: borderRight2,
                      backgroundColor: colors.bgGray,
                      fontSize: '11px',
                      fontWeight: 500
                    }}>
                      {totalValue === null ? '-' : (
                        isPercent ? formatPercent(totalValue) :
                        isCurrency ? formatCurrency(totalValue) :
                        formatValue(totalValue)
                      )}
                    </td>
                  )
                })}
                {selectedFunnel3 && FUNNELS[selectedFunnel3].metrics.map((metric, index) => {
                  const totalValue = getMetricTotalForPeriod(metric.key)
                  const isPercent = metric.key.includes('conversion') || metric.key === 'ctr' || metric.key === 'drr' || metric.key === 'seller_discount' || metric.key === 'wb_club_discount' || metric.key === 'spp_percent'
                  const isCurrency = metric.key.includes('price') || metric.key === 'orders_amount' || metric.key === 'costs' || metric.key === 'cpc' || metric.key === 'cpo' || metric.key === 'spp_amount'
                  return (
                    <td key={metric.key} style={{
                      textAlign: 'center',
                      padding: '4px 6px',
                      borderBottom: `1px solid ${colors.border}`,
                      borderTop: `2px solid ${colors.border}`,
                      borderRight: index === FUNNELS[selectedFunnel3].metrics.length - 1 ? 'none' : `1px solid ${colors.border}`,
                      backgroundColor: colors.bgGray,
                      fontSize: '11px',
                      fontWeight: 500
                    }}>
                      {totalValue === null ? '-' : (
                        isPercent ? formatPercent(totalValue) :
                        isCurrency ? formatCurrency(totalValue) :
                        formatValue(totalValue)
                      )}
                    </td>
                  )
                })}
              </tr>
            </tbody>
          </table>
          {renderFunnelStatFloat()}
          </div>
          ) : (
            <div style={{ ...typography.body,
                  ...FONT_PAGE, color: colors.textSecondary, textAlign: 'center', padding: spacing.xl }}>
              Выберите до 3 воронок (Общая, Реклама, Цены)
            </div>
          )}
        </div>
      </div>

      {/* График (виден при включённом тумблере «График») */}
      {showChart && article && article.dailyData && article.dailyData.length > 0 && (
        <AnalyticsChart 
          dailyData={article.dailyData} 
          nmId={Number(nmId)}
          sellerId={getSelectedSellerId()}
          dateRange={dateRange}
          onDateRangeChange={setDateRange}
          moneySuffix={moneySuffix}
        />
      )}

      {/* Сравнение периодов и остатки */}
      {article && period1Data && period2Data && (() => {
        const allStocks = stocksFulfillment === 'FBS' ? (article?.fbsStocks ?? []) : (article?.stocks ?? [])
        return (
          <div
            className="analytics-article-compare"
            style={{
            backgroundColor: colors.bgWhite,
            border: `1px solid ${colors.borderLight}`,
            borderRadius: borderRadius.md,
            padding: spacing.lg,
            marginBottom: spacing.xl,
            boxShadow: shadows.md,
            transition: transitions.normal,
            display: 'flex',
            flexDirection: 'column',
            width: '100%'
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.boxShadow = shadows.lg
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.boxShadow = shadows.md
          }}
          >
            {/* Внутренний контейнер с двумя колонками */}
            <div
              className="analytics-article-compare-row"
              style={{
              display: 'flex',
              gap: spacing.lg,
              alignItems: 'stretch'
            }}>
              {/* Левая колонка: Сравнение периодов */}
              <div
                className="analytics-article-compare-funnels"
                style={{
                flex: '0 1 75%',
                display: 'flex',
                flexDirection: 'column',
                minWidth: 0,
                overflow: 'hidden'
              }}>
              {/* Заголовок и периоды в одной строке */}
              <div
                className="analytics-article-compare-head"
                style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: spacing.sm,
                gap: spacing.lg,
                flexWrap: 'wrap'
              }}>
                <h2 style={{ 
                  ...typography.h2,
                  ...FONT_PAGE, 
                  margin: 0,
                  flex: '0 0 auto',
                  fontSize: '16px',
                  lineHeight: '1.4',
                  color: colors.textPrimary
                }}>
                  Сравнение периодов
                </h2>
                
                <div
                  className="analytics-article-compare-periods"
                  data-tour-id={ONBOARDING_TARGETS.ARTICLE_COMPARE}
                  style={{
                  display: 'flex',
                  gap: spacing.lg,
                  alignItems: 'center',
                  flex: '1 1 auto',
                  justifyContent: 'flex-end'
                }}>
                  <div className="analytics-article-range-picker-wrap" style={{ width: 220, maxWidth: '100%' }}>
                  <DatePicker.RangePicker
                    locale={locale.DatePicker}
                    value={period1}
                    onChange={(dates) => {
                      if (dates && dates[0] && dates[1]) {
                        setPeriod1([dates[0], dates[1]])
                      }
                    }}
                    format="DD.MM.YYYY"
                    separator="→"
                    style={{ width: '100%' }}
                    {...articleRangePickerProps}
                  />
                  </div>
                  <div className="analytics-article-range-picker-wrap" style={{ width: 220, maxWidth: '100%' }}>
                  <DatePicker.RangePicker
                    locale={locale.DatePicker}
                    value={period2}
                    onChange={(dates) => {
                      if (dates && dates[0] && dates[1]) {
                        setPeriod2([dates[0], dates[1]])
                      }
                    }}
                    format="DD.MM.YYYY"
                    separator="→"
                    style={{ width: '100%' }}
                    {...articleRangePickerProps}
                  />
                  </div>
                </div>
              </div>

              <div
                className="analytics-article-compare-grid"
                style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: spacing.lg,
                alignContent: 'start'
              }}>
            {/* Сравнение по общей воронке */}
            <div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ backgroundColor: colors.funnelBg }}>
                  <th style={{
                    textAlign: 'left',
                    padding: spacing.md,
                    borderBottom: `2px solid ${colors.borderHeader}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    fontWeight: 600,
                    width: '35%'
                  }}>
                    Общая воронка
                  </th>
                  <th style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `2px solid ${colors.borderHeader}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    fontWeight: 600,
                    backgroundColor: colors.bgGrayLight,
                    width: '22%'
                  }}>
                    {period1[0].format('DD.MM')} - {period1[1].format('DD.MM')}
                  </th>
                  <th style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `2px solid ${colors.borderHeader}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    fontWeight: 600,
                    backgroundColor: colors.bgGrayLight,
                    width: '22%'
                  }}>
                    {period2[0].format('DD.MM')} - {period2[1].format('DD.MM')}
                  </th>
                  <th style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `2px solid ${colors.borderHeader}`,
                    borderLeft: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    fontWeight: 600,
                    backgroundColor: colors.bgGrayLight,
                    width: '21%'
                  }}>
                    Разница
                  </th>
                </tr>
              </thead>
              <tbody>
                {/* Переходы в карточку */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.funnelBgHover
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = colors.funnelBgHover
                    })
                  }}
                  onMouseLeave={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.bgWhite
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = 'transparent'
                    })
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    Переходы в карточку
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatValue(period1Data.transitions)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatValue(period2Data.transitions)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.transitions, period2Data.transitions)
                      if (diff === null) return colors.textPrimary
                      return diff > 0 ? colors.success : diff < 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.transitions, period2Data.transitions) !== null 
                      ? `${calculateDifference(period1Data.transitions, period2Data.transitions)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.transitions, period2Data.transitions)!)}`
                      : '-'}
                  </td>
                </tr>
                {/* Положили в корзину */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = colors.funnelBgHover
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = colors.bgWhite
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    Положили в корзину
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatValue(period1Data.cart)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatValue(period2Data.cart)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.cart, period2Data.cart)
                      if (diff === null) return colors.textPrimary
                      return diff > 0 ? colors.success : diff < 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.cart, period2Data.cart) !== null 
                      ? `${calculateDifference(period1Data.cart, period2Data.cart)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.cart, period2Data.cart)!)}`
                      : '-'}
                  </td>
                </tr>
                {/* Заказали товаров */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = colors.funnelBgHover
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = colors.bgWhite
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    Заказали товаров
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatValue(period1Data.orders)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatValue(period2Data.orders)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.orders, period2Data.orders)
                      if (diff === null) return colors.textPrimary
                      return diff > 0 ? colors.success : diff < 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.orders, period2Data.orders) !== null 
                      ? `${calculateDifference(period1Data.orders, period2Data.orders)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.orders, period2Data.orders)!)}`
                      : '-'}
                  </td>
                </tr>
                {/* Заказали на сумму */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = colors.funnelBgHover
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = colors.bgWhite
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    Заказали на сумму
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatCurrency(period1Data.ordersAmount)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatCurrency(period2Data.ordersAmount)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.ordersAmount, period2Data.ordersAmount, 2)
                      if (diff === null) return colors.textPrimary
                      return diff > 0 ? colors.success : diff < 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.ordersAmount, period2Data.ordersAmount, 2) !== null 
                      ? `${calculateDifference(period1Data.ordersAmount, period2Data.ordersAmount, 2)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.ordersAmount, period2Data.ordersAmount, 2)!)}`
                      : '-'}
                  </td>
                </tr>
                {/* Конверсия в корзину */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = colors.funnelBgHover
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = colors.bgWhite
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    Конверсия в корзину
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period1Data.cartConversion !== null ? formatPercent(period1Data.cartConversion) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period2Data.cartConversion !== null ? formatPercent(period2Data.cartConversion) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.cartConversion, period2Data.cartConversion, undefined, true)
                      if (diff === null) return colors.textPrimary
                      return diff > 0 ? colors.success : diff < 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.cartConversion, period2Data.cartConversion, undefined, true) !== null 
                      ? `${calculateDifference(period1Data.cartConversion, period2Data.cartConversion, undefined, true)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.cartConversion, period2Data.cartConversion, undefined, true)!)}`
                      : '-'}
                  </td>
                </tr>
                {/* Конверсия в заказ */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = colors.funnelBgHover
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = colors.bgWhite
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    Конверсия в заказ
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period1Data.orderConversion !== null ? formatPercent(period1Data.orderConversion) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period2Data.orderConversion !== null ? formatPercent(period2Data.orderConversion) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.orderConversion, period2Data.orderConversion, undefined, true)
                      if (diff === null) return colors.textPrimary
                      return diff > 0 ? colors.success : diff < 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.orderConversion, period2Data.orderConversion, undefined, true) !== null 
                      ? `${calculateDifference(period1Data.orderConversion, period2Data.orderConversion, undefined, true)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.orderConversion, period2Data.orderConversion, undefined, true)!)}`
                      : '-'}
                  </td>
                </tr>
              </tbody>
              </table>
            </div>

            {/* Сравнение по рекламе */}
            <div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ backgroundColor: colors.advertisingBg }}>
                  <th style={{
                    textAlign: 'left',
                    padding: spacing.md,
                    borderBottom: `2px solid ${colors.borderHeader}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    fontWeight: 600,
                    width: '35%'
                  }}>
                    Рекламная воронка
                  </th>
                  <th style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `2px solid ${colors.borderHeader}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    fontWeight: 600,
                    backgroundColor: colors.advertisingBg,
                    width: '22%'
                  }}>
                    {period1[0].format('DD.MM')} - {period1[1].format('DD.MM')}
                  </th>
                  <th style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `2px solid ${colors.borderHeader}`,
                    borderLeft: `1px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    fontWeight: 600,
                    backgroundColor: colors.advertisingBg,
                    width: '22%'
                  }}>
                    {period2[0].format('DD.MM')} - {period2[1].format('DD.MM')}
                  </th>
                  <th style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `2px solid ${colors.borderHeader}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    fontWeight: 600,
                    backgroundColor: colors.advertisingBg,
                    width: '21%'
                  }}>
                    Разница
                  </th>
                </tr>
              </thead>
              <tbody>
                {/* Просмотры */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.advertisingBgHover
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = colors.advertisingBgHover
                    })
                  }}
                  onMouseLeave={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.bgWhite
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = 'transparent'
                    })
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    Просмотры
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatValue(period1Data.views)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatValue(period2Data.views)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.views, period2Data.views)
                      if (diff === null) return colors.textPrimary
                      return diff > 0 ? colors.success : diff < 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.views, period2Data.views) !== null 
                      ? `${calculateDifference(period1Data.views, period2Data.views)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.views, period2Data.views)!)}`
                      : '-'}
                  </td>
                </tr>
                {/* Клики */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.advertisingBgHover
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = colors.advertisingBgHover
                    })
                  }}
                  onMouseLeave={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.bgWhite
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = 'transparent'
                    })
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    Клики
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatValue(period1Data.clicks)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {formatValue(period2Data.clicks)}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.clicks, period2Data.clicks)
                      if (diff === null) return colors.textPrimary
                      return diff > 0 ? colors.success : diff < 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.clicks, period2Data.clicks) !== null 
                      ? `${calculateDifference(period1Data.clicks, period2Data.clicks)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.clicks, period2Data.clicks)!)}`
                      : '-'}
                  </td>
                </tr>
                {/* Затраты */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.advertisingBgHover
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = colors.advertisingBgHover
                    })
                  }}
                  onMouseLeave={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.bgWhite
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = 'transparent'
                    })
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    Затраты
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period1Data.costs !== null ? formatCurrency(period1Data.costs) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period2Data.costs !== null ? formatCurrency(period2Data.costs) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.costs, period2Data.costs, 2)
                      if (diff === null) return colors.textPrimary
                      return diff < 0 ? colors.success : diff > 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.costs, period2Data.costs, 2) !== null 
                      ? `${calculateDifference(period1Data.costs, period2Data.costs, 2)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.costs, period2Data.costs, 2)!)}`
                      : '-'}
                  </td>
                </tr>
                {/* CPC */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.advertisingBgHover
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = colors.advertisingBgHover
                    })
                  }}
                  onMouseLeave={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.bgWhite
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = 'transparent'
                    })
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    СРС
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period1Data.cpc !== null ? formatCurrency(period1Data.cpc) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period2Data.cpc !== null ? formatCurrency(period2Data.cpc) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.cpc, period2Data.cpc)
                      if (diff === null) return colors.textPrimary
                      return diff < 0 ? colors.success : diff > 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.cpc, period2Data.cpc) !== null 
                      ? `${calculateDifference(period1Data.cpc, period2Data.cpc)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.cpc, period2Data.cpc)!)}`
                      : '-'}
                  </td>
                </tr>
                {/* CTR */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.advertisingBgHover
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = colors.advertisingBgHover
                    })
                  }}
                  onMouseLeave={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.bgWhite
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = 'transparent'
                    })
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    CTR
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period1Data.ctr !== null ? formatPercent(period1Data.ctr) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period2Data.ctr !== null ? formatPercent(period2Data.ctr) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.ctr, period2Data.ctr, undefined, true)
                      if (diff === null) return colors.textPrimary
                      return diff > 0 ? colors.success : diff < 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.ctr, period2Data.ctr, undefined, true) !== null 
                      ? `${calculateDifference(period1Data.ctr, period2Data.ctr, undefined, true)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.ctr, period2Data.ctr, undefined, true)!)}`
                      : '-'}
                  </td>
                </tr>
                {/* CPO */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.advertisingBgHover
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = colors.advertisingBgHover
                    })
                  }}
                  onMouseLeave={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.bgWhite
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = 'transparent'
                    })
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    СРО
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period1Data.cpo !== null ? formatCurrency(period1Data.cpo) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period2Data.cpo !== null ? formatCurrency(period2Data.cpo) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.cpo, period2Data.cpo, 2)
                      if (diff === null) return colors.textPrimary
                      return diff < 0 ? colors.success : diff > 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.cpo, period2Data.cpo, 2) !== null 
                      ? `${calculateDifference(period1Data.cpo, period2Data.cpo, 2)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.cpo, period2Data.cpo, 2)!)}`
                      : '-'}
                  </td>
                </tr>
                {/* ДРР */}
                <tr
                  style={{
                    transition: transitions.fast,
                    backgroundColor: colors.bgWhite
                  }}
                  onMouseEnter={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.advertisingBgHover
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = colors.advertisingBgHover
                    })
                  }}
                  onMouseLeave={(e) => {
                    const row = e.currentTarget
                    row.style.backgroundColor = colors.bgWhite
                    Array.from(row.querySelectorAll('td')).forEach((cell: Element) => {
                      (cell as HTMLElement).style.backgroundColor = 'transparent'
                    })
                  }}
                >
                  <td style={{
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    ДРР
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `2px solid ${colors.border}`,
                    borderRight: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period1Data.drr !== null ? formatPercent(period1Data.drr) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderRight: `2px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE
                  }}>
                    {period2Data.drr !== null ? formatPercent(period2Data.drr) : '-'}
                  </td>
                  <td style={{
                    textAlign: 'center',
                    padding: spacing.md,
                    borderBottom: `1px solid ${colors.border}`,
                    borderLeft: `1px solid ${colors.border}`,
                    ...typography.body,
                  ...FONT_PAGE,
                    color: (() => {
                      const diff = calculateDifference(period1Data.drr, period2Data.drr, undefined, true)
                      if (diff === null) return colors.textPrimary
                      return diff < 0 ? colors.success : diff > 0 ? colors.error : colors.textPrimary
                    })(),
                    fontWeight: 600
                  }}>
                    {calculateDifference(period1Data.drr, period2Data.drr, undefined, true) !== null 
                      ? `${calculateDifference(period1Data.drr, period2Data.drr, undefined, true)! > 0 ? '+' : ''}${formatPercent(calculateDifference(period1Data.drr, period2Data.drr, undefined, true)!)}`
                      : '-'}
                  </td>
                </tr>
              </tbody>
              </table>
            </div>
          </div>
              </div>

              {/* Правая колонка: Остатки */}
              <div
                className="analytics-article-compare-stocks"
                style={{
                flex: '0 1 25%',
                display: 'flex',
                flexDirection: 'column',
                borderLeft: `1px solid ${colors.borderLight}`,
                paddingLeft: spacing.lg,
                minWidth: '280px'
              }}>
                {(() => {
                  const latestUpdate = allStocks.length > 0
                    ? allStocks
                        .map(s => s.updatedAt)
                        .filter((d): d is string => d !== null)
                        .sort()
                        .reverse()[0]
                    : null
                  const totalAmount = allStocks.reduce((sum, stock) => sum + stock.amount, 0)
                  
                  const cabinetId = selectedCabinetId ?? undefined
                  const stocksTooRecent = (article?.lastStocksUpdateTriggeredAt != null) && dayjs(article.lastStocksUpdateTriggeredAt).isAfter(dayjs().subtract(1, 'hour'))
                  const stocksButtonDisabled = !cabinetId || stocksTooRecent || stocksUpdateLoading
                  const lastStocksTriggeredAt = article?.lastStocksUpdateTriggeredAt ?? null
                  const stocksTooltipTitle = !cabinetId
                    ? 'Выберите кабинет для обновления остатков'
                    : stocksTooRecent && lastStocksTriggeredAt
                      ? (() => {
                          const nextAt = dayjs(lastStocksTriggeredAt).add(1, 'hour')
                          const remainingMin = Math.max(0, nextAt.diff(dayjs(), 'minute', true))
                          const mins = Math.ceil(remainingMin)
                          if (mins >= 60) {
                            const h = Math.ceil(mins / 60)
                            return `Повторное обновление доступно через ${h} ${h === 1 ? 'час' : h < 5 ? 'часа' : 'часов'}`
                          }
                          return `Повторное обновление доступно через ${mins} ${mins === 1 ? 'минуту' : mins < 5 ? 'минуты' : 'минут'}`
                        })()
                      : 'Запустить обновление остатков'
                  return (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: spacing.xs }}>
                        <FboFbsStocksSwitch
                          value={stocksFulfillment}
                          tourTargetId={ONBOARDING_TARGETS.ARTICLE_STOCK_FULFILLMENT}
                          onChange={(next) => {
                            setStocksFulfillment(next)
                            setExpandedStocks(new Set())
                          }}
                        />
                      </div>
                      <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: spacing.sm,
                    marginBottom: spacing.md,
                    flexWrap: 'nowrap',
                    minWidth: 0
                  }}>
                    <h2 style={{ 
                      ...typography.h2,
                  ...FONT_PAGE, 
                      margin: 0,
                      color: colors.textPrimary,
                      whiteSpace: 'nowrap',
                      fontSize: '16px',
                      lineHeight: '1.4',
                      flexShrink: 0
                    }}>
                      Остатки на {latestUpdate ? dayjs(latestUpdate).format('DD.MM.YY HH:mm') : 'дату'}
                    </h2>
                    <Tooltip title={stocksTooltipTitle}>
                      <Button
                        type="text"
                        size="small"
                        icon={<ReloadOutlined style={{ fontSize: 14 }} />}
                        loading={stocksUpdateLoading}
                        disabled={stocksButtonDisabled}
                        onClick={async () => {
                          if (!cabinetId) return
                          setStocksUpdateLoading(true)
                          try {
                            await userApi.triggerCabinetStocksUpdate(cabinetId)
                            message.success('Обновление остатков запущено. Данные обновятся в течение нескольких минут.')
                            await loadArticle(Number(nmId), dateRange, campaignDateRange)
                          } catch (err: any) {
                            const msg = err.response?.data?.message ?? 'Не удалось запустить обновление остатков'
                            message.error(msg)
                          } finally {
                            setStocksUpdateLoading(false)
                          }
                        }}
                        style={{ width: 28, height: 28, padding: 0, flexShrink: 0 }}
                      />
                    </Tooltip>
                    {allStocks.length > 0 && (
                      <div 
                        style={{
                          position: 'relative',
                          flexShrink: 0,
                          marginLeft: 'auto'
                        }}
                        title={latestUpdate ? `Дата обновления ${dayjs(latestUpdate).format('DD.MM.YY HH:mm')}` : ''}
                      >
                        <div style={{
                          ...typography.h3,
                  ...FONT_PAGE,
                  ...FONT_PAGE,
                          color: colors.bgWhite,
                          backgroundColor: colors.primary,
                          padding: `${spacing.xs} ${spacing.sm}`,
                          borderRadius: borderRadius.sm,
                          fontWeight: 600,
                          display: 'inline-block',
                          cursor: 'help',
                          whiteSpace: 'nowrap'
                        }}>
                          Всего {totalAmount.toLocaleString('ru-RU')}
                        </div>
                      </div>
                    )}
                  </div>
                  {allStocks.length === 0 ? (
                    <div style={{
                      textAlign: 'center',
                      padding: spacing.xl,
                      ...typography.body,
                  ...FONT_PAGE,
                      color: colors.textSecondary
                    }}>
                      нет данных
                    </div>
                  ) : (
                    <div
                      className="analytics-article-compare-stocks-list"
                      style={{
                      flex: '1 1 0',
                      overflowY: 'auto',
                      overflowX: 'hidden',
                      minHeight: 0
                    }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ backgroundColor: colors.primaryLight }}>
                    <th style={{
                      textAlign: 'left',
                      padding: spacing.md,
                      borderBottom: `2px solid ${colors.primary}`,
                      ...typography.body,
                  ...FONT_PAGE,
                      fontWeight: 600,
                      color: colors.primary
                    }}>
                      Склад
                    </th>
                    <th style={{
                      textAlign: 'left',
                      padding: spacing.md,
                      borderBottom: `2px solid ${colors.primary}`,
                      ...typography.body,
                  ...FONT_PAGE,
                      fontWeight: 600,
                      backgroundColor: colors.primaryLight,
                      color: colors.primary
                    }}>
                      Кол-во
                    </th>
                  </tr>
                </thead>
                <tbody>
                {allStocks.map((stock, index) => {
                  const isZeroStock = stock.amount === 0
                  const isLowStock = stock.amount > 0 && stock.amount <= 1
                  const rowKey = stockRowKey(stocksFulfillment, stock.warehouseId, stock.warehouseName)
                  const isExpanded = expandedStocks.has(rowKey)
                  const sizes = stockSizes[rowKey] || []
                  const isLoading = loadingSizes[rowKey] || false
                  
                  const handleRowClick = async () => {
                    if (isExpanded) {
                      // Сворачиваем строку
                      setExpandedStocks(prev => {
                        const newSet = new Set(prev)
                        newSet.delete(rowKey)
                        return newSet
                      })
                    } else {
                      // Разворачиваем строку
                      setExpandedStocks(prev => new Set(prev).add(rowKey))
                      
                      // Загружаем данные по размерам, если еще не загружены
                      if (!stockSizes[rowKey] && !loadingSizes[rowKey]) {
                        setLoadingSizes(prev => ({ ...prev, [rowKey]: true }))
                        try {
                          const sellerId = getSelectedSellerId()
                          const sizesData = await analyticsApi.getStockSizes(
                            Number(nmId),
                            stock.warehouseName,
                            sellerId,
                            getSelectedCabinetId(),
                            stocksFulfillment,
                            stock.warehouseId
                          )
                          setStockSizes(prev => ({ ...prev, [rowKey]: sizesData }))
                        } catch (err) {
                          console.error('Ошибка при загрузке размеров:', err)
                        } finally {
                          setLoadingSizes(prev => ({ ...prev, [rowKey]: false }))
                        }
                      }
                    }
                  }
                  
                  return (
                    <>
                      <tr 
                        key={rowKey} 
                        onClick={handleRowClick}
                        style={{
                          backgroundColor: index % 2 === 0 ? colors.bgWhite : colors.bgGrayLight,
                          transition: transitions.fast,
                          cursor: 'pointer'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = colors.primaryLight
                          e.currentTarget.style.transform = 'scale(1.01)'
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = index % 2 === 0 ? colors.bgWhite : colors.bgGrayLight
                          e.currentTarget.style.transform = 'scale(1)'
                        }}
                      >
                        <td style={{
                          padding: spacing.md,
                          borderBottom: `1px solid ${colors.border}`,
                          ...typography.body,
                  ...FONT_PAGE,
                          fontWeight: 500,
                          display: 'flex',
                          alignItems: 'center',
                          gap: spacing.xs
                        }}>
                          {isExpanded ? (
                            <span data-tour-id={index === 0 ? ONBOARDING_TARGETS.ARTICLE_STOCK_EXPAND : undefined} style={{ display: 'inline-flex' }}>
                              <DownOutlined style={{ fontSize: '12px', color: colors.primary }} />
                            </span>
                          ) : (
                            <span data-tour-id={index === 0 ? ONBOARDING_TARGETS.ARTICLE_STOCK_EXPAND : undefined} style={{ display: 'inline-flex' }}>
                              <RightOutlined style={{ fontSize: '12px', color: colors.textSecondary }} />
                            </span>
                          )}
                          {stock.warehouseName}
                        </td>
                        <td style={{
                          textAlign: 'center',
                          padding: spacing.md,
                          borderBottom: `1px solid ${colors.border}`,
                          ...typography.body,
                  ...FONT_PAGE,
                          fontWeight: 600,
                          color: isZeroStock ? colors.error : isLowStock ? colors.error : colors.textPrimary
                        }}>
                          {stock.amount.toLocaleString('ru-RU')}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr key={`${rowKey}-expanded`}>
                          <td colSpan={2} style={{
                            padding: spacing.md,
                            backgroundColor: colors.bgGrayLight,
                            borderBottom: `1px solid ${colors.borderLight}`
                          }}>
                            {isLoading ? (
                              <div style={{ textAlign: 'center', padding: spacing.md }}>
                                <Spin size="small" />
                              </div>
                            ) : (() => {
                              const hasSizeBreakdown = sizes.length > 1 || (sizes.length === 1 && sizes[0].techSize != null && String(sizes[0].techSize) !== '0')
                              if (!hasSizeBreakdown && sizes.length > 0) {
                                return (
                                  <div style={{
                                    ...typography.body,
                                    ...FONT_PAGE_SMALL,
                                    color: colors.textSecondary
                                  }}>
                                    Товар без разбивки по размерам
                                  </div>
                                )
                              }
                              return sizes.length > 0 ? (
                              <div style={{ paddingLeft: spacing.lg }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                  <thead>
                                    <tr>
                                      <th style={{
                                        textAlign: 'left',
                                        padding: `${spacing.xs} ${spacing.sm}`,
                                        borderBottom: `1px solid ${colors.border}`,
                                        ...typography.body,
                  ...FONT_PAGE_SMALL,
                                        fontWeight: 600,
                                        color: colors.textSecondary
                                      }}>
                                        Размер
                                      </th>
                                      <th style={{
                                        textAlign: 'center',
                                        padding: `${spacing.xs} ${spacing.sm}`,
                                        borderBottom: `1px solid ${colors.border}`,
                                        ...typography.body,
                  ...FONT_PAGE_SMALL,
                                        fontWeight: 600,
                                        color: colors.textSecondary
                                      }}>
                                        Кол-во
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {sizes.map((size: StockSize, sizeIndex: number) => {
                                      const isZeroSize = size.amount === 0
                                      return (
                                      <tr key={sizeIndex} style={{
                                        backgroundColor: sizeIndex % 2 === 0 ? colors.bgWhite : colors.bgGrayLight
                                      }}>
                                        <td style={{
                                          padding: `${spacing.xs} ${spacing.sm}`,
                                          borderBottom: `1px solid ${colors.border}`,
                                          ...typography.body,
                  ...FONT_PAGE_SMALL
                                        }}>
                                          {size.wbSize || size.techSize || 'Неизвестно'}
                                        </td>
                                        <td style={{
                                          textAlign: 'center',
                                          padding: `${spacing.xs} ${spacing.sm}`,
                                          borderBottom: `1px solid ${colors.border}`,
                                          ...typography.body,
                  ...FONT_PAGE_SMALL,
                                          fontWeight: 500,
                                          color: isZeroSize ? colors.error : undefined
                                        }}>
                                          {size.amount.toLocaleString('ru-RU')}
                                        </td>
                                      </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <div style={{
                                textAlign: 'center',
                                padding: spacing.md,
                                ...typography.body,
                  ...FONT_PAGE_SMALL,
                                color: colors.textSecondary
                              }}>
                                Нет данных по размерам
                              </div>
                            )
                            })()}
                          </td>
                        </tr>
                      )}
                    </>
                  )
                })}
              </tbody>
            </table>
                    </div>
                  )}
                    </>
                  )
                })()}
              </div>
            </div>
          </div>
        )
      })()}

      {/* Список РК */}
      {article && article.campaigns.length > 0 && (() => {
        const searchLower = campaignSearchQuery.trim().toLowerCase()
        const filteredCampaigns = searchLower
          ? article.campaigns.filter(
              (c) =>
                c.name.toLowerCase().includes(searchLower) ||
                String(c.id).includes(campaignSearchQuery.trim())
            )
          : article.campaigns
        const formatCampaignDate = (dateStr: string) =>
          dateStr ? dayjs(dateStr).format('DD.MM.YYYY') : '-'
        const formatNum = (v: number | null | undefined) =>
          v == null ? '-' : v.toLocaleString('ru-RU')
        const formatPct = (v: number | null | undefined) =>
          v == null ? '-' : `${Number(v).toFixed(2)}%`
        const formatCur = (v: number | null | undefined) =>
          v == null ? '-' : v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        const statusLabel = (c: typeof article.campaigns[0]) =>
          c.statusName ?? (c.status === 9 ? 'активна' : c.status === 7 ? 'завершена' : 'приостановлена')
        const statusBg = (c: typeof article.campaigns[0]) => {
          if (c.status === 9) return colors.success
          if (c.status === 7) return colors.textMuted
          return colors.warning
        }
        const statusColor = '#fff'
        return (
          <div
            className="analytics-article-campaigns"
            data-tour-id={ONBOARDING_TARGETS.ARTICLE_CAMPAIGNS}
            style={{
              width: '100%',
              backgroundColor: colors.bgWhite,
              border: `1px solid ${colors.borderLight}`,
              borderRadius: borderRadius.md,
              padding: spacing.lg,
              marginBottom: spacing.xl,
              boxShadow: shadows.md,
              transition: transitions.normal
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.boxShadow = shadows.lg
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.boxShadow = shadows.md
            }}
          >
            <h2
              style={{
                ...typography.h2,
                ...FONT_PAGE,
                margin: 0,
                marginBottom: spacing.md,
                color: colors.textPrimary
              }}
            >
              Список РК
            </h2>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: spacing.md,
                alignItems: 'center',
                marginBottom: spacing.md
              }}
            >
              <Input
                placeholder="Поиск по ID кампании или названию"
                prefix={<SearchOutlined style={{ color: colors.textMuted }} />}
                value={campaignSearchQuery}
                onChange={(e) => setCampaignSearchQuery(e.target.value)}
                allowClear
                style={{
                  maxWidth: 360,
                  borderRadius: borderRadius.sm
                }}
              />
              <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: spacing.sm }}>
                <span style={{ ...typography.body, fontSize: 12, color: colors.textSecondary }}>Период для метрик:</span>
                <DatePicker.RangePicker
                  locale={locale.DatePicker}
                  value={campaignDateRange}
                  onChange={(dates) => {
                    if (dates && dates[0] && dates[1]) {
                      setCampaignDateRange([dates[0], dates[1]])
                    }
                  }}
                  format="DD.MM.YYYY"
                  separator="→"
                  placeholder={['Дата начала', 'Дата окончания']}
                  style={{ width: 220 }}
                  {...articleRangePickerProps}
                />
              </span>
            </div>
            <p style={{ fontSize: 11, color: colors.textSecondary, margin: '0 0 8px 0' }}>
              {isOzonCabinet
                ? 'Метрики РК — по кампании Ozon Performance за выбранный период (не доля SKU).'
                : 'Положили в корзину и заказали товаров — по рекламной статистике WB (fullstats) для этого артикула в каждой РК.'}
            </p>
            <div className="analytics-article-rk-table-wrap" style={{ overflowX: 'auto', width: '100%' }}>
              <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', minWidth: 1040 }}>
                <thead>
                  <tr style={{ backgroundColor: colors.bgGray }}>
                    <th style={{ ...articleRkThStyle, textAlign: 'left', width: `${ARTICLE_RK_COL_WIDTHS_PCT.createdAt}%` }}>Дата создания</th>
                    <th style={{ ...articleRkThStyle, textAlign: 'left', width: `${ARTICLE_RK_COL_WIDTHS_PCT.name}%` }}>Кампания</th>
                    <th style={{ ...articleRkThStyle, textAlign: 'left', width: `${ARTICLE_RK_COL_WIDTHS_PCT.id}%` }}>ID</th>
                    <th style={{ ...articleRkThStyle, textAlign: 'left', width: `${ARTICLE_RK_COL_WIDTHS_PCT.type}%` }}>Тип</th>
                    <th style={{ ...articleRkThStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.status}%` }}>Статус</th>
                    <th style={{ ...articleRkThStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.views}%` }}>Просмотры</th>
                    <th style={{ ...articleRkThStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.clicks}%` }}>Клики</th>
                    <th style={{ ...articleRkThStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.costs}%` }}>Затраты</th>
                    <th style={{ ...articleRkThStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.cpc}%` }}>CPC</th>
                    <th style={{ ...articleRkThStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.ctr}%` }}>CTR</th>
                    <th style={{ ...articleRkThStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.cart}%` }}>Положили в корзину</th>
                    <th style={{ ...articleRkThStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.orders}%` }}>Заказали товаров</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCampaigns.map((c, idx) => (
                    <tr
                      key={c.id}
                      style={{
                        backgroundColor: idx % 2 === 0 ? colors.bgWhite : colors.bgGrayLight,
                        transition: transitions.fast
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.backgroundColor = colors.bgGray
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.backgroundColor = idx % 2 === 0 ? colors.bgWhite : colors.bgGrayLight
                      }}
                    >
                      <td style={{ ...articleRkTdStyle, width: `${ARTICLE_RK_COL_WIDTHS_PCT.createdAt}%` }}>{formatCampaignDate(c.createdAt)}</td>
                      <td style={{ ...articleRkTdStyle, width: `${ARTICLE_RK_COL_WIDTHS_PCT.name}%` }}>
                        <Link to={`/advertising/campaigns/${c.id}`} style={{ fontWeight: 500, color: colors.primary, textDecoration: 'none' }}>{c.name}</Link>
                      </td>
                      <td style={{ ...articleRkTdStyle, width: `${ARTICLE_RK_COL_WIDTHS_PCT.id}%` }}>
                        <Link to={`/advertising/campaigns/${c.id}`} style={{ color: colors.primary, textDecoration: 'none' }}>{c.id}</Link>
                      </td>
                      <td style={{ ...articleRkTdStyle, width: `${ARTICLE_RK_COL_WIDTHS_PCT.type}%` }}>{c.type || '-'}</td>
                      <td style={{ ...articleRkTdStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.status}%` }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: borderRadius.sm,
                            backgroundColor: statusBg(c),
                            color: statusColor,
                            fontSize: '11px',
                            fontWeight: 500,
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {statusLabel(c)}
                        </span>
                      </td>
                      <td style={{ ...articleRkTdStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.views}%` }}>{formatNum(c.views)}</td>
                      <td style={{ ...articleRkTdStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.clicks}%` }}>{formatNum(c.clicks)}</td>
                      <td style={{ ...articleRkTdStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.costs}%` }}>{c.costs != null ? formatCur(c.costs) : '-'}</td>
                      <td style={{ ...articleRkTdStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.cpc}%` }}>{c.cpc != null ? formatCur(c.cpc) : '-'}</td>
                      <td style={{ ...articleRkTdStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.ctr}%` }}>{c.ctr != null ? formatPct(c.ctr) : '-'}</td>
                      <td style={{ ...articleRkTdStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.cart}%` }}>{formatNum(c.cart)}</td>
                      <td style={{ ...articleRkTdStyle, textAlign: 'center', width: `${ARTICLE_RK_COL_WIDTHS_PCT.orders}%` }}>{formatNum(c.orders)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      })()}

      {/* Заметки */}
        <div style={{
          backgroundColor: colors.bgWhite,
          border: `1px solid ${colors.borderLight}`,
          borderRadius: borderRadius.md,
          padding: spacing.lg,
          marginTop: spacing.xl,
          boxShadow: shadows.md
        }}>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: spacing.md
          }}>
            <h2 style={{ 
              ...typography.h2,
                  ...FONT_PAGE, 
              margin: 0,
              color: colors.textPrimary
            }}>
              Заметки
            </h2>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => openNoteModal()}
            >
              Добавить заметку
            </Button>
          </div>

          {loadingNotes ? (
            <div style={{ textAlign: 'center', padding: spacing.xl }}>
              <Spin />
            </div>
          ) : notes.length === 0 ? (
            <div style={{
              textAlign: 'center',
              padding: spacing.xl,
              fontSize: '12px',
              fontWeight: typography.body.fontWeight,
              lineHeight: typography.body.lineHeight,
              color: colors.textSecondary
            }}>
              Нет заметок. Создайте первую заметку.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.md }}>
              {notes.map((note) => (
                <div
                  key={note.id}
                  style={{
                    alignSelf: 'flex-start',
                    width: '100%',
                    maxWidth: NOTES_CARD_MAX_WIDTH_PX,
                    border: `1px solid ${colors.border}`,
                    borderRadius: borderRadius.sm,
                    padding: spacing.md,
                    backgroundColor: colors.bgGrayLight,
                    boxSizing: 'border-box',
                  }}
                >
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: spacing.md,
                    marginBottom: spacing.sm
                  }}>
                    <div style={{ flex: '1 1 auto', minWidth: 0 }}>
                      <div style={{
                        ...typography.body,
                  ...FONT_PAGE_SMALL,
                        color: colors.textSecondary,
                        marginBottom: spacing.xs
                      }}>
                        {note.userEmail} • {dayjs(note.createdAt).format('DD.MM.YYYY HH:mm')}
                        {note.updatedAt !== note.createdAt && ' (изменено)'}
                      </div>
                      <div style={{
                        ...typography.body,
                  ...FONT_PAGE,
                        color: colors.textPrimary,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word'
                      }}>
                        {linkifyNoteText(note.content, { color: colors.primary })}
                      </div>
                    </div>
                    {canEditArticleNote(note) && (
                      <div style={{ display: 'flex', gap: spacing.xs, marginLeft: spacing.md, flexShrink: 0 }}>
                        <Button type="text" size="small" icon={<EditOutlined />} onClick={() => openNoteModal(note)} title="Редактировать" />
                        <Button type="text" size="small" danger icon={<DeleteOutlined />} onClick={() => handleDeleteNote(note.id)} title="Удалить" />
                      </div>
                    )}
                  </div>

                  {/* Файлы */}
                  {note.files && note.files.length > 0 && (
                    <div style={{
                      marginTop: spacing.sm,
                      paddingTop: spacing.sm,
                      borderTop: `1px solid ${colors.border}`
                    }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: spacing.xs }}>
                        {note.files.map((file) => (
                          <div
                            key={file.id}
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              gap: spacing.sm,
                              alignSelf: 'flex-start',
                              maxWidth: '100%',
                              padding: spacing.xs,
                              backgroundColor: colors.bgWhite,
                              borderRadius: borderRadius.sm,
                              border: `1px solid ${colors.borderLight}`,
                              boxSizing: 'border-box',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: spacing.xs, minWidth: 0, flex: '1 1 160px' }}>
                              <PaperClipOutlined style={{ color: colors.textSecondary }} />
                              <span
                                style={{
                                  ...typography.body,
                                  ...FONT_PAGE_SMALL,
                                  color: colors.textPrimary,
                                  wordBreak: 'break-word',
                                }}
                              >
                                {file.fileName}
                              </span>
                              <span style={{ ...typography.body,
                  ...FONT_PAGE_SMALL, color: colors.textSecondary }}>
                                ({(file.fileSize / 1024).toFixed(2)} КБ)
                              </span>
                            </div>
                            <div style={{ display: 'flex', gap: spacing.xs }}>
                              {isImageFile(file.mimeType) && (
                                <Button
                                  type="text"
                                  size="small"
                                  icon={<EyeOutlined />}
                                  onClick={() => handleViewImage(note.id, file.id, file.fileName)}
                                  title="Просмотр"
                                />
                              )}
                              <Button
                                type="text"
                                size="small"
                                icon={<DownloadOutlined />}
                                onClick={() => handleDownloadFile(note.id, file.id, file.fileName)}
                                title="Скачать"
                              />
                              {canEditArticleNote(note) && (
                                <Button
                                  type="text"
                                  size="small"
                                  danger
                                  icon={<DeleteOutlined />}
                                  onClick={() => handleDeleteFile(note.id, file.id)}
                                  title="Удалить"
                                />
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      {/* Модальное окно для создания/редактирования заметки */}
      <Modal
        title={editingNote ? 'Редактировать заметку' : 'Создать заметку'}
        open={isNoteModalOpen}
        onOk={editingNote ? handleUpdateNote : handleCreateNote}
        onCancel={() => {
          setIsNoteModalOpen(false)
          setEditingNote(null)
          setNoteContent('')
          setNoteFileItems([])
        }}
        okText={editingNote ? 'Сохранить' : 'Создать'}
        cancelText="Отмена"
        width={600}
        confirmLoading={uploadingNoteFiles}
      >
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: spacing.md }}
          onPaste={handleNoteModalPaste}
        >
          <Input.TextArea
            rows={6}
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder="Введите текст заметки..."
          />
          <div>
            <div style={{ marginBottom: spacing.xs, ...typography.body,
                  ...FONT_PAGE_SMALL, color: colors.textSecondary }}>
              Прикрепить файлы или вставьте из буфера обмена:
            </div>
            <Upload
              multiple
              beforeUpload={(file) => {
                setNoteFileItems((prev) => [
                  ...prev,
                  { uid: `pick-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, file },
                ])
                return false // Предотвращаем автоматическую загрузку
              }}
              onRemove={(file) => {
                setNoteFileItems((prev) => prev.filter((x) => x.uid !== file.uid))
              }}
              fileList={noteFileItems.map(({ uid, file }) => ({
                uid,
                name: file.name,
                status: 'done' as const,
              }))}
            >
              <Button icon={<PaperClipOutlined />}>Выбрать файлы</Button>
            </Upload>
          </div>
        </div>
      </Modal>

      <NoteImagePreviewModal preview={imagePreview} onClose={() => setImagePreview(null)} />
    </>
  )
}
