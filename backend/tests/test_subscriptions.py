import importlib.util
import json
import sys
import types
import unittest
from pathlib import Path
from unittest.mock import patch


class FakeTable:
    def __init__(self):
        self.items = {}

    def update_item(self, Key, UpdateExpression, ExpressionAttributeValues):
        item = self.items.setdefault(Key['email'], {'email': Key['email']})
        values = ExpressionAttributeValues
        if ':source' in values:
            item.setdefault('consentAt', values[':now'])
            item['source'] = values[':source']
            item['active'] = values[':true']
            item.setdefault('unsubscribeToken', values[':token'])
        else:
            item['active'] = values[':false']
            item['unsubscribedAt'] = values[':now']

    def scan(self, **kwargs):
        predicate = kwargs['FilterExpression']
        return {'Items': [item for item in self.items.values() if item.get(predicate[0]) == predicate[1]]}


class FakeAttr:
    def __init__(self, name):
        self.name = name

    def eq(self, value):
        return self.name, value


class FakeClientError(Exception):
    pass


class SubscriptionTests(unittest.TestCase):
    def setUp(self):
        self.table = FakeTable()
        fake_boto3 = types.ModuleType('boto3')
        fake_boto3.resource = lambda service: types.SimpleNamespace(Table=lambda name: self.table)
        conditions = types.ModuleType('boto3.dynamodb.conditions')
        conditions.Attr = FakeAttr
        boto3_dynamodb = types.ModuleType('boto3.dynamodb')
        boto3_dynamodb.conditions = conditions
        botocore = types.ModuleType('botocore')
        exceptions = types.ModuleType('botocore.exceptions')
        exceptions.ClientError = FakeClientError
        botocore.exceptions = exceptions
        self.patches = [
            patch.dict(sys.modules, {'boto3': fake_boto3, 'boto3.dynamodb': boto3_dynamodb,
                                     'boto3.dynamodb.conditions': conditions, 'botocore': botocore,
                                     'botocore.exceptions': exceptions}),
            patch.dict('os.environ', {'SUBSCRIPTIONS_TABLE': 'subscriptions-test'}),
        ]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)
        path = Path(__file__).resolve().parents[1] / 'functions' / 'subscriptions' / 'app.py'
        spec = importlib.util.spec_from_file_location('subscriptions_app_under_test', path)
        self.app = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.app)
        self.app.TABLE = self.table

    def test_opt_in_persists_active_email_and_unsubscribe_token(self):
        result = self.app.handler({'httpMethod': 'POST', 'resource': '/subscriptions', 'body': json.dumps({'email': 'Person@example.com', 'consent': True})}, None)
        self.assertEqual(result['statusCode'], 201)
        record = self.table.items['person@example.com']
        self.assertTrue(record['active'])
        self.assertTrue(record['unsubscribeToken'])

    def test_unsubscribe_confirmation_deactivates_opt_in(self):
        self.app.handler({'httpMethod': 'POST', 'resource': '/subscriptions', 'body': json.dumps({'email': 'person@example.com', 'consent': True})}, None)
        token = self.table.items['person@example.com']['unsubscribeToken']
        result = self.app.handler({'httpMethod': 'POST', 'resource': '/subscriptions/unsubscribe', 'body': json.dumps({'token': token})}, None)
        self.assertEqual(result['statusCode'], 200)
        self.assertFalse(self.table.items['person@example.com']['active'])

    def test_rejects_missing_opt_in_consent(self):
        result = self.app.handler({'httpMethod': 'POST', 'resource': '/subscriptions', 'body': json.dumps({'email': 'person@example.com', 'consent': False})}, None)
        self.assertEqual(result['statusCode'], 400)
        self.assertEqual(self.table.items, {})


if __name__ == '__main__':
    unittest.main()
