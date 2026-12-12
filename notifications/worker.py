"""Deliver queued shop notifications through SMTP and Twilio."""
import base64
import os
import smtplib
import ssl
import time
from email.message import EmailMessage
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import psycopg


def deliver(channel, destination, subject, body, event_id):
    if channel == "EMAIL":
        mail = EmailMessage()
        mail["From"] = os.environ["SMTP_FROM"]
        mail["To"] = destination
        mail["Subject"] = subject
        mail["Message-ID"] = f"<{event_id}@shopline.local>"
        mail.set_content(body)
        with smtplib.SMTP(os.environ["SMTP_HOST"], int(os.getenv("SMTP_PORT", "587")), timeout=20) as smtp:
            smtp.starttls(context=ssl.create_default_context())
            if os.getenv("SMTP_USER"):
                smtp.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
            smtp.send_message(mail)
    else:
        sid = os.environ["TWILIO_ACCOUNT_SID"]
        auth = base64.b64encode(f"{sid}:{os.environ['TWILIO_AUTH_TOKEN']}".encode()).decode()
        payload = urlencode({"To": destination, "From": os.environ["TWILIO_FROM"], "Body": body}).encode()
        req = Request(f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
                      data=payload, headers={"Authorization": f"Basic {auth}"})
        with urlopen(req, timeout=20) as response:
            response.read()


def process(conn):
    with conn.transaction():
        row = conn.execute("""SELECT id,channel,destination,subject,body FROM notification_outbox
            WHERE delivered_at IS NULL AND attempts < 8 AND available_at <= now()
            ORDER BY available_at FOR UPDATE SKIP LOCKED LIMIT 1""").fetchone()
        if not row:
            return False
        event_id, channel, destination, subject, body = row
        try:
            deliver(channel, destination, subject, body, event_id)
        except Exception as err:
            conn.execute("""UPDATE notification_outbox SET attempts=attempts+1,last_error=%s,
                available_at=now()+interval '1 minute'*power(2,attempts) WHERE id=%s""",
                         (type(err).__name__, event_id))
        else:
            conn.execute("""UPDATE notification_outbox SET delivered_at=now(),attempts=attempts+1,
                body='',last_error=NULL WHERE id=%s""", (event_id,))
        return True


if __name__ == "__main__":
    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as db:
        while True:
            if not process(db):
                time.sleep(3)
