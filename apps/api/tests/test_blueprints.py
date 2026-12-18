import io
from unittest import TestCase

import pymupdf
from PIL import Image, ImageDraw
from pydantic import ValidationError

from app.blueprints import analyze
from app.site_setup import Footprint


class BlueprintTests(TestCase):
    def test_image_extraction_keeps_concave_outline(self):
        img = Image.new("RGB",(320,200),"white")
        draw = ImageDraw.Draw(img)
        draw.polygon([(20,20),(140,20),(140,70),(80,70),(80,145),(20,145)],outline="black",width=4)
        draw.rectangle((170,20,300,145),outline="black",width=4)
        data = io.BytesIO()
        img.save(data,format="PNG")
        result = analyze(data.getvalue(),1)
        self.assertEqual(len(result["outlines"]),2)
        self.assertGreaterEqual(max(map(len,result["outlines"])),6)

    def test_pdf_page_selection_and_manual_fallback(self):
        with pymupdf.open() as doc:
            doc.new_page()
            page = doc.new_page()
            page.draw_rect(pymupdf.Rect(50,50,200,180),color=(0,0,0),width=4)
            data=doc.tobytes()
        self.assertFalse(analyze(data,1)["outlines"])
        self.assertEqual(len(analyze(data,2)["outlines"]),1)
        with self.assertRaises(ValueError):
            analyze(data,3)

    def test_polygon_uses_actual_area_and_allows_touching_boundaries(self):
        base=dict(floor=1,x=0,z=0,width=10,depth=10)
        l=Footprint(**base,polygon=[(0,0),(1,0),(1,.5),(.5,.5),(.5,1),(0,1)])
        self.assertFalse(l.overlaps(Footprint(floor=1,x=5,z=5,width=4,depth=4)))
        self.assertTrue(l.overlaps(Footprint(floor=1,x=4,z=4,width=4,depth=4)))
        with self.assertRaises(ValidationError):
            Footprint(**base,polygon=[(0,0),(1,1),(0,1),(1,0)])
