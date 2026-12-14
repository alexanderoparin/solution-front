/**
 * Персист фильтров списка «Управление РК» (по id кабинета).
 */

const searchKey = (cabinetId: number) => `bidder_campaigns_search_${cabinetId}`
const statusKey = (cabinetId: number) => `bidder_campaigns_status_${cabinetId}`

export type BidderStatusFilterStored = 'all' | 'running' | 'waiting' | 'off'

const STATUS_VALUES: ReadonlySet<string> = new Set(['all', 'running', 'waiting', 'off'])

export function readBidderCampaignsSearch(cabinetId: number | null): string {
  if (cabinetId == null) return ''
  try {
    const value = localStorage.getItem(searchKey(cabinetId))
    return typeof value === 'string' ? value : ''
  } catch {
    return ''
  }
}

export function writeBidderCampaignsSearch(cabinetId: number | null, query: string): void {
  if (cabinetId == null) return
  try {
    localStorage.setItem(searchKey(cabinetId), query)
  } catch {
    /* quota / private mode */
  }
}

export function readBidderCampaignsStatus(cabinetId: number | null): BidderStatusFilterStored {
  if (cabinetId == null) return 'all'
  try {
    const value = localStorage.getItem(statusKey(cabinetId))
    if (value != null && STATUS_VALUES.has(value)) {
      return value as BidderStatusFilterStored
    }
    return 'all'
  } catch {
    return 'all'
  }
}

export function writeBidderCampaignsStatus(
  cabinetId: number | null,
  status: BidderStatusFilterStored
): void {
  if (cabinetId == null) return
  try {
    localStorage.setItem(statusKey(cabinetId), status)
  } catch {
    /* ignore */
  }
}
