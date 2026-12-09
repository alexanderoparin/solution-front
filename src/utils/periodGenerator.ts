import dayjs from 'dayjs'
import type { Period } from '../types/analytics'

const PERIOD_COUNT = 4
const PERIOD_DAYS = 3
/** Длина нового периода по умолчанию (включительно). */
const DEFAULT_NEW_PERIOD_DAYS = 7

/**
 * Стабильный uid периода для React-ключей и идентификации в UI.
 */
export function createPeriodUid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

/**
 * Гарантирует uid у каждого периода (для старых записей в localStorage).
 */
export function ensurePeriodUid(period: Omit<Period, 'uid'> & { uid?: string }): Period {
  if (period.uid) {
    return period as Period
  }
  return { ...period, uid: createPeriodUid() }
}

/** Сравнение периодов по хронологии (ранний → свежий). */
export function comparePeriodsChronologically(a: Period, b: Period): number {
  const fromCmp = a.dateFrom.localeCompare(b.dateFrom)
  if (fromCmp !== 0) return fromCmp
  const toCmp = a.dateTo.localeCompare(b.dateTo)
  if (toCmp !== 0) return toCmp
  return a.id - b.id
}

/** Сортировка по хронологии без смены номеров (цвет за номером не прыгает). */
export function sortPeriodsChronologically(periods: Period[]): Period[] {
  return [...periods].sort(comparePeriodsChronologically)
}

/**
 * Сортировка по хронологии и нумерация 1..N.
 * Период 1 — самый ранний; цвет везде берётся от этого номера.
 * uid сохраняется (или создаётся, если отсутствует).
 */
export function sortAndRenumberPeriods(periods: Period[]): Period[] {
  return sortPeriodsChronologically(periods).map((period, index) => ({
    ...ensurePeriodUid(period),
    id: index + 1,
    name: `период №${index + 1}`,
  }))
}

/**
 * Нормализация state периодов: уникальные uid, лимит maxCount, нумерация 1..N.
 * Защита от дублей uid (ломают React-ключи) и разрастания списка сверх лимита.
 */
export function normalizePeriodsState(
  periods: Period[],
  maxCount: number = Number.POSITIVE_INFINITY,
): Period[] {
  const seenUids = new Set<string>()
  const unique: Period[] = []
  for (const period of periods) {
    const withUid = ensurePeriodUid(period)
    let uid = withUid.uid
    if (seenUids.has(uid)) {
      uid = createPeriodUid()
    }
    seenUids.add(uid)
    unique.push(uid === withUid.uid ? withUid : { ...withUid, uid })
  }
  const limited =
    Number.isFinite(maxCount) && maxCount > 0 ? unique.slice(0, maxCount) : unique
  return sortAndRenumberPeriods(limited)
}

/**
 * Свободный номер периода 1..maxCount (для добавления без перекраски остальных).
 */
export function allocatePeriodId(periods: Period[], maxCount: number): number {
  const used = new Set(periods.map((period) => period.id))
  for (let id = 1; id <= maxCount; id++) {
    if (!used.has(id)) return id
  }
  return periods.length + 1
}

/**
 * Новый период сразу перед самым ранним из уже выбранных.
 * Длина — dayCount дней включительно (по умолчанию 7).
 * После {@link sortAndRenumberPeriods} станет Периодом 1 (слева).
 */
export function createPeriodBeforeEarliest(
  periods: Period[],
  dayCount: number = DEFAULT_NEW_PERIOD_DAYS,
): Period {
  const earliestFrom =
    periods.length === 0
      ? dayjs().subtract(1, 'day')
      : periods.reduce((min, period) => {
          const from = dayjs(period.dateFrom)
          return from.isBefore(min) ? from : min
        }, dayjs(periods[0].dateFrom))

  const dateTo = earliestFrom.subtract(1, 'day')
  const dateFrom = dateTo.subtract(dayCount - 1, 'day')
  return {
    id: 0,
    uid: createPeriodUid(),
    name: '',
    dateFrom: dateFrom.format('YYYY-MM-DD'),
    dateTo: dateTo.format('YYYY-MM-DD'),
  }
}

/**
 * Добавляет период слева по времени: даты существующих не меняются, нумерация 1..N.
 */
export function addPeriodBeforeEarliest(
  periods: Period[],
  dayCount: number = DEFAULT_NEW_PERIOD_DAYS,
): Period[] {
  return sortAndRenumberPeriods([...periods, createPeriodBeforeEarliest(periods, dayCount)])
}

/**
 * Нормализация из localStorage: порядок по датам; если нумерация «наоборот» — перенумеровать.
 * Всегда проставляет uid, если его ещё нет.
 */
export function normalizeLoadedPeriods(periods: Period[]): Period[] {
  const sorted = sortPeriodsChronologically(periods).map(ensurePeriodUid)
  if (sorted.length < 2) return sorted
  const earliestId = sorted[0].id
  const latestId = sorted[sorted.length - 1].id
  if (earliestId > latestId) {
    return sortAndRenumberPeriods(sorted)
  }
  const ids = new Set(sorted.map((period) => period.id))
  if (ids.size !== sorted.length || sorted.some((period) => period.id < 1)) {
    return sortAndRenumberPeriods(sorted)
  }
  return sorted
}

/**
 * Генерирует 4 периода по 3 дня, начиная со вчерашней даты.
 * Периоды не пересекаются. Период 1 — самый ранний.
 */
export function generateDefaultPeriods(): Period[] {
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)

  const periods: Period[] = []

  for (let i = 0; i < PERIOD_COUNT; i++) {
    const periodEnd = new Date(yesterday)
    periodEnd.setDate(periodEnd.getDate() - i * PERIOD_DAYS)

    const periodStart = new Date(periodEnd)
    periodStart.setDate(periodStart.getDate() - (PERIOD_DAYS - 1))

    periods.push({
      id: 0,
      uid: createPeriodUid(),
      name: '',
      dateFrom: formatDate(periodStart),
      dateTo: formatDate(periodEnd),
    })
  }

  return sortAndRenumberPeriods(periods)
}

/**
 * Форматирует дату в формат YYYY-MM-DD.
 */
function formatDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Валидирует периоды - проверяет только наличие дат и их корректность.
 * Пересечения периодов разрешены.
 */
export function validatePeriods(periods: Period[]): boolean {
  if (!periods || periods.length === 0) {
    return false
  }
  
  for (let i = 0; i < periods.length; i++) {
    const period = periods[i]
    if (!period.dateFrom || !period.dateTo) {
      return false
    }
    
    const dateFrom = new Date(period.dateFrom)
    const dateTo = new Date(period.dateTo)
    
    // Проверяем только, что даты валидны
    if (isNaN(dateFrom.getTime()) || isNaN(dateTo.getTime())) {
      return false
    }
  }
  
  return true
}

