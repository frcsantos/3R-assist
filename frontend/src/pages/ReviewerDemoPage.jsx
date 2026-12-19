import { useEffect, useMemo, useRef, useState } from 'react'
import {
  REVIEWER_DEMO_STORAGE_KEY,
  REVIEWER_DROPDOWNS,
  REVIEWER_EXPORT_COLUMNS,
  REVIEWER_OPTIONS,
} from '../lib/reviewerDemoData'
import { apiFetch } from '../lib/api'
import './ReviewerDemoPage.css'

const CORE_FIELDS = ['study_type', 'procedure_text', 'species', 'endpoints']

function emptyRecord() {
  return { values: {}, status: 'draft', elapsedMs: 0, runningSince: null, updatedAt: 0 }
}

function loadRecords(cases) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(REVIEWER_DEMO_STORAGE_KEY) || '{}')
    return Object.fromEntries(cases.map(({ case_id }) => {
      const item = saved[case_id] || {}
      const values = Object.fromEntries(REVIEWER_EXPORT_COLUMNS
        .filter((field) => typeof item.values?.[field] === 'string')
        .map((field) => [field, item.values[field]]))
      return [case_id, {
        ...emptyRecord(),
        values,
        status: item.status === 'complete' ? 'complete' : 'draft',
        elapsedMs: Number.isFinite(item.elapsedMs) ? Math.max(0, item.elapsedMs) : 0,
        runningSince: null,
        updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : 0,
      }]
    }))
  } catch {
    return Object.fromEntries(cases.map(({ case_id }) => [case_id, emptyRecord()]))
  }
}

function clockText(milliseconds) {
  const total = Math.floor(milliseconds / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function csvCell(value) {
  const text = String(value ?? '')
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text
  return `"${safe.replaceAll('"', '""')}"`
}

function downloadCsv(cases, records) {
  const rows = [REVIEWER_EXPORT_COLUMNS.join(',')]
  for (const item of cases) {
    const values = records[item.case_id].values
    rows.push(REVIEWER_EXPORT_COLUMNS.map((field) => csvCell(
      ['case_id', 'source_file', 'procedure_to_extract', 'domain_area'].includes(field)
        ? item[field]
        : values[field],
    )).join(','))
  }
  const blob = new Blob(['\ufeff', rows.join('\r\n'), '\r\n'], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'assist3r_extracao_demo.csv'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Wall clock, read only from event handlers.
const clockNow = () => Date.now()

const ACTIVE_CASE_KEY = `${REVIEWER_DEMO_STORAGE_KEY}.active`
const EXPERT_KEY = `${REVIEWER_DEMO_STORAGE_KEY}.expert`

function loadExpertId() {
  try { return window.localStorage.getItem(EXPERT_KEY) || '' } catch { return '' }
}

// The expert id is typed once in the top bar and written to every row on export.
function withExpertId(records, expertId) {
  return Object.fromEntries(Object.entries(records).map(([id, record]) => [id, {
    ...record, values: { ...record.values, expert_id: expertId },
  }]))
}

function loadActiveIndex(cases) {
  try {
    const index = cases.findIndex(({ case_id }) => case_id === window.localStorage.getItem(ACTIVE_CASE_KEY))
    return index >= 0 ? index : 0
  } catch {
    return 0
  }
}

// Stops every running timer, adding the time so far to elapsedMs.
function pauseAll(records) {
  const stamp = Date.now()
  return Object.fromEntries(Object.entries(records).map(([id, record]) => [id, record.runningSince
    ? { ...record, elapsedMs: record.elapsedMs + Math.max(0, stamp - record.runningSince), runningSince: null }
    : record]))
}

const READONLY_COLUMNS = ['case_id', 'source_file', 'procedure_to_extract', 'domain_area']
const WIDE_COLUMNS = ['procedure_to_extract', 'procedure_text', 'endpoints', 'expert_notes', 'clarification_questions']

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Fills an .xlsx laid out like docs/planilha_extração.xlsx
// (Extraction_1 + Lists sheets, same headers, dropdowns and integer rule), one row per case.
async function downloadXlsx(cases, records) {
  const excel = await import('exceljs')
  const { Workbook } = excel.default ?? excel
  const wb = new Workbook()
  const ws = wb.addWorksheet('Extraction_1')
  const lists = wb.addWorksheet('Lists')
  const listNames = ['species', 'sex', 'route', 'test_system', 'application', 'yes_no']
  const listRange = {}
  listNames.forEach((name, index) => {
    const column = lists.getColumn(index + 1)
    lists.getCell(1, index + 1).value = name
    REVIEWER_OPTIONS[name].forEach((option, row) => { lists.getCell(row + 2, index + 1).value = option })
    listRange[name] = `Lists!$${column.letter}$2:$${column.letter}$${REVIEWER_OPTIONS[name].length + 1}`
  })

  ws.addRow(REVIEWER_EXPORT_COLUMNS.map((field) => (REVIEWER_DROPDOWNS[field] ? `${field} \u25be` : field)))
  ws.getRow(1).font = { bold: true }
  ws.views = [{ state: 'frozen', xSplit: 3, ySplit: 1 }]
  for (const item of cases) {
    const values = records[item.case_id].values
    ws.addRow(REVIEWER_EXPORT_COLUMNS.map((field) => {
      const raw = READONLY_COLUMNS.includes(field) ? item[field] : values[field]
      if (raw === undefined || raw === '') return null
      if (['minutes_spent', 'animal_count'].includes(field) && /^\d+$/.test(String(raw))) return Number(raw)
      return raw
    }))
  }
  const last = cases.length + 1
  REVIEWER_EXPORT_COLUMNS.forEach((field, index) => {
    const column = ws.getColumn(index + 1)
    column.width = WIDE_COLUMNS.includes(field) ? 48 : 20
    for (let row = 2; row <= last; row += 1) {
      const cell = ws.getCell(`${column.letter}${row}`)
      cell.alignment = { vertical: 'top', wrapText: true }
      if (READONLY_COLUMNS.includes(field)) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEDED' } }
      if (REVIEWER_DROPDOWNS[field]) {
        cell.dataValidation = {
          type: 'list', allowBlank: true, formulae: [listRange[REVIEWER_DROPDOWNS[field]]],
          // application may hold several values joined by ";", so only warn.
          ...(field === 'application' ? { errorStyle: 'warning' } : {}),
        }
      } else if (field === 'animal_count') {
        const ref = `${column.letter}${row}`
        cell.dataValidation = {
          type: 'custom', allowBlank: true,
          formulae: [`OR(${ref}="",${ref}="NOT_STATED",AND(ISNUMBER(${ref}),${ref}>=0,${ref}=INT(${ref})))`],
        }
      }
    }
  })
  const buffer = await wb.xlsx.writeBuffer()
  triggerDownload(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'planilha_extracao.xlsx')
}

function Chevron({ direction = 'right' }) {
  return <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" className={direction === 'left' ? 'rotate-180' : ''}>
    <path d="m7.5 4.5 5.5 5.5-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

function CheckIcon() {
  return <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true">
    <path d="m4.5 10 3.5 3.5L15.5 6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
}

const FIELD_INFO = {
  study_type: {
    text: 'Em uma linha, diga qual é o objetivo ou a hipótese do estudo, com os termos do próprio artigo. Inclua o desenho ou modelo e a exposição principal. Pode aproveitar palavras do objetivo, sem copiá-lo inteiro. Não é o que foi medido (isso vai em "Desfechos medidos") nem uma classificação sua pela substância.',
    example: 'Avaliar a toxicidade oral subaguda de 28 dias da substância X em ratos',
  },
  procedure_text: {
    text: 'Descreva em 1 a 3 frases o que foi feito com o animal, só no procedimento indicado em "procedimento a extrair". Não é o abstract nem a seção de métodos inteira: diga quem recebeu o quê, por qual via e por quanto tempo. Use só o artigo (inclusive tabelas e legendas). Se o texto apenas remete a outro trabalho, escreva NOT_STATED e cite o campo em "Campos apenas referenciados".',
    example: 'Ratos Wistar machos receberam a substância X por gavagem, uma vez ao dia, durante 28 dias.',
  },
  species: {
    text: 'Espécie dos animais do procedimento. Tecido ou órgão de um animal nomeado conta como essa espécie. Use "other" para espécies fora da lista. Deixe sem espécie apenas em cultura de células sem origem animal declarada.',
    example: 'Olhos obtidos de bovinos em abatedouro: espécie bovina.',
  },
  sex: {
    text: 'Sexo dos animais do procedimento: male, female, both ou NOT_STATED. Se o texto não diz, mas decorre do que está escrito, é inferência: cite "sex" em "Campos inferidos" e explique nas notas.',
    example: 'O texto fala só em "ratas prenhes": female, e "sex" em Campos inferidos.',
  },
  strain_or_line: {
    text: 'Linhagem, cepa ou linha transgênica, como escrita no artigo. Se o texto não informa, NOT_STATED; se só remete a outro trabalho, NOT_STATED e cite o campo em "Campos apenas referenciados".',
    example: 'Wistar; C57BL/6J; camundongo transgênico APP/PS1',
  },
  animal_count: {
    text: 'Número total de animais do procedimento, como inteiro. Use só o que está explícito: não some grupos por conta própria. Se não houver o total, NOT_STATED e explique nas notas o que o texto diz.',
    example: '40. Se o texto só diz "10 por grupo": NOT_STATED, e nas notas "n = 10 por grupo".',
  },
  test_system: {
    text: 'Marque todos os sistemas de teste do procedimento (no máximo 2). Use in_vivo para o procedimento com animais. Acrescente outro (ex.: ex_vivo) só se o procedimento incluir também esse sistema.',
    example: 'in_vivo; ou in_vivo + ex_vivo (animal tratado e depois tecido analisado fora do corpo).',
  },
  route: {
    text: 'Marque todas as vias do procedimento (no máximo 3). Anestesia, sedação e eutanásia não contam, salvo se forem o objeto do estudo. Se a via não for relevante (exposição ambiental, cirurgia etc.), marque not-applicable.',
    example: 'Gavagem: oral. Gavagem e aplicação na pele: oral + cutaneous.',
  },
  application: {
    text: 'Marque todas as finalidades do estudo que o artigo declara. É uma escolha da lista, diferente da descrição livre do objetivo ou hipótese.',
    example: 'Estudo de segurança de um ingrediente para aprovação: regulatory-use.',
  },
  endpoints: {
    text: 'O que foi medido ou observado, nos termos do artigo, separado por ";". Não repita aqui o objetivo do estudo. Você não precisa mapear para o catálogo de métodos: a equipe faz isso depois.',
    example: 'peso corporal; mortalidade; histopatologia do fígado',
  },
  regulatory_or_guideline_reference: {
    text: 'Diretriz citada no artigo para este procedimento. Escreva "none" se o texto não cita nenhuma e NOT_STATED se não for possível saber.',
    example: 'OECD TG 420',
  },
  inferred_fields: {
    text: 'Nomes dos campos cujo valor não está escrito, mas decorre do texto. Separe por ";", explique cada um nas notas e use com parcimônia.',
    example: 'sex; animal_count',
  },
  referenced_fields: {
    text: 'Nomes dos campos que o texto apenas remete a outro trabalho. Nesses campos, escreva NOT_STATED e não busque a referência. Separe por ";".',
    example: 'O texto diz "linhagem e dose como descrito anteriormente [12]": strain_or_line',
  },
  clarification_questions: {
    text: 'Preencha se faltar informação que impeça descrever o procedimento para buscar métodos alternativos (espécie, substância, via ou desfecho não identificáveis). Até 3 perguntas objetivas ao autor.',
    example: '1) Qual a via de administração da substância? 2) Qual a espécie usada?',
  },
  expert_notes: {
    text: 'Observações livres: outros procedimentos importantes do artigo (uma linha, sem extraí-los), justificativas de inferências e até 2 trechos literais entre aspas.',
    example: 'Inferi sexo: o texto diz "ratas prenhes". O artigo traz também um teste de 90 dias, não extraído.',
  },
  minutes_spent: {
    text: 'Minutos do primeiro clique até a linha completa. É preenchido ao concluir o caso pelo cronômetro, e você pode ajustar.',
    example: '18',
  },
}

function InfoTip({ text, example }) {
  return <span className="review-info">
    <button type="button" className="review-info-button" aria-label="Mais informações sobre este campo">
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.3" />
        <path d="M8 7.2v3.6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="8" cy="5" r=".9" fill="currentColor" />
      </svg>
    </button>
    <span role="tooltip" className="review-info-tip">{text}{example && <span className="review-info-example"><strong>Exemplo:</strong> {example}</span>}</span>
  </span>
}

const NOT_STATED_OPTION = 'NOT_STATED'

// NOT_STATED excludes the other options; the others fill up to `max`.
function toggleOption(selected, option, max) {
  if (selected.includes(option)) return selected.filter((item) => item !== option)
  if (option === NOT_STATED_OPTION) return [NOT_STATED_OPTION]
  const base = selected.filter((item) => item !== NOT_STATED_OPTION)
  return max && base.length >= max ? base : [...base, option]
}

function MultiSelect({ label, options, selected, onChange, max, info, hint }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const id = `multi-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

  useEffect(() => {
    if (!open) return undefined
    const close = (event) => { if (!rootRef.current?.contains(event.target)) setOpen(false) }
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const atLimit = Boolean(max) && selected.length >= max
  return <div className="review-field">
    <div className="review-field-heading">
      <span className="review-label-group">
        <label htmlFor={id}>{label}</label>
        {info && <InfoTip text={info.text} example={info.example} />}
      </span>
    </div>
    <div className="review-multi" ref={rootRef}>
      <button type="button" id={id} className="review-multi-button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {selected.length
          ? <span className="review-multi-chips">{selected.map((item) => <span key={item} className="review-multi-chip">{item}</span>)}</span>
          : <span className="review-multi-placeholder">Selecione…</span>}
        <span className="review-multi-caret" aria-hidden="true">▾</span>
      </button>
      {open && <div className="review-multi-menu" role="listbox" aria-multiselectable="true" aria-label={label}>
        {options.map((option) => {
          const checked = selected.includes(option)
          const disabled = !checked && atLimit && option !== NOT_STATED_OPTION
          return <label key={option} className={`review-multi-option${disabled ? ' is-disabled' : ''}`} role="option" aria-selected={checked}>
            <input type="checkbox" checked={checked} disabled={disabled} onChange={() => onChange(toggleOption(selected, option, max))} />
            <span>{option}</span>
          </label>
        })}
      </div>}
    </div>
    {hint && <p className="review-field-hint">{hint}</p>}
  </div>
}

function Field({ label, value, onChange, hint, info, options, multiline, rows = 3, required, notStated = false }) {
  const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return <div className="review-field">
    <div className="review-field-heading">
      <span className="review-label-group">
        <label htmlFor={id}>{label}{required && <span className="review-required" aria-label="obrigatório"> *</span>}</label>
        {info && <InfoTip text={info.text} example={info.example} />}
      </span>
      {notStated && !options && <button type="button" className="review-not-stated" onClick={() => onChange('NOT_STATED')}>Não informado</button>}
    </div>
    {options ? (
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Selecione…</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    ) : multiline ? (
      <textarea id={id} rows={rows} value={value} onChange={(event) => onChange(event.target.value)} placeholder={hint || 'Escreva aqui…'} />
    ) : (
      <input id={id} value={value} onChange={(event) => onChange(event.target.value)} placeholder={hint || 'Escreva aqui…'} />
    )}
    {hint && (options || value) && <p className="review-field-hint">{hint}</p>}
  </div>
}

function Section({ number, title, description, children }) {
  return <section className="review-form-section">
    <div className="review-section-heading">
      <span className="review-section-number">{number}</span>
      <div><h3>{title}</h3><p>{description}</p></div>
    </div>
    <div className="review-section-fields">{children}</div>
  </section>
}

export default function ReviewerDemoPage() {
  const [cases, setCases] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetch('/reviewer-cases/index.json')
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then((data) => { if (!cancelled) setCases(data) })
      .catch((err) => { if (!cancelled) setError(`Não foi possível carregar os casos (${err.message}).`) })
    return () => { cancelled = true }
  }, [])

  if (error) return <main className="review-demo"><p className="review-load-state">{error}</p></main>
  if (!cases) return <main className="review-demo"><p className="review-load-state">Carregando casos…</p></main>
  return <ReviewerWorkspace cases={cases} />
}

function ArticleView({ item }) {
  if (item.pdf_url || item.source_file.toLowerCase().endsWith('.pdf')) {
    return <iframe
      className="review-article-pdf"
      title={`Artigo ${item.case_id}`}
      src={item.pdf_url ?? `/reviewer-cases/${item.source_file}#view=FitH`}
    />
  }
  return <ArticleText caseId={item.case_id} />
}

function ArticleText({ caseId }) {
  const [state, setState] = useState({ caseId: null, text: '' })

  useEffect(() => {
    let cancelled = false
    fetch(`/reviewer-cases/${caseId}.txt`)
      .then((response) => (response.ok ? response.text() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then((text) => { if (!cancelled) setState({ caseId, text }) })
      .catch((err) => { if (!cancelled) setState({ caseId, text: `Não foi possível carregar o texto (${err.message}).` }) })
    return () => { cancelled = true }
  }, [caseId])

  return <pre className="review-article-text">{state.caseId === caseId ? state.text : 'Carregando texto…'}</pre>
}

function ReviewerWorkspace({ cases }) {
  const [records, setRecords] = useState(() => loadRecords(cases))
  const [activeIndex, setActiveIndex] = useState(() => loadActiveIndex(cases))
  const recordsRef = useRef(records)
  const [expertId, setExpertId] = useState(loadExpertId)
  const expertIdRef = useRef(expertId)
  const syncedRef = useRef({}) // case_id -> updatedAt already stored on the server
  const [syncStatus, setSyncStatus] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [saveState, setSaveState] = useState('Salvo neste navegador')
  const [message, setMessage] = useState('')
  const activeCase = cases[activeIndex]
  const active = records[activeCase.case_id]
  const values = active.values
  const completed = useMemo(() => cases.filter(({ case_id }) => records[case_id].status === 'complete').length, [cases, records])
  const serverText = !expertId.trim()
    ? 'Salvo neste navegador · informe sua identificação para salvar no servidor'
    : { saving: 'Salvando no servidor…', saved: 'Salvo no servidor', offline: 'Sem conexão com o servidor · salvo neste navegador' }[syncStatus] || 'Salvo neste navegador'
  const statusText = saveState.startsWith('Armazenamento') ? saveState : serverText
  const elapsed = active.elapsedMs + (active.runningSince ? Math.max(0, now - active.runningSince) : 0)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    recordsRef.current = records
  }, [records])

  useEffect(() => {
    try {
      window.localStorage.setItem(ACTIVE_CASE_KEY, cases[activeIndex].case_id)
    } catch { /* storage unavailable: the save indicator already warns */ }
  }, [cases, activeIndex])

  useEffect(() => {
    expertIdRef.current = expertId
    try { window.localStorage.setItem(EXPERT_KEY, expertId) } catch { /* see save indicator */ }
  }, [expertId])

  // Sends every case edited since its last successful save; the server keeps the newest edit.
  async function pushDirty(keepalive = false) {
    const id = expertIdRef.current.trim()
    if (!id) return
    const dirty = Object.entries(recordsRef.current)
      .filter(([caseId, record]) => record.updatedAt > (syncedRef.current[caseId] ?? 0))
    if (!dirty.length) return
    setSyncStatus('saving')
    try {
      await Promise.all(dirty.map(([caseId, record]) => apiFetch(`/reviewer/responses/${encodeURIComponent(caseId)}`, {
        method: 'PUT',
        keepalive,
        body: JSON.stringify({
          expert_id: id,
          values: record.values,
          status: record.status,
          elapsed_ms: Math.round(record.elapsedMs),
          client_updated_at: record.updatedAt,
        }),
      }).then(() => { syncedRef.current[caseId] = Math.max(syncedRef.current[caseId] ?? 0, record.updatedAt) })))
      setSyncStatus('saved')
    } catch {
      setSyncStatus('offline')
    }
  }

  // New expert code (or first load): fetch what the server already has and keep the newer copy.
  useEffect(() => {
    const id = expertId.trim()
    if (!id) return undefined
    let cancelled = false
    const timer = window.setTimeout(() => {
      apiFetch(`/reviewer/responses?expert_id=${encodeURIComponent(id)}`).then((list) => {
        if (cancelled) return
        const next = { ...recordsRef.current }
        for (const remote of list) {
          const local = next[remote.case_id]
          if (!local) continue
          if (remote.client_updated_at > local.updatedAt) {
            const values = Object.fromEntries(REVIEWER_EXPORT_COLUMNS
              .filter((field) => typeof remote.values?.[field] === 'string')
              .map((field) => [field, remote.values[field]]))
            next[remote.case_id] = {
              ...local,
              values,
              status: remote.status === 'complete' ? 'complete' : 'draft',
              elapsedMs: remote.elapsed_ms,
              runningSince: null,
              updatedAt: remote.client_updated_at,
            }
          }
          syncedRef.current[remote.case_id] = Math.max(syncedRef.current[remote.case_id] ?? 0, remote.client_updated_at)
        }
        recordsRef.current = next
        setRecords(next)
        setSyncStatus('saved')
      }).catch(() => { if (!cancelled) setSyncStatus('offline') })
    }, 600)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [expertId])

  // Debounced upload after edits.
  useEffect(() => {
    const timer = window.setTimeout(() => { void pushDirty() }, 1200)
    return () => window.clearTimeout(timer)
  }, [records, expertId])

  // Leaving the tab or page pauses the timer, so time away is not counted.
  useEffect(() => {
    function pauseAndSave() {
      if (document.visibilityState === 'visible') return
      const paused = pauseAll(recordsRef.current)
      recordsRef.current = paused
      setRecords(paused)
      try {
        window.localStorage.setItem(REVIEWER_DEMO_STORAGE_KEY, JSON.stringify(paused))
      } catch { /* see save indicator */ }
      void pushDirty(true)
    }
    document.addEventListener('visibilitychange', pauseAndSave)
    window.addEventListener('pagehide', pauseAndSave)
    return () => {
      document.removeEventListener('visibilitychange', pauseAndSave)
      window.removeEventListener('pagehide', pauseAndSave)
    }
  }, [])

  useEffect(() => {
    try {
      window.localStorage.setItem(REVIEWER_DEMO_STORAGE_KEY, JSON.stringify(records))
      setSaveState('Salvo neste navegador')
    } catch {
      setSaveState('Armazenamento indisponível — exporte a planilha')
    }
  }, [cases, records])

  // Exports what the server holds for this expert (after sending pending edits);
  // if the server cannot be reached, exports this browser's copy and says so.
  async function exportFile(kind) {
    const id = expertId.trim()
    if (!id) {
      setMessage('Informe sua identificação no topo da página antes de exportar.')
      return
    }
    setMessage('Buscando as respostas no servidor…')
    let source = recordsRef.current
    let note = ''
    try {
      await pushDirty()
      const list = await apiFetch(`/reviewer/responses?expert_id=${encodeURIComponent(id)}`)
      const byCase = Object.fromEntries(list.map((remote) => [remote.case_id, remote]))
      source = Object.fromEntries(cases.map(({ case_id }) => [case_id, {
        ...emptyRecord(),
        values: Object.fromEntries(REVIEWER_EXPORT_COLUMNS
          .filter((field) => typeof byCase[case_id]?.values?.[field] === 'string')
          .map((field) => [field, byCase[case_id].values[field]])),
      }]))
    } catch {
      note = 'Servidor indisponível: exportada a cópia deste navegador.'
    }
    setMessage(note)
    const exported = withExpertId(source, id)
    if (kind === 'csv') downloadCsv(cases, exported)
    else await downloadXlsx(cases, exported)
  }

  function updateRecord(caseId, updater) {
    const stamp = clockNow()
    setRecords((current) => ({ ...current, [caseId]: { ...updater(current[caseId]), updatedAt: stamp } }))
  }

  function setFields(patch) {
    setMessage('')
    updateRecord(activeCase.case_id, (record) => ({
      ...record,
      status: 'draft',
      values: { ...record.values, ...patch },
    }))
  }

  function setField(field, value) {
    setMessage('')
    updateRecord(activeCase.case_id, (record) => ({
      ...record,
      status: 'draft',
      values: { ...record.values, [field]: value },
    }))
  }

  function pause(caseId) {
    updateRecord(caseId, (record) => record.runningSince
      ? { ...record, elapsedMs: record.elapsedMs + Date.now() - record.runningSince, runningSince: null }
      : record)
  }

  function switchCase(index) {
    if (index < 0 || index >= cases.length || index === activeIndex) return
    pause(activeCase.case_id)
    setMessage('')
    setActiveIndex(index)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function toggleTimer() {
    if (active.runningSince) pause(activeCase.case_id)
    else updateRecord(activeCase.case_id, (record) => ({ ...record, runningSince: Date.now() }))
  }

  function finishCase() {
    if (!expertId.trim()) {
      setMessage('Antes de concluir, informe sua identificação no campo do topo da página.')
      return
    }
    const missing = CORE_FIELDS.filter((field) => !String(values[field] || '').trim())
    if (missing.length) {
      setMessage(`Antes de concluir, preencha: ${missing.map((field) => ({
        study_type: 'descrição do objetivo/hipótese', procedure_text: 'descrição do que foi feito com o animal',
        species: 'espécie', endpoints: 'desfechos',
      })[field]).join(', ')}. Use NOT_STATED quando o artigo não informar.`)
      return
    }
    const totalMs = active.elapsedMs + (active.runningSince ? clockNow() - active.runningSince : 0)
    updateRecord(activeCase.case_id, (record) => ({
      ...record,
      status: 'complete',
      elapsedMs: totalMs,
      runningSince: null,
      values: {
        ...record.values,
        minutes_spent: record.values.minutes_spent || String(Math.max(1, Math.ceil(totalMs / 60000))),
      },
    }))
    setMessage('Caso concluído. Você ainda pode voltar e revisar a resposta.')
  }

  // Several choices stored in `columns`: one per column, or ";"-joined when there is a single column.
  const multiField = (name, columns, label, list, { max, hint } = {}) => {
    const selected = columns.flatMap((column) => String(values[column] || '').split(';'))
      .map((item) => item.trim()).filter(Boolean)
    const save = (next) => setFields(columns.length === 1
      ? { [columns[0]]: next.join(';') }
      : Object.fromEntries(columns.map((column, index) => [column, next[index] || ''])))
    return <MultiSelect key={name} label={label} options={list} selected={selected} onChange={save}
      max={max} info={FIELD_INFO[name]} hint={hint} />
  }

  const field = (name, label, options = {}) => <Field
    key={name}
    label={label}
    info={FIELD_INFO[name]}
    value={values[name] || ''}
    onChange={(value) => setField(name, value)}
    {...options}
  />

  return <main className="review-demo">
    <header className="review-topbar">
      <div className="review-brand"><span className="review-brand-mark">3R</span><span>Assist3R <strong>· Estúdio de avaliação</strong></span></div>
      <div className="review-topbar-actions"><label className="review-expert"><span>Especialista</span><input value={expertId} onChange={(event) => setExpertId(event.target.value)} placeholder="Seu código (sem nome completo)" aria-label="Identificação do especialista" /></label><span className="review-demo-pill">Protótipo · validação</span><button type="button" className="review-export" onClick={() => { void exportFile('xlsx') }}>Exportar planilha (.xlsx) <span aria-hidden="true">↗</span></button><button type="button" className="review-export" onClick={() => { void exportFile('csv') }}>CSV</button></div>
    </header>

    <div className="review-layout">
      <aside className="review-sidebar">
        <div className="review-sidebar-intro"><span className="review-eyebrow">ÁREA DO ESPECIALISTA</span><h1>Uma extração<br />de cada vez.</h1><p>Leia o procedimento indicado, registre apenas o que o artigo informa e avance no seu ritmo.</p></div>
        <div className="review-progress-card">
          <div className="review-progress-head"><span>Seu progresso</span><strong>{completed} <small>/ {cases.length}</small></strong></div>
          <div className="review-progress-track" role="progressbar" aria-label="Casos concluídos" aria-valuenow={completed} aria-valuemin="0" aria-valuemax={cases.length}><span style={{ width: `${completed / cases.length * 100}%` }} /></div>
          <p>{completed === cases.length ? 'Todos os casos concluídos.' : `${cases.length - completed} ${cases.length - completed === 1 ? 'caso restante' : 'casos restantes'} neste lote`}</p>
        </div>
        <nav className="review-case-list" aria-label="Casos">
          <span className="review-eyebrow">SEU LOTE</span>
          {cases.map((item, index) => {
            const isActive = activeIndex === index
            const isComplete = records[item.case_id].status === 'complete'
            return <button type="button" key={item.case_id} onClick={() => switchCase(index)} className={`review-case-button ${isActive ? 'is-active' : ''}`} aria-current={isActive ? 'step' : undefined}>
              <span className={`review-case-number ${isComplete ? 'is-complete' : ''}`}>{isComplete ? <CheckIcon /> : String(index + 1).padStart(2, '0')}</span>
              <span className="review-case-description"><strong>{item.case_id}{item.dup_mark}</strong><small>{item.domain_area}</small></span>
              <Chevron />
            </button>
          })}
        </nav>
        <div className="review-sidebar-note"><strong>Trabalho independente</strong><p>Esta área não mostra respostas da IA nem de outros especialistas. Os dados ficam somente neste navegador; exporte a planilha ao terminar.</p></div>
      </aside>

      <div className="review-workspace">
        <div className="review-workspace-header">
          <div><div className="review-title-row"><h2>{activeCase.case_id}{activeCase.dup_mark}</h2><p className="review-procedure"><span>PROCEDIMENTO A EXTRAIR</span>{activeCase.procedure_to_extract}</p></div><p>{activeCase.domain_area}</p></div>
          <span className={`review-status ${active.status === 'complete' ? 'is-complete' : ''}`}>{active.status === 'complete' ? '✓ Concluído' : 'Em andamento'}</span>
        </div>

        <div className="review-panes">
          <section className="review-source-panel" aria-label="Texto do artigo">
            <div className="review-source-scroll">
              <ArticleView item={activeCase} />
            </div>
          </section>

          <section className="review-form-panel" aria-label="Formulário de extração">
            <div className="review-form-scroll">
              <div className="review-form-intro"><span className="review-eyebrow">{activeCase.case_id}{activeCase.dup_mark} · REGISTRO INDEPENDENTE</span><h3>O que este artigo descreve?</h3><p>Preencha com base apenas no texto à esquerda. Se uma informação não estiver presente, use <strong>NOT_STATED</strong>.</p></div>
              <div className="review-timer"><div><span className="review-timer-icon">◷</span><span><strong>Tempo de leitura</strong><small>Registre o tempo gasto neste caso</small></span></div><span className="review-timer-value">{clockText(elapsed)}</span><button type="button" onClick={toggleTimer}>{active.runningSince ? 'Pausar' : 'Iniciar'}</button></div>

              <Section number="01" title="Identificação e estudo" description="Comece pelo desenho geral do procedimento.">
                {field('study_type', 'Descrição em 1 linha do objetivo/hipótese', { hint: 'Uma linha, com os termos do artigo. Ex.: avaliar a toxicidade oral subaguda de 28 dias da substância X em ratos', required: true, notStated: true })}
                {field('procedure_text', 'Descrição do que foi feito com o animal', { multiline: true, rows: 4, hint: 'Em 1 a 3 frases. Ex.: ratos Wistar receberam a substância X por gavagem, diariamente, por 28 dias', required: true, notStated: true })}
              </Section>

              <Section number="02" title="Animais e sistema" description="Registre o que está explícito sobre os sujeitos.">
                <div className="review-field-grid">{field('species', 'Espécie', { options: REVIEWER_OPTIONS.species, required: true })}{field('sex', 'Sexo', { options: REVIEWER_OPTIONS.sex })}</div>
                <div className="review-field-grid">{field('strain_or_line', 'Linhagem ou cepa', { notStated: true })}{field('animal_count', 'Total de animais', { hint: 'Número inteiro ou NOT_STATED', notStated: true })}</div>
                {multiField('test_system', ['test_system_1', 'test_system_2'], 'Sistema(s) de teste', REVIEWER_OPTIONS.test_system, { max: 2, hint: 'Marque até 2' })}
              </Section>

              <Section number="03" title="Procedimento e finalidade" description="Marque todas as vias e finalidades que se aplicam.">
                {multiField('route', ['route_1', 'route_2', 'route_3'], 'Via(s)', REVIEWER_OPTIONS.route, { max: 3, hint: 'Marque até 3 vias' })}
                {multiField('application', ['application'], 'Finalidade(s) do estudo', REVIEWER_OPTIONS.application, { hint: 'Marque todas que se aplicam' })}
                {field('endpoints', 'Desfechos medidos', { multiline: true, rows: 3, hint: 'O que foi medido/observado, nos termos do artigo. Ex.: peso corporal; mortalidade; histopatologia do fígado. Separe com ;', required: true, notStated: true })}
                {field('regulatory_or_guideline_reference', 'Diretriz ou referência regulatória', { hint: 'Ex.: OECD TG 420; escreva none se não houver', notStated: true })}
              </Section>

              <Section number="04" title="Limites e observações" description="Deixe claro o que foi inferido ou apenas referenciado.">
                {field('inferred_fields', 'Campos inferidos', { hint: 'Nomes dos campos separados por ;' })}
                {field('referenced_fields', 'Campos apenas referenciados', { hint: 'Nomes dos campos separados por ;' })}
                {field('clarification_questions', 'Perguntas de esclarecimento', { multiline: true, rows: 3, hint: 'Se necessário, até 3 perguntas objetivas' })}
                {field('expert_notes', 'Notas do especialista', { multiline: true, rows: 3, hint: 'Dúvidas e trechos literais relevantes' })}
                <div className="review-field-grid">{field('minutes_spent', 'Minutos gastos', { hint: 'Preenchido ao concluir; pode ajustar' })}</div>
              </Section>
            </div>
          </section>
        </div>

        <div className="review-bottom-bar"><div className="review-bottom-status"><span className="review-bottom-dot" />{message || statusText}</div><div className="review-bottom-actions"><button type="button" className="review-ghost-button" onClick={() => switchCase(activeIndex - 1)} disabled={activeIndex === 0}><Chevron direction="left" /> Anterior</button><button type="button" className="review-complete-button" onClick={finishCase}><CheckIcon /> {active.status === 'complete' ? 'Concluído' : 'Concluir caso'}</button><button type="button" className="review-next-button" onClick={() => switchCase(activeIndex + 1)} disabled={activeIndex === cases.length - 1}>Próximo <Chevron /></button></div></div>
      </div>
    </div>
  </main>
}
