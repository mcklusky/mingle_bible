from django.db import transaction
from django.utils import timezone

from accounts.models import User
from notifications import triggers

from .models import AuditLog

S = User.Status


def lift_expired_suspensions(now=None):
    """Suspensions whose end date passed go back to active (members) or limited (friends). Returns how many."""
    now = now or timezone.now()
    lifted = 0
    for user_id in User.objects.filter(status=S.SUSPENDED, suspended_until__lte=now).values_list("pk", flat=True):
        with transaction.atomic():
            # Re-check under lock: a leader may have changed the account since the query above.
            user = User.objects.select_for_update().filter(pk=user_id, status=S.SUSPENDED, suspended_until__lte=now).first()
            if user is None:
                continue
            user.status = S.ACTIVE if user.membership_type == User.Membership.MEMBER else S.LIMITED
            user.suspended_until = None
            user.save(update_fields=["status", "suspended_until", "updated_at"])
            AuditLog.objects.create(actor=None, action="user_suspension_ended", object_type="user", object_id=user.pk, data={})
            triggers.account_action(user, "reinstate", "Your suspension has ended.")
            lifted += 1
    return lifted
