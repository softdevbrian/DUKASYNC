import uuid
from decimal import Decimal

from django.core.management import call_command
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import Organization, User
from apps.catalog.models import BranchInventory, StockMovement
from apps.pos_sync.models import SaleTransaction, StockConflictIncident
from apps.pos_sync.services import (
    compute_vat_split,
    process_outbox_batch,
    resolve_stock_conflict,
)


class OutboxSyncAndInventoryTests(APITestCase):
    def setUp(self):
        call_command('seed_dukasync')
        self.org = Organization.objects.get(slug='kiambu-builders-hardware')
        self.manager = User.objects.get(email='manager@dukasync.example')

    def test_vat_split_and_idempotent_outbox_replay(self):
        net_16, vat_16 = compute_vat_split(Decimal('4500.00'), Decimal('16.00'))
        self.assertEqual(net_16, Decimal('3879.31'))
        self.assertEqual(vat_16, Decimal('620.69'))

        net_0, vat_0 = compute_vat_split(Decimal('18500.00'), Decimal('0.00'))
        self.assertEqual(net_0, Decimal('18500.00'))
        self.assertEqual(vat_0, Decimal('0.00'))

        inv_before = BranchInventory.objects.get(
            branch__code='MAIN-01', product__sku='SKU-001', organization=self.org
        ).quantity_on_hand

        tx_id = f'01950000-0000-7000-8000-{uuid.uuid4().hex[:12]}'
        payload = [
            {
                'client_tx_id': tx_id,
                'provisional_receipt_no': 'PROV-TEST-IDEMP',
                'cashier_name': 'Mercy Wanjiku',
                'customer_name': 'Test Contractor',
                'payment_method': 'CASH',
                'sync_origin': 'OFFLINE_OUTBOX_SYNC',
                'client_created_at': timezone.now().isoformat(),
                'items': [
                    {'sku': 'SKU-SOL-001', 'quantity': 1, 'expected_local_stock_before': 5},
                    {'sku': 'SKU-001', 'quantity': 2, 'expected_local_stock_before': inv_before},
                ],
            }
        ]

        first = process_outbox_batch(self.org, 'MAIN-01', 'POS-01', payload, actor_user=self.manager)
        self.assertEqual(first['batch_log'].newly_committed_count, 1)
        self.assertEqual(first['batch_log'].idempotent_skipped_count, 0)
        sale = first['sales'][0]
        self.assertEqual(sale.etims_status, SaleTransaction.EtimsStatus.ETIMS_SIGNED)
        self.assertTrue(sale.etims_signature_hash)
        # Only 2x SKU-001 (KSh 1,500) is Rate A 16%; SKU-SOL-001 (KSh 18,500) is Rate Z 0%
        self.assertEqual(sale.grand_total_ksh, Decimal('20000.00'))
        self.assertEqual(sale.total_vat_ksh, Decimal('206.90'))

        inv_after_first = BranchInventory.objects.get(
            branch__code='MAIN-01', product__sku='SKU-001', organization=self.org
        ).quantity_on_hand
        self.assertEqual(inv_after_first, inv_before - 2)

        # Replay identical payload — zero double deductions
        second = process_outbox_batch(self.org, 'MAIN-01', 'POS-01', payload, actor_user=self.manager)
        self.assertEqual(second['batch_log'].newly_committed_count, 0)
        self.assertEqual(second['batch_log'].idempotent_skipped_count, 1)
        inv_after_second = BranchInventory.objects.get(
            branch__code='MAIN-01', product__sku='SKU-001', organization=self.org
        ).quantity_on_hand
        self.assertEqual(inv_after_second, inv_after_first)

    def test_dual_terminal_oversell_and_yard_adjust_reconciliation(self):
        now = timezone.now().isoformat()
        # SKU-ELC-001 starts at 3 PCS on MAIN-01; POS-01 & POS-MOB-01 each sell 2 offline.
        res_1 = process_outbox_batch(
            self.org,
            'MAIN-01',
            'POS-01',
            [
                {
                    'client_tx_id': f'tx-1-{uuid.uuid4()}',
                    'provisional_receipt_no': 'PROV-OVS-01',
                    'payment_method': 'CASH',
                    'sync_origin': 'OFFLINE_OUTBOX_SYNC',
                    'client_created_at': now,
                    'items': [{'sku': 'SKU-ELC-001', 'quantity': 2, 'expected_local_stock_before': 3}],
                }
            ],
            actor_user=self.manager,
        )
        self.assertEqual(len(res_1['conflicts']), 0)

        res_2 = process_outbox_batch(
            self.org,
            'MAIN-01',
            'POS-MOB-01',
            [
                {
                    'client_tx_id': f'tx-2-{uuid.uuid4()}',
                    'provisional_receipt_no': 'PROV-OVS-02',
                    'payment_method': 'MPESA_OFFLINE_TILL',
                    'mpesa_receipt_code': 'SJK7TEST01',
                    'sync_origin': 'OFFLINE_OUTBOX_SYNC',
                    'client_created_at': now,
                    'items': [{'sku': 'SKU-ELC-001', 'quantity': 2, 'expected_local_stock_before': 3}],
                }
            ],
            actor_user=self.manager,
        )
        self.assertEqual(len(res_2['conflicts']), 1)
        incident = res_2['conflicts'][0]
        self.assertEqual(incident.status, StockConflictIncident.ConflictStatus.OPEN_CONFLICT)
        self.assertEqual(incident.resulting_negative_stock, -1)

        resolved = resolve_stock_conflict(
            self.org,
            incident.id,
            StockConflictIncident.ConflictStatus.RESOLVED_YARD_ADJUST,
            notes='Recount verified 1 extra coil on Rack B.',
            actor_user=self.manager,
        )
        self.assertEqual(resolved.status, StockConflictIncident.ConflictStatus.RESOLVED_YARD_ADJUST)
        inv = BranchInventory.objects.get(
            branch__code='MAIN-01', product__sku='SKU-ELC-001', organization=self.org
        )
        self.assertEqual(inv.quantity_on_hand, 0)
        self.assertTrue(
            StockMovement.objects.filter(
                organization=self.org,
                movement_type=StockMovement.MovementType.CONFLICT_RECONCILE,
                reference_code=incident.incident_code,
                quantity_delta=1,
            ).exists()
        )

    def test_double_entry_branch_to_van_transfer_and_guardrails(self):
        self.client.force_authenticate(user=self.manager)

        # Reject same branch
        same_res = self.client.post(
            '/api/v1/procurement/transfers/',
            {
                'source_branch_code': 'MAIN-01',
                'destination_branch_code': 'MAIN-01',
                'items': [{'sku': 'SKU-001', 'quantity': 1}],
            },
            format='json',
        )
        self.assertEqual(same_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Reject insufficient stock
        over_res = self.client.post(
            '/api/v1/procurement/transfers/',
            {
                'source_branch_code': 'MAIN-01',
                'destination_branch_code': 'VAN-KBZ419T',
                'items': [{'sku': 'SKU-001', 'quantity': 999}],
            },
            format='json',
        )
        self.assertEqual(over_res.status_code, status.HTTP_400_BAD_REQUEST)

        # Happy path paired double-entry
        ok_res = self.client.post(
            '/api/v1/procurement/transfers/',
            {
                'source_branch_code': 'MAIN-01',
                'destination_branch_code': 'VAN-KBZ419T',
                'notes': 'Automated test van load-out',
                'items': [{'sku': 'SKU-001', 'quantity': 3}],
            },
            format='json',
        )
        self.assertEqual(ok_res.status_code, status.HTTP_201_CREATED)
        ref = ok_res.data['reference_code']
        movs = StockMovement.objects.filter(organization=self.org, reference_code=ref)
        self.assertEqual(movs.count(), 2)
        self.assertEqual(sum(m.quantity_delta for m in movs), 0)
