"""Email delivery service (SMTP via environment variables, plus in-memory outbox for tests/dev)."""

from __future__ import annotations

import smtplib
from dataclasses import dataclass
from email.message import EmailMessage
from typing import Protocol


@dataclass(frozen=True)
class OutboundEmail:
    to: str
    subject: str
    body: str


class EmailService(Protocol):
    def send(self, to: str, subject: str, body: str) -> None: ...


class SMTPEmailService:
    """Sends email via SMTP when SMTP_HOST is configured; otherwise records to outbox for dev/testing."""

    def __init__(
        self,
        email_from: str,
        smtp_host: str = "",
        smtp_port: int = 587,
        smtp_user: str = "",
        smtp_password: str = "",
    ):
        self.email_from = email_from
        self.smtp_host = smtp_host
        self.smtp_port = smtp_port
        self.smtp_user = smtp_user
        self.smtp_password = smtp_password
        self.outbox: list[OutboundEmail] = []

    def send(self, to: str, subject: str, body: str) -> None:
        self.outbox.append(OutboundEmail(to=to, subject=subject, body=body))
        if not self.smtp_host:
            return

        msg = EmailMessage()
        msg["From"] = self.email_from
        msg["To"] = to
        msg["Subject"] = subject
        msg.set_content(body)

        with smtplib.SMTP(self.smtp_host, self.smtp_port, timeout=10) as server:
            server.starttls()
            if self.smtp_user:
                server.login(self.smtp_user, self.smtp_password)
            server.send_message(msg)
