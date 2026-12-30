import hashlib
import hmac
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import Organization, User
from apps.catalog.models import BranchInventory, Category, Product, StockMovement
from apps.core.models import Branch, PosTerminal
from apps.pos_sync.models import (
    SaleLineItem,
    SaleTransaction,
    StockConflictIncident,
    SyncBatchLog,
)
from apps.procurement.models import GoodsReceivedNote, GrnLineItem, Supplier


def _compute_vat_split(gross_total: Decimal, tax_rate_percent: Decimal) -> tuple[Decimal, Decimal]:
    """Extract net and VAT components from tax-inclusive Kenyan retail pricing."""
    if tax_rate_percent <= Decimal('0.00'):
        return gross_total, Decimal('0.00')
    divisor = Decimal('1.00') + (tax_rate_percent / Decimal('100.00'))
    net = (gross_total / divisor).quantize(Decimal('0.01'))
    vat = (gross_total - net).quantize(Decimal('0.01'))
    return net, vat


def _demo_etims_signature(cu_serial: str, cu_invoice_no: str, grand_total: Decimal) -> str:
    """Compute a deterministic HMAC-SHA256 demo signature formatted as 4x4 hex blocks."""
    secret = settings.ETIMS_SIM_HMAC_SECRET.encode('utf-8')
    message = f'{cu_serial}|{cu_invoice_no}|{grand_total:.2f}'.encode('utf-8')
    digest = hmac.new(secret, message, hashlib.sha256).hexdigest().upper()
    return f'{digest[0:4]}-{digest[4:8]}-{digest[8:12]}-{digest[12:16]}'


class Command(BaseCommand):
    help = (
        'Idempotently seeds the Kiambu Builders Hardware & Field Van KBZ 419T '
        'demo organization without touching any real tenant workspaces.'
    )

    def handle(self, *args, **options):
        now = timezone.now()

        with transaction.atomic():
            # 0. Demo Organization
            demo_org, _ = Organization.objects.update_or_create(
                slug='kiambu-builders-hardware',
                defaults={
                    'name': 'Kiambu Builders Hardware',
                    'kra_pin': 'P051900202K',
                    'is_demo': True,
                    'is_active': True,
                },
            )

            # Reset ONLY transactional tables belonging to demo_org so real tenants stay isolated.
            StockConflictIncident.objects.filter(organization=demo_org).delete()
            SyncBatchLog.objects.filter(organization=demo_org).delete()
            SaleLineItem.objects.filter(sale__organization=demo_org).delete()
            SaleTransaction.objects.filter(organization=demo_org).delete()
            GrnLineItem.objects.filter(grn__organization=demo_org).delete()
            GoodsReceivedNote.objects.filter(organization=demo_org).delete()
            StockMovement.objects.filter(organization=demo_org).delete()
            BranchInventory.objects.filter(organization=demo_org).delete()

            # 1. Branches
            main_branch, _ = Branch.objects.update_or_create(
                organization=demo_org,
                code='MAIN-01',
                defaults={
                    'name': 'Kiambu Main Depot',
                    'branch_type': Branch.BranchType.RETAIL_DEPOT,
                    'kra_pin': 'P051900202K',
                    'etims_cu_serial': 'KRA-OSCU-238917',
                    'mpesa_till_number': '851200',
                    'location_description': 'Kiambu Town Main Hardware Yard',
                    'phone_contact': '+254712000101',
                    'is_active': True,
                },
            )
            van_branch, _ = Branch.objects.update_or_create(
                organization=demo_org,
                code='VAN-KBZ419T',
                defaults={
                    'name': 'Field Van KBZ 419T',
                    'branch_type': Branch.BranchType.MOBILE_VAN,
                    'kra_pin': 'P051900202K',
                    'etims_cu_serial': 'KRA-OSCU-VAN-419',
                    'mpesa_till_number': '800100',
                    'location_description': 'Kiambu West -> Ruaka -> Gatundu Route',
                    'phone_contact': '+254712000104',
                    'is_active': True,
                },
            )

            # 2. All 5 Demo Personas (with RBAC branch scoping)
            user_specs = [
                ('owner@dukasync.example', 'Samuel Kariuki', '+254712000101', User.Role.OWNER, 'QaOwner2026!', '1001', []),
                ('manager@dukasync.example', 'Grace Mwangi', '+254712000102', User.Role.STORE_MANAGER, 'QaManager2026!', '2002', []),
                ('cashier@dukasync.example', 'Mercy Wanjiku', '+254712000103', User.Role.CASHIER, 'QaCashier2026!', '3003', [main_branch]),
                ('van@dukasync.example', 'Peter Njoroge', '+254712000104', User.Role.VAN_SALES, 'QaVan2026!', '4004', [van_branch]),
                ('accountant@dukasync.example', 'David Ochieng', '+254712220104', User.Role.ACCOUNTANT, 'QaAcct2026!', '5005', []),
            ]
            users = {}
            for email, full_name, phone, role, raw_pw, raw_pin, assigned in user_specs:
                user, _ = User.objects.update_or_create(
                    email=email,
                    defaults={
                        'full_name': full_name,
                        'phone': phone,
                        'organization': demo_org,
                        'role': role,
                        'is_email_verified': True,
                        'is_active': True,
                    },
                )
                user.set_password(raw_pw)
                user.set_offline_pin(raw_pin)
                user.save()
                user.assigned_branches.set(assigned)
                users[role] = user

            # 3. POS Terminals
            pos_1, _ = PosTerminal.objects.update_or_create(
                organization=demo_org,
                terminal_code='POS-01',
                defaults={
                    'name': 'Kiambu Counter 1 Web Register',
                    'branch': main_branch,
                    'device_platform': PosTerminal.DevicePlatform.WEB_REGISTER,
                    'operator_name': 'Mercy Wanjiku',
                    'last_heartbeat_at': now,
                    'is_online': True,
                    'pending_outbox_count': 0,
                },
            )
            pos_mob, _ = PosTerminal.objects.update_or_create(
                organization=demo_org,
                terminal_code='POS-MOB-01',
                defaults={
                    'name': 'Kiambu Yard Tablet',
                    'branch': main_branch,
                    'device_platform': PosTerminal.DevicePlatform.FLUTTER_TABLET,
                    'operator_name': 'Grace Mwangi',
                    'last_heartbeat_at': now - timedelta(minutes=4),
                    'is_online': True,
                    'pending_outbox_count': 0,
                },
            )
            PosTerminal.objects.update_or_create(
                organization=demo_org,
                terminal_code='POS-VAN-03',
                defaults={
                    'name': 'Field Van KBZ 419T Handheld',
                    'branch': van_branch,
                    'device_platform': PosTerminal.DevicePlatform.FLUTTER_VAN_HANDHELD,
                    'operator_name': 'Peter Njoroge',
                    'last_heartbeat_at': now - timedelta(minutes=12),
                    'is_online': True,
                    'pending_outbox_count': 0,
                },
            )

            # 4. Categories
            cat_specs = [
                ('CEMENT', 'Cement & Masonry', '#F59E0B', 1),
                ('PAINT', 'Paints & Coatings', '#2563EB', 2),
                ('ELECTRICAL', 'Electrical & Solar', '#16A34A', 3),
                ('PLUMBING', 'Plumbing & PPR', '#0284C7', 4),
                ('STEEL', 'Steel & Timber', '#DC2626', 5),
            ]
            categories = {}
            for code, name, accent_hex, order in cat_specs:
                cat, _ = Category.objects.update_or_create(
                    organization=demo_org,
                    code=code,
                    defaults={
                        'name': name,
                        'accent_hex': accent_hex,
                        'display_order': order,
                    },
                )
                categories[code] = cat

            # 5. Products (7 SKUs incl. Rate Z 0% Solar Battery)
            sku_specs = [
                ('SKU-001', '6160001000011', 'Portland Cement 32.5R 50KG', 'CEMENT', 'BAG', 'A', Decimal('16.00'), Decimal('650.00'), Decimal('750.00'), 10, 48, 6),
                ('SKU-002', '6160001000028', 'Interior Emulsion Paint 4L White', 'PAINT', 'TIN', 'A', Decimal('16.00'), Decimal('1220.00'), Decimal('1500.00'), 10, 22, 4),
                ('SKU-003', '6160001000035', 'Twin & Earth Copper Cable 2.5mm (90m)', 'ELECTRICAL', 'ROLL', 'A', Decimal('16.00'), Decimal('7900.00'), Decimal('9200.00'), 10, 8, 0),
                ('SKU-004', '6160001000042', 'PPR Hot/Cold Pipe 20mm (4m)', 'PLUMBING', 'PC', 'A', Decimal('16.00'), Decimal('280.00'), Decimal('380.00'), 10, 58, 0),
                ('SKU-005', '6160001000059', 'Deformed Steel Bar Y12 (12m)', 'STEEL', 'BAR', 'A', Decimal('16.00'), Decimal('1140.00'), Decimal('1350.00'), 10, 35, 0),
                ('SKU-ELC-001', '6160001000066', 'East African Cables 2.5mm Twin & Earth (90m)', 'ELECTRICAL', 'PCS', 'A', Decimal('16.00'), Decimal('7800.00'), Decimal('9200.00'), 5, 3, 0),
                ('SKU-SOL-001', '6160001000073', 'Chloride Exide 100Ah Deep Cycle Solar Battery', 'ELECTRICAL', 'PC', 'Z', Decimal('0.00'), Decimal('15200.00'), Decimal('18500.00'), 3, 5, 0),
            ]
            products = {}
            for sku, barcode, name, cat_code, uom, tax_cat, tax_rate, cost, retail, reorder, main_qty, van_qty in sku_specs:
                product, _ = Product.objects.update_or_create(
                    organization=demo_org,
                    sku=sku,
                    defaults={
                        'barcode': barcode,
                        'name': name,
                        'category': categories[cat_code],
                        'unit_of_measure': uom,
                        'tax_category': tax_cat,
                        'tax_rate_percent': tax_rate,
                        'cost_price_ksh': cost,
                        'retail_price_ksh': retail,
                        'wholesale_price_ksh': retail - Decimal('40.00'),
                        'reorder_threshold': reorder,
                        'is_active': True,
                    },
                )
                products[sku] = product
                BranchInventory.objects.create(
                    organization=demo_org,
                    branch=main_branch,
                    product=product,
                    quantity_on_hand=main_qty,
                    version=1,
                )
                BranchInventory.objects.create(
                    organization=demo_org,
                    branch=van_branch,
                    product=product,
                    quantity_on_hand=van_qty,
                    version=1,
                )

            # 6. Supplier & Sample Inbound GRN
            supplier, _ = Supplier.objects.update_or_create(
                organization=demo_org,
                code='SUP-DEFAULT',
                defaults={
                    'name': 'Primary Wholesale Distributor',
                    'kra_pin': 'P051100001K',
                    'phone': '+254700000100',
                    'lead_time_days': 2,
                },
            )
            grn = GoodsReceivedNote.objects.create(
                organization=demo_org,
                grn_number='GRN-MAIN-DEMO01',
                branch=main_branch,
                supplier=supplier,
                supplier_invoice_no='PWD-INV-2026-409',
                received_by='Grace Mwangi',
                received_by_user=users[User.Role.STORE_MANAGER],
                total_cost_ksh=Decimal('25200.00'),
                notes='Morning truck delivery verified at Kiambu Main Gate.',
            )
            GrnLineItem.objects.create(
                grn=grn,
                product=products['SKU-001'],
                quantity_received=20,
                unit_cost_ksh=Decimal('650.00'),
                line_total_cost_ksh=Decimal('13000.00'),
            )
            GrnLineItem.objects.create(
                grn=grn,
                product=products['SKU-002'],
                quantity_received=10,
                unit_cost_ksh=Decimal('1220.00'),
                line_total_cost_ksh=Decimal('12200.00'),
            )
            StockMovement.objects.create(
                organization=demo_org,
                branch=main_branch,
                product=products['SKU-001'],
                movement_type=StockMovement.MovementType.INBOUND_GRN,
                quantity_delta=20,
                balance_before=34,
                balance_after=54,
                reference_code=grn.grn_number,
                notes='Inbound GRN from Primary Wholesale Distributor — Morning truck delivery verified at Kiambu Main Gate.',
                recorded_by='Grace Mwangi',
                recorded_by_user=users[User.Role.STORE_MANAGER],
            )
            StockMovement.objects.create(
                organization=demo_org,
                branch=main_branch,
                product=products['SKU-002'],
                movement_type=StockMovement.MovementType.INBOUND_GRN,
                quantity_delta=10,
                balance_before=16,
                balance_after=26,
                reference_code=grn.grn_number,
                notes='Inbound GRN from Primary Wholesale Distributor — Morning truck delivery verified at Kiambu Main Gate.',
                recorded_by='Grace Mwangi',
                recorded_by_user=users[User.Role.STORE_MANAGER],
            )

            # 7. Paired Double-Entry Branch-to-Van Transfer
            for sku, qty, m_before, m_after in (('SKU-001', 6, 54, 48), ('SKU-002', 4, 26, 22)):
                StockMovement.objects.create(
                    organization=demo_org,
                    branch=main_branch,
                    product=products[sku],
                    movement_type=StockMovement.MovementType.VAN_TRANSFER_OUT,
                    quantity_delta=-qty,
                    balance_before=m_before,
                    balance_after=m_after,
                    reference_code='TRF-MAIN-DEMO01',
                    notes='Transfer to VAN-KBZ419T (Field Van KBZ 419T) — Morning van load-out for Kiambu West route.',
                    recorded_by='Grace Mwangi',
                    recorded_by_user=users[User.Role.STORE_MANAGER],
                )
                StockMovement.objects.create(
                    organization=demo_org,
                    branch=van_branch,
                    product=products[sku],
                    movement_type=StockMovement.MovementType.VAN_TRANSFER_IN,
                    quantity_delta=qty,
                    balance_before=0,
                    balance_after=qty,
                    reference_code='TRF-MAIN-DEMO01',
                    notes='Transfer from MAIN-01 (Kiambu Main Depot) — Morning van load-out for Kiambu West route.',
                    recorded_by='Grace Mwangi',
                    recorded_by_user=users[User.Role.STORE_MANAGER],
                )

            # 8. Two Representative Signed Sales (incl. Mixed Rate Z + Rate A)
            cu_inv_1 = f'CU-INV-{now.strftime("%Y%m%d")}-008482'
            sale_1_net, sale_1_vat = _compute_vat_split(Decimal('4500.00'), Decimal('16.00'))
            sale_1 = SaleTransaction.objects.create(
                organization=demo_org,
                client_tx_id='01940000-0000-7000-8000-000000000001',
                provisional_receipt_no='PROV-MAIN-DEMO1',
                branch=main_branch,
                terminal=pos_1,
                cashier_name='Mercy Wanjiku',
                cashier_user=users[User.Role.CASHIER],
                customer_name='Kamiti Road Builders',
                payment_method=SaleTransaction.PaymentMethod.CASH,
                subtotal_net_ksh=sale_1_net,
                total_vat_ksh=sale_1_vat,
                grand_total_ksh=Decimal('4500.00'),
                amount_tendered_ksh=Decimal('4500.00'),
                change_due_ksh=Decimal('0.00'),
                sync_origin=SaleTransaction.SyncOrigin.ONLINE_DIRECT,
                etims_status=SaleTransaction.EtimsStatus.ETIMS_SIGNED,
                etims_cu_serial=main_branch.etims_cu_serial,
                etims_cu_invoice_no=cu_inv_1,
                etims_signature_hash=_demo_etims_signature(main_branch.etims_cu_serial, cu_inv_1, Decimal('4500.00')),
                etims_qr_payload=f'https://etims-sbx.kra.go.ke/verify/{cu_inv_1}',
                etims_signed_at=now - timedelta(hours=2),
                client_created_at=now - timedelta(hours=2),
            )
            for sku, qty, gross in (('SKU-001', 4, Decimal('3000.00')), ('SKU-002', 1, Decimal('1500.00'))):
                p = products[sku]
                n, v = _compute_vat_split(gross, Decimal('16.00'))
                SaleLineItem.objects.create(
                    sale=sale_1,
                    product=p,
                    sku_snapshot=p.sku,
                    product_name_snapshot=p.name,
                    tax_category_snapshot='A',
                    quantity=qty,
                    unit_price_ksh=p.retail_price_ksh,
                    line_net_ksh=n,
                    line_vat_ksh=v,
                    line_total_ksh=gross,
                )

            cu_inv_2 = f'CU-INV-{now.strftime("%Y%m%d")}-008483'
            n_pipe, v_pipe = _compute_vat_split(Decimal('760.00'), Decimal('16.00'))
            sale_2 = SaleTransaction.objects.create(
                organization=demo_org,
                client_tx_id='01940000-0000-7000-8000-000000000002',
                provisional_receipt_no='PROV-MAIN-DEMO2',
                branch=main_branch,
                terminal=pos_mob,
                cashier_name='Grace Mwangi',
                cashier_user=users[User.Role.STORE_MANAGER],
                customer_name='Thika Solar Tech',
                customer_phone='0712345678',
                payment_method=SaleTransaction.PaymentMethod.MPESA_STK,
                mpesa_receipt_code='SJK9DEMO83',
                subtotal_net_ksh=Decimal('18500.00') + n_pipe,
                total_vat_ksh=v_pipe,
                grand_total_ksh=Decimal('19260.00'),
                amount_tendered_ksh=Decimal('19260.00'),
                change_due_ksh=Decimal('0.00'),
                sync_origin=SaleTransaction.SyncOrigin.ONLINE_DIRECT,
                etims_status=SaleTransaction.EtimsStatus.ETIMS_SIGNED,
                etims_cu_serial=main_branch.etims_cu_serial,
                etims_cu_invoice_no=cu_inv_2,
                etims_signature_hash=_demo_etims_signature(main_branch.etims_cu_serial, cu_inv_2, Decimal('19260.00')),
                etims_qr_payload=f'https://etims-sbx.kra.go.ke/verify/{cu_inv_2}',
                etims_signed_at=now - timedelta(hours=1),
                client_created_at=now - timedelta(hours=1),
            )
            SaleLineItem.objects.create(
                sale=sale_2,
                product=products['SKU-SOL-001'],
                sku_snapshot='SKU-SOL-001',
                product_name_snapshot=products['SKU-SOL-001'].name,
                tax_category_snapshot='Z',
                quantity=1,
                unit_price_ksh=Decimal('18500.00'),
                line_net_ksh=Decimal('18500.00'),
                line_vat_ksh=Decimal('0.00'),
                line_total_ksh=Decimal('18500.00'),
            )
            SaleLineItem.objects.create(
                sale=sale_2,
                product=products['SKU-004'],
                sku_snapshot='SKU-004',
                product_name_snapshot=products['SKU-004'].name,
                tax_category_snapshot='A',
                quantity=2,
                unit_price_ksh=Decimal('380.00'),
                line_net_ksh=n_pipe,
                line_vat_ksh=v_pipe,
                line_total_ksh=Decimal('760.00'),
            )

            SyncBatchLog.objects.create(
                organization=demo_org,
                batch_reference='BATCH-DEMO01',
                branch=main_branch,
                terminal=pos_1,
                submitted_count=2,
                newly_committed_count=2,
                idempotent_skipped_count=0,
                conflicts_flagged_count=0,
                payload_bytes=920,
                processing_ms=9,
            )

        self.stdout.write(
            self.style.SUCCESS(
                'Seeded Kiambu Builders Hardware & Field Van KBZ 419T demo baseline (5 roles, 7 SKUs, GRN, transfer, 2 signed sales).'
            )
        )
