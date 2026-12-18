export const REVIEWER_DEMO_STORAGE_KEY = 'assist3r.reviewer-demo.v1'

export const REVIEWER_EXPORT_COLUMNS = [
  'case_id', 'source_file', 'procedure_to_extract', 'domain_area',
  'expert_id', 'minutes_spent', 'study_type', 'procedure_text', 'species',
  'strain_or_line', 'sex', 'animal_count', 'route_1', 'route_2', 'route_3',
  'test_system_1', 'test_system_2', 'application', 'endpoints',
  'regulatory_or_guideline_reference', 'inferred_fields',
  'referenced_fields', 'clarification_questions', 'expert_notes',
]

// Columns that are a dropdown in docs/planilha_extração.xlsx -> list name in REVIEWER_OPTIONS.
export const REVIEWER_DROPDOWNS = {
  species: 'species', sex: 'sex',
  route_1: 'route', route_2: 'route', route_3: 'route',
  test_system_1: 'test_system', test_system_2: 'test_system',
  application: 'application',
}

export const REVIEWER_OPTIONS = {
  species: [
    'human', 'rat', 'mouse', 'rabbit', 'guinea_pig', 'dog', 'bovine', 'chicken',
    'zebrafish', 'rainbow_trout', 'horseshoe_crab', 'salmonella_typhimurium',
    'escherichia_coli', 'horse', 'tachypleus_tridentatus', 'in_vitro', 'other',
    'NOT_STATED',
  ],
  sex: ['male', 'female', 'both', 'NOT_STATED'],
  route: [
    'cutaneous', 'inhalation', 'oral', 'ocular', 'intranasal', 'intratracheal',
    'intravenous', 'intra-arterial', 'intramuscular', 'subcutaneous',
    'intradermal', 'intraperitoneal', 'rectal', 'vaginal', 'topical-mucosal',
    'implantation', 'multiple', 'not-applicable', 'unspecified', 'other',
    'aquatic-waterborne', 'NOT_STATED',
  ],
  test_system: [
    'in_vivo', 'ex_vivo', 'in_vitro', 'in_chemico', 'in_silico', 'in_data',
    'NOT_STATED',
  ],
  yes_no: ['yes', 'no'],
  application: [
    'basic-research', 'translational-applied-research', 'regulatory-use',
    'routine-production', 'education-training', 'environmental-protection',
    'species-preservation', 'forensic-inquiry', 'diagnostic-testing', 'other',
    'NOT_STATED',
  ],
}
