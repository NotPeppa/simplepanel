import unittest
from unittest.mock import patch

from sqlalchemy.pool import StaticPool
from botocore.exceptions import ClientError
from fastapi import HTTPException
from sqlmodel import SQLModel, Session, create_engine

from app.models.entities import CloudAccount
from app.services.keypairs import create_key_pair
from app.services.metadata import get_instance_options, invalidate_instance_options_cache


class InstanceOptionsCacheTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        SQLModel.metadata.create_all(self.engine)
        self.session = Session(self.engine)
        self.account = CloudAccount(
            name="test", provider="aws",
            credentials_json='{"access_key_id":"test","secret_access_key":"test"}',
        )
        self.session.add(self.account)
        self.session.commit()
        self.session.refresh(self.account)

    def tearDown(self):
        self.session.close()
        self.engine.dispose()

    def test_cached_options_survive_new_session_and_refresh_on_request(self):
        with patch("app.services.metadata.AwsProvider") as provider_class:
            provider = provider_class.return_value
            provider.list_regions.return_value = [{"id": "us-east-2", "name": "us-east-2"}]
            provider.list_ec2_images.return_value = [{"id": "ami-1", "name": "test"}]
            provider.list_ec2_instance_types.return_value = [{"id": "t3.micro", "name": "t3.micro"}]
            provider.list_key_pairs.return_value = [{"id": "key-1", "name": "key-1"}]
            params = dict(account_id=self.account.id, resource_type="ec2", region="us-east-2")

            first = get_instance_options(self.session, **params)
            with Session(self.engine) as second_session:
                second = get_instance_options(second_session, **params)
                self.assertEqual(second, first)
                provider.list_ec2_instance_types.assert_called_once()

                get_instance_options(second_session, **params, refresh=True)
                self.assertEqual(provider.list_ec2_instance_types.call_count, 2)

                invalidate_instance_options_cache(second_session, self.account.id, "ec2", "us-east-2")
                get_instance_options(second_session, **params)
                self.assertEqual(provider.list_ec2_instance_types.call_count, 3)

    def test_regions_only_skips_expensive_options(self):
        with patch("app.services.metadata.AwsProvider") as provider_class:
            provider = provider_class.return_value
            provider.list_regions.return_value = [{"id": "us-east-2", "name": "us-east-2"}]
            result = get_instance_options(self.session, self.account.id, resource_type="ec2")
            self.assertEqual(result["regions"], provider.list_regions.return_value)
            self.assertEqual(result["sizes"], [])
            provider.list_ec2_instance_types.assert_not_called()

    def test_creating_key_pair_invalidates_matching_options(self):
        with patch("app.services.metadata.AwsProvider") as options_provider_class, patch(
            "app.services.keypairs.AwsProvider"
        ) as keypair_provider_class:
            options_provider = options_provider_class.return_value
            options_provider.list_regions.return_value = [{"id": "us-east-2", "name": "us-east-2"}]
            options_provider.list_ec2_images.return_value = []
            options_provider.list_ec2_instance_types.return_value = []
            options_provider.list_key_pairs.return_value = []
            params = dict(account_id=self.account.id, resource_type="ec2", region="us-east-2")
            get_instance_options(self.session, **params)
            keypair_provider_class.return_value.create_key_pair.return_value = {
                "key_name": "new-key", "private_key_pem": "pem"
            }

            create_key_pair(self.session, self.account.id, "us-east-2", "new-key", "ec2")
            get_instance_options(self.session, **params)
            self.assertEqual(options_provider.list_key_pairs.call_count, 2)

    def test_lightsail_regions_use_selected_endpoint_only(self):
        with patch("app.services.metadata.AwsProvider") as provider_class:
            provider = provider_class.return_value
            result = get_instance_options(self.session, self.account.id, resource_type="lightsail")
            self.assertIn("ap-southeast-1", [item["id"] for item in result["regions"]])
            self.assertNotIn("ap-northeast-3", [item["id"] for item in result["regions"]])
            provider_class.assert_not_called()

            with self.assertRaises(HTTPException) as error:
                get_instance_options(
                    self.session, self.account.id, resource_type="lightsail", region="ap-northeast-3"
                )
            self.assertEqual(error.exception.status_code, 400)
            provider_class.assert_not_called()

            provider.list_lightsail_regions.return_value = [{
                "id": "ap-southeast-1", "name": "ap-southeast-1",
                "availability_zones": [{"id": "ap-southeast-1a", "name": "ap-southeast-1a"}],
            }]
            provider.list_lightsail_blueprints.return_value = []
            provider.list_lightsail_bundles.return_value = []
            provider.list_lightsail_key_pairs.return_value = []
            selected = get_instance_options(
                self.session, self.account.id, resource_type="lightsail", region="ap-southeast-1"
            )
            provider_class.assert_called_once_with(self.account.credentials_json, "ap-southeast-1")
            self.assertEqual(selected["availability_zones"][0]["id"], "ap-southeast-1a")

    def test_lightsail_access_denied_keeps_aws_reason(self):
        with patch("app.services.metadata.AwsProvider") as provider_class:
            provider_class.return_value.list_lightsail_regions.side_effect = ClientError(
                {"Error": {"Code": "AccessDeniedException", "Message": "policy denies this region"}},
                "GetRegions",
            )
            with self.assertRaises(HTTPException) as error:
                get_instance_options(
                    self.session, self.account.id, resource_type="lightsail", region="ap-southeast-1"
                )
            self.assertEqual(error.exception.status_code, 403)
            self.assertIn("policy denies this region", error.exception.detail)
            self.assertIn("ap-southeast-1", error.exception.detail)


if __name__ == "__main__":
    unittest.main()
