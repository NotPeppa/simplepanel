import unittest
from unittest.mock import Mock, patch

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ed25519, rsa
from fastapi import HTTPException

from app.services.keypairs import _public_key_from_upload, import_key_pair


class KeyPairImportTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        cls.pem = private_key.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.TraditionalOpenSSL,
            serialization.NoEncryption(),
        ).decode()
        cls.public_key = private_key.public_key().public_bytes(
            serialization.Encoding.OpenSSH,
            serialization.PublicFormat.OpenSSH,
        )

    def test_pem_and_public_file_produce_same_public_key(self):
        self.assertEqual(_public_key_from_upload(self.pem, "ec2"), self.public_key)
        self.assertEqual(
            _public_key_from_upload(self.public_key.decode() + " comment", "ec2"),
            self.public_key,
        )

    def test_lightsail_rejects_ed25519_and_empty_file(self):
        ed25519_public = ed25519.Ed25519PrivateKey.generate().public_key().public_bytes(
            serialization.Encoding.OpenSSH,
            serialization.PublicFormat.OpenSSH,
        )
        with self.assertRaises(HTTPException) as error:
            _public_key_from_upload(ed25519_public.decode(), "lightsail")
        self.assertEqual(error.exception.status_code, 400)
        with self.assertRaises(HTTPException) as error:
            _public_key_from_upload(" ", "ec2")
        self.assertEqual(error.exception.status_code, 400)

    def test_import_sends_only_public_key_to_aws(self):
        account = Mock(provider="aws", credentials_json="{}")
        with patch("app.services.keypairs.invalidate_instance_options_cache"), patch("app.services.keypairs.get_account", return_value=account), patch(
            "app.services.keypairs.AwsProvider"
        ) as provider_class:
            provider = provider_class.return_value
            provider.import_key_pair.return_value = {"key_name": "uploaded"}
            provider.import_lightsail_key_pair.return_value = {"key_name": "uploaded"}

            import_key_pair(Mock(), 1, "us-east-2", "uploaded", "ec2", self.pem)
            self.assertEqual(provider.import_key_pair.call_args.args[1], self.public_key)

            import_key_pair(Mock(), 1, "us-east-2", "uploaded", "lightsail", self.pem)
            self.assertEqual(provider.import_lightsail_key_pair.call_args.args[1], self.public_key.decode())


if __name__ == "__main__":
    unittest.main()
