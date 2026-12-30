import hashlib
import hmac
from decimal import Decimal

from django.conf import settings
from django.utils import timezone

from .models import SaleTransaction


def _generate_next_cu_invoice_no(organization, branch_etims_serial: str, tx_dt) -> str:
    """Generate a sequential simulated KRA Control Unit invoice number for the organization & date."""
    date_part = tx_dt.strftime('%Y%m%d')
    existing_count = SaleTransaction.objects.filter(
        organization=organization,
        etims_cu_serial=branch_etims_serial,
        etims_cu_invoice_no__startswith=f'CU-INV-{date_part}-',
    ).count()
    seq = 8482 + existing_count
    return f'CU-INV-{date_part}-{seq:06d}'


def sign_sale_with_etims_oscu(sale: SaleTransaction) -> dict:
    """
    Simulated KRA eTIMS OSCU (Online Sales Control Unit) Fiscal Signer.

    Explicitly labeled as a portfolio demonstration of Kenyan fiscal compliance workflows—not
    live KRA-certified hardware middleware. Computes a deterministic HMAC-SHA256 signature,
    assigns a CU Invoice Number, generates a verifiable QR payload, and marks the sale ETIMS_SIGNED.
    """
    now = timezone.now()
    cu_serial = sale.branch.etims_cu_serial
    cu_invoice_no = sale.etims_cu_invoice_no or _generate_next_cu_invoice_no(
        sale.organization,
        cu_serial,
        now,
    )

    secret = settings.ETIMS_SIM_HMAC_SECRET.encode('utf-8')
    message = (
        f'{cu_serial}|{cu_invoice_no}|{sale.client_tx_id}|'
        f'{Decimal(sale.grand_total_ksh):.2f}|{Decimal(sale.total_vat_ksh):.2f}'
    ).encode('utf-8')
    digest = hmac.new(secret, message, hashlib.sha256).hexdigest().upper()
    sig_hash = f'{digest[0:4]}-{digest[4:8]}-{digest[8:12]}-{digest[12:16]}'

    qr_payload = (
        f'https://etims-sim.kra.go.ke/verify?pin={sale.branch.kra_pin}'
        f'&cu={cu_serial}&inv={cu_invoice_no}&total={Decimal(sale.grand_total_ksh):.2f}&sig={sig_hash}'
    )

    sale.etims_status = SaleTransaction.EtimsStatus.ETIMS_SIGNED
    sale.etims_cu_serial = cu_serial
    sale.etims_cu_invoice_no = cu_invoice_no
    sale.etims_signature_hash = sig_hash
    sale.etims_qr_payload = qr_payload
    sale.etims_signed_at = now
    sale.save(
        update_fields=[
            'etims_status',
            'etims_cu_serial',
            'etims_cu_invoice_no',
            'etims_signature_hash',
            'etims_qr_payload',
            'etims_signed_at',
        ]
    )

    return {
        'etims_status': sale.etims_status,
        'etims_cu_serial': cu_serial,
        'etims_cu_invoice_no': cu_invoice_no,
        'etims_signature_hash': sig_hash,
        'etims_qr_payload': qr_payload,
        'etims_signed_at': now.isoformat(),
    }
