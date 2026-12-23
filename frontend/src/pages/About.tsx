import { useWords } from '../i18n'

export function About() {
  const { t } = useWords()
  return (
    <article className="card mx-auto max-w-[72ch] space-y-3 p-5 leading-relaxed sm:p-8">
      <h1 className="text-2xl font-semibold">{t('about')}</h1>
      <p>{t('aboutWhat')}</p>
      <h2 className="pt-3">{t('aboutHowTitle')}</h2>
      <p>{t('aboutHow')}</p>
      <h2 className="pt-3">{t('aboutLimitsTitle')}</h2>
      <p>{t('aboutSpread')}</p>
      <p>{t('aboutResolution')}</p>
      <p>{t('aboutMap')}</p>
      <p className="border-t border-line pt-3">{t('aboutOrigin')}</p>
      <p className="text-sm text-muted">{t('aboutFonts')}</p>
    </article>
  )
}
