## Citation Audit

Compilation completed successfully on 2026-12-28.

- PDF: `.build/main.pdf`
- Export: `/export`
- Compilation status: `ok`
- Bibliographic citations: no undefined-citation or bibliography warnings (`warning$ -- 0`)
- PDF destination / log warnings: resolved (no duplicate `page.1` PDF destination warnings)

## Confirmed Citation Errors (Resolved)

### 1. Englhardt citation year was incorrect (Resolved)

- Proposal text and literature table previously cited `Englhardt et al. (2024)` with BibTeX key `englhardt2024exploring`.
- The source PDF is arXiv `2307.03817v2`, dated 22 November 2023. Its contents and metadata identify the year as 2023.
- **Resolution:** Updated Table 1 to `Englhardt et al. (2023)` and renamed the BibTeX key from `englhardt2024exploring` to `englhardt2023exploring` across `docs/references.bib` and all `\cite{...}` references in `docs/main.tex`.

### 2. EmbedAgent citation year was incorrect (Resolved)

- Proposal text and the literature table previously cited `Xu et al. (2025)` for `EmbedAgent` with BibTeX key `xu2025embedagent`.
- The source PDF gives an ACM reference format of 2026 (ICSE '26, Apr. 2026) and is arXiv `2506.11003v3`, dated 23 January 2026.
- **Resolution:** Updated Table 1 to `Xu et al. (2026)` and renamed the BibTeX key from `xu2025embedagent` to `xu2026embedagent` across `docs/references.bib` and all `\cite{...}` references in `docs/main.tex`.

## Formatting & Structural Fixes Applied

- **Author umlaut in `[5]` (`D. Pflüger`):** Added `\usepackage[T1]{fontenc}` and `\usepackage{lmodern}` to `docs/main.tex` so `Pfl{\"u}ger` renders and extracts cleanly as `D. Pflüger`.
- **Duplicate `page.1` PDF destination warning:** Configured `\usepackage[hidelinks,plainpages=false,pdfpagelabels]{hyperref}` and wrapped `titlepage` with `\hypersetup{pageanchor=false}` / `\hypersetup{pageanchor=true}` to eliminate the `pdftex` warning.
- **Guideline section numbering alignment:** Set `\setcounter{section}{1}` before Introduction (numbering sections `2` through `11`) and loaded `\usepackage[nottoc,numbib]{tocbibind}` so References is numbered `12 References`, matching `Research Proposal Assignment guidelines.pdf` while preserving the **December 30, 2026** submission date on the cover page. Updated Appendix B cross-references from hardcoded `Section~1.1 and Section~7.2` to `\ref{sec:motivation}` and `\ref{sec:time_horizon}` (`Section 2.1` and `Section 8.2`).
- **Verified non-issues in source:** Confirmed `\textbf{stratified random assignment} (balanced by general programming familiarity)` in Section 8.5 and item 2 (`Methodological Gap`) in Section 7.6 had no unclosed bolding or stray `1.` in `docs/main.tex` (the apparent `1.` in earlier PDF text extraction was citation `[1]` wrapping at the top of the next page).

## Source-Claim Verification

The following proposal claims were compared against the extracted source PDFs and are supported:

- Peng et al.: 95 developers were recruited, 70 completed the task and survey, and the treated group completed the task 55.8% faster (95% CI: 21%-89%).
- Kazemitabaar et al.: 69 novice learners participated; the reported skipped-task rates are 14% for the Codex group and 33% for the baseline group.
- Englhardt et al.: 15 participants were evaluated; the LoRa task success rate increased from 25% to 100%, and the 40-minute claim is supported. The source reports mean task scores of 65.48 versus 34.21.
- Prather et al.: the source reports 21 lab sessions and identifies the widening divide and metacognitive issues associated with struggling novice users.
- EmbedAgent: the baseline source reports 55.6% pass@1 with schematics, 50.0% without schematics, 29.4% for ESP-IDF migration, and the R1 compiler-feedback reduction from 34.1% (43/126) to 3.2% (4/126). The source also reports migration accuracy of 21.4% to 27.8%.
- Xu et al. EDA: the proposal's description of a persistent semantic gap and difficulty interpreting EDA error messages is consistent with the 2025 survey.
- Nettur et al.: the 2025 perspective source is consistent with the proposal's description of productivity gains alongside security, best-practice, and debugging concerns.
