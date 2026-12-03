import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Select } from 'antd'
import type { ArticleSummary } from '../types/analytics'

interface ArticleSubjectBulkSelectProps {
  /** Список артикулов, по которым строим предметы. */
  articles: ArticleSummary[]
  /** Текущие исключения — чтобы сбросить подпись, если отбор уже не совпадает с предметом. */
  excludedNmIds: Set<number>
  /** Обновить набор исключений после выбора предмета. */
  onExcludedChange: (next: Set<number>) => void
  /** Ширина селекта. */
  style?: CSSProperties
}

/**
 * Выбор предмета оставляет отмеченными только артикулы этого предмета.
 * В селекте остаётся название выбранного предмета.
 */
export default function ArticleSubjectBulkSelect({
  articles,
  excludedNmIds,
  onExcludedChange,
  style,
}: ArticleSubjectBulkSelectProps) {
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null)

  const nmIdsBySubject = useMemo(() => {
    const map = new Map<string, number[]>()
    for (const article of articles) {
      const subject = (article.subjectName ?? '').trim()
      if (!subject) {
        continue
      }
      const list = map.get(subject)
      if (list) {
        list.push(article.nmId)
      } else {
        map.set(subject, [article.nmId])
      }
    }
    return map
  }, [articles])

  const options = useMemo(
    () =>
      Array.from(nmIdsBySubject.entries())
        .sort((a, b) => a[0].localeCompare(b[0], 'ru'))
        .map(([subject, nmIds]) => ({
          value: subject,
          label: `${subject} (${nmIds.length})`,
        })),
    [nmIdsBySubject],
  )

  useEffect(() => {
    if (selectedSubject == null) {
      return
    }
    const keep = nmIdsBySubject.get(selectedSubject)
    if (keep == null || keep.length === 0) {
      setSelectedSubject(null)
      return
    }
    const matches =
      keep.every((nmId) => !excludedNmIds.has(nmId)) &&
      articles.every(
        (article) =>
          keep.includes(article.nmId) || excludedNmIds.has(article.nmId),
      )
    if (!matches) {
      setSelectedSubject(null)
    }
  }, [articles, excludedNmIds, nmIdsBySubject, selectedSubject])

  if (options.length === 0) {
    return null
  }

  return (
    <Select
      size="small"
      showSearch
      allowClear
      placeholder="Предмет"
      optionFilterProp="label"
      options={options}
      value={selectedSubject}
      style={{ width: 230, flex: '0 0 230px', ...style }}
      popupMatchSelectWidth={false}
      dropdownStyle={{ minWidth: 280 }}
      getPopupContainer={(node) => node.parentElement ?? document.body}
      onClear={() => setSelectedSubject(null)}
      onSelect={(subject: string) => {
        const keep = new Set(nmIdsBySubject.get(subject) ?? [])
        if (keep.size === 0) {
          return
        }
        const excluded = new Set<number>()
        for (const article of articles) {
          if (!keep.has(article.nmId)) {
            excluded.add(article.nmId)
          }
        }
        setSelectedSubject(subject)
        onExcludedChange(excluded)
      }}
    />
  )
}
