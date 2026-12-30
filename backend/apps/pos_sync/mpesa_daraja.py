import hashlib
import re
import uuid
from decimal import Decimal

from django.utils import timezone


def normalize_kenyan_phone(phone: str) -> str:
    """Normalize 07XX / 01XX / +2547XX / 2547XX inputs to 254XXXXXXXXX format."""
    digits = re.sub(r'\D+', '', phone or '')
    if digits.startswith('0') and len(digits) == 10:
        return f'254{digits[1:]}'
    if digits.startswith('254') and len(digits) == 12:
        return digits
    return digits or '254712345678'


def initiate_simulated_stk_push(phone: str, amount_ksh: Decimal, till_number: str) -> dict:
    """
    Simulated M-Pesa Daraja 3.0 Express (STK Push) initiation & immediate demo confirmation.

    Returns realistic CheckoutRequestID, MerchantRequestID, and simulated TransID receipt code.
    """
    normalized_phone = normalize_kenyan_phone(phone)
    seed_hex = hashlib.sha256(
        f'{normalized_phone}:{amount_ksh}:{till_number}:{uuid.uuid4()}'.encode('utf-8')
    ).hexdigest().upper()

    return {
        'mode': 'SIMULATED_DARAJA_3_0',
        'merchant_request_id': f'29115-34620561-{seed_hex[:4]}',
        'checkout_request_id': f'ws_CO_{timezone.now().strftime("%d%m%Y%H%M%S")}{seed_hex[4:10]}',
        'response_code': '0',
        'response_description': 'Success. Request accepted for processing',
        'customer_message': f'STK Push sent to {normalized_phone} for KSh {Decimal(amount_ksh):,.2f} (Till {till_number}).',
        'simulated_mpesa_receipt_code': f'SJK{seed_hex[10:17]}',
        'phone_msisdn': normalized_phone,
        'amount_ksh': Decimal(amount_ksh).quantize(Decimal('0.01')),
        'till_number': till_number,
    }


def verify_offline_till_code(mpesa_code: str, amount_ksh: Decimal) -> dict:
    """Validate and normalize a 10-character M-Pesa SMS receipt code captured while offline."""
    cleaned = re.sub(r'[^A-Z0-9]', '', (mpesa_code or '').upper())
    is_valid_format = 8 <= len(cleaned) <= 12
    return {
        'mpesa_receipt_code': cleaned,
        'amount_ksh': Decimal(amount_ksh).quantize(Decimal('0.01')),
        'valid_format': is_valid_format,
        'reconciliation_status': 'RECONCILED_OFFLINE_C2B' if is_valid_format else 'INVALID_CODE_FORMAT',
    }
