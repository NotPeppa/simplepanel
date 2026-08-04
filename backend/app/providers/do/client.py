from typing import Any
import requests

import requests


class DoProvider:
    def __init__(self, token: str):
        self.session = requests.Session()
        self.base_url = "https://api.digitalocean.com/v2"
        self.session.headers.update({"Authorization": f"Bearer {token}", "Content-Type": "application/json"})

    def list_regions(self) -> list[dict[str, str]]:
        r = self.session.get(f"{self.base_url}/regions", timeout=30)
        r.raise_for_status()
        data = r.json()
        items: list[dict[str, str]] = []
        for region in data.get("regions", []):
            if region.get("available"):
                items.append({"id": region.get("slug", ""), "name": region.get("name", "")})
        return [x for x in items if x["id"]]

    def list_images(self, limit: int = 50) -> list[dict[str, str]]:
        r = self.session.get(f"{self.base_url}/images", params={"type": "distribution"}, timeout=30)
        r.raise_for_status()
        data = r.json()
        items: list[dict[str, str]] = []
        for img in data.get("images", []):
            image_id = str(img.get("slug") or img.get("id") or "")
            name = img.get("name") or image_id
            if image_id:
                items.append({"id": image_id, "name": name})
                if len(items) >= limit:
                    break
        return items

    def list_sizes(self, limit: int = 80) -> list[dict[str, Any]]:
        r = self.session.get(f"{self.base_url}/sizes", timeout=30)
        r.raise_for_status()
        data = r.json()
        items: list[dict[str, Any]] = []
        for size in data.get("sizes", []):
            if size.get("available"):
                slug = size.get("slug")
                if slug:
                    items.append(
                        {
                            "id": slug,
                            "name": slug,
                            "spec": {
                                "cpu": size.get("vcpus"),
                                "memory_gb": size.get("memory", 0) / 1024 if size.get("memory") else None,
                                "disk_gb": size.get("disk"),
                                "transfer_tb": size.get("transfer"),
                            },
                        }
                    )
                    if len(items) >= limit:
                        break
        return items

    def create_droplet(self, name: str, image: str, size: str, region: str, count: int = 1, ipv6: bool = True) -> list[dict[str, Any]]:
        payload = {
            "names": [name] * count,
            "region": region,
            "size": size,
            "image": image,
            "ipv6": ipv6,
            "tags": ["simplepanel"],
        }
        response = self.session.post(f"{self.base_url}/droplets", json=payload, timeout=30)
        response.raise_for_status()
        data = response.json()
        items: list[dict[str, Any]] = []
        for d in data.get("droplets", []):
            items.append(
                {
                    "external_id": str(d.get("id", "")),
                    "name": d.get("name", name),
                    "status": d.get("status", "new"),
                    "public_ipv4": "",
                    "public_ipv6": "",
                    "ipv6_enabled": ipv6,
                    "metadata": d,
                }
            )
        return items

    def list_droplets(self) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        page = 1
        while True:
            r = self.session.get(
                f"{self.base_url}/droplets",
                params={"page": page, "per_page": 200},
                timeout=30,
            )
            r.raise_for_status()
            data = r.json()
            for d in data.get("droplets", []):
                networks = d.get("networks", {})
                ipv4 = ""
                ipv6 = ""
                for net in networks.get("v4", []):
                    if net.get("type") == "public":
                        ipv4 = net.get("ip_address", "")
                        break
                for net in networks.get("v6", []):
                    if net.get("type") == "public":
                        ipv6 = net.get("ip_address", "")
                        break
                items.append(
                    {
                        "external_id": str(d.get("id", "")),
                        "name": d.get("name", ""),
                        "status": d.get("status", ""),
                        "public_ipv4": ipv4,
                        "public_ipv6": ipv6,
                        "ipv6_enabled": bool(ipv6),
                        "region": d.get("region", {}).get("slug", ""),
                        "metadata": d,
                        "spec": {
                            "cpu": d.get("vcpus"),
                            "memory_gb": d.get("memory", 0) / 1024 if d.get("memory") else None,
                            "disk_gb": d.get("disk"),
                            "transfer_tb": d.get("size", {}).get("transfer"),
                        },
                    }
                )
            links = data.get("links", {})
            pages = links.get("pages", {})
            if not pages.get("next"):
                break
            page += 1
        return items

    def get_droplet(self, droplet_id: str) -> dict[str, Any] | None:
        r = self.session.get(f"{self.base_url}/droplets/{droplet_id}", timeout=30)
        if r.status_code == 404:
            return None
        r.raise_for_status()
        d = (r.json() or {}).get("droplet") or {}
        if not d.get("id"):
            return None
        networks = d.get("networks", {})
        ipv4 = ""
        ipv6 = ""
        for net in networks.get("v4", []):
            if net.get("type") == "public":
                ipv4 = net.get("ip_address", "")
                break
        for net in networks.get("v6", []):
            if net.get("type") == "public":
                ipv6 = net.get("ip_address", "")
                break
        return {
            "external_id": str(d.get("id", "")),
            "name": d.get("name", ""),
            "status": d.get("status", ""),
            "public_ipv4": ipv4,
            "public_ipv6": ipv6,
            "ipv6_enabled": bool(ipv6),
            "region": (d.get("region") or {}).get("slug", ""),
            "metadata": d,
        }

    def start_droplet(self, droplet_id: str) -> dict[str, Any]:
        r = self.session.post(f"{self.base_url}/droplets/{droplet_id}/actions", json={"type": "power_on"}, timeout=30)
        r.raise_for_status()
        return r.json()

    def stop_droplet(self, droplet_id: str) -> dict[str, Any]:
        r = self.session.post(f"{self.base_url}/droplets/{droplet_id}/actions", json={"type": "power_off"}, timeout=30)
        r.raise_for_status()
        return r.json()

    def terminate_droplet(self, droplet_id: str) -> dict[str, Any]:
        r = self.session.delete(f"{self.base_url}/droplets/{droplet_id}", timeout=30)
        if r.status_code not in (204, 200):
            r.raise_for_status()
        return {"deleted": True, "droplet_id": droplet_id}

    def enable_ipv6(self, droplet_id: str) -> dict[str, Any]:
        r = self.session.post(f"{self.base_url}/droplets/{droplet_id}/actions", json={"type": "enable_ipv6"}, timeout=30)
        r.raise_for_status()
        return r.json()
