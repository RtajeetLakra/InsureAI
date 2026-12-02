# InsureAI — Your Personal Insurance Assistant

InsureAI lets you upload one health insurance policy PDF and ask questions about its wording. Answers are grounded in retrieved policy passages and include the source page and original supporting text. It does not determine or guarantee claim approval.

## Requirements

- Python 3.10+
- Node.js 18+
- A Google AI Studio API key with access to Gemini chat and embeddings

## Setup

1. Configure the backend:

   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   Copy-Item .env.example .env
   ```

   Edit `backend/.env` and set `GOOGLE_API_KEY`.

2. Start the Flask API in that terminal:

   ```powershell
   python app.py
   ```

3. In a second terminal, install and start the frontend:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

4. Open the Vite URL (normally `http://127.0.0.1:5173`).

To host the frontend on a different origin, set `FRONTEND_ORIGIN` in `backend/.env`. To use another API URL, set `VITE_API_URL` in the frontend environment before building.

## How it works

- PyPDF extracts selectable text page by page; scanned/image-only PDFs are reported as unsupported.
- LangChain splits text while retaining original PDF page numbers.
- Gemini embeddings index the chunks in a local FAISS store. Gemini generates policy-grounded explanations. Both use `GOOGLE_API_KEY`.
- Chat history is held by the browser for the current page session and supplied to the API for follow-up context.
- The API verifies cited source IDs and returns the original retrieved excerpts alongside page numbers. A coverage conclusion without a matching source is downgraded to insufficient information.
- Uploading a new policy replaces the previous PDF and index after the new upload has been successfully processed. The policy overview survives API restarts; if needed, its local vector index is rebuilt on the first question.

## API

- `POST /upload` — multipart form field `file` (PDF, max 25 MB)
- `GET /policy` — active policy name and page count
- `POST /chat` — JSON `{ "question": "...", "history": [] }`
- `DELETE /policy` — remove the active PDF and FAISS index
- `GET /health` — API health check

Uploaded files and vector data are stored under `backend/uploads/` and `backend/vector_store/`. Policy text is sent to Google Gemini to create embeddings, and retrieved excerpts plus your question are sent to Google Gemini to generate an answer. The Google API key stays on the backend and is never sent to the browser. No authentication is implemented; run this local app only in a trusted environment.
