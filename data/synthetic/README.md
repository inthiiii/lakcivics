# Synthetic benchmark cases

Every case here is made up. Never use a real person's NIC, passport, birth certificate or photo.

## Layout

```
data/synthetic/
  case_04/
    case.json
    documents/
      birth_certificate.png     (or .jpg, .webp, .pdf, .txt)
      nic.png
      passport_application.pdf
```

Folder names must start with `case_`. Each file in `documents/` is one document; the file name is only a hint.
Supported types: `.png`, `.jpg`, `.jpeg`, `.webp`, `.pdf`, `.txt`.

## case.json

```json
{
  "case_id": "case_04",
  "service": "passport",
  "district": "Galle",
  "language": "en",
  "category": "name_mismatch",
  "split": "tune",
  "answers": {
    "age": 34,
    "application_type": "first_time",
    "name_changed": false,
    "fee_ready": true,
    "appointment_booked": true
  },
  "expected": {
    "blocker_rules": ["PP-DOC-02"],
    "review_rules": ["PP-MATCH-01"],
    "note": "NIC missing; 'Nimali' vs 'Nimalee' between birth certificate and form"
  }
}
```

| Field | Values |
| --- | --- |
| `district` | One of the 25 districts, spelt as in the app (e.g. `Nuwara Eliya`) |
| `language` | `en`, `si` or `ta`: the language of the report |
| `category` | `clean`, `missing_document`, `name_or_date_mismatch`, `conditional_rule`, `policy_conflict`, `ambiguous_evidence` |
| `split` | `tune` (may be looked at while improving prompts) or `holdout` (only used for the final numbers; 5 cases) |
| `answers.application_type` | `first_time` or `renewal` |
| `expected.blocker_rules` | Rule IDs that must come out as **Must fix**. Empty list for a clean case |
| `expected.review_rules` | Rule IDs that must come out as **Double-check** |

Every rule not listed is expected to be **Ready** (or not to apply). Label what an officer at the counter would decide,
not what you think the AI will say.

## Rule IDs

| ID | Rule | Applies when |
| --- | --- | --- |
| PP-DOC-01 | Original birth certificate | always |
| PP-DOC-02 | NIC | age ≥ 16 |
| PP-DOC-03 | Completed application form (K 35 A) | always |
| PP-DOC-04 | Studio photo acknowledgement | always |
| PP-DOC-05 | Parent or guardian consent | age < 16 |
| PP-DOC-06 | Previous passport | renewal |
| PP-DOC-07 | Name change document (marriage certificate or affidavit) | name changed |
| PP-MATCH-01 | Full name the same on every document | always |
| PP-MATCH-02 | Date of birth the same on every document | always |
| PP-VAL-01 | Previous passport validity | renewal |
| PP-FEE-01 | Fee ready | always |
| PP-APT-01 | Appointment booked | always |

## Planned mix (20 cases)

| Category | Count |
| --- | --- |
| clean | 4 |
| missing_document | 4 |
| name_or_date_mismatch (including transliteration) | 4 |
| conditional_rule (minor, name change, renewal) | 4 |
| policy_conflict | 2 |
| ambiguous_evidence (unclear photo, blurry scan) | 2 |

Cases `case_01` to `case_03` are the demo cases used in the app's "Try a sample" buttons.
