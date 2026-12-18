from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.db.models import Q

from org.models import GatheringPlace, TimeStamped, Ward

from . import callings


class UserManager(BaseUserManager):
    def create_user(self, phone, password=None, **extra):
        user = self.model(phone=phone, **extra)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()  # YSA log in with OTP only
        user.save(using=self._db)
        return user

    def create_superuser(self, phone, password, **extra):
        extra.update(is_staff=True, is_superuser=True, status=User.Status.ACTIVE)
        return self.create_user(phone, password, **extra)

class Interest(TimeStamped):
    name = models.CharField(max_length=60, unique=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

class User(AbstractBaseUser, PermissionsMixin, TimeStamped):
    class Membership(models.TextChoices):
        MEMBER = "member"
        FRIEND = "friend"

    class Status(models.TextChoices):
        PENDING = "pending"
        ACTIVE = "active"
        LIMITED = "limited"
        SUSPENDED = "suspended"
        DELETED = "deleted"

    phone = models.CharField(max_length=16, unique=True, help_text="E.164, e.g. +233241234567")
    email = models.EmailField(null=True, blank=True)
    first_name = models.CharField(max_length=60, blank=True)
    last_name = models.CharField(max_length=60, blank=True)
    display_name = models.CharField(max_length=60, blank=True)
    photo = models.ImageField(upload_to="users/", null=True, blank=True)
    bio = models.TextField(blank=True)
    date_of_birth = models.DateField(null=True, blank=True, help_text="Confirms 18+; day and month shown only if celebrate_birthday")
    terms_accepted_at = models.DateTimeField(null=True, blank=True)
    guidelines_accepted_at = models.DateTimeField(null=True, blank=True, help_text="When they agreed to the community guidelines at sign-up")
    membership_type = models.CharField(max_length=10, choices=Membership.choices, blank=True)
    calling = models.CharField(max_length=30, choices=callings.CHOICES, blank=True, help_text="Members only; empty = not answered")
    gender = models.CharField(max_length=6, choices=[("female", "Female"), ("male", "Male")], blank=True,
                              help_text="Private: only the member sees it; used for Relief Society reminders. Empty = not answered")
    ward = models.ForeignKey(Ward, on_delete=models.PROTECT, null=True, blank=True, related_name="users")
    home_gathering_place = models.ForeignKey(
        GatheringPlace, on_delete=models.PROTECT, null=True, blank=True, related_name="users"
    )
    invited_by = models.ForeignKey("self", on_delete=models.SET_NULL, null=True, blank=True, related_name="invitees")
    wants_to_learn_more = models.BooleanField(default=False)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    suspended_until = models.DateTimeField(null=True, blank=True, help_text="Empty = suspended until a leader lifts it")
    interests = models.ManyToManyField(Interest, blank=True, related_name="users")
    privacy_show_phone = models.BooleanField(default=False)
    celebrate_birthday = models.BooleanField(default=False, help_text="Show the day (never the year) to my gathering place on my birthday")
    sms_event_updates = models.BooleanField(default=False, help_text="Receive event reminders and cancellation texts when push is unavailable")
    theme = models.CharField(max_length=6, choices=[("light", "Light"), ("dark", "Dark"), ("system", "Auto")], blank=True,
                             help_text="Appearance; empty = not chosen, each device keeps its own")
    sounds = models.JSONField(default=dict, blank=True, help_text="Ringtone and alert sound choices, e.g. {\"ringtone\": \"bells\"}")
    language = models.CharField(max_length=3, choices=[("en", "English"), ("tw", "Twi"), ("gaa", "Ga")], default="en")
    last_seen_at = models.DateTimeField(null=True, blank=True)
    # Random, opaque check-in credential (see accounts/qr.py). Never shown in admin or logs.
    qr_token = models.CharField(max_length=64, unique=True, null=True, blank=True, editable=False)
    is_staff = models.BooleanField(default=False)

    USERNAME_FIELD = "phone"
    REQUIRED_FIELDS = []
    objects = UserManager()

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(ward__isnull=True) | Q(membership_type="member"),
                name="only_members_have_ward",
            )
        ]

    @property
    def is_active(self):
        # Suspended users can still log in to see notices; only deleted accounts are locked out.
        return self.status != self.Status.DELETED

    def __str__(self):
        return self.display_name or self.phone

class OTPCode(TimeStamped):
    phone = models.CharField(max_length=16, db_index=True)
    email = models.EmailField(blank=True)  # where the code went when OTP_CHANNEL is "email"
    code_hash = models.CharField(max_length=64)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    used_at = models.DateTimeField(null=True, blank=True)

class RoleAssignment(TimeStamped):
    class Role(models.TextChoices):
        GROUP_ADMIN = "group_admin"
        WARD_REP = "ward_rep"
        GP_ADMIN = "gp_admin", "Gathering place admin"
        STAKE_LEADER = "stake_leader", "Stake YSA leader"
        REGIONAL_LEADER = "regional_leader", "Regional YSA leader"
        MODERATOR = "moderator"
        NATIONAL_ADMIN = "national_admin"

    class Scope(models.TextChoices):
        WARD = "ward"
        STAKE = "stake"
        GATHERING_PLACE = "gathering_place"
        GROUP = "group"
        REGION = "region"
        COUNTRY = "country"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="roles")
    role = models.CharField(max_length=20, choices=Role.choices)
    scope_type = models.CharField(max_length=20, choices=Scope.choices)
    scope_id = models.UUIDField()
    assigned_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name="+")
    active = models.BooleanField(default=True)

    class Meta:
        indexes = [models.Index(fields=["user", "active"])]

    def __str__(self):
        return f"{self.user} — {self.get_role_display()} ({self.scope_type})"

class MemberApproval(TimeStamped):
    class Decision(models.TextChoices):
        APPLIED = "applied", "Applied"
        APPROVED = "approved"
        REJECTED = "rejected"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="approvals")
    reviewer = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name="+")
    decision = models.CharField(max_length=10, choices=Decision.choices)
    reason = models.TextField(blank=True)
    decided_at = models.DateTimeField(auto_now_add=True)

class WardChange(TimeStamped):
    class Status(models.TextChoices):
        PENDING = "pending"
        APPROVED = "approved"
        REJECTED = "rejected"
        CANCELLED = "cancelled"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="ward_changes")
    target_ward = models.ForeignKey(Ward, on_delete=models.PROTECT, related_name="change_requests")
    target_gathering_place = models.ForeignKey(GatheringPlace, on_delete=models.PROTECT, related_name="ward_changes")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    reviewer = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name="reviewed_ward_changes")
    reason = models.TextField(blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user"], condition=Q(status="pending"), name="one_pending_ward_change_per_user"
            )
        ]

class MemberConversion(TimeStamped):
    class Status(models.TextChoices):
        PENDING = "pending"
        APPROVED = "approved"
        REJECTED = "rejected"
        CANCELLED = "cancelled"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="member_conversions")
    target_ward = models.ForeignKey(Ward, on_delete=models.PROTECT, related_name="member_conversions")
    target_gathering_place = models.ForeignKey(GatheringPlace, on_delete=models.PROTECT, related_name="member_conversions")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    reviewer = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name="reviewed_member_conversions")
    reason = models.TextField(blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user"], condition=Q(status="pending"), name="one_pending_member_conversion_per_user"
            )
        ]

class NameChange(TimeStamped):
    """A member's request to change their real (first/last) name; a leader approves it (decision 063)."""

    class Status(models.TextChoices):
        PENDING = "pending"
        APPROVED = "approved"
        REJECTED = "rejected"
        CANCELLED = "cancelled"

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="name_changes")
    first_name = models.CharField(max_length=60)
    last_name = models.CharField(max_length=60)
    note = models.CharField(max_length=300, blank=True, help_text="Why the member is changing it")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    reviewer = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name="reviewed_name_changes")
    reason = models.TextField(blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user"], condition=Q(status="pending"), name="one_pending_name_change_per_user")
        ]
