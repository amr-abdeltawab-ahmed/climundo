import type { Meta } from '../api'
import { useWords } from '../i18n'
import { available } from '../state'
import { Card, Empty } from '../ui'

export function Data({ meta }: { meta: Meta }) {
  const w = useWords()
  const parameterOf = (code: string) => meta.parameters.find((p) => p.code === code)!
  const missing = meta.parameters.filter((p) => !available(meta).includes(p))
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{w.t('data')}</h1>
      <Card title={w.t('coverage')}>
        <div>
          <table className="cards w-full text-sm">
            <thead>
              <tr>
                {(['variable', 'scenario', 'model', 'years'] as const).map((key) => (
                  <th key={key}>{w.t(key)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {meta.coverage.map((c) => (
                <tr key={`${c.parameter} ${c.scenario} ${c.model}`}>
                  <td data-label={w.t('variable')}>{`${w.name(parameterOf(c.parameter))} (${w.ltr(parameterOf(c.parameter).unit)})`}</td>
                  <td data-label={w.t('scenario')}>{w.t(c.scenario)}</td>
                  <td data-label={w.t('model')}>
                    <bdi>{c.model}</bdi>
                  </td>
                  <td data-label={w.t('years')} className="whitespace-nowrap">{w.span(c.from, c.to)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {missing.length > 0 && <p className="mt-2 text-sm text-muted">{w.t('notLoaded', { list: missing.map(w.name).join(w.lang === 'ar' ? '، ' : ', ') })}</p>}
      </Card>
      <Card title={w.t('sources')}>
        <ul className="space-y-3">
          {meta.sources.map((s) => (
            <li key={s.url}>
              <p>
                <a href={s.url} rel="noreferrer">
                  <bdi>{s.name}</bdi>
                </a>
              </p>
              <p className="text-sm text-muted">
                {w.t('licence')}: <bdi>{s.licence}</bdi>
              </p>
            </li>
          ))}
        </ul>
      </Card>
      <Card title={w.t('imports')}>
        {!meta.imports.length ? (
          <Empty text={w.t('noData')} />
        ) : (
          <div>
            <table className="cards w-full text-sm">
              <thead>
                <tr>
                  {(['file', 'status', 'rows', 'finished'] as const).map((key) => (
                    <th key={key}>{w.t(key)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {meta.imports.map((run) => (
                  <tr key={`${run.file} ${run.finished_at}`}>
                    <td data-label={w.t('file')}>
                      <bdi>{run.file}</bdi>
                    </td>
                    <td data-label={w.t('status')}>
                      {w.t(run.status === 'done' ? 'done' : 'failedImport')}
                      {run.error && <bdi className="block text-bad">{run.error}</bdi>}
                    </td>
                    <td data-label={w.t('rows')}>{w.number(run.rows)}</td>
                    <td data-label={w.t('finished')}>{w.date(run.finished_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-sm">
        <a href="/api/openapi.json">{w.t('apiDescription')}</a>
      </p>
    </div>
  )
}
