"""Read a selected blueprint page locally and propose enclosed room outlines."""
import base64
import io
import json
import subprocess
import sys

from PIL import Image, ImageOps
import pymupdf

from .bill_review import MAX_BYTES, MAX_PAGES, MAX_PIXELS


def analyze(data, page):
    import cv2
    import numpy as np
    if not data or len(data) > MAX_BYTES:
        raise ValueError("Choose a PNG, JPEG or PDF up to 5 MB.")
    pages = 1
    if data.startswith(b"%PDF-"):
        with pymupdf.open(stream=data,filetype="pdf") as doc:
            pages = len(doc)
            if doc.needs_pass or not 1 <= page <= pages <= MAX_PAGES:
                raise ValueError("Choose a page from an unlocked PDF of up to six pages.")
            sheet = doc[page-1]
            scale = 1000 / max(sheet.rect.width,sheet.rect.height)
            pix = sheet.get_pixmap(matrix=pymupdf.Matrix(scale,scale),colorspace=pymupdf.csRGB,alpha=False)
            image = Image.frombytes("RGB",(pix.width,pix.height),pix.samples)
    else:
        with Image.open(io.BytesIO(data)) as source:
            if source.format not in ("PNG","JPEG") or source.width*source.height > MAX_PIXELS or page != 1:
                raise ValueError("Choose a PNG or JPEG up to 16 megapixels.")
            source.thumbnail((1000,1000))
            rgba = ImageOps.exif_transpose(source).convert("RGBA")
            image = Image.new("RGB",rgba.size,"white")
            image.paste(rgba,mask=rgba.getchannel("A"))
    w,h = image.size
    gray = np.asarray(image.convert("L"))
    _, walls = cv2.threshold(gray,0,255,cv2.THRESH_BINARY_INV+cv2.THRESH_OTSU)
    walls = cv2.morphologyEx(walls,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
    contours,hierarchy = cv2.findContours(walls,cv2.RETR_CCOMP,cv2.CHAIN_APPROX_SIMPLE)
    candidates = []
    for i, contour in enumerate(contours):
        if hierarchy[0][i][3] < 0 or cv2.contourArea(contour) < max(80,w*h*.002):
            continue
        outline = cv2.approxPolyDP(contour,max(1.5,.004*cv2.arcLength(contour,True)),True)
        if 3<=len(outline)<=64:
            candidates.append(outline[:,0,:].tolist())
    candidates.sort(key=lambda pts:(min(p[1] for p in pts),min(p[0] for p in pts)))
    buffer = io.BytesIO()
    image.save(buffer,format="PNG")
    return {"width":w,"height":h,"pages":pages,"outlines":candidates[:64],
            "image":"data:image/png;base64,"+base64.b64encode(buffer.getvalue()).decode()}


def read_in_worker(data,page):
    try:
        result = subprocess.run([sys.executable,"-m","app.blueprints",str(page)],input=data,
                                capture_output=True,timeout=20,check=True)
        parsed = json.loads(result.stdout)
    except (OSError,ValueError,subprocess.SubprocessError) as exc:
        raise ValueError("Unable to read this plan. Try a simpler page or smaller image.") from exc
    if "error" in parsed:
        raise ValueError(parsed["error"])
    return parsed


if __name__ == "__main__":
    try:
        result = analyze(sys.stdin.buffer.read(MAX_BYTES+1),int(sys.argv[1]))
    except (ValueError,OSError,RuntimeError,Image.DecompressionBombError) as exc:
        result = {"error":str(exc) or "Invalid blueprint."}
    print(json.dumps(result))
