import json
import logging
from botocore.config import Config
from botocore.exceptions import ClientError, SSLError
from typing import Any

import boto3


AWS_CLIENT_CONFIG = Config(ignore_configured_endpoint_urls=True)


class AwsProvider:
    @staticmethod
    def _extract_instance_name(instance: dict[str, Any]) -> str:
        for key in ("Tags", "TagList", "tags"):
            for tag in instance.get(key, []) or []:
                if not isinstance(tag, dict):
                    continue
                tag_key = tag.get("Key") or tag.get("key") or ""
                if str(tag_key).lower() == "name":
                    value = tag.get("Value") or tag.get("value") or ""
                    if value:
                        return str(value)
        return ""

    @staticmethod
    def _region_from_az(availability_zone: str | None, fallback: str = "") -> str:
        az = (availability_zone or "").strip()
        if not az:
            return fallback
        # us-east-2a -> us-east-2; ap-northeast-1a -> ap-northeast-1
        if az[-1].isalpha() and len(az) > 1 and az[-2].isdigit():
            return az[:-1]
        return fallback or az

    def __init__(self, credentials_json: str, region: str):
        creds = json.loads(credentials_json)
        self.region = region
        self.ec2 = boto3.client(
            "ec2",
            region_name=region,
            aws_access_key_id=creds.get("access_key_id", ""),
            aws_secret_access_key=creds.get("secret_access_key", ""),
            config=AWS_CLIENT_CONFIG,
        )
        self.lightsail = boto3.client(
            "lightsail",
            region_name=region,
            aws_access_key_id=creds.get("access_key_id", ""),
            aws_secret_access_key=creds.get("secret_access_key", ""),
            config=AWS_CLIENT_CONFIG,
        )

    def list_regions(self) -> list[dict[str, str]]:
        resp = self.ec2.describe_regions(AllRegions=True)
        items = []
        for r in resp.get("Regions", []):
            status = r.get("OptInStatus", "")
            if status not in {"opt-in-not-required", "opted-in"}:
                continue
            name = r.get("RegionName")
            if name:
                items.append({"id": name, "name": name, "status": status})
        return items

    def list_ec2_images(self, limit: int = 50) -> list[dict[str, str]]:
        resp = self.ec2.describe_images(
            Owners=["amazon", "self"],
            Filters=[
                {"Name": "state", "Values": ["available"]},
                {"Name": "architecture", "Values": ["x86_64"]},
            ],
        )
        images = sorted(resp.get("Images", []), key=lambda x: x.get("CreationDate", ""), reverse=True)
        items: list[dict[str, str]] = []
        for img in images[:limit]:
            image_id = img.get("ImageId")
            name = img.get("Name") or img.get("Description") or image_id
            if image_id:
                items.append({"id": image_id, "name": name})
        return items

    def list_ec2_instance_types(self, limit: int | None = None) -> list[dict[str, Any]]:
        paginator = self.ec2.get_paginator("describe_instance_types")
        items: list[dict[str, Any]] = []
        for page in paginator.paginate():
            for it in page.get("InstanceTypes", []):
                name = it.get("InstanceType")
                vcpu = it.get("VCpuInfo", {}).get("DefaultVCpus")
                memory_mib = it.get("MemoryInfo", {}).get("SizeInMiB")
                storage_gb = it.get("InstanceStorageInfo", {}).get("TotalSizeInGB")
                transfer = it.get("NetworkInfo", {}).get("NetworkPerformance")
                if name:
                    items.append(
                        {
                            "id": name,
                            "name": name,
                            "spec": {
                                "cpu": vcpu,
                                "memory_gb": memory_mib / 1024 if memory_mib else None,
                                "disk_gb": storage_gb,
                                "transfer": transfer,
                            },
                        }
                    )
                    if limit and len(items) >= limit:
                        return items
        return items

    def list_lightsail_blueprints(self, limit: int = 50) -> list[dict[str, str]]:
        try:
            resp = self.lightsail.get_blueprints()
        except (ClientError, SSLError) as exc:
            if isinstance(exc, ClientError):
                code = exc.response.get("Error", {}).get("Code", "")
                if code in {"AccessDeniedException", "UnauthorizedOperation"}:
                    logging.warning("lightsail get_blueprints denied: %s", code)
                    return []
            logging.warning("lightsail get_blueprints failed: %s", exc)
            return []
        items: list[dict[str, str]] = []
        for bp in resp.get("blueprints", []):
            bid = bp.get("blueprintId") or bp.get("id")
            base = bp.get("name") or bp.get("platform") or bid
            version = bp.get("version") or ""
            description = bp.get("description") or ""
            label = base or bid
            if version and version not in label:
                label = f"{label} {version}"
            if description and description not in label and label != bid:
                label = f"{label} - {description}"
            if bid:
                items.append({"id": bid, "name": label})
                if len(items) >= limit:
                    break
        return items

    def list_lightsail_bundles(self, limit: int = 50) -> list[dict[str, Any]]:
        try:
            resp = self.lightsail.get_bundles()
        except (ClientError, SSLError) as exc:
            if isinstance(exc, ClientError):
                code = exc.response.get("Error", {}).get("Code", "")
                if code in {"AccessDeniedException", "UnauthorizedOperation"}:
                    logging.warning("lightsail get_bundles denied: %s", code)
                    return []
            logging.warning("lightsail get_bundles failed: %s", exc)
            return []
        items: list[dict[str, Any]] = []
        for b in resp.get("bundles", []):
            bid = b.get("bundleId") or b.get("id")
            name = b.get("name") or bid
            if bid:
                items.append(
                    {
                        "id": bid,
                        "name": name,
                        "spec": {
                            "cpu": b.get("cpuCount"),
                            "memory_gb": b.get("ramSizeInGb"),
                            "disk_gb": b.get("diskSizeInGb"),
                            "transfer_gb": b.get("transferPerMonthInGb"),
                        },
                    }
                )
                if len(items) >= limit:
                    break
        return items

    def list_key_pairs(self) -> list[dict[str, str]]:
        resp = self.ec2.describe_key_pairs()
        items: list[dict[str, str]] = []
        for kp in resp.get("KeyPairs", []):
            name = kp.get("KeyName")
            if name:
                items.append({"id": name, "name": name})
        return items

    def list_lightsail_key_pairs(self) -> list[dict[str, str]]:
        try:
            resp = self.lightsail.get_key_pairs()
        except (ClientError, SSLError) as exc:
            if isinstance(exc, ClientError):
                code = exc.response.get("Error", {}).get("Code", "")
                if code in {"AccessDeniedException", "UnauthorizedOperation"}:
                    logging.warning("lightsail get_key_pairs denied: %s", code)
                    return []
            logging.warning("lightsail get_key_pairs failed: %s", exc)
            return []
        items: list[dict[str, str]] = []
        for kp in resp.get("keyPairs", []):
            name = kp.get("name")
            if name:
                items.append({"id": name, "name": name})
        return items

    def create_key_pair(self, name: str) -> dict[str, str]:
        resp = self.ec2.create_key_pair(KeyName=name)
        return {
            "key_name": resp.get("KeyName", name),
            "private_key_pem": resp.get("KeyMaterial", ""),
        }

    def create_lightsail_key_pair(self, name: str) -> dict[str, str]:
        resp = self.lightsail.create_key_pair(keyPairName=name)
        return {
            "key_name": (resp.get("keyPair") or {}).get("name", name),
            "private_key_pem": resp.get("privateKeyBase64", ""),
        }

    def import_key_pair(self, name: str, public_key: bytes) -> dict[str, str]:
        resp = self.ec2.import_key_pair(KeyName=name, PublicKeyMaterial=public_key)
        return {"key_name": resp.get("KeyName", name)}

    def import_lightsail_key_pair(self, name: str, public_key_openssh: str) -> dict[str, str]:
        resp = self.lightsail.import_key_pair(keyPairName=name, publicKeyBase64=public_key_openssh)
        return {"key_name": name, "operation_id": (resp.get("operation") or {}).get("id", "")}

    def describe_ec2_instances(self, instance_ids: list[str]) -> dict[str, dict[str, str]]:
        if not instance_ids:
            return {}
        result: dict[str, dict[str, str]] = {}
        paginator = self.ec2.get_paginator("describe_instances")
        for start in range(0, len(instance_ids), 100):
            chunk = instance_ids[start : start + 100]
            for page in paginator.paginate(Filters=[{"Name": "instance-id", "Values": chunk}]):
                for reservation in page.get("Reservations", []):
                    for inst in reservation.get("Instances", []):
                        instance_id = inst.get("InstanceId")
                        if not instance_id:
                            continue
                        ipv6 = ""
                        for ni in inst.get("NetworkInterfaces", []):
                            for addr in ni.get("Ipv6Addresses", []):
                                if addr.get("Ipv6Address"):
                                    ipv6 = addr["Ipv6Address"]
                                    break
                            if ipv6:
                                break
                        result[instance_id] = {
                            "external_id": instance_id,
                            "name": self._extract_instance_name(inst) or instance_id,
                            "region": self._region_from_az(
                                (inst.get("Placement") or {}).get("AvailabilityZone"),
                                self.region,
                            ),
                            "status": inst.get("State", {}).get("Name", ""),
                            "public_ipv4": inst.get("PublicIpAddress", ""),
                            "public_ipv6": ipv6,
                            "ipv6_enabled": bool(ipv6),
                            "metadata": inst,
                        }
        return result

    def _normalize_lightsail_instance(self, inst: dict[str, Any], fallback_name: str = "") -> dict[str, Any] | None:
        name = str(inst.get("name") or fallback_name or "").strip()
        if not name:
            return None
        location = inst.get("location") or {}
        region = str(location.get("regionName") or self.region or "").strip()
        ipv4 = inst.get("publicIpAddress", "")
        ipv6 = ""
        for addr in inst.get("ipv6Addresses", []) or []:
            if addr:
                ipv6 = addr
                break
        return {
            "external_id": name,
            "name": name,
            "region": region,
            "status": (inst.get("state") or {}).get("name", ""),
            "public_ipv4": ipv4,
            "public_ipv6": ipv6,
            "ipv6_enabled": bool(ipv6),
            "metadata": inst,
        }

    def get_lightsail_instance(self, instance_name: str) -> dict[str, Any] | None:
        try:
            resp = self.lightsail.get_instance(instanceName=instance_name)
            return self._normalize_lightsail_instance(resp.get("instance") or {}, instance_name)
        except (ClientError, SSLError) as exc:
            if isinstance(exc, ClientError):
                code = exc.response.get("Error", {}).get("Code", "")
                if code in {"NotFoundException", "InvalidInputException"}:
                    return None
                # Some IAM policies allow GetInstances but not GetInstance; fall back to list.
                if code in {"AccessDeniedException", "UnauthorizedOperation"}:
                    logging.info(
                        "lightsail GetInstance denied, fallback to GetInstances: region=%s name=%s",
                        self.region,
                        instance_name,
                    )
                    for item in self.list_lightsail_instances():
                        if item.get("external_id") == instance_name or item.get("name") == instance_name:
                            return item
                    return None
            logging.warning("lightsail get_instance failed: region=%s name=%s err=%s", self.region, instance_name, exc)
            raise

    def list_ec2_instances_brief(self) -> list[dict[str, Any]]:
        paginator = self.ec2.get_paginator("describe_instances")
        items: list[dict[str, Any]] = []
        for page in paginator.paginate():
            for reservation in page.get("Reservations", []):
                for inst in reservation.get("Instances", []):
                    instance_id = inst.get("InstanceId")
                    if not instance_id:
                        continue
                    groups = [
                        {"id": g.get("GroupId", ""), "name": g.get("GroupName", "")}
                        for g in inst.get("SecurityGroups", [])
                        if g.get("GroupId")
                    ]
                    items.append(
                        {
                            "id": instance_id,
                            "name": self._extract_instance_name(inst) or instance_id,
                            "region": self._region_from_az(
                                (inst.get("Placement") or {}).get("AvailabilityZone"),
                                self.region,
                            ),
                            "vpc_id": inst.get("VpcId", ""),
                            "security_groups": groups,
                        }
                    )
        return items

    def list_lightsail_instances_brief(self) -> list[dict[str, Any]]:
        resp = self.lightsail.get_instances()
        items: list[dict[str, Any]] = []
        for inst in resp.get("instances", []):
            name = inst.get("name")
            if not name:
                continue
            items.append(
                {
                    "id": name,
                    "name": name,
                }
            )
        return items

    def get_security_group(self, group_id: str) -> dict[str, Any]:
        resp = self.ec2.describe_security_groups(GroupIds=[group_id])
        groups = resp.get("SecurityGroups", [])
        if not groups:
            return {}
        sg = groups[0]
        ingress: list[dict[str, Any]] = []
        for perm in sg.get("IpPermissions", []) or []:
            ingress.append(
                {
                    "protocol": perm.get("IpProtocol", ""),
                    "from_port": perm.get("FromPort"),
                    "to_port": perm.get("ToPort"),
                    "ipv4": [
                        {"cidr": r.get("CidrIp", ""), "description": r.get("Description", "")}
                        for r in perm.get("IpRanges", [])
                        if r.get("CidrIp")
                    ],
                    "ipv6": [
                        {"cidr": r.get("CidrIpv6", ""), "description": r.get("Description", "")}
                        for r in perm.get("Ipv6Ranges", [])
                        if r.get("CidrIpv6")
                    ],
                    "source_groups": [
                        {"group_id": g.get("GroupId", ""), "group_name": g.get("GroupName", "")}
                        for g in perm.get("UserIdGroupPairs", [])
                        if g.get("GroupId")
                    ],
                }
            )
        return {
            "group_id": sg.get("GroupId", ""),
            "group_name": sg.get("GroupName", ""),
            "vpc_id": sg.get("VpcId", ""),
            "description": sg.get("Description", ""),
            "ingress": ingress,
        }

    def get_lightsail_firewall(self, instance_name: str) -> dict[str, Any]:
        resp = self.lightsail.get_instance_port_states(instanceName=instance_name)
        ingress: list[dict[str, Any]] = []
        for state in resp.get("portStates", []) or []:
            if state.get("state") != "open":
                continue
            cidrs = state.get("cidrs", []) or []
            ipv6_cidrs = state.get("ipv6Cidrs", []) or state.get("Ipv6Cidrs", []) or []
            ipv4 = []
            ipv6 = []
            for item in cidrs:
                if isinstance(item, dict):
                    cidr = item.get("cidr") or item.get("Cidr") or ""
                    desc = item.get("description") or item.get("Description") or ""
                    if cidr:
                        ipv4.append({"cidr": cidr, "description": desc})
                elif isinstance(item, str):
                    ipv4.append({"cidr": item, "description": ""})
            for item in ipv6_cidrs:
                if isinstance(item, dict):
                    cidr = item.get("cidr") or item.get("Cidr") or ""
                    desc = item.get("description") or item.get("Description") or ""
                    if cidr:
                        ipv6.append({"cidr": cidr, "description": desc})
                elif isinstance(item, str):
                    ipv6.append({"cidr": item, "description": ""})
            ingress.append(
                {
                    "protocol": state.get("protocol", ""),
                    "from_port": state.get("fromPort"),
                    "to_port": state.get("toPort"),
                    "ipv4": ipv4,
                    "ipv6": ipv6,
                    "source_groups": [],
                }
            )
        return {
            "instance_name": instance_name,
            "ingress": ingress,
        }

    def list_ec2_instances(self) -> list[dict[str, Any]]:
        paginator = self.ec2.get_paginator("describe_instances")
        items: list[dict[str, Any]] = []
        instance_types: list[str] = []
        for page in paginator.paginate():
            for reservation in page.get("Reservations", []):
                for inst in reservation.get("Instances", []):
                    instance_id = inst.get("InstanceId")
                    if not instance_id:
                        continue
                    instance_type = inst.get("InstanceType")
                    if instance_type and instance_type not in instance_types:
                        instance_types.append(instance_type)
                    ipv6 = ""
                    for ni in inst.get("NetworkInterfaces", []):
                        for addr in ni.get("Ipv6Addresses", []):
                            if addr.get("Ipv6Address"):
                                ipv6 = addr["Ipv6Address"]
                                break
                        if ipv6:
                            break
                    items.append(
                        {
                            "external_id": instance_id,
                            "name": self._extract_instance_name(inst) or instance_id,
                            "region": self._region_from_az(
                                (inst.get("Placement") or {}).get("AvailabilityZone"),
                                self.region,
                            ),
                            "status": inst.get("State", {}).get("Name", ""),
                            "public_ipv4": inst.get("PublicIpAddress", ""),
                            "public_ipv6": ipv6,
                            "ipv6_enabled": bool(ipv6),
                            "metadata": inst,
                        }
                    )
        type_specs: dict[str, dict[str, Any]] = {}
        if instance_types:
            try:
                for i in range(0, len(instance_types), 100):
                    chunk = instance_types[i : i + 100]
                    resp = self.ec2.describe_instance_types(InstanceTypes=chunk)
                    for it in resp.get("InstanceTypes", []):
                        name = it.get("InstanceType")
                        vcpu = it.get("VCpuInfo", {}).get("DefaultVCpus")
                        memory_mib = it.get("MemoryInfo", {}).get("SizeInMiB")
                        storage_gb = it.get("InstanceStorageInfo", {}).get("TotalSizeInGB")
                        transfer = it.get("NetworkInfo", {}).get("NetworkPerformance")
                        if name:
                            type_specs[name] = {
                                "cpu": vcpu,
                                "memory_gb": memory_mib / 1024 if memory_mib else None,
                                "disk_gb": storage_gb,
                                "transfer": transfer,
                            }
            except (ClientError, SSLError):
                type_specs = {}

        for item in items:
            meta = item.get("metadata") or {}
            instance_type = meta.get("InstanceType")
            if instance_type and instance_type in type_specs:
                meta["spec"] = type_specs[instance_type]
        return items

    def list_lightsail_regions(self, include_availability_zones: bool = False) -> list[dict[str, Any]]:
        resp = self.lightsail.get_regions(includeAvailabilityZones=include_availability_zones)
        items: list[dict[str, Any]] = []
        for r in resp.get("regions", []):
            name = r.get("name") or r.get("regionName")
            if name:
                item: dict[str, Any] = {"id": name, "name": name}
                if include_availability_zones:
                    item["availability_zones"] = [
                        {"id": zone["zoneName"], "name": zone["zoneName"]}
                        for zone in r.get("availabilityZones", [])
                        if zone.get("zoneName") and zone.get("state", "available") == "available"
                    ]
                items.append(item)
        return items

    def get_ec2_instance_type_specs(self, instance_types: list[str]) -> dict[str, dict[str, Any]]:
        if not instance_types:
            return {}
        specs: dict[str, dict[str, Any]] = {}
        try:
            for i in range(0, len(instance_types), 100):
                chunk = instance_types[i : i + 100]
                resp = self.ec2.describe_instance_types(InstanceTypes=chunk)
                for it in resp.get("InstanceTypes", []):
                    name = it.get("InstanceType")
                    vcpu = it.get("VCpuInfo", {}).get("DefaultVCpus")
                    memory_mib = it.get("MemoryInfo", {}).get("SizeInMiB")
                    storage_gb = it.get("InstanceStorageInfo", {}).get("TotalSizeInGB")
                    transfer = it.get("NetworkInfo", {}).get("NetworkPerformance")
                    if name:
                        specs[name] = {
                            "cpu": vcpu,
                            "memory_gb": memory_mib / 1024 if memory_mib else None,
                            "disk_gb": storage_gb,
                            "transfer": transfer,
                        }
        except (ClientError, SSLError):
            return {}
        return specs

    def list_lightsail_instances(self) -> list[dict[str, Any]]:
        try:
            resp = self.lightsail.get_instances()
        except (ClientError, SSLError) as exc:
            if isinstance(exc, ClientError):
                code = exc.response.get("Error", {}).get("Code", "")
                if code in {"AccessDeniedException", "UnauthorizedOperation"}:
                    logging.warning("lightsail get_instances denied: region=%s code=%s", self.region, code)
                    return []
            logging.warning("lightsail get_instances failed: region=%s err=%s", self.region, exc)
            return []

        bundle_specs: dict[str, dict[str, Any]] = {}
        try:
            bundle_resp = self.lightsail.get_bundles()
            for bundle in bundle_resp.get("bundles", []):
                bundle_id = bundle.get("bundleId") or bundle.get("id")
                if bundle_id:
                    bundle_specs[bundle_id] = {
                        "cpu": bundle.get("cpuCount"),
                        "memory_gb": bundle.get("ramSizeInGb"),
                        "disk_gb": bundle.get("diskSizeInGb"),
                        "transfer_gb": bundle.get("transferPerMonthInGb"),
                    }
        except (ClientError, SSLError):
            bundle_specs = {}

        items: list[dict[str, Any]] = []
        for inst in resp.get("instances", []):
            name = str(inst.get("name") or "").strip()
            if not name:
                continue
            location = inst.get("location") or {}
            region = str(location.get("regionName") or self.region or "").strip()
            bundle_id = inst.get("bundleId")
            if bundle_id and bundle_id in bundle_specs:
                inst["spec"] = bundle_specs[bundle_id]
            ipv4 = inst.get("publicIpAddress", "")
            ipv6 = ""
            for addr in inst.get("ipv6Addresses", []) or []:
                if addr:
                    ipv6 = addr
                    break
            items.append(
                {
                    "external_id": name,
                    "name": name,
                    "region": region,
                    "status": (inst.get("state") or {}).get("name", ""),
                    "public_ipv4": ipv4,
                    "public_ipv6": ipv6,
                    "ipv6_enabled": bool(ipv6),
                    "metadata": inst,
                }
            )
        return items

    def create_ec2(self, name: str, image: str, size: str, count: int = 1, extra: dict | None = None) -> list[dict[str, Any]]:
        extra = extra or {}
        kwargs = {
            "ImageId": image,
            "InstanceType": size,
            "MinCount": count,
            "MaxCount": count,
            "TagSpecifications": [
                {
                    "ResourceType": "instance",
                    "Tags": [{"Key": "Name", "Value": name}],
                }
            ],
        }
        if extra.get("subnet_id"):
            kwargs["SubnetId"] = extra["subnet_id"]
        if extra.get("security_group_ids"):
            kwargs["SecurityGroupIds"] = extra["security_group_ids"]
        if extra.get("key_name"):
            kwargs["KeyName"] = extra["key_name"]
        if extra.get("disk_size_gb"):
            kwargs["BlockDeviceMappings"] = [
                {
                    "DeviceName": "/dev/xvda",
                    "Ebs": {
                        "VolumeSize": int(extra["disk_size_gb"]),
                        "VolumeType": "gp3",
                    },
                }
            ]

        result = self.ec2.run_instances(**kwargs)
        items: list[dict[str, Any]] = []
        for i in result.get("Instances", []):
            items.append(
                {
                    "external_id": i["InstanceId"],
                    "name": name,
                    "status": i.get("State", {}).get("Name", "pending"),
                    "public_ipv4": i.get("PublicIpAddress", ""),
                    "public_ipv6": "",
                    "ipv6_enabled": False,
                    "metadata": i,
                }
            )
        return items

    def create_lightsail(self, name: str, image: str, size: str, extra: dict | None = None) -> dict[str, Any]:
        extra = extra or {}
        regions = self.list_lightsail_regions(include_availability_zones=True)
        region = next((r for r in regions if r["id"] == self.region), None)
        zones = [zone["id"] for zone in (region or {}).get("availability_zones", [])]
        availability_zone = str(extra.get("availability_zone") or "").strip() or (zones[0] if zones else "")
        if availability_zone not in zones:
            raise ValueError(f"{self.region} 没有可用的 Lightsail 可用区，或所选可用区无效")
        kwargs = {
            "instanceNames": [name],
            "availabilityZone": availability_zone,
            "blueprintId": image,
            "bundleId": size,
        }
        if extra.get("key_name"):
            kwargs["keyPairName"] = extra["key_name"]
        result = self.lightsail.create_instances(**kwargs)
        op = result.get("operations", [{}])[0]
        return {
            "external_id": op.get("resourceName", name),
            "name": name,
            "status": op.get("status", "started"),
            "public_ipv4": "",
            "public_ipv6": "",
            "ipv6_enabled": False,
            "metadata": result,
        }

    def start_ec2(self, instance_id: str) -> dict[str, Any]:
        return self.ec2.start_instances(InstanceIds=[instance_id])

    def stop_ec2(self, instance_id: str) -> dict[str, Any]:
        return self.ec2.stop_instances(InstanceIds=[instance_id])

    def terminate_ec2(self, instance_id: str) -> dict[str, Any]:
        return self.ec2.terminate_instances(InstanceIds=[instance_id])

    def start_lightsail(self, instance_name: str) -> dict[str, Any]:
        return self.lightsail.start_instance(instanceName=instance_name)

    def stop_lightsail(self, instance_name: str) -> dict[str, Any]:
        return self.lightsail.stop_instance(instanceName=instance_name)

    def terminate_lightsail(self, instance_name: str) -> dict[str, Any]:
        return self.lightsail.delete_instance(instanceName=instance_name, forceDeleteAddOns=True)

    def add_security_group_rule(
        self,
        group_id: str,
        protocol: str,
        from_port: int | None = None,
        to_port: int | None = None,
        cidr: str | None = None,
        cidr_ipv6: str | None = None,
        source_group_id: str | None = None,
    ) -> dict[str, Any]:
        permission: dict[str, Any] = {
            "IpProtocol": protocol,
        }
        if protocol != "-1":
            permission["FromPort"] = from_port
            permission["ToPort"] = to_port
        if cidr:
            permission["IpRanges"] = [{"CidrIp": cidr}]
        if cidr_ipv6:
            permission["Ipv6Ranges"] = [{"CidrIpv6": cidr_ipv6}]
        if source_group_id:
            permission["UserIdGroupPairs"] = [{"GroupId": source_group_id}]
        return self.ec2.authorize_security_group_ingress(
            GroupId=group_id,
            IpPermissions=[permission],
        )

    def add_lightsail_firewall_rule(
        self,
        instance_name: str,
        protocol: str,
        from_port: int | None = None,
        to_port: int | None = None,
        cidr: str | None = None,
        cidr_ipv6: str | None = None,
    ) -> dict[str, Any]:
        return self.lightsail.open_instance_public_ports(
            instanceName=instance_name,
            portInfo=self._lightsail_port_info(protocol, from_port, to_port, cidr, cidr_ipv6),
        )

    @staticmethod
    def _lightsail_port_info(
        protocol: str,
        from_port: int | None,
        to_port: int | None,
        cidr: str | None,
        cidr_ipv6: str | None,
    ) -> dict[str, Any]:
        normalized = {"-1": "all", "58": "icmpv6"}.get(protocol.lower(), protocol.lower())
        if normalized not in {"tcp", "udp", "icmp", "icmpv6", "all"}:
            raise ValueError(f"Lightsail 不支持协议 {protocol}")
        port_info: dict[str, Any] = {"protocol": normalized}
        if normalized == "all":
            port_info["fromPort"] = 0
            port_info["toPort"] = 65535
        else:
            if from_port is None or to_port is None:
                raise ValueError("Lightsail 规则需要填写起始和结束端口")
            port_info["fromPort"] = from_port
            port_info["toPort"] = to_port
        if cidr:
            port_info["cidrs"] = [cidr]
        if cidr_ipv6:
            port_info["ipv6Cidrs"] = [cidr_ipv6]
        return port_info

    def remove_security_group_rule(
        self,
        group_id: str,
        protocol: str,
        from_port: int | None = None,
        to_port: int | None = None,
        cidr: str | None = None,
        cidr_ipv6: str | None = None,
        source_group_id: str | None = None,
    ) -> dict[str, Any]:
        permission: dict[str, Any] = {
            "IpProtocol": protocol,
        }
        if protocol != "-1":
            permission["FromPort"] = from_port
            permission["ToPort"] = to_port
        if cidr:
            permission["IpRanges"] = [{"CidrIp": cidr}]
        if cidr_ipv6:
            permission["Ipv6Ranges"] = [{"CidrIpv6": cidr_ipv6}]
        if source_group_id:
            permission["UserIdGroupPairs"] = [{"GroupId": source_group_id}]
        return self.ec2.revoke_security_group_ingress(
            GroupId=group_id,
            IpPermissions=[permission],
        )

    def remove_lightsail_firewall_rule(
        self,
        instance_name: str,
        protocol: str,
        from_port: int | None = None,
        to_port: int | None = None,
        cidr: str | None = None,
        cidr_ipv6: str | None = None,
    ) -> dict[str, Any]:
        return self.lightsail.close_instance_public_ports(
            instanceName=instance_name,
            portInfo=self._lightsail_port_info(protocol, from_port, to_port, cidr, cidr_ipv6),
        )
