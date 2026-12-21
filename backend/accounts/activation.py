from notifications import triggers

from .models import MemberApproval, User


def activate_by_email(user) -> bool:
    """A member with a confirmed email is active at once, without leader approval (decision: email activation).
    A leader's earlier rejection still stands: those members go back through the leader."""
    if (
        user.membership_type != User.Membership.MEMBER
        or user.status != User.Status.PENDING
        or not user.email
        or user.approvals.filter(decision=MemberApproval.Decision.REJECTED).exists()
    ):
        return False
    MemberApproval.objects.create(user=user, decision=MemberApproval.Decision.APPROVED, reason="Email confirmed")
    user.status = User.Status.ACTIVE
    user.save(update_fields=["status", "updated_at"])
    triggers.member_decided(user, True)
    return True
