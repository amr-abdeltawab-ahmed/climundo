import '@fontsource/ibm-plex-sans-arabic/arabic-400.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, NavLink, Route, Routes } from 'react-router'
import { useApi, type Meta, type Region } from './api'
import { firstLang, I18n, words, type Lang } from './i18n'
import './index.css'
import { About } from './pages/About'
import { Data } from './pages/Data'
import { Explore } from './pages/Explore'
import { Button, Empty, Loaded } from './ui'

// The data changes only when someone runs the importer.
const client = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60_000, retry: 1, refetchOnWindowFocus: false } } })

function Pages({ lang }: { lang: Lang }) {
  const w = words(lang)
  const meta = useApi<Meta>('meta', lang)
  const regions = useApi<{ features: Region[] }>('regions', lang)
  const withData = (page: (meta: Meta) => React.ReactNode) => <Loaded query={meta}>{page}</Loaded>
  return (
    <Routes>
      <Route
        path="/"
        element={withData((found) => (
          <Loaded query={regions}>
            {({ features }) => (found.coverage.length && features.length ? <Explore meta={found} regions={features} /> : <Empty text={w.t('noDataChoice')} />)}
          </Loaded>
        ))}
      />
      <Route path="/data" element={withData((found) => <Data meta={found} />)} />
      <Route path="/about" element={<About />} />
      <Route path="*" element={<Empty text={w.t('pageNotFound')} />} />
    </Routes>
  )
}

const systemDark = () => matchMedia('(prefers-color-scheme: dark)').matches

function App() {
  const [lang, setLang] = useState<Lang>(() => firstLang(localStorage.getItem('lang'), navigator.language))
  // null follows the system.
  const [theme, setTheme] = useState(() => localStorage.getItem('theme'))
  const w = useMemo(() => words(lang), [lang])
  const dark = theme ? theme === 'dark' : systemDark()

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  }, [lang])
  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme
  }, [theme])

  const choose = (key: 'lang' | 'theme', value: string) => {
    localStorage.setItem(key, value)
    if (key === 'lang') setLang(value as Lang)
    else setTheme(value)
  }

  return (
    <I18n.Provider value={w}>
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:bg-panel focus:p-2">
        {w.t('skip')}
      </a>
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex max-w-[100rem] flex-wrap items-center gap-x-6 gap-y-2 px-3 py-2.5 sm:px-5">
          <p className="flex items-center gap-2 text-lg font-semibold tracking-tight" dir="ltr">
            <img src="/icon.svg" alt="" className="size-8" />
            Climundo
          </p>
          <nav className="flex gap-1 text-sm max-sm:order-last max-sm:w-full max-sm:rounded-xl max-sm:bg-sea max-sm:p-1">
            {(['explore', 'data', 'about'] as const).map((key) => (
              <NavLink key={key} to={key === 'explore' ? '/' : `/${key}`} className={({ isActive }) => `rounded-lg px-3 py-2 text-center max-sm:grow ${isActive ? 'bg-sea font-semibold text-accent max-sm:bg-panel' : 'hover:bg-sea'}`}>
                {w.t(key)}
              </NavLink>
            ))}
          </nav>
          <div className="ms-auto flex gap-2">
            <Button onClick={() => choose('lang', lang === 'en' ? 'ar' : 'en')} lang={lang === 'en' ? 'ar' : 'en'} icon="globe">
              {w.t('otherLanguage')}
            </Button>
            <Button icon={dark ? 'sun' : 'moon'} onClick={() => choose('theme', dark ? 'light' : 'dark')} aria-label={w.t(dark ? 'lightTheme' : 'darkTheme')} title={w.t(dark ? 'lightTheme' : 'darkTheme')} />
          </div>
        </div>
      </header>
      <main id="content" className="mx-auto max-w-[100rem] px-3 py-4 sm:px-5">
        <p className="mb-3 text-sm text-muted">{`${w.t('tagline')}. ${w.t('sample')}`}</p>
        <Pages lang={lang} />
      </main>
    </I18n.Provider>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      {/* Without this a ticked box flickers back until the address has changed. */}
      <BrowserRouter useTransitions={false}>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
