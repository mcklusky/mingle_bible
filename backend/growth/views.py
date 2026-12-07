from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import User
from accounts.permissions import EVENT_MANAGER_ROLES, IsOnboarded, scoped_places
from messaging.models import Connection
from messaging.rules import blocked_between, connection_between
from moderation.models import audit
from notifications.models import Notification
from notifications.service import notify

from .models import Business, MentorProfile, Mentorship, Opportunity, Review

PERMS = [IsAuthenticated, IsOnboarded]
CAN_POST = (User.Status.ACTIVE,)
OPEN_REQUESTS = 3
M = Mentorship.Status


def managed_places(user):
    return scoped_places(user, EVENT_MANAGER_ROLES)["gathering_place"]


def home_place(user):
    if user.home_gathering_place_id is None:
        raise serializers.ValidationError({"detail": "Choose your gathering place in your profile first."})
    return user.home_gathering_place


def active_only(user):
    if user.status not in CAN_POST:
        raise serializers.ValidationError({"detail": "Only approved members can do this."})


class OpportunitySerializer(serializers.ModelSerializer):
    place = serializers.CharField(source="gathering_place.name", read_only=True)

    class Meta:
        model = Opportunity
        fields = ["id", "kind", "title", "organisation", "description", "link", "location", "closes_on", "gathering_place", "place", "created_at"]


class Opportunities(APIView):
    """GET /api/opportunities/?kind= open posts · POST (event managers, for a gathering place they manage)"""

    permission_classes = PERMS

    def get(self, request):
        today = timezone.localdate()
        qs = Opportunity.objects.select_related("gathering_place").exclude(closes_on__lt=today)
        if kind := request.query_params.get("kind"):
            qs = qs.filter(kind=kind)
        mine = set(managed_places(request.user).values_list("id", flat=True))
        data = OpportunitySerializer(qs[:100], many=True).data
        for row in data:
            row["can_delete"] = row["gathering_place"] in mine
        return Response(data)

    def post(self, request):
        s = OpportunitySerializer(data=request.data)
        s.is_valid(raise_exception=True)
        if not managed_places(request.user).filter(pk=s.validated_data["gathering_place"].pk).exists():
            return Response({"detail": "You can only post for a gathering place you manage."}, status=403)
        opp = s.save(created_by=request.user)
        audit(request, "opportunity_posted", opp, title=opp.title)
        return Response(OpportunitySerializer(opp).data, status=201)


class OpportunityDetail(APIView):
    permission_classes = PERMS

    def delete(self, request, pk):
        opp = get_object_or_404(Opportunity, pk=pk, gathering_place__in=managed_places(request.user))
        audit(request, "opportunity_deleted", opp, title=opp.title)
        opp.delete()
        return Response(status=204)


class BusinessSerializer(serializers.ModelSerializer):
    owner_name = serializers.CharField(source="owner.display_name", read_only=True)
    owner_id = serializers.UUIDField(source="owner.id", read_only=True)

    class Meta:
        model = Business
        fields = ["id", "name", "category", "description", "location", "contact_phone", "website", "status", "owner_name", "owner_id"]
        read_only_fields = ["status"]


class Businesses(APIView):
    """GET /api/businesses/?q= approved directory plus my own · POST add mine (max 3, needs approval)"""

    permission_classes = PERMS

    def get(self, request):
        qs = Business.objects.filter(status=Review.APPROVED, owner__status=User.Status.ACTIVE).select_related("owner")
        if q := request.query_params.get("q", "").strip():
            qs = qs.filter(name__icontains=q) | qs.filter(category__icontains=q)
        mine = Business.objects.filter(owner=request.user).select_related("owner")
        return Response({"results": BusinessSerializer(qs[:200], many=True).data, "mine": BusinessSerializer(mine, many=True).data})

    def post(self, request):
        user = request.user
        active_only(user)
        if Business.objects.filter(owner=user).count() >= 3:
            return Response({"detail": "You can list up to 3 businesses."}, status=400)
        s = BusinessSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        b = s.save(owner=user, gathering_place=home_place(user))
        return Response(BusinessSerializer(b).data, status=201)


class BusinessDetail(APIView):
    """PATCH mine (goes back to review) · DELETE mine"""

    permission_classes = PERMS

    def patch(self, request, pk):
        b = get_object_or_404(Business, pk=pk, owner=request.user)
        s = BusinessSerializer(b, data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        return Response(BusinessSerializer(s.save(status=Review.PENDING)).data)

    def delete(self, request, pk):
        get_object_or_404(Business, pk=pk, owner=request.user).delete()
        return Response(status=204)


class MentorSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="user.display_name", read_only=True)
    user_id = serializers.UUIDField(source="user.id", read_only=True)
    place = serializers.CharField(source="gathering_place.name", read_only=True)

    class Meta:
        model = MentorProfile
        fields = ["id", "user_id", "name", "topics", "bio", "available", "place", "status"]
        read_only_fields = ["status"]


class Mentors(APIView):
    """GET /api/mentors/ approved, available mentors + my profile · PUT my profile (back to review on change)"""

    permission_classes = PERMS

    def get(self, request):
        qs = (MentorProfile.objects.filter(status=Review.APPROVED, available=True, user__status=User.Status.ACTIVE)
              .exclude(user=request.user).select_related("user", "gathering_place"))
        mine = MentorProfile.objects.filter(user=request.user).select_related("user", "gathering_place").first()
        return Response({"results": MentorSerializer(qs, many=True).data, "mine": MentorSerializer(mine).data if mine else None})

    def put(self, request):
        user = request.user
        active_only(user)
        mine = MentorProfile.objects.filter(user=user).first()
        s = MentorSerializer(mine, data=request.data)
        s.is_valid(raise_exception=True)
        changed = mine is None or any(s.validated_data.get(f, getattr(mine, f)) != getattr(mine, f) for f in ("topics", "bio"))
        extra = {"user": user, "gathering_place": home_place(user)}
        if changed:
            extra["status"] = Review.PENDING
        return Response(MentorSerializer(s.save(**extra)).data)


class MentorshipSerializer(serializers.ModelSerializer):
    mentor_name = serializers.CharField(source="mentor.display_name", read_only=True)
    mentee_name = serializers.CharField(source="mentee.display_name", read_only=True)

    class Meta:
        model = Mentorship
        fields = ["id", "mentor", "mentor_name", "mentee", "mentee_name", "topic", "message", "status", "created_at"]
        read_only_fields = ["mentee", "status"]


class Mentorships(APIView):
    """GET /api/mentorships/ mine (both sides) · POST {mentor, topic, message} ask for a mentor"""

    permission_classes = PERMS

    def get(self, request):
        u = request.user
        qs = (Mentorship.objects.filter(mentor=u) | Mentorship.objects.filter(mentee=u)).exclude(status=M.DECLINED).select_related("mentor", "mentee")
        return Response(MentorshipSerializer(qs, many=True).data)

    def post(self, request):
        u = request.user
        if u.status not in (User.Status.ACTIVE, User.Status.LIMITED):
            return Response({"detail": "Your account can't ask for a mentor right now."}, status=400)
        s = MentorshipSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        mentor = s.validated_data["mentor"]
        offered = MentorProfile.objects.filter(user=mentor, status=Review.APPROVED, available=True, user__status=User.Status.ACTIVE).exists()
        if mentor.pk == u.pk or not offered or blocked_between(u, mentor):
            return Response({"detail": "This mentor isn't available."}, status=400)
        if Mentorship.objects.filter(mentee=u, mentor=mentor, status__in=[M.REQUESTED, M.ACTIVE]).exists():
            return Response({"detail": "You've already asked this mentor."}, status=400)
        if Mentorship.objects.filter(mentee=u, status=M.REQUESTED).count() >= OPEN_REQUESTS:
            return Response({"detail": f"You can have {OPEN_REQUESTS} requests waiting at once."}, status=400)
        m = s.save(mentee=u)
        notify([mentor], Notification.Type.CONNECTION, f"{u.display_name} asked you to be their mentor", m.topic, "/mentors")
        return Response(MentorshipSerializer(m).data, status=201)


class MentorshipDetail(APIView):
    """POST /api/mentorships/<id>/ {action: accept|decline|end}. Accepting connects the two so they can message."""

    permission_classes = PERMS

    def post(self, request, pk):
        u = request.user
        m = get_object_or_404(Mentorship.objects.filter(mentor=u) | Mentorship.objects.filter(mentee=u), pk=pk)
        action = request.data.get("action")
        if action in ("accept", "decline"):
            if m.mentor_id != u.pk or m.status != M.REQUESTED:
                return Response({"detail": "This request is not waiting for you."}, status=400)
            if action == "decline":
                m.status = M.DECLINED
            else:
                with transaction.atomic():
                    m.status = M.ACTIVE
                    conn = connection_between(m.mentor, m.mentee)
                    if conn is None:
                        Connection.objects.create(requester=m.mentee, addressee=m.mentor, status=Connection.Status.ACCEPTED)
                    elif conn.status != Connection.Status.ACCEPTED:
                        conn.status = Connection.Status.ACCEPTED
                        conn.save(update_fields=["status", "updated_at"])
                notify([m.mentee], Notification.Type.CONNECTION, f"{u.display_name} will mentor you", "Say hello in Messages.", f"/messages/{u.pk}")
        elif action == "end" and m.status in (M.REQUESTED, M.ACTIVE):
            m.status = M.ENDED
        else:
            return Response({"detail": "Unknown action."}, status=400)
        m.save(update_fields=["status", "updated_at"])
        return Response(MentorshipSerializer(m).data)


class ListingReview(APIView):
    """GET /api/listings/review/ businesses and mentor profiles waiting in places I manage ·
    POST /api/listings/<kind>/<id>/ {approve}"""

    permission_classes = PERMS
    MODELS = {"business": Business, "mentor": MentorProfile}

    def scope(self, model, user):
        owner = "owner" if model is Business else "user"
        return model.objects.filter(gathering_place__in=managed_places(user), status=Review.PENDING).exclude(**{owner: user})

    def get(self, request):
        u = request.user
        return Response({
            "businesses": BusinessSerializer(self.scope(Business, u).select_related("owner"), many=True).data,
            "mentors": MentorSerializer(self.scope(MentorProfile, u).select_related("user", "gathering_place"), many=True).data,
        })

    def post(self, request, kind, pk):
        model = self.MODELS.get(kind)
        if model is None:
            return Response(status=404)
        obj = get_object_or_404(self.scope(model, request.user), pk=pk)
        obj.status = Review.APPROVED if request.data.get("approve") else Review.REJECTED
        obj.save(update_fields=["status", "updated_at"])
        audit(request, f"{kind}_{obj.status}", obj)
        owner = obj.owner if model is Business else obj.user
        label = "business listing" if model is Business else "mentor profile"
        notify([owner], Notification.Type.ACCOUNT, f"Your {label} was {obj.status}", "", "/career" if model is Business else "/mentors")
        return Response(status=status.HTTP_204_NO_CONTENT)
