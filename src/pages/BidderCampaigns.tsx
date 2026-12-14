import { useState, useMemo, useCallback, useEffect, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { Spin, Input, Select, DatePicker, message, Alert, Switch, Pagination, Button, Tooltip } from 'antd'
import { SearchOutlined, CaretUpOutlined, CaretDownOutlined, SyncOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import 'dayjs/locale/ru'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { analyticsApi } from '../api/analytics'
import { campaignManageApi } from '../api/campaignManage'
import { cabinetsApi } from '../api/cabinets'
import type { Campaign, CampaignPageResponse } from '../types/analytics'
import { colors, typography, spacing, borderRadius, transitions, shadows } from '../styles/analytics'
import { useAuthStore } from '../store/authStore'
import Header from '../components/Header'
import Breadcrumbs from '../components/Breadcrumbs'
import { useWorkContextForAdmin } from '../hooks/useWorkContextForAdmin'
import { useStoredCabinet } from '../hooks/useStoredCabinet'
import { useCampaignManagePaywall } from '../hooks/useCampaignManagePaywall'
import { bidderStatusColor, bidderStatusIcon, bidderStatusLabel, parseBidderStatus } from '../utils/bidderStatus'
import {
  readBidderCampaignsSearch,
  readBidderCampaignsStatus,
  writeBidderCampaignsSearch,
  writeBidderCampaignsStatus,
  type BidderStatusFilterStored,
} from '../utils/bidderCampaignsFilterStorage'
import { ONBOARDING_TARGETS } from '../onboarding/targets'

type BidderStatusFilter = BidderStatusFilterStored

dayjs.locale('ru')

const FONT_PAGE_SMALL = { fontSize: '11px' as const }
const DEFAULT_PAGE_SIZE = 20
const PAGE_SIZE_OPTIONS = ['20', '50', '100']

type SortField = 'createdAt' | 'updatedAt' | 'name' | 'id' | 'type' | 'articlesCount' | 'status'
type SortOrder = 'asc' | 'desc'

const thStyle = {
  textAlign: 'left' as const,
  padding: '8px 10px',
  borderBottom: `2px solid ${colors.border}`,
  cursor: 'pointer' as const,
  userSelect: 'none' as const,
  overflow: 'hidden',
  wordBreak: 'break-word' as const,
  whiteSpace: 'normal' as const,
  boxSizing: 'border-box' as const,
}

const tdOverflowStyle = { overflow: 'hidden', wordBreak: 'break-word' as const, boxSizing: 'border-box' as const }

const COL_WIDTHS_PCT = {
  createdAt: 12,
  updatedAt: 12,
  name: 22,
  id: 10,
  type: 14,
  articlesCount: 12,
  status: 18,
} as const

/** Фиксированные ширины и единый вид блока статуса. */
const STATUS_BADGE_WIDTH = 128
const STATUS_CHIP_HEIGHT = 24

const statusChipStyle = (width: number): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width,
  minWidth: width,
  height: STATUS_CHIP_HEIGHT,
  padding: '0 8px',
  borderRadius: borderRadius.sm,
  fontSize: '11px',
  fontWeight: 600,
  lineHeight: `${STATUS_CHIP_HEIGHT}px`,
  whiteSpace: 'nowrap',
  boxSizing: 'border-box',
  flexShrink: 0,
  fontFamily: 'inherit',
})

function formatControlError(err: unknown): string {
  const ax = err as {
    response?: { status?: number; data?: { message?: string; error?: string; nextAvailableInSeconds?: number } }
  }
  if (ax.response?.status === 429 || ax.response?.status === 403) {
    const data = ax.response.data
    if (data?.message) return data.message
    const sec = data?.nextAvailableInSeconds
    if (sec != null && sec > 0) {
      if (sec >= 60) {
        return `Повторите примерно через ${Math.ceil(sec / 60)} мин.`
      }
      return `Повторите через ${sec} сек.`
    }
  }
  return ax.response?.data?.error || ax.response?.data?.message || 'Не удалось выполнить действие'
}

function formatRetryHint(seconds: number): string {
  if (seconds >= 60) {
    return `Повторная попытка примерно через ${Math.ceil(seconds / 60)} мин.`
  }
  return `Повторная попытка через ${seconds} сек.`
}

export default function BidderCampaigns() {
  const queryClient = useQueryClient()
  const role = useAuthStore((state) => state.role)
  const isAdmin = role === 'ADMIN'
  const [campaignSearchQuery, setCampaignSearchQuery] = useState('')
  const [sortField, setSortField] = useState<SortField>('createdAt')
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc')
  const [filterStatus, setFilterStatus] = useState<BidderStatusFilter>('all')
  const [filterType, setFilterType] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [pollUntil, setPollUntil] = useState<number | null>(null)
  const [loadingAdvertId, setLoadingAdvertId] = useState<number | null>(null)

  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs]>(() => {
    const to = dayjs().subtract(1, 'day')
    return [to.subtract(13, 'day'), to]
  })

  const workContext = useWorkContextForAdmin(isAdmin)
  const selectedSellerId = isAdmin ? workContext.selectedSellerId : undefined

  const { data: myCabinets = [], isLoading: cabinetsLoading } = useQuery({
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

  const cabinetsLoadingState = isAdmin ? workContext.workContextLoading : cabinetsLoading

  const { cabinetId: sellerCabinetId, setCabinetId: setSellerCabinetId } = useStoredCabinet(myCabinets)

  const selectedCabinetId = isAdmin ? workContext.selectedCabinetId : sellerCabinetId

  /** Восстанавливаем поиск/статус при смене кабинета (как фильтр в Товарах). */
  useEffect(() => {
    setCampaignSearchQuery(readBidderCampaignsSearch(selectedCabinetId))
    setFilterStatus(readBidderCampaignsStatus(selectedCabinetId))
  }, [selectedCabinetId])

  const { guardAction, guardClick } = useCampaignManagePaywall(
    selectedSellerId,
    selectedCabinetId ?? undefined,
  )

  const selectedCabinetMarketplace = useMemo(() => {
    const cab = cabinets.find((c) => c.id === selectedCabinetId)
    return cab?.marketplaceType ?? 'WB'
  }, [cabinets, selectedCabinetId])
  const isOzonCabinet = selectedCabinetMarketplace === 'OZON'

  const dateFromStr = dateRange[0].format('YYYY-MM-DD')
  const dateToStr = dateRange[1].format('YYYY-MM-DD')

  const promotionSyncMutation = useMutation({
    mutationFn: () =>
      analyticsApi.enqueuePromotionSync(
        isAdmin ? selectedSellerId ?? undefined : undefined,
        selectedCabinetId ?? undefined,
        dateFromStr,
        dateToStr
      ),
    onSuccess: (data) => {
      if (data.enqueued) {
        message.success('Обновление РК поставлено в очередь')
      } else {
        message.info('Обновление РК за этот период уже есть в очереди')
      }
    },
    onError: (err: unknown) => {
      const ax = err as { response?: { data?: { error?: string; message?: string } } }
      const msg =
        ax.response?.data?.error ||
        ax.response?.data?.message ||
        'Не удалось поставить задачу обновления РК'
      message.error(msg)
    },
  })

  const queryKey = [
    'bidder-campaigns-page',
    isAdmin ? selectedSellerId : null,
    selectedCabinetId,
    dateFromStr,
    dateToStr,
    page,
    pageSize,
    sortField,
    sortOrder,
    filterStatus,
    filterType,
    campaignSearchQuery,
  ] as const
  const capabilitiesQueryKey = [
    'bidder-control-capabilities',
    isAdmin ? selectedSellerId : null,
    selectedCabinetId,
  ] as const

  const { data: controlCapabilities, refetch: refetchCapabilities } = useQuery({
    queryKey: capabilitiesQueryKey,
    queryFn: () =>
      analyticsApi.getPromotionControlCapabilities(
        isAdmin ? selectedSellerId ?? undefined : undefined,
        selectedCabinetId ?? undefined
      ),
    enabled: selectedCabinetId != null,
    refetchInterval: (query) => {
      const caps = query.state.data
      if (caps != null && !caps.canControl && caps.nextAvailableInSeconds > 0) {
        return 30_000
      }
      return false
    },
  })

  const controlBlocked = controlCapabilities != null && !controlCapabilities.canControl

  const { data: campaignsPage, isLoading: campaignsLoading, isError: campaignsError, error: campaignsErr } = useQuery({
    queryKey,
    queryFn: () =>
      analyticsApi.getCampaignsPage({
        sellerId: isAdmin ? selectedSellerId ?? undefined : undefined,
        cabinetId: selectedCabinetId ?? undefined,
        dateFrom: dateFromStr,
        dateTo: dateToStr,
        page: page - 1,
        size: pageSize,
        sortBy: sortField === 'status' ? 'bidderStatus' : sortField,
        sortDir: sortOrder,
        search: campaignSearchQuery,
        type: filterType,
        excludeFinished: true,
        bidderStatus: filterStatus,
      }),
    enabled: selectedCabinetId != null,
    placeholderData: (previous) => previous,
    refetchInterval: pollUntil != null && Date.now() < pollUntil ? 2000 : false,
  })

  const campaigns = campaignsPage?.content ?? []
  const campaignsTotal = campaignsPage?.totalElements ?? 0
  const uniqueTypes = campaignsPage?.types ?? []

  const patchCampaignInPage = useCallback(
    (advertId: number, patch: (campaign: Campaign) => Campaign) => {
      queryClient.setQueryData<CampaignPageResponse>(queryKey, (old) => {
        if (old == null) return old
        return {
          ...old,
          content: old.content.map((c) => (c.id === advertId ? patch(c) : c)),
        }
      })
    },
    [queryClient, queryKey],
  )

  const patchCampaignScheduleInCache = useCallback(
    (advertId: number, enabled: boolean) => {
      patchCampaignInPage(advertId, (c) => {
        if (isOzonCabinet) {
          return { ...c, bidderStatus: enabled ? 'RUNNING' : 'OFF' }
        }
        if (!enabled) {
          return { ...c, bidderStatus: 'OFF' }
        }
        const status = parseBidderStatus(c.bidderStatus)
        if (status === 'OFF' || status === null) {
          return { ...c, bidderStatus: 'WAITING' }
        }
        return c
      })
    },
    [patchCampaignInPage, isOzonCabinet],
  )

  const startMutation = useMutation({
    mutationFn: (advertId: number) =>
      isOzonCabinet
        ? analyticsApi.startCampaign(
            advertId,
            isAdmin ? selectedSellerId ?? undefined : undefined,
            selectedCabinetId ?? undefined,
          )
        : campaignManageApi.start(
            advertId,
            isAdmin ? selectedSellerId ?? undefined : undefined,
            selectedCabinetId ?? undefined,
          ),
    onMutate: async (advertId) => {
      setLoadingAdvertId(advertId)
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData<CampaignPageResponse>(queryKey)
      patchCampaignScheduleInCache(advertId, true)
      return { previous }
    },
    onSettled: () => setLoadingAdvertId(null),
    onSuccess: (data) => {
      message.success(
        data.message ?? (isOzonCabinet ? 'Кампания запущена' : 'Расписание включено'),
      )
      if (!isOzonCabinet && data.enqueued) {
        setPollUntil(Date.now() + 30_000)
      }
      void queryClient.invalidateQueries({ queryKey })
    },
    onError: (err, _advertId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous)
      }
      message.error(formatControlError(err))
      void refetchCapabilities()
    },
  })

  const pauseMutation = useMutation({
    mutationFn: (advertId: number) =>
      isOzonCabinet
        ? analyticsApi.pauseCampaign(
            advertId,
            isAdmin ? selectedSellerId ?? undefined : undefined,
            selectedCabinetId ?? undefined,
          )
        : campaignManageApi.pause(
            advertId,
            isAdmin ? selectedSellerId ?? undefined : undefined,
            selectedCabinetId ?? undefined,
          ),
    onMutate: async (advertId) => {
      setLoadingAdvertId(advertId)
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData<CampaignPageResponse>(queryKey)
      patchCampaignScheduleInCache(advertId, false)
      return { previous }
    },
    onSettled: () => setLoadingAdvertId(null),
    onSuccess: (data) => {
      message.success(
        data.message ?? (isOzonCabinet ? 'Кампания остановлена' : 'Расписание выключено'),
      )
      if (!isOzonCabinet && data.enqueued) {
        setPollUntil(Date.now() + 30_000)
      }
      void queryClient.invalidateQueries({ queryKey })
    },
    onError: (err, _advertId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous)
      }
      message.error(formatControlError(err))
      void refetchCapabilities()
    },
  })

  const backendErrorMessage =
    (campaignsError && (campaignsErr as { response?: { data?: { error?: string; message?: string } } })?.response?.data?.error) ||
    (campaignsError && (campaignsErr as { response?: { data?: { message?: string } } })?.response?.data?.message) ||
    null

  const emptyStateMessage =
    isAdmin && !workContext.workContextLoading && workContext.workContextOptions.length === 0
      ? 'Нет кабинетов с API-ключом'
      : backendErrorMessage ?? 'Нет рекламных кампаний за выбранный период'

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

  useEffect(() => {
    setPage(1)
  }, [
    selectedCabinetId,
    dateFromStr,
    dateToStr,
    filterStatus,
    filterType,
    campaignSearchQuery,
    sortField,
    sortOrder,
  ])

  const cabinetSelectProps =
    !isAdmin && cabinets.length > 0
      ? {
          cabinets: cabinets.map((c) => ({ id: c.id, name: c.name, marketplaceType: c.marketplaceType })),
          selectedCabinetId,
          onCabinetChange: setSelectedCabinetId,
          loading: cabinetsLoadingState,
        }
      : undefined

  const formatCampaignDate = (dateStr: string) => (dateStr ? dayjs(dateStr).format('DD.MM.YYYY') : '-')
  const formatCampaignDateTime = (dateStr: string | null | undefined) =>
    dateStr ? dayjs(dateStr).format('DD.MM.YYYY HH:mm') : '-'
  const formatNum = (v: number | null | undefined) => (v == null ? '-' : v.toLocaleString('ru-RU'))

  const isScheduleEnabled = (c: Campaign) => {
    if (isOzonCabinet) {
      return parseBidderStatus(c.bidderStatus) === 'RUNNING'
    }
    const status = parseBidderStatus(c.bidderStatus)
    return status != null && status !== 'OFF'
  }

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortField(field)
      setSortOrder('desc')
    }
  }

  const SortIcon = ({ field }: { field: SortField }) =>
    sortField !== field ? null : sortOrder === 'asc' ? (
      <CaretUpOutlined style={{ marginLeft: 4, fontSize: 10 }} />
    ) : (
      <CaretDownOutlined style={{ marginLeft: 4, fontSize: 10 }} />
    )

  const renderStatusCell = (c: Campaign) => {
    const rowLoading = loadingAdvertId === c.id
    const actionBusy = rowLoading && (pauseMutation.isPending || startMutation.isPending)
    const actionsDisabled = actionBusy

    const badgeStyle: CSSProperties = {
      ...statusChipStyle(STATUS_BADGE_WIDTH),
      backgroundColor: bidderStatusColor(c.bidderStatus),
      color: '#fff',
    }

    const scheduleOn = isScheduleEnabled(c)

    return (
      <div style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'nowrap' }}>
          <span style={badgeStyle}>
            {bidderStatusIcon(c.bidderStatus)}
            {bidderStatusLabel(c.bidderStatus)}
          </span>
          <Switch
            size="small"
            checked={scheduleOn}
            loading={rowLoading && actionBusy}
            disabled={actionsDisabled}
            title={isOzonCabinet
              ? (scheduleOn ? 'Остановить кампанию' : 'Запустить кампанию')
              : (scheduleOn
                ? 'Выключить расписание'
                : (c.hasScheduleSlots === false
                  ? 'Нужен минимум 1 слот'
                  : 'Включить расписание'))}
            onChange={(checked) =>
              guardAction(() => {
                if (checked) {
                  if (!isOzonCabinet && c.hasScheduleSlots === false) {
                    message.warning('Нужен минимум 1 слот расписания')
                    return
                  }
                  startMutation.mutate(c.id)
                } else {
                  pauseMutation.mutate(c.id)
                }
              })
            }
          />
        </div>
      </div>
    )
  }

  return (
    <>
      <Header
        workContextCabinetSelect={isAdmin ? workContext.workContextCabinetSelectProps : undefined}
        cabinetSelectProps={cabinetSelectProps}
      />
      <Breadcrumbs />
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            width: '100%',
            backgroundColor: colors.bgGray,
          }}
        >
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              backgroundColor: colors.bgWhite,
              borderTop: `1px solid ${colors.borderLight}`,
              borderBottom: `1px solid ${colors.borderLight}`,
              padding: spacing.lg,
              boxShadow: shadows.md,
              transition: transitions.normal,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: spacing.md,
                alignItems: 'center',
                marginBottom: spacing.md,
                width: '100%',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: spacing.md,
                  alignItems: 'center',
                  flex: '1 1 auto',
                  minWidth: 0,
                }}
              >
                <DatePicker.RangePicker
                  value={dateRange}
                  onChange={(dates) => {
                    if (dates != null && dates[0] != null && dates[1] != null) {
                      setDateRange([dates[0], dates[1]])
                    }
                  }}
                  format="DD.MM.YYYY"
                  placeholder={['Начало', 'Конец']}
                  style={{ width: 220, borderRadius: borderRadius.sm }}
                />
                <Input
                  placeholder="Поиск по ID кампании или названию"
                  prefix={<SearchOutlined style={{ color: colors.textMuted }} />}
                  value={campaignSearchQuery}
                  onChange={(e) => {
                    const next = e.target.value
                    setCampaignSearchQuery(next)
                    writeBidderCampaignsSearch(selectedCabinetId, next)
                  }}
                  allowClear
                  style={{ maxWidth: 360, borderRadius: borderRadius.sm }}
                />
                <Select
                  placeholder="Статус"
                  value={filterStatus}
                  onChange={(next: BidderStatusFilter) => {
                    setFilterStatus(next)
                    writeBidderCampaignsStatus(selectedCabinetId, next)
                  }}
                  options={[
                    { value: 'all', label: 'Все' },
                    { value: 'running', label: 'Работает' },
                    { value: 'waiting', label: 'Ожидает слот' },
                    { value: 'off', label: 'Выкл' },
                  ]}
                  style={{ minWidth: 160, borderRadius: borderRadius.sm }}
                />
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: spacing.md,
                  marginLeft: 'auto',
                  flexShrink: 0,
                  minWidth: 0,
                }}
              >
                <Select
                  placeholder="Тип"
                  value={filterType ?? ''}
                  onChange={(v) => setFilterType(v === '' || v == null ? null : v)}
                  options={[
                    { value: '', label: 'Все типы' },
                    ...uniqueTypes.map((t) => ({ value: t, label: t })),
                  ]}
                  style={{ minWidth: 160, borderRadius: borderRadius.sm }}
                />
                <Tooltip title="Обновление выполняется в фоновом режиме и может занять некоторое время.">
                  <Button
                    type="default"
                    icon={<SyncOutlined />}
                    loading={promotionSyncMutation.isPending}
                    disabled={selectedCabinetId == null}
                    onClick={() => promotionSyncMutation.mutate()}
                    style={{ borderRadius: borderRadius.sm, flexShrink: 0 }}
                  >
                    Обновить все РК
                  </Button>
                </Tooltip>
              </div>
            </div>

            {controlBlocked && controlCapabilities?.message && (
              <Alert
                type="warning"
                showIcon
                message={isOzonCabinet ? 'Управление РК Ozon временно недоступно' : 'Управление РК недоступно'}
                description={
                  <>
                    <div>{controlCapabilities.message}</div>
                    {controlCapabilities.nextAvailableInSeconds > 0 && (
                      <div style={{ marginTop: 6 }}>{formatRetryHint(controlCapabilities.nextAvailableInSeconds)}</div>
                    )}
                  </>
                }
                style={{ marginBottom: spacing.md }}
              />
            )}
            {isOzonCabinet && (
              <Alert
                type="info"
                showIcon
                message="Ozon Performance"
                description="Расписание и автопополнение бюджета доступны только для Wildberries. Для Ozon — запуск и остановка кампании через переключатель в таблице."
                style={{ marginBottom: spacing.md }}
              />
            )}

            {campaignsLoading ? (
              <div style={{ textAlign: 'center', padding: spacing.xxl }}>
                <Spin />
              </div>
            ) : campaignsTotal === 0 ? (
              <div
                style={{
                  textAlign: 'center',
                  padding: spacing.xxl,
                  ...typography.body,
                  color: colors.textSecondary,
                }}
              >
                {emptyStateMessage}
              </div>
            ) : (
              <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', width: '100%' }}>
              <div style={{ flex: 1, minHeight: 0, overflow: 'auto', width: '100%' }}>
                <div style={{ overflowX: 'auto', width: '100%' }}>
                  <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', minWidth: 900 }}>
                    <thead>
                      <tr style={{ backgroundColor: colors.bgGray }}>
                        <th
                          style={{ ...thStyle, width: `${COL_WIDTHS_PCT.createdAt}%`, ...typography.body, ...FONT_PAGE_SMALL, fontWeight: 600 }}
                          onClick={() => handleSort('createdAt')}
                        >
                          Дата создания <SortIcon field="createdAt" />
                        </th>
                        <th
                          style={{ ...thStyle, width: `${COL_WIDTHS_PCT.updatedAt}%`, ...typography.body, ...FONT_PAGE_SMALL, fontWeight: 600 }}
                          onClick={() => handleSort('updatedAt')}
                        >
                          Дата обновления <SortIcon field="updatedAt" />
                        </th>
                        <th
                          style={{ ...thStyle, width: `${COL_WIDTHS_PCT.name}%`, ...typography.body, ...FONT_PAGE_SMALL, fontWeight: 600 }}
                          onClick={() => handleSort('name')}
                        >
                          Кампания <SortIcon field="name" />
                        </th>
                        <th
                          style={{ ...thStyle, width: `${COL_WIDTHS_PCT.id}%`, ...typography.body, ...FONT_PAGE_SMALL, fontWeight: 600 }}
                          onClick={() => handleSort('id')}
                        >
                          ID <SortIcon field="id" />
                        </th>
                        <th
                          style={{ ...thStyle, width: `${COL_WIDTHS_PCT.type}%`, ...typography.body, ...FONT_PAGE_SMALL, fontWeight: 600 }}
                          onClick={() => handleSort('type')}
                        >
                          Тип <SortIcon field="type" />
                        </th>
                        <th
                          style={{
                            ...thStyle,
                            textAlign: 'center',
                            width: `${COL_WIDTHS_PCT.articlesCount}%`,
                            ...typography.body,
                            ...FONT_PAGE_SMALL,
                            fontWeight: 600,
                          }}
                          onClick={() => handleSort('articlesCount')}
                        >
                          Количество артикулов <SortIcon field="articlesCount" />
                        </th>
                        <th
                          style={{
                            ...thStyle,
                            textAlign: 'center',
                            width: `${COL_WIDTHS_PCT.status}%`,
                            ...typography.body,
                            ...FONT_PAGE_SMALL,
                            fontWeight: 600,
                          }}
                          onClick={() => handleSort('status')}
                        >
                          Статус <SortIcon field="status" />
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {campaigns.map((c, idx) => (
                        <tr
                          key={c.id}
                          style={{
                            backgroundColor: idx % 2 === 0 ? colors.bgWhite : colors.bgGrayLight,
                            transition: transitions.fast,
                          }}
                        >
                          <td style={{ padding: '6px 10px', borderBottom: `1px solid ${colors.border}`, ...tdOverflowStyle, ...FONT_PAGE_SMALL }}>
                            {formatCampaignDate(c.createdAt)}
                          </td>
                          <td style={{ padding: '6px 10px', borderBottom: `1px solid ${colors.border}`, ...tdOverflowStyle, ...FONT_PAGE_SMALL }}>
                            {formatCampaignDateTime(c.updatedAt)}
                          </td>
                          <td style={{ padding: '6px 10px', borderBottom: `1px solid ${colors.border}`, ...tdOverflowStyle, ...FONT_PAGE_SMALL }}>
                            {isOzonCabinet ? (
                              <span
                                data-tour-id={idx === 0 ? ONBOARDING_TARGETS.BIDDER_CAMPAIGN_NAME : undefined}
                                style={{ fontWeight: 500 }}
                              >
                                {c.name}
                              </span>
                            ) : (
                              <Link
                                to={`/advertising/campaigns/${c.id}/manage`}
                                onClick={guardClick}
                                data-tour-id={idx === 0 ? ONBOARDING_TARGETS.BIDDER_CAMPAIGN_NAME : undefined}
                                style={{ fontWeight: 500, color: colors.primary, textDecoration: 'none' }}
                              >
                                {c.name}
                              </Link>
                            )}
                          </td>
                          <td style={{ padding: '6px 10px', borderBottom: `1px solid ${colors.border}`, ...tdOverflowStyle, ...FONT_PAGE_SMALL, color: colors.textSecondary }}>
                            {isOzonCabinet ? (
                              c.id
                            ) : (
                              <Link
                                to={`/advertising/campaigns/${c.id}/manage`}
                                onClick={guardClick}
                                style={{ color: colors.textSecondary, textDecoration: 'none' }}
                              >
                                {c.id}
                              </Link>
                            )}
                          </td>
                          <td style={{ padding: '6px 10px', borderBottom: `1px solid ${colors.border}`, ...tdOverflowStyle, ...FONT_PAGE_SMALL }}>
                            {c.type || '-'}
                          </td>
                          <td style={{ textAlign: 'center', padding: '6px 10px', borderBottom: `1px solid ${colors.border}`, ...FONT_PAGE_SMALL }}>
                            {formatNum(c.articlesCount)}
                          </td>
                          <td
                            data-tour-id={idx === 0 ? ONBOARDING_TARGETS.BIDDER_STATUS : undefined}
                            style={{ textAlign: 'center', padding: '8px 10px', borderBottom: `1px solid ${colors.border}` }}
                          >
                            {renderStatusCell(c)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  paddingTop: spacing.md,
                  flexShrink: 0,
                }}
              >
                <Pagination
                  current={page}
                  pageSize={pageSize}
                  total={campaignsTotal}
                  showSizeChanger
                  pageSizeOptions={PAGE_SIZE_OPTIONS}
                  showTotal={(total, range) => `${range[0]}–${range[1]} из ${total}`}
                  locale={{ items_per_page: '/ стр.' }}
                  onChange={(nextPage, nextSize) => {
                    if (nextSize !== pageSize) {
                      setPageSize(nextSize)
                      setPage(1)
                      return
                    }
                    setPage(nextPage)
                  }}
                />
              </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
