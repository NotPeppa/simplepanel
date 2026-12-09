from datetime import datetime, timezone
import unittest
from unittest.mock import Mock, patch

from fastapi import BackgroundTasks, HTTPException

from app.api.instances import get_instances, post_sync_instances
from app.schemas.common import format_utc_iso
from app.services.sync import _sync_aws_account


class AwsSyncScopeTests(unittest.TestCase):
    def setUp(self):
        self.account = Mock(credentials_json="{}")
        self.session = Mock()

    def test_ec2_sync_does_not_read_or_reconcile_lightsail(self):
        with patch("app.services.sync.AwsProvider") as provider_class, patch(
            "app.services.sync._reconcile_region", return_value=0
        ) as reconcile:
            provider = provider_class.return_value
            provider.list_regions.return_value = [{"id": "us-east-2"}]
            provider.list_ec2_instances.return_value = []

            result = _sync_aws_account(self.session, self.account, 1, "ec2")

            self.assertFalse(result["enum_failed"])
            provider.list_lightsail_regions.assert_not_called()
            provider.list_lightsail_instances.assert_not_called()
            self.assertEqual([call.args[3] for call in reconcile.call_args_list], ["ec2"])

    def test_lightsail_sync_does_not_read_or_reconcile_ec2(self):
        with patch("app.services.sync.AwsProvider") as provider_class, patch(
            "app.services.sync._reconcile_region", return_value=0
        ) as reconcile:
            provider = provider_class.return_value
            provider.list_lightsail_regions.return_value = [{"id": "us-east-2"}]
            provider.list_lightsail_instances.return_value = []

            result = _sync_aws_account(self.session, self.account, 1, "lightsail")

            self.assertFalse(result["enum_failed"])
            provider.list_regions.assert_not_called()
            provider.list_ec2_instances.assert_not_called()
            self.assertEqual([call.args[3] for call in reconcile.call_args_list], ["lightsail"])

    def test_specified_regions_skip_region_enumeration_and_only_reconcile_target(self):
        with patch("app.services.sync.AwsProvider") as provider_class, patch(
            "app.services.sync._reconcile_region", return_value=0
        ) as reconcile:
            provider = provider_class.return_value
            provider.list_ec2_instances.return_value = []
            provider.list_lightsail_instances.return_value = []

            result = _sync_aws_account(
                self.session, self.account, 1, "all", regions=["ap-northeast-1", "ap-northeast-1"]
            )

            self.assertFalse(result["enum_failed"])
            self.assertEqual(result["requested_regions"], ["ap-northeast-1"])
            self.assertEqual(result["regions_ok"], ["ap-northeast-1"])
            provider.list_regions.assert_not_called()
            provider.list_lightsail_regions.assert_not_called()
            provider_class.assert_called_once_with("{}", "ap-northeast-1")
            self.assertEqual(
                [(call.args[3], call.args[4]) for call in reconcile.call_args_list],
                [("ec2", "ap-northeast-1"), ("lightsail", "ap-northeast-1")],
            )

    def test_specified_non_lightsail_region_with_all_scope_skips_lightsail_cleanly(self):
        with patch("app.services.sync.AwsProvider") as provider_class, patch(
            "app.services.sync._reconcile_region", return_value=0
        ) as reconcile:
            provider = provider_class.return_value
            provider.list_ec2_instances.return_value = []

            result = _sync_aws_account(self.session, self.account, 1, "all", regions=["ap-northeast-3"])

            self.assertFalse(result["enum_failed"])
            self.assertEqual(result["errors"], [])
            provider.list_lightsail_instances.assert_not_called()
            self.assertEqual([(call.args[3], call.args[4]) for call in reconcile.call_args_list], [("ec2", "ap-northeast-3")])

    def test_api_passes_scope_to_job_and_runner(self):
        account = Mock(id=3, provider="aws", name="test")
        background_tasks = BackgroundTasks()
        with patch("app.api.instances.get_account", return_value=account), patch(
            "app.api.instances.find_active_sync_job", return_value=None
        ), patch("app.api.instances.create_job", return_value=Mock(id=42)) as create_job:
            response = post_sync_instances(
                background_tasks=background_tasks,
                account_id=3,
                resource_type="lightsail",
                session=self.session,
            )

        self.assertEqual(response["data"]["jobs"], [{"account_id": 3, "job_id": 42}])
        self.assertEqual(create_job.call_args.kwargs["request_payload"]["resource_type"], "lightsail")
        self.assertEqual(background_tasks.tasks[0].args, (3, 42, "lightsail"))

    def test_api_passes_specified_regions_and_validates_constraints(self):
        account = Mock(id=5, provider="aws", name="aws-tokyo")
        background_tasks = BackgroundTasks()
        with patch("app.api.instances.get_account", return_value=account), patch(
            "app.api.instances.find_active_sync_job", return_value=None
        ), patch("app.api.instances.create_job", return_value=Mock(id=99)) as create_job:
            response = post_sync_instances(
                background_tasks=background_tasks,
                account_id=5,
                resource_type="ec2",
                regions=["ap-northeast-1", "ap-east-1"],
                session=self.session,
            )

        self.assertEqual(response["data"]["jobs"], [{"account_id": 5, "job_id": 99}])
        self.assertEqual(
            create_job.call_args.kwargs["request_payload"],
            {"account_id": 5, "resource_type": "ec2", "regions": ["ap-northeast-1", "ap-east-1"]},
        )
        self.assertEqual(background_tasks.tasks[0].args, (5, 99, "ec2", ["ap-northeast-1", "ap-east-1"]))

        # Lightsail unsupported region should raise 400
        with patch("app.api.instances.get_account", return_value=account):
            with self.assertRaises(HTTPException) as err:
                post_sync_instances(
                    background_tasks=BackgroundTasks(),
                    account_id=5,
                    resource_type="lightsail",
                    regions=["ap-northeast-3"],
                    session=self.session,
                )
            self.assertEqual(err.exception.status_code, 400)

        # DO account with regions should raise 400
        do_account = Mock(id=6, provider="do", name="do-main")
        with patch("app.api.instances.get_account", return_value=do_account):
            with self.assertRaises(HTTPException) as err_do:
                post_sync_instances(
                    background_tasks=BackgroundTasks(),
                    account_id=6,
                    regions=["sgp1"],
                    session=self.session,
                )
            self.assertEqual(err_do.exception.status_code, 400)

    def test_utc_timestamp_serialization_includes_z_suffix(self):
        naive_dt = datetime(2026, 12, 9, 8, 53, 47, 123456)
        aware_dt = datetime(2026, 12, 9, 8, 53, 47, tzinfo=timezone.utc)
        self.assertEqual(format_utc_iso(naive_dt), "2026-12-09T08:53:47.123456Z")
        self.assertEqual(format_utc_iso(aware_dt), "2026-12-09T08:53:47Z")
        self.assertIsNone(format_utc_iso(None))

        fake_instance = Mock(
            id=1,
            provider="aws",
            resource_type="ec2",
            external_id="i-123",
            name="node-1",
            region="ap-northeast-1",
            status="running",
            public_ipv4="1.2.3.4",
            public_ipv6="",
            ipv6_enabled=False,
            account_id=1,
            metadata_json="{}",
            updated_at=naive_dt,
        )
        with patch("app.api.instances.list_instances", return_value=[fake_instance]):
            resp = get_instances(session=self.session)
        self.assertEqual(resp["data"][0]["updated_at"], "2026-12-09T08:53:47.123456Z")


if __name__ == "__main__":
    unittest.main()
