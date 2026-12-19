import dayjs from 'dayjs'
import type { AbTest } from '../types/abTest'

/** Подпись интервала ротации (как в форме создания). */
export function formatRotationInterval(minutes: number | null | undefined): string {
  if (minutes == null) return '—'
  return minutes < 60 ? `${minutes} мин` : `${minutes / 60} ч`
}

/** Значение «Периодичность ротации». */
export function formatRotationSummary(item: AbTest): string {
  if (item.rotationMode === 'ROTATION_BY_VIEWS') {
    return `каждые ${item.rotationViewsThreshold ?? '—'} показов`
  }
  return `каждые ${formatRotationInterval(item.rotationIntervalMinutes)}`
}

/** Значение «Когда остановить тест». */
export function formatStopSummary(item: AbTest): string {
  if (item.stopMode === 'TRUST_US') {
    return 'доверить Clicki'
  }
  const days = item.durationDays != null ? `${item.durationDays} дн.` : '—'
  const until = item.endsAt ? ` · до ${dayjs(item.endsAt).format('DD.MM.YYYY')}` : ''
  return `${days}${until}`
}

/** Значение «По завершении». */
export function formatFinishSummary(item: AbTest): string {
  return item.finishAction === 'KEEP_WINNER' ? 'оставить победителя' : 'вернуть исходное'
}

/** Короткая строка для карточки списка. */
export function formatRotationLabel(item: AbTest): string {
  return `Ротация: ${formatRotationSummary(item)}`
}

/** Короткая строка для карточки списка. */
export function formatStopLabel(item: AbTest): string {
  return `Стоп: ${formatStopSummary(item)}`
}

/** Короткая строка для карточки списка. */
export function formatFinishLabel(item: AbTest): string {
  return `По завершении: ${formatFinishSummary(item)}`
}

/** Строка «почему отключён» для списка и деталки. */
export function formatDisabledSummary(item: AbTest): string | null {
  if (item.status !== 'DISABLED') return null
  const parts: string[] = []
  if (item.stopReasonLabel) {
    parts.push(item.stopReasonLabel)
  } else {
    parts.push('Тест завершён')
  }
  if (item.stoppedByDisplay) {
    parts.push(item.stoppedByDisplay)
  }
  if (item.finishedAt) {
    parts.push(dayjs(item.finishedAt).format('DD.MM.YY HH:mm'))
  }
  return parts.join(' · ')
}

/** Склонение «N тест / теста / тестов». */
export function formatAbTestsCount(count: number): string {
  const n = Math.abs(count) % 100
  const n1 = n % 10
  if (n > 10 && n < 20) {
    return `${count} тестов`
  }
  if (n1 === 1) {
    return `${count} тест`
  }
  if (n1 >= 2 && n1 <= 4) {
    return `${count} теста`
  }
  return `${count} тестов`
}

/**
 * Статус квоты А/Б в карточке услуг: остаток тестов или «Безлимит».
 */
export function formatAbTestsQuotaStatus(options: {
  unlimited?: boolean | null
  remaining?: number | null
  activated?: boolean | null
  connected?: boolean
}): string {
  if (options.unlimited) {
    return 'Безлимит'
  }
  if (!options.connected && !options.activated) {
    return 'Не подключен'
  }
  return formatAbTestsCount(options.remaining ?? 0)
}
