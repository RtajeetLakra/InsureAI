import re
from pathlib import Path

from langchain_text_splitters import RecursiveCharacterTextSplitter
from pypdf import PdfReader


class InvalidPolicyPDF(ValueError):
    """Raised when a PDF cannot be used as a text-searchable policy."""


def extract_policy_chunks(pdf_path: str | Path):
    try:
        reader = PdfReader(str(pdf_path), strict=True)
        if reader.is_encrypted:
            raise InvalidPolicyPDF("This PDF is password-protected. Upload an unlocked copy.")
        if not reader.pages:
            raise InvalidPolicyPDF("The PDF contains no pages.")

        pages = []
        for page_number, page in enumerate(reader.pages, start=1):
            text = page.extract_text() or ""
            text = re.sub(r"[ \t]+\n", "\n", text)
            text = re.sub(r"\n{3,}", "\n\n", text).strip()
            if text:
                pages.append((page_number, text))
    except InvalidPolicyPDF:
        raise
    except Exception as exc:
        raise InvalidPolicyPDF(
            "The PDF could not be read. Check that it is a valid, non-corrupt PDF."
        ) from exc

    if not pages:
        raise InvalidPolicyPDF(
            "No selectable text was found. Scanned/image-only PDFs are not supported."
        )

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=1200,
        chunk_overlap=180,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    chunks = []
    for page_number, text in pages:
        for index, chunk in enumerate(splitter.split_text(text)):
            chunks.append(
                {
                    "text": chunk,
                    "page": page_number,
                    "chunk_id": f"p{page_number}-c{index + 1}",
                }
            )
    return len(reader.pages), chunks
