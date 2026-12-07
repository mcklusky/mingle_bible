import logging

log = logging.getLogger(__name__)


def send_sms(phone: str, text: str) -> None:
    # shortcut: logs instead of sending; wire Hubtel/Arkesel/mNotify (and test it) before staging.
    log.warning("SMS to %s: %s", phone, text)
