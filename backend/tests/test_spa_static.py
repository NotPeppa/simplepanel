from pathlib import Path
import tempfile
import unittest

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.main import mount_spa_static


class SpaStaticHostingTests(unittest.TestCase):
    def test_spa_serves_index_assets_and_preserves_api_404(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "assets").mkdir()
            (root / "index.html").write_text("<html><body>SimplePanel SPA</body></html>", encoding="utf-8")
            (root / "favicon.svg").write_text("<svg></svg>", encoding="utf-8")
            (root / "assets" / "app.js").write_text("console.log('ok')", encoding="utf-8")

            test_app = FastAPI()

            @test_app.get("/healthz")
            def health():
                return {"ok": True}

            @test_app.get("/api/v1/ping")
            def ping():
                return {"pong": True}

            mounted = mount_spa_static(test_app, root)
            self.assertTrue(mounted)

            client = TestClient(test_app)

            # Root and static public files
            r_root = client.get("/")
            self.assertEqual(r_root.status_code, 200)
            self.assertIn("SimplePanel SPA", r_root.text)

            r_fav = client.get("/favicon.svg")
            self.assertEqual(r_fav.status_code, 200)
            self.assertIn("<svg>", r_fav.text)

            r_asset = client.get("/assets/app.js")
            self.assertEqual(r_asset.status_code, 200)
            self.assertIn("console.log", r_asset.text)

            # API & healthz routes remain intact; unknown /api/* returns JSON 404 (not HTML)
            self.assertEqual(client.get("/healthz").json(), {"ok": True})
            self.assertEqual(client.get("/api/v1/ping").json(), {"pong": True})
            r_api_404 = client.get("/api/v1/nonexistent")
            self.assertEqual(r_api_404.status_code, 404)
            self.assertNotIn("SimplePanel SPA", r_api_404.text)


if __name__ == "__main__":
    unittest.main()
