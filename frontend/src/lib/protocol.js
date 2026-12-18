import {
  APPLICATIONS,
  ENDPOINT_CATEGORIES,
  ROUTES,
  SPECIES,
  canonicalApplication,
  canonicalEndpoint,
  canonicalRoute,
} from './parameterVocabulary'

export const ANIMAL_COUNT_FIELDS = [
  { key: 'female', labelKey: 's2.fields.animalCounts.female' },
  { key: 'male', labelKey: 's2.fields.animalCounts.male' },
  { key: 'total', labelKey: 's2.fields.animalCounts.total' },
  { key: 'per_group', labelKey: 's2.fields.animalCounts.perGroup' },
]

export const ENDPOINT_FIELD = {
  key: 'endpoint_category',
  labelKey: 's2.fields.endpointCategory',
  type: 'select',
  options: ENDPOINT_CATEGORIES,
  enumPrefix: 'endpointCategory',
  required: true,
  allowEmpty: true,
}

export const MATCHING_FIELDS = [
  {
    key: 'route',
    labelKey: 's2.fields.route',
    type: 'routes',
    options: ROUTES,
    enumPrefix: 'route',
    hintKey: 's2.hints.route',
    evidenceKey: 'route',
    confidenceKey: 'route',
  },
  {
    key: 'application',
    labelKey: 's2.fields.application',
    type: 'select',
    options: APPLICATIONS,
    enumPrefix: 'application',
    required: true,
    evidenceKey: 'application',
    confidenceKey: 'application',
  },
  {
    key: 'procedure_text',
    labelKey: 's2.fields.procedureText',
    type: 'textarea',
    hintKey: 's2.hints.procedureText',
    evidenceKey: 'procedure_text',
    confidenceKey: 'procedure_text',
  },
]

export const DISPLAY_FIELDS = [
  {
    key: 'species',
    labelKey: 's2.fields.species',
    type: 'select',
    options: SPECIES,
    enumPrefix: 'species',
    allowEmpty: true,
    evidenceKey: 'species',
    confidenceKey: 'species',
  },
]

const EMPTY_ANIMAL_COUNTS = {
  female: '',
  male: '',
  total: '',
  per_group: '',
}

// DEBUG(vocab-race): log routes dropped because ROUTES does not contain them yet.
function debugFilterRoutes(raw, canon) {
  const kept = canon.filter((item) => ROUTES.includes(item))
  const dropped = canon.filter((item) => !ROUTES.includes(item))
  console.warn('[a3r-debug] normalizeRoutes', {
    raw,
    canon,
    kept,
    dropped,
    ROUTES: [...ROUTES],
    routesLoaded: ROUTES.length > 1,
  })
  return kept
}

function normalizeRoutes(route) {
  if (Array.isArray(route)) {
    return debugFilterRoutes(route, route.map(canonicalRoute))
  }
  if (typeof route === 'string' && route.trim()) {
    return debugFilterRoutes(
      route,
      route.split(',').map((part) => canonicalRoute(part.trim())),
    )
  }
  return []
}

function parseCount(value) {
  if (value === '' || value === null || value === undefined) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function normalizeAnimalCounts(counts, fallbackTotal) {
  const source = counts ?? {}
  return {
    female: source.female ?? '',
    male: source.male ?? '',
    total: source.total ?? fallbackTotal ?? '',
    per_group: source.per_group ?? '',
  }
}

function serializeAnimalCounts(formCounts) {
  const counts = {
    female: parseCount(formCounts?.female),
    male: parseCount(formCounts?.male),
    total: parseCount(formCounts?.total),
    per_group: parseCount(formCounts?.per_group),
  }
  const hasValue = Object.values(counts).some((value) => value !== null)
  return hasValue ? counts : null
}

export function primaryAnimalCount(counts) {
  if (!counts) return null
  if (counts.total != null) return counts.total
  if (counts.male != null && counts.female != null) {
    return counts.male + counts.female
  }
  return counts.male ?? counts.female ?? counts.per_group ?? null
}

export function normalizeParamsFromExperiment(experiment) {
  const raw = experiment?.raw ?? {}
  const params = experiment?.params ?? {}

  return normalizeParams({
    endpoint_category: experiment?.endpoint_category ?? params.endpoint_category,
    test_system: raw.test_system ?? params.test_system,
    guideline_ref: raw.guideline_ref ?? params.guideline_ref,
    route: raw.route ?? params.route,
    application: canonicalApplication(
      raw.application ?? params.application,
    ),
    procedure_text: raw.procedure_text ?? params.procedure_text,
    species: raw.species ?? params.species,
    animal_counts: raw.animal_counts,
    n_animals: params.n_animals,
  })
}

export function normalizeParams(params) {
  return {
    endpoint_category: canonicalEndpoint(params?.endpoint_category),
    // Not editable in the form; carried through so the search can use them.
    test_system: params?.test_system ?? null,
    guideline_ref: params?.guideline_ref ?? null,
    route: normalizeRoutes(params?.route),
    application: canonicalApplication(
      params?.application ?? 'basic-research',
    ),
    procedure_text: params?.procedure_text ?? '',
    species: params?.species ?? '',
    animal_counts: normalizeAnimalCounts(
      params?.animal_counts,
      params?.n_animals ?? '',
    ),
  }
}

export function serializeParams(form) {
  const animal_counts = serializeAnimalCounts(form.animal_counts)
  const routes = normalizeRoutes(form.route)

  return {
    endpoint_category: form.endpoint_category || null,
    test_system: form.test_system?.length ? form.test_system : null,
    guideline_ref: form.guideline_ref || null,
    route: routes.length ? routes : null,
    application: form.application || 'basic-research',
    procedure_text: form.procedure_text?.trim() || null,
    species: form.species || null,
    animal_counts,
    n_animals: primaryAnimalCount(animal_counts),
  }
}

export function emptyParameterKeys(params) {
  const keys = []
  if (!params?.application?.trim()) keys.push('application')
  return keys
}

export function extractEvidence(raw = {}) {
  return {
    route: raw.route_evidence ?? null,
    application: raw.application_evidence ?? null,
    procedure_text: raw.procedure_text_evidence ?? null,
    species: raw.species_evidence ?? null,
    animal_counts: raw.animal_counts_evidence ?? null,
  }
}

export function extractFieldConfidence(raw = {}) {
  return {
    route: raw.route_confidence ?? null,
    application: raw.application_confidence ?? null,
    procedure_text: raw.procedure_text_confidence ?? null,
    species: raw.species_confidence ?? null,
    animal_counts: raw.animal_counts_confidence ?? null,
  }
}
