import json
import os
import shutil
import uuid
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS

from document_processor import InvalidPolicyPDF, extract_policy_chunks
from rag_pipeline import MissingAPIKeys, answer_policy_question, build_vector_store

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
VECTOR_DIR = BASE_DIR / "vector_store"
MAX_UPLOAD_BYTES = 25 * 1024 * 1024

load_dotenv(BASE_DIR / ".env")
UPLOAD_DIR.mkdir(exist_ok=True)
VECTOR_DIR.mkdir(exist_ok=True)

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_BYTES
CORS(app, resources={r"/*": {"origins": os.getenv("FRONTEND_ORIGIN", "http://127.0.0.1:5173")}})

policy = None
vector_store = None


def _restore_policy():
    global policy
    pdf_path = UPLOAD_DIR / "policy.pdf"
    if not pdf_path.exists():
        return
    try:
        pages, _chunks = extract_policy_chunks(pdf_path)
        metadata_path = UPLOAD_DIR / "policy.json"
        name = "policy.pdf"
        if metadata_path.exists():
            metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
            name = Path(metadata.get("name", name)).name
        policy = {"name": name, "pages": pages}
    except Exception:
        app.logger.exception("Could not restore the saved policy")


def _json_error(message, status):
    return jsonify({"error": message}), status


@app.errorhandler(413)
def request_too_large(_error):
    return _json_error("The PDF is too large. Maximum upload size is 25 MB.", 413)


@app.get("/health")
def health():
    return jsonify({"status": "ok"})


@app.post("/upload")
def upload_policy():
    global policy, vector_store
    uploaded = request.files.get("file")
    if uploaded is None or not uploaded.filename:
        return _json_error("Choose a PDF policy to upload.", 400)
    if Path(uploaded.filename).suffix.lower() != ".pdf":
        return _json_error("Only PDF files are supported.", 400)

    staging_dir = UPLOAD_DIR / f".staging-{uuid.uuid4().hex}"
    staging_dir.mkdir()
    staging_pdf = staging_dir / "policy.pdf"
    staging_index = staging_dir / "index"
    try:
        uploaded.save(staging_pdf)
        if staging_pdf.stat().st_size == 0:
            return _json_error("The uploaded file is empty.", 400)
        pages, chunks = extract_policy_chunks(staging_pdf)
        staged_store = build_vector_store(chunks, staging_index)
        staged_metadata = staging_dir / "policy.json"
        staged_metadata.write_text(
            json.dumps({"name": Path(uploaded.filename).name, "pages": pages}),
            encoding="utf-8",
        )

        final_pdf = UPLOAD_DIR / "policy.pdf"
        final_metadata = UPLOAD_DIR / "policy.json"
        final_index = VECTOR_DIR / "index"
        old_pdf = UPLOAD_DIR / f".previous-{uuid.uuid4().hex}.pdf"
        old_metadata = UPLOAD_DIR / f".previous-{uuid.uuid4().hex}.json"
        old_index = VECTOR_DIR / f".previous-{uuid.uuid4().hex}"
        installed_pdf = False
        installed_metadata = False
        installed_index = False
        try:
            if final_pdf.exists():
                final_pdf.replace(old_pdf)
            if final_metadata.exists():
                final_metadata.replace(old_metadata)
            if final_index.exists():
                final_index.replace(old_index)
            staging_pdf.replace(final_pdf)
            installed_pdf = True
            staged_metadata.replace(final_metadata)
            installed_metadata = True
            staging_index.replace(final_index)
            installed_index = True
        except Exception:
            if installed_pdf and final_pdf.exists():
                final_pdf.unlink()
            if installed_metadata and final_metadata.exists():
                final_metadata.unlink()
            if installed_index and final_index.exists():
                shutil.rmtree(final_index, ignore_errors=True)
            if old_pdf.exists():
                old_pdf.replace(final_pdf)
            if old_metadata.exists():
                old_metadata.replace(final_metadata)
            if old_index.exists():
                old_index.replace(final_index)
            raise

        policy = {"name": Path(uploaded.filename).name, "pages": pages}
        vector_store = staged_store
        if old_pdf.exists():
            old_pdf.unlink()
        if old_metadata.exists():
            old_metadata.unlink()
        if old_index.exists():
            shutil.rmtree(old_index)
        return jsonify({"policy": policy, "message": "Policy processed successfully."}), 201
    except MissingAPIKeys as exc:
        return _json_error(str(exc), 503)
    except InvalidPolicyPDF as exc:
        return _json_error(str(exc), 400)
    except Exception:
        app.logger.exception("Policy upload processing failed")
        return _json_error("The policy could not be processed. Please try again.", 500)
    finally:
        shutil.rmtree(staging_dir, ignore_errors=True)


@app.get("/policy")
def get_policy():
    return jsonify({"policy": policy})


@app.delete("/policy")
def delete_policy():
    global policy, vector_store
    for path in (UPLOAD_DIR / "policy.pdf", UPLOAD_DIR / "policy.json", VECTOR_DIR / "index"):
        if path.is_dir():
            shutil.rmtree(path)
        elif path.exists():
            path.unlink()
    policy = None
    vector_store = None
    return jsonify({"message": "Policy removed."})


@app.post("/chat")
def chat():
    global vector_store
    if policy is None:
        return _json_error("Upload a policy before starting a chat.", 409)
    data = request.get_json(silent=True) or {}
    question = data.get("question")
    if not isinstance(question, str) or not question.strip():
        return _json_error("Enter a question about your policy.", 400)
    if len(question) > 2000:
        return _json_error("Questions must be 2,000 characters or fewer.", 400)
    history = data.get("history", [])
    if not isinstance(history, list):
        return _json_error("Conversation history must be a list.", 400)
    try:
        if vector_store is None:
            _pages, chunks = extract_policy_chunks(UPLOAD_DIR / "policy.pdf")
            vector_store = build_vector_store(chunks, VECTOR_DIR / "index")
        result = answer_policy_question(vector_store, question.strip(), history)
        return jsonify(result)
    except MissingAPIKeys as exc:
        return _json_error(str(exc), 503)
    except Exception:
        app.logger.exception("Policy question failed")
        return _json_error("I couldn't generate an answer right now. Please try again.", 502)


_restore_policy()


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.getenv("PORT", "5000")), debug=False)
