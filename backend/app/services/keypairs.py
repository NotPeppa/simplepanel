import json
import re

from botocore.exceptions import ClientError
from cryptography.exceptions import UnsupportedAlgorithm
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ed25519, rsa
from fastapi import HTTPException
from sqlmodel import Session

from app.providers.aws.client import AwsProvider
from app.services.accounts import get_account
from app.services.metadata import invalidate_instance_options_cache


def create_key_pair(session: Session, account_id: int, region: str, name: str, resource_type: str = "ec2") -> dict[str, str]:
    account = get_account(session, account_id)
    if not account:
        raise HTTPException(status_code=404, detail="account not found")
    if account.provider != "aws":
        raise HTTPException(status_code=400, detail="provider must be aws")

    creds = json.loads(account.credentials_json or "{}")
    if not creds.get("access_key_id") or not creds.get("secret_access_key"):
        raise HTTPException(status_code=400, detail="aws credentials missing")

    client = AwsProvider(account.credentials_json, region)
    try:
        if resource_type == "lightsail":
            result = client.create_lightsail_key_pair(name)
        else:
            result = client.create_key_pair(name)
        invalidate_instance_options_cache(session, account_id, resource_type, region)
        return result
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code in {"AccessDenied", "AccessDeniedException", "UnauthorizedOperation"}:
            action = "lightsail:CreateKeyPair" if resource_type == "lightsail" else "ec2:CreateKeyPair"
            raise HTTPException(status_code=403, detail=f"AWS 账号缺少 {action} 权限，请为该 IAM 用户授权后重试") from exc
        message = exc.response.get("Error", {}).get("Message") or code or "AWS 创建密钥对失败"
        raise HTTPException(status_code=400, detail=f"AWS 创建密钥对失败：{message}") from exc


def _public_key_from_upload(key_material: str, resource_type: str) -> bytes:
    material = key_material.strip().encode("utf-8")
    if not material:
        raise HTTPException(status_code=400, detail="密钥文件为空")
    try:
        if material.startswith((b"ssh-rsa ", b"ssh-ed25519 ")):
            key = serialization.load_ssh_public_key(material)
        elif material.startswith(b"-----BEGIN OPENSSH PRIVATE KEY-----"):
            key = serialization.load_ssh_private_key(material, password=None).public_key()
        elif b"PRIVATE KEY-----" in material.splitlines()[0]:
            key = serialization.load_pem_private_key(material, password=None).public_key()
        elif b"PUBLIC KEY-----" in material.splitlines()[0]:
            key = serialization.load_pem_public_key(material)
        else:
            raise ValueError("unsupported key format")
    except (ValueError, TypeError, UnsupportedAlgorithm) as exc:
        raise HTTPException(status_code=400, detail="密钥格式无效或私钥已加密；请上传未加密的 PEM 私钥或 OpenSSH 公钥") from exc

    if resource_type == "lightsail" and not isinstance(key, rsa.RSAPublicKey):
        raise HTTPException(status_code=400, detail="Lightsail 仅支持导入 RSA 公钥")
    if not isinstance(key, (rsa.RSAPublicKey, ed25519.Ed25519PublicKey)):
        raise HTTPException(status_code=400, detail="仅支持 RSA 或 ED25519 SSH 密钥")
    if isinstance(key, rsa.RSAPublicKey) and key.key_size < 2048:
        raise HTTPException(status_code=400, detail="RSA 密钥至少需要 2048 位")
    return key.public_bytes(serialization.Encoding.OpenSSH, serialization.PublicFormat.OpenSSH)


def import_key_pair(
    session: Session,
    account_id: int,
    region: str,
    name: str,
    resource_type: str,
    key_material: str,
) -> dict[str, str]:
    account = get_account(session, account_id)
    if not account:
        raise HTTPException(status_code=404, detail="account not found")
    if account.provider != "aws":
        raise HTTPException(status_code=400, detail="provider must be aws")
    if resource_type == "lightsail" and not re.fullmatch(r"[A-Za-z0-9_](?:[A-Za-z0-9_-]*[A-Za-z0-9_])?", name):
        raise HTTPException(status_code=400, detail="Lightsail 密钥对名称需由字母、数字、下划线或连字符组成，且不能以连字符开头或结尾")

    public_key = _public_key_from_upload(key_material, resource_type)
    client = AwsProvider(account.credentials_json, region)
    try:
        if resource_type == "lightsail":
            result = client.import_lightsail_key_pair(name, public_key.decode("ascii"))
        else:
            result = client.import_key_pair(name, public_key)
        invalidate_instance_options_cache(session, account_id, resource_type, region)
        return result
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code in {"AccessDenied", "AccessDeniedException", "UnauthorizedOperation"}:
            action = "lightsail:ImportKeyPair" if resource_type == "lightsail" else "ec2:ImportKeyPair"
            raise HTTPException(status_code=403, detail=f"AWS 账号缺少 {action} 权限，请为该 IAM 用户授权后重试") from exc
        if code in {"InvalidKeyPair.Duplicate", "InvalidInputException"} and "exist" in exc.response.get("Error", {}).get("Message", "").lower():
            raise HTTPException(status_code=409, detail="该区域已存在同名密钥对，请选择已有密钥或换一个名称") from exc
        message = exc.response.get("Error", {}).get("Message") or code or "AWS 导入密钥对失败"
        raise HTTPException(status_code=400, detail=f"AWS 导入密钥对失败：{message}") from exc
