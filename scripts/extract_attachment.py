import io
import sys
import zipfile
import xml.etree.ElementTree as ET

raw = sys.stdin.buffer.read()
name = sys.argv[1].lower()
text = ""
try:
    if name.endswith(".pdf"):
        from pypdf import PdfReader
        text = "\n".join(page.extract_text() or "" for page in PdfReader(io.BytesIO(raw)).pages)
    elif name.endswith(".docx"):
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            root = ET.fromstring(archive.read("word/document.xml"))
        text = "\n".join("".join(node.itertext()) for node in root.iter() if node.tag.endswith("}p"))
    elif name.endswith((".xlsx", ".xls")):
        from openpyxl import load_workbook
        book = load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
        text = "\n".join(f"[{sheet.title}]\n" + "\n".join("\t".join("" if value is None else str(value) for value in row) for row in sheet.iter_rows(values_only=True)) for sheet in book.worksheets)
except Exception as error:
    print(f"Extraction failed: {type(error).__name__}", file=sys.stderr)
    sys.exit(2)
sys.stdout.write(text)
