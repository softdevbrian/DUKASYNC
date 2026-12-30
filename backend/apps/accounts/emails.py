import html
import logging

from django.conf import settings
from django.core.mail import EmailMultiAlternatives

logger = logging.getLogger(__name__)


def _wrap_dukasync_html(title: str, subtitle: str, body_html: str, cta_label: str, cta_url: str) -> str:
    safe_title = html.escape(title)
    safe_subtitle = html.escape(subtitle)
    safe_label = html.escape(cta_label)
    safe_url = html.escape(cta_url)

    return f"""<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background-color:#EBEAE4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#09090B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border:2px solid #18181B;box-shadow:4px 4px 0px #18181B;">
    <tr>
      <td style="background:#121214;padding:18px 24px;border-bottom:2px solid #18181B;">
        <span style="display:inline-block;background:#F59E0B;color:#09090B;font-weight:800;font-size:13px;padding:4px 8px;border:1px solid #09090B;letter-spacing:0.08em;">DS</span>
        <span style="color:#F4F4F0;font-weight:700;font-size:16px;letter-spacing:0.08em;margin-left:10px;vertical-align:middle;">DUKASYNC POS &amp; eTIMS</span>
      </td>
    </tr>
    <tr>
      <td style="padding:24px;">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#63636B;margin-bottom:6px;">{safe_subtitle}</div>
        <h1 style="margin:0 0 14px 0;font-size:20px;line-height:1.25;color:#09090B;">{safe_title}</h1>
        <div style="font-size:14px;line-height:1.6;color:#3F3F46;">
          {body_html}
        </div>
        <div style="margin:24px 0 8px 0;">
          <a href="{safe_url}" style="display:inline-block;background:#F59E0B;color:#09090B;text-decoration:none;font-weight:700;font-size:13px;letter-spacing:0.06em;text-transform:uppercase;padding:12px 20px;border:2px solid #18181B;box-shadow:2px 2px 0px #18181B;">{safe_label}</a>
        </div>
        <p style="margin:14px 0 0 0;font-size:11px;color:#63636B;word-break:break-all;">Or open: {safe_url}</p>
      </td>
    </tr>
    <tr>
      <td style="background:#F7F6F2;padding:14px 24px;border-top:1px solid #C8C5B8;font-size:11px;color:#63636B;">
        DukaSync Multi-Tenant Retail POS, Van-Sales &amp; KRA eTIMS Ledger
      </td>
    </tr>
  </table>
</body>
</html>"""


def _print_console_email_banner(
    label: str,
    to_email: str,
    action_url: str,
    otp_code: str = '',
) -> None:
    border = '=' * 72
    lines = [
        '',
        border,
        f'  [DUKASYNC LOCAL EMAIL — {label}]',
        f'  TO   : {to_email}',
    ]
    if otp_code:
        lines.append(f'  OTP  : {otp_code}')
    lines.extend([
        f'  LINK : {action_url}',
        border,
        '',
    ])
    print('\n'.join(lines), flush=True)


def _deliver_email(
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
    *,
    console_label: str = '',
    action_url: str = '',
    otp_code: str = '',
) -> tuple[bool, str]:
    try:
        is_console = settings.EMAIL_BACKEND == 'django.core.mail.backends.console.EmailBackend'
        if is_console and console_label and action_url:
            _print_console_email_banner(
                label=console_label,
                to_email=to_email,
                action_url=action_url,
                otp_code=otp_code,
            )
            return True, ''

        msg = EmailMultiAlternatives(
            subject=subject,
            body=text_body,
            from_email=settings.DEFAULT_FROM_EMAIL,
            to=[to_email],
        )
        msg.attach_alternative(html_body, 'text/html')
        msg.send(fail_silently=False)
        return True, ''
    except Exception as exc:
        logger.exception('Brevo SMTP delivery failed for %s: %s', to_email, exc)
        return False, str(exc)


def send_verification_email(user, verification_token) -> tuple[bool, str]:
    verify_url = f'{settings.FRONTEND_BASE_URL}/verify-email?token={verification_token.token}'
    org_name = user.organization.name if user.organization else 'DukaSync'
    text_body = (
        f'Hello {user.full_name},\n\n'
        f'Welcome to DukaSync ({org_name}).\n'
        f'Your 6-digit verification code is: {verification_token.code}\n\n'
        f'Or click the link below to activate your workspace:\n{verify_url}\n\n'
        f'This code expires in 24 hours.'
    )
    body_html = (
        f'<p>Hello <strong>{html.escape(user.full_name)}</strong>,</p>'
        f'<p>Your workspace <strong>{html.escape(org_name)}</strong> has been provisioned on DukaSync. '
        f'Enter this 6-digit verification code or click the button below to activate your terminal:</p>'
        f'<div style="margin:16px 0;padding:14px;background:#FAF8F2;border:1.5px solid #18181B;font-family:monospace;font-size:24px;font-weight:700;letter-spacing:0.25em;text-align:center;color:#09090B;">'
        f'{html.escape(verification_token.code)}</div>'
        f'<p style="font-size:12px;color:#63636B;">This verification code expires in 24 hours.</p>'
    )
    html_body = _wrap_dukasync_html(
        title='Verify Your Business Email',
        subtitle='WORKSPACE ACTIVATION • BREVO VERIFIED MAIL',
        body_html=body_html,
        cta_label='VERIFY & OPEN POS WORKSPACE',
        cta_url=verify_url,
    )
    return _deliver_email(
        to_email=user.email,
        subject=f'DukaSync Verification Code: {verification_token.code}',
        text_body=text_body,
        html_body=html_body,
        console_label='EMAIL VERIFICATION',
        action_url=verify_url,
        otp_code=verification_token.code,
    )


def send_password_reset_email(user, uid: str, token: str) -> tuple[bool, str]:
    reset_url = f'{settings.FRONTEND_BASE_URL}/reset-password?uid={uid}&token={token}'
    text_body = (
        f'Hello {user.full_name},\n\n'
        f'A password reset was requested for your DukaSync account ({user.email}).\n'
        f'Open this link to choose a new password:\n{reset_url}\n\n'
        f'If you did not request this, you can safely ignore this message.'
    )
    body_html = (
        f'<p>Hello <strong>{html.escape(user.full_name)}</strong>,</p>'
        f'<p>We received a request to reset the password for <strong>{html.escape(user.email)}</strong>. '
        f'Click the button below to set a new password:</p>'
    )
    html_body = _wrap_dukasync_html(
        title='Reset Your DukaSync Password',
        subtitle='SECURITY RECOVERY',
        body_html=body_html,
        cta_label='SET NEW PASSWORD',
        cta_url=reset_url,
    )
    return _deliver_email(
        to_email=user.email,
        subject='DukaSync Password Reset Request',
        text_body=text_body,
        html_body=html_body,
        console_label='PASSWORD RESET',
        action_url=reset_url,
    )


def send_staff_invite_email(invitation) -> tuple[bool, str]:
    invite_url = f'{settings.FRONTEND_BASE_URL}/accept-invite?token={invitation.token}'
    org_name = invitation.organization.name
    inviter = invitation.invited_by.full_name if invitation.invited_by else 'Organization Admin'
    role_label = invitation.get_role_display()

    text_body = (
        f'Hello {invitation.full_name},\n\n'
        f'{inviter} invited you to join {org_name} on DukaSync as {role_label}.\n'
        f'Accept your invitation and set your password + offline POS PIN here:\n{invite_url}\n\n'
        f'This invitation expires in 72 hours.'
    )
    body_html = (
        f'<p>Hello <strong>{html.escape(invitation.full_name)}</strong>,</p>'
        f'<p><strong>{html.escape(inviter)}</strong> invited you to join '
        f'<strong>{html.escape(org_name)}</strong> on DukaSync with role '
        f'<strong>{html.escape(role_label)}</strong>.</p>'
        f'<p>Click below to set your password and 4-digit offline cashier PIN.</p>'
    )
    html_body = _wrap_dukasync_html(
        title=f'Join {org_name} on DukaSync',
        subtitle='TEAM INVITATION',
        body_html=body_html,
        cta_label='ACCEPT INVITATION',
        cta_url=invite_url,
    )
    return _deliver_email(
        to_email=invitation.email,
        subject=f'Invitation to {org_name} on DukaSync',
        text_body=text_body,
        html_body=html_body,
        console_label=f'STAFF INVITE ({role_label})',
        action_url=invite_url,
    )
