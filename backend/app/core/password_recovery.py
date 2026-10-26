"""Recovery tokens are delivered only to the account's recorded address."""
import asyncio
from email.message import EmailMessage
import os
import smtplib
import ssl

from fastapi import HTTPException


def require_recovery_delivery():
    if not os.environ.get('RECOVERY_SMTP_HOST') or not os.environ.get('RECOVERY_EMAIL_FROM'):
        raise HTTPException(503, 'Password recovery delivery is not configured; contact an administrator')


async def deliver_reset_token(address, token):
    def send():
        message = EmailMessage()
        message['From'] = os.environ['RECOVERY_EMAIL_FROM']
        message['To'] = address
        message['Subject'] = 'C2 password recovery'
        message.set_content('Enter this one-time recovery token in C2 before it expires:\n\n' + token)
        with smtplib.SMTP_SSL(os.environ['RECOVERY_SMTP_HOST'], int(os.environ.get('RECOVERY_SMTP_PORT', '465')),
                              timeout=10, context=ssl.create_default_context()) as client:
            username = os.environ.get('RECOVERY_SMTP_USERNAME')
            if username:
                client.login(username, os.environ['RECOVERY_SMTP_PASSWORD'])
            client.send_message(message)
    try:
        await asyncio.to_thread(send)
    except (OSError, smtplib.SMTPException, ValueError, KeyError):
        raise HTTPException(503, 'Recovery delivery unavailable; contact an administrator')
