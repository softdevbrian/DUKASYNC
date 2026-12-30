from django.conf import settings
from django.core import mail
from django.core.management import call_command
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.accounts.models import EmailVerificationToken, Organization, User
from apps.core.management.commands.seed_dukasync import Command as SeedCommand


@override_settings(EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend')
class MultiTenantAuthAndSecurityTests(APITestCase):
    def setUp(self):
        call_command('seed_dukasync')

    def _register_and_verify(self, email: str, business_name: str, kra_pin: str = 'P051999111A'):
        mail.outbox.clear()
        reg_res = self.client.post(
            '/api/v1/auth/register/',
            {
                'full_name': f'Owner of {business_name}',
                'email': email,
                'password': 'StrongPassword123!',
                'phone': '+254711000111',
                'business_name': business_name,
                'kra_pin': kra_pin,
                'branch_name': f'{business_name} Main',
                'seed_starter_catalog': True,
            },
            format='json',
        )
        self.assertEqual(reg_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(mail.outbox), 1)
        token_obj = EmailVerificationToken.objects.filter(user__email__iexact=email).latest('created_at')
        self.assertIn(token_obj.code, mail.outbox[0].body)

        verify_res = self.client.post(
            '/api/v1/auth/verify-email/',
            {'email': email, 'code': token_obj.code},
            format='json',
        )
        self.assertEqual(verify_res.status_code, status.HTTP_200_OK)
        self.assertIn('access', verify_res.data)
        self.assertIn('refresh', verify_res.data)
        return verify_res.data

    def test_auth_config_and_demo_login_respects_django_toggle(self):
        with override_settings(ENABLE_DEMO_LOGIN=True):
            cfg = self.client.get('/api/v1/auth/config/')
            self.assertEqual(cfg.status_code, status.HTTP_200_OK)
            self.assertTrue(cfg.data['demo_login_enabled'])
            self.assertEqual(len(cfg.data['demo_personas']), 5)
            persona_keys = [p['persona'] for p in cfg.data['demo_personas']]
            self.assertEqual(persona_keys, ['owner', 'manager', 'cashier', 'van_sales', 'accountant'])

            demo_res = self.client.post('/api/v1/auth/demo-login/', {'persona': 'manager'}, format='json')
            self.assertEqual(demo_res.status_code, status.HTTP_200_OK)
            self.assertTrue(demo_res.data['organization']['is_demo'])

        with override_settings(ENABLE_DEMO_LOGIN=False):
            cfg_off = self.client.get('/api/v1/auth/config/')
            self.assertEqual(cfg_off.status_code, status.HTTP_200_OK)
            self.assertFalse(cfg_off.data['demo_login_enabled'])
            self.assertEqual(cfg_off.data['demo_personas'], [])

            demo_off = self.client.post('/api/v1/auth/demo-login/', {'persona': 'manager'}, format='json')
            self.assertEqual(demo_off.status_code, status.HTTP_403_FORBIDDEN)

            # Even a previously issued demo token is blocked from /demo/* when ENABLE_DEMO_LOGIN=False
            self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {demo_res.data["access"]}')
            sim_off = self.client.post('/api/v1/demo/simulate-conflict/', format='json')
            reset_off = self.client.post('/api/v1/demo/reset/', format='json')
            self.assertEqual(sim_off.status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(reset_off.status_code, status.HTTP_403_FORBIDDEN)

    def test_unauthenticated_api_endpoints_are_protected(self):
        self.assertEqual(self.client.get('/api/v1/system/overview/').status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get('/api/v1/catalog/bootstrap/').status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.client.get('/api/v1/sales/').status_code, status.HTTP_401_UNAUTHORIZED)

    def test_multi_tenant_isolation_and_demo_reset_safety(self):
        tenant_a = self._register_and_verify('owner.a@thika.co.ke', 'Thika Timber & Iron')
        tenant_b = self._register_and_verify('owner.b@eldoret.co.ke', 'Eldoret Builders Mart')

        # Tenant A adds a custom branch & SKU, then rings up a sale
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {tenant_a["access"]}')
        branch_a = self.client.post(
            '/api/v1/org/branches/',
            {'code': 'THIKA-YARD', 'name': 'Thika Yard 2', 'branch_type': 'RETAIL_DEPOT'},
            format='json',
        )
        self.assertEqual(branch_a.status_code, status.HTTP_201_CREATED)

        # Tenant B must NOT see Tenant A's branch or Demo branch
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {tenant_b["access"]}')
        b_overview = self.client.get('/api/v1/system/overview/')
        self.assertEqual(b_overview.status_code, status.HTTP_200_OK)
        b_codes = [b['code'] for b in b_overview.data['branches']]
        self.assertNotIn('THIKA-YARD', b_codes)
        self.assertNotIn('VAN-KBZ419T', b_codes)

        # Cross-tenant branch query must return 404
        cross_res = self.client.get('/api/v1/catalog/bootstrap/?branch=THIKA-YARD')
        self.assertEqual(cross_res.status_code, status.HTTP_404_NOT_FOUND)
        cross_demo = self.client.get('/api/v1/sales/?branch=VAN-KBZ419T')
        self.assertEqual(cross_demo.status_code, status.HTTP_404_NOT_FOUND)

        # Demo endpoints must be forbidden for real organizations even if ENABLE_DEMO_LOGIN=True
        with override_settings(ENABLE_DEMO_LOGIN=True):
            real_reset = self.client.post('/api/v1/demo/reset/', format='json')
            self.assertEqual(real_reset.status_code, status.HTTP_403_FORBIDDEN)

            # Demo manager running demo/reset/ must NOT wipe Tenant A or Tenant B!
            demo_res = self.client.post('/api/v1/auth/demo-login/', {'persona': 'manager'}, format='json')
            self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {demo_res.data["access"]}')
            self.assertEqual(self.client.post('/api/v1/demo/reset/', format='json').status_code, status.HTTP_200_OK)

        self.assertTrue(Organization.objects.filter(name='Thika Timber & Iron').exists())
        self.assertTrue(Organization.objects.filter(name='Eldoret Builders Mart').exists())

    def test_role_permissions_staff_invite_and_password_reset(self):
        # 1. Trigger a demo conflict as Manager, then verify Cashier RBAC & branch locks
        with override_settings(ENABLE_DEMO_LOGIN=True):
            mgr_login = self.client.post('/api/v1/auth/demo-login/', {'persona': 'manager'}, format='json')
            self.assertEqual(mgr_login.status_code, status.HTTP_200_OK)
            self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {mgr_login.data["access"]}')
            sim_res = self.client.post('/api/v1/demo/simulate-conflict/', format='json')
            self.assertEqual(sim_res.status_code, status.HTTP_201_CREATED)
            conflict_id = sim_res.data['conflicts_created'][0]['id']

            cashier_login = self.client.post('/api/v1/auth/demo-login/', {'persona': 'cashier'}, format='json')
            self.assertEqual(cashier_login.status_code, status.HTTP_200_OK)
            self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {cashier_login.data["access"]}')

            # Cashier is branch-locked to MAIN-01
            self.assertEqual(
                self.client.get('/api/v1/catalog/bootstrap/?branch=MAIN-01').status_code,
                status.HTTP_200_OK,
            )
            self.assertEqual(
                self.client.get('/api/v1/catalog/bootstrap/?branch=VAN-KBZ419T').status_code,
                status.HTTP_403_FORBIDDEN,
            )

            # Cashier cannot post GRNs, read audit ledger, read conflicts, or resolve conflicts
            grn_attempt = self.client.post(
                '/api/v1/procurement/grns/',
                {
                    'branch_code': 'MAIN-01',
                    'supplier_code': 'SUP-DEFAULT',
                    'items': [{'sku': 'SKU-001', 'quantity_received': 10}],
                },
                format='json',
            )
            self.assertEqual(grn_attempt.status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(
                self.client.get('/api/v1/catalog/movements/?branch=MAIN-01').status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.get('/api/v1/sync/conflicts/?branch=MAIN-01').status_code,
                status.HTTP_403_FORBIDDEN,
            )
            resolve_attempt = self.client.post(
                f'/api/v1/sync/conflicts/{conflict_id}/resolve/',
                {'resolution_action': 'RESOLVED_BACKORDER', 'notes': 'Cashier attempt'},
                format='json',
            )
            self.assertEqual(resolve_attempt.status_code, status.HTTP_403_FORBIDDEN)

            # Accountant cannot ring up POS sales but can read eTIMS/movements/GRNs
            acct_login = self.client.post('/api/v1/auth/demo-login/', {'persona': 'accountant'}, format='json')
            self.assertEqual(acct_login.status_code, status.HTTP_200_OK)
            self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {acct_login.data["access"]}')
            self.assertEqual(
                self.client.post(
                    '/api/v1/sync/outbox/',
                    {'branch_code': 'MAIN-01', 'terminal_code': 'POS-01', 'transactions': []},
                    format='json',
                ).status_code,
                status.HTTP_403_FORBIDDEN,
            )
            self.assertEqual(
                self.client.get('/api/v1/catalog/movements/?branch=MAIN-01').status_code,
                status.HTTP_200_OK,
            )

        # 2. Owner registers, verifies email, invites a cashier via Brevo email, cashier accepts
        owner_session = self._register_and_verify('boss@kiambuhardware.co.ke', 'Kiambu Hardware Supply')
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {owner_session["access"]}')

        mail.outbox.clear()
        invite_res = self.client.post(
            '/api/v1/org/staff/invite/',
            {'email': 'cashier@kiambuhardware.co.ke', 'full_name': 'Grace Wanjiru', 'role': 'CASHIER'},
            format='json',
        )
        self.assertEqual(invite_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(len(mail.outbox), 1)
        invite_url_token = mail.outbox[0].body.split('token=')[1].split()[0]

        self.client.credentials()
        accept_res = self.client.post(
            '/api/v1/auth/accept-invite/',
            {'token': invite_url_token, 'password': 'CashierPass123!', 'offline_pin': '4321'},
            format='json',
        )
        self.assertEqual(accept_res.status_code, status.HTTP_200_OK)
        self.assertEqual(accept_res.data['organization']['name'], 'Kiambu Hardware Supply')
        self.assertEqual(accept_res.data['user']['role'], 'CASHIER')

        # 3. Password reset email + confirm
        mail.outbox.clear()
        self.client.post('/api/v1/auth/password-reset/', {'email': 'cashier@kiambuhardware.co.ke'}, format='json')
        self.assertEqual(len(mail.outbox), 1)
        reset_query = mail.outbox[0].body.split('reset-password?')[1].split()[0]
        params = dict(pair.split('=', 1) for pair in reset_query.split('&'))
        confirm_res = self.client.post(
            '/api/v1/auth/password-reset-confirm/',
            {'uid': params['uid'], 'token': params['token'], 'new_password': 'NewCashierPass999!'},
            format='json',
        )
        self.assertEqual(confirm_res.status_code, status.HTTP_200_OK)

        login_res = self.client.post(
            '/api/v1/auth/login/',
            {'email': 'cashier@kiambuhardware.co.ke', 'password': 'NewCashierPass999!'},
            format='json',
        )
        self.assertEqual(login_res.status_code, status.HTTP_200_OK)

        # 4. Token refresh check
        refresh_res = self.client.post(
            '/api/v1/auth/token/refresh/',
            {'refresh': login_res.data['refresh']},
            format='json',
        )
        self.assertEqual(refresh_res.status_code, status.HTTP_200_OK)
        self.assertIn('access', refresh_res.data)
