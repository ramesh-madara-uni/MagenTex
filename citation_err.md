## Citation Audit

Compilation completed successfully on 2026-12-28.

- PDF: `.build/main.pdf`
- Export: `/export`
- Compilation status: `ok`
- Bibliographic citations: no undefined-citation or bibliography warnings
- Non-citation warning: the PDF log reports duplicate PDF destination identifiers for `page.1`; this is a PDF-link warning, not a missing or incorrect citation.

## Confirmed Citation Errors

### 1. Englhardt citation year is incorrect

- Proposal text and literature table cite `Englhardt et al. (2024)`.
- The BibTeX entry `englhardt2024exploring` also uses 2024 in the citation key/name.
- The source PDF is arXiv `2307.03817v2`, dated 22 November 2023. Its contents and metadata identify the year as 2023.
- Correct the in-text/formal citations and the BibTeX key where appropriate to 2023, for example `Englhardt et al. (2023)` and `englhardt2023exploring`.

### 2. EmbedAgent citation year is incorrect

- Proposal text and the literature table cite `Xu et al. (2025)` for `EmbedAgent`.
- The source PDF gives an ACM reference format of 2026 and is arXiv `2506.11003v3`, dated 23 January 2026.
- Its BibTeX key `xu2025embedagent` and all 2025 references to this work are inconsistent with the source.
- Correct the in-text/formal citations and BibTeX key to 2026, for example `Xu et al. (2026)` and `xu2026embedagent`.

## Source-Claim Verification

The following proposal claims were compared against the extracted source PDFs and are supported:

- Peng et al.: 95 developers were recruited, 70 completed the task and survey, and the treated group completed the task 55.8% faster (95% CI: 21%-89%).
- Kazemitabaar et al.: 69 novice learners participated; the reported skipped-task rates are 14% for the Codex group and 33% for the baseline group.
- Englhardt et al.: 15 participants were evaluated; the LoRa task success rate increased from 25% to 100%, and the 40-minute claim is supported. The source reports mean task scores of 65.48 versus 34.21.
- Prather et al.: the source reports 21 lab sessions and identifies the widening divide and metacognitive issues associated with struggling novice users.
- EmbedAgent: the baseline source reports 55.6% pass@1 with schematics, 50.0% without schematics, 29.4% for ESP-IDF migration, and the R1 compiler-feedback reduction from 34.1% (43/126) to 3.2% (4/126). The source also reports migration accuracy of 21.4% to 27.8%.
- Xu et al. EDA: the proposal's description of a persistent semantic gap and difficulty interpreting EDA error messages is consistent with the 2025 survey.
- Nettur et al.: the 2025 perspective source is consistent with the proposal's description of productivity gains alongside security, best-practice, and debugging concerns.