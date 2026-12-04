import { useTranslation } from 'react-i18next'

export default function VocabularyWarning({ loading, onRetry }) {
  const { t } = useTranslation()
  return (
    <div role="alert" className="px-4 py-3 text-center text-sm text-error">
      {t('vocabulary.loadError')}{' '}
      <button type="button" className="underline disabled:opacity-50" disabled={loading} onClick={onRetry}>
        {t('vocabulary.retry')}
      </button>
    </div>
  )
}
