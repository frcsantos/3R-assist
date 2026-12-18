"""Add a `domain_area` column (for expert allocation) to the key, both expert CSV templates, then rebuild the Excel templates.
Nine coarse areas; assigned from the article topic only (no stratum information)."""
import csv
import subprocess
import sys

R = r'c:\Users\leohm\AI_projects\Assist3R\docs\protocol\reference'

TOX = 'Toxicology (chemical safety)'
ENV = 'Environmental and aquatic toxicology'
SKE = 'Skin and eye'
IMM = 'Immunology, infection and vaccines'
PHA = 'Pharmacology and drug delivery'
ONC = 'Oncology'
NEU = 'Neuroscience and behaviour'
CVR = 'Cardiovascular, respiratory and renal'
MET = 'Metabolic, hepatic, gut, bone and endocrine'

D = {
    '34453447': TOX, '39204150': TOX, '35698798': TOX,
    '33396137': ENV, '39002748': ENV,
    '41149379': SKE, '36839049': SKE, '35933977': SKE,
    '36638280': IMM, '39033177': IMM, '37426013': IMM,
    '39195502': PHA, '35045097': PHA, '39729092': PHA, '40187127': PHA,
    '31696971': ONC, '34788609': ONC,
    '32826981': NEU, '41045458': NEU, '39373701': NEU,
    '40252789': CVR, '39872463': CVR, '38450510': CVR, '39540281': CVR, '41238577': CVR,
    '40744994': MET, '31732351': MET, '41254715': MET, '33804656': MET, '38849933': MET,
}


def add(path, after, keyfield):
    rows = list(csv.DictReader(open(path, encoding='utf-8-sig')))
    fn = list(rows[0].keys())
    if 'domain_area' not in fn:
        fn.insert(fn.index(after) + 1, 'domain_area')
    for r in rows:
        r['domain_area'] = by_case[r[keyfield]]
    with open(path, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.DictWriter(f, fieldnames=fn)
        w.writeheader()
        w.writerows(rows)
    return len(rows)


key = list(csv.DictReader(open(R + r'\reference_case_key.csv', encoding='utf-8-sig')))
assert sorted(k['pmid'] for k in key) == sorted(D), set(k['pmid'] for k in key) ^ set(D)
by_case = {k['case_id']: D[k['pmid']] for k in key}
print('key', add(R + r'\reference_case_key.csv', 'procedure_to_extract', 'case_id'))
print('main csv', add(R + r'\expert_package\extraction_template.csv', 'procedure_to_extract', 'case_id'))
subprocess.run([sys.executable, '-I', R + r'\build_expert_xlsx.py'], check=True)

from collections import defaultdict
g = defaultdict(list)
sec = {k['case_id'] for k in key if k['second_expert_review'] == 'yes'}
for k in sorted(key, key=lambda k: k['case_id']):
    g[by_case[k['case_id']]].append(k['case_id'] + ('*' if k['case_id'] in sec else ''))
for a, c in sorted(g.items(), key=lambda x: -len(x[1])):
    print('%-45s %2d  %s' % (a, len(c), ' '.join(c)))
print('(* = also in the second-expert set)')
