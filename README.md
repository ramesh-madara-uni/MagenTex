# LaTeX Editor with Web Based Live Preview Server

Local real-time LaTeX compiler and browser previewer built with **FastAPI**, **watchfiles**, **latexmk**, and **PDF.js**.

## Structure

```text
latex_compiler/
├── requirements.txt
├── server.py              # FastAPI backend, file watcher, SSE, compiler runner
├── static/
│   ├── index.html         # Viewer UI (toolbar + PDF canvas + error banner)
│   ├── viewer.js          # PDF.js rendering + SSE listener + scroll preservation
│   └── pdfjs/             # Local PDF.js module & worker
├── docs/
│   └── main.tex           # Put your .tex files, .bib files, and images here
└── .build/                # Auto-generated build directory (.aux, .log, .pdf)
```

## Prerequisites (Windows)

```powershell
winget install -e --id Python.Python.3.12
winget install -e --id MiKTeX.MiKTeX
winget install -e --id StrawberryPerl.StrawberryPerl
```

Restart your terminal after installing so `python`, `latexmk`, and `perl` are on `PATH`, then verify:

```powershell
python --version
latexmk --version
```

## Setup & Run

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn server:app --reload
```

Open `http://localhost:8000` in your browser and edit `docs/main.tex`.

## Configuration (optional env vars)

- `LATEX_MAIN`: Main `.tex` filename inside `docs/` (default: `main.tex`)
- `LATEX_EXPORT_NAME`: Filename used by **Export PDF** (default: `document.pdf`)
- `LATEX_TIMEOUT`: Compile timeout in seconds (default: `120`)
