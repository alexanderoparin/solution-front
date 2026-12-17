import apiClient from './client'
import type {
  PlanDto,
  CreatePlanRequest,
  UpdatePlanRequest,
  SubscriptionDto,
  PaymentDto,
  AdminPaymentDto,
  ExtendSubscriptionRequest,
  TriggerCooldownResponse,
  WbApiEventDto,
  WbApiEventStatus,
  WbApiEventType,
  WbApiEventSortField,
  SortDirection,
  PageResponse,
  WbApiEventStatsDto,
  WbApiEventTypeStatsDto,
  WbApiEventCabinetStatsDto,
  OzonApiEventDto,
  OzonApiEventStatus,
  OzonApiEventType,
  OzonApiEventSortField,
  OzonApiEventStatsDto,
  OzonApiEventTypeStatsDto,
  OzonApiEventCabinetStatsDto,
  AccountDeletionRequestAdminDto,
  MessageResponse,
  CabinetBillingOverviewDto,
  CreatePromoCodeRequest,
  PromoCodeAdminDto,
  UpdatePromoCodeRequest,
  PromoCodeRedemptionAdminDto,
} from '../types/api'

export const adminApi = {
  getPlans: async (): Promise<PlanDto[]> => {
    const response = await apiClient.get<PlanDto[]>('/admin/plans')
    return response.data
  },

  createPlan: async (data: CreatePlanRequest): Promise<PlanDto> => {
    const response = await apiClient.post<PlanDto>('/admin/plans', data)
    return response.data
  },

  updatePlan: async (id: number, data: UpdatePlanRequest): Promise<PlanDto> => {
    const response = await apiClient.put<PlanDto>(`/admin/plans/${id}`, data)
    return response.data
  },

  getUserSubscriptions: async (userId: number): Promise<SubscriptionDto[]> => {
    const response = await apiClient.get<SubscriptionDto[]>(`/admin/users/${userId}/subscriptions`)
    return response.data
  },

  getUserPayments: async (userId: number): Promise<PaymentDto[]> => {
    const response = await apiClient.get<PaymentDto[]>(`/admin/users/${userId}/payments`)
    return response.data
  },

  getPayments: async (params: {
    page: number
    size: number
    email?: string
    status?: string
  }): Promise<PageResponse<AdminPaymentDto>> => {
    const response = await apiClient.get<PageResponse<AdminPaymentDto>>('/admin/payments', {
      params: {
        page: params.page,
        size: params.size,
        email: params.email || undefined,
        status: params.status || undefined,
      },
    })
    return response.data
  },

  extendSubscription: async (data: ExtendSubscriptionRequest): Promise<SubscriptionDto> => {
    const response = await apiClient.post<SubscriptionDto>('/admin/subscription/extend', data)
    return response.data
  },

  getCabinetSubscriptions: async (cabinetId: number): Promise<SubscriptionDto[]> => {
    const response = await apiClient.get<SubscriptionDto[]>(`/admin/cabinets/${cabinetId}/subscriptions`)
    return response.data
  },

  getCabinetsBilling: async (params: {
    page: number
    size: number
    search?: string
    sortBy?: string
    sortDir?: 'ASC' | 'DESC'
  }): Promise<PageResponse<CabinetBillingOverviewDto>> => {
    const response = await apiClient.get<PageResponse<CabinetBillingOverviewDto>>('/admin/cabinets/billing', {
      params: {
        page: params.page,
        size: params.size,
        search: params.search || undefined,
        sortBy: params.sortBy,
        sortDir: params.sortDir,
      },
    })
    return response.data
  },

  /** Кулдаун ручного запуска «обновить кабинеты» (не чаще 1 раза в 5 мин). Для админов и менеджеров. */
  getTriggerCooldown: async (): Promise<TriggerCooldownResponse> => {
    const response = await apiClient.get<TriggerCooldownResponse>('/admin/trigger-cooldown')
    return response.data
  },

  getWbEvents: async (params: {
    page: number
    size: number
    status?: WbApiEventStatus
    eventType?: WbApiEventType
    cabinetId?: number
    sortBy?: WbApiEventSortField
    sortDir?: SortDirection
  }): Promise<PageResponse<WbApiEventDto>> => {
    const response = await apiClient.get<PageResponse<WbApiEventDto>>('/admin/wb-events', { params })
    return response.data
  },

  getWbEvent: async (eventId: number): Promise<WbApiEventDto> => {
    const response = await apiClient.get<WbApiEventDto>(`/admin/wb-events/${eventId}`)
    return response.data
  },

  getWbEventsStats: async (): Promise<WbApiEventStatsDto> => {
    const response = await apiClient.get<WbApiEventStatsDto>('/admin/wb-events/stats')
    return response.data
  },

  getWbEventsStatsByType: async (status?: WbApiEventStatus): Promise<WbApiEventTypeStatsDto> => {
    const response = await apiClient.get<WbApiEventTypeStatsDto>('/admin/wb-events/stats-by-type', {
      params: { status },
    })
    return response.data
  },

  getWbEventsStatsByCabinet: async (status?: WbApiEventStatus, eventType?: WbApiEventType): Promise<WbApiEventCabinetStatsDto> => {
    const response = await apiClient.get<WbApiEventCabinetStatsDto>('/admin/wb-events/stats-by-cabinet', {
      params: { status, eventType },
    })
    return response.data
  },

  retryWbEvent: async (eventId: number): Promise<{ message: string }> => {
    const response = await apiClient.post<{ message: string }>(`/admin/wb-events/${eventId}/retry`)
    return response.data
  },

  retryAllFailedFinalWbEvents: async (): Promise<{ message: string; updatedCount: string }> => {
    const response = await apiClient.post<{ message: string; updatedCount: string }>('/admin/wb-events/retry-failed-final')
    return response.data
  },

  retryAllCancelledWbEvents: async (): Promise<{ message: string; updatedCount: string }> => {
    const response = await apiClient.post<{ message: string; updatedCount: string }>('/admin/wb-events/retry-cancelled')
    return response.data
  },

  cancelWbEvent: async (eventId: number): Promise<{ message: string }> => {
    const response = await apiClient.post<{ message: string }>(`/admin/wb-events/${eventId}/cancel`)
    return response.data
  },

  getOzonEvents: async (params: {
    page: number
    size: number
    status?: OzonApiEventStatus
    eventType?: OzonApiEventType
    cabinetId?: number
    sortBy?: OzonApiEventSortField
    sortDir?: SortDirection
  }): Promise<PageResponse<OzonApiEventDto>> => {
    const response = await apiClient.get<PageResponse<OzonApiEventDto>>('/admin/ozon-events', { params })
    return response.data
  },

  getOzonEvent: async (eventId: number): Promise<OzonApiEventDto> => {
    const response = await apiClient.get<OzonApiEventDto>(`/admin/ozon-events/${eventId}`)
    return response.data
  },

  getOzonEventsStats: async (): Promise<OzonApiEventStatsDto> => {
    const response = await apiClient.get<OzonApiEventStatsDto>('/admin/ozon-events/stats')
    return response.data
  },

  getOzonEventsStatsByType: async (status?: OzonApiEventStatus): Promise<OzonApiEventTypeStatsDto> => {
    const response = await apiClient.get<OzonApiEventTypeStatsDto>('/admin/ozon-events/stats-by-type', {
      params: { status },
    })
    return response.data
  },

  getOzonEventsStatsByCabinet: async (
    status?: OzonApiEventStatus,
    eventType?: OzonApiEventType
  ): Promise<OzonApiEventCabinetStatsDto> => {
    const response = await apiClient.get<OzonApiEventCabinetStatsDto>('/admin/ozon-events/stats-by-cabinet', {
      params: { status, eventType },
    })
    return response.data
  },

  retryOzonEvent: async (eventId: number): Promise<{ message: string }> => {
    const response = await apiClient.post<{ message: string }>(`/admin/ozon-events/${eventId}/retry`)
    return response.data
  },

  retryAllFailedFinalOzonEvents: async (): Promise<{ message: string; updatedCount: string }> => {
    const response = await apiClient.post<{ message: string; updatedCount: string }>('/admin/ozon-events/retry-failed-final')
    return response.data
  },

  retryAllCancelledOzonEvents: async (): Promise<{ message: string; updatedCount: string }> => {
    const response = await apiClient.post<{ message: string; updatedCount: string }>('/admin/ozon-events/retry-cancelled')
    return response.data
  },

  cancelOzonEvent: async (eventId: number): Promise<{ message: string }> => {
    const response = await apiClient.post<{ message: string }>(`/admin/ozon-events/${eventId}/cancel`)
    return response.data
  },

  getDeletionRequests: async (): Promise<AccountDeletionRequestAdminDto[]> => {
    const response = await apiClient.get<AccountDeletionRequestAdminDto[]>('/admin/deletion-requests')
    return response.data
  },

  getPendingDeletionRequestsCount: async (): Promise<number> => {
    const response = await apiClient.get<{ count: number }>('/admin/deletion-requests/pending-count')
    return response.data.count
  },

  approveDeletionRequest: async (requestId: number): Promise<MessageResponse> => {
    const response = await apiClient.post<MessageResponse>(`/admin/deletion-requests/${requestId}/approve`)
    return response.data
  },

  rejectDeletionRequest: async (requestId: number): Promise<MessageResponse> => {
    const response = await apiClient.post<MessageResponse>(`/admin/deletion-requests/${requestId}/reject`)
    return response.data
  },

  getPromoCodes: async (): Promise<PromoCodeAdminDto[]> => {
    const response = await apiClient.get<PromoCodeAdminDto[]>('/admin/promo-codes')
    return response.data
  },

  createPromoCode: async (data: CreatePromoCodeRequest): Promise<PromoCodeAdminDto> => {
    const response = await apiClient.post<PromoCodeAdminDto>('/admin/promo-codes', data)
    return response.data
  },

  updatePromoCode: async (promoId: number, data: UpdatePromoCodeRequest): Promise<PromoCodeAdminDto> => {
    const response = await apiClient.put<PromoCodeAdminDto>(`/admin/promo-codes/${promoId}`, data)
    return response.data
  },

  setPromoCodeActive: async (promoId: number, active: boolean): Promise<PromoCodeAdminDto> => {
    const response = await apiClient.patch<PromoCodeAdminDto>(`/admin/promo-codes/${promoId}/active`, {
      active,
    })
    return response.data
  },

  getPromoCodeRedemptions: async (params: {
    page: number
    size: number
    code?: string
  }): Promise<PageResponse<PromoCodeRedemptionAdminDto>> => {
    const response = await apiClient.get<PageResponse<PromoCodeRedemptionAdminDto>>(
      '/admin/promo-codes/redemptions',
      {
        params: {
          page: params.page,
          size: params.size,
          code: params.code || undefined,
        },
      },
    )
    return response.data
  },
}
